-- 022: RPC chỉ đọc cho khách xem tài xế của chuyến (user_app1 dùng). Chạy SAU 016.
-- Cột trả về khớp với user_app1 (bản gốc ở user_app1/supabase/migrations/011_current_trip.sql và 020_trip_driver_view.sql).
-- Chỉ đọc, không đổi bảng hay hàm nào mà driver_app/user_app cũ dùng (get_my_booking_driver, get_my_driver_location vẫn giữ nguyên).
-- Chạy lại nhiều lần vẫn an toàn.

-- Điểm đánh giá trung bình 10 chuyến gần nhất (mặc định 4,5 khi chưa có), giống cách dispatch_booking chấm điểm.
create or replace function public.driver_recent_rating(p_driver uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(coalesce((
    select avg(r.rating) from (
      select rating from public.booking_ratings
       where driver_id = p_driver
       order by created_at desc
       limit 10
    ) r
  ), 4.5), 2);
$$;

revoke execute on function public.driver_recent_rating(uuid) from public, anon, authenticated;

-- Tab Hoạt động: thông tin tài xế của chuyến (kể cả chuyến đã hoàn thành). Tọa độ chỉ trả khi chuyến còn chạy.
create or replace function public.my_booking_driver(p_booking uuid)
returns table (
  driver_name text,
  vehicle_plate text,
  vehicle_make text,
  vehicle_model text,
  vehicle_seats int,
  rating numeric,
  completed_trips bigint,
  driver_lat double precision,
  driver_lng double precision,
  location_updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.full_name, d.vehicle_plate, d.vehicle_make, d.vehicle_model, d.vehicle_seats,
         public.driver_recent_rating(d.id),
         (select count(*) from public.bookings x where x.driver_id = d.id and x.status = 'completed'),
         case when b.status in ('accepted', 'arrived', 'in_progress') then d.lat end,
         case when b.status in ('accepted', 'arrived', 'in_progress') then d.lng end,
         d.location_updated_at
    from public.bookings b
    join public.drivers d on d.id = b.driver_id
    join public.profiles p on p.id = d.id
   where b.id = p_booking
     and b.user_id = auth.uid()
     and b.status in ('accepted', 'arrived', 'in_progress', 'completed');
$$;

revoke execute on function public.my_booking_driver(uuid) from public, anon;
grant execute on function public.my_booking_driver(uuid) to authenticated;

-- Màn Theo dõi chuyến: tài xế, SĐT và vị trí, chỉ khi chuyến đang accepted/arrived/in_progress.
create or replace function public.my_trip_driver(p_booking uuid)
returns table (
  driver_name text,
  driver_phone text,
  vehicle_plate text,
  vehicle_make text,
  vehicle_model text,
  vehicle_seats int,
  rating numeric,
  lat double precision,
  lng double precision,
  heading double precision,
  location_updated_at timestamptz,
  booking_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.full_name, p.phone, d.vehicle_plate, d.vehicle_make, d.vehicle_model, d.vehicle_seats,
         public.driver_recent_rating(d.id),
         d.lat, d.lng, d.heading, d.location_updated_at, b.status
    from public.bookings b
    join public.drivers d on d.id = b.driver_id
    join public.profiles p on p.id = d.id
   where b.id = p_booking
     and b.user_id = auth.uid()
     and b.status in ('accepted', 'arrived', 'in_progress');
$$;

revoke execute on function public.my_trip_driver(uuid) from public, anon;
grant execute on function public.my_trip_driver(uuid) to authenticated;
