import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import NavigationName from '../constants/NavigationName';
import GoongMap from '../components/GoongMap';
import CancelBookingModal from '../components/CancelBookingModal';
import { supabase } from '../services/supabaseClient';
import {
  getBookingBrief,
  getTripDriver,
  markBookingCancelledByUser,
  isBookingCancelledByUser,
  clearBookingCancelledByUser,
} from '../services/bookingService';
import { getMyRatedBookingIds } from '../services/ratingService';
import { getDirections } from '../services/goongService';
import { watchUserLocation } from '../services/locationService';
import goHome from '../navigation/goHome';
import { styles } from './TripTrackingScreen.styles';

const haversineKm = (a, b) => {
  if (!a || !b || a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
};

const formatWaitClock = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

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
  const [userCoord, setUserCoord] = useState(null);
  const [etaInfo, setEtaInfo] = useState(null); // { minutes, distanceKm, polyline, isEstimate }
  const [pendingElapsedSec, setPendingElapsedSec] = useState(0);
  const [handovers, setHandovers] = useState([]); // [{ phase, checklist, urls }]
  const [hasRated, setHasRated] = useState(false);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [showRequeuedBanner, setShowRequeuedBanner] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);

  const prevStatusRef = useRef(null);
  const prevDriverIdRef = useRef(null);
  const requeuedTimeoutRef = useRef(null);
  const userCancelledRef = useRef(false);
  const cancelDoneRef = useRef(false);
  const completedAlertShownRef = useRef(false);
  const cancelledAlertShownRef = useRef(false);
  const isFetchingRef = useRef(false);
  const pollingIntervalRef = useRef(null);
  const lastEtaFetchRef = useRef({ at: 0, lat: null, lng: null, status: null });
  const showCancelModalRef = useRef(showCancelModal);
  showCancelModalRef.current = showCancelModal;

  const stopPolling = () => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
  };

  // Reset cờ hủy khi bookingId thay đổi và dọn dẹp timer/interval khi unmount
  useEffect(() => {
    cancelDoneRef.current = false;
    userCancelledRef.current = false;
    completedAlertShownRef.current = false;
    cancelledAlertShownRef.current = false;
    prevStatusRef.current = null;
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
    if (!bookingId || isFetchingRef.current) return;
    // Bỏ qua polling nếu khách đã hủy thành công, đang gửi yêu cầu hủy, hoặc đang mở modal
    if (
      cancelDoneRef.current ||
      userCancelledRef.current ||
      isBookingCancelledByUser(bookingId) ||
      showCancelModalRef.current
    ) {
      return;
    }

    isFetchingRef.current = true;
    try {
      const { data: bData, error: bError } = await getBookingBrief(bookingId);
      // Nếu trong lúc chờ mạng mà khách đã bấm hủy hoặc đã hủy xong -> bỏ qua ngay kết quả này
      if (
        cancelDoneRef.current ||
        userCancelledRef.current ||
        isBookingCancelledByUser(bookingId)
      ) {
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
        prevStatusRef.current = 'cancelled';
        stopPolling();

        // Mọi alert hủy CHỈ được hiện khi:
        // không cancelDoneRef.current VÀ không userCancelledRef.current VÀ không showCancelModal (và ref) VÀ không isBookingCancelledByUser
        if (
          cancelDoneRef.current ||
          userCancelledRef.current ||
          showCancelModalRef.current ||
          isBookingCancelledByUser(bookingId) ||
          cancelledAlertShownRef.current
        ) {
          return;
        }
        cancelledAlertShownRef.current = true;

        if (oldStatus === 'pending') {
          // Chỉ hiện khi: khách không tự hủy VÀ trước đó đang pending (hệ thống hủy do timeout)
          if (Platform.OS === 'web') {
            window.alert('Thông báo: Không tìm thấy tài xế, chuyến đã được hủy tự động.');
            goHome(navigation);
          } else {
            Alert.alert(
              'Thông báo',
              'Không tìm thấy tài xế, chuyến đã được hủy tự động.',
              [{ text: 'Về trang chủ', onPress: () => goHome(navigation) }]
            );
          }
        } else {
          // Đã có tài xế nhưng bị hủy (ví dụ lỗi hiếm từ hệ thống)
          if (Platform.OS === 'web') {
            window.alert('Thông báo: Chuyến đã bị hủy.');
            goHome(navigation);
          } else {
            Alert.alert(
              'Thông báo',
              'Chuyến đã bị hủy.',
              [{ text: 'Về trang chủ', onPress: () => goHome(navigation) }]
            );
          }
        }
        return;
      }

      // Xử lý tình huống: chuyến đi hoàn thành
      if (
        (oldStatus === 'in_progress' || oldStatus === 'arrived' || oldStatus === 'accepted') &&
        newStatus === 'completed'
      ) {
        prevStatusRef.current = 'completed';
        stopPolling();
        if (!completedAlertShownRef.current) {
          completedAlertShownRef.current = true;
          if (Platform.OS === 'web') {
            window.alert('Chuyến đi đã hoàn thành!\nCảm ơn bạn đã lựa chọn và đồng hành cùng DrivePlus.');
            if (bData.driver_id) {
              navigation.navigate(NavigationName.Rating, {
                bookingId,
                driverId: bData.driver_id,
              });
            } else {
              goHome(navigation);
            }
          } else {
            Alert.alert(
              'Chuyến đi đã hoàn thành',
              'Cảm ơn bạn đã lựa chọn và đồng hành cùng DrivePlus.',
              [
                { text: 'Về trang chủ', onPress: () => goHome(navigation) },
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
        }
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

      if (newStatus === 'completed') {
        getMyRatedBookingIds().then(({ data: ratedIds }) => {
          if (Array.isArray(ratedIds)) {
            setHasRated(ratedIds.includes(bookingId));
          }
        }).catch(() => {});
      }

      if (['in_progress', 'completed'].includes(newStatus)) {
        supabase
          .from('booking_handovers')
          .select('phase, photo_paths, checklist, created_at')
          .eq('booking_id', bookingId)
          .order('created_at', { ascending: true })
          .then(async ({ data: rows }) => {
            if (!Array.isArray(rows) || rows.length === 0) return;
            const enriched = await Promise.all(
              rows.map(async (row) => {
                const paths = Array.isArray(row.photo_paths) ? row.photo_paths : [];
                let urls = [];
                if (paths.length > 0) {
                  const { data: signed } = await supabase.storage
                    .from('booking-proofs')
                    .createSignedUrls(paths, 3600);
                  urls = Array.isArray(signed)
                    ? signed.map((s) => s?.signedUrl).filter(Boolean)
                    : [];
                }
                return { ...row, urls };
              })
            );
            setHandovers(enriched);
          })
          .catch(() => {});
      }
    } catch {
      setIsReconnecting(true);
    } finally {
      isFetchingRef.current = false;
      setIsLoadingInitial(false);
    }
  }, [bookingId, navigation]);

  // Polling mỗi 4 giây khi màn hình đang hiển thị
  useFocusEffect(
    useCallback(() => {
      // Nếu chuyến đã bị hủy hoặc khách đã tự hủy thì không kích hoạt polling
      if (
        cancelDoneRef.current ||
        isBookingCancelledByUser(bookingId) ||
        prevStatusRef.current === 'cancelled'
      ) {
        stopPolling();
        return;
      }

      fetchTripData();

      pollingIntervalRef.current = setInterval(() => {
        // Dừng polling khi chuyến đã xong, đã hủy, hoặc khách đang mở modal hủy / đã bấm hủy
        if (
          cancelDoneRef.current ||
          userCancelledRef.current ||
          isBookingCancelledByUser(bookingId) ||
          showCancelModalRef.current ||
          prevStatusRef.current === 'completed' ||
          prevStatusRef.current === 'cancelled'
        ) {
          return;
        }
        fetchTripData();
      }, 4000);

      return () => {
        stopPolling();
        if (requeuedTimeoutRef.current) {
          clearTimeout(requeuedTimeoutRef.current);
          requeuedTimeoutRef.current = null;
        }
      };
    }, [fetchTripData, bookingId])
  );

  // Đăng ký Supabase Realtime để đồng bộ tức thì khi tài xế nhận cuốc hoặc cập nhật trạng thái
  useEffect(() => {
    if (!bookingId || !supabase) return;
    const channel = supabase
      .channel(`tracking_booking_${bookingId}_${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bookings',
          filter: `id=eq.${bookingId}`,
        },
        () => {
          fetchTripData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [bookingId, fetchTripData]);

  // Đếm thời gian chờ tìm tài xế khi chuyến đang ở trạng thái pending (tối đa 3 phút)
  useEffect(() => {
    if (booking?.status !== 'pending') {
      setPendingElapsedSec(0);
      return undefined;
    }
    const baseMs = booking?.created_at ? new Date(booking.created_at).getTime() : Date.now();
    const updateClock = () => {
      const sec = Math.max(0, Math.floor((Date.now() - baseMs) / 1000));
      setPendingElapsedSec(sec);
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, [booking?.status, booking?.created_at]);

  // Theo dõi vị trí GPS thực của khách hàng liên tục khi chuyến còn hoạt động
  useEffect(() => {
    const st = booking?.status;
    if (st === 'completed' || st === 'cancelled') return undefined;
    return watchUserLocation((coords) => {
      if (coords?.lat != null && coords?.lng != null) {
        setUserCoord({ lat: coords.lat, lng: coords.lng, heading: coords.heading ?? null });
      }
    });
  }, [booking?.status]);

  // Lắng nghe Broadcast vị trí live của tài xế qua kênh driver_tracking_<bookingId>
  useEffect(() => {
    const st = booking?.status;
    if (!bookingId || !supabase || !['accepted', 'arrived', 'in_progress'].includes(st)) {
      return undefined;
    }
    const ch = supabase
      .channel(`driver_tracking_${bookingId}`, { config: { private: true } })
      .on('broadcast', { event: 'location_update' }, ({ payload }) => {
        if (payload?.lat == null || payload?.lng == null) return;
        setDriver((prev) =>
          prev
            ? {
                ...prev,
                lat: Number(payload.lat),
                lng: Number(payload.lng),
                heading: payload.heading ?? prev.heading,
                location_updated_at: new Date().toISOString(),
              }
            : {
                lat: Number(payload.lat),
                lng: Number(payload.lng),
                heading: payload.heading ?? null,
                location_updated_at: new Date().toISOString(),
              }
        );
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [bookingId, booking?.status]);

  // Tính thời gian dự kiến (ETA) và lộ trình cho cả lúc tài xế đến đón ('accepted') và lúc đang chở khách ('in_progress')
  useEffect(() => {
    const status = booking?.status;
    if (status !== 'accepted' && status !== 'in_progress') {
      setEtaInfo(null);
      lastEtaFetchRef.current = { at: 0, lat: null, lng: null, status: null };
      return undefined;
    }

    let from = null;
    let to = null;

    if (status === 'accepted') {
      if (driver?.lat == null || driver?.lng == null || booking?.pickup_lat == null || booking?.pickup_lng == null) {
        return undefined;
      }
      from = { lat: Number(driver.lat), lng: Number(driver.lng) };
      to = { lat: Number(booking.pickup_lat), lng: Number(booking.pickup_lng) };
    } else {
      // status === 'in_progress': đi từ vị trí hiện tại (driver hoặc user GPS hoặc pickup) tới điểm dừng kế tiếp / điểm đến cuối
      if (driver?.lat != null && driver?.lng != null) {
        from = { lat: Number(driver.lat), lng: Number(driver.lng) };
      } else if (userCoord?.lat != null && userCoord?.lng != null) {
        from = { lat: Number(userCoord.lat), lng: Number(userCoord.lng) };
      } else if (booking?.pickup_lat != null && booking?.pickup_lng != null) {
        from = { lat: Number(booking.pickup_lat), lng: Number(booking.pickup_lng) };
      }

      const stops = Array.isArray(booking?.stops) ? booking.stops : [];
      const nextStop = stops.find((s) => s?.status !== 'completed' && s?.lat != null && s?.lng != null);
      if (nextStop) {
        to = { lat: Number(nextStop.lat), lng: Number(nextStop.lng) };
      } else if (booking?.dropoff_lat != null && booking?.dropoff_lng != null) {
        to = { lat: Number(booking.dropoff_lat), lng: Number(booking.dropoff_lng) };
      }
      if (!from || !to) return undefined;
    }

    const straightKm = haversineKm(from, to);

    // Hiển thị ngay ước lượng tức thì (đường bộ ~ 1.25x đường chim bay, vận tốc trung bình 25 km/h)
    if (straightKm != null) {
      const approxKm = Math.round(straightKm * 1.25 * 10) / 10;
      const approxMin = Math.max(1, Math.round((approxKm / 25) * 60));
      setEtaInfo((prev) =>
        prev && !prev.isEstimate && lastEtaFetchRef.current.status === status
          ? prev
          : { minutes: approxMin, distanceKm: approxKm, polyline: prev?.polyline ?? null, isEstimate: true }
      );
    }

    // Throttle gọi Goong Direction: chỉ gọi lại khi đổi pha, quá 15 giây, hoặc di chuyển >= 150m
    const now = Date.now();
    const prev = lastEtaFetchRef.current;
    const movedKm = prev.lat != null ? haversineKm({ lat: prev.lat, lng: prev.lng }, from) : Infinity;
    if (prev.status === status && now - prev.at < 15000 && movedKm < 0.15) {
      return undefined;
    }

    lastEtaFetchRef.current = { at: now, lat: from.lat, lng: from.lng, status };
    let cancelled = false;
    getDirections(from, to).then(({ data }) => {
      if (cancelled || !data) return;
      setEtaInfo({
        minutes: Math.max(1, Number(data.durationMin) || 1),
        distanceKm: data.distanceKm,
        polyline: data.polyline ?? null,
        isEstimate: false,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    booking?.status,
    booking?.pickup_lat,
    booking?.pickup_lng,
    booking?.dropoff_lat,
    booking?.dropoff_lng,
    JSON.stringify(booking?.stops),
    driver?.lat,
    driver?.lng,
    userCoord?.lat,
    userCoord?.lng,
  ]);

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

  const handleCancelSuccess = () => {
    stopPolling();
    cancelDoneRef.current = true;
    userCancelledRef.current = false;
    markBookingCancelledByUser(bookingId);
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
  let cfg = STATUS_CONFIG[currentStatus] || STATUS_CONFIG.pending;

  // Khi đang di chuyển trong chuyến đi, hiển thị tiến độ chi tiết của từng điểm dừng
  if (currentStatus === 'in_progress' && Array.isArray(booking?.stops) && booking.stops.length > 0) {
    const stops = booking.stops;
    const activeIndex = stops.findIndex((s) => s?.status !== 'completed');
    if (activeIndex !== -1) {
      const activeStop = stops[activeIndex];
      const isArrived = activeStop?.status === 'arrived';
      const label = activeStop.type === 'pickup' ? `điểm đón thêm` : `điểm trả ${activeIndex + 1}`;
      cfg = {
        ...cfg,
        title: isArrived ? `Tài xế đã đến ${label}` : `Tài xế đang tới ${label}`,
        desc: isArrived
          ? `Tài xế đang có mặt tại: ${activeStop.address}`
          : `Điểm tiếp theo: ${activeStop.address}`,
        badge: isArrived ? 'Đã đến điểm dừng' : 'Đang di chuyển',
      };
    } else {
      cfg = {
        ...cfg,
        title: 'Đang tới điểm đến cuối cùng',
        desc: `Điểm đến: ${booking?.dropoff_address || ''}`,
        badge: 'Chặng cuối',
      };
    }
  }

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

  // Danh sách các điểm đón trên bản đồ (gồm pickup chính và stop pickup nếu có)
  const mapPickups = (() => {
    const list = [];
    if (pickupCoord) list.push(pickupCoord);
    if (Array.isArray(booking?.stops)) {
      booking.stops.forEach((s) => {
        if (s?.type === 'pickup' && s?.lat != null && s?.lng != null) {
          list.push({ lat: s.lat, lng: s.lng });
        }
      });
    }
    return list;
  })();

  // Danh sách các điểm đến trên bản đồ (gồm stop dropoff nếu có và dropoff cuối)
  const mapDestinations = (() => {
    const list = [];
    if (Array.isArray(booking?.stops)) {
      booking.stops.forEach((s) => {
        if (s?.type !== 'pickup' && s?.lat != null && s?.lng != null) {
          list.push({ lat: s.lat, lng: s.lng });
        }
      });
    }
    if (dropoffCoord) {
      list.push(dropoffCoord);
    }
    return list;
  })();

  const driverCoord =
    driver?.lat != null && driver?.lng != null
      ? { lat: driver.lat, lng: driver.lng }
      : null;

  const liveUserCoord =
    userCoord ?? (currentStatus === 'in_progress' && driverCoord ? driverCoord : null);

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

      {/* Bản đồ GoongMap hiển thị các điểm đón (A, B), điểm đến (1, 2), vị trí tài xế, vị trí user live và lộ trình */}
      <View style={styles.mapContainer}>
        <GoongMap
          pickups={mapPickups}
          destinations={mapDestinations}
          driver={driverCoord}
          userLocation={liveUserCoord}
          followUser={currentStatus === 'pending' || currentStatus === 'in_progress'}
          routeLine={['accepted', 'in_progress'].includes(currentStatus) ? etaInfo?.polyline ?? null : null}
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
          <Text style={styles.statusDesc}>{cfg.desc}</Text>

          {/* Đồng hồ chờ tìm tài xế khi pending */}
          {currentStatus === 'pending' && (
            <View style={styles.pendingTimerBox}>
              <Text style={styles.pendingTimerText}>Đang tìm tài xế gần nhất...</Text>
              <Text style={styles.pendingTimerClock}>
                {formatWaitClock(pendingElapsedSec)} / 03:00
              </Text>
            </View>
          )}

          {/* Hiển thị thời gian tài xế sẽ xuất hiện tại điểm đón khi đã nhận cuốc */}
          {currentStatus === 'accepted' && (
            <View style={styles.etaCard}>
              <View style={styles.etaLeft}>
                <View style={styles.etaIconWrap}>
                  <Ionicons name="time" size={20} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.etaTitle}>
                    {etaInfo
                      ? etaInfo.minutes <= 1
                        ? 'Tài xế sắp đến điểm đón (~1 phút)'
                        : `Tài xế sẽ đến đón trong ~${etaInfo.minutes} phút`
                      : 'Đang tính thời gian tài xế đến...'}
                  </Text>
                  <Text style={styles.etaSub}>
                    {etaInfo
                      ? `Cách điểm đón khoảng ${etaInfo.distanceKm} km${driver?.vehicle_plate ? ` • ${driver.vehicle_plate}` : ''}`
                      : 'Đang chờ tín hiệu GPS từ tài xế'}
                  </Text>
                </View>
              </View>
              {etaInfo ? (
                <View style={styles.etaPill}>
                  <Text style={styles.etaPillValue}>~{etaInfo.minutes}</Text>
                  <Text style={styles.etaPillUnit}>phút</Text>
                </View>
              ) : null}
            </View>
          )}
        </View>

        {/* Thẻ lộ trình chuyến đi theo đúng thứ tự: Điểm đón chính, các stops, điểm đến cuối */}
        <View style={[styles.statusCard, { marginTop: 12 }]}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#64748B', marginBottom: 8 }}>
            LỘ TRÌNH CHUYẾN ĐI
          </Text>

          {/* Điểm đón chính */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 }}>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: '#16A34A',
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 10,
                marginTop: 2,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>A</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>Điểm đón</Text>
              <Text style={{ fontSize: 13, color: '#1E293B', fontWeight: '500', marginTop: 1 }}>
                {booking?.pickup_address || 'Điểm đón'}
              </Text>
            </View>
          </View>

          {/* Danh sách các điểm dừng trung gian và điểm đến cuối */}
          {(() => {
            const stopsList = Array.isArray(booking?.stops) ? booking.stops : [];
            let dropoffIdx = 1;
            const items = [];

            // Các stops theo đúng thứ tự
            stopsList.forEach((s) => {
              if (s?.address) {
                let statusBadge = null;
                if (s.status === 'completed') {
                  statusBadge = { text: s.type === 'pickup' ? '✓ Đã đón' : '✓ Đã trả xong', color: '#16A34A', bg: '#DCFCE7' };
                } else if (s.status === 'arrived') {
                  statusBadge = { text: '📍 Tài xế đã đến', color: '#C2410C', bg: '#FFEDD5' };
                }

                if (s.type === 'pickup') {
                  items.push({
                    badge: 'B',
                    badgeColor: '#16A34A',
                    label: 'Đón thêm',
                    address: s.address,
                    statusBadge,
                  });
                } else {
                  items.push({
                    badge: '' + dropoffIdx++,
                    badgeColor: '#EA580C',
                    label: 'Trả',
                    address: s.address,
                    statusBadge,
                  });
                }
              }
            });

            // Điểm đến cuối cùng
            if (booking?.dropoff_address) {
              items.push({
                badge: '' + dropoffIdx,
                badgeColor: '#EA580C',
                label: 'Điểm đến cuối',
                address: booking.dropoff_address,
                statusBadge: currentStatus === 'completed' ? { text: '✓ Hoàn thành', color: '#16A34A', bg: '#DCFCE7' } : null,
              });
            }

            return items.map((item, idx) => (
              <View
                key={`route_step_${idx}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  marginTop: 8,
                  paddingTop: 8,
                  borderTopWidth: 1,
                  borderTopColor: '#F1F5F9',
                }}
              >
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    backgroundColor: item.badgeColor,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 10,
                    marginTop: 2,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>{item.badge}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                      {item.label}
                    </Text>
                    {item.statusBadge && (
                      <View style={{ backgroundColor: item.statusBadge.bg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: item.statusBadge.color }}>
                          {item.statusBadge.text}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={{ fontSize: 13, color: '#1E293B', fontWeight: '500', marginTop: 1 }}>
                    {item.address}
                  </Text>
                </View>
              </View>
            ));
          })()}
        </View>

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

        {/* Ảnh bàn giao xe từ tài xế (Thuê tài xế) */}
        {handovers.length > 0 && (
          <View style={[styles.statusCard, { marginTop: 12 }]}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#64748B', marginBottom: 10 }}>
              BIÊN BẢN BÀN GIAO XE ({handovers.length} GIAI ĐOẠN)
            </Text>
            {handovers.map((h) => (
              <View key={h.phase} style={{ marginBottom: 12 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B', marginBottom: 4 }}>
                  {h.phase === 'pickup' ? '1. Lúc nhận xe' : '2. Lúc trả xe'}
                </Text>
                <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 8 }}>
                  Nhiên liệu: {h.checklist?.fuel_level_percent ?? '--'}% • Trầy xước: {h.checklist?.paint_scratch ? 'Có' : 'Không'}
                  {h.checklist?.note ? ` • Ghi chú: ${h.checklist.note}` : ''}
                </Text>
                {h.urls?.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {h.urls.map((u, idx) => (
                      <Image
                        key={`${h.phase}_${idx}`}
                        source={{ uri: u }}
                        style={{ width: 70, height: 54, borderRadius: 8, backgroundColor: '#E2E8F0' }}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ))}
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
              hasRated ? (
                <View style={[styles.rateButton, { backgroundColor: '#DCFCE7' }]}>
                  <Text style={[styles.rateButtonText, { color: '#16A34A' }]}>✓ Đã đánh giá tài xế</Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.rateButton}
                  activeOpacity={0.85}
                  onPress={handleRateDriver}
                >
                  <Text style={styles.rateButtonText}>Đánh giá tài xế</Text>
                </TouchableOpacity>
              )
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
          if (!cancelDoneRef.current && !isBookingCancelledByUser(bookingId)) {
            userCancelledRef.current = false;
          }
        }}
        onClose={() => {
          setShowCancelModal(false);
          if (!cancelDoneRef.current && !isBookingCancelledByUser(bookingId)) {
            userCancelledRef.current = false;
          }
        }}
        onSuccess={handleCancelSuccess}
      />
    </SafeAreaView>
  );
};

export default TripTrackingScreen;

