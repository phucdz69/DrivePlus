-- Migration 022: booking_stops
-- Them toi da 2 diem dung cho dat xe loai car.
-- Gia tung diem dung (stop_fee) cau hinh trong pricing_rules, khong hard-code.

begin;

-- ============================================================================
-- a. Them cot stops vao bookings
-- ============================================================================
alter table public.bookings
  add column if not exists stops jsonb not null default '[]'::jsonb;

-- Kiem tra: phai la mang JSON voi toi da 2 phan tu (DB giu gioi han 2 de con du dia
-- khi hang so MAX_STOPS phia backend duoc nang len sau nay)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and conname = 'bookings_stops_check'
  ) then
    alter table public.bookings
      add constraint bookings_stops_check
      check (
        jsonb_typeof(stops) = 'array'
        and jsonb_array_length(stops) <= 2
      );
  end if;
end;
$$;

-- ============================================================================
-- b. Them cot stop_fee vao pricing_rules
-- ============================================================================
alter table public.pricing_rules
  add column if not exists stop_fee bigint not null default 5000 check (stop_fee >= 0);

-- ============================================================================
-- c. Quyen SELECT cho cot stops
-- authenticated da co SELECT tren bookings theo bang (khong theo cot), da xac nhan
-- bang information_schema.table_privileges. Khong can grant them.
-- ============================================================================

-- ============================================================================
-- d. Viet lai my_active_offers (tai xe): them truong stops o cuoi
-- Than ham giu nguyen ban dang chay trong DB, chi them b.stops.
-- ============================================================================
drop function if exists public.my_active_offers();

create function public.my_active_offers()
returns table (
  offer_id uuid,
  booking_id uuid,
  expires_at timestamptz,
  service_type text,
  car_type text,
  pickup_address text,
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_address text,
  dropoff_lat double precision,
  dropoff_lng double precision,
  distance_km numeric,
  estimated_price numeric,
  scheduled_at timestamptz,
  note text,
  stops jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, b.id, o.expires_at, b.service_type, b.car_type,
         b.pickup_address, b.pickup_lat, b.pickup_lng,
         b.dropoff_address, b.dropoff_lat, b.dropoff_lng,
         b.distance_km, b.estimated_price, b.scheduled_at, b.note,
         b.stops
  from public.booking_offers o
  join public.bookings b on b.id = o.booking_id
  where o.driver_id = auth.uid()
    and o.status = 'offered'
    and o.expires_at > now()
    and b.status = 'pending'
  order by o.offered_at desc;
$$;

revoke execute on function public.my_active_offers() from public, anon;
grant execute on function public.my_active_offers() to authenticated;

-- ============================================================================
-- d2. Viet lai my_current_trip (tai xe): them truong stops o cuoi
-- Than ham giu nguyen ban dang chay trong DB, chi them b.stops.
-- ============================================================================
drop function if exists public.my_current_trip();

create function public.my_current_trip()
returns table (
  booking_id uuid,
  status text,
  service_type text,
  car_type text,
  pickup_address text,
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_address text,
  dropoff_lat double precision,
  dropoff_lng double precision,
  scheduled_at timestamptz,
  distance_km numeric,
  estimated_price numeric,
  payment_method text,
  note text,
  details jsonb,
  customer_name text,
  customer_phone text,
  arrived_at timestamptz,
  started_at timestamptz,
  stops jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.status, b.service_type, b.car_type,
         b.pickup_address, b.pickup_lat, b.pickup_lng,
         b.dropoff_address, b.dropoff_lat, b.dropoff_lng,
         b.scheduled_at, b.distance_km, b.estimated_price,
         b.payment_method, b.note, b.details,
         p.full_name, p.phone,
         b.arrived_at, b.started_at,
         b.stops
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  where b.driver_id = auth.uid()
    and b.status in ('accepted', 'arrived', 'in_progress')
  order by b.updated_at desc
  limit 1;
$$;

revoke execute on function public.my_current_trip() from public, anon;
grant execute on function public.my_current_trip() to authenticated;

-- ============================================================================
-- e. Ham khach my_trip_driver KHONG doi
-- ============================================================================

commit;