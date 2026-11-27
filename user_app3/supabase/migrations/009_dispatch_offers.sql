-- 1. Bảng lời mời gửi cho tài xế
create table public.booking_offers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  status text not null default 'offered'
    check (status in ('offered', 'accepted', 'declined', 'expired', 'cancelled')),
  attempt int not null,
  score numeric(6, 4),
  distance_km numeric(6, 2),
  offered_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz,
  unique (booking_id, driver_id)  -- mỗi tài xế chỉ được mời 1 lần cho 1 chuyến
);

create index booking_offers_driver_status_idx on public.booking_offers (driver_id, status);
create index booking_offers_booking_idx on public.booking_offers (booking_id);

alter table public.booking_offers enable row level security;

-- Tài xế chỉ thấy lời mời của chính mình. Không có policy ghi: chỉ hàm của hệ thống mới tạo/sửa được
create policy "offers_select_own" on public.booking_offers
  for select to authenticated
  using (auth.uid() = driver_id);

revoke insert, update, delete on public.booking_offers from authenticated;

-- 2. Rating trung bình tối đa 10 đánh giá gần nhất của một tài xế
create or replace function public.driver_recent_rating(p_driver uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select avg(t.rating)::numeric(3, 2)
  from (
    select r.rating
    from public.booking_ratings r
    where r.driver_id = p_driver
    order by r.created_at desc
    limit 10
  ) t;
$$;

-- 3. Xếp hạng các tài xế phù hợp cho một chuyến
--    Điểm = (60% độ gần + 40% rating) x 1,2 nếu tài xế mới (dưới 20 chuyến hoàn thành)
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
      -- Thuê tài xế: không cần khớp xe. Còn lại: số chỗ xe phải đủ
      and (
        b.service_type = 'hire_driver'
        or d.vehicle_seats >= case b.car_type when '7seats' then 7 when '16seats' then 16 else 4 end
      )
      -- Không đang chạy chuyến khác
      and not exists (
        select 1 from public.bookings x
        where x.driver_id = d.id and x.status in ('accepted', 'in_progress')
      )
      -- Không đang cầm một lời mời khác chưa trả lời
      and not exists (
        select 1 from public.booking_offers o
        where o.driver_id = d.id and o.status = 'offered' and o.expires_at > now()
      )
      -- Chưa từng được mời chuyến này (kể cả đã từ chối, hết hạn hay đã hủy)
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

-- 4. Mời chuyến cho tài xế điểm cao nhất, trả về id lời mời (null nếu không mời được)
create or replace function public.offer_booking_to_best_driver(p_booking uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_driver uuid;
  v_attempts int;
  v_best record;
  v_offer uuid;
begin
  -- Khóa dòng chuyến để 2 lần gọi cùng lúc không tạo lời mời trùng
  select status, driver_id into v_status, v_driver
  from public.bookings
  where id = p_booking
  for update;

  if not found or v_status <> 'pending' or v_driver is not null then
    return null;
  end if;

  -- Đánh dấu hết hạn cho các lời mời quá giờ của chuyến này
  update public.booking_offers
  set status = 'expired'
  where booking_id = p_booking and status = 'offered' and expires_at <= now();

  -- Còn lời mời đang chờ trả lời thì chưa mời thêm
  if exists (
    select 1 from public.booking_offers
    where booking_id = p_booking and status = 'offered'
  ) then
    return null;
  end if;

  -- Tối đa 5 lượt mời cho một chuyến
  select count(*) into v_attempts
  from public.booking_offers
  where booking_id = p_booking;

  if v_attempts >= 5 then
    return null;
  end if;

  select * into v_best
  from public.rank_drivers_for_booking(p_booking)
  limit 1;

  if not found then
    return null;
  end if;

  insert into public.booking_offers (booking_id, driver_id, attempt, score, distance_km, expires_at)
  values (p_booking, v_best.driver_id, v_attempts + 1, v_best.score, v_best.distance_km, now() + interval '15 seconds')
  returning id into v_offer;

  return v_offer;
end;
$$;

-- 5. Các hàm này chỉ hệ thống gọi được, app của khách và tài xế không gọi trực tiếp
revoke execute on function public.driver_recent_rating(uuid) from public, anon, authenticated;
revoke execute on function public.rank_drivers_for_booking(uuid) from public, anon, authenticated;
revoke execute on function public.offer_booking_to_best_driver(uuid) from public, anon, authenticated;