-- 1. Thêm trạng thái arrived và các mốc thời gian
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings
  add constraint bookings_status_check
  check (status in ('pending', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled'));

alter table public.bookings
  add column if not exists arrived_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz;

-- 2. Hàm đổi trạng thái (nội bộ): chỉ đổi khi đúng tài xế của chuyến và đúng trạng thái hiện tại
create or replace function public.advance_trip_for_driver(
  p_booking uuid, p_driver uuid, p_from text, p_to text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows int;
begin
  update public.bookings
  set status = p_to,
      arrived_at = case when p_to = 'arrived' then now() else arrived_at end,
      started_at = case when p_to = 'in_progress' then now() else started_at end,
      completed_at = case when p_to = 'completed' then now() else completed_at end
  where id = p_booking
    and driver_id = p_driver
    and status = p_from;

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

-- 3. Ba hàm app gọi (mỗi hàm chỉ cho một bước hợp lệ)
create or replace function public.mark_arrived(p_booking uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select public.advance_trip_for_driver(p_booking, auth.uid(), 'accepted', 'arrived');
$$;

create or replace function public.start_trip(p_booking uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select public.advance_trip_for_driver(p_booking, auth.uid(), 'arrived', 'in_progress');
$$;

create or replace function public.complete_trip(p_booking uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select public.advance_trip_for_driver(p_booking, auth.uid(), 'in_progress', 'completed');
$$;

-- 4. Chuyến đang chạy của tài xế (kèm tên và SĐT khách)
create or replace function public.my_current_trip()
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
  started_at timestamptz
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
         b.arrived_at, b.started_at
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  where b.driver_id = auth.uid()
    and b.status in ('accepted', 'arrived', 'in_progress')
  order by b.updated_at desc
  limit 1;
$$;

-- 5. Khách xem thông tin tài xế của chuyến của mình (vị trí chỉ trả khi chuyến còn hoạt động)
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

-- 6. Viết lại 2 hàm điều phối: tài xế đã "arrived" cũng được coi là đang bận
create or replace function public.accept_offer_for_driver(p_offer uuid, p_driver uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
  v_rows int;
begin
  select o.booking_id into v_booking
  from public.booking_offers o
  where o.id = p_offer
    and o.driver_id = p_driver
    and o.status = 'offered'
    and o.expires_at > now()
  for update;

  if not found then
    return null;
  end if;

  if exists (
    select 1 from public.bookings x
    where x.driver_id = p_driver and x.status in ('accepted', 'arrived', 'in_progress')
  ) then
    return null;
  end if;

  update public.bookings
  set driver_id = p_driver, status = 'accepted'
  where id = v_booking and status = 'pending' and driver_id is null;

  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    update public.booking_offers
    set status = 'cancelled', responded_at = now()
    where id = p_offer;
    return null;
  end if;

  update public.booking_offers
  set status = 'accepted', responded_at = now()
  where id = p_offer;

  update public.booking_offers
  set status = 'cancelled', responded_at = now()
  where booking_id = v_booking and id <> p_offer and status = 'offered';

  return v_booking;
end;
$$;

create or replace function public.rank_drivers_for_booking(p_booking uuid)
returns table (
  driver_id uuid,
  distance_km numeric,
  rating numeric,
  completed_trips bigint,
  score numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select id, service_type, car_type, pickup_lat, pickup_lng
    from public.bookings
    where id = p_booking
      and status = 'pending'
      and driver_id is null
      and pickup_lat is not null
      and pickup_lng is not null
  ),
  candidates as (
    select
      d.id as driver_id,
      (2 * 6371 * asin(least(1.0, sqrt(
        power(sin(radians(d.lat - b.pickup_lat) / 2), 2)
        + cos(radians(b.pickup_lat)) * cos(radians(d.lat))
          * power(sin(radians(d.lng - b.pickup_lng) / 2), 2)
      ))))::numeric as distance_km,
      coalesce(public.driver_recent_rating(d.id), 4.5) as rating,
      (select count(*) from public.bookings x
        where x.driver_id = d.id and x.status = 'completed') as completed_trips
    from public.drivers d
    cross join b
    where d.status = 'approved'
      and d.is_online
      and d.lat is not null
      and d.lng is not null
      and d.location_updated_at > now() - interval '2 minutes'
      and (
        b.service_type = 'hire_driver'
        or d.vehicle_seats >= case b.car_type when '7seats' then 7 when '16seats' then 16 else 4 end
      )
      and not exists (
        select 1 from public.bookings x
        where x.driver_id = d.id and x.status in ('accepted', 'arrived', 'in_progress')
      )
      and not exists (
        select 1 from public.booking_offers o
        where o.driver_id = d.id and o.status = 'offered' and o.expires_at > now()
      )
      and not exists (
        select 1 from public.booking_offers o
        where o.booking_id = b.id and o.driver_id = d.id
      )
  )
  select
    c.driver_id,
    round(c.distance_km, 2),
    round(c.rating, 2),
    c.completed_trips,
    round(
      ((0.6 * (1 - c.distance_km / 5.0) + 0.4 * (c.rating / 5.0))
        * case when c.completed_trips < 20 then 1.2 else 1.0 end)::numeric,
      4
    ) as score
  from candidates c
  where c.distance_km <= 5.0
  order by score desc, c.distance_km asc;
$$;

-- 7. Quyền
revoke execute on function public.advance_trip_for_driver(uuid, uuid, text, text) from public, anon, authenticated;

revoke execute on function public.mark_arrived(uuid) from public, anon;
revoke execute on function public.start_trip(uuid) from public, anon;
revoke execute on function public.complete_trip(uuid) from public, anon;
revoke execute on function public.my_current_trip() from public, anon;
revoke execute on function public.my_booking_driver(uuid) from public, anon;

grant execute on function public.mark_arrived(uuid) to authenticated;
grant execute on function public.start_trip(uuid) to authenticated;
grant execute on function public.complete_trip(uuid) to authenticated;
grant execute on function public.my_current_trip() to authenticated;
grant execute on function public.my_booking_driver(uuid) to authenticated;