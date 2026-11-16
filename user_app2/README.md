# DrivePlus User App 2 (`user_app2`)

Ứng dụng mobile đặt xe và chăm sóc xe của DrivePlus (bản nâng cấp có hỗ trợ Điểm dừng - Stops), xây dựng bằng React Native, Expo SDK, React Navigation và Supabase. Dùng chung hệ sinh thái và database Supabase với `user_app` cũ và `driver_app`.

---

## 1. Cài đặt và Biến Môi Trường

### Cài đặt dependencies
- **Frontend**:
  ```bash
  cd user_app2
  npm install
  ```
- **Backend Node.js**:
  ```bash
  cd user_app2/backend
  npm install
  ```

### File cấu hình môi trường (.env)
Dự án đã được tạo sẵn 2 file `.env`:
1. `user_app2/.env`: Cấu hình Supabase, Goong Maps và trỏ backend API:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://grarkegmheqgjfZhvqwo.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=...
   EXPO_PUBLIC_GOONG_API_KEY=...
   EXPO_PUBLIC_GOONG_MAPTILES_KEY=...
   EXPO_PUBLIC_API_URL=http://localhost:4000
   ```
2. `user_app2/backend/.env`: Cấu hình server Node.js và Supabase Service Role:
   ```env
   PORT=4000
   SUPABASE_URL=...
   SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   GOONG_API_KEY=...
   DISPATCH_WORKER=on
   ```

---

## 2. Cách Chạy Ứng Dụng

### Bước 1: Khởi động Backend
```bash
cd user_app2/backend
npm run dev
```
Backend sẽ khởi chạy tại cổng **4000** và tự động bật worker điều phối `DISPATCH_WORKER`.
Kiểm tra sức khỏe backend: mở trình duyệt truy cập `http://localhost:4000/health` thấy `{"ok":true}`.

### Bước 2: Khởi động `user_app2`
Ứng dụng được cấu hình chạy ở cổng **8085** để có thể chạy song song cùng `user_app` (8081) và `driver_app` (8082):
```bash
cd user_app2
npm start -- -c
```
Hoặc chạy trên web:
```bash
npm run web
```

---

## 3. Kết Nối Database & Driver App

- **Database chung**: Dùng các migration trong `../user_app/supabase/migrations/` (từ `001` đến `024`).
- **Tính năng Điểm dừng (Stops)**: Đã tạo file migration `../user_app/supabase/migrations/024_booking_stops.sql` để thêm cột `stops` vào `bookings` và `stop_fee` vào `pricing_rules`.
- **CẢNH BÁO**: **KHÔNG** chạy các migration `009-021` nằm trong `user_app2/supabase/migrations/` vì đó là schema cũ độc lập của partner, sẽ gây xung đột với `driver_app`.
- **Luồng kết nối với `driver_app`**:
  1. Khách đặt xe trên `user_app2` (hỗ trợ chọn tối đa 2 điểm dừng).
  2. Yêu cầu gửi đến Backend `POST /bookings` (cổng 4000), backend tính giá qua Goong Maps + `pricing_rules` và tạo chuyến ở trạng thái `pending`.
  3. Trigger DB phát lời mời chuyến vào `booking_offers` (status: `pending`).
  4. `driver_app` (chạy cổng 8082) nhận realtime và hiển thị modal nhận chuyến.
  5. Tài xế bấm nhận chuyến -> `bookings.status` chuyển thành `accepted`.
  6. `user_app2` qua hàm `my_trip_driver` tự động lấy thông tin tài xế và hiển thị định vị GPS trên bản đồ theo thời gian thực.
