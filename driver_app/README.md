# DrivePlus Driver

Ứng dụng tài xế của hệ sinh thái DrivePlus. Dùng chung backend Supabase với `user_app`.

- Expo SDK 58, React Native 0.88, React Navigation 7 (không dùng Expo Router).
- Kế hoạch và quy ước: [driver_app_PLAN.md](driver_app_PLAN.md).
- Bản đồ: Goong qua `react-native-webview`.

## Cài đặt

```bash
npm install          # .npmrc đã bật legacy-peer-deps
```

Tạo file `.env` (cùng khóa với user_app, nhận riêng, không commit):

```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_GOONG_API_KEY=
EXPO_PUBLIC_GOONG_MAPTILES_KEY=
```

Sau khi sửa `.env`, chạy lại với `npx expo start -c`.

## Chạy

`npm start` (hoặc `npm run web`) chạy ở cổng 8082, để chạy song song với user_app ở cổng 8081 khi test đặt/nhận chuyến.

- Expo Go SDK 58: chạy được phần lớn luồng, GPS chỉ cập nhật khi app đang mở.
- Dev build (`npx expo run:android` hoặc `run:ios`): cần cho định vị nền khi khóa màn hình.

## Backend

Chạy các migration 009 đến 012 trong `supabase/migrations/` bằng SQL Editor. Xem `supabase/README.md` để biết thứ tự chạy, cách duyệt tài xế và các điều kiện để nhận chuyến. `supabase/_legacy_do_not_run/` là SQL cũ, không chạy.

## Kiểm thử

```bash
npm test             # test thuần cho rideMachine và handoverReducer
npx expo lint
npx expo-doctor
```
