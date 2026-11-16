# Hướng dẫn Supabase cho user_app2

## 1. Cơ sở dữ liệu dùng chung (Shared Database)
Ứng dụng `user_app2` dùng **chung project Supabase** với `user_app` cũ và `driver_app`.
Nguồn sự thật (Source of Truth) của database nằm ở thư mục:
`../user_app/supabase/migrations/` (từ `001` đến `024`).

## 2. CẢNH BÁO: KHÔNG CHẠY các migration 009-021 trong thư mục này
Các file từ `009` đến `021` trong thư mục `user_app2/supabase/migrations/` là bản phát triển độc lập từ partner với nhiều điểm xung đột:
- Dùng `status = 'offered'` cho lời mời chuyến (thực tế DB và `driver_app` dùng `status = 'pending'`).
- Khác biệt tham số các hàm RPC như `accept_offer(p_offer)` thay vì `accept_offer(p_offer_id)`.
- Khóa insert/update bảng `bookings`.

Nếu chạy các file này vào database chung, `driver_app` và `user_app` cũ sẽ bị gián đoạn và gặp lỗi.

## 3. Tính năng mới: Điểm dừng (Booking Stops)
Migration chuẩn để hỗ trợ tính năng điểm dừng của `user_app2` đã được chuẩn hóa tại:
`../user_app/supabase/migrations/024_booking_stops.sql`.
Chạy file `024_booking_stops.sql` này trong Supabase SQL Editor nếu database chưa có cột `stops` và `stop_fee`.
