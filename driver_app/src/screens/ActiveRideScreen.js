import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useDriverSession } from '../context/DriverSessionContext';
import { useDriverLocation } from '../hooks/useDriverLocation';
import { PHASE, deriveNextAction } from '../state/rideMachine';
import { getBookingContact } from '../services/bookingApi';
import { getDirections } from '../services/goongService';
import { getLastLocation } from '../services/locationTracking';
import { getErrorMessage } from '../utils/errors';
import { confirmAction, notify } from '../utils/notify';
import { formatPrice } from '../utils/pricing';
import { SERVICE_LABEL, STATUS_UI } from '../constants/bookingStatus';
import NavigationName from '../constants/NavigationName';
import DriverMap from '../components/driver/DriverMap';
import SwipeActionButton from '../components/driver/SwipeActionButton';
import HandoverModal from '../components/driver/HandoverModal';
import CancelReasonModal from '../components/driver/CancelReasonModal';
import TripSummarySheet from '../components/driver/TripSummarySheet';
import ScreenHeader from '../components/ui/ScreenHeader';
import StatusBadge from '../components/ui/StatusBadge';
import FooterBar from '../components/ui/FooterBar';
import PrimaryButton from '../components/ui/PrimaryButton';
import Card from '../components/ui/Card';
import { colors } from '../theme';
import { styles } from './ActiveRideScreen.styles';

const CANCELLABLE = ['accepted', 'arrived'];

export default function ActiveRideScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const { height } = useWindowDimensions();
  const session = useDriverSession();
  const location = useDriverLocation();
  const { booking, phase, error } = session;

  const [contact, setContact] = useState(null);
  const [routeLine, setRouteLine] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [handoverVisible, setHandoverVisible] = useState(false);
  const [cancelVisible, setCancelVisible] = useState(false);

  const bookingId = booking?.id ?? null;
  const status = booking?.status ?? null;
  const stops = Array.isArray(booking?.stops) ? booking.stops : [];
  const activeStopIndex = stops.findIndex((s) => s?.status !== 'completed');
  const activeStop = activeStopIndex !== -1 ? stops[activeStopIndex] : null;

  // Xác định đích đến hiện tại (Target) và toạ độ đến (TargetCoord)
  let targetType = 'pickup';
  let targetLabel = 'ĐIỂM ĐÓN';
  let targetAddress = booking?.pickup_address;
  let targetCoord = { lat: booking?.pickup_lat, lng: booking?.pickup_lng };

  if (status === 'in_progress') {
    if (activeStop) {
      targetType = 'stop';
      const isPickupStop = activeStop.type === 'pickup';
      targetLabel = `ĐIỂM DỪNG ${activeStopIndex + 1}/${stops.length} (${isPickupStop ? 'ĐÓN THÊM' : 'TRẢ KHÁCH'})`;
      targetAddress = activeStop.address;
      targetCoord = { lat: activeStop.lat, lng: activeStop.lng };
    } else {
      targetType = 'dropoff';
      targetLabel = stops.length > 0 ? 'ĐIỂM ĐẾN CUỐI CÙNG' : 'ĐIỂM ĐẾN';
      targetAddress = booking?.dropoff_address;
      targetCoord = { lat: booking?.dropoff_lat, lng: booking?.dropoff_lng };
    }
  }

  const hasLocation = Boolean(location);

  // Không còn chuyến (khách hủy, tài xế hủy, đã đóng tổng kết) thì về màn chính.
  useEffect(() => {
    if (booking) return;
    if (error === 'CUSTOMER_CANCELLED') notify('Chuyến đã bị hủy', getErrorMessage(error));
    navigation.navigate(NavigationName.DriverTabs);
  }, [booking, error, navigation]);

  // Thông tin khách: lấy một lần sau khi nhận chuyến.
  useEffect(() => {
    if (!bookingId) return undefined;
    let cancelled = false;
    getBookingContact(bookingId).then(({ data }) => {
      if (!cancelled) setContact(data);
    });
    return () => {
      cancelled = true;
    };
  }, [bookingId]);

  // Tuyến đường chỉ tính lại khi đổi chặng (tiết kiệm hạn mức Goong), không tính mỗi lần GPS đổi.
  useEffect(() => {
    if (!bookingId || targetCoord.lat == null) return undefined;
    let cancelled = false;
    const here = getLastLocation();

    const from = here && here.latitude != null ? { lat: here.latitude, lng: here.longitude } : { lat: booking.pickup_lat, lng: booking.pickup_lng };
    const to = targetCoord;
    if (!from || to.lat == null || from.lat == null) return undefined;

    getDirections(from, to).then(({ data }) => {
      if (cancelled) return;
      setRouteLine(data?.polyline ?? null);
      setRouteInfo(data ? { distanceKm: data.distanceKm, durationMin: data.durationMin } : null);
    });
    return () => {
      cancelled = true;
    };
  }, [bookingId, targetType, activeStopIndex, status]);

  if (!booking) return null;

  const isWorking = phase === PHASE.ADVANCING || phase === PHASE.SYNCING;
  const isCompleted = status === 'completed';
  const headerTitle = STATUS_UI[status]?.label ?? 'Chuyến đang chạy';
  const details = booking.details ?? {};

  // Hành động tiếp theo theo quy trình từng chặng
  let customAction = null;
  if (!isCompleted) {
    if (status === 'accepted') {
      customAction = {
        label: 'Đã đến điểm đón',
        nextStatus: 'arrived',
        onComplete: () => session.advance('arrived'),
      };
    } else if (status === 'arrived') {
      if (booking.service_type === 'hire_driver') {
        customAction = {
          label: 'Chụp ảnh bàn giao xe',
          requiresHandover: 'pickup',
          nextStatus: 'in_progress',
          onPress: () => setHandoverVisible(true),
        };
      } else {
        customAction = {
          label: 'Bắt đầu chuyến',
          nextStatus: 'in_progress',
          onComplete: () => session.advance('in_progress'),
        };
      }
    } else if (status === 'in_progress') {
      if (activeStop) {
        if (activeStop.status !== 'arrived') {
          customAction = {
            label: activeStop.type === 'pickup'
              ? `Đã đến điểm đón ${activeStopIndex + 1}`
              : `Đã đến điểm trả ${activeStopIndex + 1}`,
            onComplete: () => session.advanceStop(activeStopIndex, 'arrive'),
          };
        } else {
          customAction = {
            label: activeStop.type === 'pickup'
              ? `Đón xong điểm ${activeStopIndex + 1} • Tiếp tục`
              : `Đã trả khách điểm ${activeStopIndex + 1} • Tiếp tục`,
            onComplete: () => session.advanceStop(activeStopIndex, 'complete'),
          };
        }
      } else {
        if (booking.service_type === 'hire_driver') {
          customAction = {
            label: 'Chụp ảnh trả xe',
            requiresHandover: 'return',
            nextStatus: 'completed',
            onPress: () => setHandoverVisible(true),
          };
        } else {
          customAction = {
            label: 'Hoàn thành chuyến',
            nextStatus: 'completed',
            onComplete: () => session.advance('completed'),
          };
        }
      }
    }
  }

  const next = customAction;

  const call = () => contact?.phone && Linking.openURL(`tel:${contact.phone}`);
  const message = () => contact?.phone && Linking.openURL(`sms:${contact.phone}`);

  const handleCancelReason = (reason) => {
    setCancelVisible(false);
    confirmAction({
      title: 'Hủy chuyến',
      message: 'Hủy không có lý do hợp lệ sẽ tính vào tỷ lệ hủy của bạn. Tiếp tục?',
      confirmText: 'Hủy chuyến',
      destructive: true,
      onConfirm: async () => {
        const { error: cancelError } = await session.cancelTrip(reason);
        if (cancelError) notify('Chưa hủy được', getErrorMessage(cancelError));
      },
    });
  };

  const handleHandoverSubmitted = async () => {
    setHandoverVisible(false);
    const targetNext =
      customAction?.nextStatus ?? (status === 'arrived' ? 'in_progress' : status === 'in_progress' ? 'completed' : null);
    if (targetNext) {
      const res = await session.advance(targetNext);
      if (res?.error) {
        notify('Chưa chuyển bước được', getErrorMessage(res.error, res.error?.message));
      }
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={headerTitle} onBack={() => navigation.navigate(NavigationName.DriverTabs)} />

      <DriverMap
        style={{ height: height * 0.38 }}
        driver={location ? { lat: location.latitude, lng: location.longitude, heading: location.heading, speed: location.speed } : null}
        follow="driver"
        pickup={{ lat: booking.pickup_lat, lng: booking.pickup_lng }}
        destination={targetCoord?.lat != null ? targetCoord : null}
        routeLine={routeLine}
      />

      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
        <View style={styles.titleRow}>
          <Text style={styles.service}>{SERVICE_LABEL[booking.service_type]}</Text>
          <StatusBadge status={status} />
        </View>
        {routeInfo ? (
          <Text style={styles.routeChip}>
            {routeInfo.durationMin} phút • {routeInfo.distanceKm} km
          </Text>
        ) : null}

        <Card style={styles.card}>
          <Text style={styles.label}>{targetLabel}</Text>
          <Text style={styles.address}>{targetAddress ?? 'Theo yêu cầu của khách'}</Text>
          <Text style={styles.price}>{formatPrice(booking.estimated_price) || 'Chờ báo giá'}</Text>
        </Card>

        {stops.length > 0 && (
          <Card style={styles.card}>
            <Text style={styles.label}>LỘ TRÌNH ĐIỂM DỪNG ({stops.length} ĐIỂM)</Text>
            {stops.map((s, idx) => {
              const isCurrent = activeStopIndex === idx && status === 'in_progress';
              const isDone = s.status === 'completed';
              const isArrived = s.status === 'arrived';
              return (
                <View
                  key={`stop_${idx}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    marginTop: 8,
                    paddingTop: 8,
                    borderTopWidth: idx > 0 ? 1 : 0,
                    borderTopColor: '#F1F5F9',
                  }}
                >
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: isDone ? '#16A34A' : isCurrent ? '#2563EB' : '#EA580C',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 8,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>{idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: '#1E293B' }} numberOfLines={1}>
                      {s.address}
                    </Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: isDone ? '#DCFCE7' : isArrived ? '#FFEDD5' : isCurrent ? '#DBEAFE' : '#F1F5F9',
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 4,
                      marginLeft: 6,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: '700',
                        color: isDone ? '#16A34A' : isArrived ? '#C2410C' : isCurrent ? '#2563EB' : '#64748B',
                      }}
                    >
                      {isDone ? (s.type === 'pickup' ? '✓ Đã đón' : '✓ Đã trả') : isArrived ? '📍 Đã đến' : isCurrent ? '🚗 Đang đến' : 'Chờ tới'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        <Card style={styles.card}>
          <Text style={styles.label}>KHÁCH HÀNG</Text>
          <Text style={styles.address}>{contact?.full_name ?? 'Đang tải…'}</Text>
          {contact?.phone ? (
            <View style={styles.contactRow}>
              <TouchableOpacity style={styles.contactButton} onPress={call} accessibilityRole="button" accessibilityLabel="Gọi khách">
                <Ionicons name="call" size={18} color={colors.blue600} />
                <Text style={styles.contactText}>Gọi</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.contactButton} onPress={message} accessibilityRole="button" accessibilityLabel="Nhắn tin cho khách">
                <Ionicons name="chatbubble" size={18} color={colors.blue600} />
                <Text style={styles.contactText}>Nhắn tin</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </Card>

        {booking.service_type === 'airport' && details.flight_number ? (
          <Card style={styles.card}>
            <Text style={styles.label}>CHUYẾN BAY</Text>
            <Text style={styles.address}>{details.flight_number}</Text>
          </Card>
        ) : null}

        {booking.service_type === 'hire_driver' && details.support ? (
          <Card style={styles.card}>
            <Text style={styles.label}>HỖ TRỢ ĐẶC BIỆT</Text>
            <Text style={styles.address}>
              {[
                details.support.alcohol && 'Khách đã uống rượu bia',
                details.support.children && 'Đi cùng trẻ em',
                details.support.pregnant && 'Có phụ nữ mang thai',
              ]
                .filter(Boolean)
                .join(' • ') || 'Không có'}
            </Text>
          </Card>
        ) : null}

        {CANCELLABLE.includes(status) ? (
          <TouchableOpacity style={styles.cancelLink} onPress={() => setCancelVisible(true)} accessibilityRole="button">
            <Text style={styles.cancelText}>Hủy chuyến</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {customAction && !isCompleted ? (
        <FooterBar>
          {customAction.requiresHandover ? (
            <PrimaryButton title={customAction.label} onPress={customAction.onPress} loading={isWorking} />
          ) : (
            <SwipeActionButton label={customAction.label} onComplete={customAction.onComplete} loading={isWorking} />
          )}
        </FooterBar>
      ) : null}

      {next?.requiresHandover ? (
        <HandoverModal
          key={`${bookingId}:${next.requiresHandover}`}
          visible={handoverVisible}
          phase={next.requiresHandover}
          booking={booking}
          userId={user?.id}
          onClose={() => setHandoverVisible(false)}
          onSubmitted={handleHandoverSubmitted}
        />
      ) : null}

      <CancelReasonModal visible={cancelVisible} onSelect={handleCancelReason} onClose={() => setCancelVisible(false)} />

      <TripSummarySheet
        visible={isCompleted}
        booking={booking}
        onClose={() => {
          session.dismissSummary();
        }}
      />
    </SafeAreaView>
  );
}
