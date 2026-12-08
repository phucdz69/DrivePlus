import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from './AuthContext';
import { initialState, PHASE, rideReducer } from '../state/rideMachine';
import { ACTIVE_STATUSES } from '../constants/bookingStatus';
import { getDriverProfile, setOnline } from '../services/driverApi';
import {
  acceptOffer,
  declineOffer,
  getMyPendingOffer,
  subscribeToMyOffers,
} from '../services/offerApi';
import {
  advanceBooking,
  advanceBookingStop,
  cancelByDriver,
  getMyActiveBooking,
  normalizeBooking,
  subscribeToBooking,
} from '../services/bookingApi';
import {
  setTrackingMode,
  startDriverLocationTracking,
  stopDriverLocationTracking,
} from '../services/locationTracking';
import { supabase } from '../services/supabaseClient';
import { getErrorCode } from '../utils/errors';
import { notify } from '../utils/notify';

const DriverSessionContext = createContext(undefined);

// Chừa 500ms cho độ trễ mạng để đồng hồ máy không "thắng" server.
const DEADLINE_SAFETY_MS = 500;
const STALE_ONLINE_MS = 5 * 60 * 1000;

// Hạn dùng dựa trên khoảng cách expires_at - created_at (cùng giờ server), không so với giờ máy.
const decorateOffer = (offer) => {
  const durationMs = Math.max(
    new Date(offer.expires_at).getTime() - new Date(offer.created_at).getTime(),
    0,
  );
  return { ...offer, durationMs, deadlineAt: Date.now() + durationMs - DEADLINE_SAFETY_MS };
};

export const DriverSessionProvider = ({ children }) => {
  const { user } = useAuth();
  const driverId = user?.id ?? null;
  const [state, dispatch] = useReducer(rideReducer, initialState);

  const stateRef = useRef(state);
  // Đồng bộ ref sau mỗi lần render để callback async luôn đọc được state mới nhất.
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const acceptingRef = useRef(false);
  const advancingRef = useRef(false);
  const togglingOnlineRef = useRef(false);
  const deviceSessionIdRef = useRef(`${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

  const isOnline = state.phase !== PHASE.OFFLINE && state.phase !== PHASE.GOING_ONLINE;
  const bookingId = state.booking?.id ?? null;
  const bookingStatus = state.booking?.status ?? null;

  // Đồng bộ lại từ DB: server là nguồn sự thật cho cả chuyến đang chạy lẫn lời mời đang mở.
  const reconcile = useCallback(async () => {
    const { phase } = stateRef.current;
    if (phase === PHASE.OFFLINE || phase === PHASE.GOING_ONLINE || phase === PHASE.ACCEPTING) return;

    const active = await getMyActiveBooking();
    if (active.error) return;
    if (active.data) {
      const currentStops = stateRef.current.booking?.stops;
      let mergedData = active.data;
      if (
        Array.isArray(currentStops) &&
        Array.isArray(active.data.stops) &&
        currentStops.length === active.data.stops.length
      ) {
        // Giữ lại tiến độ điểm dừng local nếu DB chưa kịp sync
        const mergedStops = active.data.stops.map((s, i) => {
          const cur = currentStops[i];
          if (cur?.status === 'completed') return { ...s, ...cur };
          if (cur?.status === 'arrived' && s?.status !== 'completed') return { ...s, ...cur };
          return s;
        });
        mergedData = { ...active.data, stops: mergedStops };
      }
      dispatch({ type: 'SYNC_OK', booking: mergedData, at: Date.now() });
      return;
    }

    const current = stateRef.current;
    if (current.phase === PHASE.ON_TRIP || current.phase === PHASE.ADVANCING || current.phase === PHASE.SYNCING) {
      // DB không còn chuyến đang chạy: có thể đã hoàn thành/hủy khi mình bị lỡ sự kiện.
      if (current.booking?.status !== 'completed') dispatch({ type: 'SYNC_OK', booking: null, at: Date.now() });
      return;
    }

    const pending = await getMyPendingOffer();
    if (!pending.error && pending.data) {
      if (stateRef.current.phase === PHASE.IDLE) {
        dispatch({ type: 'OFFER_IN', offer: decorateOffer(pending.data) });
      }
      return;
    }

    // Nếu server (worker/cron) đã chuyển tài xế về offline do quá hạn không hoạt động thì đồng bộ lại UI.
    if (stateRef.current.phase === PHASE.IDLE) {
      const prof = await getDriverProfile();
      if (prof.data && prof.data.is_online === false && stateRef.current.phase === PHASE.IDLE) {
        await stopDriverLocationTracking();
        dispatch({ type: 'GO_OFFLINE' });
      }
    }
  }, []);

  // Khôi phục khi mở lại app: nếu đang trực tuyến hoặc có chuyến dở thì vào lại đúng trạng thái.
  useEffect(() => {
    if (!driverId) return undefined;
    let cancelled = false;

    (async () => {
      const [profile, active] = await Promise.all([getDriverProfile(), getMyActiveBooking()]);
      if (cancelled || stateRef.current.phase !== PHASE.OFFLINE) return;
      if (!profile.data?.is_online && !active.data) return;

      if (!active.data && profile.data?.is_online) {
        const lastPing = profile.data.location_updated_at
          ? new Date(profile.data.location_updated_at).getTime()
          : 0;
        if (!lastPing || Number.isNaN(lastPing) || Date.now() - lastPing > STALE_ONLINE_MS) {
          await setOnline(false);
          return;
        }
      }

      dispatch({ type: 'GO_ONLINE' });
      const tracking = await startDriverLocationTracking(driverId);
      if (cancelled) return;
      if (tracking.error) {
        dispatch({ type: 'ONLINE_FAIL', error: tracking.error.message });
        return;
      }
      dispatch({ type: 'ONLINE_OK' });
      if (active.data) dispatch({ type: 'SYNC_OK', booking: active.data, at: Date.now() });
      else reconcile();
    })();

    return () => {
      cancelled = true;
    };
  }, [driverId, reconcile]);

  // Kênh lời mời chỉ phụ thuộc giá trị nguyên thủy, không dựng lại mỗi lần state đổi.
  useEffect(() => {
    if (!driverId || !isOnline) return undefined;
    const unsubscribe = subscribeToMyOffers(driverId, {
      onOffer: (offer) => {
        if (offer.status === 'pending') dispatch({ type: 'OFFER_IN', offer: decorateOffer(offer) });
      },
      onOfferUpdate: (offer) => {
        if (offer.status !== 'pending') dispatch({ type: 'OFFER_GONE', offerId: offer.id });
      },
      // Mỗi lần (kết nối lại) SUBSCRIBED, đọc lại DB để bù sự kiện bị lỡ.
      onStatus: (status) => {
        if (status === 'SUBSCRIBED') reconcile();
      },
    });
    return unsubscribe;
  }, [driverId, isOnline, reconcile]);

  // Theo dõi chuyến đang chạy (khách hủy, đổi trạng thái từ nơi khác).
  useEffect(() => {
    if (!bookingId) return undefined;
    return subscribeToBooking(bookingId, {
      onChange: (booking) => dispatch({ type: 'BOOKING_UPDATE', booking }),
      onStatus: (status) => {
        if (status === 'SUBSCRIBED') reconcile();
      },
    });
  }, [bookingId, reconcile]);

  // Đưa app lên foreground thì đồng bộ lại.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') reconcile();
    });
    return () => subscription.remove();
  }, [reconcile]);

  // Đổi tần suất GPS theo trạng thái chuyến.
  useEffect(() => {
    if (!isOnline) return;
    const hasActiveTrip = bookingId && ACTIVE_STATUSES.includes(bookingStatus);
    setTrackingMode(hasActiveTrip ? 'trip' : 'idle', hasActiveTrip ? bookingId : null);
  }, [isOnline, bookingId, bookingStatus]);

  // Chống xung đột đa thiết bị: chỉ thiết bị mới nhất bật trực tuyến giữ quyền phát GPS & nhận cuốc.
  useEffect(() => {
    if (!driverId || !isOnline || !supabase) return undefined;
    const mySessionId = deviceSessionIdRef.current;
    const channel = supabase
      .channel(`driver_device_lock_${driverId}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'session_takeover' }, async ({ payload }) => {
        if (!payload?.sessionId || payload.sessionId === mySessionId) return;
        await stopDriverLocationTracking();
        const currentPhase = stateRef.current.phase;
        if (currentPhase === PHASE.IDLE || currentPhase === PHASE.OFFERED) {
          dispatch({ type: 'GO_OFFLINE' });
          notify(
            'Tài khoản đang trực tuyến ở thiết bị khác',
            'Thiết bị này đã tự động dừng phát GPS và chuyển sang ngoại tuyến để tránh xung đột vị trí.',
          );
        } else {
          notify(
            'Phát hiện thiết bị khác đang trực tuyến',
            'Thiết bị này đã tạm dừng phát GPS để tránh nhảy vị trí trên bản đồ.',
          );
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.send({
            type: 'broadcast',
            event: 'session_takeover',
            payload: { sessionId: mySessionId, at: Date.now() },
          });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [driverId, isOnline]);

  // Khi tài xế chạy bản Web và đóng tab lúc đang rảnh: cố gắng gửi yêu cầu chuyển về offline ngay.
  useEffect(() => {
    if (Platform.OS !== 'web' || !isOnline || bookingId || typeof window === 'undefined') return undefined;
    const handlePageHide = () => {
      setOnline(false);
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isOnline, bookingId]);

  // Hết hạn lời mời theo đồng hồ cục bộ đã trừ độ trễ; server (cron) vẫn expire độc lập.
  const offerId = state.phase === PHASE.OFFERED ? state.offer?.id : null;
  const offerDeadline = state.phase === PHASE.OFFERED ? state.offer?.deadlineAt : null;
  useEffect(() => {
    if (!offerId) return undefined;
    const timer = setTimeout(() => {
      if (stateRef.current.phase !== PHASE.OFFERED || stateRef.current.offer?.id !== offerId) return;
      dispatch({ type: 'TIMEOUT' });
      declineOffer(offerId);
    }, Math.max(offerDeadline - Date.now(), 0));
    return () => clearTimeout(timer);
  }, [offerId, offerDeadline]);

  const goOnline = useCallback(async () => {
    if (togglingOnlineRef.current || stateRef.current.phase !== PHASE.OFFLINE) return;
    togglingOnlineRef.current = true;
    try {
      dispatch({ type: 'GO_ONLINE' });

      const tracking = await startDriverLocationTracking(driverId);
      if (tracking.error) {
        dispatch({ type: 'ONLINE_FAIL', error: tracking.error.message });
        return;
      }

      // Ghi is_online + vị trí trong cùng một lệnh để server điều phối ngay các chuyến đang chờ.
      const result = await setOnline(true, tracking.data.coords);
      if (result.error) {
        await stopDriverLocationTracking();
        dispatch({ type: 'ONLINE_FAIL', error: result.error.message });
        return;
      }
      dispatch({ type: 'ONLINE_OK' });
      reconcile();
    } finally {
      togglingOnlineRef.current = false;
    }
  }, [driverId, reconcile]);

  const goOffline = useCallback(async () => {
    if (togglingOnlineRef.current || stateRef.current.phase !== PHASE.IDLE) return;
    togglingOnlineRef.current = true;
    try {
      const result = await setOnline(false);
      if (result.error) return;
      await stopDriverLocationTracking();
      dispatch({ type: 'GO_OFFLINE' });
    } finally {
      togglingOnlineRef.current = false;
    }
  }, []);

  // Chặn bấm hai lần bằng ref (setState chưa kịp render). Kết quả cuối cùng do server quyết định.
  const accept = useCallback(async () => {
    const { phase, offer } = stateRef.current;
    if (acceptingRef.current || phase !== PHASE.OFFERED || !offer) return;
    acceptingRef.current = true;
    dispatch({ type: 'ACCEPT' });
    try {
      const { data, error } = await acceptOffer(offer.id);
      if (error) dispatch({ type: 'ACCEPT_FAIL', error: getErrorCode(error) ?? error.message });
      else dispatch({ type: 'ACCEPT_OK', booking: normalizeBooking(data) });
    } finally {
      acceptingRef.current = false;
    }
  }, []);

  const decline = useCallback(async () => {
    const { phase, offer } = stateRef.current;
    if (phase !== PHASE.OFFERED || !offer) return;
    dispatch({ type: 'DECLINE' });
    await declineOffer(offer.id);
  }, []);

  const advance = useCallback(
    async (nextStatus) => {
      const { phase, booking } = stateRef.current;
      if (advancingRef.current || phase !== PHASE.ON_TRIP || !booking) {
        return { data: null, error: null, skipped: true };
      }
      advancingRef.current = true;
      dispatch({ type: 'ADVANCE' });
      try {
        const { data, error } = await advanceBooking(booking.id, nextStatus);
        if (!error) {
          dispatch({ type: 'ADVANCE_OK', booking: { ...booking, ...normalizeBooking(data) } });
          return { data, error: null };
        }
        if (getErrorCode(error) === 'STATE_CONFLICT') {
          dispatch({ type: 'CONFLICT' });
          await reconcile();
          return { data: null, error };
        }
        dispatch({ type: 'ADVANCE_FAIL', error: getErrorCode(error) ?? error.message });
        return { data: null, error };
      } finally {
        advancingRef.current = false;
      }
    },
    [reconcile],
  );

  const advanceStop = useCallback(async (stopIndex, action) => {
    const { phase, booking } = stateRef.current;
    if (advancingRef.current || phase !== PHASE.ON_TRIP || !booking) return;
    advancingRef.current = true;

    // Cập nhật optimistic ngay lập tức để giao diện trên app phản hồi tức thì
    const stops = [...(booking.stops || [])];
    if (stops[stopIndex]) {
      stops[stopIndex] = {
        ...stops[stopIndex],
        status: action === 'arrive' ? 'arrived' : 'completed',
        [action === 'arrive' ? 'arrived_at' : 'completed_at']: new Date().toISOString(),
      };
      dispatch({ type: 'BOOKING_UPDATE', booking: { ...booking, stops } });
    }

    try {
      const { data, error } = await advanceBookingStop(booking.id, stopIndex, action);
      if (!error && data) {
        dispatch({ type: 'BOOKING_UPDATE', booking: { ...booking, ...normalizeBooking(data) } });
      }
    } finally {
      advancingRef.current = false;
    }
  }, []);

  const cancelTrip = useCallback(async (reason) => {
    const { booking } = stateRef.current;
    if (!booking) return { error: null };
    const { error } = await cancelByDriver(booking.id, reason);
    if (!error) dispatch({ type: 'DRIVER_CANCEL_OK' });
    return { error };
  }, []);

  const dismissSummary = useCallback(() => dispatch({ type: 'DISMISS_SUMMARY' }), []);

  const value = useMemo(
    () => ({
      ...state,
      isOnline,
      goOnline,
      goOffline,
      accept,
      decline,
      advance,
      advanceStop,
      cancelTrip,
      dismissSummary,
      reconcile,
    }),
    [state, isOnline, goOnline, goOffline, accept, decline, advance, advanceStop, cancelTrip, dismissSummary, reconcile],
  );

  return <DriverSessionContext.Provider value={value}>{children}</DriverSessionContext.Provider>;
};

export const useDriverSession = () => {
  const context = useContext(DriverSessionContext);
  if (context === undefined) {
    throw new Error('useDriverSession must be used inside DriverSessionProvider');
  }
  return context;
};
