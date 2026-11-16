import { supabase, getSupabaseUnavailableError } from './supabaseClient';

const unavailable = (operation) => ({
  data: null,
  error: getSupabaseUnavailableError(operation),
});

export const createRating = async ({ bookingId, driverId, rating, comment = '' }) => {
  if (!supabase) return unavailable('Gửi đánh giá');
  return supabase.from('booking_ratings').insert({
    booking_id: bookingId,
    driver_id: driverId,
    rating,
    comment: comment.trim() || null,
  });
};

export const getMyRatedBookingIds = async () => {
  if (!supabase) return unavailable('Lấy đánh giá');
  const { data, error } = await supabase
    .from('booking_ratings')
    .select('booking_id');

  return {
    data: data?.map((row) => row.booking_id) ?? null,
    error,
  };
};
