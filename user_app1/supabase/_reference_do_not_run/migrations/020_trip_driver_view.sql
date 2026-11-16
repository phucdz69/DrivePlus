-- Migration 020: trip_driver_view
-- Cung cấp hàm bảo mật cho khách hàng xem thông tin và vị trí GPS của tài xế đang đón/chở mình

-- ============================================================================
-- 1. HÀM XEM THÔNG TIN TÀI XẾ CỦA CHUYẾN ĐI (my_trip_driver)
-- ============================================================================
create or replace function public.my_trip_driver_for_user(
  p_booking uuid,
  p_user uuid
)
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
  location_updated_at timestamptz,
  booking_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.full_name as driver_name,
    p.phone as driver_phone,
    d.vehicle_plate,
    d.vehicle_make,
    d.vehicle_model,
    d.vehicle_seats,
    public.driver_recent_rating(d.id) as rating,
    d.lat,
    d.lng,
    d.location_updated_at,
    b.status as booking_status
  from public.bookings b
  join public.drivers d on d.id = b.driver_id
  join public.profiles p on p.id = d.id
  where b.id = p_booking
    and b.user_id = p_user
    and b.driver_id is not null
    and b.status in ('accepted', 'arrived', 'in_progress');
$$;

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
  location_updated_at timestamptz,
  booking_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.my_trip_driver_for_user(p_booking, auth.uid());
$$;

-- Phân quyền
revoke execute on function public.my_trip_driver_for_user(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.my_trip_driver(uuid) from public, anon;
grant execute on function public.my_trip_driver(uuid) to authenticated;

