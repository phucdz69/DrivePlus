# Hướng dẫn Supabase cho user_app

## 1. Cơ sở dữ liệu dùng chung (Shared Database)
Ứng dụng `user_app` dùng **chung project Supabase** với `driver_app` và `admin_web`.
Nguồn sự thật (Source of Truth) của database nằm ngay tại thư mục:
`user_app/supabase/migrations/` (từ `001` đến `035` + `CONSOLIDATED_UPDATE_FOR_ADMIN.sql`).

## 2. Lưu ý lịch sử
Thư mục này đã được hợp nhất: toàn bộ các file SQL chuẩn `001`–`035` đã được đưa về đây thay cho bản phát triển cũ (`009`–`023`) của partner vốn xung đột với `driver_app` và `admin_web`.

## 3. Các migration quan trọng cần đảm bảo đã chạy trên DB chung
Kiểm tra trên Supabase SQL Editor rằng các file từ `001` đến `035` trong `user_app/supabase/migrations/` (bao gồm `024_booking_stops.sql`, `025_admin_operations.sql`, `026_booking_stop_progress.sql`, `027_dynamic_dispatch_queue.sql`, `028_fix_admin_views_security.sql`, `029_partner_dispatch_compat.sql` cho `user_app/backend`, và `030`–`035`) đã được áp dụng.
