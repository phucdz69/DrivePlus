# DrivePlus

Ứng dụng mobile đặt xe và chăm sóc xe, xây dựng bằng React Native 0.88, Expo SDK 58, React Navigation và Supabase. Repository riêng tư: partner cần được cấp quyền truy cập trước khi clone.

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

**Windows:** script `npm start` của dự án đặt `EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1` theo cú pháp Windows. Chạy:

```powershell
npm start -- -c
```

**macOS/Linux:** script hiện tại dùng cú pháp Windows nên không chạy trực tiếp. Không cần cài package mới; chạy lệnh tương đương trong shell:

```bash
EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK=1 npx expo start -c
```

Mở Expo Go trên điện thoại và quét QR. `-c` xóa cache Metro, nên dùng sau khi vừa tạo hoặc sửa `.env`.

**Lưu ý SDK 58:** tính đến ngày 28/10/2026, Expo Go SDK 58 chưa có trên App Store/Google Play. Expo Go SDK 57 sẽ không tương thích; cần chờ Expo Go SDK 58 được phát hành trước khi kiểm thử trên iPhone theo cách này.

## Supabase

Các migration `001`–`008` nằm trong `supabase/migrations/` và đã được chạy trên môi trường Supabase hiện tại. Với môi trường mới, chạy lần lượt các migration cần thiết bằng SQL Editor; không chạy lại trên môi trường đã áp dụng.

- **`profiles`**: hồ sơ và role (`user`, `driver`, `admin`). Người dùng không thể tự đổi role.
- **`bookings`**: chuyến `car`, `hire_driver`, `airport`. Khách xem chuyến của mình, tạo chuyến ở trạng thái `pending` chưa có tài xế, và hiện chỉ tự hủy được khi còn `pending`.
- **`maintenance_appointments`**: yêu cầu bảo dưỡng/đăng kiểm, thông tin xe và nhận xe. Khách xem yêu cầu của mình, hủy khi `pending`/`quoted`, và duyệt báo giá; phí vận chuyển/báo giá không do khách tự ghi.
- **`drivers`**: hồ sơ tài xế. Tài xế chỉ xem hồ sơ của mình; chỉ tài xế `approved` được cập nhật `is_online`, `lat`, `lng`. Khách không đọc được bảng này.
- **`booking_ratings`**: mỗi chuyến tối đa một đánh giá. Khách đánh giá chuyến đã `completed` có đúng `driver_id`; khách và tài xế liên quan được xem đánh giá. Đánh giá không sửa/xóa được.

### Trạng thái Driver App

Hiện backend **chưa** cho tài xế đọc hoặc nhận chuyến, gửi lời mời, cập nhật trạng thái chuyến hay dùng Realtime. Tài xế chưa thể tự hủy chuyến qua ứng dụng. Các quy tắc điều phối, hủy chuyến và phí hủy đã được thống nhất nhưng chưa được triển khai; xem backlog `009`–`011` trong [CLAUDE.md](./CLAUDE.md).

### Tạo tài khoản tài xế test

1. Tạo user trong Supabase **Authentication → Users**; trigger sẽ tạo dòng tương ứng trong `profiles`.
2. Trong **Table Editor → profiles**, đổi `role` của đúng user thành `driver`.
3. Trong **Table Editor → drivers**, tạo hồ sơ có `id` bằng UUID của user đó (cũng là `profiles.id`), điền các trường bắt buộc `license_number`, `license_class`. Đặt `status = approved` nếu cần thử quyền bật online/cập nhật vị trí.

Tạo/cập nhật role và hồ sơ test bằng quyền quản trị Supabase, không qua client app. Không đưa mật khẩu hoặc thông tin đăng nhập test vào repository.
