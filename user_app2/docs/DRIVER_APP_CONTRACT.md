# Hợp đồng Tích hợp Ứng dụng Tài xế (Driver App Contract)

> **Bối cảnh**: Tài liệu kỹ thuật đặc tả giao thức kết nối, phân quyền dữ liệu và luồng nghiệp vụ giữa hệ thống trung tâm DrivePlus và ứng dụng dành cho Tài xế đối tác (Partner Driver App).
> **Cơ sở dữ liệu**: Dựa trên toàn bộ cấu trúc Schema, Triggers, RLS Policies và RPC Functions từ Migration `001` đến `017`.

---

## 1. Bảng và Cột Dữ liệu Tài xế Cần Dùng

### 1.1. Bảng `profiles` (Hồ sơ người dùng)
Lưu thông tin cá nhân cơ bản liên kết trực tiếp với tài khoản xác thực `auth.users`.

| Tên cột | Kiểu dữ liệu | Ràng buộc / Giá trị hợp lệ | Quyền đọc (SELECT) | Quyền ghi (UPDATE/INSERT) | Ghi chú |
|---|---|---|---|---|---|
| `id` | `uuid` | Primary Key, `references auth.users(id) on delete cascade` | Cho phép (`auth.uid() = id`) | Không | Khóa chính theo ID tài khoản Auth |
| `full_name` | `text` | Cho phép null | Cho phép | Cho phép sửa | Họ và tên tài xế |
| `email` | `text` | Cho phép null | Cho phép | Không | Email đăng ký |
| `phone` | `text` | Định dạng 10 số `^0[0-9]{9}$` | Cho phép | Cho phép sửa | Số điện thoại liên hệ |
| `avatar_url` | `text` | Cho phép null | Cho phép | Cho phép sửa | Đường dẫn ảnh đại diện |
| `role` | `text` | `check (role in ('user', 'driver', 'admin'))` | Cho phép | **Bị cấm** | Tài xế phải có `role = 'driver'`. Ứng dụng không được tự sửa cột này |
| `created_at` | `timestamptz` | Mặc định `now()` | Cho phép | Không | Thời điểm tạo |
| `updated_at` | `timestamptz` | Mặc định `now()` | Cho phép | Không (Tự cập nhật qua trigger `profiles_set_updated_at`) | Thời điểm cập nhật cuối |

### 1.2. Bảng `drivers` (Hồ sơ tài xế & Vị trí)
Lưu thông tin xe, giấy phép, trạng thái hoạt động và tọa độ định vị GPS.

| Tên cột | Kiểu dữ liệu | Ràng buộc / Giá trị hợp lệ | Quyền đọc (SELECT) | Quyền ghi (UPDATE/INSERT) | Ghi chú |
|---|---|---|---|---|---|
| `id` | `uuid` | Primary Key, `references public.profiles(id) on delete cascade` | Cho phép (`auth.uid() = id`) | Không (INSERT qua Admin) | Khóa chính khớp `profiles.id` |
| `license_number` | `text` | `not null` | Cho phép | Không | Số giấy phép lái xe |
| `license_class` | `text` | `not null` (vd: 'B2', 'C'...) | Cho phép | Không | Hạng giấy phép |
| `vehicle_plate` | `text` | Biển số xe | Cho phép | Không | Biển kiểm soát |
| `vehicle_make` | `text` | Hãng xe (Toyota, Hyundai...) | Cho phép | Không | |
| `vehicle_model` | `text` | Dòng xe (Vios, Accent, Innova...) | Cho phép | Không | |
| `vehicle_seats` | `int` | `check (vehicle_seats in (4, 7, 16))` | Cho phép | Không | Số lượng chỗ ngồi của xe |
| `status` | `text` | Mặc định `'pending'`. `check (status in ('pending', 'approved', 'suspended'))` | Cho phép | **Bị cấm** | Chỉ tài xế có status `'approved'` mới được online và nhận cuốc |
| `is_online` | `boolean` | Mặc định `false` | Cho phép | **Cho phép sửa** | Bật/tắt trạng thái nhận cuốc |
| `lat` | `double precision` | Vĩ độ GPS | Cho phép | **Cho phép sửa** | Tọa độ vĩ độ |
| `lng` | `double precision` | Kinh độ GPS | Cho phép | **Cho phép sửa** | Tọa độ kinh độ |
| `location_updated_at` | `timestamptz` | Thời điểm cập nhật GPS | Cho phép | **Không** | Tự động ghi `now()` qua trigger `drivers_touch_location` khi `lat`/`lng` đổi |
| `created_at` | `timestamptz` | Mặc định `now()` | Cho phép | Không | |
| `updated_at` | `timestamptz` | Mặc định `now()` | Cho phép | Không (Trigger `drivers_set_updated_at`) | |

### 1.3. Bảng `booking_offers` (Lời mời chuyến đi)
Chứa các lời mời chuyến được hệ thống điều phối phát tới từng tài xế.

| Tên cột | Kiểu dữ liệu | Ràng buộc / Giá trị hợp lệ | Quyền đọc (SELECT) | Quyền ghi (INSERT/UPDATE/DELETE) | Ghi chú |
|---|---|---|---|---|---|
| `id` | `uuid` | Primary Key, mặc định `gen_random_uuid()` | Cho phép (`auth.uid() = driver_id`) | **Bị cấm 100%** | Khóa chính của lời mời |
| `booking_id` | `uuid` | `not null references public.bookings(id)` | Cho phép | Bị cấm | Mã chuyến đi được mời |
| `driver_id` | `uuid` | `not null references public.drivers(id)` | Cho phép | Bị cấm | Mã tài xế nhận lời mời |
| `status` | `text` | Mặc định `'offered'`. Hợp lệ: `'offered'`, `'accepted'`, `'declined'`, `'expired'`, `'cancelled'` | Cho phép | Bị cấm | Trạng thái phản hồi lời mời |
| `attempt` | `int` | `not null` | Cho phép | Bị cấm | Lượt điều phối (1 đến 5) |
| `score` | `numeric(6,4)` | Điểm số xếp hạng điều phối | Cho phép | Bị cấm | Hệ thống tính dựa trên khoảng cách và rating |
| `distance_km` | `numeric(6,2)` | Khoảng cách từ tài xế tới điểm đón (km) | Cho phép | Bị cấm | |
| `offered_at` | `timestamptz` | Mặc định `now()` | Cho phép | Bị cấm | Thời điểm phát lời mời |
| `expires_at` | `timestamptz` | `not null` (`offered_at + 15 seconds`) | Cho phép | Bị cấm | Hạn phản hồi (sau 15s tự hết hạn) |
| `responded_at` | `timestamptz` | Thời điểm tài xế bấm nhận hoặc từ chối | Cho phép | Bị cấm | |

### 1.4. Bảng `bookings` (Chuyến đi)
Lưu toàn bộ vòng đời và thông tin chi tiết của chuyến đi.

| Tên cột | Kiểu dữ liệu | Ràng buộc / Giá trị hợp lệ | Quyền đọc (SELECT) | Quyền ghi | Ghi chú |
|---|---|---|---|---|---|
| `id` | `uuid` | Primary Key | **Không có quyền SELECT trực tiếp** (RLS `bookings_select_own` chỉ mở cho khách hàng `auth.uid() = user_id`) | Bị cấm | **Tài xế đọc thông tin chuyến qua các RPC `my_active_offers()` và `my_current_trip()`** |
| `user_id` | `uuid` | Khách đặt xe (`references auth.users(id)`) | Thông qua RPC | Bị cấm | |
| `driver_id` | `uuid` | Tài xế phụ trách | Thông qua RPC | Bị cấm | Gán tự động khi gọi `accept_offer` |
| `service_type` | `text` | Hợp lệ: `'car'`, `'hire_driver'`, `'airport'` | Thông qua RPC | Bị cấm | Loại hình dịch vụ |
| `status` | `text` | Hợp lệ: `'pending'`, `'accepted'`, `'arrived'`, `'in_progress'`, `'completed'`, `'cancelled'` | Thông qua RPC | Bị cấm | Tiến trình chuyến đi |
| `pickup_address` | `text` | Địa chỉ đón | Thông qua RPC | Bị cấm | |
| `pickup_lat` / `pickup_lng` | `double precision` | Tọa độ điểm đón | Thông qua RPC | Bị cấm | |
| `dropoff_address` | `text` | Địa chỉ trả khách | Thông qua RPC | Bị cấm | |
| `dropoff_lat` / `dropoff_lng` | `double precision` | Tọa độ điểm đến | Thông qua RPC | Bị cấm | |
| `scheduled_at` | `timestamptz` | Thời gian đón khách | Thông qua RPC | Bị cấm | |
| `passenger_count` | `int` | Số lượng hành khách | Thông qua RPC | Bị cấm | |
| `car_type` | `text` | Loại xe yêu cầu (`'4seats'`, `'7seats'`, `'16seats'`) | Thông qua RPC | Bị cấm | |
| `note` | `text` | Ghi chú của khách | Thông qua RPC | Bị cấm | |
| `payment_method` | `text` | Hợp lệ: `'cash'`, `'wallet'` | Thông qua RPC | Bị cấm | Hình thức thanh toán |
| `distance_km` | `numeric(8,2)` | Quãng đường ước tính (km) | Thông qua RPC | Bị cấm | |
| `estimated_price` | `numeric(12,0)` | Cước phí chuyến đi (VNĐ) | Thông qua RPC | Bị cấm | |
| `details` | `jsonb` | Thông tin mở rộng (chuyến bay, hỗ trợ...) | Thông qua RPC | Bị cấm | |
| `arrived_at` | `timestamptz` | Thời điểm tài xế đến nơi | Thông qua RPC | Bị cấm | Gán qua `mark_arrived` |
| `started_at` | `timestamptz` | Thời điểm bắt đầu chở khách | Thông qua RPC | Bị cấm | Gán qua `start_trip` |
| `completed_at` | `timestamptz` | Thời điểm kết thúc chuyến | Thông qua RPC | Bị cấm | Gán qua `complete_trip` |

---

## 2. Danh sách Hàm SQL (RPC) Dành Cho Tài Xế

Toàn bộ các hàm dưới đây chạy dưới quyền `security definer`, bảo đảm an toàn dữ liệu và che giấu thông tin nhạy cảm của khách hàng (chỉ trả số điện thoại khách khi tài xế đã nhận chuyến thành công).

| Tên hàm (RPC) | Tham số đầu vào | Kiểu dữ liệu trả về | Quyền thực thi (`grant execute`) | Mô tả & Điều kiện gọi |
|---|---|---|---|---|
| `my_active_offers()` | Không | `table (...)` (gồm `offer_id`, `booking_id`, `expires_at`, `service_type`, `car_type`, `pickup_address`, `pickup_lat`, `pickup_lng`, `dropoff_address`, `dropoff_lat`, `dropoff_lng`, `distance_km`, `estimated_price`, `scheduled_at`, `note`) | `authenticated` | Lấy danh sách các lời mời chuyến đi còn hiệu lực (`o.status = 'offered' AND o.expires_at > now()`) gửi cho tài xế đang đăng nhập. |
| `accept_offer(p_offer uuid)` | `p_offer`: UUID của lời mời | `uuid` (trả về `booking_id` nếu thành công, `null` nếu thất bại) | `authenticated` | Nhận lời mời chuyến đi. **Điều kiện**: Lời mời còn hạn, chuyến chưa bị khách hủy, và tài xế không đang bận chuyến khác (`status in ('accepted', 'arrived', 'in_progress')`). Khi thành công, chuyến chuyển sang `'accepted'`, các lời mời khác của chuyến bị hủy. |
| `decline_offer(p_offer uuid)` | `p_offer`: UUID của lời mời | `boolean` (`true` nếu thành công, `false` nếu không tìm thấy lời mời) | `authenticated` | Từ chối lời mời. Lời mời chuyển sang `'declined'` và hệ thống tự động gọi hàm tìm tài xế kế tiếp. |
| `my_current_trip()` | Không | `table (...)` (gồm đầy đủ thông tin chuyến + `customer_name`, `customer_phone`, `arrived_at`, `started_at`) | `authenticated` | Lấy thông tin chuyến xe đang phục vụ của tài xế (`status in ('accepted', 'arrived', 'in_progress')`). Chỉ trả về SĐT khách hàng khi đã nhận chuyến. |
| `mark_arrived(p_booking uuid)` | `p_booking`: UUID chuyến đi | `boolean` (`true` nếu thành công) | `authenticated` | Báo "Đã đến điểm đón". Chuyển trạng thái từ `'accepted'` $\rightarrow$ `'arrived'`, tự động gán `arrived_at = now()`. |
| `start_trip(p_booking uuid)` | `p_booking`: UUID chuyến đi | `boolean` (`true` nếu thành công) | `authenticated` | Báo "Bắt đầu chở khách". Chuyển trạng thái từ `'arrived'` $\rightarrow$ `'in_progress'`, tự động gán `started_at = now()`. |
| `complete_trip(p_booking uuid)` | `p_booking`: UUID chuyến đi | `boolean` (`true` nếu thành công) | `authenticated` | Báo "Hoàn thành chuyến đi". Chuyển trạng thái từ `'in_progress'` $\rightarrow$ `'completed'`, gán `completed_at = now()`. **Tự động kích hoạt trigger thanh toán tiền/ví**. |
| `cancel_trip_by_driver(p_booking uuid, p_reason text, p_note text default null)` | `p_booking`: UUID chuyến đi<br>`p_reason`: text (lý do)<br>`p_note`: text (ghi chú, tùy chọn) | `jsonb` (`{"ok": true, "requeued": true}`) | `authenticated` | Tài xế hủy chuyến khi ở trạng thái `'accepted'` hoặc `'arrived'`.<br>**Lý do hợp lệ**: `'vehicle_issue'`, `'customer_no_show'`, `'customer_unreachable'`, `'emergency'`, `'other'`.<br>**Hiệu ứng**: Chuyến đi quay lại hàng chờ (`status = 'pending'`, `driver_id = null`, `arrived_at = null`, `requeued_at = now()`), lời mời của tài xế chuyển `'cancelled'`, ghi vào `booking_cancellations` (`fee = 0`). Chuyến sẽ được worker mời tài xế khác và **tài xế vừa hủy sẽ không được mời lại** chính chuyến này.<br>**Mã lỗi**: `invalid_reason` (lý do không hợp lệ), `cannot_cancel_in_progress` (đang chở khách không được hủy), `permission_denied` (không phải tài xế phụ trách). |

### Cấu trúc trường `stops` trong `my_active_offers` và `my_current_trip`
Trường `stops` là mảng JSON chứa các điểm dừng trung gian theo đúng thứ tự hành trình:
- Mỗi phần tử có định dạng: `{ address, lat, lng, type }`.
- `type`:
  - `'pickup'`: Điểm đón thêm khách trên đường.
  - `'dropoff'`: Điểm trả khách giữa đường.
  - Thiếu `type` được coi là `'dropoff'` (để tương thích ngược với các cuốc cũ).
- **Quy tắc di chuyển**: Tài xế phải di chuyển theo đúng thứ tự:
  1. Điểm đón chính (`pickup_address`, `pickup_lat`, `pickup_lng`).
  2. Lần lượt từng điểm dừng trong mảng `stops` theo đúng thứ tự mảng (các điểm đón thêm luôn đứng trước các điểm trả giữa đường).
  3. Điểm đến cuối cùng (`dropoff_address`, `dropoff_lat`, `dropoff_lng`).

  - **Trạng thái chuyến**: App tài xế chỉ gọi `mark_arrived` khi đến **điểm đón chính**, sau đó `start_trip` khi bắt đầu chở khách và `complete_trip` khi tới điểm đến cuối. Các điểm dừng trong `stops` **không có trạng thái riêng**: tài xế tự đi qua theo thứ tự mảng, không cần gọi thêm hàm nào cho từng điểm.

### Rà soát trạng thái hỗ trợ các thao tác nghiệp vụ:
- **Bật/tắt online**: **KHÔNG CÓ RPC** $\rightarrow$ Được phép cập nhật trực tiếp cột `drivers.is_online` theo RLS policy.
- **Cập nhật vị trí GPS**: **KHÔNG CÓ RPC** $\rightarrow$ Được phép cập nhật trực tiếp cột `drivers.lat`, `drivers.lng` theo RLS policy; trigger `drivers_touch_location` tự động ghi `location_updated_at`.
- **Nhận lời mời**: **ĐÃ CÓ** (RPC `accept_offer`).
- **Từ chối lời mời**: **ĐÃ CÓ** (RPC `decline_offer`).
- **Đã đến**: **ĐÃ CÓ** (RPC `mark_arrived`).
- **Bắt đầu**: **ĐÃ CÓ** (RPC `start_trip`).
- **Hoàn thành**: **ĐÃ CÓ** (RPC `complete_trip`).
- **Tài xế hủy chuyến**: **ĐÃ CÓ** (RPC `cancel_trip_by_driver` trong Migration 019; cho phép hủy khi `accepted` hoặc `arrived`, chuyển chuyến về `pending` với `requeued_at = now()` để mời tài xế khác, không mời lại tài xế vừa hủy).

---

## 3. Phân Quyền RLS và Quyền Hạn Của Vai Trò `authenticated`

Hệ thống bảo vệ dữ liệu nghiêm ngặt theo mô hình Defense-in-depth:

1. **Bảng `profiles`**:
   - `SELECT`: Chỉ đọc dòng của chính mình (`auth.uid() = id`).
   - `UPDATE`: Chỉ sửa dòng của chính mình, và chỉ được sửa 3 cột: `full_name`, `phone`, `avatar_url`.
   - `INSERT / DELETE`: Bị chặn.
2. **Bảng `drivers`**:
   - `SELECT`: Chỉ đọc hồ sơ lái xe của chính mình (`auth.uid() = id`).
   - `UPDATE`: Chỉ được phép sửa khi `auth.uid() = id AND status = 'approved'`. Ngoài ra lệnh `GRANT` chỉ cho phép ghi trên 3 cột: `is_online`, `lat`, `lng`.
   - `INSERT / DELETE`: Bị chặn. Hồ sơ phải do Quản trị viên duyệt kích hoạt.
3. **Bảng `booking_offers`**:
   - `SELECT`: Chỉ xem được các lời mời gửi cho mình (`auth.uid() = driver_id`).
   - `INSERT / UPDATE / DELETE`: Bị thu hồi toàn bộ (`REVOKE ALL`). Mọi hành vi nhận/từ chối đều phải thông qua hàm bảo mật RPC.
4. **Bảng `bookings`**:
   - `SELECT`: Policy `bookings_select_own` chỉ cho phép khách hàng xem (`auth.uid() = user_id`). Tài xế **không thể SELECT trực tiếp** trên bảng này, bắt buộc phải đọc qua RPC `my_current_trip()` hoặc `my_active_offers()`.
   - `INSERT`: **Đã bị thu hồi hoàn toàn** trong Migration `017` (`revoke insert on bookings from authenticated; drop policy bookings_insert_own;`). Chuyến chỉ được tạo qua Backend Node.js bằng `service_role`.
   - `UPDATE`: Chỉ có policy `bookings_cancel_own` dành cho khách hủy chuyến pending. Tài xế không có quyền UPDATE trực tiếp.

---

## 4. Luồng Trạng Thái Hợp Lệ Của Chuyến Đi và Lời Mời

### 4.1. Vòng đời lời mời (`booking_offers.status`)
```mermaid
stateDiagram-v2
    [*] --> offered: Dispatch worker phát lời mời (hạn 15s)
    offered --> accepted: Tài xế gọi accept_offer()
    offered --> declined: Tài xế gọi decline_offer()
    offered --> expired: Quá 15s không phản hồi (worker quét)
    offered --> cancelled: Khách hủy chuyến / Người khác nhận trước
    accepted --> [*]
    declined --> [*]
    expired --> [*]
    cancelled --> [*]
```

### 4.2. Vòng đời chuyến đi (`bookings.status`)
```mermaid
stateDiagram-v2
    [*] --> pending: Backend POST /bookings
    pending --> accepted: Tài xế gọi accept_offer()
    accepted --> arrived: Tài xế gọi mark_arrived()
    arrived --> in_progress: Tài xế gọi start_trip()
    in_progress --> completed: Tài xế gọi complete_trip() (Trigger tính tiền)
    pending --> cancelled: Khách hủy chuyến (hoặc worker timeout 3 phút)
    accepted --> cancelled: Khách hủy chuyến (cancel_booking_by_customer)
    arrived --> cancelled: Khách hủy chuyến (cancel_booking_by_customer)
    accepted --> pending: Tài xế hủy chuyến (cancel_trip_by_driver - requeued)
    arrived --> pending: Tài xế hủy chuyến (cancel_trip_by_driver - requeued)
    completed --> [*]
    cancelled --> [*]
```

---

## 5. Cấu Hình Realtime và Lắng Nghe Sự Kiện

### 5.1. Kích hoạt Publication cho Realtime
Trong toàn bộ migration từ `001` đến `017`, **chưa có lệnh SQL bật bảng vào `supabase_realtime`**. Do đó, **cần chạy migration `018_realtime_publication.sql`** (bật `supabase_realtime` cho `booking_offers` và `bookings`) trước khi ứng dụng sử dụng các tính năng Realtime:
```sql
ALTER PUBLICATION supabase_realtime ADD TABLE public.booking_offers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
```

### 5.2. Các Kênh Sự Kiện Tài Xế Cần Lắng Nghe

1. **Nhận lời mời cuốc xe mới qua Realtime (`booking_offers`)**:
   - Kênh: `driver-offers`
   - Bảng: `public.booking_offers`
   - Sự kiện: `INSERT`
   - Điều kiện lọc: `filter: driver_id=eq.<DRIVER_ID>`
   - Hành vi app: Khi có bản ghi mới với `status = 'offered'`, phát chuông cảnh báo, hiển thị giao diện đếm ngược 15 giây và hiển thị thông tin cuốc xe (từ payload hoặc gọi `my_active_offers()`).

2. **Theo dõi trạng thái chuyến đi khi đang phục vụ (Polling qua `my_current_trip`)**:
   - **Lưu ý**: Tài xế **không thể dùng kênh Realtime trên bảng `bookings`**, vì RLS policy `bookings_select_own` chỉ cho phép khách hàng (`auth.uid() = user_id`) đọc dữ liệu. Do tài xế không có quyền SELECT trên bảng `bookings`, Supabase Realtime sẽ không gửi sự kiện `UPDATE` cho tài xế.
   - **Cơ chế Polling thay thế**: Trong suốt thời gian tài xế đang thực hiện chuyến (từ lúc nhận chuyến tới trước khi hoàn thành), app tài xế gọi hàm RPC `my_current_trip()` định kỳ mỗi **3–5 giây**.
   - **Xử lý khi khách hủy chuyến**: Nếu kết quả gọi hàm trả về rỗng (`null` hoặc mảng `[]`) hoặc trạng thái chuyến là `status = 'cancelled'`, app thông báo ngay cho tài xế biết chuyến đã bị hủy để dừng di chuyển và quay lại màn hình chờ nhận chuyến mới.

---

## 6. Xử Lý Thanh Toán Khi Hoàn Thành Chuyến

Khi tài xế bấm "Hoàn thành chuyến đi" (gọi `complete_trip`), trigger `trg_booking_process_payment_on_complete` (Migration 014) tự động xử lý thanh toán:

1. **Nếu `payment_method = 'cash'` (Tiền mặt)**:
   - Hệ thống ghi nhận bản ghi thanh toán `payments`: `method = 'cash'`, `cash_amount = estimated_price`, `wallet_amount = 0`, `status = 'paid'`.
   - **Nghiệp vụ tài xế**: Tài xế **THU ĐỦ 100% TIỀN MẶT** trực tiếp từ khách hàng theo giá `estimated_price`.

2. **Nếu `payment_method = 'wallet'` (Ví điện tử)**:
   - Hệ thống tự động trừ tiền trong ví điện tử của khách (`wallets` $\rightarrow$ `wallet_transactions`).
   - **Trường hợp ví khách đủ tiền**:
     - Bản ghi `payments`: `method = 'wallet'`, `wallet_amount = estimated_price`, `cash_amount = 0`, `status = 'paid'`.
     - **Nghiệp vụ tài xế**: Khách đã thanh toán qua ứng dụng, **TÀI XẾ TUYỆT ĐỐI KHÔNG THU TIỀN MẶT**.
   - **Trường hợp ví khách bị thiếu hụt (phát sinh chênh lệch)**:
     - Hệ thống trừ cạn số dư còn lại của ví khách, phần còn thiếu ghi vào `cash_amount`.
     - **Nghiệp vụ tài xế**: App tài xế hiển thị số tiền mặt còn thiếu cần thu (`cash_amount`), **TÀI XẾ CHỈ THU PHẦN TIỀN MẶT NÀY**.

---

## 7. Mã SQL Mẫu Khởi Tạo Tài Khoản Tài Xế Test

Dưới đây là mẫu SQL để Quản trị viên kích hoạt một tài xế test hoàn chỉnh (đã duyệt, loại xe 4 chỗ, đang online và cập nhật tọa độ tại TP. Hồ Chí Minh).

> **Lưu ý**: Trước khi chạy SQL này, bạn cần tạo trước tài khoản User trong mục **Supabase Dashboard > Authentication > Users** để có chuỗi `<DRIVER_USER_ID>`.

```sql
-- 1. Cập nhật role tài xế trong bảng profiles
UPDATE public.profiles
SET
  full_name = 'Tài xế Test DrivePlus',
  phone = '0901234567',
  role = 'driver'
WHERE id = '<DRIVER_USER_ID>';

-- 2. Khởi tạo hồ sơ xe và kích hoạt trạng thái APPROVED (bảng drivers)
INSERT INTO public.drivers (
  id,
  license_number,
  license_class,
  vehicle_plate,
  vehicle_make,
  vehicle_model,
  vehicle_seats,
  status,
  is_online,
  lat,
  lng,
  location_updated_at
) VALUES (
  '<DRIVER_USER_ID>',
  'GPLX-7912345678',
  'B2',
  '51K-999.88',
  'Toyota',
  'Vios',
  4,
  'approved',               -- Bắt buộc là approved để nhận cuốc
  true,                     -- Đang online
  10.7769,                  -- Tọa độ Quận 1, TP.HCM
  106.7009,
  now()                     -- Bắt buộc location_updated_at < 2 phút trước
)
ON CONFLICT (id) DO UPDATE SET
  status = 'approved',
  is_online = true,
  vehicle_seats = 4,
  lat = 10.7769,
  lng = 106.7009,
  location_updated_at = now();
```

---

## 8. Ví dụ Mã Tích Hợp bằng `supabase-js`

```javascript
import { createClient } from '@supabase/supabase-js';

// 1. Khởi tạo Supabase Client
const supabase = createClient('<SUPABASE_URL>', '<SUPABASE_ANON_KEY>');

// 2. Đăng nhập tài xế
export async function driverLogin(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw error;
  return data.user;
}

// 3. Bật / Tắt trạng thái Online nhận cuốc
export async function setOnlineStatus(driverId, isOnline) {
  const { error } = await supabase
    .from('drivers')
    .update({ is_online: isOnline })
    .eq('id', driverId);

  if (error) throw new Error(`Lỗi cập nhật online: ${error.message}`);
}

// 4. Gửi tọa độ GPS định kỳ (Cần gọi tối thiểu 1 lần mỗi 2 phút để không bị loại khỏi điều phối)
export async function updateDriverLocation(driverId, lat, lng) {
  const { error } = await supabase
    .from('drivers')
    .update({ lat, lng })
    .eq('id', driverId);

  if (error) console.warn('Lỗi cập nhật GPS:', error.message);
}

// 5. Lắng nghe lời mời cuốc xe mới qua Realtime
export function subscribeToOffers(driverId, onNewOffer) {
  const channel = supabase
    .channel(`driver-offers-${driverId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'booking_offers',
        filter: `driver_id=eq.${driverId}`,
      },
      async (payload) => {
        if (payload.new.status === 'offered') {
          // Lấy thông tin chi tiết chuyến đi
          const { data: offers } = await supabase.rpc('my_active_offers');
          const currentOffer = offers?.find((o) => o.offer_id === payload.new.id);
          onNewOffer(currentOffer || payload.new);
        }
      }
    )
    .subscribe();

  return channel;
}

// 6. Nhận lời mời chuyến đi
export async function acceptOffer(offerId) {
  const { data: bookingId, error } = await supabase.rpc('accept_offer', {
    p_offer: offerId,
  });

  if (error) throw error;
  if (!bookingId) {
    throw new Error('Không thể nhận chuyến (lời mời hết hạn hoặc đã có tài xế khác nhận).');
  }
  return bookingId;
}

// 7. Từ chối lời mời chuyến đi
export async function declineOffer(offerId) {
  const { data: isSuccess, error } = await supabase.rpc('decline_offer', {
    p_offer: offerId,
  });

  if (error) throw error;
  return isSuccess;
}

// 8. Lấy thông tin chuyến xe đang phục vụ
export async function getCurrentTrip() {
  const { data, error } = await supabase.rpc('my_current_trip');
  if (error) throw error;
  return data?.[0] || null;
}

// 9. Theo dõi chuyến đang phục vụ (Polling my_current_trip mỗi 3-5 giây)
// Do tài xế không có quyền SELECT trên bảng bookings nên không nhận Realtime; dùng polling để phát hiện khách hủy chuyến.
export function watchCurrentTrip(onTripCancelled, intervalMs = 3000) {
  const timer = setInterval(async () => {
    try {
      const trip = await getCurrentTrip();
      // Nếu chuyến đã bị khách hủy hoặc server hủy (trip rỗng hoặc status = 'cancelled')
      if (!trip || trip.status === 'cancelled') {
        clearInterval(timer);
        onTripCancelled(trip);
      }
    } catch (err) {
      console.warn('Lỗi kiểm tra trạng thái chuyến hiện tại:', err.message);
    }
  }, intervalMs);

  // Trả về hàm dừng polling khi hoàn thành hoặc hủy chuyến
  return () => clearInterval(timer);
}

// 10. Cập nhật các mốc hành trình chuyến đi
export async function advanceTrip(bookingId, step) {
  let rpcName = '';
  if (step === 'arrived') rpcName = 'mark_arrived';
  else if (step === 'in_progress') rpcName = 'start_trip';
  else if (step === 'completed') rpcName = 'complete_trip';
  else throw new Error('Bước hành trình không hợp lệ');

  const { data: isSuccess, error } = await supabase.rpc(rpcName, {
    p_booking: bookingId,
  });

  if (error) throw error;
  if (!isSuccess) throw new Error(`Không thể chuyển trạng thái sang ${step}`);
  return true;
}

// 11. Tài xế hủy chuyến (khi gặp sự cố xe, khách không đến...)
export async function cancelTripByDriver(bookingId, reason, note = null) {
  const { data, error } = await supabase.rpc('cancel_trip_by_driver', {
    p_booking: bookingId,
    p_reason: reason,
    p_note: note,
  });

  if (error) throw error;
  return data;
}
```

---

## 9. Danh Sách Thiếu Sót & Khuyến Nghị (System Gaps)

1. **Khách chưa xem được thông tin và vị trí tài xế của chuyến mình**:
   - *Đã giải quyết*: Migration `020_trip_driver_view.sql` bổ sung hàm `my_trip_driver(p_booking)` chạy `security definer`, trả thông tin xe, tên, SĐT và GPS khi chuyến ở trạng thái `accepted`, `arrived`, `in_progress`.

2. **Tài xế hủy chuyến**:
   - *Đã giải quyết*: Migration `019_cancellation.sql` bổ sung hàm `cancel_trip_by_driver(p_booking, p_reason, p_note)`. Khi hủy, chuyến quay lại trạng thái `pending` với mốc `requeued_at = now()` và không mời lại chính tài xế đó.

3. **Cần migration bật Realtime (`018_realtime_publication.sql`)**:
   - *Hiện trạng*: Migrations `001–017` chưa cấu hình `ALTER PUBLICATION supabase_realtime ADD TABLE ...`.
   - *Giải pháp*: Cần chạy migration `018_realtime_publication.sql` để kích hoạt Realtime cho `booking_offers` và `bookings`.

4. **Tài xế không có quyền SELECT trực tiếp trên `bookings`**:
   - *Hiện trạng*: RLS `bookings_select_own` chỉ kiểm tra `auth.uid() = user_id`. Nếu gọi `supabase.from('bookings').select(...)`, Supabase sẽ trả về mảng rỗng `[]` (không báo lỗi). Do đó tài xế không nhận được Realtime trên bảng `bookings` và phải định kỳ polling qua RPC `my_current_trip()`.
   - *Khuyến nghị*: App tài xế bắt buộc lấy thông tin qua RPC `my_current_trip()` hoặc `my_active_offers()`, kết hợp `watchCurrentTrip()`.

5. **Chưa có luồng đăng ký tài xế tự phục vụ (Self-onboarding)**:
   - *Hiện trạng*: Quyền INSERT vào bảng `drivers` bị chặn đối với vai trò `authenticated`. Tài xế không thể tự nộp hồ sơ bằng API công khai mà cần Admin kích hoạt thủ công.
   - *Khuyến nghị*: Cần xây dựng quy trình hoặc RPC nộp hồ sơ chờ duyệt (status `'pending'`).

6. **Chưa có cơ chế ví và phân chia doanh thu cho tài xế**:
   - *Hiện trạng*: Migration `014` chỉ trừ ví khách hàng khi hoàn thành chuyến, chưa có cơ chế cộng số dư doanh thu hoặc khấu trừ phí sàn (hoa hồng) vào ví tài xế. Tài xế hiện tại chưa sử dụng bảng `wallets`.

