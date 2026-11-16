// State machine thuần (không import React/Supabase) cho luồng nhận cuốc của tài xế.
// Server là trọng tài; reducer chỉ phản ánh kết quả và bỏ qua mọi sự kiện không hợp lệ.

export const PHASE = {
  OFFLINE: 'OFFLINE',
  GOING_ONLINE: 'GOING_ONLINE',
  IDLE: 'IDLE',
  OFFERED: 'OFFERED',
  ACCEPTING: 'ACCEPTING',
  ON_TRIP: 'ON_TRIP',
  ADVANCING: 'ADVANCING',
  SYNCING: 'SYNCING',
};

const STATUS_ORDER = { pending: 0, accepted: 1, arrived: 2, in_progress: 3, completed: 4 };

export const initialState = {
  phase: PHASE.OFFLINE,
  offer: null,
  booking: null,
  error: null,
  lastSyncAt: null,
};

const isTripPhase = (phase) =>
  phase === PHASE.ON_TRIP || phase === PHASE.ADVANCING || phase === PHASE.SYNCING;

const toIdle = (state, extra = {}) => ({
  ...state,
  phase: PHASE.IDLE,
  offer: null,
  booking: null,
  error: null,
  ...extra,
});

// Bước tiếp theo của chuyến, tùy trạng thái và loại dịch vụ.
export function deriveNextAction(booking) {
  if (!booking) return null;
  const isHire = booking.service_type === 'hire_driver';
  switch (booking.status) {
    case 'accepted':
      return { nextStatus: 'arrived', label: 'Đã đến điểm đón', requiresHandover: null };
    case 'arrived':
      return isHire
        ? { nextStatus: 'in_progress', label: 'Chụp ảnh bàn giao xe', requiresHandover: 'pickup' }
        : { nextStatus: 'in_progress', label: 'Bắt đầu chuyến', requiresHandover: null };
    case 'in_progress':
      return isHire
        ? { nextStatus: 'completed', label: 'Chụp ảnh trả xe', requiresHandover: 'return' }
        : { nextStatus: 'completed', label: 'Hoàn thành chuyến', requiresHandover: null };
    default:
      return null;
  }
}

export function rideReducer(state, action) {
  switch (action.type) {
    case 'GO_ONLINE':
      return state.phase === PHASE.OFFLINE ? { ...state, phase: PHASE.GOING_ONLINE, error: null } : state;

    case 'ONLINE_OK':
      return state.phase === PHASE.GOING_ONLINE ? { ...state, phase: PHASE.IDLE } : state;

    case 'ONLINE_FAIL':
      return state.phase === PHASE.GOING_ONLINE
        ? { ...state, phase: PHASE.OFFLINE, error: action.error ?? null }
        : state;

    case 'GO_OFFLINE':
      return state.phase === PHASE.IDLE ? { ...initialState } : state;

    case 'OFFER_IN':
      if (state.phase !== PHASE.IDLE || !action.offer) return state;
      return { ...state, phase: PHASE.OFFERED, offer: action.offer, error: null };

    case 'ACCEPT':
      return state.phase === PHASE.OFFERED ? { ...state, phase: PHASE.ACCEPTING } : state;

    case 'ACCEPT_OK':
      if (state.phase !== PHASE.ACCEPTING) return state;
      return { ...state, phase: PHASE.ON_TRIP, offer: null, booking: action.booking, error: null };

    case 'ACCEPT_FAIL':
      return state.phase === PHASE.ACCEPTING ? toIdle(state, { error: action.error ?? null }) : state;

    case 'DECLINE':
    case 'TIMEOUT':
      return state.phase === PHASE.OFFERED ? toIdle(state) : state;

    case 'OFFER_GONE':
      // Chỉ đóng khi đúng offer đang mở; nếu đang ACCEPTING thì chờ kết quả RPC.
      if (state.phase === PHASE.OFFERED && state.offer?.id === action.offerId) return toIdle(state);
      return state;

    case 'ADVANCE':
      return state.phase === PHASE.ON_TRIP ? { ...state, phase: PHASE.ADVANCING } : state;

    case 'ADVANCE_OK':
      if (state.phase !== PHASE.ADVANCING) return state;
      return { ...state, phase: PHASE.ON_TRIP, booking: action.booking, error: null };

    case 'ADVANCE_FAIL':
      return state.phase === PHASE.ADVANCING
        ? { ...state, phase: PHASE.ON_TRIP, error: action.error ?? null }
        : state;

    case 'CONFLICT':
      return state.phase === PHASE.ADVANCING ? { ...state, phase: PHASE.SYNCING } : state;

    case 'SYNC_OK':
      // Kết quả đọc lại từ DB là nguồn sự thật.
      if (!isTripPhase(state.phase) && state.phase !== PHASE.IDLE && state.phase !== PHASE.OFFERED) {
        return state;
      }
      if (action.booking) {
        return {
          ...state,
          phase: PHASE.ON_TRIP,
          booking: action.booking,
          offer: null,
          lastSyncAt: action.at ?? null,
        };
      }
      return toIdle(state, { lastSyncAt: action.at ?? null });

    case 'BOOKING_UPDATE': {
      const next = action.booking;
      if (!isTripPhase(state.phase) || !state.booking || !next || next.id !== state.booking.id) return state;
      if (next.status === 'cancelled' || next.status === 'pending') {
        return toIdle(state, { error: next.status === 'cancelled' ? 'CUSTOMER_CANCELLED' : null });
      }
      const cur = STATUS_ORDER[state.booking.status] ?? 0;
      const nxt = STATUS_ORDER[next.status] ?? 0;
      if (nxt < cur) return state; // không cho trạng thái lùi
      return { ...state, booking: { ...state.booking, ...next } };
    }

    case 'DRIVER_CANCEL_OK':
      return isTripPhase(state.phase) ? toIdle(state) : state;

    case 'DISMISS_SUMMARY':
      return state.booking?.status === 'completed' ? toIdle(state) : state;

    default:
      return state;
  }
}
