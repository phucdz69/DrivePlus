-- 015: Mã tài xế + tài xế yêu thích + đặt xe riêng cho đúng một tài xế.
-- Chạy SAU 014. Chạy lại nhiều lần vẫn an toàn.
--
-- Luồng: tài xế có mã (hiện ở trang Cá nhân của driver_app). Khách nhập mã -> thấy thẻ tài xế -> lưu vào
-- danh sách yêu thích -> "Đặt xe riêng" (đặt xe / thuê tài xế / xe sân bay) chỉ gửi yêu cầu cho tài xế đó.
-- Yêu cầu riêng được gửi bất kể khoảng cách; tài xế có 3 phút để trả lời. Tài xế từ chối hoặc không trả lời thì khách
-- chọn "Gửi lại" hoặc "Tìm tài xế khác" (chuyển sang điều phối thường). Không tự chuyển để tôn trọng lựa chọn của khách.
-- Chuyến hẹn xa hơn 1 giờ vẫn được gửi cho tài xế lúc còn 1 giờ (cùng quy tắc điều phối thường, cần pg_cron).

-- 1. Mã tài xế -----------------------------------------------------------------------------------------
alter table public.drivers add column if not exists driver_code text;

create or replace function public.generate_driver_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- bỏ I, O, 0, 1 cho dễ đọc
  v_code     text;
  i          int;
begin
  loop
    v_code := 'DP';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.drivers d where d.driver_code = v_code);
  end loop;
  return v_code;
end;
$$;
revoke execute on function public.generate_driver_code() from public, anon, authenticated;

create or replace function public.drivers_set_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.driver_code is null or btrim(new.driver_code) = '' then
    new.driver_code := public.generate_driver_code();
  end if;
  return new;
end;
$$;

drop trigger if exists drivers_set_code on public.drivers;
create trigger drivers_set_code
  before insert on public.drivers
  for each row execute function public.drivers_set_code();

-- Tài xế đã có từ trước cũng có mã.
update public.drivers set driver_code = public.generate_driver_code() where driver_code is null;

create unique index if not exists drivers_driver_code_key on public.drivers (driver_code);

-- 2. Danh sách tài xế yêu thích ------------------------------------------------------------------------------
create table if not exists public.favorite_drivers (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  driver_id  uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, driver_id)
);

alter table public.favorite_drivers enable row level security;

drop policy if exists favorite_drivers_select_own on public.favorite_drivers;
create policy favorite_drivers_select_own on public.favorite_drivers
  for select to authenticated using (user_id = auth.uid());

drop policy if exists favorite_drivers_delete_own on public.favorite_drivers;
create policy favorite_drivers_delete_own on public.favorite_drivers
  for delete to authenticated using (user_id = auth.uid());

-- Thêm vào danh sách chỉ qua add_favorite_driver (phải biết mã tài xế).
revoke all on public.favorite_drivers from anon, authenticated;
grant select, delete on public.favorite_drivers to authenticated;

-- 3. Thẻ tài xế (không lộ SĐT, vị trí) -------------------------------------------------------------------------
drop function if exists public.lookup_driver_by_code(text);
drop function if exists public.list_favorite_drivers();
drop function if exists public.driver_card_of(uuid);
drop type if exists public.driver_card;

create type public.driver_card as (
  driver_id       uuid,
  driver_code     text,
  full_name       text,
  vehicle_type    text,
  vehicle_plate   text,
  vehicle_make    text,
  vehicle_model   text,
  avg_rating      numeric,
  rated_count     int,
  completed_trips int,
  is_online       boolean,
  is_favorite     boolean
);

create or replace function public.driver_card_of(p_driver uuid)
returns public.driver_card
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.driver_code, p.full_name, d.vehicle_type, d.vehicle_plate, d.vehicle_make, d.vehicle_model,
         (select round(avg(r.rating)::numeric, 1) from public.booking_ratings r where r.driver_id = d.id),
         (select count(*)::int from public.booking_ratings r where r.driver_id = d.id),
         (select count(*)::int from public.bookings b where b.driver_id = d.id and b.status = 'completed'),
         d.is_online,
         exists (select 1 from public.favorite_drivers f where f.user_id = auth.uid() and f.driver_id = d.id)
    from public.drivers d
    join public.profiles p on p.id = d.id
   where d.id = p_driver and d.status = 'approved';
$$;
revoke execute on function public.driver_card_of(uuid) from public, anon, authenticated;

create or replace function public.lookup_driver_by_code(p_code text)
returns public.driver_card
language sql
stable
security definer
set search_path = public
as $$
  select (public.driver_card_of(d.id)).*
    from public.drivers d
   where auth.uid() is not null
     and d.driver_code = upper(btrim(p_code))
     and d.status = 'approved';
$$;

create or replace function public.list_favorite_drivers()
returns setof public.driver_card
language sql
stable
security definer
set search_path = public
as $$
  select c.*
    from public.favorite_drivers f
   cross join lateral (select (public.driver_card_of(f.driver_id)).*) c
   where f.user_id = auth.uid()
     and c.driver_id is not null
   order by f.created_at desc;
$$;

create or replace function public.add_favorite_driver(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select d.id into v_driver
    from public.drivers d
   where d.driver_code = upper(btrim(p_code)) and d.status = 'approved';
  if v_driver is null then
    raise exception 'DRIVER_CODE_NOT_FOUND';
  end if;
  if v_driver = auth.uid() then
    raise exception 'CANNOT_FAVORITE_SELF';
  end if;

  insert into public.favorite_drivers (user_id, driver_id) values (auth.uid(), v_driver)
  on conflict do nothing;
  return v_driver;
end;
$$;

-- 4. Đặt xe riêng ---------------------------------------------------------------------------------------------------
alter table public.bookings
  add column if not exists preferred_driver_id uuid references auth.users (id),
  add column if not exists preferred_state     text;

alter table public.bookings drop constraint if exists bookings_preferred_state_check;
alter table public.bookings
  add constraint bookings_preferred_state_check
  check (preferred_state is null or preferred_state in ('waiting', 'declined', 'expired', 'accepted'));

-- Chỉ được chọn tài xế nằm trong danh sách yêu thích của mình (nghĩa là đã biết mã tài xế).
create or replace function public.bookings_before_insert_preferred()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.preferred_driver_id is not null then
    if not exists (
      select 1 from public.favorite_drivers f
       where f.user_id = new.user_id and f.driver_id = new.preferred_driver_id
    ) then
      raise exception 'PREFERRED_DRIVER_NOT_FAVORITE';
    end if;
    new.preferred_state := 'waiting';
  else
    new.preferred_state := null;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_preferred_before_insert on public.bookings;
create trigger bookings_preferred_before_insert
  before insert on public.bookings
  for each row execute function public.bookings_before_insert_preferred();

-- Lời mời riêng nằm ngoài ràng buộc "mỗi tài xế một lời mời đang mở": tài xế có thể có nhiều yêu cầu riêng chờ.
alter table public.booking_offers add column if not exists is_private boolean not null default false;

drop index if exists public.booking_offers_one_pending_per_driver;
create unique index booking_offers_one_pending_per_driver
  on public.booking_offers (driver_id) where status = 'pending' and not is_private;

-- 5. Điều phối: nhánh riêng cho yêu cầu đặt riêng ---------------------------------------------------------------------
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
  if v_booking.id is null or v_booking.status <> 'pending' then
    return;
  end if;

  -- Yêu cầu riêng: chỉ gửi cho đúng tài xế khách chọn, không tự chuyển sang tài xế khác.
  if v_booking.preferred_driver_id is not null then
    -- Tài xế đã nhận rồi hủy: yêu cầu quay về pending, để khách tự chọn gửi lại hoặc tìm tài xế khác.
    if v_booking.preferred_state = 'accepted' then
      update public.bookings set preferred_state = 'declined' where id = p_booking_id;
      return;
    end if;

    if v_booking.preferred_state = 'waiting'
       and not exists (
         select 1 from public.booking_offers o
          where o.booking_id = p_booking_id and o.driver_id = v_booking.preferred_driver_id
       ) then
      if exists (select 1 from public.drivers d where d.id = v_booking.preferred_driver_id and d.status = 'approved') then
        insert into public.booking_offers (
          booking_id, driver_id, expires_at, is_private, service_type, car_type,
          pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
          distance_km, estimated_price, scheduled_at
        ) values (
          p_booking_id, v_booking.preferred_driver_id, now() + interval '3 minutes', true,
          v_booking.service_type, v_booking.car_type,
          v_booking.pickup_address, v_booking.pickup_lat, v_booking.pickup_lng,
          v_booking.dropoff_address, v_booking.dropoff_lat, v_booking.dropoff_lng,
          v_booking.distance_km, v_booking.estimated_price, v_booking.scheduled_at
        );
      else
        update public.bookings set preferred_state = 'declined' where id = p_booking_id;
      end if;
    end if;
    return;
  end if;

  if v_booking.pickup_lat is null then
    return;
  end if;

  if exists (select 1 from public.booking_offers where booking_id = p_booking_id and status = 'pending') then
    return;
  end if;

  select count(*) into v_attempts from public.booking_offers where booking_id = p_booking_id;
  if v_attempts >= 5 then
    return;
  end if;

  v_vehicle := case v_booking.car_type
    when '4seats'  then 'car_4'
    when 'luxury'  then 'car_4'
    when '7seats'  then 'car_7'
    when '16seats' then 'car_16'
    else 'car_4' end;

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
         and v_booking.service_type = any (d.active_services)
         and (v_booking.service_type = 'hire_driver' or d.vehicle_type = v_vehicle)
         and not public.driver_is_busy(d.id)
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
      return;
    exception when unique_violation then
      continue;
    end;
  end loop;
end;
$$;
revoke execute on function public.dispatch_booking(uuid) from public, anon, authenticated;

-- Tài xế bật online / đổi vị trí: các yêu cầu riêng đã có lời mời thì không tạo lại, nên hàm này an toàn với chúng.

-- Ứng dụng tài xế tự gọi decline_offer khi hết giờ đếm ngược. Nếu lời mời đã (gần) hết hạn thì ghi là 'expired'
-- (không phải 'declined') để khách biết tài xế chỉ chưa phản hồi.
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
  update public.booking_offers
     set status = case when v_offer.expires_at <= now() + interval '2 seconds' then 'expired' else 'declined' end,
         responded_at = now()
   where id = p_offer_id;
  perform public.dispatch_booking(v_offer.booking_id);
end;
$$;
revoke execute on function public.decline_offer(uuid) from public, anon;
grant  execute on function public.decline_offer(uuid) to authenticated;

-- 6. Đồng bộ trạng thái yêu cầu riêng cho khách khi tài xế trả lời ------------------------------------------------------
create or replace function public.booking_offers_sync_preferred()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_private then
    if new.status in ('declined', 'expired') then
      update public.bookings set preferred_state = new.status
       where id = new.booking_id and preferred_state = 'waiting';
    elsif new.status = 'accepted' then
      update public.bookings set preferred_state = 'accepted' where id = new.booking_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists booking_offers_preferred_sync on public.booking_offers;
create trigger booking_offers_preferred_sync
  after update of status on public.booking_offers
  for each row
  when (old.status is distinct from new.status)
  execute function public.booking_offers_sync_preferred();

-- 7. Khách: gửi lại / tìm tài xế khác -------------------------------------------------------------------------------------
create or replace function public.retry_private_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings
   where id = p_booking_id and user_id = auth.uid() for update;
  if v_booking.id is null or v_booking.status <> 'pending' or v_booking.preferred_driver_id is null
     or v_booking.preferred_state not in ('declined', 'expired') then
    raise exception 'STATE_CONFLICT';
  end if;

  -- Xóa lời mời cũ để lời mời mới là một dòng INSERT (tài xế nhận được qua Realtime).
  delete from public.booking_offers
   where booking_id = p_booking_id and driver_id = v_booking.preferred_driver_id and status in ('declined', 'expired');
  update public.bookings set preferred_state = 'waiting' where id = p_booking_id;
  perform public.dispatch_booking(p_booking_id);
end;
$$;

create or replace function public.release_private_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings
   where id = p_booking_id and user_id = auth.uid() for update;
  if v_booking.id is null or v_booking.status <> 'pending' or v_booking.preferred_driver_id is null then
    raise exception 'STATE_CONFLICT';
  end if;

  update public.booking_offers set status = 'cancelled', responded_at = now()
   where booking_id = p_booking_id and status = 'pending';
  update public.bookings set preferred_driver_id = null, preferred_state = null where id = p_booking_id;
  perform public.dispatch_booking(p_booking_id);
end;
$$;

-- 8. Quyền thực thi -------------------------------------------------------------------------------------------------------
revoke execute on function public.lookup_driver_by_code(text)   from public, anon;
revoke execute on function public.list_favorite_drivers()       from public, anon;
revoke execute on function public.add_favorite_driver(text)     from public, anon;
revoke execute on function public.retry_private_booking(uuid)   from public, anon;
revoke execute on function public.release_private_booking(uuid) from public, anon;
grant  execute on function public.lookup_driver_by_code(text)   to authenticated;
grant  execute on function public.list_favorite_drivers()       to authenticated;
grant  execute on function public.add_favorite_driver(text)     to authenticated;
grant  execute on function public.retry_private_booking(uuid)   to authenticated;
grant  execute on function public.release_private_booking(uuid) to authenticated;
