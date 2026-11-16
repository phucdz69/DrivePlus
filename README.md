# 🚖 DrivePlus Ecosystem - Nền Tảng Điều Hành & Đặt Xe Toàn Diện

> **Hệ sinh thái công nghệ vận tải và điều phối xe thông minh thời gian thực (Real-time On-demand Mobility Platform)**  
> Tích hợp toàn diện giữa Khách hàng (*User App*), Tài xế (*Driver App*), Trung tâm điều phối (*Admin Web Portal*) và Máy chủ tính giá & điều phối tự động (*Backend Node.js*) trên nền tảng **Supabase PostgreSQL** và bản đồ số **Goong Maps**.

---

## 📌 Mục Lục

1. [Kiến Trúc Tổng Thể Hệ Thống](#-kiến-trúc-tổng-thể-hệ-thống)
2. [Các Phân Hệ Trong Dự Án](#-các-phân-hệ-trong-dự-án)
3. [Tính Năng Trọng Tâm](#-tính-năng-trọng-tâm)
4. [Bảng Phân Bổ Cổng (Port Topology)](#-bảng-phân-bổ-cổng-port-topology)
5. [Hướng Dẫn Khởi Chạy Nhanh](#-hướng-dẫn-khởi-chạy-nhanh)
6. [Tài Khoản Đăng Nhập & Môi Trường](#-tài-khoản-đăng-nhập--môi-trường)
7. [Cấu Trúc Cơ Sở Dữ Liệu & Migrations](#-cấu-trúc-cơ-sở-dữ-liệu--migrations)
8. [Kiểm Thử & Đảm Bảo Chất Lượng](#-kiểm-thử--đảm-bảo-chất-lượng)
9. [Cấu Trúc Thư Mục Dự Án](#-cấu-trúc-thư-mục-dự-án)

---

## 🏗️ Kiến Trúc Tổng Thể Hệ Thống

Hệ thống được thiết kế theo mô hình **Event-Driven & Reactive Real-time Architecture**, đồng bộ dữ liệu hai chiều thông qua WebSocket và PostgreSQL Write-Ahead Logging (WAL):

```mermaid
flowchart TD
    subgraph Clients["📱 CLIENT APPS & DASHBOARD"]
        UserApp["👤 User App 2<br/>(Expo / React Native)<br/>:8085"]
        DriverApp["🚕 Driver App<br/>(Expo / React Native)<br/>:8082"]
        AdminWeb["🖥️ Admin Web Portal<br/>(Vite / React / Tailwind)<br/>:8084"]
    end

    subgraph Backend["⚙️ BACKEND NODE.JS SERVICES (:4000)"]
        APIServer["Express REST API<br/>(/bookings, /maps, /admin)"]
        PricingEngine["Pricing Engine<br/>(Goong Maps + Rules + Surge)"]
        DispatchWorker["Dispatch Background Worker<br/>(Auto matching & Expire jobs)"]
    end

    subgraph CloudServices["☁️ CLOUD INFRASTRUCTURE & MAPS"]
        GoongAPI["🗺️ Goong Maps API<br/>(Directions, Geocoding, Distance Matrix)"]
        SupabaseDB[("🐘 Supabase PostgreSQL<br/>- Row Level Security (RLS)<br/>- PL/pgSQL Triggers & RPCs<br/>- Realtime Broadcast & WAL")]
        SupabaseStorage["📦 Supabase Storage<br/>(Private bucket: booking-proofs)"]
    end

    UserApp -->|1. Đặt cuốc /stops /quote| APIServer
    UserApp -->|Theo dõi chuyến Realtime| SupabaseDB
    APIServer -->|Tính lộ trình & giá| PricingEngine
    PricingEngine -->|Gọi định tuyến| GoongAPI
    APIServer -->|Ghi cuốc qua service_role| SupabaseDB

    SupabaseDB -->|2. Trigger: phát lời mời| DispatchWorker
    SupabaseDB -->|3. Realtime WAL: booking_offers| DriverApp
    DriverApp -->|4. accept_offer / advance_booking| SupabaseDB
    DriverApp -->|5. Cập nhật điểm dừng /stop| APIServer
    DriverApp -->|6. Upload ảnh bàn giao| SupabaseStorage
    DriverApp -->|7. Broadcast GPS tài xế| SupabaseDB

    AdminWeb -->|Điều phối thủ công & Duyệt tài xế| SupabaseDB
    AdminWeb -->|Xem ảnh bàn giao & radar GPS| SupabaseStorage
```

---

## 📦 Các Phân Hệ Trong Dự Án

| Phân hệ | Thư mục | Cổng | Công nghệ chính | Vai trò chính |
|---|---|:---:|---|---|
| **User App 2** *(Bản mới nhất)* | `user_app2/` | **8085** | React Native, Expo SDK 58, Goong JS Web/Native | Ứng dụng khách hàng: Đặt xe 4/7 chỗ, thuê tài xế, đặt cuốc đa chặng (Multi-stop), thanh toán ví/tiền mặt, theo dõi tài xế trực tiếp trên bản đồ. |
| **Backend API** | `user_app2/backend/` | **4000** | Node.js (ESM), Express 5, Supabase Admin SDK | Máy chủ API: Tính toán biểu phí động, tích hợp Goong Maps, xác thực JWT, worker điều phối chuyến xe tự động. |
| **Driver App** | `driver_app/` | **8082** | React Native, Expo SDK 58, Reanimated, Tamagui | Ứng dụng tài xế: Nhận cuốc Realtime (đếm ngược 15s), xác nhận đến nơi và trả khách từng điểm dừng, đẩy vị trí GPS, chụp ảnh bàn giao xe. |
| **Admin Web Portal** | `admin_web/` | **8084** | React 19, Vite, TypeScript, Tailwind CSS v4, Radix UI | Cổng quản trị vận hành: Bản đồ radar điều phối, gán cuốc khẩn cấp (force-offer), duyệt/khóa tài xế, quản trị bảo dưỡng & biểu phí. |
| **User App Legacy** | `user_app/` | 8081 | Expo SDK 58, Supabase RPC Direct | Phiên bản khách hàng cũ (lưu trữ mã nguồn migrations chuẩn từ 001 - 026). |
| **User App 1** | `user_app1/` | 8083 | Expo SDK 58, Node Backend v1 | Phiên bản đối tác chuyển giao đợt 1. |

---

## ✨ Tính Năng Trọng Tâm

### 1. 👤 Khách hàng (User App 2)
* **Đa dạng dịch vụ vận chuyển**:
  * `car`: Đặt xe ô tô công nghệ (Xe 4 chỗ tiêu chuẩn, xe 7 chỗ rộng rãi).
  * `hire_driver`: Thuê tài xế lái xe hộ theo giờ (0.5h đến 24h, kèm quy trình chụp ảnh kiểm tra xe).
  * `airport`: Đặt xe đưa đón sân bay trọn gói.
* **Hỗ trợ Đa Điểm Dừng (Multi-Stop Trips)**:
  * Cho phép thêm tới **2 điểm dừng** giữa chặng (hỗ trợ đón thêm người ở điểm B và trả khách ở nhiều địa chỉ khác nhau).
  * Tự động tối ưu hóa lộ trình đa chặng và tính phụ phí điểm dừng `stop_fee`.
* **Bản đồ Goong Maps thời gian thực**:
  * Tự động nhận diện nền tảng: Chạy `GoongMap.web.js` (qua iframe Goong JS) trên Web và native map trên điện thoại.
  * Hiển thị điểm đón xanh (A, B), điểm trả cam (1, 2), vị trí tài xế di chuyển mượt mà.
* **Hủy chuyến minh bạch**:
  * Xem trước phí hủy theo mốc thời gian thực (`free_until`), đồng hồ đếm ngược, phân loại lý do hủy.

### 2. 🚕 Tài xế (Driver App)
* **Nhận chuyến Realtime & Chống tranh chấp**:
  * Nhận chuông báo lời mời cuốc xe trong vòng **< 100ms** qua kênh Supabase WebSocket.
  * Bộ đếm ngược 15 giây tự động chuyển tài xế khác nếu quá hạn.
* **Quy trình trả khách từng chặng tuần tự (Stop-by-Stop Progress)**:
  * Khi khách đặt nhiều điểm dừng, giao diện điều hướng tài xế đến từng điểm:
    * *Đã đến điểm trả 1* $\rightarrow$ *Đã trả khách điểm 1 • Tiếp tục* $\rightarrow$ *Tự động dẫn đường đến điểm kế tiếp* $\rightarrow$ *Hoàn thành chuyến*.
* **Bàn giao xe có kiểm chứng (Handover Proof)**:
  * Dịch vụ thuê tài xế bắt buộc chụp đủ 4 góc xe (đầu, đuôi, hai bên) trước khi bắt đầu và sau khi kết thúc ca làm việc, lưu trữ trên private storage bucket.
* **Theo dõi doanh thu & GPS nền**:
  * Tự động phát sóng tọa độ tài xế định kỳ qua kênh broadcast `driver_tracking_<bookingId>`.

### 3. 🖥️ Quản trị viên (Admin Web Portal)
* **Bản đồ Điều phối thông minh (Dispatch Radar)**:
  * Quét nhanh các tài xế online đang rảnh trong bán kính tùy chỉnh (1km - 10km) quanh điểm đón của cuốc xe.
  * **Gán cuốc thủ công (`admin_force_offer`)**: Admin có quyền chỉ định trực tiếp tài xế phù hợp tiếp nhận cuốc xe khẩn cấp.
* **Quản lý & Duyệt hồ sơ tài xế**:
  * Phân luồng tài xế: *Chờ duyệt*, *Đang hoạt động*, *Đã khóa*.
  * Kiểm tra giấy phép lái xe, biển số, loại xe và khóa tài xế vi phạm quy chế.
* **Quản lý dịch vụ Giá trị gia tăng**:
  * Theo dõi lịch bảo dưỡng định kỳ và đăng kiểm hộ phương tiện cho khách hàng.

### 4. ⚙️ Thuật toán Điều phối & Khóa an toàn đồng thời (Concurrency Control)
* **Khóa hàng cấp cơ sở dữ liệu (`SELECT ... FOR UPDATE`)**: Tránh 2 luồng phát cuốc cùng xử lý 1 chuyến.
* **Khóa nhận cuốc nguyên tử (Atomic Conditional Update)**:
  ```sql
  UPDATE public.bookings 
     SET status = 'accepted', driver_id = auth.uid() 
   WHERE id = v_booking_id AND status = 'pending' AND driver_id IS NULL;
  ```
  Ngăn chặn 100% hiện tượng tranh cuốc (Race Condition) – chỉ đúng 1 tài xế bấm trước nhận được chuyến.

---

## 🌐 Bảng Phân Bổ Cổng (Port Topology)

| Dịch vụ | URL Truy cập | Ghi chú |
|---|---|---|
| **Backend Node.js API** | `http://localhost:4000` | Endpoint REST, Pricing & Dispatch Worker |
| **Admin Web Portal** | `http://localhost:8084` | Cổng quản trị điều phối (Vite dev server) |
| **Driver App (Web / Metro)** | `http://localhost:8082` | Giao diện tài xế trên Web hoặc Metro Bundler |
| **User App 2 (Web / Metro)** | `http://localhost:8085` | Giao diện khách hàng mới trên Web hoặc Metro |
| **User App Legacy** | `http://localhost:8081` | Ứng dụng khách hàng bản gốc |

---

## 🚀 Hướng Dẫn Khởi Chạy Nhanh

### Cách 1: Khởi động tự động 1-Click (Khuyên dùng trên Windows)

Nhấp đúp chuột vào file script hoặc chạy từ terminal:
```powershell
.\start_demo.bat
```
> Script sẽ tự động mở 4 cửa sổ cmd tương ứng cho Backend, Admin Web, Driver App và User App 2.

---

### Cách 2: Khởi chạy thủ công từng phân hệ (4 Terminal)

Mở 4 tab PowerShell tại thư mục gốc `DrivePlus-demo`:

#### Terminal 1: Khởi động Backend API (Cổng 4000)
```powershell
cd user_app2\backend
npm run dev
```

#### Terminal 2: Khởi động Admin Web Portal (Cổng 8084)
```powershell
cd admin_web
npm run dev
```
> Truy cập trình duyệt: `http://localhost:8084`

#### Terminal 3: Khởi động Driver App (Cổng 8082)
* **Chạy trên trình duyệt Web:**
  ```powershell
  cd driver_app
  npm run web
  ```
* **Chạy cho điện thoại quét Expo Go (Cùng WiFi):**
  ```powershell
  cd driver_app
  npm run start:go
  ```
* **Chạy qua mạng từ xa (Khác WiFi / Dùng 4G/5G):**
  ```powershell
  cd driver_app
  npx expo start --go --tunnel --port 8082
  ```

#### Terminal 4: Khởi động User App 2 (Cổng 8085)
* **Chạy trên trình duyệt Web:**
  ```powershell
  cd user_app2
  npm run web
  ```
* **Chạy cho điện thoại quét Expo Go:**
  ```powershell
  cd user_app2
  npm run start:go
  ```

---

## 🔑 Tài Khoản Đăng Nhập & Môi Trường

### 1. Tài khoản Quản trị viên (Admin Portal)
* **URL:** `http://localhost:8084`
* **Tài khoản / Email:** `admin` *(hoặc `admin@driveplus.vn`)*
* **Mật khẩu:** `admin` *(hoặc `admin123`)*

### 2. Tài khoản Tài xế thử nghiệm (Driver App)
* **Email:** `daohieu97@gmail.com`
* **Mật khẩu:** `123456` *(hoặc đăng nhập bằng số điện thoại OTP)*
* *Ghi chú:* Khi đăng ký tài xế mới, tài khoản sẽ ở mục **"Chờ duyệt"** trên Admin Portal (`http://localhost:8084/drivers`). Admin bấm **"Phê duyệt"** thì tài xế mới có thể bật trực tuyến nhận cuốc.

### 3. Cấu hình Biến môi trường (`.env`)
Tất cả phân hệ đều sử dụng chung dự án Supabase Cloud và Goong Maps:
```env
# Supabase Configuration
EXPO_PUBLIC_SUPABASE_URL=https://grarkegmheqgjfZhvqwo.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_UR_iWQpLVUL18jtgM8WokQ_FC9Yx1qs

# Goong Maps API Keys
EXPO_PUBLIC_GOONG_API_KEY=5fYy30dq2xbo3W08n4VIsCmFtSxGKTmxzTDI8A57
EXPO_PUBLIC_GOONG_MAPTILES_KEY=X60O16zhLiD4gerquk37kLy3kp3sfwYcfVnViQ3C

# Backend API Configuration
EXPO_PUBLIC_API_URL=http://localhost:4000
```

---

## 🗄️ Cấu Trúc Cơ Sở Dữ Liệu & Migrations

Nguồn sự thật duy nhất (Source of Truth) của database nằm tại thư mục:  
📁 `user_app/supabase/migrations/`

| File Migration | Nội dung chính |
|---|---|
| `001_initial_schema.sql` | Tạo các bảng lõi: `profiles`, `drivers`, `pricing_rules`. |
| `002_bookings.sql` | Cấu trúc bảng `bookings`, trạng thái chuyến đi và RLS policies. |
| `004_cancel_policies.sql` | Quy định mức phí hủy chuyến, chính sách phạt thời gian chờ. |
| `010_booking_offers.sql` | Bảng lời mời `booking_offers`, trigger tự động điều phối `dispatch_booking`. |
| `011_ride_lifecycle.sql` | Vòng đời chuyến đi `advance_booking`, ảnh bàn giao `booking_handovers`. |
| `014_driver_services_maintenance.sql` | Bổ sung dịch vụ bảo dưỡng và đặt lịch chăm sóc xe. |
| `015_favorite_drivers.sql` | Chức năng chọn tài xế yêu thích / tài xế quen. |
| `023_admin.sql` | Hàm kiểm tra quyền quản trị `is_admin()`, phân quyền điều hành. |
| `024_booking_stops.sql` | Bổ sung cột `stops` (JSONB) và phụ phí `stop_fee` trong bảng `bookings`. |
| `026_booking_stop_progress.sql` | Hàm RPC `advance_booking_stop` hỗ trợ tài xế trả khách tuần tự từng điểm. |

---

## 🧪 Kiểm Thử & Đảm Bảo Chất Lượng

Hệ thống được kiểm thử tự động toàn diện qua nhiều cấp độ:

```bash
# 1. Chạy toàn bộ 28 Unit Tests cho Driver App (State Machine & Reducer)
npm --prefix driver_app test

# 2. Chạy 45 bài test kiểm định tính giá, điểm dừng & validation Backend
node --env-file=user_app2/backend/.env --test user_app2/backend/test/bookings.test.js

# 3. Chạy 12 bài test tích hợp E2E toàn hệ thống (User + Driver + Admin)
node --env-file=user_app2/backend/.env --test user_app2/backend/test/e2e_full_system.test.js

# 4. Chạy mô phỏng tải cao: 100 Users x 100 Drivers đồng thời
node --env-file=user_app2/backend/.env user_app2/backend/test/simulate_100x100.js
```

### Kết quả kiểm định gần nhất:
* ✅ **Driver App Logic:** 28/28 tests PASS (0 fail).
* ✅ **Backend Bookings & Multi-Stop:** 45/45 tests PASS (0 fail).
* ✅ **Hệ thống toàn diện E2E:** 12/12 test suites PASS (100% pass).
* ✅ **Chống va chạm đồng thời (Race Condition):** 0% Double Booking khi 100 tài xế cùng quét cuốc.

---

## 📂 Cấu Trúc Thư Mục Dự Án

```text
DrivePlus-demo/
├── admin_web/                  # Phân hệ Web quản trị điều phối (Cổng 8084)
│   ├── src/
│   │   ├── pages/              # DispatchPage, DriversPage, MaintenancePage, LoginPage...
│   │   ├── components/         # Radar modal, BookingDrawer, DriverDetailDrawer...
│   │   ├── services/           # authService, dispatchAdminService, driverAdminService...
│   │   └── hooks/              # useAdminSession, useRealtime...
│   └── package.json
│
├── driver_app/                 # Phân hệ ứng dụng Tài xế (Cổng 8082)
│   ├── src/
│   │   ├── screens/            # DriverHomeScreen, ActiveRideScreen, JobScreen, LoginScreen...
│   │   ├── context/            # DriverSessionContext (quản lý phiên làm việc & cuốc chạy)
│   │   ├── state/              # rideMachine, handoverReducer, dashboardStats...
│   │   ├── services/           # bookingApi, locationTracking, supabaseClient...
│   │   └── components/         # SwipeActionButton, DriverMap, HandoverModal...
│   └── package.json
│
├── user_app2/                  # Phân hệ ứng dụng Khách hàng mới (Cổng 8085)
│   ├── src/
│   │   ├── screens/            # BookingCarScreen, TripTrackingScreen, HomeScreen...
│   │   ├── components/         # GoongMap.web, CancelBookingModal, RecentTripCard...
│   │   └── services/           # bookingService, mapsService, walletService...
│   ├── backend/                # Máy chủ REST API & Dispatch Worker (Cổng 4000)
│   │   ├── src/
│   │   │   ├── routes/         # bookings.js, maps.js, admin.js...
│   │   │   ├── services/       # pricing.js, dispatch.js, goong.js...
│   │   │   └── server.js       # Express server entry point
│   │   └── test/               # bookings.test.js, e2e_full_system.test.js...
│   └── package.json
│
├── user_app/                   # Thư mục gốc chứa toàn bộ database migrations
│   └── supabase/
│       └── migrations/         # 001_initial_schema.sql -> 026_booking_stop_progress.sql
│
├── start_demo.bat              # Script 1-click khởi chạy toàn bộ 4 phân hệ
├── PROJECT_LOGBOOK.md          # Nhật ký kỹ thuật chi tiết lịch sử nâng cấp & sửa lỗi
└── README.md                   # Tài liệu tổng quan toàn bộ dự án
```

---

<p align="center">
  <b>DrivePlus Ecosystem</b> • Phát triển và hoàn thiện bởi Đội ngũ Kỹ thuật DrivePlus
</p>
