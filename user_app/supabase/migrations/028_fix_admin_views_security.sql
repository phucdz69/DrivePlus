-- 028_fix_admin_views_security.sql
-- Khắc phục cảnh báo bảo mật UNRESTRICTED trên Supabase Dashboard:
-- 1. Bật security_invoker = true để view tuân thủ Row-Level Security (RLS).
-- 2. Thêm điều kiện where public.is_admin() để chặn tuyệt đối người dùng thường đọc trộm dữ liệu.
-- 3. Thu hồi toàn bộ quyền từ 'anon' và 'public', chỉ cho phép tài khoản Admin đã đăng nhập.

begin;

-- 1. Tái tạo view admin_bookings_v an toàn
create or replace view public.admin_bookings_v
with (security_invoker = true)
as
select
  b.id,
  b.user_id,
  b.driver_id,
  b.service_type,
  b.status,
  b.pickup_address,
  b.pickup_lat,
  b.pickup_lng,
  b.dropoff_address,
  b.dropoff_lat,
  b.dropoff_lng,
  b.scheduled_at,
  b.car_type,
  b.estimated_price,
  b.distance_km,
  b.payment_method,
  b.note,
  coalesce(b.stops, '[]'::jsonb) as stops,
  b.details,
  b.created_at,
  b.accepted_at,
  b.arrived_at,
  b.started_at,
  b.completed_at,
  -- Thông tin khách hàng
  cp.full_name as customer_name,
  cp.phone as customer_phone,
  cp.email as customer_email,
  -- Thông tin tài xế
  dp.full_name as driver_name,
  dp.phone as driver_phone,
  d.vehicle_plate,
  d.vehicle_make,
  d.vehicle_model,
  d.lat as driver_lat,
  d.lng as driver_lng,
  d.heading as driver_heading,
  -- Lời mời đang chờ
  o.id as pending_offer_id,
  o.driver_id as pending_offer_driver_id,
  o.expires_at as pending_offer_expires_at,
  po_p.full_name as pending_driver_name
from public.bookings b
left join public.profiles cp on cp.id = b.user_id
left join public.profiles dp on dp.id = b.driver_id
left join public.drivers d on d.id = b.driver_id
left join lateral (
  select id, driver_id, expires_at
    from public.booking_offers
   where booking_id = b.id and status = 'pending' and expires_at > now()
   order by created_at desc
   limit 1
) o on true
left join public.profiles po_p on po_p.id = o.driver_id
where public.is_admin();

-- 2. Tái tạo view admin_drivers_v an toàn
create or replace view public.admin_drivers_v
with (security_invoker = true)
as
select
  d.id,
  p.full_name,
  p.phone,
  p.email,
  p.avatar_url,
  d.driver_code,
  d.license_number,
  d.license_class,
  d.national_id,
  d.vehicle_plate,
  d.vehicle_make,
  d.vehicle_model,
  d.vehicle_seats,
  d.vehicle_type,
  d.status,
  d.is_online,
  d.lat,
  d.lng,
  d.heading,
  d.location_updated_at,
  d.active_services,
  d.created_at,
  d.updated_at,
  coalesce((
    select round(avg(r.rating)::numeric, 1)
      from public.booking_ratings r
     where r.driver_id = d.id
  ), 4.8) as rating,
  coalesce((
    select count(*)
      from public.bookings b
     where b.driver_id = d.id and b.status = 'completed'
  ), 0) as completed_trips,
  (
    exists (
      select 1 from public.bookings b
       where b.driver_id = d.id and b.status in ('accepted', 'arrived', 'in_progress')
    )
    or exists (
      select 1 from public.maintenance_appointments m
       where m.driver_id = d.id and m.driver_stage in ('accepted', 'arrived', 'picked_up', 'returning')
    )
  ) as is_busy
from public.drivers d
join public.profiles p on p.id = d.id
where public.is_admin();

-- 3. Khóa chặt quyền truy cập ở tầng API
-- Thu hồi quyền từ anon (chưa đăng nhập) và public
revoke all on public.admin_bookings_v from anon, public;
revoke all on public.admin_drivers_v from anon, public;

-- Chỉ cấp quyền select cho người dùng đã xác thực (nhưng vẫn phải qua filter where public.is_admin())
grant select on public.admin_bookings_v to authenticated;
grant select on public.admin_drivers_v to authenticated;

commit;
