import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const RecentTripCard = () => {
  return (
    <View style={styles.cardContainer}>
      {/* Thanh trạng thái phía trên card */}
      <View style={styles.topRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Chuyến gần đây</Text>
        </View>
        <Ionicons name="time-outline" size={18} color="#9CA3AF" />
      </View>

      {/* Thông tin chuyến đi */}
      <Text style={styles.tripTitle}>Văn phòng 2</Text>
      <Text style={styles.tripTime}>Hôm qua, 18:30</Text>

      {/* Nút hành động phụ */}
      <TouchableOpacity style={styles.actionButton} activeOpacity={0.7}>
        <Text style={styles.actionButtonText}>Tiếp tục hành trình</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2563EB',
  },
  tripTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 2,
  },
  tripTime: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 14,
  },
  actionButton: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '600',
  },
});

export default RecentTripCard;