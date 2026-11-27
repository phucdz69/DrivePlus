import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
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
import { captureHandoverPhoto, uploadHandoverPhoto } from '../../services/storageApi';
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
        // Đã có lần chụp mới hơn thì bỏ, đỡ tốn dữ liệu.
        if (stateRef.current.photos[angle].attemptId !== attemptId) return;
        const { data, error } = await uploadHandoverPhoto({
          bookingId: booking.id,
          userId,
          phase,
          angle,
          uri,
        });
        if (!mountedRef.current) return;
        if (error) dispatch({ type: 'UPLOAD_FAIL', angle, attemptId, error: error.message });
        else dispatch({ type: 'UPLOAD_OK', angle, attemptId, path: data.path });
      });
    },
    [booking.id, enqueue, phase, userId],
  );

  const handleCapture = async (angle) => {
    const { data, error } = await captureHandoverPhoto();
    if (error) {
      notify('Không chụp được ảnh', error.message);
      return;
    }
    if (!data) return;
    attemptRef.current += 1;
    const attemptId = attemptRef.current;
    dispatch({ type: 'CAPTURED', angle, uri: data.uri, attemptId });
    enqueueUpload(angle, data.uri, attemptId);
  };

  const handleRetry = (angle) => {
    attemptRef.current += 1;
    const attemptId = attemptRef.current;
    dispatch({ type: 'RETRY', angle, attemptId });
    enqueueUpload(angle, stateRef.current.photos[angle].uri, attemptId);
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
          <Text style={styles.hint}>Chụp đủ 4 góc xe bằng camera. Ảnh được nén và tải lên ngay.</Text>

          <View style={styles.grid}>
            {ANGLES.map((angle) => {
              const photo = state.photos[angle];
              return (
                <TouchableOpacity
                  key={angle}
                  style={[styles.slot, photo.status === 'uploaded' && styles.slotDone, photo.status === 'failed' && styles.slotFailed]}
                  onPress={() => (photo.status === 'failed' ? handleRetry(angle) : handleCapture(angle))}
                  accessibilityRole="button"
                  accessibilityLabel={`${ANGLE_LABEL[angle]}. ${photo.status === 'failed' ? 'Tải lỗi, nhấn để thử lại' : 'Nhấn để chụp'}`}
                >
                  {photo.uri ? <Image source={{ uri: photo.uri }} style={styles.preview} /> : null}
                  <View
                    style={[
                      styles.slotOverlay,
                      photo.status === 'uploading' && styles.slotOverlayUploading,
                      photo.status === 'failed' && styles.slotOverlayFailed,
                    ]}
                  >
                    {photo.status === 'uploading' && <ActivityIndicator color={colors.white} />}
                    {photo.status === 'uploaded' && <Ionicons name="checkmark-circle" size={28} color={colors.success} />}
                    {photo.status === 'failed' && (
                      <>
                        <Ionicons name="refresh" size={24} color={colors.white} />
                        <Text style={styles.retryText}>Lỗi tải • Nhấn thử lại</Text>
                      </>
                    )}
                    {photo.status === 'empty' && <Ionicons name="camera-outline" size={28} color={colors.slate400} />}
                  </View>
                  <Text style={styles.slotLabel}>{ANGLE_LABEL[angle]}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.uploadStatusText}>
            Đã tải lên {uploadedCount}/4 ảnh{failedCount > 0 ? ` • ${failedCount} ảnh tải lỗi, chạm vào ảnh lỗi để thử lại` : ''}
          </Text>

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
            title="Xác nhận bàn giao"
            onPress={handleSubmit}
            disabled={!ready}
            loading={submitting}
          />
        </FooterBar>
      </View>
    </Modal>
  );
}
