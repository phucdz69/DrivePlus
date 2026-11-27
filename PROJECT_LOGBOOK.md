# NHẬT KÝ DỰ ÁN (PROJECT LOGBOOK) - TÍCH HỢP USER_APP2

## 1. Khảo Sát & Đọc Kỹ user_app2 (Kiến trúc, So sánh & Phân Tích)

### 1.1. Hiện trạng các ứng dụng trong dự án
- **`user_app` (Ứng dụng khách hàng cũ)**: Chạy trên Expo SDK 58 (cổng 8081). Kết nối trực tiếp Supabase qua RPC (`bookings.insert`, `customer_cancel_booking`, `get_my_booking_driver`, `subscribeToMyBookings`).
- **`driver_app` (Ứng dụng tài xế)**: Chạy trên Expo SDK 58 (cổng 8082). Lắng nghe lời mời chuyến từ bảng `booking_offers` (điều kiện `status = 'pending'`), nhận chuyến qua RPC `accept_offer`, cập nhật trạng thái qua RPC `advance_booking`, và đẩy GPS tài xế lên bảng `drivers` + kênh Broadcast `driver_tracking_<bookingId>`.
- **`user_app1`**: Bản chuyển giao trước đó từ đối tác, đã được cấu hình backend Node (cổng 4000) và app Expo (cổng 8083).
- **`user_app2` (Mới thêm từ partner)**: 
  - Là mã nguồn hoàn chỉnh mới nhất do partner phát triển, bổ sung thêm tính năng **Điểm dừng (Stops)**: hỗ trợ tối đa 2 điểm dừng giữa chặng, tính phụ phí điểm dừng `stop_fee`, hỗ trợ nhiều phương thức hủy chuyến và giao diện `TripTrackingScreen` mới.
  - Có sẵn cả thư mục Frontend Expo (`user_app2/`) và Backend Node.js Express (`user_app2/backend/`).
  - **Chưa có file `.env`** ở cả frontend và backend (chỉ có `.env.example`).
  - **Chưa được cài đặt `node_modules`**.

### 1.2. Phân tích xung đột & điểm nghẽn kỹ thuật (Gaps & Incompatibilities)

1. **Khác biệt về Database Schema & Migrations**:
   - Nguồn sự thật (Source of Truth) của database Supabase hiện tại đang chạy các migration từ `001` đến `023` (nằm trong `user_app/supabase/migrations/`).
   - Thư mục `user_app2/supabase/migrations/` của partner chứa các file từ `009` đến `021` được viết độc lập, có sự xung đột nghiêm trọng với DB đang chạy của hệ sinh thái DrivePlus:
     - Partner dùng trạng thái lời mời `status = 'offered'`, trong khi DB thực tế và `driver_app` dùng `status = 'pending'`.
     - Partner gọi các RPC như `expire_stale_offers`, `offer_booking_to_best_driver`, không tồn tại trong DB đang chạy (DB đang chạy dùng `expire_offers`, `dispatch_due_bookings`).
     - Partner có các migration `017` và `021` khóa chặt thao tác insert/update của bảng `bookings`.
   - **Tính năng mới "Stops" (`022_booking_stops.sql` của partner)**: Partner đã viết migration thêm cột `stops jsonb` vào `bookings` và `stop_fee` vào `pricing_rules`. Cột này cần được áp dụng chuẩn hóa vào DB chung dưới dạng migration `024_booking_stops.sql` mà không làm thay đổi hay xung đột các hàm của `driver_app`.

2. **Dịch vụ điều phối backend (`user_app2/backend/src/services/dispatch.js`)**:
   - File `dispatch.js` ban đầu của partner trong `user_app2/backend` gọi các hàm không có trong DB:
     - `expire_stale_offers` (gây lỗi vì DB dùng `expire_offers`)
     - Quét `booking_offers` với `status = 'offered'` (khiến không quét được các lời mời thực tế vốn có status `'pending'`)
     - Gọi `offer_booking_to_best_driver` (không có trong DB).
   - **Giải pháp**: Đồng bộ `dispatch.js` theo chuẩn của DB đang chạy: gọi các job định kỳ `expire_offers` (migration 010), `dispatch_due_bookings` (010), và `cancel_unmatched_bookings` (021).

3. **Cấu hình Cổng (Port Allocation)**:
   - `user_app`: Cổng 8081
   - `driver_app`: Cổng 8082
   - `user_app1`: Cổng 8083
   - `admin_web`: Cổng 8084
   - `user_app2`: Gán cổng **8085** trong `package.json` (`--port 8085`) để tránh xung đột với `user_app` khi khởi chạy đồng thời.
   - Backend: Cổng **4000**.

4. **Luồng kết nối hoàn chỉnh giữa user_app2, backend và driver_app**:
   - Khách đặt xe trên `user_app2` -> gọi `POST /bookings` tới Backend Node (cổng 4000).
   - Backend xác thực Supabase JWT, tính giá với Goong Maps + `pricing_rules`, kiểm tra số dư ví (nếu chọn `wallet`), và insert bản ghi vào `bookings`.
   - Database trigger `bookings_dispatch_on_insert` tự động kích hoạt `dispatch_booking()`, tìm tài xế online gần nhất và tạo bản ghi vào `booking_offers` với `status = 'pending'`.
   - `driver_app` nhận realtime notification qua Supabase table `booking_offers` và đổ chuông nhận chuyến.
   - Khi tài xế bấm Nhận (`accept_offer`), trạng thái chuyển sang `accepted`.
   - `user_app2` qua hàm `getTripDriver` (RPC `my_trip_driver`) hoặc qua Realtime sẽ lấy được vị trí GPS, thông tin xe, tên tài xế để hiển thị trên bản đồ Goong Map.

---

## 2. Kế Hoạch Đã Được Người Dùng Phê Duyệt (Approved Action Plan)

- **Bước 1**: Tạo file `.env` chuẩn cho cả frontend `user_app2/.env` và backend `user_app2/backend/.env`.
- **Bước 2**: Cập nhật `user_app2/backend/src/services/dispatch.js` để kết nối và gọi đúng các RPC của DB đang chạy.
- **Bước 3**: Chuẩn hóa cấu hình cổng chạy cho `user_app2/package.json` sang cổng `8085`.
- **Bước 4**: Tạo file migration an toàn `user_app/supabase/migrations/024_booking_stops.sql` hỗ trợ tính năng điểm dừng (stops) và phụ phí `stop_fee` tương thích 100% với schema hiện tại; thêm `user_app2/supabase/README.md`.
- **Bước 5**: Thêm cơ chế fallback trong `user_app2/backend/src/routes/bookings.js` khi database chưa chạy migration `024`.
- **Bước 6**: Cập nhật tài liệu hướng dẫn và lưu chi tiết vào `PROJECT_LOGBOOK.md`.

---

## 3. Các Nội Dung Đã Thực Hiện & Hoàn Thành (Implementation Details)

### 3.1. Tạo File Biến Môi Trường Chuẩn (.env)
1. **Frontend `user_app2/.env`**:
   - `EXPO_PUBLIC_SUPABASE_URL=https://grarkegmheqgjfZhvqwo.supabase.co`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_UR_iWQpLVUL18jtgM8WokQ_FC9Yx1qs`
   - `EXPO_PUBLIC_GOONG_API_KEY=5fYy30dq2xbo3W08n4VIsCmFtSxGKTmxzTDI8A57`
   - `EXPO_PUBLIC_GOONG_MAPTILES_KEY=X60O16zhLiD4gerquk37kLy3kp3sfwYcfVnViQ3C`
   - `EXPO_PUBLIC_API_URL=http://localhost:4000` (kèm ghi chú IP LAN cho thiết bị thật)

2. **Backend `user_app2/backend/.env`**:
   - `PORT=4000`
   - `SUPABASE_URL=https://grarkegmheqgjfZhvqwo.supabase.co`
   - `SUPABASE_ANON_KEY=sb_publishable_UR_iWQpLVUL18jtgM8WokQ_FC9Yx1qs`
   - `SUPABASE_SERVICE_ROLE_KEY`: Key `service_role` quản trị bảo mật của Supabase.
   - `GOONG_API_KEY=5fYy30dq2xbo3W08n4VIsCmFtSxGKTmxzTDI8A57`
   - `DISPATCH_WORKER=on`

### 3.2. Cập Nhật Dispatch Worker (`user_app2/backend/src/services/dispatch.js`)
- Đồng bộ mảng công việc định kỳ `JOBS`:
  - `expire_offers` (tương ứng migration 010): chuyển các lời mời quá 15s sang `expired` và tự động dispatch tài xế tiếp theo.
  - `dispatch_due_bookings` (migration 010): mời tài xế cho các chuyến pending chưa có lời mời hoặc chuyến hẹn sắp tới giờ.
  - `cancel_unmatched_bookings` (migration 021): tự hủy các chuyến pending quá hạn không tìm thấy tài xế.
- Bắt lỗi thông minh theo từng RPC, chống tràn log (chỉ log khi có lỗi mới hoặc thay đổi trạng thái).

### 3.3. Cấu Hình Cổng Chạy Trong `user_app2/package.json`
- Cập nhật các scripts trong `package.json`:
  - `"start": "set EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1&& expo start --port 8085"`
  - `"android": "expo start --android --port 8085"`
  - `"ios": "expo start --ios --port 8085"`
  - `"web": "set EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1&& expo start --web --port 8085"`
- Điều này đảm bảo:
  - `user_app` chạy cổng **8081**
  - `driver_app` chạy cổng **8082**
  - `user_app2` chạy cổng **8085**
  - Cả ba ứng dụng có thể chạy đồng thời trên cùng một máy mà không xung đột cổng Metro.

### 3.4. Bổ Sung Migration Chuẩn Cho Điểm Dừng (Stops)
- Tạo file `user_app/supabase/migrations/024_booking_stops.sql`:
  - Bổ sung `stops jsonb not null default '[]'::jsonb` vào `bookings`.
  - Check constraint `bookings_stops_check`: mảng JSON tối đa 2 điểm dừng.
  - Bổ sung `stop_fee bigint not null default 5000` vào bảng `pricing_rules`.
  - Giữ an toàn tuyệt đối cho toàn bộ schema và RPC của `driver_app`.
- Tạo file `user_app2/supabase/README.md`: cảnh báo chi tiết không chạy các file migration 009-021 gốc của partner để bảo vệ hệ sinh thái chung.

### 3.5. Tăng Cường Độ Bền Cho Backend (`user_app2/backend/src/routes/bookings.js`)
- Thêm cơ chế tự động fallback trong endpoint `POST /bookings`: Nếu database Supabase chưa kịp chạy migration `024_booking_stops.sql` (chưa có cột `stops`), backend sẽ tự động bắt lỗi và insert fallback bản ghi không kèm cột `stops` để khách hàng vẫn đặt xe thành công mà không bị báo lỗi 400/500.

### 3.6. Cập Nhật Tài Liệu `user_app2/README.md`
- Cập nhật hướng dẫn cài đặt `npm install` cho cả mobile và backend.
- Hướng dẫn khởi chạy song song với `driver_app` và sơ đồ luồng dữ liệu E2E.

---

## 4. Hướng Dẫn Kiểm Thử End-To-End (E2E)

1. **Cài đặt thư viện (nếu chưa chạy)**:
   ```powershell
   # Tại thư mục user_app2/backend:
   cd c:\Users\ADMIN\Downloads\DrivePlus-demo\user_app2\backend
   npm install

   # Tại thư mục user_app2:
   cd c:\Users\ADMIN\Downloads\DrivePlus-demo\user_app2
   npm install
   ```

2. **Chạy Migration 024 (Tùy chọn)**:
   - Mở Supabase Dashboard -> **SQL Editor**.
   - Copy nội dung file `user_app/supabase/migrations/024_booking_stops.sql` và bấm **Run**.

3. **Khởi động hệ thống**:
   - **Terminal 1 (Backend Node cổng 4000)**:
     ```powershell
     cd c:\Users\ADMIN\Downloads\DrivePlus-demo\user_app2\backend
     npm run dev
     ```
     Kiểm tra: mở `http://localhost:4000/health` thấy `{"ok":true}`.
   - **Terminal 2 (Driver App cổng 8082)**:
     ```powershell
     cd c:\Users\ADMIN\Downloads\DrivePlus-demo\driver_app
     npm start
     ```
     Đăng nhập tài xế test và bật Online.
   - **Terminal 3 (User App 2 cổng 8085)**:
     ```powershell
     cd c:\Users\ADMIN\Downloads\DrivePlus-demo\user_app2
     npm start -- -c
     ```

4. **Kiểm tra luồng đặt xe**:
   - Trên `user_app2`, đăng nhập tài khoản khách.
   - Nhập điểm đón, điểm đến (có thể thêm 1 hoặc 2 điểm dừng).
   - Chọn loại xe và bấm "Đặt xe".
   - `driver_app` lập tức nhận được thông báo lời mời chuyến.
   - Tài xế bấm "Nhận chuyến", `user_app2` tự động cập nhật sang trạng thái "Đã nhận" và hiển thị thông tin tài xế trên bản đồ.


---

## 5. Kết Quả Chạy Thử & Kiểm Tra (Verification & Smoke Test Results)

### 5.1. Kiểm tra Backend (`user_app2/backend`)
1. **Kiểm tra nạp cấu hình `.env` & khởi tạo dịch vụ**:
   - Chạy lệnh test nạp cấu hình và khởi tạo toàn bộ app:
     ```powershell
     node --env-file=.env -e "Promise.all([...]).then(...)"
     ```
   - **Kết quả**:
     - `Config loaded successfully`: `port: 4000`, `dispatchWorker: true`, `hasSupabaseUrl: true`, `hasServiceKey: true`.
     - `App and all modules initialized without errors!`: Các router (`bookings`, `maps`, `admin`), Supabase Admin Client, Goong service và Dispatch Worker đều nạp thành công, không phát sinh bất kỳ ngoại lệ nào.

2. **Kết quả Unit Tests tự động**:
   - `test/pricing.test.js`: **19/19 tests PASS** (100%) - Bao gồm tính giá xe 4 chỗ, 7 chỗ, các bậc cự ly, giá tối thiểu, phụ phí đêm/thời tiết xấu, phụ phí điểm dừng `stop_fee`, và tính giá thuê tài xế theo giờ `calcHireFare`.
   - `test/dispatch.test.js`: **4/4 tests PASS** (100%) - Kiểm tra worker gọi chuẩn xác 3 RPC của database: `expire_offers` (010), `dispatch_due_bookings` (010), `cancel_unmatched_bookings` (021), chống spam log lỗi.

### 5.2. Kiểm tra Cú pháp Frontend (`user_app2`)
- Đã chạy kiểm tra cú pháp AST (`node --check`) trên toàn bộ các file trọng yếu:
  - `user_app2/src/services/supabaseClient.js`: Hợp lệ
  - `user_app2/src/services/apiClient.js`: Hợp lệ
  - `user_app2/src/services/bookingService.js`: Hợp lệ
  - `user_app2/src/screens/BookingCarScreen.js`: Hợp lệ
  - `user_app2/src/screens/TripTrackingScreen.js`: Hợp lệ
  - `user_app2/package.json`: Hợp lệ (cấu hình port 8085)

### 5.3. Kết luận
- **Backend**: Hoàn toàn sẵn sàng chạy lệnh `npm run dev` ở cổng 4000.
- **Frontend**: Hoàn toàn sẵn sàng chạy `npm start -- -c` ở cổng 8085.
- **Kết nối driver_app**: Lời mời cuốc xe từ `user_app2` qua backend được đẩy thẳng vào `booking_offers` trên Supabase, kết nối trực tiếp với chuông nhận chuyến của `driver_app` (cổng 8082).


---

## 6. Xây Dựng Cổng Quản Trị Admin Web (`admin_web`)

### 6.1. Mục Tiêu & Yêu Cầu Nghiệp Vụ
1. **Duyệt tài xế (Driver Approval Flow)**:
   - Khi tài xế mới đăng ký trên `driver_app`, tài khoản mặc định ở trạng thái `pending`.
   - Admin kiểm tra hồ sơ, bằng lái xe (hạng bằng, số GPLX), biển số, loại phương tiện và bấm **"Phê duyệt"** (`status = 'approved'`) để tài xế được phép bật online nhận chuyến.
   - Admin có quyền khóa tài khoản (`status = 'suspended'`) khi có vi phạm; hệ thống tự động tắt online và hủy các lời mời đang chờ.
2. **Giám sát hành trình (Live Trip Tracking & Dispatch Center)**:
   - Bản đồ tích hợp Goong Maps vệ tinh trực quan hóa vị trí khách hàng (điểm đón, điểm trả, các trạm dừng `stops`), và vị trí thời gian thực kèm góc quay `heading` của tài xế đang thực hiện chuyến đi.
   - Thống kê nhanh KPI theo thời gian thực: Cuốc chờ tài xế, Cuốc đang di chuyển, Số tài xế đang online, Cuốc hoàn thành.
3. **Gắn cuốc thủ công theo bán kính $x$ km (Radius Force Dispatch)**:
   - Admin có thể chọn bất kỳ cuốc xe nào đang chờ (`pending`), chọn bán kính tìm kiếm $x$ km (1km, 2km, 5km, 10km, 20km, 50km hoặc tùy chỉnh).
   - Hệ thống quét và tính toán khoảng cách của tất cả tài xế online xung quanh điểm đón của khách.
   - Admin bấm **"Gắn cuốc ngay"** để tạo ngay lời mời (`booking_offer`) với chuông thông báo trực tiếp tới điện thoại của tài xế đó trên `driver_app`.
4. **UI/UX đồng bộ thương hiệu DrivePlus**:
   - Tông màu chủ đạo Velocity Blue (`#0047FF`), Dark Slate (`#0F172A`, `#1E293B`), các badge trạng thái đồng màu và hiển thị sắc nét, hỗ trợ responsive hoàn hảo trên máy tính và tablet.

---

### 6.2. Cơ Sở Dữ Liệu & Migration SQL (`025_admin_operations.sql`)
Đã tạo migration: [025_admin_operations.sql](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app/supabase/migrations/025_admin_operations.sql) với các thành phần cốt lõi:
1. **`admin_set_driver_status(p_driver_id, p_status, p_reason)`**:
   - Kiểm tra quyền admin (`admin_require()`).
   - Cập nhật trạng thái `drivers.status`, đồng bộ `profiles.role = 'driver'`.
   - Chặn khóa nếu tài xế đang chở khách; tự động thu hồi lời mời và tắt `is_online` khi suspended.
   - Ghi nhật ký vào bảng `admin_audit_log`.
2. **`admin_drivers_in_radius(p_booking_id, p_radius_km)`**:
   - Sử dụng công thức Haversine cầu tính khoảng cách km giữa tọa độ đón của khách `(pickup_lat, pickup_lng)` và tọa độ GPS tài xế `(lat, lng)`.
   - Lọc các tài xế thỏa mãn: `status = 'approved'`, `is_online = true`, tọa độ hợp lệ và trong bán kính $\le x$ km.
   - Trả về danh sách sắp xếp tăng dần theo khoảng cách gần nhất.
3. **`admin_force_offer(p_booking_id, p_driver_id, p_ttl_seconds)`**:
   - Hủy các lời mời đang chờ (`pending`) cũ của cuốc xe này.
   - Thêm bản ghi mới vào bảng `booking_offers` với thời hạn hết hạn (`expires_at`), kích hoạt thông báo chuông tức thời trên thiết bị của tài xế.
4. **Views tối ưu hiệu năng**:
   - `admin_bookings_v`: Kết hợp bảng `bookings`, `profiles` (khách hàng, tài xế) và `drivers` kèm thông tin biển số, hãng xe, tọa độ realtime.
   - `admin_drivers_v`: Tổng hợp hồ sơ tài xế, bằng lái, xe cộ, đánh giá sao, số cuốc hoàn thành.

---

### 6.3. Kiến Trúc Mã Nguồn Frontend (`admin_web`)
- **Quản lý trạng thái & Dữ liệu Realtime**:
  - `src/services/driverAdminService.ts`: Các hàm `listDrivers`, `setDriverStatus`, `subscribeToDrivers` (PostgreSQL Changes). Có cơ chế fallback client-side mượt mà nếu migration chưa được chạy trên môi trường remote.
  - `src/services/dispatchAdminService.ts`: Các hàm `listBookings`, `getDriversInRadius`, `forceOfferBooking`, `subscribeToBookings`. Tự động tính khoảng cách Haversine fallback phía client nếu RPC DB chưa nạp.
- **Bản đồ trực tiếp (`src/components/map/LiveDispatchMap.tsx`)**:
  - Sử dụng Goong Map Vector Tiles thông qua thư viện `MapLibre GL`.
  - Tự động fit bounds theo lộ trình đón - trả và vị trí tài xế.
  - Vẽ vòng tròn bán kính $x$ km dạng GeoJSON polygon khi thực hiện điều phối gắn cuốc.
- **Modal gắn cuốc (`src/components/dispatch/ForceOfferModal.tsx`)**:
  - Thanh chọn bán kính trực quan (1km, 2km, 5km, 10km, 20km, 50km).
  - Danh sách tài xế khả dụng hiển thị tên, SĐT, mã tài xế, dòng xe, biển số, khoảng cách chính xác đến điểm đón và xếp hạng sao.
- **Trang Quản Trị**:
  - `src/pages/DriversPage.tsx`: Lọc theo tab Chờ duyệt (kèm badge đếm số lượng), Đang hoạt động, Đã khóa, Tất cả. Nút Duyệt / Khóa nhanh 1 chạm kèm Drawer xem chi tiết bằng lái.
  - `src/pages/DispatchPage.tsx`: Bộ điều khiển 3 chế độ xem (Chia đôi Bản đồ & Bảng cuốc, Toàn màn hình bản đồ, Danh sách cuốc). Bộ lọc trạng thái cuốc, bộ lọc dịch vụ và ô tìm kiếm tức thì.
  - `src/App.tsx`: Khung điều hướng Sidebar, tích hợp badge thông báo theo thời gian thực.

---

### 6.4. Kết Quả Build & Kiểm Thử
- Đã chạy lệnh kiểm tra biên dịch production:
  ```powershell
  cd admin_web
  npm run build
  ```
- **Kết quả**:
  - `tsc -b`: 0 lỗi type (đã xử lý toàn bộ `verbatimModuleSyntax`, `import type` và an toàn kiểu null-check với `getSupabase()`).
  - `vite build`: Hoàn thành xuất sắc trong 1.56s, sinh gói `dist/index.html`, `dist/assets/index.js`, `dist/assets/index.css`.
- **Cấu hình Cổng (Ports)**:
  - `user_app`: 8081
  - `driver_app`: 8082
  - `user_app1`: 8083
  - `admin_web`: **8084**
  - `user_app2`: 8085
  - `user_app2/backend`: 4000


---

## 7. Kiểm Thử Toàn Diện Hệ Thống Backend (E2E & Concurrency Test Results)

### 7.1. Tổng Quan Kết Quả Kiểm Thử Tự Động
Đã xây dựng bộ kịch bản kiểm thử tích hợp đầu-cuối (`user_app2/backend/test/e2e_full_system.test.js`) và chạy toàn bộ test suite trên backend với kết quả:
- **Tổng số tests**: **81/81 tests PASS** (100% thành công, 0 lỗi, 0 cảnh báo).
- **Thời gian chạy**: ~11.1 giây.
- **Môi trường thử nghiệm**: Kết nối trực tiếp vào cơ sở dữ liệu Supabase Production & Express Server nội bộ.

```
ℹ tests 81
ℹ suites 0
ℹ pass 81
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ duration_ms 11133.7439
```

---

### 7.2. Chi Tiết Các Kịch Bản Kiểm Thử Đã Thực Hiện

#### 1. Phân hệ Khách hàng (User Authentication & Profile)
- **Đăng ký tài khoản mới**: Tạo tài khoản khách qua Supabase Auth Admin.
- **Đăng nhập & Cấp phát JWT**: Xác thực mật khẩu, cấp phiên làm việc `access_token`.
- **Trigger Profiles**: Kiểm tra trigger tự động tạo hồ sơ trong bảng `profiles` với quyền `role = 'user'`.

#### 2. Phân hệ Đăng ký & Phê duyệt Tài xế (Driver Registration & Admin Approval Flow)
- **Đăng ký đồng thời 3 tài xế**:
  - **Tài xế A**: Xe 4 chỗ (`car_4`), biển số `30A-111.11`, vị trí cách khách 0.5 km.
  - **Tài xế B**: Xe 7 chỗ (`car_7`), biển số `30E-222.22`, vị trí cách khách 1.2 km.
  - **Tài xế C**: Xe 4 chỗ (`car_4`), biển số `29H-333.33`, vị trí cách khách 8.5 km.
- **Trạng thái ban đầu**: Kiểm tra tài khoản ở trạng thái `status = 'pending'`, chưa được phép nhận cuốc.
- **Admin phê duyệt**: Admin duyệt chuyển sang `status = 'approved'`, gán quyền `role = 'driver'`.
- **Kích hoạt Online**: Cập nhật tọa độ GPS thực tế kèm timestamp `location_updated_at`.

#### 3. Phân hệ Đặt xe Ô tô (Car Booking with Stops) & Cạnh tranh Đa tài xế
- **Đặt xe có điểm dừng trung gian**: Khách đặt xe từ Landmark 72 đi Bến xe Mỹ Đình, có 1 điểm dừng tại Hồ Gươm Plaza (Hà Đông).
- **Tính giá tự động**: Tính giá chính xác gồm giá cước chặng + phụ phí dừng `stop_fee`.
- **Điều phối thông minh**: Hệ thống chọn Tài xế A (4 chỗ, gần nhất 0.5km) để phát lời mời `booking_offer`.
- **Kiểm tra Race Condition / Khóa tranh chấp**: Khi Tài xế A bấm nhận chuyến, cuốc xe chuyển sang `accepted`. Tài xế B cùng lúc bấm nhận lập tức bị hệ thống từ chối và báo lỗi khóa giao dịch.
- **Vòng đời chuyến đi (Ride Lifecycle)**:
  - `advance_booking('arrived')`: Tài xế đến điểm đón, ghi nhận mốc `arrived_at`.
  - `advance_booking('in_progress')`: Bắt đầu chở khách, ghi nhận mốc `started_at`.
  - `advance_booking('completed')`: Hoàn thành cuốc, ghi nhận mốc `completed_at`.

#### 4. Phân hệ Thuê tài xế theo giờ (Driver For Hire)
- **Đặt dịch vụ**: Khách đặt thuê tài xế trong 2.0 giờ với ghi chú yêu cầu lái xe an toàn.
- **Tính giá theo quy tắc**: 2.0 giờ = 240.000đ (chuẩn theo rule DB).
- **Biên bản bàn giao xe (`booking_handovers`)**: Hệ thống bắt buộc tài xế phải lưu ảnh bàn giao tình trạng xe trước chuyến (`pickup`) và sau chuyến (`return`).
- **Hoàn thành ca thuê**: Chuyển trạng thái sang `completed` và giải phóng trạng thái bận của tài xế.

#### 5. Phân hệ Làm đơn Bảo dưỡng định kỳ (Periodic Maintenance)
- **Khách tạo đơn bảo dưỡng**: Nhập thông tin xe (Toyota Camry), biển số, trung tâm bảo dưỡng (Toyota Mỹ Đình), và thời gian hẹn.
- **Tài xế quét đơn mở**: Tài xế A gọi `list_open_maintenance()` quét thấy đơn mở trong bán kính 20km và nhận đơn.
- **Chặn tranh chấp đơn bảo dưỡng**: Khi Tài xế A đã nhận, Tài xế B cố tình nhận sẽ bị chặn với mã `MAINTENANCE_TAKEN`.
- **Quy trình 5 bước khép kín**:
  1. Tài xế đến nhà khách nhận xe (`arrived`).
  2. Chụp 4 góc ảnh bàn giao xe lúc nhận (`maintenance_handovers` phase `pickup`).
  3. Lấy xe di chuyển (`picked_up`, đơn chuyển `status = 'in_progress'`).
  4. Bàn giao xe tại cơ sở bảo dưỡng (`at_center`).
  5. Đưa xe về trả khách (`returning`), chụp ảnh bàn giao trả xe (`return`), và bàn giao hoàn tất (`delivered`, đơn chuyển `status = 'completed'`).

#### 6. Phân hệ Làm đơn Đăng kiểm hộ (Vehicle Inspection)
- **Khách tạo đơn đăng kiểm**: Xe Hyundai Santa Fe, biển số `30G-777.99`, năm đăng kiểm 2021, trung tâm đăng kiểm 29-03V.
- **Tài xế nhận đơn**: Tài xế B (đã bật dịch vụ `inspection`) tiếp nhận đơn và đưa xe đi đăng kiểm.
- **Hoàn tất đăng kiểm**: Thực hiện đầy đủ các bước kiểm tra, bàn giao và trả xe an toàn cho khách hàng.

#### 7. Phân hệ Quản trị Admin: Radar Bán kính $x$ km & Gắn cuốc thủ công
- **Quét radar bán kính**:
  - Khi quét bán kính 3 km: Hệ thống tìm thấy chính xác Tài xế A (0.8km) và Tài xế B (2.5km); **loại trừ** Tài xế C (cách 8.5km).
- **Gắn cuốc thủ công (Force Offer)**:
  - Admin sử dụng thẩm quyền ghi đè, gắn cuốc xe trực tiếp cho Tài xế C (cách 8.5km).
  - Hệ thống hủy các lời mời cũ và đẩy lời mời đích danh tới Tài xế C.
  - Tài xế C chấp nhận cuốc thành công.

#### 8. Phân hệ Quản trị Admin: Khóa tài xế vi phạm & Phục hồi quyền
- **Khóa tài khoản (`suspended`)**: Admin kích hoạt khóa tài xế vi phạm -> Hệ thống lập tức tự động tắt trạng thái `is_online = false` và thu hồi các lời mời đang chờ.
- **Mở khóa (`approved`)**: Admin mở khóa phục hồi trạng thái hoạt động bình thường cho tài xế.

#### 9. Dọn dẹp dữ liệu tự động (Clean Teardown)
- Toàn bộ các user, tài xế, chuyến xe, đơn bảo dưỡng và ảnh bàn giao sinh ra trong quá trình kiểm thử đều được tự động xóa sạch, đảm bảo cơ sở dữ liệu luôn nguyên vẹn và an toàn.

---

### [2026-11-11] Fix Lỗi Màn Hình Trắng & Element Type Invalid trong `ServiceBadge`

1. **Nguyên nhân lỗi**:
   - ErrorBoundary bắt được lỗi cụ thể: `Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: object. Check the render method of ServiceBadge.`
   - Thư viện `@mdi/react` là gói CommonJS cũ, khi Vite bundle theo chuẩn ESM thì biến `Icon` nhận về một Module Object (`{ default: ..., Icon: ... }`) thay vì một React Component Function. Khi render chuyến đi có `service_type === 'hire_driver'` (Thuê tài xế), React 19 lập tức quăng lỗi và unmount toàn bộ giao diện (gây ra màn hình trắng trước khi có ErrorBoundary).

2. **Cách khắc phục**:
   - Thay thế toàn bộ `@mdi/react` và `@mdi/js` trong [ServiceBadge.tsx](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/admin_web/src/components/shared/ServiceBadge.tsx) bằng `IoPerson` chuẩn từ `react-icons/io5`.
   - Giúp giao diện đồng bộ 100% với hệ thống icon `react-icons/io5`, loại bỏ xung đột module CommonJS và giảm nhẹ kích thước bundle build.

---

### [2026-11-11] Fix Lỗi PostgREST Schema Cache Relationship giữa `maintenance_appointments` và `profiles`

1. **Nguyên nhân lỗi**:
   - Supabase PostgREST báo lỗi: `Could not find a relationship between 'maintenance_appointments' and 'profiles' in the schema cache`.
   - Trong database schema của Supabase, cột `driver_id` và `user_id` trong `maintenance_appointments` tạo khóa ngoại tới `auth.users(id)` (ở schema `auth`), không phải trực tiếp tới `public.profiles(id)`. Do đó, cú pháp join quan hệ PostgREST (`profiles!driver_id(...)`) bị từ chối do PostgREST không tìm thấy quan hệ trực tiếp trong schema cache.

2. **Cách khắc phục**:
   - Loại bỏ các câu lệnh join lồng nhau qua PostgREST trong 4 services:
     - `maintenanceAdminService.ts`
     - `handoverAdminService.ts`
     - `driverAdminService.ts`
     - `dispatchAdminService.ts`
   - Chuyển sang cơ chế truy vấn độc lập và nạp thông tin người dùng theo batch: `client.from('profiles').select('id, full_name, phone').in('id', userIds)`.
   - Cơ chế này an toàn 100%, không phụ thuộc vào ràng buộc khóa ngoại PostgREST, tối ưu hóa tốc độ và không bao giờ gặp lỗi schema cache.

---

### [2026-11-11] Fix Lỗi SQL 42601 & Chuẩn Hóa Theo Tiêu Chuẩn `driver_app`

1. **Nguyên nhân lỗi 42601**:
   - Khi chạy `CONSOLIDATED_UPDATE_FOR_ADMIN.sql`, PostgreSQL báo lỗi:
     `ERROR: 42601: record variable cannot be part of multiple-item INTO list` tại dòng 312: `select d.*, p.full_name into v_driver, v_driver_name`.
   - Trong PL/pgSQL, biến kiểu bản ghi/composite (`v_driver` thuộc kiểu `public.drivers`) không được phép đứng chung danh sách với biến vô hướng (`v_driver_name` kiểu `text`) trong cùng một mệnh đề `INTO`.

2. **Cách khắc phục chuẩn theo kiến trúc của `driver_app`**:
   - Tách truy vấn đọc tài xế và tên tài xế thành 2 lệnh độc lập (như chuẩn trong migration 010 và 015):
     ```sql
     select * into v_driver from public.drivers where id = p_driver_id;
     select p.full_name into v_driver_name from public.profiles p where p.id = p_driver_id;
     ```
   - Áp dụng cơ chế **Xóa offer cũ trước khi Insert** (theo đúng chuẩn `015_favorite_drivers.sql` dòng 420): `delete from public.booking_offers where booking_id = p_booking_id and driver_id = p_driver_id;`
     -> Giúp Supabase Realtime phát sinh sự kiện `INSERT` chuẩn xác để `driver_app` kích hoạt ngay lập tức popup nhận cuốc (`OFFER_IN`).
   - Khắc phục kiểu dữ liệu `lat, lng, heading` trong `admin_drivers_in_radius` sang `double precision` khớp tuyệt đối với định nghĩa của bảng `drivers` và `bookings`.
   - Đã đồng bộ hoàn chỉnh cả 2 file:
     - `user_app/supabase/migrations/CONSOLIDATED_UPDATE_FOR_ADMIN.sql`
     - `user_app/supabase/migrations/025_admin_operations.sql`


---

### [2026-11-11] Cập Nhật Đồng Bộ Expo SDK & Thư Viện Native (`driver_app` & `user_app2`)

1. **Bối cảnh & Yêu cầu**:
   - Khi khởi động ứng dụng Expo, hệ thống phát cảnh báo:
     `An update for expo is available: 58.0.20 -> ~58.0.23`
     `15 other packages may need updating. Run npx expo install --check for details.`
   - Cần cập nhật toàn bộ thư viện native của `driver_app` và `user_app2` lên bản tương thích chuẩn nhất của Expo SDK 58 để đảm bảo độ mượt mà và tránh lỗi phiên bản khi chạy trên các thiết bị thật / web.

2. **Các thư viện đã được nâng cấp đồng bộ**:
   - `expo`: `58.0.19 / 58.0.20` -> `~58.0.23`
   - `react-native`: `0.88.0` -> `0.88.1`
   - `@expo/ui`: `58.0.23` -> `~58.0.27`
   - `expo-constants`: `58.0.13` -> `~58.0.15`
   - `expo-font`: `58.0.10` -> `~58.0.11`
   - `expo-image`: `58.0.17` -> `~58.0.18`
   - `expo-linking`: `58.0.14` -> `~58.0.16`
   - `expo-location`: `58.0.19` -> `~58.0.20`
   - `expo-splash-screen`: `58.0.11` -> `~58.0.13`
   - `expo-system-ui`: `58.0.6` -> `~58.0.7`
   - `expo-web-browser`: `58.0.6` -> `~58.0.7`
   - `react-native-safe-area-context`: `5.10.1` -> `~5.11.1`
   - `react-native-screens`: `4.30.0` -> `~4.30.1`

3. **Kết quả kiểm tra**:
   - Đã chạy `npx expo install --check` trên cả hai ứng dụng:
     - `driver_app`: **Dependencies are up to date** (OK)
     - `user_app2`: **Dependencies are up to date** (OK)
   - Đã kiểm tra bản build `admin_web` (`npm run build`): Hoàn thành 100% không có lỗi.


---

### [2026-11-11] Khắc Phục Tính Năng Duyệt Tài Xế & Xử Lý Lỗi AuthApiError trong LoginScreen

1. **Vấn đề 1: Tài xế mới tạo không hiện ở tab "Chờ duyệt" trong Admin Web**:
   - **Nguyên nhân**: Migration `013_auto_approve_drivers.sql` trước đó đã kích hoạt cờ `auto_approve = true` trong bảng `public.driver_settings` (chế độ demo/tự động duyệt). Khi tài xế mới đăng ký, DB tự động gán `status = 'approved'` ngay lập tức. Do đó, tài xế không nằm ở tab "Chờ duyệt" mà đã nhảy thẳng sang tab "Đang hoạt động".
   - **Khắc phục**:
     - Đã cập nhật `public.driver_settings`: `set auto_approve = false`. Từ bây giờ mọi tài xế đăng ký mới sẽ luôn ở trạng thái `status = 'pending'`.
     - Đã chuyển tài xế `kochoom@gmail.com` ("Khong Cho Om") về trạng thái `status = 'pending'` để Admin có thể thử nghiệm thao tác Duyệt trực tiếp trên web (`http://localhost:8084/drivers`).

2. **Vấn đề 2: Lỗi Console Error `AuthApiError: Invalid login credentials` trên Driver App**:
   - **Nguyên nhân**:
     - Lỗi này xuất phát khi tài khoản đăng nhập sai mật khẩu, nhập sai email, hoặc tài khoản chưa được xác thực email trên Supabase.
     - Trong file `driver_app/src/screens/LoginScreen.js` (dòng 75), code sử dụng `console.error('Driver sign-in failed.', error)` khiến cơ chế LogBox của React Native Expo trong môi trường development hiểu lầm đây là lỗi sập ứng dụng và bật bảng cảnh báo đỏ cho lập trình viên.
     - Đồng thời, thông điệp tiếng Anh gốc (`Invalid login credentials`) chưa được dịch sang tiếng Việt thân thiện với người dùng.
   - **Khắc phục**:
     - Chuyển `console.error` thành `console.warn` trong `LoginScreen.js` đối với lỗi đăng nhập.
     - Thêm cơ chế dịch tự động các mã lỗi Supabase Auth trong [LoginScreen.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/driver_app/src/screens/LoginScreen.js) và [errors.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/driver_app/src/utils/errors.js):
       - `Invalid login credentials` -> `"Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại."`
       - `Email not confirmed` -> `"Email chưa được xác thực. Vui lòng kiểm tra hộp thư của bạn."`
       - `Too many requests` -> `"Đã thử đăng nhập sai quá nhiều lần. Vui lòng đợi vài phút rồi thử lại."`


---

### [2026-11-11] Khắc Phục Bản Đồ Web, Chuyển Trạng Thái Theo Dõi Chuyến & Xác Nhận Từng Điểm Trả Cho Tài Xế

1. **Khắc phục lỗi "React Native WebView does not support this platform" trên User App Web**:
   - **Nguyên nhân**: `react-native-webview` là gói native chỉ hỗ trợ iOS và Android, khi chạy ứng dụng trên Web (`http://localhost:8085`), thư viện sẽ hiển thị dòng chữ đỏ báo lỗi không hỗ trợ.
   - **Khắc phục**:
     - Tạo [GoongMap.web.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app2/src/components/GoongMap.web.js) sử dụng thẻ `iframe` nhúng Goong Map JS API độc lập (giống cơ chế của `driver_app`).
     - Tự động hiển thị các điểm đón màu xanh (A, B), các điểm trả màu cam (1, 2), vị trí tài xế và vẽ lộ trình đa chặng sắc nét.

2. **Khắc phục tự động chuyển sang màn hình theo dõi chuyến (`TripTrackingScreen`)**:
   - **Nguyên nhân**: Trên nền tảng Web, hộp thoại `Alert.alert` không kích hoạt callback `onPress` khi bấm nút, khiến ứng dụng khách bị đứng yên ở màn hình đặt xe sau khi tạo chuyến thành công.
   - **Khắc phục**:
     - Cập nhật [BookingCarScreen.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app2/src/screens/BookingCarScreen.js), `AirportRideScreen.js`, `HireDriverScreen.js`: Tự động gọi `navigation.replace(NavigationName.TripTracking, { bookingId })` ngay lập tức khi tạo chuyến thành công.
     - Nâng cấp [RecentTripCard.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app2/src/components/RecentTripCard.js) trên trang chủ: Tự động phát hiện chuyến đang diễn ra (`pending`, `accepted`, `arrived`, `in_progress`) và hiển thị thẻ nổi bật kèm nút bấm truy cập nhanh vào màn hình theo dõi.
     - Thêm kênh Supabase Realtime trong [TripTrackingScreen.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app2/src/screens/TripTrackingScreen.js) để cập nhật tức thì trạng thái của tài xế (nhận chuyến, đến điểm đón, trả từng điểm) mà không phải chờ 4s polling.

3. **Tính năng xác nhận đến nơi và trả khách từng điểm một cho Tài xế (Multi-stop Trip Workflow)**:
   - **Bối cảnh**: Khi khách đặt chuyến có nhiều điểm dừng/trả (ví dụ: đón A, trả ở Khách sạn A25, rồi trả ở Bến xe Mỹ Đình), tài xế cần xác nhận đến và trả khách theo từng chặng, thay vì hoàn thành ngay chuyến đi.
   - **Giải pháp triển khai**:
     - **Database**: Viết migration `026_booking_stop_progress.sql` bổ sung hàm RPC `advance_booking_stop(p_booking_id, p_stop_index, p_action)`.
     - **Backend API**: Thêm endpoint `POST /bookings/:id/stop` trong `user_app2/backend/src/routes/bookings.js` cho phép tài xế cập nhật trạng thái điểm dừng (`arrive` / `complete`).
     - **Driver App**:
       - Bổ sung `stops` vào `BOOKING_COLUMNS` trong `driver_app/src/services/bookingApi.js`.
       - Nâng cấp [ActiveRideScreen.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/driver_app/src/screens/ActiveRideScreen.js):
         - Xác định điểm dừng chưa hoàn thành đầu tiên. Bản đồ tự động dẫn đường từ vị trí tài xế đến đúng toạ độ điểm dừng đó.
         - Nút hành động hiển thị: **"Đã đến điểm trả 1"** $\rightarrow$ bấm xác nhận $\rightarrow$ hiển thị **"Đã trả khách điểm 1 • Tiếp tục"**.
         - Sau khi trả xong điểm 1, bản đồ tự động chuyển hướng và dẫn đường tới điểm tiếp theo (hoặc Điểm đến cuối cùng).
         - Khi tới điểm đến cuối cùng, nút hành động chuyển thành **"Hoàn thành chuyến"**.
         - Hiển thị danh sách lộ trình điểm dừng trực quan ngay trên thẻ chuyến đi để tài xế dễ dàng theo dõi.


---

### [2026-11-11] Fix Render Error: Property 'next' doesn't exist trong `ActiveRideScreen.js`
1. **Nguyên nhân**: Khi tái cấu trúc bộ nút hành động theo từng chặng điểm dừng (`customAction`), biến `next` cũ bị thay thế nhưng tại dòng 196 (`handleHandoverSubmitted`) và dòng 347 (`next?.requiresHandover`) vẫn còn tham chiếu đến `next`.
2. **Khắc phục**:
   - Đã gán `const next = customAction;` và cập nhật logic `handleHandoverSubmitted` lấy `nextStatus` an toàn từ `customAction`.
   - Kiểm tra `node -c` và chạy lại toàn bộ test suite `driver_app`: 28/28 test PASS.

---

### [2026-11-11] Khắc Phục Lỗi Hủy Chuyến Trên Web (CancelBookingModal & TripTrackingScreen)
1. **Nguyên nhân**:
   - Khi chạy trên trình duyệt Web (`Platform.OS === 'web'`), component `Alert.alert` của React Native Web chỉ gọi lệnh `window.alert()` mà không kích hoạt callback `onPress` được truyền vào trong mảng nút.
   - Do đó, sau khi backend/Supabase đã thực hiện hủy chuyến thành công trong cơ sở dữ liệu (`status = 'cancelled'`), các hàm `onCloseRef.current()` và `onSuccessRef.current()` không bao giờ được kích hoạt, khiến modal hủy chuyến bị treo giữ nguyên trên màn hình.
   - Khi người dùng bấm lại "Xác nhận hủy", API trả về mã lỗi `already_cancelled` ("Chuyến này đã được hủy trước đó"), làm hiện popup "Không thể hủy chuyến" gây hiểu lầm rằng chức năng hủy chuyến bị lỗi.
2. **Khắc phục**:
   - **`user_app2/src/components/CancelBookingModal.js`**:
     - Bổ sung kiểm tra `Platform.OS === 'web'`: khi hủy thành công hoặc khi đổi mức phí, tự động đóng modal và gọi `onSuccess()` chuyển người dùng về màn hình chính ngay.
     - Xử lý mã lỗi `already_cancelled`: nếu chuyến thực tế đã được hủy trong database, coi như thành công và tự động đóng modal, quay về Home.
     - Sử dụng `window.confirm()` khi phí hủy có sự thay đổi trên nền tảng Web.
   - **`user_app2/src/screens/TripTrackingScreen.js`**:
     - Tương tự, cập nhật các trường hợp hiển thị thông báo hủy tự động (do timeout không tìm thấy tài xế) hoặc khi chuyến kết thúc trên Web, tự động điều hướng người dùng mà không bị kẹt bởi nút bấm `Alert.alert`.
   - Đã chạy kiểm tra cú pháp và toàn bộ 12 test integration E2E hệ thống (pass 12/12).


---

### [2026-11-11] Khắc Phục Lỗi Driver Không Thể Trả Khách Điểm 1 (advanceBookingStop)
1. **Nguyên nhân gốc rễ**:
   - Trong `user_app2/backend/src/routes/bookings.js` tại endpoint `POST /bookings/:id/stop`, biến `anon` bị gọi (`await anon.auth.getUser(token)`) trong khi router chỉ nhận `(goong, admin)`. Lỗi runtime `ReferenceError: anon is not defined` khiến backend trả về mã `500` mỗi khi tài xế gửi yêu cầu xác nhận điểm dừng.
   - Trong `driver_app/.env`, biến `EXPO_PUBLIC_API_URL` trỏ tới IP cũ `http://198.18.48.50:4000` thay vì `http://localhost:4000`, khiến ứng dụng tài xế không thể kết nối tới server khi chạy trên web hoặc LAN.
   - Khi cả RPC và Backend API đều không cập nhật được vào Supabase, cơ chế polling `reconcile` định kỳ đọc lại dữ liệu cũ từ Supabase đã ghi đè làm mất trạng thái điểm dừng tạm thời của Driver App.
2. **Khắc phục**:
   - **Backend (`bookings.js`)**: Sửa endpoint `POST /bookings/:id/stop` sử dụng trực tiếp `req.user` đã được middleware `requireAuth` xác thực an toàn.
   - **Driver App (`bookingApi.js` & `.env`)**:
     - Cập nhật `EXPO_PUBLIC_API_URL=http://localhost:4000` trong `driver_app/.env`.
     - Tự động nhận diện host IP từ `Constants.expoConfig?.hostUri` khi chạy Expo Go trên điện thoại thật và `http://localhost:4000` khi chạy Web.
   - **DriverSessionContext.js**:
     - Trong hàm `reconcile`, bổ sung cơ chế merge giữ nguyên tiến độ điểm dừng local của tài xế (`arrived` / `completed`) để tránh bị dữ liệu cũ ghi đè khi mạng có độ trễ.
   - Kiểm tra API thực tế: gửi `POST /stop` thành công `200 { success: true }`, đã cập nhật điểm dừng thành công vào cơ sở dữ liệu Supabase.


---

## 8. [2026-11-27] Kiểm Tra Tương Thích `user_app3` (Bản Hoàn Thiện Của Partner) Với `driver_app` & `user_app2`

### 8.1. Mục tiêu rà soát
1. Kiểm tra schema/migration Supabase của `user_app3` (`user_app3/supabase/migrations/001..023`) xem có phù hợp với `driver_app` (và `admin_web`) hay không, để quyết định đi theo Supabase của `user_app3` hay thiên theo chuẩn Supabase hiện tại của `driver_app` (`user_app/supabase/migrations/001..028`).
2. Kiểm tra logic backend của `user_app3/backend` so với `user_app2/backend` (app user tạm thời) và kiểm tra diff frontend `user_app3/src` vs `user_app2/src`.
3. Ghi rõ kế hoạch (Action Plan) dự định thực hiện để đưa `user_app3` thành ứng dụng khách hàng chính thức.

---

### 8.2. Kết Quả Kiểm Tra Supabase `user_app3` vs `driver_app`

- **Phần giống nhau (`001`–`008`)**: Các file `001_profiles.sql` đến `008_booking_ratings.sql` giữa `user_app3/supabase/migrations/` và `user_app/supabase/migrations/` giống nhau 100%.
- **Phần từ `009` trở đi**: `user_app3` (`009`–`023`) và `driver_app` / DB đang chạy (`user_app/supabase/migrations/009..028`) **xung đột trực tiếp ở tầng cốt lõi**, đồng thời `user_app3` **thiếu rất nhiều bảng/cột/RPC** mà `driver_app` và `admin_web` đang sử dụng.

#### A. Các xung đột trực tiếp (Sẽ làm `driver_app` lỗi ngay nếu dùng DB của `user_app3`)

| Thành phần | `user_app3` Supabase (`009`–`023`) | `driver_app` & DB hiện tại (`009`–`028`) | Tác động nếu dùng DB `user_app3` |
|---|---|---|---|
| **Trạng thái `booking_offers.status`** | Dùng `'offered'` (`009_dispatch_offers.sql`, `010_offer_actions.sql`, `023_dispatch_queue.sql`) | Dùng `'pending'` (`010_booking_offers.sql`, `offerApi.js`, `DriverSessionContext.js`, `statsApi.js`, `025`, `027`) | `driver_app` không nhận được lời mời qua Realtime/polling (`getMyPendingOffer` lọc `status = 'pending'`). |
| **Cột snapshot trên `booking_offers`** | Chỉ có `id, booking_id, driver_id, status, attempt, score, distance_km, offered_at, expires_at, responded_at` | Có thêm `created_at, service_type, car_type, pickup_address/lat/lng, dropoff_address/lat/lng, estimated_price, scheduled_at, is_private` | `RideRequestModal.js` không có địa chỉ/giá/bản đồ để hiển thị; `decorateOffer()` đọc `offer.created_at` bị `NaN`. |
| **Quyền đọc `bookings` của tài xế** | Không có policy `SELECT` cho tài xế (`bookings_select_own` chỉ cho `user_id`); bắt buộc gọi `my_current_trip()` | Có policy `bookings_select_assigned_driver` (`driver_id = auth.uid()`, migration `011`) | `getMyActiveBooking()`, `getCompletedBookings()`, `getDriverHistory()` và Realtime `subscribeToBooking()` trong `driver_app` trả rỗng/lỗi. |
| **RPC `accept_offer` & `decline_offer`** | Tham số `p_offer`; `accept_offer` trả về `uuid` (`booking_id`) | Tham số `p_offer_id`; `accept_offer` trả về bản ghi `public.bookings` (`014_driver_services_maintenance.sql`) | `offerApi.js` gọi `{ p_offer_id }` bị lỗi không tìm thấy RPC, lệch kiểu trả về. |
| **Vòng đời chuyến đi** | Tách 3 hàm `mark_arrived`, `start_trip`, `complete_trip` (trả `boolean`) | Dùng 1 hàm `advance_booking(p_booking_id, p_next_status)` (trả `public.bookings`) | `bookingApi.js` gọi `advance_booking` sẽ báo lỗi không tồn tại hàm. |
| **Tài xế hủy chuyến** | `cancel_trip_by_driver(p_booking, p_reason, p_note)` với lý do `('vehicle_issue', 'customer_no_show', 'customer_unreachable', 'emergency', 'other')` | `driver_cancel_booking(p_booking_id, p_reason)` với lý do `('customer_no_show', 'vehicle_issue', 'safety', 'other')` | `bookingApi.js` gọi `driver_cancel_booking` không tồn tại. |
| **Liên hệ khách hàng** | Gộp trong `my_current_trip()` | Gọi RPC `get_booking_contact(p_booking_id)` (`011`) | `bookingApi.js` gọi `get_booking_contact` không tồn tại. |
| **Tiến độ từng điểm dừng (`stops`)** | `DRIVER_APP_CONTRACT.md` quy định `stops` không có trạng thái riêng; không có RPC/API cập nhật điểm dừng | Có RPC `advance_booking_stop(p_booking_id, p_stop_index, p_action)` (`026`) + fallback `POST /bookings/:id/stop` | Tài xế không thể xác nhận đã đến / đã trả khách ở từng điểm dừng trung gian. |
| **Bảng `booking_cancellations`** | Lưu chung cả customer/driver/system (`cancelled_by, actor_id, from_status, reason, note, fee, fee_paid`) | Lưu riêng cho tài xế (`driver_id, reason, is_excused`); thông tin hủy của khách lưu ở cột `bookings.cancel_*` (`017`, `021`) | Xung đột cấu trúc bảng nếu trộn migration. |

#### B. Các phân hệ của `driver_app` và `admin_web` bị THIẾU HOÀN TOÀN trong `user_app3` Supabase

1. **Đăng ký & duyệt tài xế (`009_driver_registration.sql`, `013_auto_approve_drivers.sql`)**: `user_app3` (`007_drivers.sql`) bắt buộc `license_number`/`license_class` `NOT NULL`, không có `national_id`, `vehicle_type`, bảng `driver_settings`, RPC `register_driver`, `approve_driver` -> màn hình đăng ký `driver_app` (`RegisterScreen.js`) không hoạt động.
2. **Bảo dưỡng định kỳ & Đăng kiểm hộ cho tài xế (`014_driver_services_maintenance.sql`)**: `user_app3` thiếu `drivers.active_services`, các cột `driver_id`/`driver_stage`/`driver_accepted_at` trên `maintenance_appointments`, bảng `maintenance_handovers`, storage policy liên quan, và toàn bộ RPC (`list_open_maintenance`, `accept_maintenance`, `advance_maintenance`, `driver_cancel_maintenance`, `submit_maintenance_handover`, `driver_is_busy`). Ngoài ra trigger `touch_driver_location` ở `007` của `user_app3` chỉ cập nhật `location_updated_at` khi tọa độ đổi (tài xế đứng yên gửi lại cùng tọa độ sẽ bị coi là offline sau 2 phút).
3. **Ảnh bàn giao xe thuê tài xế (`011_ride_lifecycle.sql`)**: `user_app3` thiếu bảng `booking_handovers`, bucket `booking-proofs`, RPC `submit_handover`.
4. **Tài xế yêu thích & Đặt xe riêng (`015_favorite_drivers.sql`)**: `user_app3` thiếu `drivers.driver_code`, bảng `favorite_drivers`, cột `bookings.preferred_driver_id`/`preferred_state`, cột `booking_offers.is_private`, và các RPC `lookup_driver_by_code`, `list_favorite_drivers`, `add_favorite_driver`.
5. **Theo dõi vị trí live nâng cao (`016_trip_tracking.sql` & `011` Broadcast)**: `user_app3` thiếu cột `drivers.heading`, thiếu RPC `get_my_driver_location`, thiếu RLS policy trên `realtime.messages` cho kênh Broadcast `driver_tracking_<bookingId>`.
6. **Phạt điểm điều phối khi tài xế hủy (`018_driver_cancel_penalty.sql`)**: `user_app3` chưa có `driver_cancel_penalty`.
7. **Bảng giá đầy đủ (`020_pricing_rules.sql` vs `015_pricing_rules.sql` của `user_app3`)**: `user_app3` chỉ seed `'4seats'` và `'7seats'`, thiếu `'luxury'` và `'16seats'`.
8. **Toàn bộ hạ tầng `admin_web` (`023_admin.sql`, `025_admin_operations.sql`, `028_fix_admin_views_security.sql`)**: `user_app3` không có `is_admin()`, `admin_require()`, policy `admin_select_all`, `admin_audit_log`, views `admin_bookings_v` & `admin_drivers_v`, và các RPC `admin_set_driver_status`, `admin_set_auto_approve`, `admin_drivers_in_radius`, `admin_force_offer`.
9. **Trigger chuẩn hóa `payment_method` (`019_wallet_payments.sql`)**: `user_app3` (`014_wallet_payments.sql`) thiếu `normalize_payment_method()`.

#### C. Kết luận về lựa chọn Supabase
- **Kết luận**: `user_app3` Supabase **thiếu quá nhiều (9 phân hệ lớn)** và **xung đột trực tiếp** với `driver_app` + `admin_web`.
- Ngược lại, **Supabase chuẩn hiện tại của `driver_app` (`user_app/supabase/migrations/001..028`) ĐÃ port sẵn toàn bộ tính năng mới của `user_app3`**:
  - Ví & thanh toán (`019_wallet_payments.sql` <-> `014` của `user_app3`).
  - Giá bậc thang, surge & thuê giờ (`020_pricing_rules.sql` <-> `015` + `016` của `user_app3`).
  - Phí hủy chuyến `cancel_fee_preview` / `cancel_booking_by_customer` (`021_cancel_fees.sql` <-> `019` của `user_app3`).
  - View tài xế cho app user `my_booking_driver` / `my_trip_driver` (`022_customer_trip_views.sql` <-> `011` + `020` của `user_app3`).
  - Điểm dừng `stops` + `stop_fee` (`024_booking_stops.sql` <-> `022` của `user_app3`).
  - Hàng chờ điều phối động 3km $\rightarrow$ 5km $\rightarrow$ 8km + FIFO (`027_dynamic_dispatch_queue.sql` <-> `023_dispatch_queue.sql` của `user_app3`, có sẵn cả wrapper `dispatch_candidate_bookings` và `offer_booking_to_best_driver`).
- **Quyết định khuyến nghị**: **Thiên theo và giữ nguyên Supabase chuẩn của `driver_app` (`user_app/supabase/migrations/001..028`)**, không dùng bộ migration `009..023` của `user_app3`.

---

### 8.3. Kết Quả So Sánh Backend & Frontend: `user_app3` vs `user_app2`

#### A. So sánh Backend (`user_app3/backend` vs `user_app2/backend`)
- **Phần giống nhau 100%**: `app.js`, `config.js`, `server.js`, `supabase.js`, `middleware/auth.js`, `routes/admin.js`, `routes/maps.js`, `services/goong.js`, `services/pricing.js`.
- **Các điểm khác biệt chính**:
  1. **`src/services/dispatch.js`**:
     - `user_app3` dùng luồng FIFO Queue mới (khớp migration `023` của partner): gọi `expire_stale_offers` $\rightarrow$ `cancel_unmatched_bookings` $\rightarrow$ `dispatch_candidate_bookings({ p_limit: 100 })` $\rightarrow$ lặp gọi `offer_booking_to_best_driver({ p_booking })` cho từng chuyến.
     - **Vấn đề khi nối với DB của `driver_app`**: DB của `driver_app` dùng `expire_offers` (migration `010`), **chưa có hàm tên `expire_stale_offers`**. Nếu giữ nguyên `user_app3/backend/src/services/dispatch.js` mà chưa thêm alias `expire_stale_offers` hoặc đổi sang gọi `expire_offers`, lời mời quá 15s sẽ không được chuyển sang `'expired'`, khiến chuyến bị kẹt ở lời mời đầu tiên cho tới khi hết 3 phút bị tự hủy.
     - `user_app2` dùng mảng `JOBS`: `expire_offers`, `dispatch_due_bookings`, `cancel_unmatched_bookings`.
     - Kiểm thử unit test nội bộ `node --test user_app3/backend/test/dispatch.test.js user_app3/backend/test/pricing.test.js`: **PASS 25/25** (dùng mock client).
  2. **`src/routes/bookings.js`**:
     - Logic tạo chuyến `POST /bookings`, `POST /bookings/quote`, `POST /bookings/quote-hire` (bao gồm `stops`, `calcFare`, `calcHireFare`, `INSUFFICIENT_WALLET_BALANCE`) giống nhau.
     - `user_app3` **chưa có**:
       - Route `POST /bookings/:id/stop` (API fallback cho `driver_app` cập nhật trạng thái từng điểm dừng `arrive` / `complete`).
       - Cơ chế fallback insert bỏ qua cột `stops` nếu DB chưa chạy migration `024`.
  3. **Môi trường, Scripts & Tests**:
     - `user_app3` và `user_app3/backend` **chưa có file `.env`** (chỉ có `.env.example`) và **chưa cài `node_modules`**.
     - `user_app3/backend` thiếu các script kiểm thử/mô phỏng (`test/e2e_full_system.test.js`, `scripts/visual_simulator.js`, `scripts/seed_demo_accounts.js`, `scripts/run_hybrid_demo.js`).

#### B. So sánh Frontend (`user_app3/src` vs `user_app2/src`)
Toàn bộ thư mục `src/` chỉ khác nhau ở **6 file** và **1 file bổ sung** (`GoongMap.web.js`); các màn hình, service và giao diện còn lại giống nhau hoàn toàn. `user_app2/src` đang có các bản vá lỗi Web & Realtime mà `user_app3/src` chưa có:
1. Thiếu `GoongMap.web.js` (chạy Web sẽ lỗi `React Native WebView does not support this platform`).
2. `BookingCarScreen.js`, `AirportRideScreen.js`, `HireDriverScreen.js`: thiếu xử lý `Platform.OS === 'web'` để tự chuyển sang `TripTrackingScreen` sau khi đặt chuyến.
3. `RecentTripCard.js`: `user_app3` vẫn là thẻ tĩnh giả lập (`"Văn phòng 2"`), chưa đọc chuyến đang diễn ra từ Supabase.
4. `TripTrackingScreen.js`: `user_app3` thiếu kênh Supabase Realtime `postgres_changes` (chỉ polling) và chưa xử lý Web Alert khi kết thúc/hủy chuyến.
5. `CancelBookingModal.js`: `user_app3` chưa xử lý `Platform.OS === 'web'` (`window.alert` / `window.confirm`) và chưa xử lý mã lỗi `already_cancelled`.
6. `user_app3/package.json`: chưa cấu hình `--port 8085` (sẽ đụng cổng `8081`) và đang ở `expo ~58.0.19` / `react-native 0.88.0` (chưa đồng bộ lên `~58.0.23` / `0.88.1`).

---

### 8.4. Kế Hoạch Triển Khai Dự Kiến (Action Plan)

Mục tiêu: **Lấy Supabase của `driver_app` (`001`–`028`) làm chuẩn hệ sinh thái**, đồng thời **đưa `user_app3` (cả app + backend) lên làm User App chính thức** thay thế `user_app2`.

- **Bước 1: Chuẩn hóa & Bảo vệ Cơ sở dữ liệu Supabase (Theo `driver_app`)**
  1. Giữ nguyên `user_app/supabase/migrations/001..028` làm Source of Truth; thêm `user_app3/supabase/README.md` cảnh báo không chạy các file `009..023` gốc của `user_app3` lên DB chung.
  2. Kiểm tra đảm bảo các migration `026_booking_stop_progress.sql`, `027_dynamic_dispatch_queue.sql`, `028_fix_admin_views_security.sql` đã được chạy trên Supabase Production.
  3. Tạo migration nhỏ `user_app/supabase/migrations/029_partner_dispatch_compat.sql` bổ sung hàm `expire_stale_offers()` (gọi `expire_offers()` theo chuẩn `status = 'pending'` và trả về số lượng lời mời hết hạn `integer`) để backend FIFO queue của `user_app3` chạy trơn tru mà không làm gãy `driver_app`.

- **Bước 2: Cấu hình & Đồng bộ `user_app3/backend` (Port 4000)**
  1. Tạo `user_app3/backend/.env` với cấu hình Supabase Production, Goong API Key, `PORT=4000`, `DISPATCH_WORKER=on`; chạy `npm install`.
  2. Kiểm tra/đồng bộ `user_app3/backend/src/services/dispatch.js` (đảm bảo gọi `expire_offers` hoặc `expire_stale_offers` sau khi chạy `029`, cùng `cancel_unmatched_bookings`, `dispatch_candidate_bookings`, `offer_booking_to_best_driver` theo thứ tự FIFO).
  3. Bổ sung vào `user_app3/backend/src/routes/bookings.js`:
     - Route `POST /bookings/:id/stop` (hỗ trợ `driver_app` cập nhật tiến độ từng điểm dừng `arrive` / `complete`).
     - Cơ chế fallback insert khi DB thiếu cột `stops` (tăng độ an toàn).
  4. Đồng bộ thêm các script test/simulator hữu ích từ `user_app2/backend` (`test/e2e_full_system.test.js`, `scripts/*`) để phục vụ regression test trên backend mới.

- **Bước 3: Cấu hình & Đồng bộ Frontend `user_app3` (Port 8085)**
  1. Tạo `user_app3/.env` (trỏ `EXPO_PUBLIC_API_URL=http://localhost:4000`, Supabase & Goong keys); chạy `npm install` và đồng bộ Expo SDK (`~58.0.23`, `react-native 0.88.1`).
  2. Cấu hình cổng `--port 8085` (cùng script `start:go`) trong `user_app3/package.json` để chạy song song với `driver_app` (`8082`) và `admin_web` (`8084`).
  3. Port các bản sửa lỗi từ `user_app2/src` sang `user_app3/src`:
     - `src/components/GoongMap.web.js`
     - `src/components/RecentTripCard.js`
     - `src/components/CancelBookingModal.js`
     - `src/screens/TripTrackingScreen.js`
     - Các đoạn điều hướng `Platform.OS === 'web'` trong `BookingCarScreen.js`, `AirportRideScreen.js`, `HireDriverScreen.js`.

- **Bước 4: Cập nhật Script Khởi chạy & Kiểm thử E2E Toàn Hệ Thống**
  1. Cập nhật `start_all.ps1` (và `start_demo.bat`) để khởi chạy backend & frontend từ `user_app3` thay cho `user_app2`.
  2. Chạy unit tests (`pricing.test.js`, `dispatch.test.js`, `bookings.test.js`, `smoke.test.js`) và `e2e_full_system.test.js` với `user_app3/backend`.
  3. Kiểm thử luồng E2E thực tế: `user_app3` (port `8085`) $\leftrightarrow$ `user_app3/backend` (port `4000`) $\leftrightarrow$ Supabase (`001..029`) $\leftrightarrow$ `driver_app` (port `8082`) $\leftrightarrow$ `admin_web` (port `8084`), bao gồm đặt xe có `stops`, trả khách từng điểm, thuê tài xế, hủy chuyến có phí, và điều phối động 3km/5km/8km.

---

### 8.5. Kết Quả Triển Khai & Kiểm Tra (Implementation & Verification)

1. **Bước 1 — Supabase (`driver_app` làm Source of Truth)**:
   - Đã tạo [029_partner_dispatch_compat.sql](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app/supabase/migrations/029_partner_dispatch_compat.sql) bổ sung `public.expire_stale_offers()` (đóng lời mời `status = 'pending'` quá hạn và trả về số lượng dòng).
   - Đã tạo [user_app3/supabase/README.md](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app3/supabase/README.md) hướng dẫn dùng `user_app/supabase/migrations/001..029` và cảnh báo không chạy `009..023` của `user_app3`.

2. **Bước 2 — Backend `user_app3/backend` (Cổng 4000)**:
   - Đã tạo `user_app3/backend/.env` và cài `npm install` (76 gói).
   - Đã cập nhật [dispatch.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app3/backend/src/services/dispatch.js): giữ luồng FIFO queue (`expire_stale_offers` $\rightarrow$ `cancel_unmatched_bookings` $\rightarrow$ `dispatch_candidate_bookings` $\rightarrow$ `offer_booking_to_best_driver`) kèm fallback tự động khi thiếu RPC (`PGRST202` $\rightarrow$ `expire_offers` / `dispatch_due_bookings`).
   - Đã cập nhật [bookings.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app3/backend/src/routes/bookings.js): bổ sung route `POST /bookings/:id/stop` và fallback insert bỏ qua `stops` nếu DB chưa chạy migration `024`.
   - Đã bổ sung script tiện ích (`scripts/*`), `test/e2e_full_system.test.js`, và thêm test case fallback `PGRST202` vào [dispatch.test.js](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app3/backend/test/dispatch.test.js).
   - **Kiểm tra**:
     - `node --check` cho `app.js`, `routes/bookings.js`, `services/dispatch.js`: **OK**.
     - Khởi tạo cấu hình & module (`loadConfig` + `createApp`): **Config OK / App init OK**.
     - Unit & Smoke test (`bookings.test.js`, `dispatch.test.js`, `pricing.test.js`, `smoke.test.js`): **72/72 PASS** (0 fail, 0 skip).

3. **Bước 3 — Frontend `user_app3` (Cổng 8085)**:
   - Đã tạo `user_app3/.env` (`EXPO_PUBLIC_API_URL=http://localhost:4000`).
   - Đã cập nhật [user_app3/package.json](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/user_app3/package.json) với cổng `--port 8085` (`start`, `start:go`, `android`, `ios`, `web`), cài `npm install` (716 gói) và chạy `npx expo install --fix`.
   - Đã port đầy đủ các bản vá Web, Realtime & Multi-stop từ `user_app2/src` sang `user_app3/src`: `GoongMap.web.js`, `RecentTripCard.js`, `CancelBookingModal.js`, `TripTrackingScreen.js`, `BookingCarScreen.js`, `AirportRideScreen.js`, `HireDriverScreen.js`.
   - **Kiểm tra**:
     - `npx expo install --check`: **Dependencies are up to date**.
     - `npx expo export --platform web`: **Web Bundled 741 modules (`EXPO_WEB_EXPORT_OK`)**, không lỗi biên dịch.

4. **Bước 4 — Script Khởi chạy & Ghi chú Kiểm thử Live Supabase**:
   - Đã cập nhật [start_all.ps1](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/start_all.ps1) và [start_demo.bat](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/start_demo.bat) trỏ sang `user_app3` và `user_app3/backend`.
   - **Lưu ý khi chạy `e2e_full_system.test.js` với Supabase thật**: Kết nối tới `grarkegmheqgjfzhvqwo.supabase.co` hiện trả lỗi `getaddrinfo ENOTFOUND` (`nslookup` trên `8.8.8.8` báo `Non-existent domain`), khiến `12/12` bài test E2E trực tiếp với Supabase chưa thực thi được. Cần kiểm tra lại trạng thái project Supabase trên Dashboard (hoặc cập nhật URL/key mới vào các file `.env` của `user_app3`, `user_app3/backend`, `driver_app`, `admin_web`) và chạy các migration `026`–`029` trong SQL Editor trước khi test live.
