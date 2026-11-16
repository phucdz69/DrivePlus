# DrivePlus `admin_web`: Master Plan

## 0. Context

`admin_web` là công cụ vận hành, nối dữ liệu giữa khách (`user_app`, `user_app1`) và tài xế (`driver_app`) trên **cùng một DB Supabase**. Nguồn sự thật của schema là `user_app/supabase/migrations/001-022`. Không dùng `user_app1/supabase/_reference_do_not_run/`.

Khảo sát code ngày 05/11/2026 cho thấy một số giả định ban đầu không có trong code. Các quyết định đã chốt:

| Giả định ban đầu | Thực tế trong code | Quyết định |
|---|---|---|
| Nền dark `#121214`, accent "Neon Orange" | Cả 3 app chỉ có giao diện sáng. Màu cam gần nhất là amber `#F59E0B` (Bảo dưỡng) | Nội dung sáng như mobile, sidebar + header tối bằng `slate900/800` có sẵn |
| `bookings.target_driver_id` | Không có. Lời mời nằm ở bảng `booking_offers` | Override = RPC admin tạo một `booking_offers` cho tài xế được chọn |
| `bookings.handover_images` | Không có. Ảnh nằm ở `booking_handovers` / `maintenance_handovers` (4 path) + bucket private `booking-proofs` | Gallery đọc 2 bảng này, mở ảnh bằng signed URL |
| Dịch vụ "Thuê tự lái" | Không có. Gần nhất là "Thuê tài xế" (`hire_driver`, bắt buộc ảnh bàn giao) | Phase 4 làm gallery bàn giao cho `hire_driver` + bảo dưỡng/đăng kiểm |
| `maintenance_appointments` join `bookings` | Hai bảng độc lập, không có khóa ngoại | Hai nguồn dữ liệu riêng, gộp ở UI giống `ActivityScreen` của user_app |
| `drivers.status = 'active'` | `pending / approved / suspended` | Duyệt = `approved`, Khóa = `suspended` |
| Admin đọc được mọi thứ | `profiles.role` có giá trị `admin` nhưng không policy/RPC nào kiểm tra | Migration mới `023_admin.sql` (Phase 1) |

### Ràng buộc
- **Bảo mật nằm ở DB.** Trình duyệt chỉ dùng anon key. Không bao giờ đưa service role key vào `admin_web`. Hook chặn route chỉ để cải thiện UX, còn RLS + `is_admin()` mới là lớp chặn thật.
- Không phá `user_app`, `user_app1`, `driver_app`. `023_admin.sql` chỉ **thêm** policy/hàm, không sửa hàm cũ.
- SQL đặt ở `user_app/supabase/migrations/023_admin.sql`. User tự chạy trong SQL Editor. Theo phong cách 009-022: `security definer set search_path = public`, `revoke ... from public, anon` rồi `grant` có chủ đích, chạy lại nhiều lần vẫn an toàn.
- Hỏi trước khi cài package (nêu tên, version, lý do).
- Text UI tiếng Việt. Nhãn trạng thái và dịch vụ copy đúng từ mobile, không đặt tên mới.
- Làm từng phase. Hết mỗi phase báo file đã sửa, cách test, rồi chờ xác nhận.
- Cổng dev: `8084` (8081 user_app, 8082 driver_app, 8083 user_app1, 4000 backend Node).

---

## 1. Design tokens (trích từ code, không tự đặt)

Nguồn: `driver_app/src/theme/colors.js`, `layout.js`, `shadows.js`, `typography.js`. Đây là bộ token duy nhất, được gom từ `*.styles.js` của user_app. Ghi chú: `user_app/src/constants/theme.ts` và `global.css` là file template Expo không được render, **không dùng**.

### 1.1 Màu
| Token | Hex | Dùng ở mobile | Dùng ở admin |
|---|---|---|---|
| `velocityBlue` / primary | `#0047FF` | CTA đặt xe | Nút chính, focus ring |
| `blue600` | `#2563EB` | tab active, link, icon dịch vụ | Mục sidebar active, link, icon |
| `blue700` | `#1D4ED8` | nút Login/Register | Nút màn đăng nhập admin |
| `blue800` / `blue50` / `blue100` / `blue200` | `#1E40AF` / `#EFF6FF` / `#DBEAFE` / `#BFDBFE` | hover, nền nhạt | hover, nền hàng được chọn |
| `slate900` | `#0F172A` | chữ đậm | **Nền sidebar** |
| `slate800` | `#1E293B` | chữ tiêu đề | **Nền header**, hover sidebar |
| `slate700` → `slate50` | `#334155`, `#475569`, `#64748B`, `#94A3B8`, `#CBD5E1`, `#E2E8F0`, `#F1F5F9`, `#F8FAFC` | chữ phụ, viền, nền | giống mobile. Chữ sidebar `#94A3B8`, viền chia sidebar `#334155` |
| background | `#F8FAFC` | nền màn hình | nền vùng nội dung |
| surface | `#FFFFFF` | card | card, bảng, modal |
| border | `#E2E8F0` (dùng nhiều nhất, 34 lần) | viền card | viền bảng/card/input |
| text / textSecondary / muted | `#111827` / `#475569` / `#9CA3AF` | | |
| success / successBg | `#16A34A` / `#DCFCE7` | Hoàn thành | Duyệt, online |
| warning / warningBg / amber | `#D97706` / `#FEF3C7` / `#F59E0B` | Chờ xác nhận / màu dịch vụ Bảo dưỡng | Chờ xử lý / accent bảo dưỡng |
| danger / dangerBg / dangerBorder | `#DC2626` / `#FEE2E2` / `#FCA5A5` | Đã hủy | Khóa, xóa, lỗi |
| violet / violetBg | `#7C3AED` / `#EDE9FE` | Đang thực hiện, Cần duyệt báo giá | giống mobile |
| overlay | `rgba(0,0,0,0.4)` | nền modal | nền modal/drawer |

Ánh xạ sang biến CSS của shadcn (giữ chế độ sáng, không định nghĩa `.dark`):
`--background #F8FAFC`, `--foreground #111827`, `--card #FFFFFF`, `--popover #FFFFFF`, `--primary #0047FF`, `--primary-foreground #FFFFFF`, `--secondary #F1F5F9`, `--muted #F1F5F9`, `--muted-foreground #64748B`, `--accent #EFF6FF`, `--accent-foreground #2563EB`, `--destructive #DC2626`, `--border #E2E8F0`, `--input #E2E8F0`, `--ring #0047FF`, `--sidebar #0F172A`, `--sidebar-foreground #94A3B8`, `--sidebar-primary #2563EB`, `--sidebar-accent #1E293B`, `--sidebar-border #334155`. Thêm vào Tailwind theme các màu ngữ nghĩa `success`, `warning`, `amber`, `violet` (kèm `*-bg`) đúng hex trên.

### 1.2 Radius, spacing, shadow, chữ
- Radius: `sm 8, md 12, lg 16, xl 20, xxl 24`. `--radius: 12px` (mobile dùng 12 nhiều nhất, 55 lần). Card 16, input/nút 12, badge 8.
- Spacing: `xs 4, sm 8, md 12, lg 16, xl 20, xxl 24`. Padding vùng nội dung 24 trên desktop.
- Shadow (màu `#000`, offset tính theo y): `cardSoft 0 1px 2px /0.05`, `card 0 1px 4px /0.05`, `floating 0 2px 6px /0.08`, `chip 0 2px 4px /0.15`, `authCard 0 2px 8px /0.1`. Khai báo thành `shadow-card-soft`… trong Tailwind.
- Font: font hệ thống (mobile không nạp font riêng). Bậc chữ: `title 22/700`, `header 20/700`, `section 18/700`, `cardTitle 15/700`, `body 14/500`, `caption 12/400`, `micro 11/600 tracking 0.5`, `price 20/800`, `cta 16/700`.
- Giá tiền: định dạng giống `formatPrice` ở `user_app/src/utils/pricing.js` (port sang `admin_web/src/lib/format.ts`).

### 1.3 Icon
Mobile dùng `@expo/vector-icons`. Ionicons chiếm đa số (102 lần trong user_app, 56 lần trong driver_app). Ngoài ra có vài icon MaterialCommunityIcons, MaterialIcons, FontAwesome5. Không có Feather hay lucide.

| Mobile | React tương ứng | Ghi chú |
|---|---|---|
| Ionicons | `react-icons/io5` (`car-sport` → `IoCarSport`, bản outline → `IoCarSportOutline`) | Bộ chính |
| MaterialCommunityIcons `account-tie` (Thuê tài xế, ServiceGrid) | `@mdi/react` + `@mdi/js` (`mdiAccountTie`) | `react-icons` không có MDI |
| MaterialIcons `medical-services` | `react-icons/md` (`MdMedicalServices`) | Cứu hộ, nếu cần |

shadcn sinh code có import `lucide-react` (chevron, check, x). Khi thêm từng component, đổi các import đó sang `react-icons/io5` để cả web chỉ dùng một bộ icon. Gom icon vào `src/constants/services.ts` và `src/constants/status.ts`, không import rải rác.

### 1.4 Nhãn dùng chung (copy từ mobile)
**Dịch vụ** (`user_app/src/components/ServiceGrid.js:8-41`, `driver_app/src/constants/driverServices.js:4-40`):

| Nguồn | `service_type` | Nhãn | Icon | Màu |
|---|---|---|---|---|
| `bookings` | `car` | Đặt xe | `IoCarSport` | `#2563EB` |
| `bookings` | `hire_driver` | Thuê tài xế | `mdiAccountTie` | `#2563EB` |
| `bookings` | `airport` | Xe sân bay | `IoAirplane` | `#2563EB` |
| `maintenance_appointments` | `periodic` | Bảo dưỡng | `IoConstruct` | `#F59E0B` |
| `maintenance_appointments` | `inspection` | Đăng kiểm hộ | `IoDocumentText` | `#F59E0B` |

**`bookings.status`** (`user_app/src/screens/ActivityScreen.js:40-48`): `pending` Chờ xác nhận `#D97706/#FEF3C7` · `accepted` Đã nhận `#2563EB/#DBEAFE` · `arrived` Tài xế đã đến `#0E7490/#CFFAFE` · `in_progress` Đang thực hiện `#7C3AED/#EDE9FE` · `completed` Hoàn thành `#16A34A/#DCFCE7` · `cancelled` Đã hủy `#DC2626/#FEE2E2`. Màu `arrived` khác nhau giữa 3 app; admin theo `user_app`.

**`maintenance_appointments.status`** (`ActivityScreen.js:51-57`): `pending` Chờ DrivePlus xác nhận · `quoted` Cần duyệt báo giá `#7C3AED` · `confirmed` Đã duyệt báo giá `#2563EB` · `in_progress` Đang thực hiện · `completed` Đã hoàn tất `#16A34A` · `cancelled` Đã hủy.

**`driver_stage`** (014): `accepted → arrived → picked_up → at_center → returning → delivered`. Lấy nhãn từ màn MaintenanceJob của driver_app.

**`drivers.status`**: `pending` Chờ duyệt (warning) · `approved` Đang hoạt động (success) · `suspended` Đã khóa (danger).

---

## 2. Cấu trúc thư mục `admin_web/`
```
admin_web/
  src/
    lib/        supabase.ts, format.ts (formatPrice, thời gian), errors.ts (mã lỗi RPC → tiếng Việt), utils.ts (cn của shadcn)
    constants/  services.ts, status.ts (mục 1.4), nav.ts
    hooks/      useAdminSession.ts, useRealtimeTable.ts
    services/   *.ts: mọi lệnh gọi Supabase, trả { data, error } giống user_app/src/services/bookingService.js
    components/ ui/ (shadcn), layout/ (Sidebar, Header, AdminGuard), shared/ (StatusBadge, ServiceBadge, DataTable)
    pages/      Login, Dispatch, Maintenance, Handovers, Drivers
```
Quy ước: page không gọi Supabase trực tiếp. Effect có cleanup (`removeChannel`, cờ `cancelled`).

---

## [PHASE 1] UI/UX sync, bộ khung và Authentication

### 1A. SQL `user_app/supabase/migrations/023_admin.sql` (chỉ phần nền)
- `is_admin()`: `stable security definer`, trả `exists(select 1 from profiles where id = auth.uid() and role = 'admin')`. Grant execute cho `authenticated`.
- Thêm policy SELECT `using (public.is_admin())` cho: `profiles`, `drivers`, `bookings`, `booking_offers`, `maintenance_appointments`, `booking_handovers`, `maintenance_handovers`, `booking_ratings`, `booking_cancellations`, `payments`. **Không** thêm policy INSERT/UPDATE/DELETE. Mọi thao tác ghi của admin đi qua RPC ở các phase sau.
- `storage.objects`: policy SELECT cho `bucket_id = 'booking-proofs' and public.is_admin()` (Phase 4 cần để tạo signed URL).
- Bảng `admin_audit_log` (`id, admin_id default auth.uid(), action, target_type, target_id uuid, payload jsonb, created_at`). Bật RLS, admin chỉ được SELECT. Chỉ RPC admin ghi vào bảng này.
- Mọi RPC admin mở đầu bằng `if not public.is_admin() then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;`.
- Cấp quyền admin lần đầu (user chạy tay trong SQL Editor): `update public.profiles set role = 'admin' where email = '...';`. User không tự đổi được `role` (005 chỉ grant `full_name, phone, avatar_url`).
- Realtime `postgres_changes` lọc theo RLS, nên policy SELECT ở trên đủ để admin nhận sự kiện của `bookings`, `booking_offers`, `maintenance_appointments` (đã có trong publication). `drivers` **không** thêm vào publication, vì GPS ghi liên tục sẽ tạo nhiều sự kiện. Admin đọc danh sách tài xế khi mở modal, polling 10s.

### 1B. Khởi tạo dự án (hỏi trước khi cài)
- `npm create vite@latest admin_web -- --template react-ts`.
- Tailwind v4 (`tailwindcss`, `@tailwindcss/vite`), `npx shadcn@latest init` (style new-york, base slate, CSS variables).
- `@supabase/supabase-js`, pin đúng version trong `user_app/package.json`. Ngoài ra: `react-router-dom`, `@tanstack/react-table` (Data Table của shadcn), `react-icons`, `@mdi/react` + `@mdi/js`, `sonner` (toast).
- `.env.local`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (cùng giá trị với user_app). `.env*` cho vào `.gitignore`. Có `.env.example`.
- `vite.config.ts`: `server.port = 8084`, alias `@` → `src`.
- `src/index.css`: ghi biến CSS theo mục 1.1, `--radius: 12px`, shadow và màu ngữ nghĩa trong `@theme`. Xóa khối `.dark` do shadcn sinh.

### 1C. Layout
- `Sidebar` rộng 256px, nền `#0F172A`.
  - Logo chữ "DrivePlus Admin" (trắng, 18/700).
  - Mục menu cao 40, radius 12, icon 20, chữ `#94A3B8`. Hover nền `#1E293B`. Đang chọn: nền `#2563EB`, chữ trắng.
  - Các mục: Điều phối (`IoSpeedometer`), Bảo dưỡng & Đăng kiểm (`IoConstruct`), Ảnh bàn giao (`IoImages`), Tài xế (`IoPeople`).
  - Màn < 1024px: sidebar thu thành Sheet (shadcn).
- `Header` cao 64, nền `#1E293B`, chữ trắng.
  - Bên trái: tiêu đề trang. Bên phải: tên admin và nút Đăng xuất (`IoLogOutOutline`).
  - Chấm trạng thái Realtime: xanh `#16A34A` là đã kết nối, amber là đang nối lại.
- Vùng nội dung nền `#F8FAFC`, padding 24. Card trắng, viền `#E2E8F0`, radius 16, `shadow-card-soft`.

### 1D. Auth
- `LoginPage`: card `authCard` giữa màn, giống `user_app/src/screens/LoginScreen.styles.js` (input cao 50, radius 12, icon `#9CA3AF`, nút `#1D4ED8`). Chỉ có email + mật khẩu, **không có đăng ký**.
- `useAdminSession`:
  - Gọi `getSession()` và `onAuthStateChange`. Xử lý `SIGNED_IN` bằng `setTimeout(…, 0)` giống `user_app/src/context/AuthContext.js`, để tránh deadlock khi query ngay trong callback.
  - Sau khi có session, gọi `rpc('is_admin')`. Kết quả `false` thì `signOut()` và báo "Tài khoản không có quyền quản trị".
  - Trạng thái: `loading | signedOut | forbidden | admin`.
- `AdminGuard` bọc mọi route trừ `/login`. Khi `loading` hiện skeleton, `signedOut` chuyển về `/login`, `forbidden` hiện màn thông báo.
- `errors.ts`: map `42501`/`NOT_ADMIN` thành "Phiên quản trị không hợp lệ". Lỗi này luôn đẩy về đăng nhập.

**Xong khi:**
- Tài khoản `role='user'` đăng nhập thì bị đẩy ra kèm thông báo.
- Tài khoản admin vào được layout.
- Gọi `select` bảng `bookings` bằng tài khoản user thường vẫn chỉ thấy chuyến của chính mình (RLS cũ không bị nới).

---

## [PHASE 2] Live Dispatch Center (bảng điều phối)

### 2A. Dữ liệu
- `services/dispatchService.ts`:
  - `listBookings({ status[], serviceType, from, to, search })` đọc view `admin_bookings_v` (xem lưu ý FK ở cuối 2B), gồm thông tin khách và tài xế.
  - Mặc định lấy 7 ngày gần nhất, phân trang 50 dòng.
- `useRealtimeTable('bookings')`:
  - Một channel `admin_bookings`, nghe `INSERT` + `UPDATE` trên `bookings` và `booking_offers`.
  - Mỗi sự kiện chỉ refetch đúng dòng có `id` đó rồi merge vào state, không tải lại cả bảng.
  - Khi channel `SUBSCRIBED` lại (reconnect) thì refetch toàn trang để bù sự kiện bị lỡ. Cùng cách `reconcile()` ở `driver_app_PLAN.md` mục 4.2.
- Mỗi booking `pending` hiện trạng thái điều phối lấy từ `booking_offers`:
  - Đang mời tài xế X, kèm đếm ngược theo `expires_at`.
  - Số lượt đã mời (`dispatch_booking` dừng sau 5 lượt).
  - "Không tìm được tài xế".
  - Với chuyến riêng: `preferred_state`.

### 2B. UI
- Hàng KPI 4 card: Chờ nhận (`pending`), Đang chạy (`accepted+arrived+in_progress`), Hoàn thành hôm nay, Hủy hôm nay.
- Thanh lọc:
  - Tab dịch vụ: Tất cả · Đặt xe · Thuê tài xế · Xe sân bay, theo `bookings.service_type` thật (mục 1.4). Bảo dưỡng và Đăng kiểm hộ nằm ở bảng khác nên **không** lọc ở đây; tab "Bảo dưỡng & Đăng kiểm" dẫn sang Phase 3.
  - Chip lọc trạng thái nhiều lựa chọn, ô tìm (mã chuyến, SĐT, địa chỉ), khoảng ngày.
- Data Table (shadcn + TanStack). Cột: Mã (8 ký tự đầu id), Dịch vụ (`ServiceBadge`), Khách, Đón → Đến, Hẹn lúc, Giá (`formatPrice`), Tài xế, Trạng thái (`StatusBadge`), Điều phối, Thao tác.
- Hàng mới chèn vào thì nháy nền `#EFF6FF` 2 giây.
- Bấm vào hàng mở Drawer chi tiết:
  - Dòng thời gian từ `created_at`, `accepted_at`, `arrived_at`, `started_at`, `completed_at`, `cancelled_at`.
  - Lịch sử offer (tài xế, điểm `score`, trạng thái), lý do hủy, phí hủy.
  - Nút "Xem ảnh bàn giao", mở Phase 4.
- Lưu ý FK: `bookings.user_id` và `driver_id` trỏ tới `auth.users`, không trỏ tới `profiles` (002:5-6), nên PostgREST **không embed được** `profiles`. Vì vậy 023 thêm view `admin_bookings_v` (`security_invoker = true`). View join `profiles` của khách và tài xế, cùng `drivers` (biển số, mã `DP…`), và offer pending mới nhất.

### 2C. Override "Ép nổ cuốc" (SQL bổ sung vào 023)
Theo Radar ở `driver_app_PLAN.md` (Phase 4): tài xế chỉ nhận chuyến qua `booking_offers` + `accept_offer`. Admin cũng đi đúng đường này, nên driver_app không phải sửa.

- `admin_dispatch_candidates(p_booking_id)` trả danh sách tài xế:
  - Điều kiện: `approved` và `is_online`, vì `accept_offer` sẽ báo `DRIVER_NOT_AVAILABLE` nếu thiếu.
  - Cột trả về: tên, mã, loại xe/số chỗ, khoảng cách (`driver_distance_km`, 010:66), `location_updated_at`, có bật dịch vụ này không (`active_services`), đang bận không (`driver_is_busy`, 014:149), điểm `driver_recent_rating` (022).
  - Khác với `dispatch_booking`, danh sách **không** loại tài xế xa hơn 5 km, vị trí cũ hơn 2 phút hay sai loại xe. Những trường hợp này hiện cảnh báo màu amber để admin tự quyết. Tài xế đang bận thì bị khóa chọn, vì index ở 010:17-19 sẽ làm `accept_offer` báo `DRIVER_BUSY`.
- `admin_force_offer(p_booking_id, p_driver_id, p_ttl_seconds default 60)`:
  1. `is_admin()`. Khóa booking bằng `for update`. Booking phải `pending`.
  2. Booking có `preferred_driver_id` (khách đặt riêng) thì báo `PREFERRED_BOOKING`. Lý do: `dispatch_booking` (018:33-62) không bao giờ chuyển loại chuyến này sang tài xế khác, và khách mới là người quyết định.
  3. Chuyển offer `pending` hiện có của chuyến sang `cancelled`, để giữ ràng buộc "mỗi chuyến một offer pending" (010:49-50).
  4. Insert offer `is_private = true` (bỏ qua ràng buộc "mỗi tài xế một offer công khai", 015:221-223). Copy đủ cột snapshot như `dispatch_booking`. Gặp trùng `unique (booking_id, driver_id)` (tài xế từng được mời) thì `on conflict do update` set `status='pending'`, `expires_at`, `created_at = now()`, `responded_at = null`. Phải đặt lại `created_at` vì driver_app tính đếm ngược bằng `expires_at - created_at`.
  5. Ghi `admin_audit_log`.
- Hết hạn hoặc bị từ chối: `expire_offers` / `decline_offer` tự gọi `dispatch_booking`, nên chuyến quay về điều phối thường mà không cần thêm code.
- Phải kiểm khi viết:
  - Trigger `booking_offers_sync_preferred` (015:376-400) set `preferred_state='accepted'` cho **mọi** offer riêng được nhận. Với chuyến thường cột này đang `null`. Cần kiểm tra `dispatch_booking` và user_app không đọc nhầm (018:33 chỉ xét nhánh này khi `preferred_driver_id is not null`).
  - Kiểm tra driver_app hiện offer `is_private` thế nào (nhãn "Khách đặt riêng", thời gian 3 phút). Nếu nhãn sai thì thêm cột `booking_offers.source text default 'auto'` (giá trị `'admin'`) và hỏi user trước khi sửa driver_app.
- UI: nút "Chỉ định tài xế" (`IoFlash`) chỉ hiện với chuyến `pending`.
  - Modal shadcn Dialog (radius 20, overlay `rgba(0,0,0,0.4)`), polling ứng viên 10s, sắp theo khoảng cách.
  - Mỗi dòng: tên, chip loại xe, khoảng cách, "vị trí X giây trước", sao, cảnh báo.
  - Chọn xong bấm "Gửi lời mời" (nền `#0047FF`). Modal không đóng trước khi RPC trả kết quả.
  - Thành công thì toast. Cột Điều phối của dòng chuyến đổi theo Realtime: chờ tài xế X nhận, rồi Đã nhận / Hết hạn.

**Xong khi:**
- Tạo chuyến từ user_app thì dòng mới hiện trong 1-2 giây, không cần F5.
- Ép offer cho tài xế B: driver_app của B hiện modal Radar, B bấm Nhận thì dòng chuyển "Đã nhận".
- Ép offer cho tài xế đang bận thì nút bị khóa.
- Gọi `admin_force_offer` bằng tài khoản user thường thì bị từ chối với lỗi `42501`.

---

## [PHASE 3] Bảo dưỡng & Đăng kiểm (cầu nối Khách → Admin → Tài xế)

### 3A. Luồng thật trong DB
`maintenance_appointments` là bảng độc lập, không có `booking_id`. Các bước:

1. **Khách tạo đơn** (`user_app/src/screens/MaintenanceConfirmScreen.js:88-89`): `status='pending'`, `transport_fee` và `repair_quote` là `null` (policy 007:2-11).
2. **Admin báo giá**: nhập `transport_fee` và `repair_quote`, chuyển `status → 'quoted'`. CHECK 006:26-28 bắt buộc có `repair_quote` khi ở `quoted`. Hiện **chưa có đường nào** làm bước này ngoài SQL Editor.
3. **Khách duyệt** ở ActivityScreen: `quoted → confirmed` và ghi `customer_approved_at` (policy 006:57-65). Khách hủy được khi `pending|quoted` và tài xế chưa lấy xe.
4. **Tài xế nhận đơn**: `list_open_maintenance` (014) hiện các đơn có `driver_id is null and status in ('pending','quoted','confirmed')`, nên tài xế có thể nhận đơn **trước khi** khách duyệt giá.
5. **Tài xế đi theo `driver_stage`**: `accepted → arrived → picked_up` (ảnh nhận xe, status thành `in_progress`) `→ at_center → returning → delivered` (ảnh trả xe, status thành `completed`).
6. **Thanh toán**: trigger 019:659 tính tiền bằng `repair_quote + transport_fee` (khi không có thì dùng `total_price`).

### 3B. SQL bổ sung vào 023
- `admin_quote_maintenance(p_id, p_transport_fee numeric, p_repair_quote numeric, p_note text default null)`:
  - `is_admin()`. Khóa dòng bằng `for update`.
  - Chỉ cho phép khi `status in ('pending','quoted')`. Gửi lại khi đang `quoted` là sửa báo giá, và `customer_approved_at` phải về `null`.
  - Cả hai số phải `>= 0` và `repair_quote > 0`.
  - Set `status='quoted'`, `updated_at = now()`. Ghi `admin_audit_log` (lưu giá cũ và giá mới).
  - Đơn đã `confirmed` trở đi thì báo `QUOTE_LOCKED`.
- `admin_cancel_maintenance(p_id, p_reason)`: chỉ cho phép khi `driver_stage is null or in ('accepted','arrived')`, giống điều kiện khách hủy ở 014:119-127. Ghi audit.
- **Chưa quyết, hỏi user khi làm Phase 3:**
  - Có chặn tài xế nhận đơn trước khi khách duyệt giá không? Việc này đổi `list_open_maintenance` và ảnh hưởng driver_app.
  - `total_price` có nghĩa gì khi đã có báo giá? Mặc định: không ghi đè.

### 3C. UI
- Tab Bảo dưỡng · Đăng kiểm hộ (`service_type` `periodic|inspection`), chip trạng thái theo mục 1.4. Badge đỏ đếm số đơn `pending` (cần báo giá).
- Bảng: Mã, Loại, Khách (`customer_name`, `customer_phone`), Xe (`vehicle_name`, `license_plate`), Trung tâm (`center_name`), Hẹn (`scheduled_at`), Báo giá, Trạng thái, Tài xế + `driver_stage`.
- Realtime: channel `admin_maintenance`, nghe `maintenance_appointments` (đã có trong publication, 014:556-565).
- Drawer chi tiết:
  - Thông tin xe, địa chỉ đón, gói (`package_name`, `base_price`, `vat_amount`, `total_price`).
  - Stepper `driver_stage` 6 bước.
  - Ảnh bàn giao (Phase 4).
- **Form báo giá** (react-hook-form + zod, hỏi trước khi cài; hoặc state thường nếu không cài):
  - Ô "Phí vận chuyển" và ô "Chi phí sửa chữa". Nhập số, hiển thị dạng `formatPrice`, không cho âm.
  - Ghi chú gửi khách.
  - Ô "Tổng khách trả" tự tính bằng tổng hai ô, cùng công thức với 019:659.
  - Nút "Gửi báo giá" (`#0047FF`). Dialog xác nhận nếu đây là lần sửa giá đã gửi.
  - Form chỉ mở được khi `pending|quoted`. Ngoài ra chỉ đọc, kèm nhãn "Đã khóa báo giá".
  - Nhãn khách thấy sau khi gửi: "Cần duyệt báo giá" (`ActivityScreen.js:143-151` đọc `repair_quote` và `transport_fee`).

**Xong khi:**
- Khách tạo đơn thì admin thấy ngay.
- Admin gửi báo giá thì ActivityScreen của khách hiện "Cần duyệt báo giá" với đúng số tiền. Khách duyệt thì admin thấy "Đã duyệt báo giá".
- Tài xế nhận đơn thì `driver_stage` cập nhật realtime.
- Gửi báo giá cho đơn `confirmed` bị từ chối.

---

## [PHASE 4] Ảnh bàn giao (bằng chứng giao nhận)

### 4A. Nguồn dữ liệu thật
| Bảng | Khi nào có | Cột |
|---|---|---|
| `booking_handovers` (011:10-30) | `hire_driver`, bắt buộc khi `arrived→in_progress` (pickup) và `in_progress→completed` (return) | `booking_id, phase, photo_paths text[4], checklist jsonb {paint_scratch, fuel_level_percent, note}, created_by, created_at` |
| `maintenance_handovers` (014:70-90) | bảo dưỡng/đăng kiểm, lúc `picked_up` (pickup) và `delivered` (return) | `appointment_id, phase, photo_paths text[4], checklist, created_by, created_at` |

Ảnh nằm ở bucket private `booking-proofs`, đường dẫn `<id>/<uid>/<phase>-<front|rear|left|right>-<ts>.jpg`. Góc chụp lấy từ tên file.

### 4B. Dữ liệu
- `services/handoverService.ts`:
  - `getHandovers(kind: 'booking'|'maintenance', id)` trả `{ pickup, return }`.
  - `signPaths(paths)` gọi `storage.from('booking-proofs').createSignedUrls(paths, 600)`. Cần policy SELECT storage cho admin ở 1A.
  - Signed URL hết hạn sau 10 phút thì ký lại khi mở lại gallery. Không lưu URL.
- Trang "Ảnh bàn giao": danh sách các chuyến/đơn có handover, lọc theo loại, khoảng ngày và mã. Dữ liệu từ view `admin_handovers_v` (union 2 bảng, security invoker) trong 023.

### 4C. UI Gallery Viewer
- Bố cục so sánh: 2 cột **Nhận xe** | **Trả xe**, mỗi cột lưới 2×2 theo góc Trước · Sau · Trái · Phải. Hai ảnh cùng góc nằm thẳng hàng để dễ so.
- Mỗi ảnh hiện nhãn góc và giờ chụp (`created_at` của handover; tên file có `ts` của từng ảnh).
- Dưới mỗi cột là checklist:
  - Trầy sơn: Có/Không, badge danger hoặc success.
  - Xăng: thanh % (`fuel_level_percent`).
  - Ghi chú.
  - Chênh lệch xăng giữa nhận và trả: tô amber nếu giảm.
- Lightbox (Dialog toàn màn): phóng to/thu nhỏ, kéo để xem, phím ← → chuyển ảnh.
  - Nút "So sánh cạnh nhau" mở ảnh pickup và return cùng góc song song.
  - Nút tải ảnh gốc.
- Thiếu phase (ví dụ chưa trả xe) thì cột đó hiện trạng thái rỗng "Chưa bàn giao". Path lỗi hoặc object đã bị xóa thì hiện ô xám "Không tải được ảnh".
- Gọi từ Drawer của Phase 2 và Phase 3 bằng cùng một component `HandoverGallery`.
- Chỉ đọc. Admin không xóa hay sửa ảnh.

**Xong khi:**
- Chuyến `hire_driver` đã hoàn thành hiện đủ 8 ảnh và 2 checklist.
- Đơn bảo dưỡng `delivered` cũng hiện đủ.
- Tài khoản không phải admin không tạo được signed URL cho ảnh của người khác.

---

## [PHASE 5] Tài xế & hồ sơ (eKYC)

### 5A. Dữ liệu thật
- Thông tin tài xế:
  - `drivers` (007, 009, 014, 015, 016): `license_number, license_class, vehicle_plate, vehicle_make, vehicle_model, vehicle_seats, vehicle_type, national_id, status, is_online, lat, lng, location_updated_at, active_services, driver_code, created_at`.
  - Join `profiles` (`full_name, email, phone, avatar_url`) qua `drivers.id = profiles.id`. FK có sẵn (007:15), nên PostgREST embed được.
- eKYC hiện chỉ có **số** CCCD và GPLX. Không có ảnh giấy tờ (theo memory, đăng ký đã được làm gọn). Phase 5 duyệt dựa trên dữ liệu này. Muốn có ảnh giấy tờ thì đó là tính năng mới, phải sửa cả driver_app, nên hỏi user riêng.
- Điểm:
  - `driver_recent_rating` (022): trung bình 10 chuyến gần nhất, mặc định 4,5.
  - Số chuyến `completed`.
  - Tỷ lệ hủy, tính từ `booking_cancellations` (012).
- Lưu ý: 013 bật **tự duyệt** (`driver_settings.auto_approve = true`), nên danh sách "Chờ duyệt" có thể trống.

### 5B. SQL bổ sung vào 023
- View `admin_drivers_v` (security invoker): `drivers` + `profiles` + `driver_recent_rating(id)` + số chuyến hoàn thành + số chuyến bị hủy và số lần hủy không lý do trên 10 chuyến gần nhất + tổng số lượt đánh giá. `driver_recent_rating` đã bị revoke với `authenticated`; view chạy bằng quyền người gọi nên sẽ lỗi. Cách xử lý: viết hàm `admin_driver_stats()` security definer, có kiểm tra `is_admin()`.
- `admin_set_driver_status(p_driver_id, p_status, p_reason)`:
  - Chuyển hợp lệ: `pending → approved`, `approved → suspended`, `suspended → approved`.
  - Khi `approved`: đặt `profiles.role = 'driver'` giống `approve_driver` (009:134-159). Không đổi role của admin.
  - Khi `suspended`:
    - `is_online = false`.
    - Chuyển các `booking_offers` pending của tài xế sang `cancelled`, rồi gọi `dispatch_booking` cho các chuyến đó để mời tài xế khác.
    - Nếu tài xế đang có chuyến `accepted|arrived|in_progress` hoặc đơn bảo dưỡng đang chạy thì báo `DRIVER_HAS_ACTIVE_JOB`. Admin phải xử lý chuyến đó trước, không tự hủy giữa chừng.
  - Ghi `admin_audit_log`, kèm lý do.
  - Đã có sẵn: khi `suspended`, tài xế không update được `drivers` (007:41-44), `accept_offer` báo `DRIVER_NOT_AVAILABLE`, và `dispatch_booking` bỏ qua tài xế đó.
- `admin_set_auto_approve(boolean)`: gói lại `set_driver_auto_approve` (009:63-74), có kiểm tra `is_admin()`.

### 5C. UI
- Tab: Chờ duyệt · Đang hoạt động · Đã khóa · Tất cả. Công tắc "Tự động duyệt tài xế mới" ở góc phải (Dialog xác nhận).
- Bảng: Avatar + tên, Mã `DP…`, SĐT, Loại xe + biển số, Dịch vụ đang bật (icon nhỏ theo mục 1.4), Online (chấm xanh, kèm "cập nhật X phút trước"), Điểm ★, Số chuyến, Tỷ lệ hủy, Trạng thái, Thao tác.
- Cột điểm tô danger khi `< 3.5` và có ít nhất 5 lượt đánh giá. Mặc định 4,5 không tính là lượt thật. Đây chỉ là **gợi ý khóa**: admin luôn bấm tay, không tự khóa. Ngưỡng là hằng số trong `constants/`, hỏi user trước khi chốt.
- Drawer hồ sơ:
  - Thông tin CCCD/GPLX/xe.
  - 10 đánh giá gần nhất (sao + `comment`, từ `booking_ratings`).
  - Lịch sử hủy.
  - Lịch sử thay đổi trạng thái (lấy từ `admin_audit_log`).
- Nút:
  - "Duyệt" (success).
  - "Khóa tài khoản" (danger). Bắt buộc nhập lý do. Dialog hiện điểm và tỷ lệ hủy để admin cân nhắc.
  - "Mở khóa".

**Xong khi:**
- Khóa tài xế đang online: driver_app không bật online lại được và không nhận được offer mới. Chuyến mới tự đi sang tài xế khác.
- Mở khóa thì tài xế hoạt động lại.
- Khóa tài xế đang chở khách thì bị chặn kèm thông báo.

---

## 3. Thứ tự giao việc
1. **Phase 1:** viết `023_admin.sql` phần nền (1A), user chạy SQL, rồi dựng project, layout và auth.
2. **Phase 2 đến 5:** mỗi phase gồm (a) phần SQL nối thêm vào `023_admin.sql` (hoặc tách `024`, `025`… nếu 023 đã chạy trên DB thật), (b) user chạy SQL, (c) làm UI.
3. SQL viết lại an toàn khi chạy nhiều lần (`create or replace`, `drop policy if exists`). Trước khi user chạy, kiểm thử trên PGlite giống quy trình của 019-022.
4. Cập nhật `user_app/CLAUDE.md` (mục migrations) và thêm `admin_web/README.md` (cách tạo admin, cổng 8084, `.env`).

## 4. Verification
- **SQL (PGlite hoặc Supabase dev):**
  - User thường gọi từng RPC `admin_*` thì nhận `42501`.
  - Admin đọc được mọi bảng ở 1A. User thường vẫn chỉ đọc được dữ liệu của mình (chạy lại các kiểm tra RLS cũ).
  - `admin_force_offer`:
    - Booking không ở `pending` thì bị từ chối.
    - Chuyến đặt riêng thì báo `PREFERRED_BOOKING`.
    - Mời lại tài xế cũ thì hoạt động.
    - Sau khi gọi, chuyến có đúng 1 offer pending.
  - `admin_quote_maintenance`: CHECK 006 được giữ. Đơn `confirmed` báo `QUOTE_LOCKED`.
  - `admin_set_driver_status`: khóa tài xế thì offer pending bị hủy và chuyến được điều phối lại.
- **Build:** `npm run build` và `npm run lint` sạch. `tsc --noEmit` không lỗi. Grep không còn `lucide-react` và không có `service_role` trong `admin_web/`.
- **End-to-end** (user_app 8081, driver_app 8082, admin_web 8084, chạy song song):
  - Đặt xe → dòng hiện realtime → ép offer → tài xế nhận → hoàn thành.
  - `hire_driver`: hoàn thành chuyến rồi xem 8 ảnh trong gallery.
  - Đặt bảo dưỡng → admin báo giá → khách duyệt → tài xế giao xe → xem ảnh.
  - Khóa / mở khóa tài xế.
- **UI:** dùng headless Chrome (DevTools) chụp từng trang, so màu với mục 1.1 (đã dùng cách này để kiểm thử bản đồ ở driver_app).
