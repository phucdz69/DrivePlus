-- 010: Lời mời điều phối. Khách đặt chuyến thì hệ thống mời ngay tài xế phù hợp nhất (15 giây/lượt).
-- Chạy SAU 009. Mọi thay đổi trạng thái đi qua RPC security definer, app không ghi trực tiếp.

-- 1. Mở rộng bookings ---------------------------------------------------------------------------
alter table public.bookings
  add column if not exists accepted_at  timestamptz,
  add column if not exists arrived_at   timestamptz,
  add column if not exists started_at   timestamptz,
  add column if not exists completed_at timestamptz;

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings
  add constraint bookings_status_check
  check (status in ('pending', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled'));

-- Mỗi tài xế chỉ có tối đa một chuyến đang chạy.
create unique index if not exists bookings_one_active_per_driver
  on public.bookings (driver_id)
  where status in ('accepted', 'arrived', 'in_progress');

-- 2. booking_offers -----------------------------------------------------------------------------
create table if not exists public.booking_offers (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings (id) on delete cascade,
  driver_id    uuid not null references auth.users (id) on delete cascade,
  status       text not null default 'pending'
               check (status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  score        numeric,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  -- Bản sao thông tin chuyến để tài xế xem lời mời mà không cần quyền đọc bookings hay SĐT khách.
  service_type    text not null,
  car_type        text,
  pickup_address  text not null,
  pickup_lat      double precision,
  pickup_lng      double precision,
  dropoff_address text,
  dropoff_lat     double precision,
  dropoff_lng     double precision,
  distance_km     numeric(8, 2),
  estimated_price numeric(12, 0),
  scheduled_at    timestamptz,
  -- Mỗi tài xế chỉ được mời một lần cho mỗi chuyến.
  unique (booking_id, driver_id)
);

-- Chống race ở tầng DB.
create unique index if not exists booking_offers_one_pending_per_booking
  on public.booking_offers (booking_id) where status = 'pending';
create unique index if not exists booking_offers_one_pending_per_driver
  on public.booking_offers (driver_id) where status = 'pending';
create index if not exists booking_offers_pending_expiry
  on public.booking_offers (expires_at) where status = 'pending';

alter table public.booking_offers enable row level security;

drop policy if exists booking_offers_select_own on public.booking_offers;
create policy booking_offers_select_own on public.booking_offers
  for select to authenticated using (driver_id = auth.uid());

revoke all on public.booking_offers from anon, authenticated;
grant select on public.booking_offers to authenticated;

-- 3. Khoảng cách (km) -----------------------------------------------------------------------------
create or replace function public.driver_distance_km(
  lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision
) returns double precision
language sql immutable as $$
  select 6371 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

-- 4. Điều phối: mời 1 tài xế phù hợp nhất mỗi lần gọi ----------------------------------------------
-- Tiêu chí (chỉnh số ở đây nếu cần): tài xế approved + đang online + vị trí mới trong 2 phút,
-- cách điểm đón <= 5 km, không có chuyến/lời mời đang mở. Điểm = 60% độ gần + 40% rating
-- (10 chuyến gần nhất, mặc định 4,5), dưới 20 chuyến hoàn thành được nhân 1,2.
create or replace function public.dispatch_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_cand    record;
  v_attempts int;
  v_vehicle  text;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.id is null or v_booking.status <> 'pending' or v_booking.pickup_lat is null then
    return;
  end if;

  if exists (select 1 from public.booking_offers where booking_id = p_booking_id and status = 'pending') then
    return; -- Đang có lời mời mở, chờ kết quả.
  end if;

  select count(*) into v_attempts from public.booking_offers where booking_id = p_booking_id;
  if v_attempts >= 5 then
    return; -- Hết lượt mời, chuyến giữ pending.
  end if;

  -- Xe máy chỉ nhận "thuê tài xế"; xe hơi khớp số chỗ. 16 chỗ chưa có tài xế nào nên không khớp ai.
  v_vehicle := case v_booking.car_type
    when '4seats'  then 'car_4'
    when 'luxury'  then 'car_4'
    when '7seats'  then 'car_7'
    when '16seats' then 'car_16'
    else 'car_4' end;

  -- Chọn ứng viên có điểm cao nhất. Race giữa hai chuyến cùng chọn một tài xế được chặn bởi
  -- unique index "một lời mời đang mở cho mỗi tài xế" (xem unique_violation bên dưới).
  for v_cand in
    with cands as (
      select d.id as driver_id,
             public.driver_distance_km(d.lat, d.lng, v_booking.pickup_lat, v_booking.pickup_lng) as dist,
             coalesce((
               select avg(r.rating) from (
                 select rating from public.booking_ratings
                  where driver_id = d.id order by created_at desc limit 10
               ) r
             ), 4.5) as avg_rating,
             (select count(*) from public.bookings b
               where b.driver_id = d.id and b.status = 'completed') as trips
        from public.drivers d
       where d.status = 'approved'
         and d.is_online
         and d.lat is not null and d.lng is not null
         and d.location_updated_at > now() - interval '2 minutes'
         and (v_booking.service_type = 'hire_driver' or d.vehicle_type = v_vehicle)
         and not exists (select 1 from public.bookings b
                          where b.driver_id = d.id and b.status in ('accepted', 'arrived', 'in_progress'))
         and not exists (select 1 from public.booking_offers o
                          where o.driver_id = d.id and (o.status = 'pending' or o.booking_id = p_booking_id))
         and public.driver_distance_km(d.lat, d.lng, v_booking.pickup_lat, v_booking.pickup_lng) <= 5
    )
    select driver_id, dist, avg_rating, trips,
           (0.6 * (1 - dist / 5.0) + 0.4 * (avg_rating / 5.0))
             * case when trips < 20 then 1.2 else 1.0 end as score
      from cands
     order by score desc
     limit 5
  loop
    begin
      insert into public.booking_offers (
        booking_id, driver_id, score, expires_at, service_type, car_type,
        pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
        distance_km, estimated_price, scheduled_at
      ) values (
        p_booking_id, v_cand.driver_id, v_cand.score, now() + interval '15 seconds',
        v_booking.service_type, v_booking.car_type,
        v_booking.pickup_address, v_booking.pickup_lat, v_booking.pickup_lng,
        v_booking.dropoff_address, v_booking.dropoff_lat, v_booking.dropoff_lng,
        v_booking.distance_km, v_booking.estimated_price, v_booking.scheduled_at
      );
      return; -- Đã mời 1 tài xế.
    exception when unique_violation then
      continue; -- Tài xế này vừa nhận lời mời khác, thử người kế tiếp.
    end;
  end loop;
end;
$$;

revoke execute on function public.dispatch_booking(uuid) from public, anon, authenticated;

-- 5. Trigger: khách đặt chuyến thì mời tài xế ngay ---------------------------------------------------
create or replace function public.bookings_after_insert_dispatch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Chuyến hẹn trong vòng 1 giờ thì điều phối ngay; chuyến hẹn xa hơn để job định kỳ xử lý.
  if new.status = 'pending' and (new.scheduled_at is null or new.scheduled_at <= now() + interval '1 hour') then
    -- Lỗi điều phối không được làm hỏng việc khách đặt chuyến.
    begin
      perform public.dispatch_booking(new.id);
    exception when others then
      raise warning 'dispatch_booking thất bại cho chuyến %: %', new.id, sqlerrm;
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_dispatch_on_insert on public.bookings;
create trigger bookings_dispatch_on_insert
  after insert on public.bookings
  for each row execute function public.bookings_after_insert_dispatch();

-- Khách hủy chuyến thì đóng các lời mời đang mở (tài xế thấy modal đóng ngay qua Realtime).
create or replace function public.bookings_after_cancel_close_offers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.booking_offers
       set status = 'cancelled', responded_at = now()
     where booking_id = new.id and status = 'pending';
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_close_offers_on_cancel on public.bookings;
create trigger bookings_close_offers_on_cancel
  after update of status on public.bookings
  for each row execute function public.bookings_after_cancel_close_offers();

-- 6. Tài xế vừa online / đổi vị trí thì xem có chuyến đang chờ không -------------------------------------
-- Giúp trường hợp khách đặt trước, tài xế bật online sau vẫn nhận được lời mời.
create or replace function public.drivers_after_update_dispatch_waiting()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if new.is_online and new.status = 'approved'
     and (old.is_online is distinct from new.is_online
          or new.lat is distinct from old.lat
          or new.lng is distinct from old.lng) then
    for v_id in
      select b.id
        from public.bookings b
       where b.status = 'pending'
         and b.driver_id is null
         and b.created_at > now() - interval '30 minutes'
         and (b.scheduled_at is null or b.scheduled_at <= now() + interval '1 hour')
         and not exists (select 1 from public.booking_offers o where o.booking_id = b.id and o.status = 'pending')
       order by b.created_at
       limit 5
    loop
      -- Lỗi điều phối không được làm hỏng việc tài xế bật online/cập nhật vị trí.
      begin
        perform public.dispatch_booking(v_id);
      exception when others then
        raise warning 'dispatch_booking thất bại cho chuyến %: %', v_id, sqlerrm;
      end;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists drivers_dispatch_waiting on public.drivers;
create trigger drivers_dispatch_waiting
  after update of is_online, lat, lng on public.drivers
  for each row execute function public.drivers_after_update_dispatch_waiting();

-- 7. Hết hạn lời mời và điều phối chuyến hẹn trước ---------------------------------------------------
create or replace function public.expire_offers()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  for v_id in
    update public.booking_offers
       set status = 'expired', responded_at = now()
     where status = 'pending' and expires_at < now()
     returning booking_id
  loop
    perform public.dispatch_booking(v_id);
  end loop;
end;
$$;

create or replace function public.dispatch_due_bookings()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  for v_id in
    select b.id
      from public.bookings b
     where b.status = 'pending'
       and b.created_at > now() - interval '1 day'
       and (b.scheduled_at is null or b.scheduled_at <= now() + interval '1 hour')
       and not exists (select 1 from public.booking_offers o where o.booking_id = b.id and o.status = 'pending')
  loop
    perform public.dispatch_booking(v_id);
  end loop;
end;
$$;

revoke execute on function public.expire_offers() from public, anon, authenticated;
revoke execute on function public.dispatch_due_bookings() from public, anon, authenticated;

-- Lên lịch nếu project đã bật extension pg_cron (Database > Extensions). Không bật cũng chạy được:
-- app tài xế tự gọi decline_offer khi hết giờ, nhưng chuyến hẹn trước sẽ không tự được điều phối.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('driveplus-expire-offers', '10 seconds', 'select public.expire_offers()');
    perform cron.schedule('driveplus-dispatch-due', '* * * * *', 'select public.dispatch_due_bookings()');
  else
    raise notice 'pg_cron chưa bật: bỏ qua lịch tự động hết hạn lời mời.';
  end if;
end;
$$;

-- 8. RPC cho tài xế ------------------------------------------------------------------------------------
create or replace function public.accept_offer(p_offer_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer   public.booking_offers;
  v_booking public.bookings;
  v_driver  public.drivers;
begin
  select * into v_driver from public.drivers where id = auth.uid() for update;
  if v_driver.id is null or v_driver.status <> 'approved' or not v_driver.is_online then
    raise exception 'DRIVER_NOT_AVAILABLE';
  end if;

  select * into v_offer from public.booking_offers
   where id = p_offer_id and driver_id = auth.uid() for update;
  if v_offer.id is null or v_offer.status <> 'pending' or v_offer.expires_at <= now() then
    raise exception 'OFFER_UNAVAILABLE';
  end if;

  begin
    -- Compare-and-set: chỉ thắng khi chuyến vẫn pending và chưa có tài xế.
    update public.bookings
       set status = 'accepted', driver_id = auth.uid(), accepted_at = now()
     where id = v_offer.booking_id and status = 'pending' and driver_id is null
     returning * into v_booking;
  exception when unique_violation then
    raise exception 'DRIVER_BUSY';
  end;

  if v_booking.id is null then
    update public.booking_offers set status = 'cancelled', responded_at = now() where id = p_offer_id;
    raise exception 'BOOKING_TAKEN';
  end if;

  update public.booking_offers set status = 'accepted', responded_at = now() where id = p_offer_id;
  return v_booking;
end;
$$;

create or replace function public.decline_offer(p_offer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer public.booking_offers;
begin
  select * into v_offer from public.booking_offers
   where id = p_offer_id and driver_id = auth.uid() for update;
  if v_offer.id is null or v_offer.status <> 'pending' then
    return;
  end if;
  update public.booking_offers set status = 'declined', responded_at = now() where id = p_offer_id;
  perform public.dispatch_booking(v_offer.booking_id);
end;
$$;

revoke execute on function public.accept_offer(uuid)  from public, anon;
revoke execute on function public.decline_offer(uuid) from public, anon;
grant  execute on function public.accept_offer(uuid)  to authenticated;
grant  execute on function public.decline_offer(uuid) to authenticated;

-- 9. Realtime: tài xế nhận lời mời tức thì, khách/tài xế thấy đổi trạng thái chuyến ----------------------------
do $$
declare
  t text;
begin
  foreach t in array array['booking_offers', 'bookings'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
