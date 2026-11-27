import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { getMyBookings } from '../services/bookingService';
import { supabase } from '../services/supabaseClient';

const ACTIVE_STATUSES = ['pending', 'accepted', 'arrived', 'in_progress'];

const STATUS_TEXT = {
  pending: 'Đang tìm tài xế...',
  accepted: 'Tài xế đã nhận cuốc',
  arrived: 'Tài xế đã đến điểm đón',
  in_progress: 'Đang trong chuyến đi',
};

const RecentTripCard = () => {
  const navigation = useNavigation();
  const [activeTrip, setActiveTrip] = useState(null);

  const fetchActive = async () => {
    try {
      const { data } = await getMyBookings();
      if (Array.isArray(data) && data.length > 0) {
        const found = data.find((b) => ACTIVE_STATUSES.includes(b.status));
        setActiveTrip(found || data[0] || null);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchActive();
    if (!supabase) return;
    const channel = supabase
      .channel(`home_bookings_${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        fetchActive();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  if (!activeTrip) return null;

  const isActive = ACTIVE_STATUSES.includes(activeTrip.status);

  return (
    <View style={[styles.cardContainer, isActive && styles.activeBorder]}>
      {/* Thanh trạng thái phía trên card */}
      <View style={styles.topRow}>
        <View style={[styles.badge, isActive && styles.activeBadge]}>
          <Text style={[styles.badgeText, isActive && styles.activeBadgeText]}>
            {isActive ? 'Chuyến đang diễn ra' : 'Chuyến gần đây'}
          </Text>
        </View>
        <Ionicons
          name={isActive ? 'navigate-circle' : 'time-outline'}
          size={20}
          color={isActive ? '#16A34A' : '#9CA3AF'}
        />
      </View>

      {/* Thông tin chuyến đi */}
      <Text style={styles.tripTitle} numberOfLines={1}>
        {activeTrip.dropoff_address || 'Điểm đến'}
      </Text>
      <Text style={styles.tripTime}>
        {isActive
          ? STATUS_TEXT[activeTrip.status] || 'Đang thực hiện'
          : `Trạng thái: ${activeTrip.status === 'completed' ? 'Đã hoàn thành' : 'Đã kết thúc'}`}
      </Text>

      {/* Nút hành động */}
      <TouchableOpacity
        style={[styles.actionButton, isActive && styles.activeButton]}
        activeOpacity={0.7}
        onPress={() => {
          if (isActive) {
            navigation.navigate(NavigationName.TripTracking, { bookingId: activeTrip.id });
          } else {
            navigation.navigate(NavigationName.Activity);
          }
        }}
      >
        <Text style={[styles.actionButtonText, isActive && styles.activeButtonText]}>
          {isActive ? 'Theo dõi chuyến đi ngay' : 'Xem lịch sử chuyến'}
        </Text>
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
  activeBorder: {
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: '#F8FAFC',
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
  activeBadge: {
    backgroundColor: '#DCFCE7',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2563EB',
  },
  activeBadgeText: {
    color: '#16A34A',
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
  activeButton: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  actionButtonText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '600',
  },
  activeButtonText: {
    color: '#FFFFFF',
  },
});

export default RecentTripCard;
