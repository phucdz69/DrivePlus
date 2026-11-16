import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import NavigationName from '../constants/NavigationName';
import GoongMap from '../components/GoongMap';
import CancelBookingModal from '../components/CancelBookingModal';
import {
  getBookingBrief,
  getTripDriver,
  markBookingCancelledByUser,
  isBookingCancelledByUser,
  clearBookingCancelledByUser,
  retryPrivateBooking,
  releasePrivateBooking,
} from '../services/bookingService';
import { subscribeToBooking, subscribeToDriverLocation } from '../services/trackingService';
import goHome from '../navigation/goHome';
import { styles } from './TripTrackingScreen.styles';

const STATUS_CONFIG = {
  pending: {
    title: 'Đang tìm tài xế...',
    desc: 'Hệ thống đang kết nối với tài xế gần bạn nhất.',
    badge: 'Chờ tài xế',
    badgeColor: '#D97706',
    badgeBg: '#FEF3C7',
    canCancel: true,
  },
  accepted: {
    title: 'Tài xế đang đến đón bạn',
    desc: 'Tài xế đã nhận cuốc và đang di chuyển tới điểm đón.',
    badge: 'Đã nhận',
    badgeColor: '#2563EB',
    badgeBg: '#DBEAFE',
    canCancel: true,
  },
  arrived: {
    title: 'Tài xế đã đến điểm đón',
    desc: 'Tài xế đã có mặt tại điểm đón. Vui lòng di chuyển ra xe.',
    badge: 'Tài xế đã đến',
    badgeColor: '#C2410C',
    badgeBg: '#FFEDD5',
    canCancel: true,
  },
  in_progress: {
    title: 'Đang trên đường tới điểm đến',
    desc: 'Chuyến đi đang diễn ra an toàn cùng DrivePlus.',
    badge: 'Đang thực hiện',
    badgeColor: '#7C3AED',
    badgeBg: '#EDE9FE',
    canCancel: false,
  },
  completed: {
    title: 'Chuyến đi đã hoàn thành',
    desc: 'Cảm ơn bạn đã lựa chọn và đồng hành cùng DrivePlus.',
    badge: 'Hoàn thành',
    badgeColor: '#16A34A',
    badgeBg: '#DCFCE7',
    canCancel: false,
  },
  cancelled: {
    title: 'Chuyến đã được hủy',
    desc: 'Chuyến đi này đã được hủy bỏ.',
    badge: 'Đã hủy',
    badgeColor: '#DC2626',
    badgeBg: '#FEE2E2',
    canCancel: false,
  },
};

const formatPrice = (amount) => {
  return amount == null ? '' : `${Number(amount).toLocaleString('vi-VN')}đ`;
};

const TripTrackingScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { bookingId } = route.params || {};

  const [booking, setBooking] = useState(null);
  const [driver, setDriver] = useState(null);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [showRequeuedBanner, setShowRequeuedBanner] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isPrivateActionLoading, setIsPrivateActionLoading] = useState(false);

  const prevStatusRef = useRef(null);
  const prevDriverIdRef = useRef(null);
  const requeuedTimeoutRef = useRef(null);
  const userCancelledRef = useRef(false);
  const pollingIntervalRef = useRef(null);
  const showCancelModalRef = useRef(showCancelModal);
  showCancelModalRef.current = showCancelModal;

  const stopPolling = () => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
  };

  // Dọn dẹp cờ module-level và timer khi màn hình unmount
  useEffect(() => {
    return () => {
      stopPolling();
      if (requeuedTimeoutRef.current) {
        clearTimeout(requeuedTimeoutRef.current);
        requeuedTimeoutRef.current = null;
      }
      clearBookingCancelledByUser(bookingId);
    };
  }, [bookingId]);

  // Hàm tải dữ liệu một lần
  const fetchTripData = useCallback(async () => {
    if (!bookingId) return;
    // Bỏ qua polling nếu khách đang mở modal hoặc đã bắt đầu gửi yêu cầu hủy / đã hủy
    if (userCancelledRef.current || isBookingCancelledByUser(bookingId) || showCancelModalRef.current) {
      return;
    }

    try {
      const { data: bData, error: bError } = await getBookingBrief(bookingId);
      // Nếu trong lúc chờ mạng mà khách đã bấm hủy -> bỏ qua ngay kết quả này
      if (userCancelledRef.current || isBookingCancelledByUser(bookingId)) {
        return;
      }

      if (bError || !bData) {
        setIsReconnecting(true);
        return;
      }

      setIsReconnecting(false);

      const oldStatus = prevStatusRef.current;
      const newStatus = bData.status;

      // Xử lý tình huống: tài xế vừa hủy chuyến khiến status quay về pending
      if (
        (oldStatus === 'accepted' || oldStatus === 'arrived') &&
        newStatus === 'pending' &&
        !bData.driver_id
      ) {
        setShowRequeuedBanner(true);
        setDriver(null);
        if (requeuedTimeoutRef.current) clearTimeout(requeuedTimeoutRef.current);
        requeuedTimeoutRef.current = setTimeout(() => {
          setShowRequeuedBanner(false);
        }, 8000);
      }

      // Xử lý tình huống: chuyến chuyển sang trạng thái cancelled
      if (newStatus === 'cancelled' && oldStatus !== 'cancelled') {
        stopPolling();

        // Nếu khách tự hủy -> TUYỆT ĐỐI KHÔNG hiện thông báo hủy tự động
        if (userCancelledRef.current || isBookingCancelledByUser(bookingId)) {
          return;
        }

        if (oldStatus === 'pending') {
          // Chỉ hiện khi: khách không tự hủy VÀ trước đó đang pending (hệ thống hủy do timeout)
          Alert.alert(
            'Thông báo',
            'Không tìm thấy tài xế, chuyến đã được hủy tự động.',
            [{ text: 'Về trang chủ', onPress: () => goHome(navigation) }]
          );
        } else {
          // Đã có tài xế nhưng bị hủy (ví dụ lỗi hiếm từ hệ thống)
          Alert.alert(
            'Thông báo',
            'Chuyến đã bị hủy.',
            [{ text: 'Về trang chủ', onPress: () => goHome(navigation) }]
          );
        }
        return;
      }

      // Xử lý tình huống: chuyến đi hoàn thành
      if (
        (oldStatus === 'in_progress' || oldStatus === 'arrived' || oldStatus === 'accepted') &&
        newStatus === 'completed'
      ) {
        stopPolling();
        Alert.alert(
          'Chuyến đi đã hoàn thành',
          'Cảm ơn bạn đã lựa chọn và đồng hành cùng DrivePlus.',
          [
            // style 'cancel': trên web (webAlert) hiện hộp xác nhận, OK = Đánh giá tài xế, Hủy = Về trang chủ
            { text: 'Về trang chủ', style: bData.driver_id ? 'cancel' : undefined, onPress: () => goHome(navigation) },
            ...(bData.driver_id
              ? [
                  {
                    text: 'Đánh giá tài xế',
                    onPress: () =>
                      navigation.navigate(NavigationName.Rating, {
                        bookingId,
                        driverId: bData.driver_id,
                      }),
                  },
                ]
              : []),
          ]
        );
      }

      prevStatusRef.current = newStatus;
      prevDriverIdRef.current = bData.driver_id;
      setBooking(bData);

      // Nếu chuyến có tài xế và đang hoạt động -> lấy thông tin tài xế
      if (
        ['accepted', 'arrived', 'in_progress'].includes(newStatus) &&
        bData.driver_id
      ) {
        const { data: dData } = await getTripDriver(bookingId);
        if (dData) {
          const d = Array.isArray(dData) ? dData[0] : dData;
          if (d) setDriver(d);
        }
      } else if (newStatus === 'completed' || newStatus === 'cancelled' || !bData.driver_id) {
        // Khi chuyến kết thúc hoặc hủy, xoá dữ liệu vị trí tài xế
        setDriver(null);
      }
    } catch {
      setIsReconnecting(true);
    } finally {
      setIsLoadingInitial(false);
    }
  }, [bookingId, navigation]);

  // Realtime: chuyến đổi trạng thái (tài xế nhận, đã đến, bắt đầu, hoàn thành, hủy) thì tải lại ngay
  useEffect(() => {
    if (!bookingId) return undefined;
    return subscribeToBooking(bookingId, () => {
      if (prevStatusRef.current === 'completed' || prevStatusRef.current === 'cancelled') return;
      fetchTripData();
    });
  }, [bookingId, fetchTripData]);

  // Vị trí tài xế gần như tức thì qua Broadcast driver_tracking_<bookingId> (driver_app gửi mỗi 5 giây khi có chuyến)
  const hasActiveDriver = ['accepted', 'arrived', 'in_progress'].includes(booking?.status) && !!booking?.driver_id;
  useEffect(() => {
    if (!bookingId || !hasActiveDriver) return undefined;
    return subscribeToDriverLocation(bookingId, (loc) => {
      setDriver((prev) =>
        prev
          ? {
              ...prev,
              lat: loc.lat,
              lng: loc.lng,
              heading: loc.heading ?? prev.heading,
              location_updated_at: loc.ts ? new Date(loc.ts).toISOString() : new Date().toISOString(),
            }
          : prev
      );
    });
  }, [bookingId, hasActiveDriver]);

  // Polling mỗi 8 giây khi màn hình đang hiển thị (dự phòng khi Realtime mất kết nối)
  useFocusEffect(
    useCallback(() => {
      // Nếu chuyến đã bị hủy hoặc khách đã tự hủy thì không kích hoạt polling
      if (isBookingCancelledByUser(bookingId) || prevStatusRef.current === 'cancelled') {
        userCancelledRef.current = true;
        stopPolling();
        return;
      }

      fetchTripData();

      pollingIntervalRef.current = setInterval(() => {
        // Dừng polling khi chuyến đã xong, đã hủy, hoặc khách đang mở modal hủy / đã bấm hủy
        if (
          userCancelledRef.current ||
          isBookingCancelledByUser(bookingId) ||
          showCancelModalRef.current ||
          prevStatusRef.current === 'completed' ||
          prevStatusRef.current === 'cancelled'
        ) {
          return;
        }
        fetchTripData();
      }, 8000);

      return () => {
        stopPolling();
        if (requeuedTimeoutRef.current) {
          clearTimeout(requeuedTimeoutRef.current);
          requeuedTimeoutRef.current = null;
        }
      };
    }, [fetchTripData, bookingId])
  );

  const handleCallDriver = () => {
    if (!driver?.driver_phone) return;
    Linking.openURL(`tel:${driver.driver_phone}`).catch(() => {
      Alert.alert('Lỗi', 'Không thể khởi chạy cuộc gọi.');
    });
  };

  const handleRateDriver = () => {
    if (!booking?.driver_id) return;
    navigation.navigate(NavigationName.Rating, {
      bookingId,
      driverId: booking.driver_id,
    });
  };

  // Đặt riêng tài xế quen bị từ chối / hết 3 phút: khách chọn gửi lại hoặc chuyển sang điều phối thường
  const handlePrivateAction = async (action) => {
    setIsPrivateActionLoading(true);
    const { error } =
      action === 'retry' ? await retryPrivateBooking(bookingId) : await releasePrivateBooking(bookingId);
    setIsPrivateActionLoading(false);
    if (error) {
      Alert.alert('Thông báo', 'Yêu cầu đã thay đổi, vui lòng thử lại.');
    }
    fetchTripData();
  };

  const handleCancelSuccess = () => {
    userCancelledRef.current = true;
    markBookingCancelledByUser(bookingId);
    stopPolling();
    // Cập nhật trạng thái sang cancelled và quay về Home
    setBooking((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
    goHome(navigation);
  };

  if (isLoadingInitial && !booking) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.loadingText}>Đang tải thông tin chuyến đi...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const currentStatus = booking?.status || 'pending';
  const cfg = STATUS_CONFIG[currentStatus] || STATUS_CONFIG.pending;

  // Kiểm tra vị trí GPS của tài xế có cũ hơn 60s không
  const isDriverLocationStale = (() => {
    if (!driver?.location_updated_at) return true;
    const diffMs = Date.now() - new Date(driver.location_updated_at).getTime();
    return diffMs > 60000;
  })();

  const pickupCoord =
    booking?.pickup_lat != null && booking?.pickup_lng != null
      ? { lat: booking.pickup_lat, lng: booking.pickup_lng }
      : null;

  const dropoffCoord =
    booking?.dropoff_lat != null && booking?.dropoff_lng != null
      ? { lat: booking.dropoff_lat, lng: booking.dropoff_lng }
      : null;

  const driverCoord =
    driver?.lat != null && driver?.lng != null
      ? { lat: driver.lat, lng: driver.lng, heading: driver.heading ?? null }
      : null;

  const isPrivatePending = currentStatus === 'pending' && !!booking?.preferred_driver_id;
  const privateAnswered = isPrivatePending && ['declined', 'expired'].includes(booking?.preferred_state);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Theo dõi chuyến đi</Text>
        <View style={styles.headerPlaceholder} />
      </View>

      {/* Thông báo kết nối lại nếu polling gặp lỗi */}
      {isReconnecting && (
        <View style={styles.offlineBanner}>
          <Ionicons name="cloud-offline-outline" size={14} color="#B45309" />
          <Text style={styles.offlineText}>Mất kết nối, đang thử lại...</Text>
        </View>
      )}

      {/* Biểu ngữ khi tài xế vừa hủy chuyến */}
      {showRequeuedBanner && (
        <View style={styles.requeuedBanner}>
          <Ionicons name="alert-circle-outline" size={16} color="#B91C1C" />
          <Text style={styles.requeuedText}>
            Tài xế đã hủy chuyến. Đang tìm tài xế khác...
          </Text>
        </View>
      )}

      {/* Bản đồ GoongMap hiển thị điểm đón, điểm đến và vị trí tài xế */}
      <View style={styles.mapContainer}>
        <GoongMap
          pickup={pickupCoord}
          destination={dropoffCoord}
          driver={driverCoord}
          follow={driverCoord ? 'driver' : null}
          style={{ flex: 1 }}
        />
      </View>

      <ScrollView
        style={styles.contentScroll}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* Thẻ trạng thái tiến trình */}
        <View style={styles.statusCard}>
          <View style={styles.statusHeader}>
            <Text style={styles.statusTitle}>{cfg.title}</Text>
            <View style={[styles.statusBadge, { backgroundColor: cfg.badgeBg }]}>
              <Text style={[styles.statusBadgeText, { color: cfg.badgeColor }]}>
                {cfg.badge}
              </Text>
            </View>
          </View>
          <Text style={styles.statusDesc}>
            {isPrivatePending
              ? privateAnswered
                ? booking.preferred_state === 'declined'
                  ? 'Tài xế quen đã từ chối yêu cầu. Bạn có thể gửi lại hoặc tìm tài xế khác.'
                  : 'Tài xế quen chưa trả lời trong 3 phút. Bạn có thể gửi lại hoặc tìm tài xế khác.'
                : 'Đang chờ tài xế quen của bạn trả lời (tối đa 3 phút).'
              : cfg.desc}
          </Text>
        </View>

        {/* Đặt riêng: gửi lại cho tài xế quen hoặc chuyển sang tìm tài xế khác */}
        {isPrivatePending && (
          <View style={styles.privateActions}>
            {privateAnswered && (
              <TouchableOpacity
                style={styles.privatePrimaryButton}
                activeOpacity={0.85}
                disabled={isPrivateActionLoading}
                onPress={() => handlePrivateAction('retry')}
              >
                <Text style={styles.privatePrimaryText}>Gửi lại</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.privateSecondaryButton}
              activeOpacity={0.85}
              disabled={isPrivateActionLoading}
              onPress={() => handlePrivateAction('release')}
            >
              <Text style={styles.privateSecondaryText}>Tìm tài xế khác</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Cảnh báo vị trí tài xế cũ (> 60s) */}
        {driver && isDriverLocationStale && (
          <View style={styles.staleLocationNotice}>
            <Ionicons name="time-outline" size={16} color="#D97706" />
            <Text style={styles.staleLocationText}>
              Vị trí tài xế chưa được cập nhật
            </Text>
          </View>
        )}

        {/* Thẻ thông tin tài xế (khi đã có dữ liệu) */}
        {driver && (
          <View style={styles.driverCard}>
            <View style={styles.driverCardHeader}>
              <View style={styles.driverInfoRow}>
                <View style={styles.driverAvatar}>
                  <Ionicons name="person" size={24} color="#2563EB" />
                </View>
                <View>
                  <Text style={styles.driverName}>{driver.driver_name || 'Tài xế đối tác'}</Text>
                  <View style={styles.driverRatingRow}>
                    <Ionicons name="star" size={14} color="#EAB308" />
                    <Text style={styles.driverRatingText}>
                      {driver.rating != null
                        ? `★ ${Number(driver.rating).toFixed(1)}`
                        : 'Chưa có đánh giá'}
                    </Text>
                  </View>
                </View>
              </View>

              {driver.driver_phone ? (
                <TouchableOpacity
                  style={styles.callButton}
                  activeOpacity={0.8}
                  onPress={handleCallDriver}
                >
                  <Ionicons name="call" size={16} color="#FFFFFF" />
                  <Text style={styles.callButtonText}>Gọi điện</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.vehicleDivider} />

            <View style={styles.vehicleDetails}>
              <Text style={styles.vehicleText}>
                {[driver.vehicle_make, driver.vehicle_model, driver.vehicle_seats ? `${driver.vehicle_seats} chỗ` : null]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
              {driver.vehicle_plate ? (
                <View style={styles.vehiclePlateBadge}>
                  <Text style={styles.vehiclePlateText}>{driver.vehicle_plate}</Text>
                </View>
              ) : null}
            </View>

            {/* Hiển thị tọa độ chữ tài xế */}
            {driver.lat != null && driver.lng != null && (
              <View style={styles.coordsBox}>
                <Ionicons name="navigate-circle-outline" size={14} color="#64748B" />
                <Text style={styles.coordsText}>
                  Tọa độ tài xế: {Number(driver.lat).toFixed(4)}, {Number(driver.lng).toFixed(4)}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Thẻ hiển thị cước phí chuyến đi */}
        {booking?.estimated_price != null && (
          <View style={styles.priceCard}>
            <Text style={styles.priceLabel}>Giá cước chuyến đi</Text>
            <Text style={styles.priceValue}>{formatPrice(booking.estimated_price)}</Text>
          </View>
        )}

        {/* Nút hành động: Hủy chuyến hoặc Đánh giá */}
        {cfg.canCancel && (
          <View style={styles.cancelSection}>
            <TouchableOpacity
              style={styles.cancelButton}
              activeOpacity={0.8}
              onPress={() => setShowCancelModal(true)}
            >
              <Text style={styles.cancelButtonText}>Hủy chuyến</Text>
            </TouchableOpacity>
          </View>
        )}

        {currentStatus === 'completed' && (
          <View style={styles.completedActions}>
            {booking?.driver_id ? (
              <TouchableOpacity
                style={styles.rateButton}
                activeOpacity={0.85}
                onPress={handleRateDriver}
              >
                <Text style={styles.rateButtonText}>Đánh giá tài xế</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={styles.homeButton}
              activeOpacity={0.85}
              onPress={() => goHome(navigation)}
            >
              <Text style={styles.homeButtonText}>Về trang chủ</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Modal hủy chuyến có lý do và phí */}
      <CancelBookingModal
        visible={showCancelModal}
        bookingId={bookingId}
        bookingStatus={currentStatus}
        onSubmitStart={() => {
          userCancelledRef.current = true;
          markBookingCancelledByUser(bookingId);
        }}
        onSubmitEnd={() => {
          if (!isBookingCancelledByUser(bookingId)) {
            userCancelledRef.current = false;
          }
        }}
        onClose={() => {
          setShowCancelModal(false);
          if (!isBookingCancelledByUser(bookingId)) {
            userCancelledRef.current = false;
          }
        }}
        onSuccess={handleCancelSuccess}
      />
    </SafeAreaView>
  );
};

export default TripTrackingScreen;

