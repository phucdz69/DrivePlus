# DrivePlus

Ứng dụng mobile đặt xe và chăm sóc xe, xây dựng bằng React Native, Expo SDK 57, React Navigation và Supabase. Repository riêng tư: partner cần được cấp quyền truy cập trước khi clone.

## Chạy ứng dụng

```bash
git clone -b demo https://github.com/ngtuananhh2605-maker/DrivePlus.git
cd DrivePlus
npm install
```

Tạo file `.env` ở thư mục gốc, gồm đúng tên các biến dưới đây. Giá trị được chủ dự án gửi riêng; không commit file này hoặc chia sẻ giá trị qua GitHub:

- `EXPO_PUBLIC_GOONG_API_KEY`
- `EXPO_PUBLIC_GOONG_MAPTILES_KEY`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_API_URL`: địa chỉ backend Node, mặc định `http://localhost:4000` (xem `.env.example` cho máy ảo Android và điện thoại thật)

Ứng dụng gọi backend Node trong `backend/` để báo giá và tạo chuyến, nên phải chạy backend trước:

```bash
cd backend
npm install
npm run dev
```

`backend/.env` cần `SUPABASE_SERVICE_ROLE_KEY` (Supabase Dashboard → Project Settings → API Keys → service_role). Key này chỉ để ở backend, không đưa vào app. Kiểm tra: mở `http://localhost:4000/health` thấy `{"ok":true}`. Chi tiết API ở [backend/README.md](./backend/README.md).

**Windows:** script `npm start` của dự án đặt `EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1` theo cú pháp Windows. Chạy:

```powershell
npm start -- -c
```

**macOS/Linux:** script hiện tại dùng cú pháp Windows nên không chạy trực tiếp. Không cần cài package mới; chạy lệnh tương đương trong shell:

```bash
EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1 npx expo start -c
```

Mở Expo Go trên điện thoại và quét QR, hoặc bấm `w` để mở trên web. Ứng dụng chạy cổng **8083** (user_app cũ dùng 8081, driver_app dùng 8082, nên chạy được cả ba cùng lúc). `-c` xóa cache Metro, nên dùng sau khi vừa tạo hoặc sửa `.env`.

## Supabase

Ứng dụng này dùng **chung project Supabase** với user_app cũ và driver_app. Migration của database chung nằm ở `../user_app/supabase/migrations/` (001 đến 022), chạy thủ công trong SQL Editor theo thứ tự. Thư mục `supabase/migrations/` ở đây chỉ còn 001-008 (giống hệt bản của user_app). Các migration 009-021 gốc của app này đã chuyển vào `supabase/_reference_do_not_run/` vì xung đột với schema driver_app đang dùng; **không chạy** chúng.

Những gì app này cần từ database:

| Chức năng | Migration (trong `user_app/supabase/migrations/`) |
|---|---|
| Điều phối, lời mời tài xế 15 giây, vòng đời chuyến, Realtime | 010-018 (đã có sẵn) |
| Tài xế quen, đặt riêng (`preferred_driver_id`) | 015 |
| Vị trí tài xế live (Broadcast `driver_tracking_<bookingId>`) | 011, 016 |
| Ví mô phỏng, thanh toán khi hoàn thành chuyến | 019 |
| Bảng giá phía server (`pricing_rules`, `hire_pricing_rules`) | 020 |
| Phí hủy (`cancel_fee_preview`, `cancel_booking_by_customer`), tự hủy chuyến không có tài xế | 021 |
| Thông tin tài xế cho khách (`my_trip_driver`, `my_booking_driver`) | 022 |

## Luồng chạy với driver_app

1. Khách đặt chuyến: app gọi `POST /bookings`, backend tính giá và insert vào `bookings`. Trigger `bookings_dispatch_on_insert` gửi lời mời cho tài xế phù hợp nhất (approved, online, vị trí mới trong 2 phút, trong 5 km).
2. driver_app nhận lời mời qua Realtime, gọi `accept_offer`, rồi `advance_booking` (đã đến, bắt đầu, hoàn thành).
3. Màn **Theo dõi chuyến** cập nhật trạng thái qua Realtime và vị trí tài xế qua Broadcast; vẫn hỏi lại database mỗi 8 giây để dự phòng.
4. Backend chạy worker mỗi 5 giây: chuyển lời mời quá hạn sang tài xế kế tiếp (`expire_offers`, `dispatch_due_bookings`) và tự hủy chuyến chờ quá 3 phút không ai nhận (`cancel_unmatched_bookings`). Worker thay cho pg_cron nên không cần bật extension.

Tài khoản tài xế tạo bằng chính driver_app (đăng ký có CCCD và loại xe). Đăng nhập tài khoản tài xế vào app này chỉ thấy màn nhắc dùng driver_app và nút đăng xuất.

Các script `backend/scripts/sim-driver.js` và `e2e-*.js` viết cho schema gốc của app này nên **không dùng được** với database chung; hãy thử bằng driver_app thật.
