import { supabase } from './supabaseClient';

export const createRating = ({ bookingId, driverId, rating, comment = '' }) =>
  supabase.from('booking_ratings').insert({
    booking_id: bookingId,
    driver_id: driverId,
    rating,
    comment: comment.trim() || null,
  });

export const getMyRatedBookingIds = async () => {
  const { data, error } = await supabase
    .from('booking_ratings')
    .select('booking_id');

  return {
    data: data?.map((row) => row.booking_id) ?? null,
    error,
  };
};
