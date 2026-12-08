import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { getMyBookings } from '../services/bookingService';
import { getMyRatedBookingIds } from '../services/ratingService';
import { getMyBookingDriver } from '../services/tripService';
import { supabase } from '../services/supabaseClient';
import CancelBookingModal from '../components/CancelBookingModal';
import {
  approveMaintenanceQuote,
  cancelMaintenanceAppointment,
  getMyMaintenanceAppointments,
} from '../services/maintenanceService';
import { getMyPayments, getMyWallet, formatPaymentLine } from '../services/walletService';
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

const DRIVER_STAGE_LABEL = {
  accepted: 'Tài xế đã nhận đơn',
  arrived: 'Tài xế đã đến nhận xe',
  picked_up: 'Đang đưa xe tới cơ sở',
  at_center: 'Xe đang ở cơ sở',
  returning: 'Tài xế đang giao xe về cho bạn',
  delivered: 'Tài xế đã giao trả xe',
};

const ActivityScreen = () => {
  const navigation = useNavigation();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [cancelModalBookingId, setCancelModalBookingId] = useState(null);
  const [walletBalance, setWalletBalance] = useState(null);
  const [quoteMethods, setQuoteMethods] = useState({}); // { [maintId]: 'cash' | 'wallet' }
  const [approvingId, setApprovingId] = useState(null);

  const load = useCallback(async () => {
    setErrorMsg('');
    const [bookingsRes, maintenanceRes, ratingsRes, paymentsRes, walletRes] = await Promise.all([
      getMyBookings(),
      getMyMaintenanceAppointments(),
      getMyRatedBookingIds(),
      getMyPayments(),
      getMyWallet(),
    ]);

    if (!walletRes.error && walletRes.data != null) {
      setWalletBalance(walletRes.data);
    }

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
      const stopsCount = Array.isArray(b.stops) ? b.stops.length : 0;
      return {
        key: `trip_${b.id}`,
        id: b.id,
        kind: 'trip',
        title: SERVICE_LABEL[b.service_type] ?? b.service_type,
        status: b.status,
        line: `${b.pickup_address}${b.dropoff_address ? `  →  ${b.dropoff_address}` : ''}`,
        stopsCount,
        scheduledAt: b.scheduled_at,
        priceText: formatPrice(b.estimated_price),
        createdAt: b.created_at,
        canCancel: ['pending', 'accepted', 'arrived'].includes(b.status),
        driverId: b.driver_id,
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
      const hasQuote = m.repair_quote != null || m.transport_fee != null;
      const negotiatedTotal = Number(m.repair_quote || 0) + Number(m.transport_fee || 0);

      return {
        key: `maint_${m.id}`,
        id: m.id,
        kind: 'maintenance',
        serviceType: m.service_type,
        title: m.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe',
        status: m.status,
        driverStage: m.driver_stage ?? null,
        hasDriver: Boolean(m.driver_id),
        line: isLegacy
          ? `${m.package_name} • ${m.center_name}`
          : [vehicle, m.center_name].filter(Boolean).join(' • '),
        scheduledAt: m.scheduled_at,
        priceText: isLegacy
          ? `Chi phí gói cũ: ${formatPrice(m.total_price)}`
          : hasQuote
            ? `Giá thương lượng: ${formatPrice(negotiatedTotal)}`
            : m.driver_id
              ? 'Tài xế đã nhận • Đang báo giá'
              : 'Chờ tài xế nhận & báo giá',
        createdAt: m.created_at,
        canCancel: ['pending', 'quoted'].includes(m.status) && (!m.driver_stage || ['accepted', 'arrived'].includes(m.driver_stage)),
        transportFee: m.transport_fee,
        repairQuote: m.repair_quote,
        negotiatedTotal,
        hasQuote,
        negotiatedNote: m.negotiated_note ?? null,
        paymentMethod: m.payment_method || 'cash',
        customerApprovedAt: m.customer_approved_at ?? null,
        payment: payment ?? null,
        paymentLine: m.status === 'completed' ? formatPaymentLine(payment) : null,
      };
    });

    const isPendingQuote = (x) => x.kind === 'maintenance' && x.status === 'quoted';
    const merged = [...trips, ...maintenance].sort((a, b) => {
      const aQuote = isPendingQuote(a) ? 1 : 0;
      const bQuote = isPendingQuote(b) ? 1 : 0;
      if (aQuote !== bQuote) return bQuote - aQuote;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    setItems(merged);
    setIsLoading(false);
  }, []);

  // Tải lại mỗi khi màn hình được mở và đồng bộ Realtime khi tài xế báo giá / giao xe
  useFocusEffect(
    useCallback(() => {
      load();
      if (!supabase) return undefined;
      const channel = supabase
        .channel(`activity_sync_${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_appointments' }, () => load())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load())
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    }, [load])
  );

  const handleCancel = (item) => {
    if (item.kind === 'trip') {
      setCancelModalBookingId(item.id);
      return;
    }

    const doCancel = async () => {
      const { error } = await cancelMaintenanceAppointment(item.id);
      if (error) {
        const msg = 'Mục này có thể đã được xác nhận hoặc đã đổi trạng thái.';
        if (Platform.OS === 'web') window.alert(msg);
        else Alert.alert('Không hủy được', msg);
      }
      load();
    };

    if (Platform.OS === 'web') {
      if (window.confirm('Bạn có chắc muốn hủy mục này?')) doCancel();
      return;
    }

    Alert.alert('Hủy', 'Bạn có chắc muốn hủy mục này?', [
      { text: 'Không', style: 'cancel' },
      { text: 'Hủy mục này', style: 'destructive', onPress: doCancel },
    ]);
  };

  const handleApproveQuote = (item) => {
    const selectedMethod = quoteMethods[item.id] || item.paymentMethod || 'cash';
    const methodLabel = selectedMethod === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt';
    const isDelivered = item.driverStage === 'delivered';
    const msg = isDelivered
      ? `Bạn đồng ý tổng chi phí ${formatPrice(item.negotiatedTotal)} và xác nhận đã nhận xe? Tiền sẽ được thanh toán ngay bằng ${methodLabel}.`
      : `Bạn đồng ý tổng chi phí thương lượng ${formatPrice(item.negotiatedTotal)} thanh toán qua ${methodLabel}? (Khi nhận lại xe tiền sẽ tự động được xử lý).`;

    const doApprove = async () => {
      setApprovingId(item.id);
      const { error } = await approveMaintenanceQuote(item.id, selectedMethod);
      setApprovingId(null);
      if (error) {
        const errMsg = error.message || 'Không xác nhận được báo giá.';
        if (Platform.OS === 'web') window.alert(errMsg);
        else Alert.alert('Không xác nhận được', errMsg);
        return;
      }
      if (Platform.OS === 'web') {
        window.alert(
          isDelivered
            ? `Đã xác nhận nhận xe và thanh toán ${formatPrice(item.negotiatedTotal)} (${methodLabel}).`
            : `Đã đồng ý báo giá ${formatPrice(item.negotiatedTotal)} (${methodLabel}). Khi nhận lại xe tiền sẽ tự động trừ.`
        );
      }
      load();
    };

    if (Platform.OS === 'web') {
      if (window.confirm(msg)) doApprove();
      return;
    }

    Alert.alert('Xác nhận báo giá thương lượng', msg, [
      { text: 'Để sau', style: 'cancel' },
      { text: 'Đồng ý', onPress: doApprove },
    ]);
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
          <Text style={styles.service}>{item.title}</Text>
          <View style={[styles.badge, { backgroundColor: st.bg }]}>
            <Text style={[styles.badgeText, { color: st.color }]}>{st.label}</Text>
          </View>
        </View>
        <Text style={styles.route} numberOfLines={1}>
          {item.line}
        </Text>
        {item.stopsCount > 0 ? (
          <Text style={{ fontSize: 12, color: '#D97706', fontWeight: '500', marginTop: 2 }}>
            Có {item.stopsCount} điểm dừng
          </Text>
        ) : null}
        {isMaintenance && item.driverStage ? (
          <Text style={{ fontSize: 12, color: '#2563EB', fontWeight: '600', marginTop: 2 }}>
            {DRIVER_STAGE_LABEL[item.driverStage] || item.driverStage}
          </Text>
        ) : null}
        {isMaintenance && item.hasQuote ? (
          <Text style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
            Nhận/giao: {formatPrice(Number(item.transportFee || 0))} •{' '}
            {item.serviceType === 'inspection' ? 'Lệ phí trạm' : 'Dịch vụ'}:{' '}
            {formatPrice(Number(item.repairQuote || 0))} •{' '}
            {item.paymentMethod === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt'}
          </Text>
        ) : null}
        {isMaintenance && item.driverStage === 'returning' && item.status === 'quoted' ? (
          <Text style={{ fontSize: 12, color: '#D97706', fontWeight: '700', marginTop: 4 }}>
            ⏳ Tài xế đang chuẩn bị trả xe — Vui lòng duyệt báo giá bên dưới để hoàn tất nhận xe & thanh toán
          </Text>
        ) : null}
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
            {!item.hasQuote ? (
              <Text style={styles.quoteText}>Tài xế / cơ sở đang chuẩn bị báo giá.</Text>
            ) : (
              <>
                <Text style={styles.quoteText}>
                  Tổng giá thương lượng: {formatPrice(item.negotiatedTotal)}
                </Text>
                <Text style={styles.quoteHint}>
                  Phí nhận/giao: {formatPrice(Number(item.transportFee || 0))} +{' '}
                  {item.serviceType === 'inspection' ? 'Lệ phí trạm' : 'Chi phí cơ sở'}:{' '}
                  {formatPrice(Number(item.repairQuote || 0))}
                  {item.negotiatedNote ? `\nGhi chú: ${item.negotiatedNote}` : ''}
                </Text>
                <Text style={[styles.quoteHint, { marginTop: 6, fontWeight: '600', color: '#334155' }]}>
                  Chọn hình thức thanh toán (tự động trừ sau khi nhận xe):
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, marginBottom: 8 }}>
                  {[
                    { key: 'cash', label: 'Tiền mặt', icon: 'cash-outline' },
                    {
                      key: 'wallet',
                      label: walletBalance != null ? `Ví (${formatPrice(walletBalance)})` : 'Ví DrivePlus',
                      icon: 'wallet-outline',
                    },
                  ].map((opt) => {
                    const current = quoteMethods[item.id] || item.paymentMethod || 'cash';
                    const active = current === opt.key;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        onPress={() => setQuoteMethods((prev) => ({ ...prev, [item.id]: opt.key }))}
                        style={{
                          flex: 1,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          paddingVertical: 8,
                          paddingHorizontal: 8,
                          borderRadius: 8,
                          borderWidth: 1.5,
                          borderColor: active ? '#2563EB' : '#CBD5E1',
                          backgroundColor: active ? '#EFF6FF' : '#FFFFFF',
                        }}
                      >
                        <Ionicons name={opt.icon} size={15} color={active ? '#2563EB' : '#64748B'} />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#2563EB' : '#475569' }}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TouchableOpacity
                  style={[styles.approveButton, approvingId === item.id && { opacity: 0.6 }]}
                  onPress={() => handleApproveQuote(item)}
                  disabled={approvingId === item.id}
                >
                  <Text style={styles.approveText}>
                    {approvingId === item.id
                      ? 'Đang xác nhận...'
                      : item.driverStage === 'delivered'
                        ? 'Đồng ý & Xác nhận nhận xe'
                        : 'Đồng ý báo giá'}
                  </Text>
                </TouchableOpacity>
              </>
            )}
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