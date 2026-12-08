import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useAuth } from '../context/AuthContext';
import { useDriverSession } from '../context/DriverSessionContext';
import { useMaintenanceJob } from '../context/MaintenanceContext';
import { useDriverLocation } from '../hooks/useDriverLocation';
import { PHASE } from '../state/rideMachine';
import { STAGE_LABEL } from '../state/maintenanceFlow';
import { acceptanceRate, buildInsights, lastSevenDays, summarizeToday } from '../state/dashboardStats';
import { getActiveServices, getDriverProfile, getMyAverageRating, getMyProfile, setActiveServices } from '../services/driverApi';
import { getDashboardData } from '../services/statsApi';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sortNotifications,
  subscribeToNotifications,
} from '../services/notificationApi';
import { loadManualLocation, setManualLocation, switchToGps } from '../services/locationTracking';
import { getErrorMessage } from '../utils/errors';
import { notify } from '../utils/notify';
import { primeOfferAlerts } from '../utils/offerAlert';
import { formatPrice } from '../utils/pricing';
import { SERVICE_LABEL } from '../constants/bookingStatus';
import { ALL_SERVICE_KEYS, DRIVER_SERVICES } from '../constants/driverServices';
import NavigationName from '../constants/NavigationName';
import DriverMap from '../components/driver/DriverMap';
import RideRequestModal from '../components/driver/RideRequestModal';
import ManualLocationModal from '../components/driver/ManualLocationModal';
import NotificationsModal from '../components/NotificationsModal';
import Card from '../components/ui/Card';
import PrimaryButton from '../components/ui/PrimaryButton';
import { colors } from '../theme';
import { styles } from './DriverHomeScreen.styles';

const VEHICLE_LABEL = { motorbike: 'Xe máy', car_4: 'Ô tô 4 chỗ', car_7: 'Ô tô 7 chỗ' };
const INSIGHT_COLOR = { info: colors.blue600, warning: colors.warning, success: colors.success };
const INSIGHT_BG = { info: colors.blue50, warning: colors.warningBg, success: colors.successBg };

// Hiệu ứng radar: vòng tròn nở ra và mờ dần.
function RadarPulse() {
  const scale = useSharedValue(0.6);
  useEffect(() => {
    scale.value = withRepeat(withTiming(1.4, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
  }, [scale]);
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: 1.4 - scale.value,
  }));
  return (
    <View style={styles.radar} accessibilityLabel="Đang tìm cuốc">
      <Animated.View style={[styles.radarRing, ringStyle]} />
      <View style={styles.radarCore}>
        <Ionicons name="navigate" size={20} color={colors.velocityBlue} />
      </View>
    </View>
  );
}

// Thẻ trạng thái chính: luôn cho biết việc quan trọng nhất lúc này và nút hành động tương ứng.
function Hero({ session, maintenanceJob, busy, onToggle, onOpenRide, onOpenMaintenance, enabledCount }) {
  const { phase, booking, isOnline } = session;

  if (booking) {
    return (
      <View style={[styles.hero, styles.heroTrip]}>
        <Text style={styles.heroEyebrow}>ĐANG CÓ CHUYẾN</Text>
        <Text style={styles.heroTitle}>{SERVICE_LABEL[booking.service_type]}</Text>
        <Text style={styles.heroText} numberOfLines={2}>
          {booking.pickup_address}
        </Text>
        <PrimaryButton title="Mở chuyến đang chạy" variant="outline" onPress={onOpenRide} style={styles.heroButton} />
      </View>
    );
  }

  if (maintenanceJob) {
    return (
      <View style={[styles.hero, styles.heroJob]}>
        <Text style={styles.heroEyebrow}>ĐANG CÓ ĐƠN BẢO DƯỠNG / ĐĂNG KIỂM</Text>
        <Text style={styles.heroTitle}>{STAGE_LABEL[maintenanceJob.driver_stage]}</Text>
        <Text style={styles.heroText} numberOfLines={1}>
          {[maintenanceJob.vehicle_make, maintenanceJob.vehicle_name].filter(Boolean).join(' ')}
        </Text>
        <PrimaryButton title="Mở đơn đang làm" variant="outline" onPress={onOpenMaintenance} style={styles.heroButton} />
      </View>
    );
  }

  if (phase === PHASE.OFFERED || phase === PHASE.ACCEPTING) {
    return (
      <View style={[styles.hero, styles.heroOnline]}>
        <Text style={styles.heroEyebrow}>TRỰC TUYẾN</Text>
        <Text style={styles.heroTitle}>Có lời mời chuyến mới</Text>
        <Text style={styles.heroText}>Trả lời trong cửa sổ vừa hiện ra.</Text>
      </View>
    );
  }

  if (isOnline) {
    return (
      <View style={[styles.hero, styles.heroOnline]}>
        <View style={styles.heroRow}>
          <RadarPulse />
          <View style={styles.heroCopy}>
            <Text style={styles.heroEyebrow}>TRỰC TUYẾN</Text>
            <Text style={styles.heroTitle}>Đang tìm cuốc…</Text>
            <Text style={styles.heroText}>Đang nhận {enabledCount} dịch vụ. Giữ app mở để nhận lời mời trong 15 giây.</Text>
          </View>
        </View>
        <PrimaryButton title="Tắt trực tuyến" variant="outline" onPress={() => onToggle(false)} style={styles.heroButton} />
      </View>
    );
  }

  return (
    <View style={[styles.hero, styles.heroOffline]}>
      <View style={styles.heroRow}>
        <View style={styles.moon}>
          <Ionicons name="moon" size={22} color={colors.slate300} />
        </View>
        <View style={styles.heroCopy}>
          <Text style={styles.heroEyebrow}>NGOẠI TUYẾN</Text>
          <Text style={styles.heroTitle}>Sẵn sàng làm việc?</Text>
          <Text style={styles.heroText}>Bật trực tuyến để bắt đầu nhận cuốc quanh bạn.</Text>
        </View>
      </View>
      <PrimaryButton title="Bắt đầu trực tuyến" onPress={() => onToggle(true)} loading={busy} style={styles.heroButton} />
    </View>
  );
}

export default function DriverHomeScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const session = useDriverSession();
  const location = useDriverLocation();
  const { job: maintenanceJob } = useMaintenanceJob();
  const { phase, offer, error, isOnline } = session;

  const [profile, setProfile] = useState(null);
  const [driver, setDriver] = useState(null);
  const [rating, setRating] = useState(null);
  const [dashboard, setDashboard] = useState({ completed: [], offers: [], openMaintenance: 0, pendingPrivate: 0 });
  const [services, setServices] = useState(ALL_SERVICE_KEYS);
  const [savingService, setSavingService] = useState(null);
  const [manualLocation, setManualLocationState] = useState(null);
  const [manualVisible, setManualVisible] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifMissingTable, setNotifMissingTable] = useState(false);
  const [notifVisible, setNotifVisible] = useState(false);

  const loadNotifications = useCallback(async () => {
    const res = await getMyNotifications();
    setNotifMissingTable(Boolean(res.missingTable));
    if (!res.error) setNotifications(res.data ?? []);
  }, []);

  useEffect(() => {
    if (!user?.id) return undefined;
    loadNotifications();
    return subscribeToNotifications(user.id, (inserted) => {
      if (!inserted) return;
      setNotifications((prev) => sortNotifications([inserted, ...prev]));
      notify(inserted.title, inserted.body);
    });
  }, [loadNotifications, user?.id]);

  const handleMarkRead = async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await markNotificationRead(id);
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsRead();
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  // Vị trí thủ công đã lưu từ lần trước.
  useEffect(() => {
    let cancelled = false;
    loadManualLocation().then((saved) => {
      if (!cancelled) setManualLocationState(saved);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadDashboard = useCallback(async () => {
    const [profileRes, driverRes, avg, stats, active] = await Promise.all([
      getMyProfile(),
      getDriverProfile(),
      getMyAverageRating(),
      getDashboardData(),
      getActiveServices(),
    ]);
    if (profileRes.data) setProfile(profileRes.data);
    if (driverRes.data) setDriver(driverRes.data);
    if (avg.data != null) setRating(avg.data);
    if (stats.data) setDashboard(stats.data);
    // Chưa chạy migration 014 thì không có cột này: giữ mặc định bật tất cả.
    if (active.data?.active_services) setServices(active.data.active_services);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard]),
  );

  // Nhận cuốc xong thì mở màn chuyến đang chạy.
  const bookingId = session.booking?.id ?? null;
  useEffect(() => {
    if (bookingId) navigation.navigate(NavigationName.JobDetail);
  }, [bookingId, navigation]);

  const pickManualLocation = async (place) => {
    const saved = await setManualLocation(place);
    setManualLocationState(saved);
    setManualVisible(false);
  };

  const useDeviceGps = async () => {
    const result = await switchToGps();
    if (!result.error) {
      setManualLocationState(null);
      setManualVisible(false);
    }
    return result;
  };

  // Bật/tắt dịch vụ nhận đơn: cập nhật ngay trên màn hình, lỗi thì hoàn lại.
  const toggleService = async (key, enabled) => {
    if (savingService) return;
    const previous = services;
    const next = enabled ? [...previous, key] : previous.filter((item) => item !== key);
    setServices(next);
    setSavingService(key);
    const { error: saveError } = await setActiveServices(next);
    setSavingService(null);
    if (saveError) {
      setServices(previous);
      const missing = saveError.message?.toLowerCase().includes('active_services');
      notify(
        'Chưa đổi được dịch vụ',
        missing
          ? 'Máy chủ chưa có cột dịch vụ. Hãy chạy file 014_driver_services_maintenance.sql trong Supabase.'
          : getErrorMessage(saveError, saveError.message),
      );
    }
  };

  const handleToggle = (next) => {
    if (next) {
      // Bấm nút là thao tác người dùng: lúc này mới được phép bật âm thanh và xin quyền thông báo trên web.
      primeOfferAlerts();
      session.goOnline();
    } else {
      session.goOffline();
    }
  };

  const today = useMemo(() => summarizeToday(dashboard.completed), [dashboard.completed]);
  const week = useMemo(() => lastSevenDays(dashboard.completed), [dashboard.completed]);
  const weekTotal = week.reduce((sum, day) => sum + day.amount, 0);
  const weekMax = Math.max(1, ...week.map((day) => day.amount));
  const acceptance = useMemo(() => acceptanceRate(dashboard.offers), [dashboard.offers]);
  const insights = useMemo(
    () =>
      buildInsights({
        services,
        vehicleType: driver?.vehicle_type,
        acceptance,
        openMaintenance: dashboard.openMaintenance,
        pendingPrivate: dashboard.pendingPrivate,
        isOnline,
        hasLocation: Boolean(location),
      }),
    [services, driver?.vehicle_type, acceptance, dashboard.openMaintenance, dashboard.pendingPrivate, isOnline, location],
  );

  const displayName = profile?.full_name ?? user?.user_metadata?.full_name ?? 'Tài xế';
  const busy = phase === PHASE.GOING_ONLINE;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{displayName.trim().charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.headerText}>
          <Text style={styles.greeting} numberOfLines={1}>
            Xin chào, {displayName}
          </Text>
          <Text style={styles.subGreeting}>
            {rating != null ? `★ ${rating}` : '★ --'}
            {driver?.vehicle_type ? `  •  ${VEHICLE_LABEL[driver.vehicle_type]}` : ''}
          </Text>
        </View>
        <View style={[styles.pill, isOnline ? styles.pillOnline : styles.pillOffline]}>
          <View style={[styles.pillDot, isOnline ? styles.pillDotOnline : styles.pillDotOffline]} />
          <Text style={[styles.pillText, isOnline && styles.pillTextOnline]}>{isOnline ? 'Trực tuyến' : 'Ngoại tuyến'}</Text>
        </View>
        <TouchableOpacity
          style={styles.notifBtn}
          onPress={() => {
            loadNotifications();
            setNotifVisible(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Hộp thư thông báo"
        >
          <Ionicons name="notifications-outline" size={20} color={colors.slate700} />
          {unreadCount > 0 ? (
            <View style={styles.notifBadge}>
              <Text style={styles.notifBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {error ? (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <Ionicons name="alert-circle" size={18} color={colors.danger} />
            <Text style={styles.errorText}>{getErrorMessage(error, String(error))}</Text>
          </View>
        ) : null}

        <Hero
          session={session}
          maintenanceJob={maintenanceJob}
          busy={busy}
          enabledCount={services.length}
          onToggle={handleToggle}
          onOpenRide={() => navigation.navigate(NavigationName.JobDetail)}
          onOpenMaintenance={() => navigation.navigate(NavigationName.MaintenanceJob)}
        />

        {busy ? <ActivityIndicator color={colors.blue600} style={styles.spinner} /> : null}

        <View style={styles.mapCard}>
          <DriverMap
            style={styles.map}
            driver={location ? { lat: location.latitude, lng: location.longitude, heading: location.heading, speed: location.speed } : null}
            follow="driver"
          />
          <TouchableOpacity
            style={styles.locationRow}
            onPress={() => setManualVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Đặt vị trí thủ công"
          >
            <Ionicons name={manualLocation ? 'pin' : 'navigate-circle-outline'} size={20} color={colors.blue600} />
            <View style={styles.locationCopy}>
              <Text style={styles.locationTitle}>{manualLocation ? 'Vị trí thủ công' : 'Vị trí: GPS của thiết bị'}</Text>
              <Text style={styles.locationText} numberOfLines={1}>
                {manualLocation
                  ? (manualLocation.label ?? `${manualLocation.latitude}, ${manualLocation.longitude}`)
                  : 'Không có GPS? Bấm để đặt vị trí thủ công'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.slate400} />
          </TouchableOpacity>
        </View>

        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>HÔM NAY</Text>
            <Text style={styles.kpiValue}>{formatPrice(today.income) || '0đ'}</Text>
            <Text style={styles.kpiHint}>{today.trips} chuyến</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>TỶ LỆ NHẬN CUỐC</Text>
            <Text style={styles.kpiValue}>{acceptance.rate == null ? '—' : `${Math.round(acceptance.rate * 100)}%`}</Text>
            <Text style={styles.kpiHint}>{acceptance.total} lời mời / 7 ngày</Text>
          </View>
        </View>

        <Card style={styles.weekCard}>
          <View style={styles.weekHeader}>
            <Text style={styles.sectionInline}>7 NGÀY QUA</Text>
            <Text style={styles.weekTotal}>{formatPrice(weekTotal) || '0đ'}</Text>
          </View>
          <View style={styles.weekRow}>
            {week.map((day) => (
              <View key={day.key} style={styles.weekCol} accessibilityLabel={`${day.label}: ${formatPrice(day.amount) || '0đ'}`}>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.bar,
                      day.isToday && styles.barToday,
                      { height: `${Math.max((day.amount / weekMax) * 100, day.amount ? 8 : 0)}%` },
                    ]}
                  />
                </View>
                <Text style={[styles.weekLabel, day.isToday && styles.weekLabelToday]}>{day.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        {insights.length ? (
          <View style={styles.insights}>
            {insights.map((insight) => (
              <TouchableOpacity
                key={insight.id}
                activeOpacity={insight.id === 'open-maintenance' ? 0.7 : 1}
                onPress={() => insight.id === 'open-maintenance' && navigation.navigate(NavigationName.DriverMaintenance)}
                style={[styles.insight, { backgroundColor: INSIGHT_BG[insight.tone] }]}
              >
                <Ionicons name={insight.icon} size={18} color={INSIGHT_COLOR[insight.tone]} />
                <Text style={styles.insightText}>{insight.text}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>DỊCH VỤ NHẬN ĐƠN</Text>
        <View style={styles.serviceGrid}>
          {DRIVER_SERVICES.map((service) => {
            const enabled = services.includes(service.key);
            return (
              <TouchableOpacity
                key={service.key}
                activeOpacity={0.8}
                style={[styles.serviceTile, enabled && styles.serviceTileOn]}
                onPress={() => toggleService(service.key, !enabled)}
                disabled={savingService !== null}
                accessibilityRole="switch"
                accessibilityState={{ checked: enabled }}
                accessibilityLabel={`Nhận đơn ${service.title}`}
              >
                <View style={styles.serviceTop}>
                  <View style={[styles.serviceIcon, { backgroundColor: service.color === colors.warning ? colors.warningBg : colors.blue50 }]}>
                    <Ionicons name={service.icon} size={20} color={service.color} />
                  </View>
                  <Switch
                    value={enabled}
                    onValueChange={(value) => toggleService(service.key, value)}
                    disabled={savingService !== null}
                    trackColor={{ true: colors.success, false: colors.slate300 }}
                  />
                </View>
                <Text style={styles.serviceTitle}>{service.title}</Text>
                <Text style={styles.serviceDesc} numberOfLines={2}>
                  {service.description}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <ManualLocationModal
        visible={manualVisible}
        current={manualLocation}
        onClose={() => setManualVisible(false)}
        onPick={pickManualLocation}
        onUseGps={useDeviceGps}
      />

      <RideRequestModal
        offer={phase === PHASE.OFFERED || phase === PHASE.ACCEPTING ? offer : null}
        accepting={phase === PHASE.ACCEPTING}
        driverLocation={location}
        onAccept={session.accept}
        onDecline={session.decline}
      />

      <NotificationsModal
        visible={notifVisible}
        onClose={() => setNotifVisible(false)}
        notifications={notifications}
        missingTable={notifMissingTable}
        onMarkRead={handleMarkRead}
        onMarkAllRead={handleMarkAllRead}
      />
    </SafeAreaView>
  );
}
