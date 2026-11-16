import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { getMyBookings, retryPrivateBooking, releasePrivateBooking } from '../services/bookingService';
import { getMyRatedBookingIds } from '../services/ratingService';
import { getMyBookingDriver } from '../services/tripService';
import CancelBookingModal from '../components/CancelBookingModal';
import {
  approveMaintenanceQuote,
  cancelMaintenanceAppointment,
  getMyMaintenanceAppointments,
} from '../services/maintenanceService';
import { getMyPayments, formatPaymentLine } from '../services/walletService';
import { styles } from './ActivityScreen.styles';
import { Ionicons } from '@expo/vector-icons';

const SERVICE_LABEL = {
  car: 'Đặt xe',
  hire_driver: 'Thuê tài xế',
  airport: 'Xe sân bay',
};

// Trạng thái của chuyến đi
const STATUS = {
  pending: { label: 'Chờ xác nhận', color: '#D97706', bg: '#FEF3C7' },
  accepted: { label: 'Đã nhận', color: '#2563EB', bg: '#DBEAFE' },
  arrived: { label: 'Tài xế đã đến', color: '#C2410C', bg: '#FFEDD5' },
  confirmed: { label: 'Đã xác nhận', color: '#2563EB', bg: '#DBEAFE' },
  in_progress: { label: 'Đang thực hiện', color: '#7C3AED', bg: '#EDE9FE' },
  completed: { label: 'Hoàn thành', color: '#16A34A', bg: '#DCFCE7' },
  cancelled: { label: 'Đã hủy', color: '#DC2626', bg: '#FEE2E2' },
};

// Trạng thái yêu cầu đặt riêng cho tài xế yêu thích (bookings.preferred_state)
const PRIVATE_STATE_TEXT = {
  waiting: 'Đang chờ tài xế yêu thích phản hồi (tối đa 3 phút)',
  declined: 'Tài xế yêu thích đã từ chối yêu cầu này',
  expired: 'Tài xế yêu thích chưa phản hồi',
};

// Trạng thái riêng của yêu cầu bảo dưỡng (trạng thái khác dùng bảng STATUS ở trên)
const MAINTENANCE_STATUS = {
  pending: { label: 'Chờ DrivePlus xác nhận', color: '#D97706', bg: '#FEF3C7' },
  quoted: { label: 'Cần duyệt báo giá', color: '#7C3AED', bg: '#EDE9FE' },
  confirmed: { label: 'Đã duyệt báo giá', color: '#2563EB', bg: '#DBEAFE' },
  in_progress: { label: 'Đang thực hiện', color: '#7C3AED', bg: '#EDE9FE' },
  completed: { label: 'Đã hoàn tất', color: '#16A34A', bg: '#DCFCE7' },
};

const formatTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => n.toString().padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};

const formatPrice = (n) =>
  n == null ? '' : `${Number(n).toLocaleString('vi-VN')}đ`;

// Một dòng "Tài xế: tên • biển số • ★rating" (thiếu phần nào bỏ phần đó)
const formatDriverLine = (d) => {
  if (!d?.driver_name) return null;
  const parts = [d.driver_name, d.vehicle_plate].filter(Boolean);
  if (d.rating != null) parts.push(`★ ${Number(d.rating).toFixed(1)}`);
  return `Tài xế: ${parts.join(' • ')}`;
};

const ActivityScreen = () => {
  const navigation = useNavigation();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [cancelModalBookingId, setCancelModalBookingId] = useState(null);

  const load = async () => {
    setErrorMsg('');
    const [bookingsRes, maintenanceRes, ratingsRes, paymentsRes] = await Promise.all([
      getMyBookings(),
      getMyMaintenanceAppointments(),
      getMyRatedBookingIds(),
      getMyPayments(),
    ]);

    const error = bookingsRes.error || maintenanceRes.error || ratingsRes.error || paymentsRes.error;
    if (error) {
      setErrorMsg(error.message);
      setIsLoading(false);
      return;
    }

    const paymentsMap = new Map(
      (paymentsRes.data ?? []).map((p) => [`${p.ref_type}_${p.ref_id}`, p])
    );

    const ratedBookingIds = new Set(ratingsRes.data ?? []);
    const baseTrips = (bookingsRes.data ?? []).map((b) => {
      const payment = paymentsMap.get(`booking_${b.id}`);
      return {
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
        preferredDriverId: b.preferred_driver_id,
        preferredState: b.preferred_state,
        hasRated: ratedBookingIds.has(b.id),
        payment: payment ?? null,
        paymentLine: b.status === 'completed' ? formatPaymentLine(payment) : null,
      };
    });

    // Lấy thông tin tài xế cho chuyến đang chạy (accepted/arrived/in_progress).
    // Gọi hàm my_booking_driver phía server nên không lộ bảng drivers cho khách.
    const driverEntries = await Promise.all(
      baseTrips
        .filter((t) => ['accepted', 'arrived', 'in_progress'].includes(t.status))
        .map(async (t) => {
          try {
            const { data } = await getMyBookingDriver(t.id);
            return [t.key, formatDriverLine(data)];
          } catch {
            return [t.key, null];
          }
        })
    );
    const driverLineByKey = Object.fromEntries(driverEntries);
    const trips = baseTrips.map((t) => ({ ...t, driverLine: driverLineByKey[t.key] ?? null }));

    const maintenance = (maintenanceRes.data ?? []).map((m) => {
      const payment = paymentsMap.get(`maintenance_${m.id}`);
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
        canCancel: ['pending', 'quoted'].includes(m.status),
        repairQuote: m.repair_quote,
        payment: payment ?? null,
        paymentLine: m.status === 'completed' ? formatPaymentLine(payment) : null,
      };
    });

    const merged = [...trips, ...maintenance].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    setItems(merged);
    setIsLoading(false);
  };

  // Tải lại mỗi khi màn hình được mở
  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const handleCancel = (item) => {
    if (item.kind === 'trip') {
      setCancelModalBookingId(item.id);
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

  const handleRateDriver = (item) => {
    navigation.navigate(NavigationName.Rating, {
      bookingId: item.id,
      driverId: item.driverId,
    });
  };

  // Gửi lại yêu cầu cho đúng tài xế yêu thích (sau khi bị từ chối / hết 3 phút)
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

  const renderItem = ({ item }) => {
    const isMaintenance = item.kind === 'maintenance';
    const st =
      (isMaintenance && MAINTENANCE_STATUS[item.status]) ||
      STATUS[item.status] ||
      STATUS.pending;

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={styles.service}>{item.title}</Text>
          <View style={[styles.badge, { backgroundColor: st.bg }]}>
            <Text style={[styles.badgeText, { color: st.color }]}>{st.label}</Text>
          </View>
        </View>
        <Text style={styles.route} numberOfLines={1}>
          {item.line}
        </Text>
        {item.driverLine ? (
          <Text style={styles.driverLine} numberOfLines={1}>
            {item.driverLine}
          </Text>
        ) : null}
        <View style={styles.cardBottom}>
          <Text style={styles.meta}>{formatTime(item.scheduledAt)}</Text>
          <Text style={styles.price}>{item.priceText}</Text>
        </View>

        {item.paymentLine ? (
          <View style={styles.paymentRow}>
            <Ionicons
              name={item.payment?.method === 'wallet' ? 'wallet-outline' : 'cash-outline'}
              size={15}
              color={item.payment?.method === 'wallet' ? '#2563EB' : '#059669'}
            />
            <Text
              style={[
                styles.paymentText,
                item.payment?.method === 'wallet' && { color: '#2563EB' },
              ]}
            >
              {item.paymentLine}
            </Text>
          </View>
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

        {!isMaintenance && item.preferredDriverId && item.status === 'pending' ? (
          <View style={styles.privateBox}>
            <Text style={styles.privateTitle}>
              {PRIVATE_STATE_TEXT[item.preferredState] ?? PRIVATE_STATE_TEXT.waiting}
            </Text>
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

        {(() => {
          const isTripActive = !isMaintenance && ['pending', 'accepted', 'arrived', 'in_progress'].includes(item.status);
          if (!isTripActive && !item.canCancel) return null;
          return (
            <View style={styles.actionRow}>
              {isTripActive && (
                <TouchableOpacity
                  style={styles.trackButton}
                  onPress={() => navigation.navigate(NavigationName.TripTracking, { bookingId: item.id })}
                >
                  <Ionicons name="navigate-outline" size={14} color="#2563EB" />
                  <Text style={styles.trackButtonText}>Theo dõi chuyến đi</Text>
                </TouchableOpacity>
              )}
              {item.canCancel && (
                <TouchableOpacity style={styles.cancelBtn} onPress={() => handleCancel(item)}>
                  <Text style={styles.cancelText}>{isMaintenance ? 'Hủy yêu cầu' : 'Hủy chuyến'}</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })()}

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
    <SafeAreaView style={styles.safeArea} edges={['top']}>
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

      <CancelBookingModal
        visible={Boolean(cancelModalBookingId)}
        bookingId={cancelModalBookingId}
        bookingStatus={items.find((i) => i.id === cancelModalBookingId)?.status}
        onClose={() => setCancelModalBookingId(null)}
        onSuccess={() => {
          setCancelModalBookingId(null);
          load();
        }}
      />
    </SafeAreaView>
  );
};

export default ActivityScreen;