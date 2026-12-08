# DrivePlus — Cấu Trúc Database Supabase (Đã Tinh Gọn 8 File)

Thư mục `supabase/migrations/` gộp toàn bộ 36 file rời rạc từ `backup_supabase/` (`001`–`035` + `CONSOLIDATED_UPDATE_FOR_ADMIN.sql`) thành **8 file theo đúng nhóm chức năng chính**, bỏ toàn bộ các bản hàm cũ bị ghi đè lặp lại và giữ nguyên 100% logic đang chạy chuẩn cho cả:
- **User App (`user_app` & `user_app3` của Partner)** + **Backend Node.js**
- **Driver App (`driver_app`)**
- **Admin Web Portal (`admin_web`)**

> Tất cả các file đều **idempotent** (chạy lại nhiều lần trên DB cũ hoặc chạy mới từ đầu đều an toàn).

---

## Thứ tự chạy trên Supabase SQL Editor

Chạy lần lượt từ `01` đến `08`:

| STT | File | Chức năng chính | Gộp từ các file cũ |
|---|---|---|---|
| 1 | `01_users_and_drivers.sql` | `profiles`, `drivers`, `driver_settings`, đăng ký/duyệt tài xế, cập nhật xe, `favorite_drivers`, bucket `booking-proofs` | `001`, `004`, `005`, `007`, `009`, `011`, `013`, `014`, `015`, `016`, `031`, `035` |
| 2 | `02_bookings_and_pricing.sql` | `bookings` (đủ cột: `stops`, `preferred_*`, `cancel_*`, `requeued_at`), `booking_ratings`, `pricing_rules` (có `motorbike`, `stop_fee`), `pricing_surges`, `hire_pricing_rules`, tra cứu tài xế quen | `002`, `004`, `008`, `010`, `011`, `015`, `017`, `019`, `020`, `021`, `022`, `024`, `027`, `030`, `031` |
| 3 | `03_maintenance_and_inspection.sql` | `maintenance_appointments` (kèm `inspection_details`, thương lượng báo giá), `maintenance_centers` (toàn quốc), `maintenance_handovers`, `driver_is_busy`, `list_nearby_hire_drivers`, toàn bộ RPC bảo dưỡng & đăng kiểm | `003`, `004`, `006`, `007`, `014`, `019`, `031`, `032`, `033`, `034` |
| 4 | `04_cancellations_and_penalties.sql` | `cancellation_rules`, `booking_cancellations`, `driver_cancel_penalty`, `driver_cancel_booking`, `customer_cancel_booking`, `cancel_fee_preview`, `cancel_booking_by_customer` | `012`, `017`, `018`, `021` |
| 5 | `05_dispatch_and_ride_lifecycle.sql` | `booking_offers`, `booking_handovers`, điều phối động (`3km → 5km → 8km`), FIFO queue & RPC tương thích Backend Partner (`dispatch_candidate_bookings`, `offer_booking_to_best_driver`, `expire_stale_offers`, `cancel_unmatched_bookings`), `accept_offer`, `decline_offer`, `advance_booking`, `advance_booking_stop`, `my_trip_driver`, `my_booking_driver`, broadcast tracking | `010`, `011`, `014`, `015`, `016`, `022`, `026`, `027`, `029`, `030`, `031` |
| 6 | `06_wallet_and_payments.sql` | `wallets`, `wallet_transactions`, `payments`, `wallet_topup_demo`, `my_wallet`, `my_wallet_transactions`, trigger kiểm tra số dư & tự động trừ tiền khi hoàn thành | `019`, `021`, `034`, `035` |
| 7 | `07_admin_portal.sql` | `is_admin()`, `admin_require()`, `admin_audit_log`, `admin_set_driver_status`, `admin_set_auto_approve`, `admin_drivers_in_radius`, `admin_force_offer`, views bảo mật (`admin_bookings_v`, `admin_drivers_v`), quyền Admin xem ảnh bàn giao | `023`, `025`, `028`, `032` |
| 8 | `08_notifications_and_realtime.sql` | `notifications`, trigger thông báo báo giá & đánh giá sao, bật `supabase_realtime` publication | `010`, `014`, `035` |

---

## Cấu hình khi bảo vệ đồ án cùng Partner (`user_app3`)

1. Cả hai dùng chung **1 Supabase Project** đã chạy xong 8 file trên.
2. Partner điền đúng 3 biến môi trường của project đó vào `.env` của `user_app3` và `user_app3/backend`:
   - `SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_URL`
   - `SUPABASE_ANON_KEY` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (trong backend)
3. **Không cần sửa code** ở `user_app3`, `driver_app` hay `admin_web`.
4. Nếu tạo project mới hoàn toàn, chạy thêm 1 lệnh SQL để cấp quyền Admin cho tài khoản quản trị:
   ```sql
   update public.profiles set role = 'admin' where email = 'admin@driveplus.vn';
   ```
