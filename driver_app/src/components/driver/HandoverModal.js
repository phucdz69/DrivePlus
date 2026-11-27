import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PrimaryButton from '../ui/PrimaryButton';
import AppInput from '../ui/AppInput';
import FooterBar from '../ui/FooterBar';
import {
  ANGLES,
  canSubmitHandover,
  getHandoverPaths,
  handoverReducer,
  initialHandoverState,
} from '../../state/handoverReducer';
import { captureHandoverPhoto, pickHandoverPhoto, uploadHandoverPhoto } from '../../services/storageApi';
import { submitHandover } from '../../services/bookingApi';
import { getErrorMessage } from '../../utils/errors';
import { notify } from '../../utils/notify';
import { colors } from '../../theme';
import { styles } from './HandoverModal.styles';

const ANGLE_LABEL = { front: 'Phía trước', rear: 'Phía sau', left: 'Bên trái', right: 'Bên phải' };
const FUEL_LEVELS = [0, 25, 50, 75, 100];
const MAX_PARALLEL_UPLOADS = 2;

// Giới hạn số tác vụ chạy đồng thời; tác vụ thừa xếp hàng chờ.
function createLimiter(limit) {
  let active = 0;
  const waiting = [];
  const next = () => {
    while (active < limit && waiting.length) {
      const task = waiting.shift();
      active += 1;
      task().finally(() => {
        active -= 1;
        next();
      });
    }
  };
  return (task) => {
    waiting.push(task);
    next();
  };
}

// Modal bàn giao xe. Gắn `key={bookingId:phase}` ở nơi dùng và để mounted liên tục
// (đổi `visible`) thì đóng/mở lại không mất ảnh đã upload.
// `booking` chỉ cần có `id` (id chuyến hoặc id đơn bảo dưỡng). `submit` mặc định nộp ảnh cho chuyến đi;
// đơn bảo dưỡng truyền submitMaintenanceHandover.
export default function HandoverModal({
  visible,
  phase,
  booking,
  userId,
  onClose,
  onSubmitted,
  submit = submitHandover,
}) {
  const [state, dispatch] = useReducer(handoverReducer, initialHandoverState);
  const [submitting, setSubmitting] = useState(false);
  const stateRef = useRef(state);
  const attemptRef = useRef(0);
  const latestAttemptRef = useRef({ front: 0, rear: 0, left: 0, right: 0 });
  const mountedRef = useRef(true);
  const [enqueue] = useState(() => createLimiter(MAX_PARALLEL_UPLOADS));

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const enqueueUpload = useCallback(
    (angle, uri, attemptId) => {
      enqueue(async () => {
        // Kiểm tra theo ref đồng bộ tức thì (tránh bị stale do useEffect chạy sau render).
        if (latestAttemptRef.current[angle] !== attemptId) return;
        try {
          const { data, error } = await uploadHandoverPhoto({
            bookingId: booking.id,
            userId,
            phase,
            angle,
            uri,
          });
          if (!mountedRef.current) return;
          if (latestAttemptRef.current[angle] !== attemptId) return;
          if (error) {
            dispatch({ type: 'UPLOAD_FAIL', angle, attemptId, error: error.message || 'Lỗi tải ảnh' });
          } else if (data?.path) {
            dispatch({ type: 'UPLOAD_OK', angle, attemptId, path: data.path });
          } else {
            dispatch({ type: 'UPLOAD_FAIL', angle, attemptId, error: 'Không nhận được đường dẫn ảnh sau khi tải.' });
          }
        } catch (err) {
          if (!mountedRef.current) return;
          if (latestAttemptRef.current[angle] !== attemptId) return;
          dispatch({ type: 'UPLOAD_FAIL', angle, attemptId, error: err?.message || 'Lỗi tải ảnh lên máy chủ.' });
        }
      });
    },
    [booking.id, enqueue, phase, userId],
  );

  const handleAcquirePhoto = async (angle, mode = 'pick') => {
    const picker = mode === 'camera' ? captureHandoverPhoto : pickHandoverPhoto;
    const { data, error } = await picker();
    if (error) {
      notify(mode === 'camera' ? 'Không chụp được ảnh' : 'Không chọn được ảnh', error.message);
      return;
    }
    if (!data?.uri) return;
    attemptRef.current += 1;
    const attemptId = attemptRef.current;
    latestAttemptRef.current[angle] = attemptId;
    dispatch({ type: 'CAPTURED', angle, uri: data.uri, attemptId });
    enqueueUpload(angle, data.uri, attemptId);
  };

  const handleSlotPress = (angle) => {
    const photo = state.photos[angle];
    if (photo.status === 'uploading') return;

    if (Platform.OS === 'web') {
      if (photo.status === 'failed') {
        handleRetry(angle);
      } else {
        handleAcquirePhoto(angle, 'pick');
      }
      return;
    }

    if (photo.status === 'failed') {
      Alert.alert(ANGLE_LABEL[angle], photo.error || 'Tải ảnh thất bại. Bạn muốn làm gì?', [
        { text: 'Thử tải lại', onPress: () => handleRetry(angle) },
        { text: 'Chụp lại', onPress: () => handleAcquirePhoto(angle, 'camera') },
        { text: 'Chọn từ thư viện', onPress: () => handleAcquirePhoto(angle, 'pick') },
        { text: 'Hủy', style: 'cancel' },
      ]);
      return;
    }

    Alert.alert(`Ảnh ${ANGLE_LABEL[angle]}`, 'Chọn nguồn ảnh bàn giao xe', [
      { text: 'Chụp ảnh (Camera)', onPress: () => handleAcquirePhoto(angle, 'camera') },
      { text: 'Chọn ảnh từ thư viện', onPress: () => handleAcquirePhoto(angle, 'pick') },
      { text: 'Đóng', style: 'cancel' },
    ]);
  };

  const handleRetry = (angle) => {
    const uri = stateRef.current.photos[angle]?.uri;
    if (!uri) {
      handleAcquirePhoto(angle, 'pick');
      return;
    }
    attemptRef.current += 1;
    const attemptId = attemptRef.current;
    latestAttemptRef.current[angle] = attemptId;
    dispatch({ type: 'RETRY', angle, attemptId });
    enqueueUpload(angle, uri, attemptId);
  };

  const handleSubmit = async () => {
    if (submitting || !canSubmitHandover(state)) return;
    setSubmitting(true);
    try {
      const { error } = await submit(booking.id, phase, getHandoverPaths(state), state.checklist);
      if (!mountedRef.current) return;
      if (error) {
        notify('Chưa gửi được', getErrorMessage(error, error.message));
        return;
      }
      onSubmitted(phase);
    } catch (err) {
      if (mountedRef.current) {
        notify('Chưa gửi được', getErrorMessage(err, err?.message));
      }
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const title = phase === 'pickup' ? 'Bàn giao xe' : 'Trả xe cho khách';
  const ready = canSubmitHandover(state);
  const uploadedCount = ANGLES.filter((angle) => state.photos[angle].status === 'uploaded').length;
  const failedCount = ANGLES.filter((angle) => state.photos[angle].status === 'failed').length;
  const failedMessages = ANGLES
    .map((angle) => state.photos[angle].error)
    .filter(Boolean);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng">
            <Text style={styles.headerAction}>Đóng</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.hint}>
            Chụp bằng camera hoặc chọn sẵn ảnh từ thiết bị/thư viện cho đủ 4 góc xe. Ảnh được tự động chuyển sang JPEG và tải lên.
          </Text>

          <View style={styles.grid}>
            {ANGLES.map((angle) => {
              const photo = state.photos[angle];
              return (
                <TouchableOpacity
                  key={angle}
                  style={[styles.slot, photo.status === 'uploaded' && styles.slotDone, photo.status === 'failed' && styles.slotFailed]}
                  onPress={() => handleSlotPress(angle)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`${ANGLE_LABEL[angle]}. ${photo.status === 'failed' ? 'Tải lỗi, nhấn để thử lại' : 'Nhấn để chọn hoặc chụp ảnh'}`}
                >
                  {photo.uri ? <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" /> : null}
                  <View
                    style={[
                      styles.slotOverlay,
                      photo.status === 'uploading' && styles.slotOverlayUploading,
                      photo.status === 'failed' && styles.slotOverlayFailed,
                    ]}
                  >
                    {photo.status === 'uploading' && <ActivityIndicator color={colors.white} />}
                    {photo.status === 'uploaded' && (
                      <View style={styles.uploadedBadges}>
                        <Ionicons name="checkmark-circle" size={28} color={colors.success} />
                        <TouchableOpacity
                          style={styles.changePhotoBtn}
                          onPress={(e) => {
                            e?.stopPropagation?.();
                            handleAcquirePhoto(angle, 'pick');
                          }}
                        >
                          <Text style={styles.changePhotoText}>Đổi ảnh</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                    {photo.status === 'failed' && (
                      <>
                        <Ionicons name="refresh" size={22} color={colors.white} />
                        <Text style={styles.retryText}>Lỗi tải • Nhấn thử lại</Text>
                        <TouchableOpacity
                          style={styles.repickBtn}
                          onPress={(e) => {
                            e?.stopPropagation?.();
                            handleAcquirePhoto(angle, 'pick');
                          }}
                        >
                          <Text style={styles.repickText}>Chọn ảnh khác</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    {photo.status === 'empty' && (
                      <View style={styles.emptyActions}>
                        {Platform.OS === 'web' ? (
                          <TouchableOpacity
                            style={styles.pickBtn}
                            onPress={(e) => {
                              e?.stopPropagation?.();
                              handleAcquirePhoto(angle, 'pick');
                            }}
                          >
                            <Ionicons name="images-outline" size={20} color={colors.velocityBlue} />
                            <Text style={styles.pickBtnText}>Chọn ảnh</Text>
                          </TouchableOpacity>
                        ) : (
                          <>
                            <TouchableOpacity
                              style={styles.pickBtn}
                              onPress={(e) => {
                                e?.stopPropagation?.();
                                handleAcquirePhoto(angle, 'camera');
                              }}
                            >
                              <Ionicons name="camera-outline" size={16} color={colors.velocityBlue} />
                              <Text style={styles.pickBtnText}>Chụp</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.pickBtn}
                              onPress={(e) => {
                                e?.stopPropagation?.();
                                handleAcquirePhoto(angle, 'pick');
                              }}
                            >
                              <Ionicons name="images-outline" size={16} color={colors.velocityBlue} />
                              <Text style={styles.pickBtnText}>Thư viện</Text>
                            </TouchableOpacity>
                          </>
                        )}
                      </View>
                    )}
                  </View>
                  <Text style={styles.slotLabel}>{ANGLE_LABEL[angle]}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.uploadStatusText}>
            Đã tải lên {uploadedCount}/4 ảnh{failedCount > 0 ? ` • ${failedCount} ảnh tải lỗi` : ''}
          </Text>
          {failedMessages.length > 0 ? (
            <Text style={styles.errorDetailText}>
              Chi tiết lỗi: {failedMessages[0]}
            </Text>
          ) : null}

          <Text style={styles.sectionTitle}>Tình trạng xe</Text>
          <TouchableOpacity
            style={styles.toggleRow}
            onPress={() => dispatch({ type: 'SET_CHECKLIST', patch: { paint_scratch: !state.checklist.paint_scratch } })}
            accessibilityRole="switch"
            accessibilityState={{ checked: state.checklist.paint_scratch }}
          >
            <Text style={styles.toggleText}>Có trầy xước sơn</Text>
            <Ionicons
              name={state.checklist.paint_scratch ? 'checkbox' : 'square-outline'}
              size={24}
              color={state.checklist.paint_scratch ? colors.blue600 : colors.slate400}
            />
          </TouchableOpacity>

          <Text style={styles.fuelLabel}>Mức nhiên liệu</Text>
          <View style={styles.fuelRow}>
            {FUEL_LEVELS.map((level) => {
              const selected = state.checklist.fuel_level_percent === level;
              return (
                <TouchableOpacity
                  key={level}
                  style={[styles.fuelChip, selected && styles.fuelChipSelected]}
                  onPress={() => dispatch({ type: 'SET_CHECKLIST', patch: { fuel_level_percent: level } })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.fuelText, selected && styles.fuelTextSelected]}>{level}%</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <AppInput
            label="Ghi chú"
            placeholder="Ví dụ: vết xước nhỏ ở cản trước"
            value={state.checklist.note}
            onChangeText={(note) => dispatch({ type: 'SET_CHECKLIST', patch: { note } })}
            multiline
          />
        </ScrollView>

        <FooterBar>
          <PrimaryButton
            title={ready ? 'Xác nhận bàn giao' : `Cần tải đủ 4 ảnh (${uploadedCount}/4)`}
            onPress={handleSubmit}
            disabled={!ready}
            loading={submitting}
          />
        </FooterBar>
      </View>
    </Modal>
  );
}
