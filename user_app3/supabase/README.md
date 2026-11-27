# Hướng dẫn Supabase cho user_app3

## 1. Cơ sở dữ liệu dùng chung (Shared Database)
Ứng dụng `user_app3` dùng **chung project Supabase** với `driver_app` và `admin_web`.
Nguồn sự thật (Source of Truth) của database nằm ở thư mục:
`../user_app/supabase/migrations/` (từ `001` đến `029`).

## 2. CẢNH BÁO: KHÔNG CHẠY các migration 009–023 trong thư mục này
Các file từ `009` đến `023` trong `user_app3/supabase/migrations/` là bản phát triển độc lập của partner, có nhiều xung đột với `driver_app` và `admin_web`:
- Dùng `status = 'offered'` trên `booking_offers` (DB đang chạy và `driver_app` dùng `'pending'`).
- Thiếu các cột snapshot trên `booking_offers` và thiếu policy `SELECT` trên `bookings` cho tài xế.
- Khác biệt tên/tham số/kiểu trả về của RPC (`accept_offer`, `decline_offer`, `advance_booking`, `driver_cancel_booking`, `advance_booking_stop`).
- Thiếu 9 phân hệ của `driver_app` & `admin_web` (`register_driver`, bảo dưỡng/đăng kiểm hộ tài xế, ảnh bàn giao `booking_handovers`, tài xế yêu thích `driver_code`, `drivers.heading`, `admin_web` views/RPCs).

## 3. Các migration cần đảm bảo đã chạy trên DB chung
Kiểm tra trên Supabase SQL Editor rằng các file sau trong `../user_app/supabase/migrations/` đã được chạy:
- `024_booking_stops.sql` (cột `stops` và `stop_fee`)
- `025_admin_operations.sql` & `028_fix_admin_views_security.sql`
- `026_booking_stop_progress.sql` (RPC `advance_booking_stop` cho `driver_app`)
- `027_dynamic_dispatch_queue.sql` (bán kính động 3km -> 5km -> 8km + `dispatch_candidate_bookings` / `offer_booking_to_best_driver`)
- `029_partner_dispatch_compat.sql` (hàm `expire_stale_offers()` tương thích worker của `user_app3/backend`)
