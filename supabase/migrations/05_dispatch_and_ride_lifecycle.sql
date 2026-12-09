-- ============================================================================
-- 05_dispatch_and_ride_lifecycle.sql
-- Điều phối cuốc xe & Vòng đời chuyến đi:
--   - Bảng booking_offers (lời mời 15s / đặt riêng 3 phút) & chống tranh cuốc
--   - Điều phối động bán kính mở rộng (3km -> 5km -> 8km), hỗ trợ motorbike,
--     trừ điểm phạt hủy, FIFO queue & các RPC tương thích Backend Partner
--   - Nhận / từ chối / gửi lại cuốc (accept_offer, decline_offer, retry/release)
--   - Vòng đời chuyến (advance_booking, advance_booking_stop), ảnh bàn giao
--     (booking_handovers + storage policies), theo dõi tài xế & broadcast GPS.
-- Hợp nhất từ: 010, 011, 014(accept_offer), 015(is_private, decline_offer,
--              sync/retry/release), 016(get_my_driver_location), 022(views),
--              026(advance_booking_stop), 027(dynamic dispatch queue),
--              029(expire_stale_offers), 030(dispatch_booking motorbike),
--              031(advance_booking).
-- Idempotent: An toàn khi chạy trên DB mới hoặc chạy lại nhiều lần.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. BẢNG BOOKING_OFFERS (LỜI MỜI ĐIỀU PHỐI)
-- ----------------------------------------------------------------------------
create table if not exists public.booking_offers (
  id              uuid primary key default gen_random_uuid(),
  booking_id      uuid not null references public.bookings (id) on delete cascade,
  driver_id       uuid not null references auth.users (id) on delete cascade,
  status          text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  score           numeric,
  expires_at      timestamptz not null,
  created_at      timestamptz not null default now(),
  responded_at    timestamptz,
  is_private      boolean not null default false,
  -- Bản sao thông tin chuyến để tài xế xem lời mời mà không lộ SĐT khách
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
  unique (booking_id, driver_id)
);

alter table public.booking_offers
  add column if not exists is_private boolean not null default false;

-- Chống race condition ở tầng DB
create unique index if not exists booking_offers_one_pending_per_booking
  on public.booking_offers (booking_id) where status = 'pending';

drop index if exists public.booking_offers_one_pending_per_driver;
create unique index booking_offers_one_pending_per_driver
  on public.booking_offers (driver_id) where status = 'pending' and not is_private;

create index if not exists booking_offers_pending_expiry
  on public.booking_offers (expires_at) where status = 'pending';

alter table public.booking_offers enable row level security;

drop policy if exists booking_offers_select_own on public.booking_offers;
create policy booking_offers_select_own on public.booking_offers
  for select to authenticated using (driver_id = auth.uid());

revoke all on public.booking_offers from anon, authenticated;
grant select on public.booking_offers to authenticated;

-- ----------------------------------------------------------------------------
-- 2. BẢNG BOOKING_HANDOVERS & STORAGE POLICIES (ẢNH BÀN GIAO THUÊ TÀI XẾ)
-- ----------------------------------------------------------------------------
create table if not exists public.booking_handovers (
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  phase       text not null check (phase in ('pickup', 'return')),
  photo_paths text[] not null check (cardinality(photo_paths) = 4),
  checklist   jsonb not null default '{}'::jsonb,
  created_by  uuid not null default auth.uid() references auth.users (id),
  created_at  timestamptz not null default now(),
  primary key (booking_id, phase)
);

alter table public.booking_handovers enable row level security;

drop policy if exists booking_handovers_select_parties on public.booking_handovers;
create policy booking_handovers_select_parties on public.booking_handovers
  for select to authenticated using (
    exists (select 1 from public.bookings b
             where b.id = booking_id and (b.driver_id = auth.uid() or b.user_id = auth.uid()))
  );

revoke all on public.booking_handovers from anon, authenticated;
grant select on public.booking_handovers to authenticated;

drop policy if exists booking_proofs_driver_insert on storage.objects;
create policy booking_proofs_driver_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'booking-proofs'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.bookings b
       where b.id::text = (storage.foldername(name))[1]
         and b.driver_id = auth.uid()
         and b.status in ('arrived', 'in_progress')
    )
  );

drop policy if exists booking_proofs_parties_select on storage.objects;
create policy booking_proofs_parties_select on storage.objects
  for select to authenticated using (
    bucket_id = 'booking-proofs'
    and exists (
      select 1 from public.bookings b
       where b.id::text = (storage.foldername(name))[1]
         and (b.driver_id = auth.uid() or b.user_id = auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 3. ĐIỀU PHỐI ĐỘNG (DYNAMIC DISPATCH QUEUE) - 027 + 030
-- ----------------------------------------------------------------------------
create or replace function public.booking_dispatch_started_at(
  p_requeued  timestamptz,
  p_created   timestamptz,
  p_scheduled timestamptz
) returns timestamptz
language sql immutable set search_path = public as $$
  select greatest(
    coalesce(p_requeued, p_created),
    coalesce(p_scheduled, p_created) - interval '1 hour'
  );
$$;

create or replace function public.dispatch_radius_km(p_started timestamptz)
returns numeric
language sql stable set search_path = public as $$
  select case
    when now() - coalesce(p_started, now()) < interval '60 seconds' then 3.0
    when now() - coalesce(p_started, now()) < interval '120 seconds' then 5.0
    else 8.0
  end::numeric;
$$;

revoke execute on function public.booking_dispatch_started_at(timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.dispatch_radius_km(timestamptz) from public, anon, authenticated;

-- Hàm điều phối chính (bản mới nhất từ 030: bán kính động + motorbike + phạt hủy + đặt riêng + phá hòa theo rảnh lâu nhất (completed_at))
create or replace function public.dispatch_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking    public.bookings;
  v_cand       record;
  v_attempts   int;
  v_vehicle    text;
  v_started_at timestamptz;
  v_radius     numeric;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.id is null or v_booking.status <> 'pending' then
    return;
  end if;

  -- Nhánh đặt tài xế riêng
  if v_booking.preferred_driver_id is not null then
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
          booking_id, driver_id, status, expires_at, is_private, service_type, car_type,
          pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
          distance_km, estimated_price, scheduled_at
        ) values (
          p_booking_id, v_booking.preferred_driver_id, 'pending', now() + interval '3 minutes', true,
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
    when 'motorbike' then 'motorbike'
    when '4seats'    then 'car_4'
    when 'luxury'    then 'car_4'
    when '7seats'    then 'car_7'
    when '16seats'   then 'car_16'
    else 'car_4' end;

  v_started_at := public.booking_dispatch_started_at(v_booking.requeued_at, v_booking.created_at, v_booking.scheduled_at);
  v_radius := public.dispatch_radius_km(v_started_at);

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
               where b.driver_id = d.id and b.status = 'completed') as trips,
             (select max(b.completed_at) from public.bookings b
               where b.driver_id = d.id and b.status = 'completed') as last_completed_at,
             d.created_at as driver_created_at,
             public.driver_cancel_penalty(d.id) as penalty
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
         and public.driver_distance_km(d.lat, d.lng, v_booking.pickup_lat, v_booking.pickup_lng) <= v_radius
    )
    select driver_id, dist, avg_rating, trips, last_completed_at, driver_created_at,
           (0.6 * (1.0 - (dist / v_radius)) + 0.4 * (avg_rating / 5.0))
             * case when trips < 20 then 1.2 else 1.0 end
             - penalty as score
      from cands
     order by score desc, last_completed_at asc nulls first, driver_created_at asc
     limit 5
  loop
    begin
      insert into public.booking_offers (
        booking_id, driver_id, status, score, expires_at, service_type, car_type,
        pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
        distance_km, estimated_price, scheduled_at
      ) values (
        p_booking_id, v_cand.driver_id, 'pending', v_cand.score, now() + interval '15 seconds',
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

-- ----------------------------------------------------------------------------
-- 4. TRIGGERS ĐIỀU PHỐI TỰ ĐỘNG & ĐỒNG BỘ OFFER
-- ----------------------------------------------------------------------------
create or replace function public.bookings_after_insert_dispatch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending' and (new.scheduled_at is null or new.scheduled_at <= now() + interval '1 hour') then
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

-- ----------------------------------------------------------------------------
-- 5. WORKER RPCs (HẾT HẠN, HÀNG CHỜ FIFO & TƯƠNG THÍCH PARTNER)
-- ----------------------------------------------------------------------------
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

create or replace function public.expire_stale_offers()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.booking_offers
     set status = 'expired',
         responded_at = coalesce(responded_at, now())
   where status = 'pending'
     and expires_at <= now();

  get diagnostics v_count = row_count;
  return coalesce(v_count, 0);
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

-- Hàng chờ FIFO cho Backend Worker Partner (027)
create or replace function public.dispatch_candidate_bookings(p_limit int default 100)
returns table (booking_id uuid)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select b.id
      from public.bookings b
     where b.status = 'pending'
       and b.driver_id is null
       and public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) <= now()
       and not exists (
         select 1 from public.booking_offers o
          where o.booking_id = b.id and o.status = 'pending' and o.expires_at > now()
       )
     order by public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) asc
     limit greatest(p_limit, 1);
end;
$$;

create or replace function public.offer_booking_to_best_driver(p_booking uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer_id uuid;
begin
  perform public.dispatch_booking(p_booking);
  select id into v_offer_id
    from public.booking_offers
   where booking_id = p_booking and status = 'pending'
   order by created_at desc
   limit 1;
  return v_offer_id;
end;
$$;

-- Tự hủy chuyến pending không tìm được tài xế sau 3 phút (bản mới nhất 027)
create or replace function public.cancel_unmatched_bookings(p_after interval default interval '3 minutes')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count         integer;
  v_cancelled_ids uuid[];
begin
  with targets as (
    select b.id
      from public.bookings b
     where b.status = 'pending'
       and b.driver_id is null
       and b.preferred_driver_id is null
       and public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) <= now() - p_after
       and not exists (
         select 1 from public.booking_offers o
          where o.booking_id = b.id and o.status = 'pending' and o.expires_at > now()
       )
     for update of b skip locked
  ), updated as (
    update public.bookings b
       set status = 'cancelled',
           cancelled_by = 'system',
           cancel_reason = 'unmatched_timeout',
           cancel_note = 'Không tìm thấy tài xế sau thời gian chờ (3 phút)',
           cancelled_at = now()
      from targets t
     where b.id = t.id
    returning b.id
  )
  select coalesce(array_agg(id), '{}') into v_cancelled_ids from updated;

  v_count := coalesce(array_length(v_cancelled_ids, 1), 0);

  if v_count > 0 then
    update public.booking_offers
       set status = 'cancelled',
           responded_at = coalesce(responded_at, now())
     where booking_id = any(v_cancelled_ids)
       and status = 'pending';
  end if;

  return v_count;
end;
$$;

revoke execute on function public.expire_offers()                       from public, anon, authenticated;
revoke execute on function public.expire_stale_offers()                 from public, anon, authenticated;
revoke execute on function public.dispatch_due_bookings()               from public, anon, authenticated;
revoke execute on function public.dispatch_candidate_bookings(int)      from public, anon, authenticated;
revoke execute on function public.offer_booking_to_best_driver(uuid)    from public, anon, authenticated;
revoke execute on function public.cancel_unmatched_bookings(interval)   from public, anon, authenticated;

-- Lên lịch tự động nếu pg_cron được bật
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

-- ----------------------------------------------------------------------------
-- 6. RPC PHẢN HỒI LỜI MỜI & ĐẶT RIÊNG (DRIVER & CUSTOMER)
-- ----------------------------------------------------------------------------

-- Nhận lời mời (bản 014: chặn khi tài xế đang bận đơn bảo dưỡng hoặc chuyến khác)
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

  if public.driver_is_busy(auth.uid()) then
    raise exception 'DRIVER_BUSY';
  end if;

  begin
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

-- Từ chối / Hết hạn lời mời (bản 015)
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

revoke execute on function public.accept_offer(uuid)            from public, anon;
revoke execute on function public.decline_offer(uuid)           from public, anon;
revoke execute on function public.retry_private_booking(uuid)   from public, anon;
revoke execute on function public.release_private_booking(uuid) from public, anon;

grant execute on function public.accept_offer(uuid)            to authenticated;
grant execute on function public.decline_offer(uuid)           to authenticated;
grant execute on function public.retry_private_booking(uuid)   to authenticated;
grant execute on function public.release_private_booking(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. VÒNG ĐỜI CHUYẾN ĐI, ĐIỂM DỪNG, BÀN GIAO & THEO DÕI CHUYẾN
-- ----------------------------------------------------------------------------

-- Chuyển trạng thái chuyến (bản mới nhất từ 031)
create or replace function public.advance_booking(p_booking_id uuid, p_next_status text)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_prev    text;
  v_booking public.bookings;
begin
  v_prev := case p_next_status
    when 'arrived' then 'accepted'
    when 'in_progress' then 'arrived'
    when 'completed' then 'in_progress'
    else null end;
  if v_prev is null then
    raise exception 'INVALID_TRANSITION';
  end if;

  update public.bookings
     set status       = p_next_status,
         arrived_at   = case when p_next_status = 'arrived'     then now() else arrived_at end,
         started_at   = case when p_next_status = 'in_progress' then now() else started_at end,
         completed_at = case when p_next_status = 'completed'   then now() else completed_at end
   where id = p_booking_id and driver_id = auth.uid() and status = v_prev
   returning * into v_booking;

  if v_booking.id is null then
    raise exception 'STATE_CONFLICT';
  end if;
  return v_booking;
end;
$$;

-- Cập nhật tiến độ từng điểm dừng (026)
create or replace function public.advance_booking_stop(
  p_booking_id uuid,
  p_stop_index int,
  p_action     text
)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings;
  v_stops   jsonb;
  v_stop    jsonb;
  v_len     int;
begin
  select * into v_booking from public.bookings
   where id = p_booking_id and driver_id = auth.uid();

  if v_booking.id is null then
    raise exception 'BOOKING_NOT_ASSIGNED';
  end if;

  if v_booking.status <> 'in_progress' then
    raise exception 'INVALID_TRANSITION';
  end if;

  v_stops := coalesce(v_booking.stops, '[]'::jsonb);
  v_len := jsonb_array_length(v_stops);

  if p_stop_index < 0 or p_stop_index >= v_len then
    raise exception 'INVALID_STOP_INDEX';
  end if;

  v_stop := v_stops->p_stop_index;

  if p_action = 'arrive' then
    v_stop := jsonb_set(v_stop, '{status}', '"arrived"'::jsonb);
    v_stop := jsonb_set(v_stop, '{arrived_at}', to_jsonb(now()::text));
  elsif p_action = 'complete' then
    v_stop := jsonb_set(v_stop, '{status}', '"completed"'::jsonb);
    v_stop := jsonb_set(v_stop, '{completed_at}', to_jsonb(now()::text));
  else
    raise exception 'INVALID_ACTION';
  end if;

  v_stops := jsonb_set(v_stops, array[p_stop_index::text], v_stop);

  update public.bookings
     set stops = v_stops,
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

create or replace function public.submit_handover(
  p_booking_id uuid, p_phase text, p_paths text[], p_checklist jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings;
  v_path    text;
begin
  select * into v_booking from public.bookings where id = p_booking_id and driver_id = auth.uid();
  if v_booking.id is null then raise exception 'BOOKING_NOT_ASSIGNED'; end if;

  if not ((p_phase = 'pickup' and v_booking.status = 'arrived')
       or (p_phase = 'return' and v_booking.status = 'in_progress')) then
    raise exception 'STATE_CONFLICT';
  end if;

  if cardinality(p_paths) <> 4 or (select count(distinct x) from unnest(p_paths) x) <> 4 then
    raise exception 'HANDOVER_PHOTOS_INVALID';
  end if;

  foreach v_path in array p_paths loop
    if v_path !~ ('^' || p_booking_id::text || '/' || auth.uid()::text || '/' || p_phase || '-(front|rear|left|right)-[0-9]+\.jpg$')
       or not exists (select 1 from storage.objects where bucket_id = 'booking-proofs' and name = v_path) then
      raise exception 'HANDOVER_PHOTOS_INVALID';
    end if;
  end loop;

  insert into public.booking_handovers (booking_id, phase, photo_paths, checklist)
  values (p_booking_id, p_phase, p_paths, coalesce(p_checklist, '{}'::jsonb))
  on conflict (booking_id, phase)
  do update set photo_paths = excluded.photo_paths, checklist = excluded.checklist, created_at = now();
end;
$$;

-- Thông tin liên hệ khách cho tài xế
create or replace function public.get_booking_contact(p_booking_id uuid)
returns table (full_name text, phone text)
language sql stable security definer set search_path = public as $$
  select p.full_name, p.phone
    from public.bookings b
    join public.profiles p on p.id = b.user_id
   where b.id = p_booking_id and b.driver_id = auth.uid()
     and b.status in ('accepted', 'arrived', 'in_progress');
$$;

-- Thông tin tài xế cho user_app cũ
create or replace function public.get_my_booking_driver(p_booking_id uuid)
returns table (full_name text, phone text, vehicle_plate text, vehicle_make text, vehicle_model text)
language sql stable security definer set search_path = public as $$
  select p.full_name, p.phone, d.vehicle_plate, d.vehicle_make, d.vehicle_model
    from public.bookings b
    join public.profiles p on p.id = b.driver_id
    join public.drivers d on d.id = b.driver_id
   where b.id = p_booking_id and b.user_id = auth.uid()
     and b.status in ('accepted', 'arrived', 'in_progress', 'completed');
$$;

-- Vị trí tài xế cho user_app (016)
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

-- Thông tin tài xế tương thích Partner user_app3 (022)
create or replace function public.my_booking_driver(p_booking uuid)
returns table (
  driver_name         text,
  vehicle_plate       text,
  vehicle_make        text,
  vehicle_model       text,
  vehicle_seats       int,
  rating              numeric,
  completed_trips     bigint,
  driver_lat          double precision,
  driver_lng          double precision,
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

create or replace function public.my_trip_driver(p_booking uuid)
returns table (
  driver_name         text,
  driver_phone        text,
  vehicle_plate       text,
  vehicle_make        text,
  vehicle_model       text,
  vehicle_seats       int,
  rating              numeric,
  lat                 double precision,
  lng                 double precision,
  heading             double precision,
  location_updated_at timestamptz,
  booking_status      text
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

revoke execute on function public.advance_booking(uuid, text)                  from public, anon;
revoke execute on function public.advance_booking_stop(uuid, int, text)       from public, anon;
revoke execute on function public.submit_handover(uuid, text, text[], jsonb)  from public, anon;
revoke execute on function public.get_booking_contact(uuid)                   from public, anon;
revoke execute on function public.get_my_booking_driver(uuid)                 from public, anon;
revoke execute on function public.get_my_driver_location(uuid)                from public, anon;
revoke execute on function public.my_booking_driver(uuid)                     from public, anon;
revoke execute on function public.my_trip_driver(uuid)                        from public, anon;

grant execute on function public.advance_booking(uuid, text)                  to authenticated;
grant execute on function public.advance_booking_stop(uuid, int, text)       to authenticated;
grant execute on function public.submit_handover(uuid, text, text[], jsonb)  to authenticated;
grant execute on function public.get_booking_contact(uuid)                   to authenticated;
grant execute on function public.get_my_booking_driver(uuid)                 to authenticated;
grant execute on function public.get_my_driver_location(uuid)                to authenticated;
grant execute on function public.my_booking_driver(uuid)                     to authenticated;
grant execute on function public.my_trip_driver(uuid)                        to authenticated;

-- ----------------------------------------------------------------------------
-- 8. REALTIME BROADCAST POLICIES CHO VỊ TRÍ LIVE (driver_tracking_<bookingId>)
-- ----------------------------------------------------------------------------
do $tracking$
begin
  drop policy if exists driver_tracking_send on realtime.messages;
  create policy driver_tracking_send on realtime.messages
    for insert to authenticated with check (
      realtime.messages.extension = 'broadcast'
      and exists (
        select 1 from public.bookings b
         where 'driver_tracking_' || b.id::text = (select realtime.topic())
           and b.driver_id = auth.uid()
           and b.status in ('accepted', 'arrived', 'in_progress')
      )
    );

  drop policy if exists driver_tracking_receive on realtime.messages;
  create policy driver_tracking_receive on realtime.messages
    for select to authenticated using (
      realtime.messages.extension = 'broadcast'
      and exists (
        select 1 from public.bookings b
         where 'driver_tracking_' || b.id::text = (select realtime.topic())
           and (b.driver_id = auth.uid() or b.user_id = auth.uid())
      )
    );
exception when others then
  raise notice 'Không tạo được policy Realtime cho driver_tracking: %', sqlerrm;
end;
$tracking$;

-- ----------------------------------------------------------------------------
-- 9. TỰ ĐỘNG ĐẶT OFFLINE TÀI XẾ KHÔNG HOẠT ĐỘNG QUÁ HẠN (5 PHÚT RẢNH / 30 PHÚT BẬN)
-- ----------------------------------------------------------------------------
create or replace function public.mark_stale_drivers_offline(
  p_stale_minutes      int default 5,
  p_busy_stale_minutes int default 30
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_idle_mins int := greatest(coalesce(p_stale_minutes, 5), 1);
  v_busy_mins int := greatest(coalesce(p_busy_stale_minutes, 30), v_idle_mins);
  v_count     int;
begin
  update public.drivers d
     set is_online = false
   where d.is_online = true
     and (
       coalesce(d.location_updated_at, d.updated_at, d.created_at) < now() - make_interval(mins => v_busy_mins)
       or (
         coalesce(d.location_updated_at, d.updated_at, d.created_at) < now() - make_interval(mins => v_idle_mins)
         and not exists (
           select 1 from public.bookings b
            where b.driver_id = d.id
              and b.status in ('accepted', 'arrived', 'in_progress')
         )
         and not exists (
           select 1 from public.maintenance_appointments m
            where m.driver_id = d.id
              and m.driver_stage in ('accepted', 'arrived', 'picked_up', 'at_center', 'returning')
         )
       )
     );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.mark_stale_drivers_offline(int, int) from public, anon, authenticated;

commit;
