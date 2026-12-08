// Hằng số giới hạn số điểm đón và điểm đến tối đa cho đặt xe car
// MAX_PICKUPS = 2 (tối đa 1 điểm đón chính + 1 điểm đón thêm)
// MAX_DESTINATIONS = 2 (tối đa 1 điểm trả giữa đường + 1 điểm đến cuối)
// Chú ý: Backend backend/src/routes/bookings.js giữ các hằng số tương ứng:
// MAX_PICKUP_STOPS = MAX_PICKUPS - 1 = 1
// MAX_DROPOFF_STOPS = MAX_DESTINATIONS - 1 = 1
// MAX_STOPS = MAX_PICKUP_STOPS + MAX_DROPOFF_STOPS = 2
export const MAX_PICKUPS = 2;
export const MAX_DESTINATIONS = 2;

