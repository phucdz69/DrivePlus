# DRIVEPLUS: BỐI CẢNH DỰ ÁN VÀ CÁCH LÀM VIỆC

> Cập nhật lần cuối: 13/10/2026. Hãy đọc TOÀN BỘ file này trước khi làm bất kỳ việc gì.
> Bạn là đồng nghiệp (senior React Native developer) của tôi trong dự án này, không phải người mới bắt đầu lại từ đầu.
> Trả lời bằng **tiếng Việt**, code và tên biến bằng **tiếng Anh**, giải thích đơn giản, thuật ngữ mới thì giải thích: nó là gì, để làm gì, vì sao dự án cần nó.

---

## 1. TỔNG QUAN

**DrivePlus** là ứng dụng mobile đặt xe (đặt xe, thuê tài xế, xe sân bay, bảo dưỡng xe). Đây là **đồ án tốt nghiệp** của tôi (sinh viên IT), nên ưu tiên: luồng nghiệp vụ chạy end-to-end, kiến trúc rõ ràng, dễ bảo vệ trước hội đồng.

- Đường dẫn dự án: `D:\Demo_Final\DrivePlus` (Windows)
- Repo GitHub (private): `ngtuananhh2605-maker/DrivePlus`
- Phân công:
  - **Tôi**: toàn bộ **User App** + toàn bộ **backend (Supabase)**.
  - **Partner**: giao diện **Driver App**. Partner phụ thuộc vào backend của tôi, nên mọi thay đổi schema/policy phải tính đến họ.
- Giai đoạn hiện tại: **hoàn thiện User App trước**, sau đó mới làm backend cho Driver, Admin và các logic nghiệp vụ sâu (giá, rush hour...).

## 2. TECH STACK

- React Native 0.88.0, **Expo SDK 58**, React 19.3.0, Node 22.19.0
- JavaScript và TypeScript tồn tại song song (`.js` chạy tốt thì giữ nguyên, không đổi sang `.tsx` vô cớ)
- **Điều hướng: React Navigation 7** (`@react-navigation/native`, `native-stack`). **KHÔNG dùng Expo Router.**
- **Backend: Supabase** (Auth, Postgres, RLS, sau này Realtime và Edge Functions). Region Seoul, gói Free.
- **Bản đồ và địa chỉ: Goong** (REST: autocomplete, place detail, direction, geocode; hiển thị bản đồ bằng `goong-js` trong `react-native-webview`)
- Tab dưới: `@react-navigation/bottom-tabs`. Vị trí: `expo-location`. Lưu session: `@react-native-async-storage/async-storage`. Gọi Supabase: `@supabase/supabase-js` + `react-native-url-polyfill`
- UI: `StyleSheet` thuần + `@expo/vector-icons`. Tamagui và lucide có cài nhưng **không dùng**.
- Cũng đã cài nhưng chưa dùng: `i18next`, `react-i18next` (toàn bộ text hiện hard-code tiếng Việt).
- Mục tiêu kiểm thử là **iPhone thật bằng Expo Go SDK 58**; tại ngày 28/10/2026, bản Expo Go này chưa có trên App Store/Google Play nên chưa thể xác nhận trên iPhone.

## 3. KIẾN TRÚC

```
App.js
 └─ AuthProvider (src/context/AuthContext.js)
     └─ AppNavigation (src/navigation/AppNavigation.js)
         ├─ chưa đăng nhập → AuthStack  (Login, Register)
         ├─ role = user    → UserStack (màn đầu là UserTabs: Home / Activity / Wallet / Profile;
         │                    các màn đặt xe, bảo dưỡng, tìm địa chỉ mở đè lên trên tab)
         ├─ role = driver  → DriverStack (partner làm)
         └─ role = admin   → AdminStack  (chưa làm)
```

- `AuthContext` cung cấp: `isAuthenticated`, `userRole`, `profile`, `isLoading`, `login(role)` (mock cũ, còn giữ), `logout()`. Nó lắng nghe `supabase.auth.onAuthStateChange`, đọc `role` từ bảng `profiles` để chọn Stack. **Role không bao giờ do client tự quyết.**
- `AppNavigation` hiện có 2 `NavigationContainer` (mỗi nhánh một cái, chỉ 1 cái render tại một thời điểm). Chấp nhận được, có thể gom lại sau.
- Tên route: `src/constants/NavigationName.js` (thêm màn mới thì thêm tên ở đây, tạo screen, đăng ký trong Stack, rồi test).
- **Quy ước phân lớp** (UI không gọi Supabase/Goong trực tiếp):
  - `src/services/*`: mọi lời gọi backend và API ngoài. Trả về `{ data, error }`.
  - `src/screens/*`: UI. Mỗi screen là cặp `X.js` + `X.styles.js` (export `styles`).
  - `src/components/*`: component dùng chung.
  - `src/hooks/*`, `src/data/*` (dữ liệu tĩnh tạm), `src/utils/*`.

### Cấu trúc file quan trọng

```
src/
  context/AuthContext.js
  navigation/ AppNavigation, AuthStack, UserStack, UserTabs, DriverStack, AdminStack
  constants/NavigationName.js
  services/
    supabaseClient.js     authService.js      bookingService.js
    maintenanceService.js goongService.js     locationService.js
  hooks/useCurrentPickup.js
  components/ Header, SideMenu, GoongMap, AddressInput (hiện không dùng), Greeting, SearchBar,
              ServiceGrid, ServiceItem, PromoBanner, FavoriteDriverForm, RecentTripCard
  screens/ LoginScreen, RegisterScreen, HomeScreen, BookingCarScreen, HireDriverScreen,
           AirportRideScreen, AddressSearchScreen, ActivityScreen, WalletScreen, ProfileScreen,
           MaintenanceScreen, MaintenanceServiceScreen, MaintenanceCenterScreen,
           MaintenanceTimeScreen, MaintenanceConfirmScreen   (mỗi file có .styles.js)
  data/ maintenanceData.js (cơ sở minh họa), airports.js, walletData.js (dữ liệu mẫu cho Wallet)
  utils/ pricing.js, helpers.js, menuData.js, helperPassword.ts
supabase/migrations/ 001_profiles.sql đến 012_driver_cancellation.sql (001 đến 008 đã chạy; 009 đến 012 viết cho Driver App, xem mục 7, chưa chạy). Ngoài ra còn 013 đến 022 (driver, ví, giá, phí hủy) và `023_admin.sql` (quyền admin cho `admin_web/`: `is_admin()`, policy SELECT cho admin, `admin_audit_log`; chưa chạy, xem `ADMIN_MASTER_PLAN.md`)
```

`src/app/` là code cũ của Expo Router, **không thuộc luồng chạy thật**; có thể vẫn còn trong repo (chưa xác nhận đã xóa). Đừng sửa logic vào đó, đừng import từ đó. Nếu muốn dọn thì tách thành commit riêng và kiểm tra không ai import trước.

## 4. BACKEND SUPABASE

Bảng hiện có (tất cả bật RLS). SQL chạy thủ công trong Dashboard → SQL Editor, bản sao lưu trong `supabase/migrations/`.

**`profiles`**: `id` (= auth.users.id), `full_name`, `email`, `phone`, `avatar_url`, `role` (`user`/`driver`/`admin`, mặc định `user`), `created_at`, `updated_at`.
- Trigger `handle_new_user` tự tạo profile khi có user mới (lấy `full_name`, `phone` từ `raw_user_meta_data`).
- RLS: chỉ select/update dòng của chính mình; client chỉ được sửa cột `full_name`, `avatar_url` (revoke update rồi grant theo cột). **Client không sửa được `role`.**
- Tài khoản driver/admin: tôi đổi `role` thủ công trong Table Editor.

**`bookings`** (đặt xe/thuê tài xế/xe sân bay, một bảng chung): `id`, `user_id` (default `auth.uid()`), `driver_id` (null cho đến khi tài xế nhận), `service_type` (`car`/`hire_driver`/`airport`), `status` (`pending`/`accepted`/`in_progress`/`completed`/`cancelled`), `pickup_address/lat/lng`, `dropoff_address/lat/lng`, `scheduled_at`, `passenger_count`, `car_type`, `note`, `payment_method`, `promo_code`, `distance_km`, `estimated_price`, `details` (jsonb, thông tin riêng từng dịch vụ), `created_at`, `updated_at`.
- RLS: khách select dòng của mình; insert chỉ khi `status = 'pending'` và `driver_id is null`; khách chỉ được đổi `pending` → `cancelled` (và chỉ cột `status`, qua `grant update (status)`).
- Trigger `set_updated_at` tự cập nhật `updated_at`.
- **Chưa có policy cho tài xế** (xem mục Việc cần làm).

**`maintenance_appointments`** (bảng riêng, app tài xế không đọc): `id`, `user_id`, `service_type` (`periodic`/`inspection`), `status` (`pending`/`quoted`/`confirmed`/`in_progress`/`completed`/`cancelled`), thông tin xe (`vehicle_make`, `vehicle_type`, `vehicle_name`, `license_plate`, `registration_year`, `last_maintenance`), địa chỉ nhận xe (`pickup_address`, `pickup_latitude`, `pickup_longitude`), cơ sở, người liên hệ, lịch, ghi chú, `transport_fee`, `repair_quote`, `customer_approved_at`, timestamps. Khách chỉ thao tác với yêu cầu của mình; có thể hủy `pending`/`quoted`, và chỉ duyệt báo giá khi trạng thái `quoted`. Client không được tự ghi phí vận chuyển, báo giá hoặc thời điểm duyệt. Các cột gói/giá cũ vẫn còn để giữ dữ liệu lịch sử, nhưng luồng mới không chọn gói giá cố định.

**`drivers`** (migration `007_drivers.sql`, đã chạy): `id` (= `profiles.id`), `license_number`, `license_class`, `vehicle_plate`, `vehicle_make`, `vehicle_model`, `vehicle_seats` (4/7/16), `status` (`pending`/`approved`/`suspended`), `is_online`, `lat`, `lng`, `location_updated_at`, `created_at`, `updated_at`.
- RLS bật. Tài xế chỉ xem hồ sơ của mình; khách không đọc được bảng này. Không có quyền client tự tạo hồ sơ tài xế; admin tạo sau khi đặt `profiles.role = 'driver'`.
- Tài xế chỉ được cập nhật hồ sơ của mình khi `status = 'approved'`; quyền update chỉ gồm `is_online`, `lat`, `lng`. Trigger tự cập nhật `updated_at` và cập nhật `location_updated_at` khi tọa độ đổi.
- `007_drivers.sql` cũng siết insert của `maintenance_appointments`: khách không thể tự điền `transport_fee`, `repair_quote`, `customer_approved_at`. File migration được lưu trong Git; SQL này **đã chạy**, không chạy lại.

**`booking_ratings`** (migration `008_booking_ratings.sql`, đã chạy): mỗi `booking_id` tối đa một rating (`booking_id` là primary key), `user_id`, `driver_id`, `rating` (1–5), `comment`, `created_at`. RLS bật; khách chỉ tạo rating cho chuyến của mình có `status = 'completed'` và `driver_id` khớp; khách và tài xế được xem rating liên quan đến mình. Client chỉ được select/insert, không được sửa/xóa rating.

**Cấu hình Auth hiện tại:** Email + password. "Confirm email" đang **tắt** cho dev (bật lại trước demo nếu muốn thể hiện OTP).

## 5. CẤU HÌNH MÔI TRƯỜNG VÀ BIẾN BÍ MẬT

File `.env` ở thư mục gốc (đã `.gitignore`, **không bao giờ commit, không in key ra log, không đưa vào code**):
```
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_ANON_KEY=...        # publishable key
EXPO_PUBLIC_GOONG_API_KEY=...
EXPO_PUBLIC_GOONG_MAPTILES_KEY=...
```
- Sửa `.env` xong phải chạy lại với `-c` (xóa cache) thì app mới đọc được.
- **Tuyệt đối không dùng `service_role`/secret key trong app.**
- `EXPO_PUBLIC_*` bị nhúng vào bundle nên key Goong lộ được. Tạm chấp nhận cho đồ án; hướng đúng là chuyển sang Supabase Edge Function (chỉ cần sửa `goongService.js`).
- `.npmrc` có `legacy-peer-deps=true` (dự án từng bị ERESOLVE khi nâng SDK).
- Cách chạy: `npm start` (script đã đặt biến `EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1`, cú pháp Windows) hoặc `set EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1` rồi `npx expo start -c`. Lý do: `expo-router` không còn trong `package.json` nhưng vẫn nằm trong `node_modules` vì là phụ thuộc của `@expo/cli`; từ SDK 56 Expo chặn dùng chung với React Navigation. Script này **không chạy trên macOS/Linux**; nếu partner dùng hệ điều hành khác, cân nhắc `cross-env`.
- `app.json`: đã đổi `web.output` thành `single` và bỏ `typedRoutes` (hai thứ này gắn với expo-router và làm Expo sập). `reactCompiler: true` vẫn còn, chưa rõ có cần package kèm theo hay không.

## 6. GIT

- `main`: ổn định, **không đụng trực tiếp**.
- `demo`: nhánh phát triển, chia sẻ cho partner (`git clone -b demo ...`).
- Mỗi tính năng làm trên `feature/...`, test ổn thì commit, xong mới merge vào `demo`.
- Đã merge vào `demo`: Auth, đặt xe/thuê tài xế/xe sân bay (lưu DB), bảo dưỡng... (kiểm tra bằng `git log`/`git branch --merged`).
- Goong/GPS/bản đồ, Profile, Wallet/tab dưới và luồng bảo dưỡng mới đã được merge vào `demo`. Trạng thái push có thể thay đổi; kiểm tra `git status -sb`/`git rev-parse demo origin/demo` trước khi kết luận.
- Commit theo kiểu: `feat(booking): ...`, `fix: ...`, `chore: ...`. Mỗi bước nhỏ đã test thì một commit. Việc dọn code/xóa file thì commit riêng.
- Cảnh báo `LF will be replaced by CRLF` là chuyện xuống dòng Windows, bỏ qua.

## 7. TIẾN ĐỘ

### Đã xong và đã test trên iPhone
- Nền Supabase: client, `profiles`, trigger, RLS.
- **Auth**: đăng ký thật (họ tên, SĐT bắt buộc, email, mật khẩu), đăng nhập email + mật khẩu, giữ phiên (mở lại app vào thẳng Home), đăng xuất.
  - Đăng nhập **chỉ bằng email**. SĐT chỉ là thông tin liên hệ (lưu `profiles.phone`), chưa xác minh. Đăng nhập bằng SĐT cần hàm tra SĐT→email phía server hoặc phone auth (SMS có phí); để sau.
- **Menu trượt** (bấm avatar ở Header): họ tên, email, Lịch sử hoạt động, Hồ sơ/Cài đặt/Giao diện sáng-tối (3 mục này mới báo "đang phát triển"), Đăng xuất.
- **Đặt xe** (`BookingCarScreen`): chọn điểm qua màn tìm địa chỉ, GPS làm điểm đón mặc định, bản đồ Goong cố định nửa trên có tuyến đường và chip "x phút • y km", giá ước tính theo km (`utils/pricing.js`), lưu vào `bookings` kèm toạ độ.
- **Thuê tài xế** (`HireDriverScreen`): giống trên, tài xế vẫn là **dữ liệu mẫu** (lưu tên tài xế mẫu vào `details`, chưa gán `driver_id`), giá cố định 250.000đ.
- **Xe sân bay** (`AirportRideScreen`, mới viết lại, **cần test thật**): tự chọn sân bay gần nhất theo GPS (`data/airports.js`, có tìm theo khoảng cách chim bay), đổi được sân bay; một bên là sân bay, bên kia là địa chỉ khách; Chiều đi/Chiều về đổi vai hai bên; bản đồ và tuyến; lưu toạ độ và `details.direction`.
- **Bảo dưỡng**: khách nhập thông tin xe và yêu cầu → chọn cơ sở đối tác gần vị trí → cung cấp địa chỉ/lịch nhận xe → gửi yêu cầu. Không còn chọn gói hay tính VAT/tiền sửa chữa cố định. Cơ sở báo `repair_quote`, khách duyệt trước khi sửa và thanh toán tiền sửa trực tiếp cho cơ sở; `transport_fee` do DrivePlus xác nhận. Trạng thái: `pending` → `quoted` → `confirmed` → `in_progress` → `completed`; khách hủy được khi `pending`/`quoted`. SQL: `006_maintenance_request_workflow.sql`. Cơ sở/tọa độ trong `data/maintenanceData.js` hiện là minh họa, không phải đối tác thật.
- **Activity** (tab Hoạt động): gộp chuyến đi và lịch bảo dưỡng, sắp xếp mới nhất trước; khách có thể hủy yêu cầu bảo dưỡng khi `pending`/`quoted` và duyệt báo giá khi `quoted`.
- **Thanh tab dưới** (`UserTabs`): Trang chủ, Hoạt động, Ví, Hồ sơ. Activity và Profile không còn nút back vì là tab.
- **Profile** (tab Hồ sơ): xem/sửa họ tên và SĐT (SĐT 10 số bắt đầu bằng 0, có ràng buộc ở DB), email chỉ đọc. `AuthContext` có thêm `refreshProfile()`. SQL: `005_profile_update.sql`.
- **Wallet** (tab Ví): **chỉ là giao diện với dữ liệu mẫu** (`data/walletData.js`: số dư, lịch sử giao dịch). Chưa có bảng `wallets`/`wallet_transactions`; nút Nạp/Rút báo "đang phát triển". Làm backend ví cùng giai đoạn Admin, khi đó chỉ sửa `WalletScreen` đọc từ service.
- **Rating tài xế**: migration `008_booking_ratings.sql` đã chạy. Trong Activity, khách có thể đánh giá 1–5 sao và nhận xét tùy chọn cho chuyến `completed` có `driver_id`; sau khi gửi, nút đánh giá ẩn đi. RLS và khóa chính chặn đánh giá chuyến chưa hoàn thành/sai tài xế và đánh giá trùng.
- Home chào bằng **tên thật** từ profile.
- **Driver backend — hồ sơ**: migration `007_drivers.sql` đã chạy; bảng `drivers` và quyền truy cập được mô tả ở mục 4. Đây mới là hồ sơ tài xế, chưa có điều phối chuyến/lời mời hoặc Driver App kết nối với backend.
- Component dùng chung: `GoongMap` (WebView), `AddressSearchScreen` (màn tìm địa chỉ toàn màn hình, debounce 500ms, chờ ≥ 3 ký tự, gửi kết quả về màn trước bằng `navigation.popTo(returnTo, { pickedPlace }, { merge: true })`), hook `useCurrentPickup`.

### Chưa làm / dang dở
- User App: backend thật cho **Wallet**, quản lý xe của người dùng, thông báo, **Đăng kiểm hộ** (bảng đã chừa `service_type = 'inspection'`), khuyến mãi/thanh toán thật, giao diện sáng/tối, đặt hộ, đổi avatar ảnh thật, màn chờ khi `isLoading` của AuthContext (hiện chưa dùng). Menu trượt (avatar ở Header) còn các mục Cài đặt và Giao diện sáng/tối chỉ báo "đang phát triển".
- **Quên mật khẩu** và **OTP email**: **tạm hoãn**. Lý do: Supabase gói hiện tại khóa sửa email template cho tới khi cấu hình **SMTP riêng** (Resend/Brevo/Gmail...). Khi có SMTP: template gửi mã `{{ .Token }}` thay vì link; luồng dự kiến `resetPasswordForEmail` → `verifyOtp({type:'recovery'})` → `updateUser({password})`. Làm một lần cho cả quên mật khẩu, OTP đăng ký, OTP đăng nhập (dùng lại ý tưởng màn OTP trong `src/app/account/...`).
- **Backend chuyến đi cho Driver** (đã viết, **chưa chạy trên Supabase**, chạy theo thứ tự trong SQL Editor): `009_driver_registration.sql` (đăng ký tài xế bằng RPC `register_driver`: CCCD + loại xe `motorbike`/`car_4`/`car_7`, tài xế mặc định được tự duyệt khi dev/demo nhờ `013_auto_approve_drivers.sql`; tắt bằng `select public.set_driver_auto_approve(false)` rồi duyệt tay bằng `select public.approve_driver('email')`), `010_booking_offers.sql` (điều phối: khách đặt chuyến thì trigger tạo `booking_offers` cho tài xế phù hợp nhất trong 5 km, hết hạn 15 giây, `accept_offer`/`decline_offer`, thêm trạng thái `arrived`, bật Realtime cho `bookings` và `booking_offers`), `011_ride_lifecycle.sql` (`advance_booking`, bàn giao ảnh `booking_handovers` + bucket `booking-proofs`, `get_booking_contact`, `get_my_booking_driver`, Broadcast vị trí), `012_driver_cancellation.sql`. Driver App tương ứng nằm ở thư mục `driver_app/`; hướng dẫn ở `driver_app/supabase/README.md`. Phía User App đã thêm: nhãn `arrived`, Activity tự cập nhật qua Realtime, hiển thị tài xế (`getMyBookingDriver`, `subscribeToMyBookings` trong `bookingService.js`). `016_trip_tracking.sql`: `drivers.heading` + RPC `get_my_driver_location`. User App có màn `TripTrackingScreen` (mở từ nút "Theo dõi chuyến" ở Activity và sau khi đặt xe): bản đồ có mũi tên tài xế và mũi tên của khách di chuyển mượt (Broadcast `driver_tracking_<bookingId>` + hỏi RPC mỗi 5 giây làm dự phòng). Bản đồ Goong dùng chung `components/GoongMap.js` / `GoongMap.web.js` / `goongMapHtml.js` (giống hệt ở driver_app, web dùng iframe vì WebView không chạy trên web; khóa Maptiles lỗi thì tự dùng bản đồ dự phòng). `src/utils/webAlert.js` thay Alert.alert bằng hộp thoại trình duyệt trên web. `014_driver_services_maintenance.sql`: tài xế bật/tắt dịch vụ nhận (`drivers.active_services`) và nhận đơn bảo dưỡng/đăng kiểm hộ trên `maintenance_appointments` (cột `driver_id`, `driver_stage`: accepted, arrived, picked_up, at_center, returning, delivered; RPC `list_open_maintenance`, `accept_maintenance`, `advance_maintenance`, `driver_cancel_maintenance`, `submit_maintenance_handover`, `get_my_maintenance_driver`). Khách chỉ hủy được yêu cầu khi tài xế chưa lấy xe. Activity hiển thị tài xế và tiến độ cho yêu cầu bảo dưỡng. `015_favorite_drivers.sql`: mã tài xế (`drivers.driver_code`, dạng DP7K3F9A), bảng `favorite_drivers`, RPC `lookup_driver_by_code`/`add_favorite_driver`/`list_favorite_drivers`, đặt xe riêng qua `bookings.preferred_driver_id` + `preferred_state` (waiting/declined/expired/accepted): lời mời riêng chỉ gửi cho tài xế đó, 3 phút, không tự chuyển sang tài xế khác; khách chọn `retry_private_booking` (gửi lại) hoặc `release_private_booking` (tìm tài xế khác). User App: màn `FavoriteDriversScreen` (mở từ ô "Tài xế quen" ở Home), `PreferredDriverBanner` ở 3 màn đặt xe, tab "Tài xế yêu thích" của HireDriver dùng danh sách thật.
- **Admin**: cấu hình giá (rush hour, ban đêm, thời tiết...), trung tâm bảo dưỡng và gói (hiện tĩnh trong app), duyệt tài xế.
- Giá do **client tính và gửi lên** nên sửa được; sau này tính phía server theo quy tắc giá của admin. `utils/pricing.js` chỉ là chỗ giữ tạm (tham khảo bảng Xanh SM Car TP.HCM; hệ số xe 7 chỗ ×1,2, 16 chỗ ×1,8, cao cấp ×1,6 là **số mẫu tự đặt**).
- Chuyển key Goong sang Edge Function; tạo README cho partner (cách cài, cách tạo `.env`, key gửi riêng không qua GitHub).
- Dọn dẹp: `src/app/` cũ, `AddressInput.js` không còn dùng, các file template Expo (`animated-icon`, `themed-*`, `app-tabs`...), `RootLayout` cũ.

### Quy tắc nghiệp vụ Driver đã chốt (chưa triển khai)

- **Tài xế hủy chuyến**: chỉ hủy không bị tính vào tỷ lệ khi có lý do hợp lệ: khách không liên lạc được/vắng mặt sau khi chờ đủ 5 phút, xe gặp sự cố hoặc lo ngại an toàn. Hủy trong 2 phút đầu sau khi nhận cũng không tính. Lý do không hợp lệ vẫn bị tính; lạm dụng bị xử lý và hủy nhiều ảnh hưởng thưởng/quyền lợi.
- Tỷ lệ hủy tính trên 10 chuyến nhận gần nhất. Trên 30% mất điều kiện thưởng; trên 50% bị gắn cờ cho Admin. Tài xế hủy thì chuyến trở lại `pending` để tìm người khác, loại tài xế vừa hủy khỏi lượt tìm đó; không hủy chuyến của khách. Không cho tài xế tự hủy chuyến đã `in_progress`; trường hợp này qua Admin.
- **Khách hủy**: miễn phí nếu tài xế chưa đến điểm đón. Nếu tài xế đã đến, cộng 10.000đ phí hủy vào chuyến kế tiếp của khách. Cần thêm trạng thái `arrived` để xác định mốc này.
- **Điều phối**: hệ thống gửi lời mời, tài xế không tự duyệt danh sách chuyến. Chỉ xét tài xế `approved`, `is_online`, không đang chạy chuyến; điểm gồm 60% độ gần (khoảng cách chim bay, bán kính 5 km) + 40% rating trung bình 10 chuyến gần nhất. Khi chưa đủ rating dùng mặc định 4,5. Tài xế có dưới 20 chuyến hoàn thành được nhân ×1,2.
- Lời mời hết hạn sau 15 giây rồi chuyển người tiếp theo; thử tối đa vài lượt trước khi báo chưa tìm được tài xế. Áp dụng cho `car`, `hire_driver`, `airport`; `hire_driver` không cần khớp xe, `car`/`airport` khớp số chỗ.
- Chuyến hẹn trong khoảng 1 giờ thì điều phối ngay; chuyến hẹn xa hơn giữ `pending` và điều phối sau. Cần Realtime cho `bookings` phía khách và `booking_offers` phía tài xế.

## 8. VƯỚNG MẮC VÀ ĐIỂM CẦN LƯU Ý

- Nhãn trên bản đồ là **chip cố định ở góc dưới trái**, không gắn lên giữa tuyến.
- Địa chỉ chữ từ `reverseGeocode` có thể lệch nhẹ (là địa chỉ gần nhất Goong tìm được); **toạ độ GPS và ghim bản đồ thì đúng**. Chuyến đi dùng toạ độ.
- Bản đồ WebView mất ~1–2s để hiện (tải thư viện từ mạng). Có thể thêm placeholder "Đang tải bản đồ".
- Gợi ý địa chỉ Goong trả cả nước; chưa bias theo vị trí người dùng. Gói Free giới hạn ~1.000 request/ngày, nên **tiết kiệm request khi test**.
- Một lần test Direction (Bến Thành → khu Tân Sơn Nhất) ra 15,4 km, tôi nghi lệch so với ước tính; chưa kiểm chứng.
- Toạ độ sân bay trong `airports.js` là số **xấp xỉ**, chưa kiểm chứng từng sân bay.
- Giá tính ra thấp hơn app thật (Xanh SM tuyến 3,2 km ~67.000đ so với công thức ~48.000đ), vì thiếu phụ phí/giá động; sẽ làm ở phần Admin.
- Xe mẫu chưa nhất quán: màn chọn gói ghi "Toyota Camry", màn thời gian ghi "Toyota Vios". Sẽ đồng bộ khi có quản lý xe của người dùng.
- `Image source={{ uri: '' }}` ở danh sách tài xế mẫu (Thuê tài xế) có thể gây cảnh báo.
- Cảnh báo `SafeAreaView has been deprecated`: nên chuyển sang `react-native-safe-area-context` khi dọn dẹp.
- `tsconfig.json` bị Expo tự sửa (bỏ `.expo/types`, `expo-env.d.ts`) sau khi bỏ `typedRoutes`, an toàn để commit.
- Sau nâng cấp SDK 58: `expo-doctor` đạt 20/20; `npm audit` báo 3 lỗ hổng mức high (chủ ý **chưa** chạy `npm audit fix`); Expo Go SDK 58 chưa phát hành trên App Store/Google Play tính đến 28/10/2026.
- Free tier Supabase có thể tạm dừng project khi lâu không hoạt động, cần kiểm tra trước ngày demo.

## 9. QUY TẮC LÀM VIỆC (BẮT BUỘC)

**Tôn trọng code đang chạy**
1. Sửa tối thiểu. Không viết lại kiến trúc, không "làm đẹp" code chỉ vì thích. Khi có nhiều cách, chọn cách ít thay đổi nhất mà vẫn đúng.
2. Không redesign UI tôi đã duyệt. Có ảnh/prototype của tôi thì ưu tiên nó, không tự suy đoán UI.
3. Không chuyển sang Expo Router, không thêm Redux, không dùng Tamagui cho UI mới. (Redux Toolkit là hướng mentor gợi ý cho đồ án nhưng **chưa áp dụng**; nếu làm, bắt đầu bằng một slice nhỏ, không migrate `AuthContext`.)
4. Không nâng/hạ Expo SDK, không đổi phiên bản package nếu chưa có lý do. **Hỏi tôi trước khi cài bất kỳ package mới nào** (nêu rõ package, để làm gì, vì sao cần).
5. Không xóa file chỉ vì "có vẻ không dùng": kiểm tra import trước, đề xuất, và làm trong commit riêng.
6. Không tạo API/backend giả. Dữ liệu tạm thì để trong `src/data/` và ghi chú rõ.

**An toàn**
7. Không động vào nội dung `.env`, không đọc rồi in key ra. Không commit file bí mật. Không dùng `service_role`.
8. Trước khi commit chạy `git status` và đảm bảo không có `.env`.
9. Mọi thay đổi database: viết SQL vào `supabase/migrations/NNN_ten.sql` (đánh số tiếp theo, hiện đến 008), **luôn bật RLS cho bảng mới**, viết policy tối thiểu quyền, và dùng `grant update (cột)` để giới hạn cột sửa được. Bạn không chạy được SQL lên Supabase: hãy đưa SQL cho tôi chạy trong SQL Editor rồi chờ tôi báo kết quả.
10. Role, giá, trạng thái chuyến quan trọng không được tin dữ liệu client.

**Quy trình**
11. Làm từng bước nhỏ: sửa → hướng dẫn tôi test trên iPhone → tôi xác nhận → mới sang bước tiếp theo. Không tự chạy sang tính năng kế tiếp.
12. Bạn có đọc được file trong repo, **hãy tự đọc file liên quan** thay vì bắt tôi dán; nhưng không đoán khi chưa thấy code. Nếu thiếu thông tin hoặc không chắc, **nói rõ là không chắc**, đừng khẳng định. Đặc biệt với SDK 58 (mới) và API Goong: kiến thức của bạn có thể cũ, hãy kiểm chứng bằng log thực tế trước khi kết luận.
13. Khi có lỗi: phân tích theo log/code thật tôi cung cấp. Không sửa package mù quáng.
14. Sau mỗi thay đổi, nói rõ: file nào đã sửa, sửa gì, vì sao, cách test, rồi đề xuất lệnh commit.
15. Với file nhỏ/vừa tôi thích nhận **file đầy đủ** kèm danh sách những gì đã sửa, tránh bắt tôi ghép đoạn code (tôi dễ nhầm). Với việc đơn giản, trả lời thẳng "Đúng/Không, sửa ở file X, chỗ Y".
16. Tôi đang học: tôi tập trung hiểu từng bước nên **đi chậm, mỗi lượt một việc nhỏ**. Giải thích ngắn gọn bằng ví dụ ngay trong code của dự án.

**Code**
17. `.js` đang chạy giữ nguyên; file mới theo quy ước của thư mục (hiện đa số `.js`). Tách style ra `X.styles.js`.
18. `useEffect`: nhớ mảng phụ thuộc và phần dọn dẹp (xem cờ `cancelled` ở các màn đặt xe). Tên `route` chỉ dành cho `useRoute()`; dữ liệu quãng đường dùng tên `routeInfo`.
19. Gọi API ngoài phải có debounce/hủy kết quả cũ, tiết kiệm hạn mức Goong.
20. Text giao diện bằng tiếng Việt, thông báo lỗi thân thiện, không lộ thông báo kỹ thuật thô trừ khi cần debug.

## 10. THỨ TỰ ƯU TIÊN TIẾP THEO (đề xuất)

1. `demo` hiện đã chứa các thay đổi Goong/GPS/bản đồ, Profile, Wallet/tab và bảo dưỡng; tại lần kiểm tra gần nhất `demo` ngang `origin/demo`. Kiểm tra lại trước khi push nếu có commit mới.
2. `009` lời mời và chấm điểm điều phối; `010` RPC vòng đời chuyến; `011` hủy chuyến có lý do/phí; sau đó Realtime và hiển thị thông tin tài xế cho khách.
4. Phần còn lại của User App (quản lý xe, thông báo...) và Admin (cấu hình giá, cơ sở bảo dưỡng, duyệt tài xế); Wallet thật làm cùng giai đoạn Admin.
5. SMTP rồi Quên mật khẩu + OTP; chuyển key Goong sang Edge Function.
6. Dọn code thừa, viết README cho partner, rà soát bảo mật RLS, chuẩn bị demo.

## 11. KIỂM TRA NHANH KHI BẮT ĐẦU PHIÊN LÀM VIỆC

Trước khi sửa gì, hãy: chạy `git status` và `git branch` để biết đang ở nhánh nào, đọc các file liên quan, rồi **tóm tắt cho tôi trong vài dòng** những gì bạn hiểu và việc bạn định làm, chờ tôi xác nhận.