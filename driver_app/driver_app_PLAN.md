# DrivePlus `driver_app`: Kế hoạch triển khai (bản giao cho Sonnet)

> Người thực thi: đọc hết mục 0 và 1 trước khi viết dòng code nào.
>
> **Cập nhật 28/10/2026 (sau khi triển khai):** kế hoạch này là bản gốc. Những điểm đã đổi:
> - Bỏ hẳn chế độ demo/xem thử, dữ liệu mẫu và tab Thông báo. Ví chỉ còn "Thu nhập" tính từ các chuyến `completed`.
> - Đăng ký tài xế đơn giản như đăng ký khách, thêm số CCCD và loại phương tiện (`motorbike`, `car_4`, `car_7`).
> - SQL nằm ở `supabase/migrations/009` đến `012` (đánh số lại, thêm 009 cho đăng ký). Xem `supabase/README.md`.

## 0. Context

`user_app` là nguồn chuẩn (backend Supabase + quy ước code). `driver_app` hiện có nhiều màn hình, nhưng được viết cho **một schema khác**:

- Cột: `drivers.user_id`, `latitude/longitude`, `fare_amount`, `pickup_latitude`, `destination_*`.
- Status: `driver_en_route`, `at_center`, `returning_vehicle`.
- Service: `passenger/hourly/inspection/maintenance`.
- Hạ tầng: `react-native-maps`, bucket `booking-proofs`.

Các migration trong `driver_app/supabase/migrations/` dùng `create table if not exists`. Chạy lên DB thật của user_app thì chúng không tạo được gì, và mọi RPC/query đều lỗi.

Mục tiêu: đưa `driver_app` về **cùng schema, cùng design language và cùng luồng trạng thái** với `user_app`, rồi xây luồng Radar → Nhận cuốc → Đón → Bàn giao → Hoàn thành, chống race condition.

Quyết định đã chốt (28/10/2026):
1. Theo schema user_app: status **viết thường**, thêm `arrived`, bảng `booking_offers` riêng, mọi ghi trạng thái qua RPC `security definer`. Kiến trúc này thay cho giả định cũ (OFFERED/ACCEPTED viết hoa, `target_driver_id`).
2. Nâng `driver_app` lên **Expo SDK 58 / RN 0.88**, khớp version với user_app.
3. Tính năng chưa có backend (eKYC ~25 cột, ví/rút tiền, chiết khấu 30%, bảo dưỡng/đăng kiểm, thông báo, Face ID) **giữ UI nhưng chuyển sang dữ liệu demo**, ghi chú rõ trong `src/data/`.

### Ràng buộc bắt buộc
- **Không sửa bất kỳ file nào trong `user_app/`.** SQL đề xuất đặt ở `driver_app/supabase/migrations/`. Chủ backend sẽ review, copy sang `user_app/supabase/migrations/` và tự chạy trong SQL Editor.
- **Hỏi trước khi cài/gỡ package** (nêu tên, version, lý do). Pin version chính xác theo `user_app/package.json`.
- Service trả `{ data, error }`, không throw (theo [bookingService.js](user_app/src/services/bookingService.js)). UI không gọi Supabase trực tiếp.
- Screen mới là cặp `X.js` + `X.styles.js` với `export const styles = StyleSheet.create(...)`.
- Không Redux, không Tamagui, không Expo Router, không xstate. State machine dùng `useReducer` + reducer thuần.
- `useEffect` phải có deps đúng và cleanup (cờ `cancelled`, `removeChannel`, `remove()` subscription).
- Text UI tiếng Việt, lỗi thân thiện. Không in key, không dùng `service_role`.
- Làm từng bước nhỏ: hết mỗi bước báo file đã sửa và cách test, rồi chờ xác nhận mới sang bước sau.

---

## 1. Hợp đồng dữ liệu chung (nguồn sự thật cho cả hai app)

### 1.1 `bookings.status` (viết thường)

| status | Ai chuyển | Nhãn bên user_app ([ActivityScreen.js:29-36](user_app/src/screens/ActivityScreen.js#L29-L36)) | Nhãn driver_app |
|---|---|---|---|
| `pending` | khách tạo; tài xế hủy thì quay về đây | Chờ xác nhận | (không hiển thị, chỉ có offer) |
| `accepted` | `accept_offer` | Đã nhận | Đang đến điểm đón |
| `arrived` (mới) | `advance_booking` | **chưa có** → user_app hiện fallback badge "Chờ xác nhận" | Đã đến điểm đón |
| `in_progress` | `advance_booking` | Đang thực hiện | Đang chở khách / Đang lái xe hộ |
| `completed` | `advance_booking` | Hoàn thành | Hoàn thành |
| `cancelled` | khách (khi `pending`) | Đã hủy | Khách đã hủy |

Chuyển hợp lệ (server whitelist): `accepted→arrived`, `arrived→in_progress`, `in_progress→completed`. Tài xế hủy: `accepted|arrived → pending` (RPC riêng). Không được hủy khi `in_progress`.

### 1.2 `service_type` mapping (đổi toàn bộ driver_app)

| user_app (DB) | driver_app cũ | Ghi chú |
|---|---|---|
| `car` | `passenger` | khớp số chỗ theo `car_type` |
| `hire_driver` | `hourly` | **bắt buộc bàn giao ảnh** (lái xe của khách) |
| `airport` | `airport` | khớp số chỗ, `details.flight_number`… |
| (không có) | `inspection`, `maintenance` | chỉ còn demo |

### 1.3 Cột đổi tên trong code driver_app
`drivers.user_id` → `drivers.id` (= `profiles.id` = `auth.uid()`) · `latitude/longitude` → `lat/lng` · `pickup_latitude/longitude` → `pickup_lat/lng` · `destination_*` → `dropoff_*` · `fare_amount` → `estimated_price` · `drivers.status`: `pending|approved|suspended` (không còn `pending_approval/rejected`). `drivers` chỉ được update `is_online, lat, lng`; `location_updated_at` do trigger tự set, **không ghi từ client**.

### 1.4 Realtime & channel names
- Offer cho tài xế: `postgres_changes` trên `booking_offers`, filter `driver_id=eq.<uid>`, event `INSERT` + `UPDATE`. Channel name `driver_offers_<uid>`.
- Chuyến đang chạy: `postgres_changes` `UPDATE` trên `bookings`, filter `id=eq.<bookingId>`. Channel name `booking_<bookingId>`.
- Vị trí tài xế cho khách: **Broadcast**, channel `driver_tracking_<bookingId>`, event `location_update`, payload `{ lat, lng, heading, speed, ts }`. Không ghi DB. Đề xuất dùng private channel (RLS trên `realtime.messages`).

### 1.5 Việc bên user_app cần làm (chuyển cho chủ backend, KHÔNG tự sửa)
1. Thêm `arrived: { label: 'Tài xế đã đến', ... }` vào `STATUS` trong `ActivityScreen.js`.
2. Subscribe `booking_<id>` + `driver_tracking_<id>` để hiển thị trạng thái và vị trí live.
3. RPC `get_my_booking_driver(booking_id)` để khách xem tên/SĐT/biển số tài xế (đã có trong proposal 010).
4. Chính sách khách hủy khi `accepted/arrived` (mục "Khách hủy" trong user_app CLAUDE.md, thuộc 011).

---

## 2. Design system: "Velocity Blue"

Kết quả khảo sát: user_app **không có token màu nào**. Mọi hex đều hard-code trong `*.styles.js`, và có 3 màu xanh dùng lẫn: `#0047FF` (mọi CTA đặt xe, Hire/Airport), `#2563EB` (tab active, link, BookingCar, map route), `#1D4ED8` (nút auth/Profile). Font là system font, không load custom font. Neutral chủ đạo là họ Tailwind slate.

Quy ước cho driver_app: gom lại thành token, giá trị lấy đúng từ user_app.

```js
// src/theme/colors.js
velocityBlue: '#0047FF',     // CTA chính, = submitButton của BookingCarScreen.styles.js
blue600: '#2563EB',          // tab active, link, route trên map, marker điểm đón
blue700: '#1D4ED8',          // nút auth (Login/Register), giữ cho đồng bộ màn auth
blue50: '#EFF6FF', blue100: '#DBEAFE', blue200: '#BFDBFE', blue800: '#1E40AF',
slate900: '#0F172A', slate800: '#1E293B', slate700: '#334155', slate600: '#475569',
slate500: '#64748B', slate400: '#94A3B8', slate300: '#CBD5E1', slate200: '#E2E8F0',
slate100: '#F1F5F9', slate50: '#F8FAFC', white: '#FFFFFF',
success: '#16A34A', successBg: '#DCFCE7',
warning: '#D97706', warningBg: '#FEF3C7', amber: '#F59E0B',
danger: '#DC2626', dangerBg: '#FEE2E2',
violet: '#7C3AED', violetBg: '#EDE9FE',
orange: '#EA580C',           // marker điểm đến
overlay: 'rgba(0,0,0,0.4)',
```
- `typography.js`: `title 22/bold`, `header 20/700`, `section 18/700`, `cardTitle 15/700`, `body 14/500`, `caption 12`, `micro 11/600 letterSpacing 0.5`, `price 20/800`, `cta 16/700`. Không set `fontFamily`; bỏ `Platform.select` fontFamily đang có ở DriverHomeScreen.
- `layout.js`: `radius { sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 }`, `spacing { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 }`, `screenPadding: 16`.
- `shadows.js`: các preset `cardSoft`, `card`, `floating`, `chip`, `authCard`, giá trị copy từ báo cáo (ví dụ `cardSoft = { shadowColor:'#000', shadowOffset:{width:0,height:1}, shadowOpacity:0.05, shadowRadius:2, elevation:2 }`).
- `src/theme/index.js` re-export tất cả. **Xóa** `src/constants/driverTheme.js` sau khi đã thay hết import (làm trong commit riêng). `primaryDark #1E40AF` cũ đổi thành `blue800`.

Nút "Nhận cuốc" giữ đúng hình dạng nút "Đặt xe ngay" (`radius 12, paddingVertical 14, text 16/700 white`, footer `borderTop #F1F5F9`) nhưng nền `success #16A34A`. Nút "Bỏ qua" dùng variant outline (`white`, border `slate200`, text `slate600`).

---

## Phase 0: Nâng SDK & chuẩn bị môi trường

Tham khảo: `user_app/package.json`, `user_app/.npmrc`, `user_app/app.json`, `user_app/CLAUDE.md` mục 5.

1. **Hỏi chủ dự án trước**, liệt kê:
   - Nâng `expo ~58.0.20`, `react-native 0.88.0`, `react 19.3.0`, `react-native-reanimated 4.7.1`, `react-native-worklets 0.13.0`, `react-native-gesture-handler ~3.3.0`, `react-native-safe-area-context ~5.10.1`, `react-native-screens ~4.30.0`, `react-native-svg 15.16.0`, toàn bộ `expo-*` lên `~58.x` bằng `npx expo install --fix`.
   - Thêm `react-native-webview 14.0.1` (GoongMap) và `react-native-url-polyfill` (bản giống user_app).
   - Thêm `expo-image-manipulator` (nén ảnh bàn giao) và `expo-file-system` (đọc ảnh ra ArrayBuffer để upload).
   - Thêm `expo-dev-client`: background location không chạy trên Expo Go.
   - Gỡ `react-native-maps` (chỉ gỡ sau Phase 1, khi `DriverMap` đã chuyển sang Goong).
2. Copy `.npmrc` (`legacy-peer-deps=true`). Thêm script `start` có `EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1` nếu Expo báo lỗi expo-router giống user_app.
3. `app.json`:
   - Thêm `ios.bundleIdentifier` và `android.package` (cần cho dev build).
   - Dịch permission string của `expo-location` / `expo-image-picker` sang tiếng Việt.
   - Giữ các cờ background location (`isIosBackgroundLocationEnabled`, `isAndroidBackgroundLocationEnabled`, `isAndroidForegroundServiceEnabled`).
   - Đổi `web.output: "single"` nếu đang khác.
4. Cập nhật `driver_app/CLAUDE.md` và `AGENTS.md`: thay link docs v57 bằng v58, dẫn sang file plan này.
5. Chuyển `driver_app/supabase/migrations/*` sang `driver_app/supabase/_legacy_do_not_run/`, kèm `README.md` một dòng giải thích lý do (schema cũ, không chạy). Đây là thao tác đổi chỗ, đảo ngược được.

Xong khi: `npx expo-doctor` không còn lỗi và app mở được màn Login trên dev build / Expo Go SDK 58.

---

## Phase 1: Design system & component dùng chung

| File tạo trong driver_app | Bắt chước từ user_app | Ghi chú |
|---|---|---|
| `src/theme/{colors,typography,layout,shadows,index}.js` | thống kê hex ở `src/screens/*.styles.js` | mục 2 |
| `src/components/ui/PrimaryButton.js` | `submitButton` ở [BookingCarScreen.styles.js:237-254](user_app/src/screens/BookingCarScreen.styles.js#L237-L254), bản có icon ở `AirportRideScreen.styles.js:386-394` | props `title, onPress, variant ('primary'\|'success'\|'danger'\|'outline'), loading, disabled, icon`. `activeOpacity 0.85`. Disabled thì `opacity 0.65` (lấy từ `MaintenanceConfirmScreen.styles.js:62`, vì nút đặt xe của user_app không có style disabled). Có `accessibilityRole="button"` và `accessibilityState={{ disabled, busy: loading }}` |
| `src/components/ui/FooterBar.js` | `footer` trong BookingCarScreen.styles.js | bọc CTA ở đáy màn |
| `src/components/ui/AppInput.js` | `inputContainer/label/input` ở [LoginScreen.styles.js:66-90](user_app/src/screens/LoginScreen.styles.js#L66-L90) | icon Ionicons 20 `#9CA3AF`, cao 50, radius 12 |
| `src/components/ui/Card.js` | card ở `ActivityScreen.styles.js:33-53` | radius 16, padding 16, border `#E5E7EB` |
| `src/components/ui/StatusBadge.js` | badge + `STATUS` ở `ActivityScreen.js:29-36` | đọc map từ `src/constants/bookingStatus.js` |
| `src/components/ui/ScreenHeader.js` | header booking (cao 48-52, `arrow-back` 24 `#1E293B`, title giữa, ô trống 36 bên phải) | |
| `src/components/GoongMap.js` | **copy** [GoongMap.js](user_app/src/components/GoongMap.js), rồi mở rộng | xem dưới |
| `src/constants/bookingStatus.js` | `STATUS` của ActivityScreen + mục 1.1 | `BOOKING_STATUS` (hằng số), `STATUS_UI` (label/color/bg), `SERVICE_LABEL` (`car: 'Đặt xe'`, `hire_driver: 'Thuê tài xế'`, `airport: 'Xe sân bay'`), thay các bản `SERVICE_TONES/SERVICE_LABELS` đang bị nhân bản ở Home/JobDetail/RideRequestModal/Wallet |

Mở rộng GoongMap (không đụng file gốc trong user_app):
- Thêm prop `driver` ({lat,lng,heading}) và hàm `window.updateDriver(d)` trong HTML, chỉ `setLngLat` cho marker tài xế (màu `velocityBlue`).
- **Không** gọi `fitBounds` mỗi tick GPS. Chỉ fit khi `pickup/destination/routeLine` đổi. Gửi vị trí tài xế bằng một `useEffect` riêng chỉ phụ thuộc `driver?.lat, driver?.lng`, để WebView không bị gửi lại toàn bộ dữ liệu.
- Thêm placeholder "Đang tải bản đồ…" cho tới `onLoadEnd` (vấn đề ghi ở user_app CLAUDE.md mục 8).
- `DriverMap.native.js` dùng `GoongMap`. `DriverMap.web.js` giữ minh họa như cũ.

Sau đó áp dụng cho các màn hiện có (mỗi màn một commit):
- Tách inline `StyleSheet` ra `X.styles.js`.
- Thay hex bằng token.
- Đổi `SafeAreaView` từ `react-native` sang `react-native-safe-area-context` (đã cài; user_app vẫn dùng bản deprecated, driver_app làm đúng luôn).
- `LoginScreen.styles.js` / `RegisterScreen.styles.js` hiện đang **không được import**: nối chúng vào màn tương ứng thay cho style inline.

Tab bar `DriverTabs.js`: `tabBarActiveTintColor '#2563EB'`, `tabBarInactiveTintColor '#94A3B8'`, icon filled/outline giống [UserTabs.js:24-35](user_app/src/navigation/UserTabs.js#L24-L35). Bỏ `height 62` tự đặt; dùng default giống user_app. Đưa chuỗi `"DriverTabs"` vào `NavigationName`.

---

## Phase 2: SQL đề xuất (cho chủ backend)

Tạo `driver_app/supabase/migrations/` gồm 3 file và một `README.md` (thứ tự chạy, rollback, việc bên user_app ở mục 1.5). Viết theo phong cách `user_app/supabase/migrations/004_cancel_policies.sql` và `007_drivers.sql`: luôn bật RLS, `revoke` rồi `grant` theo cột, function `security definer set search_path = public`. Tái sử dụng ý tưởng `driver_distance_km`, cũng như cách kiểm tra `storage.objects` trong `submit_vehicle_pickup_checklist`, từ `_legacy_do_not_run/20261014000000_driver_app.sql`.

### `009_booking_offers.sql`: lời mời & điều phối
- `alter table bookings`:
  - Thêm cột `accepted_at, arrived_at, started_at, completed_at timestamptz`.
  - Thay CHECK status thành `('pending','accepted','arrived','in_progress','completed','cancelled')`.
- Bảng `booking_offers`:
  - Cột khóa và trạng thái: `id uuid pk`, `booking_id → bookings`, `driver_id → auth.users`, `status ('pending','accepted','declined','expired','cancelled')`, `score numeric`, `expires_at timestamptz not null`, `created_at default now()`, `responded_at`.
  - Snapshot hiển thị (`service_type, car_type, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng, distance_km, estimated_price, scheduled_at`). Lý do: tài xế xem được offer **mà không cần quyền đọc `bookings` hay SĐT khách** trước khi nhận.
- Ràng buộc chống race ở tầng DB:
  - `unique (booking_id, driver_id)`: mỗi tài xế chỉ được mời một lần cho mỗi chuyến, nên tự động loại người đã bỏ qua hoặc đã hủy.
  - `create unique index ... on booking_offers(booking_id) where status = 'pending'`: mỗi chuyến chỉ có một lời mời đang mở.
  - `create unique index ... on booking_offers(driver_id) where status = 'pending'`: mỗi tài xế chỉ có một lời mời đang mở.
  - `create unique index ... on bookings(driver_id) where status in ('accepted','arrived','in_progress')`: mỗi tài xế chỉ có một chuyến đang chạy.
- `dispatch_booking(p_booking_id)` (security definer, nội bộ, `revoke execute from public, anon, authenticated`):
  - Chọn ứng viên: tài xế `approved`, `is_online`, `location_updated_at > now() - interval '2 minutes'`, không có chuyến active, không có offer pending, chưa từng được mời cho chuyến này, cách điểm đón ≤ 5 km.
  - Khớp xe: với `car/airport`, `vehicle_seats` phải khớp `car_type` (`4seats→4`, `7seats→7`, `16seats→16`, `luxury→4`). `hire_driver` không cần khớp.
  - Điểm = `0.6 * (1 - d/5) + 0.4 * (avg_rating_10/5)`. Chưa có rating thì dùng 4.5. Dưới 20 chuyến hoàn thành thì nhân 1.2.
  - Lock bằng `for update of drivers skip locked`, insert offer với `expires_at = now() + interval '15 seconds'`. Nếu dính `unique_violation` thì thử ứng viên kế tiếp.
  - Dừng sau 5 lượt mời. Booking giữ `pending` (chủ backend quyết định có thêm cờ "không tìm được tài xế" không).
- Trigger `after insert on bookings`: chuyến `pending` có `scheduled_at <= now() + 1h` thì gọi `dispatch_booking`.
- `pg_cron` (chủ backend bật extension):
  - `expire_offers()` mỗi 10 giây: `update ... set status='expired' where status='pending' and expires_at < now() returning booking_id`, rồi gọi `dispatch_booking` cho từng chuyến.
  - `dispatch_due_bookings()` mỗi phút, cho chuyến hẹn trước.
- RPC cho client (grant execute cho `authenticated`):
  - `accept_offer(p_offer_id) returns bookings`:
    ```sql
    -- 1. khóa offer của chính mình
    select * into v_offer from booking_offers
     where id = p_offer_id and driver_id = auth.uid() for update;
    if v_offer is null or v_offer.status <> 'pending' or v_offer.expires_at <= now()
      then raise exception 'OFFER_UNAVAILABLE'; end if;
    -- 2. compare-and-set trên booking (atomic)
    update bookings set status='accepted', driver_id=auth.uid(), accepted_at=now()
     where id = v_offer.booking_id and status='pending' and driver_id is null
     returning * into v_booking;
    if not found then
      update booking_offers set status='cancelled', responded_at=now() where id=p_offer_id;
      raise exception 'BOOKING_TAKEN';
    end if;
    update booking_offers set status='accepted', responded_at=now() where id=p_offer_id;
    return v_booking;
    ```
    Index active-ride ở trên chặn thêm trường hợp tài xế nhận 2 chuyến cùng lúc (`unique_violation` thì báo `DRIVER_BUSY`). Ngoài ra kiểm tra tài xế còn `approved` và `is_online`.
  - `decline_offer(p_offer_id)`: chỉ khi `pending` và đúng chủ, set `declined`, rồi gọi `dispatch_booking` ngay.
- RLS `booking_offers`: chỉ có `select` với `driver_id = auth.uid()`; ghi chỉ qua RPC.
- Trigger khi `bookings.status` chuyển sang `cancelled`: các offer `pending` của chuyến đó thành `cancelled`, để tài xế thấy modal đóng realtime.
- `alter publication supabase_realtime add table public.booking_offers, public.bookings;`

### `010_ride_lifecycle.sql`: vòng đời chuyến, bàn giao, tracking
- RLS `bookings_select_assigned_driver`: `using (driver_id = auth.uid())`. Không mở quyền update; mọi ghi đều qua RPC.
- `advance_booking(p_booking_id, p_next_status) returns bookings`:
  - Tính `v_prev` từ whitelist ở mục 1.1, rồi chạy `update ... set status = p_next_status, <mốc thời gian> = now() where id = p_booking_id and driver_id = auth.uid() and status = v_prev returning *`. Nếu không có dòng nào thì `raise 'STATE_CONFLICT'` (đây là optimistic concurrency).
  - Với `hire_driver`: chuyển `arrived→in_progress` cần có `booking_handovers(phase='pickup')`; chuyển `in_progress→completed` cần có `phase='return'`.
- Bảng `booking_handovers`:
  - Cột `booking_id`, `phase ('pickup','return')`, `photo_paths text[] check (cardinality(photo_paths) = 4)`, `checklist jsonb` (dạng `{ paint_scratch, fuel_level_percent, note }`), `created_by default auth.uid()`, `created_at`. Khóa chính `(booking_id, phase)`.
  - RLS select cho tài xế được gán và khách sở hữu chuyến.
- `submit_handover(p_booking_id, p_phase, p_paths, p_checklist)`:
  - Kiểm tra tài xế được gán chuyến, status hợp lệ (`pickup` khi `arrived`, `return` khi `in_progress`), đúng 4 path khác nhau dạng `<bookingId>/<uid>/<phase>-<front|rear|left|right>-<ts>.jpg`, và từng object có tồn tại trong `storage.objects`.
  - Dùng `insert ... on conflict (booking_id, phase) do update` để retry được an toàn.
- Storage bucket private `booking-proofs` (giới hạn 5 MB, chỉ `image/jpeg`):
  - `insert`: `(storage.foldername(name))[1]` là booking mà tài xế được gán và đang `arrived|in_progress`, và `[2] = auth.uid()::text`.
  - `select`: tài xế được gán hoặc khách sở hữu chuyến.
- `get_booking_contact(p_booking_id)`: trả `full_name, phone` của khách, chỉ khi tài xế được gán và chuyến `accepted|arrived|in_progress`.
- `get_my_booking_driver(p_booking_id)` (cho user_app): trả tên, SĐT, biển số, xe của tài xế; chỉ khách sở hữu chuyến gọi được.
- Realtime Authorization: policy trên `realtime.messages` cho topic `driver_tracking_<bookingId>`. `insert` cho tài xế được gán, `select` cho khách và tài xế.

### `011_driver_cancellation.sql`
- Bảng `booking_cancellations`: `id`, `booking_id`, `driver_id`, `reason ('customer_no_show','vehicle_issue','safety','other')`, `is_excused bool`, `created_at`.
- `driver_cancel_booking(p_booking_id, p_reason)`:
  - Chỉ cho phép khi `accepted|arrived`, đúng tài xế được gán.
  - `is_excused` khi hủy trong 2 phút đầu sau `accepted_at`; hoặc `customer_no_show` khi `arrived_at <= now() - 5 phút`; hoặc `vehicle_issue`/`safety`.
  - Đưa booking về `pending`, `driver_id = null`, xóa các mốc thời gian, rồi gọi `dispatch_booking` (ràng buộc unique ở 009 tự loại tài xế vừa hủy).
- (Không làm trong driver_app) Tỷ lệ hủy tính trên 10 chuyến và phí hủy của khách: để Admin/backend.

---

## Phase 3: Nối lại tầng dữ liệu theo schema user_app

| File driver_app | Tham khảo user_app | Việc cần làm |
|---|---|---|
| `src/services/supabaseClient.js` | [supabaseClient.js](user_app/src/services/supabaseClient.js) | Copy cấu trúc: `import 'react-native-url-polyfill/auto'`, `supabase` (null khi thiếu env), `isSupabaseConfigured`, `getSupabaseUnavailableError`, listener `AppState` start/stopAutoRefresh. Giữ `getSupabaseClient()` làm shim để code cũ không vỡ trong lúc chuyển |
| `src/services/authService.js` (mới) | [authService.js](user_app/src/services/authService.js) | `signInWithPassword`, `signUpWithEmail`, `signOut`, `getMyProfile`. Thêm `getMyDriverRecord()`: `drivers.select('id,status,is_online,vehicle_plate,vehicle_make,vehicle_model,vehicle_seats,license_class').eq('id', uid).maybeSingle()` |
| `src/context/AuthContext.js` | [AuthContext.js](user_app/src/context/AuthContext.js) | Role đọc từ `profiles.role` (bỏ `app_metadata.role \|\| 'driver'`). `role !== 'driver'` thì báo "Tài khoản không phải tài xế" và đăng xuất. Không có dòng `drivers` thì vào màn "Hồ sơ đang chờ duyệt". `status === 'suspended'` thì báo khóa. Giữ biometric gate, nhưng xử lý `SIGNED_IN` qua `applySession` có `setTimeout(…, 0)` như user_app. **Không** gọi `login('user')` kiểu mock: đây là race đã thấy ở LoginScreen của user_app |
| `src/services/driverApi.js` | `bookingService.js` (style `{data,error}`) | `setOnline(isOnline, coords)` chỉ update `is_online, lat, lng` với `.eq('id', uid)`. Xóa các hàm ghi cột không tồn tại; chuyển `updateActiveServices`, `saveRegistrationAssets`, `setDriverAvatar` sang demo |
| `src/services/offerApi.js` (mới) | — | `getMyPendingOffer()` (offer `pending`, `expires_at > now()`), `acceptOffer(id)` → `rpc('accept_offer')`, `declineOffer(id)`, `subscribeToMyOffers(driverId, { onOffer, onOfferUpdate, onStatus })` trả về hàm `unsubscribe` |
| `src/services/bookingApi.js` | `bookingService.js` | `getMyActiveBooking()` (status `accepted\|arrived\|in_progress`, `driver_id = uid`), `getBooking(id)`, `advanceBooking(id, next)`, `cancelByDriver(id, reason)`, `getBookingContact(id)`, `subscribeToBooking(id, onChange)`, `getCompletedBookings()` (`status='completed'`). Thêm `normalizeBooking(row)` để UI chỉ dùng một shape duy nhất |
| `src/services/storageApi.js` (mới) | — | Xem Phase 6 |
| `src/services/goongService.js` | **copy nguyên** [goongService.js](user_app/src/services/goongService.js) | `getDirections` để vẽ tuyến tới điểm đón và điểm đến. Gọi khi đổi chặng, không gọi mỗi tick GPS |
| `src/services/locationService.js` | **copy** [locationService.js](user_app/src/services/locationService.js) | `getDistanceKm`, `getCurrentCoordinates` |
| `src/utils/pricing.js` | **copy** [pricing.js](user_app/src/utils/pricing.js) | dùng `formatPrice` thay mọi `formatMoney` bị nhân bản |
| `src/utils/helpers.js` | **copy** `validateIdentifier` | `helperPassword.ts` đã giống, giữ nguyên |
| `src/utils/errors.js` (mới) | map lỗi `23505/42501` ở `RatingScreen.js:18-26` | map `OFFER_UNAVAILABLE`, `BOOKING_TAKEN`, `DRIVER_BUSY`, `STATE_CONFLICT`, `42501` sang câu tiếng Việt |
| `src/data/demo*.js` | quy ước `src/data/` của user_app | chuyển `services/demoData.js` sang đây, kèm `walletDemo.js`, `notificationsDemo.js`, `registrationDemo.js`. Đầu file ghi chú "DỮ LIỆU MẪU, chưa có backend". Màn Ví/Thông báo/eKYC hiện banner nhỏ "Dữ liệu minh họa" |

Đăng ký (RegisterScreen): theo memory đã chốt, chỉ `signUp` và lưu thông tin xe vào `user_metadata` (`requested_role: 'driver'`, biển số, loại xe, số GPLX). **Không** insert `drivers`, **không** upload giấy tờ lên bucket không tồn tại. Phần ảnh eKYC giữ UI, nhưng chỉ lưu local (demo).

Xong khi: đăng nhập bằng tài khoản `profiles.role='driver'` có dòng `drivers` approved thì vào DriverTabs; tài khoản `user` thì bị chặn kèm thông báo.

---

## Phase 4: State machine & Radar nhận cuốc

### 4.1 `src/state/rideMachine.js`: reducer thuần, không import React/Supabase

```
OFFLINE ──GO_ONLINE──▶ GOING_ONLINE ──ONLINE_OK──▶ IDLE ◀──────────────┐
   ▲                         └─ONLINE_FAIL─▶ OFFLINE                    │
   └──GO_OFFLINE (chỉ từ IDLE)                                          │
IDLE ──OFFER_IN──▶ OFFERED ──ACCEPT──▶ ACCEPTING ──ACCEPT_OK──▶ ON_TRIP │
                     │  └─DECLINE / OFFER_GONE / TIMEOUT──▶ IDLE        │
                     │               ACCEPTING ──ACCEPT_FAIL──▶ IDLE (+toast)
ON_TRIP{accepted → arrived → [HANDOVER_PICKUP] → in_progress → [HANDOVER_RETURN] → completed}
ON_TRIP ──ADVANCE──▶ ADVANCING ──ADVANCE_OK──▶ ON_TRIP(next) | ──CONFLICT──▶ SYNCING ──SYNC_OK──▶ (theo DB)
ON_TRIP ──BOOKING_CANCELLED / DRIVER_CANCEL_OK──▶ IDLE
ON_TRIP(completed) ──DISMISS_SUMMARY──▶ IDLE ───────────────────────────┘
```
- State shape: `{ phase, offer, booking, error, lastSyncAt }`. `phase` thuộc `OFFLINE|GOING_ONLINE|IDLE|OFFERED|ACCEPTING|ON_TRIP|ADVANCING|SYNCING`.
- Event không hợp lệ ở phase hiện tại thì **bỏ qua** (trả lại state cũ). Ví dụ: `OFFER_IN` khi đang `ON_TRIP` hoặc `ACCEPTING` bị bỏ.
- `OFFER_IN` cùng `offer.id` với offer đang mở thì bỏ qua (dedupe).
- `BOOKING_UPDATE` từ realtime chỉ áp dụng khi `booking.id` khớp và **thứ tự status không lùi** (dùng bảng thứ tự `pending < accepted < arrived < in_progress < completed`). Riêng `cancelled` và `pending` (khi tài xế bị gỡ) luôn kết thúc chuyến.
- Hàm `deriveNextAction(booking)` trả `{ nextStatus, label, requiresHandover }`. Đây là bản thay cho `nextAction` trong JobDetailScreen cũ:
  - `accepted` → "Đã đến điểm đón"
  - `arrived` → `hire_driver`: chụp ảnh bàn giao xe; khác: "Bắt đầu chuyến"
  - `in_progress` → `hire_driver`: chụp ảnh trả xe; khác: "Hoàn thành chuyến"

### 4.2 `src/context/DriverSessionContext.js`: provider bọc `DriverStack`
Giữ `useReducer(rideMachine)`, là nơi **duy nhất** sở hữu channel realtime và watcher GPS (sửa lỗi hiện tại: Home và JobDetail chạy 2 watcher cùng lúc).

Chống race và mất sự kiện:
1. **Chặn bấm 2 lần**: `acceptingRef` / `advancingRef` (`useRef(false)`) chặn gọi RPC lần hai trước khi `setState` kịp render. Nút hiển thị `loading`.
2. **Server là trọng tài**: client không tự quyết ai thắng. `accept_offer` là compare-and-set; lỗi `BOOKING_TAKEN` / `OFFER_UNAVAILABLE` thì đóng modal và toast "Chuyến đã có tài xế khác nhận".
3. **Không đóng modal trước khi RPC xong**. Đây là lỗi hiện có ở `RideRequestModal.handleAccept`: modal gọi `dismiss()` trước `await onAccept`. Modal chỉ đóng khi state rời `ACCEPTING`.
4. **Đồng hồ không lệch**: `durationMs = expires_at - created_at` (cả hai là giờ server). `localDeadline = receivedAt + durationMs - 500`. Không so `expires_at` với `Date.now()` của máy. Countdown hết giờ thì dispatch `TIMEOUT` và gọi `declineOffer` (best-effort; cron phía server vẫn expire).
5. **Bù sự kiện bị lỡ**: Realtime không đảm bảo giao hàng. Mỗi khi channel báo `SUBSCRIBED` (kể cả reconnect) và mỗi khi `AppState` chuyển `active`, gọi `reconcile()`: `getMyActiveBooking()`, nếu có thì `ON_TRIP`; nếu không thì `getMyPendingOffer()`, nếu có thì `OFFERED`, rồi so với state hiện tại.
6. **Channel ổn định**: effect subscribe chỉ phụ thuộc giá trị nguyên thủy `[driverId, isOnline]`, không phụ thuộc cả object `driver`. Lỗi hiện tại ở `DriverHomeScreen.js:207` là channel bị dựng lại mỗi lần `setDriver`. Cleanup bằng `supabase.removeChannel(channel)`.
7. **UPDATE của offer**: `status !== 'pending'` (expired/cancelled/accepted ở nơi khác) thì dispatch `OFFER_GONE` nếu đang mở đúng offer đó.
8. **Khôi phục khi mở lại app**: khi provider mount, `reconcile()` chạy trước khi hiện UI Radar.

### 4.3 UI
| File | Tham khảo | Nội dung |
|---|---|---|
| `src/components/driver/RideRequestModal.js` (+ `.styles.js` nếu tách thành screen) | bottom-sheet modal (radius 20 top, overlay `rgba(0,0,0,0.4)`) ở BookingCarScreen; card chọn xe `borderWidth 1.5` | Hiển thị `SERVICE_LABEL`, giá `formatPrice(estimated_price)`, khoảng cách tới điểm đón (dùng `getDistanceKm` với vị trí hiện tại), địa chỉ đón và đến. Thanh countdown dùng **reanimated** `withTiming(0, { duration: remainingMs })` chạy trên UI thread (không `setInterval` render lại mỗi giây; số giây chỉ cập nhật 1 lần/giây qua `useEffect`). Nút `PrimaryButton variant="success"` "Nhận cuốc" và `variant="outline"` "Bỏ qua". Rung nhẹ khi offer tới: đề xuất `expo-haptics`, **hỏi trước khi cài** |
| `src/screens/DriverHomeScreen.js` + `.styles.js` | Header/Greeting của user_app | Toggle online (optimistic, rollback khi lỗi, như hiện tại). Trạng thái Radar ("Đang tìm cuốc…" với pulse reanimated) khi `IDLE`. Không còn subscribe trực tiếp; đọc từ `useDriverSession()`. Danh sách "dịch vụ đang bật" chuyển thành demo |

Xong khi: tạo 1 booking `car` từ user_app gần vị trí tài xế thì modal hiện trong khoảng 1-2 s; hai tài xế cùng bấm "Nhận cuốc" thì chỉ một người vào `ON_TRIP`, người kia thấy toast.

---

## Phase 5: Định vị GPS nền & phát vị trí

Tham khảo: `locationService.js` (xử lý quyền), `useCurrentPickup.js` (cờ `cancelled`), `locationTracking.js` hiện có (giữ cấu trúc `TaskManager.defineTask` ở module scope, import trong `App.js`).

`src/services/locationTracking.js` (viết lại):
- Task `driveplus-driver-location` có hai chế độ, lưu ở AsyncStorage key `driveplus_tracking_mode`:
  - `idle` (online, chưa có chuyến): `Accuracy.Balanced`, `timeInterval 15000`, `distanceInterval 50`.
  - `trip` (có chuyến): `Accuracy.High`, `timeInterval 5000`, `distanceInterval 10`.
  - Đổi chế độ bằng `stopLocationUpdatesAsync` rồi `startLocationUpdatesAsync` với option mới. Hàm `setTrackingMode(mode, bookingId)` do `DriverSessionContext` gọi khi phase đổi.
- Mỗi tick:
  1. Đọc `driverId`/`bookingId` từ cache module + AsyncStorage (key `driveplus_tracking_ctx`), **không** `select drivers` mỗi tick. Làm vậy bỏ được 2 round-trip so với code cũ.
  2. Ghi DB `drivers.lat/lng` **có throttle**: chỉ khi ≥ 30 s từ lần ghi trước hoặc đã di chuyển > 100 m. Đây là dữ liệu cho điều phối.
  3. Khi `mode === 'trip'`: gửi Broadcast `driver_tracking_<bookingId>` / `location_update` với `{ lat, lng, heading, speed, ts }`. Trong task nền dùng gửi qua HTTP (`channel.httpSend` hoặc REST `/realtime/v1/api/broadcast`), không giữ websocket. **Kiểm chứng API này trong docs supabase-js 2.117 trước khi viết**. Khi app ở foreground, `DriverSessionContext` có thể dùng channel đã subscribe.
  4. Lỗi mạng: bỏ qua tick đó, không retry dồn.
- `startDriverLocationTracking()`: xin quyền foreground rồi background. Bị từ chối background thì **fallback** sang `watchPositionAsync` foreground (Expo Go cũng chạy được) và báo "Ứng dụng chỉ cập nhật vị trí khi đang mở".
- Offline thì `stopLocationUpdatesAsync` (có guard `hasStartedLocationUpdatesAsync`) và xóa context trong AsyncStorage.
- `src/hooks/useDriverLocation.js`: chỉ đọc vị trí cho UI (map, khoảng cách), lấy từ context. Không tự tạo watcher.

Xong khi (trên dev build): khóa màn hình 1 phút trong chuyến thì khách (hoặc script subscribe thử) vẫn nhận `location_update` khoảng mỗi 5 s; `drivers.location_updated_at` đổi khoảng mỗi 30 s.

---

## Phase 6: Chuyến đang chạy & bàn giao ảnh

### 6.1 `src/screens/ActiveRideScreen.js` + `.styles.js`
Thay `JobDetailScreen`; giữ route name `JobDetail` để không vỡ navigation.

- Bố cục giống BookingCarScreen: `GoongMap` cố định khoảng 38% chiều cao trên cùng, sheet nội dung `marginTop: -20` với radius 20 phía trên, `FooterBar` ở đáy.
- Map:
  - Marker tài xế lấy từ `useDriverLocation`.
  - Tuyến `getDirections(driver → pickup)` khi `accepted`, và `getDirections(pickup → dropoff)` khi `in_progress`.
  - Chỉ gọi lại khi đổi chặng (theo user_app CLAUDE.md quy tắc 19, tiết kiệm request Goong).
- Thông tin khách:
  - Gọi `getBookingContact` một lần sau khi accept, hiển thị nút Gọi / Nhắn (`tel:` / `sms:` như code cũ).
  - `details` theo service: `flight_number` cho `airport`; `support.{alcohol,children,pregnant}` cho `hire_driver`.
- Nút hành động là `SwipeActionButton`. Viết lại bằng `react-native-gesture-handler` (`Gesture.Pan`) + reanimated, ngưỡng hoàn thành 68% như cũ. Giữ fallback bấm thường cho accessibility.
  - Gọi `advance(next)` qua context. Context lo `advancingRef` và map lỗi `STATE_CONFLICT` sang `SYNCING`, `reconcile()`.
- Hủy chuyến: tài xế bấm "Hủy chuyến" để mở sheet chọn lý do (mục 011), chỉ hiện khi `accepted|arrived`. Có dòng nhắc "Hủy không lý do hợp lệ sẽ tính vào tỷ lệ hủy".
- Realtime `booking_<id>`: khách hủy (`cancelled`) thì Alert "Khách đã hủy chuyến", rồi về Home.

### 6.2 Bàn giao ảnh: `src/components/driver/HandoverModal.js` + `src/state/handoverReducer.js`
Thay `VehicleChecklistModal`.

- Gồm 4 ô ảnh `front | rear | left | right`, checklist `paint_scratch` (bool), `fuel_level_percent` (`0, 25, 50, 75, 100`) và ghi chú.
- Mỗi ảnh có state machine riêng: `empty → compressing → uploading → uploaded | failed`. Ảnh `failed` có nút "Thử lại" và chỉ upload lại ảnh đó.
  - Ảnh mới chụp thay cho ảnh đang `uploading` thì kết quả cũ bị bỏ qua (so `attemptId`).
- Pipeline mỗi ảnh nằm trong `src/services/storageApi.js` (`uploadHandoverPhoto`):
  1. `ImagePicker.launchCameraAsync({ quality: 1 })`. Không cho chọn ảnh từ thư viện trên native, để chống dùng ảnh cũ.
  2. `ImageManipulator`: resize rộng 1280, `compress 0.7`, JPEG.
  3. Đọc thành `ArrayBuffer` bằng `expo-file-system` (`new File(uri).arrayBuffer()`; kiểm chứng API SDK 58). **Không** dùng `fetch(uri).blob()` như code cũ, vì cách này có thể ra file 0 byte trên RN.
  4. Upload lên `booking-proofs/<bookingId>/<uid>/<phase>-<angle>-<Date.now()>.jpg` với `contentType: 'image/jpeg'`, `upsert: false`.
  5. Trả `{ data: { path }, error }`.
- Upload song song tối đa 2 ảnh một lúc (giới hạn đồng thời đơn giản bằng hàng đợi).
- Nút "Xác nhận bàn giao" chỉ bật khi đủ 4 ảnh `uploaded`. Gọi `rpc('submit_handover', …)`; server tự kiểm tra object tồn tại. Thành công thì `advance('in_progress')` (pickup) hoặc `advance('completed')` (return).
- Modal bị đóng giữa chừng thì giữ state trong context theo `bookingId + phase`, mở lại không mất ảnh đã upload.
- Ảnh path cũ bị bỏ (chụp lại) có thể để rác trong bucket; ghi chú cho chủ backend dọn bằng cron nếu cần.

---

## Phase 7: Hoàn tất, thu nhập, đánh giá, dọn dẹp

- `TripSummarySheet` (component): khi `completed`, hiện tổng tiền `formatPrice(estimated_price)`, quãng đường và thời gian (từ `started_at` đến `completed_at`). Có dòng "Chiết khấu nền tảng (minh họa)" lấy từ `src/data/` (vì chưa có cột). Nút "Về trang chính" dispatch `DISMISS_SUMMARY`.
- `WalletScreen`:
  - Thu nhập thật: `getCompletedBookings()`, tổng `estimated_price` theo ngày/tuần, mốc thời gian là `completed_at ?? updated_at`. Biểu đồ 7 ngày giữ như cũ.
  - Số dư, rút tiền, giao dịch: demo, có banner. Style theo [WalletScreen.styles.js](user_app/src/screens/WalletScreen.styles.js) (balance card `#2563EB`, radius 16).
- Rating:
  - `booking_ratings` đã có. Tài xế đọc được rating về mình (policy select `auth.uid() in (user_id, driver_id)`).
  - Hiển thị điểm trung bình 10 chuyến gần nhất ở Profile (default 4.5 nếu chưa có), giống công thức điều phối.
  - Tài xế đánh giá khách: chưa có schema, nên bỏ qua hoặc để demo.
- `NotificationScreen`, `SupportScreen`, `ServiceDetailModal`: dữ liệu từ `src/data/`, áp style mới.
- Dọn (mỗi mục một commit, kiểm tra import trước khi xóa):
  - Gỡ `react-native-maps` và xóa `constants/driverTheme.js`.
  - Xóa `services/demoData.js` cũ sau khi đã chuyển sang `src/data/`.
  - Xóa route `ForgotPassword`/`SignInWithOtp` không được đăng ký, hoặc đăng ký màn placeholder.
- Cập nhật `driver_app/README.md`: SDK 58, `.env` (cùng key với user_app, gửi riêng), cách làm dev build cho background location, thứ tự chạy SQL proposals.

---

## 3. Bảng tái sử dụng nhanh (user_app → driver_app)

| Copy nguyên | Copy rồi chỉnh | Chỉ bắt chước style |
|---|---|---|
| `services/goongService.js` | `services/supabaseClient.js` (thêm shim) | `BookingCarScreen.styles.js` (header, footer, sheet, CTA) |
| `services/locationService.js` | `services/authService.js` (thêm `getMyDriverRecord`) | `LoginScreen/RegisterScreen.styles.js` (input, auth card) |
| `utils/pricing.js` (`formatPrice`) | `context/AuthContext.js` (check role driver) | `ActivityScreen.styles.js` (card, badge) |
| `utils/helpers.js`, `utils/helperPassword.ts` | `components/GoongMap.js` (marker tài xế, không fit mỗi tick) | `WalletScreen.styles.js` |
| `.npmrc` | `ActivityScreen.js` `STATUS` → `constants/bookingStatus.js` (+ `arrived`) | `UserTabs.js` (tab bar) |
| | `hooks/useCurrentPickup.js` (mẫu cờ `cancelled`) | `ProfileScreen.styles.js` (`saveBtnDisabled`) |
| | `RatingScreen.js` (map mã lỗi) → `utils/errors.js` | |

Không copy: `Header`/`SideMenu` (gắn với luồng khách), `AddressInput` (không dùng), `src/app/*` (Expo Router cũ), `themed-*`.

---

## 4. Verification

Không có framework test trong cả hai app. Đề xuất `jest-expo` (cùng version SDK 58) chỉ cho reducer thuần; **hỏi trước khi cài**. Nếu không cài thì viết bằng `node --test` cho file thuần JS.

1. **Unit (reducer)** `src/state/__tests__/rideMachine.test.js`:
   - Mọi chuyển hợp lệ.
   - Bỏ qua `OFFER_IN` trùng id hoặc khi đang `ON_TRIP`.
   - `BOOKING_UPDATE` không lùi trạng thái.
   - `CONFLICT` thì vào `SYNCING`.
   - `cancelled` thì về `IDLE`.
   - `deriveNextAction` cho từng `service_type`.
2. **Unit** `handoverReducer`: retry, thay ảnh khi đang upload, nút xác nhận chỉ bật khi đủ 4.
3. **SQL** (chủ backend chạy trên Supabase dev):
   - Hai session tài xế gọi `accept_offer` gần như cùng lúc: đúng 1 thành công, người kia nhận `BOOKING_TAKEN` / `OFFER_UNAVAILABLE`.
   - Gọi `advance_booking` 2 lần liên tiếp: lần 2 trả `STATE_CONFLICT`.
   - `submit_handover` với path giả, không có object: bị từ chối.
   - Tài xế A không select được booking/offer của tài xế B.
4. **End-to-end** (2 máy: user_app và driver_app dev build):
   - Đặt xe ở user_app → offer hiện ở driver_app → Nhận → ActivityScreen bên khách (refresh) hiện "Đã nhận".
   - Đến nơi → Bắt đầu → Hoàn thành → khách đánh giá được.
   - `hire_driver`: không bắt đầu được khi chưa bàn giao 4 ảnh. Ảnh xuất hiện trong bucket và mỗi ảnh nhỏ hơn 500 KB.
   - Khách hủy khi còn offer thì modal tài xế đóng ngay.
   - Kill app tài xế giữa chuyến rồi mở lại: vào thẳng ActiveRide.
   - Tắt mạng 30 s rồi bật lại: `reconcile` đưa state về đúng DB.
5. `npx expo-doctor` sạch; `npm run lint` không lỗi mới; `npx expo export --platform web` build được (web dùng `DriverMap.web.js`).
6. Grep kiểm tra:
   - Không còn `driver_en_route|at_center|returning_vehicle|passenger|hourly|fare_amount|pickup_latitude|user_id', uid` trong `src/` (ngoài `src/data/`).
   - Không còn import `react-native-maps` hay `driverTheme`.
   - `user_app/` không có file nào bị sửa.
