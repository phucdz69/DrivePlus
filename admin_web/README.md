# DrivePlus admin_web

Trang quản trị cho hệ sinh thái DrivePlus (Vite + React + TypeScript + Tailwind v4 + shadcn). Dùng chung DB Supabase với `user_app`, `user_app1`, `driver_app`. Kế hoạch đầy đủ: `../ADMIN_MASTER_PLAN.md`.

## Chạy

1. `cp .env.example .env.local`, điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (cùng giá trị với `user_app/.env`). Chỉ dùng anon key, không bao giờ đưa service role key vào đây.
2. `npm install`, rồi `npm run dev`. Trang chạy ở http://localhost:8084.

## Cấp quyền admin

1. Chạy `../user_app/supabase/migrations/023_admin.sql` trong Supabase SQL Editor (sau 001-022).
2. Tạo tài khoản bằng cách đăng ký một tài khoản thường (ví dụ trong user_app), rồi chạy:

   ```sql
   update public.profiles set role = 'admin' where email = 'email-cua-ban@example.com';
   ```

3. Đăng nhập ở /login. Tài khoản không phải admin bị từ chối. Việc chặn thật nằm ở DB (`is_admin()` + RLS), guard ở trình duyệt chỉ để cải thiện trải nghiệm.

## Quy ước

- Màu, radius, shadow lấy từ `driver_app/src/theme` (gom từ user_app), khai báo ở `src/index.css`. Chỉ có giao diện sáng; sidebar và header tối dùng slate900/800.
- Icon: `react-icons/io5` (Ionicons như mobile). Không dùng lucide.
- Mọi lệnh gọi Supabase nằm trong `src/services/`, trả `{ data, error }`. Trang không gọi Supabase trực tiếp.
