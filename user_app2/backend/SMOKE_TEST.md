# Hướng dẫn Smoke Test Backend DrivePlus (Windows CMD)

Tài liệu này chứa các lệnh `curl` chạy trên **Windows Command Prompt (`cmd.exe`)** để kiểm tra các API endpoint của backend Node.js (`http://localhost:4000`).

---

## 1. Chuẩn bị

Khởi động backend server:
```cmd
cd DrivePlus\backend
npm run dev
```

---

## 2. Các lệnh curl kiểm tra

### Test 1: Kiểm tra `/health` (không cần auth)
```cmd
curl -i http://localhost:4000/health
```
**Kết quả mong đợi:**
```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"ok":true}
```

---

### Test 2: `/maps/autocomplete` KHÔNG có token (phải trả về 401)
```cmd
curl -i "http://localhost:4000/maps/autocomplete?input=hanoi"
```
**Kết quả mong đợi:**
```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json; charset=utf-8

{"error":"Thiếu token"}
```

---

### Test 3: `/maps/autocomplete` CÓ token
```cmd
curl -i -H "Authorization: Bearer YOUR_ACCESS_TOKEN" "http://localhost:4000/maps/autocomplete?input=hanoi"
```
Hoặc gán biến môi trường trong cmd rồi gọi:
```cmd
set TOKEN=YOUR_ACCESS_TOKEN
curl -i -H "Authorization: Bearer %TOKEN%" "http://localhost:4000/maps/autocomplete?input=hanoi"
```
**Kết quả mong đợi:**
```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"predictions":[...],"status":"OK"}
```

---

## 3. Cách lấy `access_token` để test

Bạn có thể lấy `access_token` của một user đã đăng ký bằng một trong các cách sau:

### Cách A: Lấy trực tiếp từ Supabase Auth API bằng curl (Nhanh nhất)
Chạy lệnh sau trong cmd (thay thế URL project Supabase, Supabase ANON KEY, email và password của một tài khoản test trong hệ thống):

```cmd
curl -X POST "https://<PROJECT_ID>.supabase.co/auth/v1/token?grant_type=password" ^
  -H "apikey: <SUPABASE_ANON_KEY>" ^
  -H "Content-Type: application/json" ^
  -d "{\"email\":\"ban@example.com\",\"password\":\"mat_khau_cua_ban\"}"
```
Trong JSON phản hồi, copy toàn bộ chuỗi nằm trong trường `"access_token": "eyJhbGciOi..."`.

### Cách B: Lấy từ App Expo đang chạy
Khi ứng dụng DrivePlus đã đăng nhập trên máy ảo hoặc thiết bị:
1. Mở file [App.js](file:///d:/Demo_Final/DrivePlus/App.js) hoặc nơi khởi tạo auth, thêm tạm dòng log:
   ```javascript
   import { supabase } from './src/lib/supabase';
   const { data: { session } } = await supabase.auth.getSession();
   console.log('JWT_ACCESS_TOKEN:', session?.access_token);
   ```
2. Xem màn hình terminal Metro Bundler hoặc DevTools để copy chuỗi token.

### Cách C: Tạo user test mới qua Supabase Auth API nếu chưa có user
```cmd
curl -X POST "https://<PROJECT_ID>.supabase.co/auth/v1/signup" ^
  -H "apikey: <SUPABASE_ANON_KEY>" ^
  -H "Content-Type: application/json" ^
  -d "{\"email\":\"testuser@example.com\",\"password\":\"Test123456!\"}"
```
Nếu dự án bật tắt xác nhận email (email confirm disabled), response sẽ trả về ngay `access_token`.

