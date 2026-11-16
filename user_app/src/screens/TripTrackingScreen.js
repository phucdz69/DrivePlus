import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  SafeAreaView,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import GoongMap from '../components/GoongMap';
import { useMyLocation } from '../hooks/useMyLocation';
import CancelReasonModal from '../components/CancelReasonModal';
import { cancelBooking, getMyBookingDriver } from '../services/bookingService';
import { getDirections } from '../services/goongService';
import { getDistanceKm } from '../services/locationService';
import {
  getDriverLocation,
  getMyBooking,
  subscribeToBooking,
  subscribeToDriverLocation,
} from '../services/trackingService';
import { formatPrice } from '../utils/pricing';
import { styles } from './TripTrackingScreen.styles';

const POLL_MS = 5000; // đường dự phòng: hỏi vị trí tài xế mỗi 5 giây
const STALE_MS = 60000; // quá 1 phút chưa có vị trí mới thì cảnh báo
const AVERAGE_SPEED_KMH = 25; // ước lượng thời gian đến nơi theo đường chim bay, chỉ mang tính tham khảo

const STEPS = ['Tài xế đang đến', 'Tài xế đã đến', 'Đang di chuyển'];
const STATUS_STEP = { accepted: 0, arrived: 1, in_progress: 2, completed: 3 };
const SERVICE_TITLE = { car: 'Đặt xe', hire_driver: 'Thuê tài xế', airport: 'Xe sân bay' };
const ACTIVE = ['accepted', 'arrived', 'in_progress'];

const toPoint = (lat, lng) => (lat == null || lng == null ? null : { lat: Number(lat), lng: Number(lng) });

const etaText = (km) => {
  if (km == null) return null;
  const minutes = Math.max(1, Math.round((km / AVERAGE_SPEED_KMH) * 60));
  return `${km.toFixed(1).replace('.', ',')} km • khoảng ${minutes} phút`;
};

// Theo dõi chuyến: mũi tên tài xế và mũi tên của bạn di chuyển mượt trên bản đồ theo thời gian thực.
export default function TripTrackingScreen() {
  const navigation = useNavigation();
  const { params = {} } = useRoute();
  const { height } = useWindowDimensions();
  const bookingId = params.bookingId;

  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [driverInfo, setDriverInfo] = useState(null);
  const [driver, setDriver] = useState(null); // { lat, lng, heading, speed, at }
  const [routeLine, setRouteLine] = useState(null);
  const [followDriver, setFollowDriver] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [cancelOpen, setCancelOpen] = useState(false);
  const lastAt = useRef(0);

  const status = booking?.status ?? null;
  const isActive = ACTIVE.includes(status);
  const { location: me, error: meError } = useMyLocation({ enabled: isActive || status === 'pending' });

  // Cập nhật vị trí tài xế chỉ khi mới hơn bản đang có (broadcast và đường dự phòng có thể về lệch thứ tự).
  const acceptDriver = useCallback((next) => {
    const at = next.at ?? Date.now();
    if (at < lastAt.current) return;
    lastAt.current = at;
    setDriver({ lat: next.lat, lng: next.lng, heading: next.heading ?? null, speed: next.speed ?? null, at });
  }, []);

  // Tải chuyến và theo dõi đổi trạng thái (tài xế nhận, đến nơi, bắt đầu, hoàn thành)
  useEffect(() => {
    let cancelled = false;
    getMyBooking(bookingId).then(({ data }) => {
      if (cancelled) return;
      setBooking(data);
      setLoading(false);
    });
    const stop = subscribeToBooking(bookingId, (row) => setBooking((current) => ({ ...(current ?? {}), ...row })));
    return () => {
      cancelled = true;
      stop();
    };
  }, [bookingId]);

  // Thông tin tài xế khi chuyến đã có người nhận
  const hasDriver = Boolean(booking?.driver_id);
  useEffect(() => {
    if (!hasDriver) return undefined;
    let cancelled = false;
    getMyBookingDriver(bookingId).then(({ data }) => {
      if (!cancelled && data) setDriverInfo(data);
    });
    return () => {
      cancelled = true;
    };
  }, [bookingId, hasDriver]);

  // Vị trí tài xế: Broadcast (mượt) + hỏi định kỳ (dự phòng)
  useEffect(() => {
    if (!isActive) return undefined;
    let cancelled = false;
    const poll = async () => {
      const { data } = await getDriverLocation(bookingId);
      if (cancelled || !data || data.lat == null) return;
      acceptDriver({
        lat: data.lat,
        lng: data.lng,
        heading: data.heading,
        at: data.updated_at ? Date.parse(data.updated_at) : Date.now(),
      });
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    const stop = subscribeToDriverLocation(bookingId, (payload) =>
      acceptDriver({ lat: payload.lat, lng: payload.lng, heading: payload.heading, speed: payload.speed, at: payload.ts ?? Date.now() })
    );
    return () => {
      cancelled = true;
      clearInterval(timer);
      stop();
    };
  }, [bookingId, isActive, acceptDriver]);

  // Đồng hồ để cập nhật "cập nhật X giây trước"
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  const pickup = useMemo(() => toPoint(booking?.pickup_lat, booking?.pickup_lng), [booking?.pickup_lat, booking?.pickup_lng]);
  const destination = useMemo(
    () => toPoint(booking?.dropoff_lat, booking?.dropoff_lng),
    [booking?.dropoff_lat, booking?.dropoff_lng]
  );

  // Tuyến đường điểm đón -> điểm đến, tính một lần (tiết kiệm hạn mức Goong)
  useEffect(() => {
    if (!pickup || !destination) return undefined;
    let cancelled = false;
    getDirections(pickup, destination).then(({ data }) => {
      if (!cancelled) setRouteLine(data?.polyline ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [pickup, destination]);

  const target = status === 'in_progress' ? destination : pickup;
  const distanceKm =
    driver && target ? getDistanceKm({ latitude: driver.lat, longitude: driver.lng }, { latitude: target.lat, longitude: target.lng }) : null;
  const step = STATUS_STEP[status] ?? -1;
  const ageSeconds = driver ? Math.max(0, Math.round((now - driver.at) / 1000)) : null;
  const stale = ageSeconds != null && ageSeconds * 1000 > STALE_MS;

  const call = () => driverInfo?.phone && Linking.openURL(`tel:${driverInfo.phone}`);

  // Khách chỉ hủy được khi chưa lên xe (pending/accepted/arrived)
  const canCancel = ['pending', 'accepted', 'arrived'].includes(status);

  const confirmCancel = async (reason, note) => {
    const { error } = await cancelBooking(bookingId, reason, note);
    setCancelOpen(false);
    if (error) {
      Alert.alert('Không hủy được', 'Chuyến này có thể đã bắt đầu hoặc đã đổi trạng thái.');
      return;
    }
    setBooking((current) => ({ ...(current ?? {}), status: 'cancelled' }));
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#2563EB" />
      </SafeAreaView>
    );
  }

  if (!booking) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.emptyText}>Không tìm thấy chuyến này.</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.primaryText}>Quay lại</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Quay lại">
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Theo dõi chuyến</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={[styles.mapWrap, { height: height * 0.45 }]}>
        <GoongMap
          style={styles.map}
          pickup={pickup}
          destination={destination}
          routeLine={routeLine}
          driver={isActive ? driver : null}
          me={me}
          follow={followDriver ? 'driver' : null}
        />
        {isActive ? (
          <TouchableOpacity
            style={[styles.followChip, followDriver && styles.followChipOn]}
            onPress={() => setFollowDriver((value) => !value)}
            accessibilityRole="switch"
            accessibilityState={{ checked: followDriver }}
          >
            <Ionicons name="navigate" size={14} color={followDriver ? '#FFFFFF' : '#2563EB'} />
            <Text style={[styles.followText, followDriver && styles.followTextOn]}>Bám theo tài xế</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.legend}>
          <View style={[styles.legendDot, { backgroundColor: '#0047FF' }]} />
          <Text style={styles.legendText}>Tài xế</Text>
          <View style={[styles.legendDot, { backgroundColor: '#16A34A' }]} />
          <Text style={styles.legendText}>Bạn</Text>
        </View>
      </View>

      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
        {status === 'pending' ? (
          <View style={styles.waitBox}>
            <ActivityIndicator color="#2563EB" />
            <Text style={styles.waitText}>Đang tìm tài xế cho {SERVICE_TITLE[booking.service_type] ?? 'chuyến'} của bạn…</Text>
          </View>
        ) : null}

        {status === 'cancelled' ? <Text style={styles.cancelled}>Chuyến này đã bị hủy.</Text> : null}

        {step >= 0 ? (
          <>
            <View style={styles.stepRow}>
              {STEPS.map((label, index) => (
                <View key={label} style={styles.stepItem}>
                  <View style={[styles.stepDot, index <= step && styles.stepDotOn]} />
                  <Text style={[styles.stepLabel, index <= step && styles.stepLabelOn]}>{label}</Text>
                </View>
              ))}
            </View>

            {isActive ? (
              <View style={styles.etaBox}>
                <Text style={styles.etaTitle}>{status === 'in_progress' ? 'Còn lại tới điểm đến' : 'Tài xế cách điểm đón'}</Text>
                <Text style={styles.etaValue}>{etaText(distanceKm) ?? 'Đang chờ vị trí của tài xế…'}</Text>
                {ageSeconds != null ? (
                  <Text style={[styles.etaAge, stale && styles.etaStale]}>
                    {stale ? `Chưa có vị trí mới ${ageSeconds} giây` : `Cập nhật ${ageSeconds} giây trước`}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

        {driverInfo ? (
          <View style={styles.driverBox}>
            <View style={styles.driverAvatar}>
              <Text style={styles.driverAvatarText}>{(driverInfo.full_name ?? '?').trim().charAt(0).toUpperCase()}</Text>
            </View>
            <View style={styles.driverCopy}>
              <Text style={styles.driverName}>{driverInfo.full_name ?? 'Tài xế DrivePlus'}</Text>
              <Text style={styles.driverMeta} numberOfLines={1}>
                {[driverInfo.vehicle_plate, [driverInfo.vehicle_make, driverInfo.vehicle_model].filter(Boolean).join(' ')]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
            </View>
            {driverInfo.phone && isActive ? (
              <TouchableOpacity style={styles.callBtn} onPress={call} accessibilityLabel="Gọi tài xế">
                <Ionicons name="call" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <View style={styles.tripBox}>
          <Text style={styles.label}>ĐIỂM ĐÓN</Text>
          <Text style={styles.address}>{booking.pickup_address}</Text>
          {booking.dropoff_address ? (
            <>
              <Text style={[styles.label, styles.labelGap]}>ĐIỂM ĐẾN</Text>
              <Text style={styles.address}>{booking.dropoff_address}</Text>
            </>
          ) : null}
          {booking.estimated_price != null ? (
            <Text style={styles.price}>{formatPrice(booking.estimated_price)}</Text>
          ) : null}
        </View>

        {meError ? <Text style={styles.hint}>{meError}</Text> : null}

        {canCancel ? (
          <TouchableOpacity style={styles.cancelBtn} onPress={() => setCancelOpen(true)} activeOpacity={0.85}>
            <Text style={styles.cancelBtnText}>Hủy chuyến</Text>
          </TouchableOpacity>
        ) : null}

        {status === 'completed' ? (
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() =>
              navigation.navigate(NavigationName.Rating, { bookingId: booking.id, driverId: booking.driver_id })
            }
            activeOpacity={0.85}
          >
            <Text style={styles.primaryText}>Đánh giá tài xế</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <CancelReasonModal visible={cancelOpen} onClose={() => setCancelOpen(false)} onConfirm={confirmCancel} />
    </SafeAreaView>
  );
}
