import { supabase, getSupabaseUnavailableError } from './supabaseClient';

const unavailable = (operation) => ({ data: null, error: getSupabaseUnavailableError(operation) });

// Lời mời đang mở (chưa hết hạn) của tài xế hiện tại, dùng khi vào app hoặc kết nối lại.
export const getMyPendingOffer = async () => {
  if (!supabase) return unavailable('Tải lời mời');
  return supabase
    .from('booking_offers')
    .select('*')
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
};

// Server là trọng tài: accept_offer là compare-and-set trên bookings.
export const acceptOffer = async (offerId) => {
  if (!supabase) return unavailable('Nhận chuyến');
  return supabase.rpc('accept_offer', { p_offer_id: offerId }).single();
};

export const declineOffer = async (offerId) => {
  if (!supabase) return unavailable('Bỏ qua chuyến');
  return supabase.rpc('decline_offer', { p_offer_id: offerId });
};

// Đăng ký nhận lời mời realtime. Trả về hàm hủy đăng ký.
// onStatus nhận trạng thái kênh (SUBSCRIBED...) để phía gọi đồng bộ lại khi kết nối lại.
export const subscribeToMyOffers = (driverId, { onOffer, onOfferUpdate, onStatus }) => {
  if (!supabase || !driverId) return () => {};

  const channel = supabase
    .channel(`driver_offers_${driverId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'booking_offers', filter: `driver_id=eq.${driverId}` },
      (payload) => onOffer?.(payload.new),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'booking_offers', filter: `driver_id=eq.${driverId}` },
      (payload) => onOfferUpdate?.(payload.new),
    )
    .subscribe((status) => onStatus?.(status));

  return () => {
    supabase.removeChannel(channel);
  };
};
