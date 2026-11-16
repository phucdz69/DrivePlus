import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import {
  getMyBookings,
  cancelBooking,
  getMyBookingDriver,
  subscribeToMyBookings,
  retryPrivateBooking,
  releasePrivateBooking,
} from '../services/bookingService';
import { getMyRatedBookingIds } from '../services/ratingService';
import {
  approveMaintenanceQuote,
  cancelMaintenanceAppointment,
  getMyMaintenanceAppointments,
  getMyMaintenanceDriver,
  subscribeToMyMaintenance,
} from '../services/maintenanceService';
import CancelReasonModal from '../components/CancelReasonModal';
import { styles } from './ActivityScreen.styles';

const SERVICE_LABEL = {
  car: 'Đặt xe',
  hire_driver: 'Thuê tài xế',
  airport: 'Xe sân bay',
};

// Trạng thái của chuyến đi
const STATUS = {
  pending: { label: 'Chờ xác nhận', color: '#D97706', bg: '#FEF3C7' },
  accepted: { label: 'Đã nhận', color: '#2563EB', bg: '#DBEAFE' },
  arrived: { label: 'Tài xế đã đến', color: '#0E7490', bg: '#CFFAFE' },
  confirmed: { label: 'Đã xác nhận', color: '#2563EB', bg: '#DBEAFE' },
  in_progress: { label: 'Đang thực hiện', color: '#7C3AED', bg: '#EDE9FE' },
  completed: { label: 'Hoàn thành', color: '#16A34A', bg: '#DCFCE7' },
  cancelled: { label: 'Đã hủy', color: '#DC2626', bg: '#FEE2E2' },
};

// Trạng thái riêng của yêu cầu bảo dưỡng (trạng thái khác dùng bảng STATUS ở trên)
const MAINTENANCE_STATUS = {
  pending: { label: 'Chờ DrivePlus xác nhận', color: '#D97706', bg: '#FEF3C7' },
  quoted: { label: 'Cần duyệt báo giá', color: '#7C3AED', bg: '#EDE9FE' },
  confirmed: { label: 'Đã duyệt báo giá', color: '#2563EB', bg: '#DBEAFE' },
  in_progress: { label: 'Đang thực hiện', color: '#7C3AED', bg: '#EDE9FE' },
  completed: { label: 'Đã hoàn tất', color: '#16A34A', bg: '#DCFCE7' },
};

// Trạng thái yêu cầu đặt riêng cho tài xế yêu thích (bookings.preferred_state)
const PRIVATE_STATE_TEXT = {
  waiting: 'Đang chờ tài xế yêu thích phản hồi (tối đa 3 phút)',
  declined: 'Tài xế yêu thích đã từ chối yêu cầu này',
  expired: 'Tài xế yêu thích chưa phản hồi',
};

// Tiến độ của tài xế với yêu cầu bảo dưỡng/đăng kiểm (maintenance_appointments.driver_stage)
const MAINTENANCE_DRIVER_STAGE = {
  accepted: 'Tài xế đang đến nhận xe',
  arrived: 'Tài xế đã đến nhận xe',
  picked_up: 'Đã nhận xe, đang đưa tới cơ sở',
  at_center: 'Xe đang ở cơ sở',
  returning: 'Tài xế đang trả xe cho bạn',
  delivered: 'Đã trả xe',
};

const formatTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => n.toString().padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};

const formatPrice = (n) =>
  n == null ? '' : `${Number(n).toLocaleString('vi-VN')}đ`;

const ActivityScreen = () => {
  const navigation = useNavigation();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);

  const load = async () => {
    setErrorMsg('');
    const [bookingsRes, maintenanceRes, ratingsRes] = await Promise.all([
      getMyBookings(),
      getMyMaintenanceAppointments(),
      getMyRatedBookingIds(),
    ]);

    const error = bookingsRes.error || maintenanceRes.error || ratingsRes.error;
    if (error) {
      setErrorMsg(error.message);
      setIsLoading(false);
      return;
    }

    const ratedBookingIds = new Set(ratingsRes.data ?? []);
    const trips = (bookingsRes.data ?? []).map((b) => ({
      key: `trip_${b.id}`,
      id: b.id,
      kind: 'trip',
      title: SERVICE_LABEL[b.service_type] ?? b.service_type,
      status: b.status,
      line: `${b.pickup_address}${b.dropoff_address ? `  →  ${b.dropoff_address}` : ''}`,
      scheduledAt: b.scheduled_at,
      priceText: formatPrice(b.estimated_price),
      createdAt: b.created_at,
      canCancel: ['pending', 'accepted', 'arrived'].includes(b.status),
      driverId: b.driver_id,
      hasRated: ratedBookingIds.has(b.id),
      preferredDriverId: b.preferred_driver_id,
      preferredState: b.preferred_state,
    }));

    const maintenance = (maintenanceRes.data ?? []).map((m) => {
      // Yêu cầu cũ (làm theo gói giá cố định) không có thông tin xe
      const isLegacy = !m.vehicle_make && Boolean(m.package_name);
      const vehicle = `${m.vehicle_make ?? ''} ${m.vehicle_name ?? m.car_model ?? ''} • ${m.license_plate ?? ''}`.trim();

      return {
        key: `maint_${m.id}`,
        id: m.id,
        kind: 'maintenance',
        title: m.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe',
        status: m.status,
        line: isLegacy
          ? `${m.package_name} • ${m.center_name}`
          : [vehicle, m.center_name].filter(Boolean).join(' • '),
        scheduledAt: m.scheduled_at,
        priceText: isLegacy
          ? `Chi phí gói cũ: ${formatPrice(m.total_price)}`
          : m.transport_fee == null
            ? 'Phí vận chuyển chờ xác nhận'
            : `Phí vận chuyển: ${formatPrice(m.transport_fee)}`,
        createdAt: m.created_at,
        // Tài xế đã lấy xe thì không hủy được nữa
        canCancel:
          ['pending', 'quoted'].includes(m.status) &&
          (!m.driver_stage || ['accepted', 'arrived'].includes(m.driver_stage)),
        repairQuote: m.repair_quote,
        driverId: m.driver_id,
        driverStage: m.driver_stage,
      };
    });

    // Chuyến đang có tài xế: lấy tên, biển số để hiển thị. Lỗi ở bước này không làm hỏng danh sách.
    await Promise.all(
      trips
        .filter((t) => t.driverId && ['accepted', 'arrived', 'in_progress'].includes(t.status))
        .map(async (t) => {
          const { data } = await getMyBookingDriver(t.id);
          if (data) t.driver = data;
        })
    );

    // Yêu cầu bảo dưỡng/đăng kiểm đã có tài xế nhận: hiển thị tài xế và tiến độ.
    await Promise.all(
      maintenance
        .filter((m) => m.driverId && m.driverStage && m.status !== 'cancelled')
        .map(async (m) => {
          const { data } = await getMyMaintenanceDriver(m.id);
          if (data) m.driver = data;
        })
    );

    const merged = [...trips, ...maintenance].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    setItems(merged);
    setIsLoading(false);
  };

  // Tải lại mỗi khi màn hình được mở, và cập nhật ngay khi tài xế nhận/đến/hoàn thành chuyến
  useFocusEffect(
    useCallback(() => {
      load();
      const stopBookings = subscribeToMyBookings(load);
      const stopMaintenance = subscribeToMyMaintenance(load);
      return () => {
        stopBookings();
        stopMaintenance();
      };
    }, [])
  );

  // Chuyến đi: hỏi lý do hủy. Yêu cầu bảo dưỡng: xác nhận như cũ.
  const handleCancel = (item) => {
    if (item.kind === 'trip') {
      setCancelTarget(item);
      return;
    }
    Alert.alert('Hủy', 'Bạn có chắc muốn hủy mục này?', [
      { text: 'Không', style: 'cancel' },
      {
        text: 'Hủy mục này',
        style: 'destructive',
        onPress: async () => {
          const { error } = await cancelMaintenanceAppointment(item.id);
          if (error) {
            Alert.alert('Không hủy được', 'Mục này có thể đã được xác nhận hoặc đã đổi trạng thái.');
          }
          load();
        },
      },
    ]);
  };

  const confirmCancelTrip = async (reason, note) => {
    const { error } = await cancelBooking(cancelTarget.id, reason, note);
    setCancelTarget(null);
    if (error) {
      Alert.alert('Không hủy được', 'Chuyến này có thể đã bắt đầu hoặc đã đổi trạng thái.');
    }
    load();
  };

  const handleApproveQuote = (item) => {
    Alert.alert(
      'Xác nhận báo giá',
      `Bạn đồng ý với chi phí bảo dưỡng ${formatPrice(item.repairQuote)} và thanh toán trực tiếp cho cơ sở?`,
      [
        { text: 'Để sau', style: 'cancel' },
        {
          text: 'Đồng ý',
          onPress: async () => {
            const { error } = await approveMaintenanceQuote(item.id);
            if (error) {
              Alert.alert('Không xác nhận được', error.message);
              return;
            }
            load();
          },
        },
      ]
    );
  };

  // Gửi lại yêu cầu cho tài xế yêu thích sau khi họ từ chối hoặc chưa phản hồi
  const handleRetryPrivate = async (item) => {
    const { error } = await retryPrivateBooking(item.id);
    if (error) Alert.alert('Chưa gửi lại được', 'Yêu cầu đã thay đổi. Vui lòng kéo xuống để tải lại.');
    load();
  };

  // Bỏ ràng buộc tài xế yêu thích, chuyển sang tìm tài xế gần bạn
  const handleReleasePrivate = async (item) => {
    const { error } = await releasePrivateBooking(item.id);
    if (error) Alert.alert('Chưa chuyển được', 'Yêu cầu đã thay đổi. Vui lòng kéo xuống để tải lại.');
    load();
  };

  const handleTrack = (item) => {
    navigation.navigate(NavigationName.TripTracking, { bookingId: item.id });
  };

  const handleRateDriver = (item) => {
    navigation.navigate(NavigationName.Rating, {
      bookingId: item.id,
      driverId: item.driverId,
    });
  };

  const renderItem = ({ item }) => {
    const isMaintenance = item.kind === 'maintenance';
    const st =
      (isMaintenance && MAINTENANCE_STATUS[item.status]) ||
      STATUS[item.status] ||
      STATUS.pending;

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={styles.service}>
            {item.title}
            {!isMaintenance && item.preferredDriverId ? ' • Đặt riêng' : ''}
          </Text>
          <View style={[styles.badge, { backgroundColor: st.bg }]}>
            <Text style={[styles.badgeText, { color: st.color }]}>{st.label}</Text>
          </View>
        </View>
        <Text style={styles.route} numberOfLines={1}>
          {item.line}
        </Text>
        <View style={styles.cardBottom}>
          <Text style={styles.meta}>{formatTime(item.scheduledAt)}</Text>
          <Text style={styles.price}>{item.priceText}</Text>
        </View>

        {item.driver ? (
          <View style={styles.driverBox}>
            <View style={styles.driverInfo}>
              <Text style={styles.driverName}>Tài xế: {item.driver.full_name ?? 'DrivePlus'}</Text>
              {isMaintenance && item.driverStage ? (
                <Text style={styles.driverStage}>{MAINTENANCE_DRIVER_STAGE[item.driverStage]}</Text>
              ) : null}
              <Text style={styles.driverMeta} numberOfLines={1}>
                {[
                  item.driver.vehicle_plate,
                  [item.driver.vehicle_make, item.driver.vehicle_model].filter(Boolean).join(' '),
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
            </View>
            {item.driver.phone ? (
              <TouchableOpacity
                style={styles.callButton}
                onPress={() => Linking.openURL(`tel:${item.driver.phone}`)}
                activeOpacity={0.85}
              >
                <Text style={styles.callButtonText}>Gọi</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {!isMaintenance && item.preferredDriverId && item.status === 'pending' ? (
          <View style={styles.privateBox}>
            <Text style={styles.privateTitle}>{PRIVATE_STATE_TEXT[item.preferredState] ?? PRIVATE_STATE_TEXT.waiting}</Text>
            <View style={styles.privateActions}>
              {['declined', 'expired'].includes(item.preferredState) ? (
                <TouchableOpacity style={styles.retryBtn} onPress={() => handleRetryPrivate(item)} activeOpacity={0.85}>
                  <Text style={styles.retryText}>Gửi lại</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.releaseBtn} onPress={() => handleReleasePrivate(item)} activeOpacity={0.85}>
                <Text style={styles.releaseText}>Tìm tài xế khác</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {!isMaintenance && ['pending', 'accepted', 'arrived', 'in_progress'].includes(item.status) ? (
          <TouchableOpacity style={styles.trackButton} onPress={() => handleTrack(item)} activeOpacity={0.85}>
            <Text style={styles.trackButtonText}>Theo dõi chuyến</Text>
          </TouchableOpacity>
        ) : null}

        {isMaintenance && item.status === 'quoted' ? (
          <View style={styles.quoteBox}>
            {item.repairQuote == null ? (
              <Text style={styles.quoteText}>Cơ sở đang chuẩn bị báo giá.</Text>
            ) : (
              <>
                <Text style={styles.quoteText}>
                  Báo giá bảo dưỡng: {formatPrice(item.repairQuote)}
                </Text>
                <Text style={styles.quoteHint}>
                  Chỉ xác nhận nếu bạn đồng ý. Khoản này thanh toán trực tiếp cho cơ sở.
                </Text>
                <TouchableOpacity
                  style={styles.approveButton}
                  onPress={() => handleApproveQuote(item)}
                >
                  <Text style={styles.approveText}>Đồng ý báo giá</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : null}

        {item.canCancel ? (
          <TouchableOpacity style={styles.cancelBtn} onPress={() => handleCancel(item)}>
            <Text style={styles.cancelText}>{isMaintenance ? 'Hủy yêu cầu' : 'Hủy'}</Text>
          </TouchableOpacity>
        ) : null}

        {!isMaintenance &&
        item.status === 'completed' &&
        item.driverId &&
        !item.hasRated ? (
          <TouchableOpacity
            style={styles.rateButton}
            onPress={() => handleRateDriver(item)}
            activeOpacity={0.85}
          >
            <Text style={styles.rateButtonText}>Đánh giá tài xế</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Lịch sử hoạt động</Text>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color="#2563EB" />
      ) : errorMsg ? (
        <Text style={styles.empty}>Không tải được dữ liệu: {errorMsg}</Text>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16 }}
          ListEmptyComponent={<Text style={styles.empty}>Bạn chưa có hoạt động nào.</Text>}
          refreshing={false}
          onRefresh={load}
        />
      )}

      <CancelReasonModal
        visible={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancelTrip}
      />
    </SafeAreaView>
  );
};

export default ActivityScreen;