import React from 'react';
import { Modal, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PrimaryButton from '../ui/PrimaryButton';
import { formatPrice } from '../../utils/pricing';
import { SERVICE_LABEL } from '../../constants/bookingStatus';
import { colors } from '../../theme';
import { styles } from './TripSummarySheet.styles';

const durationMinutes = (booking) => {
  if (!booking?.started_at || !booking?.completed_at) return null;
  return Math.max(1, Math.round((new Date(booking.completed_at) - new Date(booking.started_at)) / 60000));
};

// Tổng kết sau khi hoàn thành chuyến.
export default function TripSummarySheet({ visible, booking, onClose }) {
  const fare = Number(booking?.estimated_price ?? 0);
  const minutes = durationMinutes(booking);

  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <Ionicons name="checkmark-circle" size={56} color={colors.success} />
          <Text style={styles.title}>Hoàn thành chuyến</Text>
          <Text style={styles.service}>{booking ? SERVICE_LABEL[booking.service_type] : ''}</Text>

          <Text style={styles.total}>{formatPrice(fare) || '0đ'}</Text>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>Quãng đường</Text>
            <Text style={styles.rowValue}>{booking?.distance_km != null ? `${booking.distance_km} km` : '—'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Thời gian</Text>
            <Text style={styles.rowValue}>{minutes != null ? `${minutes} phút` : '—'}</Text>
          </View>

          <PrimaryButton title="Về trang chính" onPress={onClose} style={styles.button} />
        </View>
      </View>
    </Modal>
  );
}
