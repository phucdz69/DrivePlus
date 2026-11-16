-- 016: Theo dõi tài xế trên bản đồ khi đang có chuyến (màn "Theo dõi chuyến" của user_app).
-- Chạy SAU 015. Chạy lại nhiều lần vẫn an toàn.
--
-- Vị trí tài xế tới khách theo hai đường:
--   1. Broadcast `driver_tracking_<bookingId>` (mượt, gần như tức thì; cần policy Realtime ở 011).
--   2. RPC get_my_driver_location bên dưới: khách hỏi vị trí gần nhất của tài xế mỗi vài giây. Đây là đường dự phòng
--      luôn chạy được, kể cả khi Realtime Authorization chưa cấu hình.

-- Hướng di chuyển của tài xế (độ, 0 = bắc) để xoay mũi tên.
alter table public.drivers add column if not exists heading double precision;

-- Tài xế tự ghi hướng cùng với vị trí (grant cột của 007 và 014 vẫn giữ nguyên).
grant update (heading) on public.drivers to authenticated;

-- Vị trí gần nhất của tài xế trong chuyến của chính khách (không lộ vị trí khi chuyến chưa nhận hoặc đã kết thúc).
create or replace function public.get_my_driver_location(p_booking_id uuid)
returns table (lat double precision, lng double precision, heading double precision, updated_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select d.lat, d.lng, d.heading, d.location_updated_at
    from public.bookings b
    join public.drivers d on d.id = b.driver_id
   where b.id = p_booking_id
     and b.user_id = auth.uid()
     and b.status in ('accepted', 'arrived', 'in_progress');
$$;

revoke execute on function public.get_my_driver_location(uuid) from public, anon;
grant  execute on function public.get_my_driver_location(uuid) to authenticated;
