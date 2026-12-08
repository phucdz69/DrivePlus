import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getCancelFeePreview,
  cancelBookingWithReason,
  mapCancelErrorMessage,
  markBookingCancelledByUser,
  unmarkBookingCancelledByUser,
  isBookingCancelledByUser,
} from '../services/bookingService';
import { getCancelReasonsByStatus } from '../constants/cancelReasons';
import { styles } from './CancelBookingModal.styles';

const formatVND = (amount) => {
  return `${Number(amount || 0).toLocaleString('vi-VN')}đ`;
};

const CancelBookingModal = ({
  visible,
  bookingId,
  bookingStatus,
  onClose,
  onSuccess,
  onSubmitStart,
  onSubmitEnd,
}) => {
  const [isLoadingPreview, setIsLoadingPreview] = useState(true);
  const [previewData, setPreviewData] = useState(null);
  const [countdownSeconds, setCountdownSeconds] = useState(0);
  const [selectedReason, setSelectedReason] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const countdownTimerRef = useRef(null);
  const hasSucceededRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const onSubmitStartRef = useRef(onSubmitStart);
  onSubmitStartRef.current = onSubmitStart;
  const onSubmitEndRef = useRef(onSubmitEnd);
  onSubmitEndRef.current = onSubmitEnd;

  const handleClose = () => {
    if (isSubmitting) return;
    if (!hasSucceededRef.current) {
      unmarkBookingCancelledByUser(bookingId);
      onSubmitEndRef.current?.();
    }
    onClose?.();
  };

  // 1. Suy ra trạng thái tài xế nếu bookingStatus không được truyền vào
  // Chỉ tính lại khi bookingStatus hoặc reason_code thật sự đổi
  const derivedStatus = useMemo(() => {
    if (bookingStatus) return bookingStatus;
    if (previewData?.reason_code === 'pending_free') return 'pending';
    if (previewData?.reason_code) return 'accepted';
    return 'pending';
  }, [bookingStatus, previewData?.reason_code]);

  // 2. Danh sách lý do tính một lần theo derivedStatus, bọc useMemo để không tạo mảng mới mỗi render
  const cancellationReasons = useMemo(() => {
    return getCancelReasonsByStatus(derivedStatus);
  }, [derivedStatus]);

  // 3. Hàm tải thông tin phí xem trước
  // showLoading: true khi mở modal lần đầu; false khi tự động làm mới hoặc kiểm tra trước khi hủy
  const loadPreview = useCallback(async ({ showLoading = false } = {}) => {
    if (!bookingId) return null;
    if (showLoading) {
      setIsLoadingPreview(true);
    }
    try {
      const { data, error } = await getCancelFeePreview(bookingId);
      if (error) {
        if (showLoading) {
          if (Platform.OS === 'web') {
            window.alert(`Lỗi tính phí: ${mapCancelErrorMessage(error)}`);
            onCloseRef.current?.();
          } else {
            Alert.alert('Lỗi tính phí', mapCancelErrorMessage(error), [
              { text: 'Đóng', onPress: () => onCloseRef.current?.() },
            ]);
          }
        }
        return null;
      }

      setPreviewData(data);

      if (data?.free_until) {
        const diffMs = new Date(data.free_until).getTime() - Date.now();
        const secs = Math.max(0, Math.ceil(diffMs / 1000));
        setCountdownSeconds(secs);
      } else {
        setCountdownSeconds(0);
      }
      return data;
    } finally {
      if (showLoading) {
        setIsLoadingPreview(false);
      }
    }
  }, [bookingId]);

  // 4. (a) Chỉ gọi khi modal vừa mở: dependency CHỈ gồm visible và bookingId
  // Tuyệt đối không phụ thuộc vào selectedReason, note, hay danh sách lý do
  useEffect(() => {
    if (visible && bookingId) {
      hasSucceededRef.current = false;
      setSelectedReason('');
      setNote('');
      setIsSubmitting(false);
      loadPreview({ showLoading: true });
    } else {
      setPreviewData(null);
      setCountdownSeconds(0);
      setIsLoadingPreview(false);
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    }
  }, [visible, bookingId, loadPreview]);

  // 5. (b) Bộ đếm ngược thời gian miễn phí: khi về 0 tự động gọi lại preview trong nền
  // Không tạo lại timer mỗi giây; không hiện màn hình tải che nội dung
  useEffect(() => {
    if (!visible || countdownSeconds <= 0) {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      return;
    }

    countdownTimerRef.current = setInterval(() => {
      setCountdownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
          // Đếm ngược về 0 -> tải lại phí trong nền, giữ nguyên lựa chọn lý do & ghi chú
          loadPreview({ showLoading: false });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, [visible, countdownSeconds > 0, loadPreview]);

  // 6. Thực thi hủy chuyến sau khi đã xác nhận mức phí
  const executeCancel = async (confirmedFee) => {
    setIsSubmitting(true);
    const finalNote = selectedReason === 'other' ? note.trim() : null;

    const { data, error } = await cancelBookingWithReason(
      bookingId,
      selectedReason,
      finalNote
    );

    setIsSubmitting(false);

    if (error) {
      const errMsg = mapCancelErrorMessage(error);
      const isAlreadyCancelled =
        String(error?.message || error?.details || '').toLowerCase().includes('already_cancelled') ||
        String(errMsg).toLowerCase().includes('đã được hủy') ||
        String(errMsg).toLowerCase().includes('already');

      if (isAlreadyCancelled) {
        hasSucceededRef.current = true;
        onCloseRef.current?.();
        onSuccessRef.current?.({ status: 'cancelled' });
        return;
      }

      unmarkBookingCancelledByUser(bookingId);
      onSubmitEndRef.current?.();
      if (Platform.OS === 'web') {
        window.alert(`Không thể hủy chuyến: ${errMsg}`);
      } else {
        Alert.alert('Không thể hủy chuyến', errMsg);
      }
      return;
    }

    hasSucceededRef.current = true;

    const fee = data?.fee ?? confirmedFee ?? 0;
    const feePaid = data?.fee_paid ?? 0;

    let successMsg = 'Đã hủy chuyến.';
    if (fee > 0) {
      successMsg = `Đã hủy chuyến. Phí hủy: ${formatVND(fee)} (đã trừ ${formatVND(feePaid)} từ ví).`;
      if (feePaid < fee) {
        successMsg += ` Số dư ví không đủ nên chỉ trừ ${formatVND(feePaid)}.`;
      }
    }

    if (Platform.OS === 'web') {
      window.alert(successMsg);
      onCloseRef.current?.();
      onSuccessRef.current?.(data);
      return;
    }

    Alert.alert('Thành công', successMsg, [
      {
        text: 'OK',
        onPress: () => {
          onCloseRef.current?.();
          onSuccessRef.current?.(data);
        },
      },
    ]);
  };

  // 7. (c) Xử lý khi bấm nút "Xác nhận hủy":
  // Ngay trước khi gọi hủy, gọi preview lại 1 lần trong nền (khóa nút).
  // Nếu phí đổi thì hỏi lại khách; nếu phí không đổi thì hủy luôn.
  const handleConfirmCancel = async () => {
    if (!selectedReason || isSubmitting) return;

    // Báo cho màn cha đặt cờ userCancelledRef = true ngay trước khi gửi yêu cầu hủy
    onSubmitStartRef.current?.();

    // Khóa nút để chống bấm đúp
    setIsSubmitting(true);

    const displayedFee = Number(previewData?.fee || 0);

    // Gọi lại preview kiểm tra giá cước thực tế mới nhất
    const freshPreview = await loadPreview({ showLoading: false });
    const freshFee = Number(freshPreview?.fee || 0);

    // Nếu phí thay đổi so với phí đang hiển thị trên màn hình
    if (freshPreview && freshFee !== displayedFee) {
      setIsSubmitting(false);
      const feeChangeMsg = `Phí hủy đã thay đổi thành ${formatVND(freshFee)}. Bạn có muốn tiếp tục?`;

      if (Platform.OS === 'web') {
        const proceed = window.confirm(`Phí hủy đã thay đổi\n${feeChangeMsg}`);
        if (proceed) {
          executeCancel(freshFee);
        } else {
          unmarkBookingCancelledByUser(bookingId);
          onSubmitEndRef.current?.();
        }
        return;
      }

      Alert.alert(
        'Phí hủy đã thay đổi',
        feeChangeMsg,
        [
          {
            text: 'Giữ chuyến',
            style: 'cancel',
            onPress: () => {
              unmarkBookingCancelledByUser(bookingId);
              onSubmitEndRef.current?.();
            },
          },
          {
            text: 'Vẫn hủy',
            style: 'destructive',
            onPress: () => executeCancel(freshFee),
          },
        ]
      );
      return;
    }

    // Nếu phí không đổi -> tiến hành hủy ngay
    await executeCancel(freshFee);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={handleClose}
        />
        <View style={styles.modalContainer}>
          <View style={styles.dragHandle} />

          <View style={styles.header}>
            <Text style={styles.title}>Hủy chuyến</Text>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={handleClose}
              disabled={isSubmitting}
            >
              <Ionicons name="close" size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          {isLoadingPreview ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#2563EB" />
              <Text style={styles.loadingText}>Đang tính toán phí hủy...</Text>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Hộp thông tin phí hủy */}
              <View
                style={[
                  styles.feeBox,
                  previewData?.free ? styles.feeBoxFree : styles.feeBoxPaid,
                ]}
              >
                <View style={styles.feeRow}>
                  <Ionicons
                    name={
                      previewData?.free
                        ? 'shield-checkmark-outline'
                        : 'alert-circle-outline'
                    }
                    size={20}
                    color={previewData?.free ? '#15803D' : '#C2410C'}
                  />
                  <Text
                    style={[
                      styles.feeTitle,
                      previewData?.free
                        ? styles.feeTitleFree
                        : styles.feeTitlePaid,
                    ]}
                  >
                    {previewData?.free
                      ? countdownSeconds > 0
                        ? `Miễn phí hủy trong ${countdownSeconds} giây nữa`
                        : 'Hủy chuyến miễn phí'
                      : `Phí hủy chuyến: ${formatVND(previewData?.fee || 10000)}`}
                  </Text>
                </View>
                {!previewData?.free && (
                  <Text style={styles.feeSubtitle}>
                    Phí được trừ từ ví của bạn (tối đa bằng số dư hiện có).
                  </Text>
                )}
              </View>

              {/* Danh sách lý do hủy */}
              <Text style={styles.sectionTitle}>Vui lòng chọn lý do hủy:</Text>
              <View style={styles.reasonsList}>
                {cancellationReasons.map((reason) => {
                  const isSelected = selectedReason === reason.id;
                  return (
                    <TouchableOpacity
                      key={reason.id}
                      style={[
                        styles.reasonItem,
                        isSelected && styles.reasonItemSelected,
                      ]}
                      activeOpacity={0.7}
                      onPress={() => setSelectedReason(reason.id)}
                      disabled={isSubmitting}
                    >
                      <View
                        style={[
                          styles.radioCircle,
                          isSelected && styles.radioCircleSelected,
                        ]}
                      >
                        {isSelected && <View style={styles.radioDot} />}
                      </View>
                      <Text
                        style={[
                          styles.reasonText,
                          isSelected && styles.reasonTextSelected,
                        ]}
                      >
                        {reason.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Ô nhập ghi chú khi chọn 'Lý do khác' */}
              {selectedReason === 'other' && (
                <View style={styles.noteInputContainer}>
                  <TextInput
                    style={styles.noteInput}
                    placeholder="Nhập lý do khác (tối đa 200 ký tự)..."
                    placeholderTextColor="#94A3B8"
                    multiline
                    maxLength={200}
                    value={note}
                    onChangeText={setNote}
                    editable={!isSubmitting}
                  />
                  <Text style={styles.charCount}>{note.length}/200</Text>
                </View>
              )}

              {/* Nút hành động */}
              <View style={styles.actions}>
                <TouchableOpacity
                  style={styles.keepButton}
                  onPress={handleClose}
                  disabled={isSubmitting}
                >
                  <Text style={styles.keepText}>Giữ chuyến</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.confirmButton,
                    (!selectedReason || isSubmitting) &&
                      styles.confirmButtonDisabled,
                  ]}
                  onPress={handleConfirmCancel}
                  disabled={!selectedReason || isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.confirmText}>Xác nhận hủy</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default CancelBookingModal;
