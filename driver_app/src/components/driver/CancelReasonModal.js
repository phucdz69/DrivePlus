import React from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { styles } from './CancelReasonModal.styles';

// Lý do hủy khớp CHECK của booking_cancellations.reason (proposal 011).
const REASONS = [
  { value: 'customer_no_show', label: 'Khách không liên lạc được / vắng mặt', hint: 'Sau khi chờ đủ 5 phút' },
  { value: 'vehicle_issue', label: 'Xe gặp sự cố', hint: null },
  { value: 'safety', label: 'Lo ngại về an toàn', hint: null },
  { value: 'other', label: 'Lý do khác', hint: null },
];

export default function CancelReasonModal({ visible, onSelect, onClose }) {
  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Lý do hủy chuyến</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng">
              <Text style={styles.close}>Đóng</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.rowHint}>
            Mỗi lần hủy chuyến bị trừ điểm trong 30 ngày, làm giảm khả năng nhận chuyến sau này.
          </Text>
          {REASONS.map((reason) => (
            <TouchableOpacity
              key={reason.value}
              style={styles.row}
              onPress={() => onSelect(reason.value)}
              accessibilityRole="button"
            >
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>{reason.label}</Text>
                {reason.hint ? <Text style={styles.rowHint}>{reason.hint}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.slate400} />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );
}
