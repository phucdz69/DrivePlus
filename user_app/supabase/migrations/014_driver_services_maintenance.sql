-- 014: Tài xế chọn dịch vụ nhận đơn + nhận đơn bảo dưỡng / đăng kiểm hộ.
-- Chạy SAU 013. Chạy lại nhiều lần vẫn an toàn.
--
-- Luồng đơn bảo dưỡng/đăng kiểm của tài xế (khách gửi yêu cầu ở user_app, bảng maintenance_appointments):
--   Bảng đơn mở -> Nhận đơn -> Đến nhận xe -> Chụp ảnh bàn giao -> Đưa xe tới cơ sở -> Chờ ở cơ sở
--   -> Lấy xe từ cơ sở và đưa về -> Chụp ảnh trả xe -> Hoàn tất.
-- Cột maintenance_appointments.status (pending/quoted/confirmed/in_progress/completed/cancelled) vẫn là
-- trạng thái của khách và DrivePlus; tài xế chỉ đi theo cột driver_stage riêng.

-- 1. Dịch vụ tài xế nhận -----------------------------------------------------------------------
alter table public.drivers
  add column if not exists active_services text[] not null
  default array['car', 'hire_driver', 'airport', 'maintenance', 'inspection'];

alter table public.drivers drop constraint if exists drivers_active_services_check;
alter table public.drivers
  add constraint drivers_active_services_check
  check (active_services <@ array['car', 'hire_driver', 'airport', 'maintenance', 'inspection']::text[]);

-- Tài xế tự bật/tắt dịch vụ của mình (policy drivers_update_own chỉ cho khi đã được duyệt).
grant update (active_services) on public.drivers to authenticated;

-- 1b. Mỗi lần app ghi vị trí đều làm mới location_updated_at --------------------------------------------------
-- Trigger cũ (007) chỉ làm mới khi tọa độ ĐỔI, nên tài xế đứng yên hoặc dùng vị trí thủ công sẽ bị coi là
-- mất tín hiệu sau 2 phút và ngừng nhận lời mời. `before update of lat, lng` chỉ chạy khi lệnh UPDATE có ghi
-- hai cột này (kể cả cùng giá trị cũ); bật/tắt dịch vụ hoặc is_online không làm đổi mốc này.
create or replace function public.touch_driver_location()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.location_updated_at = now();
  return new;
end;
$$;

drop trigger if exists drivers_touch_location on public.drivers;
create trigger drivers_touch_location
  before update of lat, lng on public.drivers
  for each row execute function public.touch_driver_location();

-- 2. Cột tài xế trên maintenance_appointments ----------------------------------------------------------
alter table public.maintenance_appointments
  add column if not exists driver_id          uuid references auth.users (id),
  add column if not exists driver_stage      text,
  add column if not exists driver_accepted_at timestamptz;

alter table public.maintenance_appointments drop constraint if exists maintenance_driver_stage_check;
alter table public.maintenance_appointments
  add constraint maintenance_driver_stage_check
  check (driver_stage is null
         or driver_stage in ('accepted', 'arrived', 'picked_up', 'at_center', 'returning', 'delivered'));

-- Mỗi tài xế chỉ có một đơn "đang di chuyển". Khi xe nằm ở cơ sở (at_center) tài xế được nhận chuyến khác.
create unique index if not exists maintenance_one_moving_job_per_driver
  on public.maintenance_appointments (driver_id)
  where driver_stage in ('accepted', 'arrived', 'picked_up', 'returning');

create index if not exists maintenance_open_by_time
  on public.maintenance_appointments (scheduled_at)
  where driver_id is null and status in ('pending', 'quoted', 'confirmed');

-- Tài xế đã nhận đơn xem được đơn của mình (gồm tên, SĐT khách). Khách vẫn chỉ sửa status/customer_approved_at.
drop policy if exists maintenance_select_assigned_driver on public.maintenance_appointments;
create policy maintenance_select_assigned_driver on public.maintenance_appointments
  for select to authenticated using (driver_id = auth.uid());

-- 3. Ảnh bàn giao xe bảo dưỡng ----------------------------------------------------------------------------
create table if not exists public.maintenance_handovers (
  appointment_id uuid not null references public.maintenance_appointments (id) on delete cascade,
  phase          text not null check (phase in ('pickup', 'return')),
  photo_paths    text[] not null check (cardinality(photo_paths) = 4),
  checklist      jsonb not null default '{}'::jsonb,
  created_by     uuid not null default auth.uid() references auth.users (id),
  created_at     timestamptz not null default now(),
  primary key (appointment_id, phase)
);

alter table public.maintenance_handovers enable row level security;

drop policy if exists maintenance_handovers_select_parties on public.maintenance_handovers;
create policy maintenance_handovers_select_parties on public.maintenance_handovers
  for select to authenticated using (
    exists (select 1 from public.maintenance_appointments m
             where m.id = appointment_id and (m.driver_id = auth.uid() or m.user_id = auth.uid()))
  );

revoke all on public.maintenance_handovers from anon, authenticated;
grant select on public.maintenance_handovers to authenticated;

-- Đường dẫn ảnh: <appointmentId>/<uid>/<phase>-<angle>-<ts>.jpg (cùng bucket booking-proofs)
drop policy if exists booking_proofs_maintenance_driver_insert on storage.objects;
create policy booking_proofs_maintenance_driver_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'booking-proofs'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.maintenance_appointments m
       where m.id::text = (storage.foldername(name))[1]
         and m.driver_id = auth.uid()
         and m.driver_stage in ('arrived', 'returning')
    )
  );

drop policy if exists booking_proofs_maintenance_parties_select on storage.objects;
create policy booking_proofs_maintenance_parties_select on storage.objects
  for select to authenticated using (
    bucket_id = 'booking-proofs'
    and exists (
      select 1 from public.maintenance_appointments m
       where m.id::text = (storage.foldername(name))[1]
         and (m.driver_id = auth.uid() or m.user_id = auth.uid())
    )
  );

-- 3b. Khách hủy đơn ---------------------------------------------------------------------------------------
-- Khách chỉ hủy được khi tài xế chưa lấy xe (chưa nhận, đang đến, hoặc đã đến nhưng chưa nhận xe).
drop policy if exists "maintenance_cancel_own" on public.maintenance_appointments;
create policy "maintenance_cancel_own" on public.maintenance_appointments
  for update to authenticated
  using (
    auth.uid() = user_id
    and status in ('pending', 'quoted')
    and (driver_stage is null or driver_stage in ('accepted', 'arrived'))
  )
  with check (auth.uid() = user_id and status = 'cancelled');

-- Khi đơn bị hủy lúc tài xế mới nhận/đến: giải phóng tài xế (giữ driver_id để tra cứu).
create or replace function public.maintenance_release_driver_on_cancel()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' and new.driver_stage in ('accepted', 'arrived') then
    new.driver_stage := null;
  end if;
  return new;
end;
$$;

drop trigger if exists maintenance_release_driver on public.maintenance_appointments;
create trigger maintenance_release_driver
  before update of status on public.maintenance_appointments
  for each row execute function public.maintenance_release_driver_on_cancel();

-- 4. Tài xế có đang bận không (chuyến đang chạy hoặc đơn bảo dưỡng đang di chuyển) -----------------------
create or replace function public.driver_is_busy(p_driver uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
           select 1 from public.bookings b
            where b.driver_id = p_driver and b.status in ('accepted', 'arrived', 'in_progress')
         )
      or exists (
           select 1 from public.maintenance_appointments m
            where m.driver_id = p_driver and m.driver_stage in ('accepted', 'arrived', 'picked_up', 'returning')
         );
$$;
revoke execute on function public.driver_is_busy(uuid) from public, anon, authenticated;

-- 5. Điều phối chuyến: chỉ mời tài xế đã bật dịch vụ đó và không bận ----------------------------------------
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

-- Nhận lời mời: chặn khi đang làm đơn bảo dưỡng đang di chuyển.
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
revoke execute on function public.accept_offer(uuid) from public, anon;
grant  execute on function public.accept_offer(uuid) to authenticated;

-- 6. Bảng đơn bảo dưỡng / đăng kiểm đang mở ---------------------------------------------------------------
-- Chỉ trả thông tin cần để quyết định nhận đơn (chưa lộ SĐT, biển số của khách).
create or replace function public.list_open_maintenance()
returns table (
  id uuid, service_type text, status text,
  vehicle_make text, vehicle_name text, vehicle_type text,
  pickup_address text, pickup_lat double precision, pickup_lng double precision,
  center_id text, center_name text, center_address text,
  scheduled_at timestamptz, note text, transport_fee numeric, distance_km double precision
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_driver public.drivers;
begin
  select * into v_driver from public.drivers d where d.id = auth.uid();
  if v_driver.id is null or v_driver.status <> 'approved' then
    return;
  end if;

  return query
  select m.id, m.service_type, m.status,
         m.vehicle_make, m.vehicle_name, m.vehicle_type,
         m.pickup_address,
         m.pickup_latitude::double precision, m.pickup_longitude::double precision,
         m.center_id, m.center_name, m.center_address,
         m.scheduled_at, m.note, m.transport_fee,
         case when v_driver.lat is not null and m.pickup_latitude is not null
              then public.driver_distance_km(v_driver.lat, v_driver.lng,
                     m.pickup_latitude::double precision, m.pickup_longitude::double precision)
         end
    from public.maintenance_appointments m
   where m.driver_id is null
     and m.status in ('pending', 'quoted', 'confirmed')
     and m.scheduled_at > now() - interval '2 hours'
     and (case m.service_type when 'inspection' then 'inspection' else 'maintenance' end) = any (v_driver.active_services)
     and (v_driver.lat is null or m.pickup_latitude is null
          or public.driver_distance_km(v_driver.lat, v_driver.lng,
               m.pickup_latitude::double precision, m.pickup_longitude::double precision) <= 20)
   order by m.scheduled_at
   limit 50;
end;
$$;

-- 7. Nhận đơn: first-come-first-served, chặn race bằng compare-and-set ------------------------------------
create or replace function public.accept_maintenance(p_id uuid)
returns public.maintenance_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver  public.drivers;
  v_current public.maintenance_appointments;
  v_updated public.maintenance_appointments;
  v_key     text;
begin
  select * into v_driver from public.drivers d where d.id = auth.uid() for update;
  if v_driver.id is null or v_driver.status <> 'approved' then
    raise exception 'DRIVER_NOT_AVAILABLE';
  end if;

  select * into v_current from public.maintenance_appointments m where m.id = p_id;
  if v_current.id is null then
    raise exception 'MAINTENANCE_TAKEN';
  end if;

  v_key := case v_current.service_type when 'inspection' then 'inspection' else 'maintenance' end;
  if not (v_key = any (v_driver.active_services)) then
    raise exception 'SERVICE_NOT_ENABLED';
  end if;
  if public.driver_is_busy(auth.uid()) then
    raise exception 'DRIVER_BUSY';
  end if;

  begin
    update public.maintenance_appointments m
       set driver_id = auth.uid(), driver_stage = 'accepted', driver_accepted_at = now()
     where m.id = p_id and m.driver_id is null and m.status in ('pending', 'quoted', 'confirmed')
     returning * into v_updated;
  exception when unique_violation then
    raise exception 'DRIVER_BUSY';
  end;

  if v_updated.id is null then
    raise exception 'MAINTENANCE_TAKEN';
  end if;
  return v_updated;
end;
$$;

-- 8. Chuyển bước ----------------------------------------------------------------------------------------------
create or replace function public.advance_maintenance(p_id uuid, p_next text)
returns public.maintenance_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev    text;
  v_current public.maintenance_appointments;
  v_updated public.maintenance_appointments;
begin
  v_prev := case p_next
    when 'arrived'   then 'accepted'
    when 'picked_up' then 'arrived'
    when 'at_center' then 'picked_up'
    when 'returning' then 'at_center'
    when 'delivered' then 'returning'
    else null end;
  if v_prev is null then
    raise exception 'INVALID_TRANSITION';
  end if;

  select * into v_current from public.maintenance_appointments m
   where m.id = p_id and m.driver_id = auth.uid();
  if v_current.id is null then
    raise exception 'BOOKING_NOT_ASSIGNED';
  end if;
  if v_current.status = 'cancelled' then
    raise exception 'MAINTENANCE_CANCELLED';
  end if;

  if p_next = 'picked_up' and not exists (
       select 1 from public.maintenance_handovers h where h.appointment_id = p_id and h.phase = 'pickup') then
    raise exception 'HANDOVER_REQUIRED';
  end if;
  if p_next = 'delivered' and not exists (
       select 1 from public.maintenance_handovers h where h.appointment_id = p_id and h.phase = 'return') then
    raise exception 'HANDOVER_REQUIRED';
  end if;
  -- Lấy xe ra khỏi cơ sở là di chuyển trở lại: không được khi đang chạy chuyến khác.
  if p_next = 'returning' and exists (
       select 1 from public.bookings b
        where b.driver_id = auth.uid() and b.status in ('accepted', 'arrived', 'in_progress')) then
    raise exception 'DRIVER_BUSY';
  end if;

  begin
    update public.maintenance_appointments m
       set driver_stage = p_next,
           status = case
                      when p_next = 'picked_up' and m.status in ('pending', 'confirmed') then 'in_progress'
                      when p_next = 'delivered' then 'completed'
                      else m.status
                    end
     where m.id = p_id and m.driver_id = auth.uid() and m.driver_stage = v_prev
     returning * into v_updated;
  exception when unique_violation then
    raise exception 'DRIVER_BUSY';
  end;

  if v_updated.id is null then
    raise exception 'STATE_CONFLICT';
  end if;
  return v_updated;
end;
$$;

-- Tài xế bỏ đơn trước khi nhận xe: đơn quay lại bảng đơn mở.
create or replace function public.driver_cancel_maintenance(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.maintenance_appointments;
begin
  update public.maintenance_appointments m
     set driver_id = null, driver_stage = null, driver_accepted_at = null
   where m.id = p_id and m.driver_id = auth.uid() and m.driver_stage in ('accepted', 'arrived')
   returning * into v_updated;
  if v_updated.id is null then
    raise exception 'STATE_CONFLICT';
  end if;
end;
$$;

-- 9. Ảnh bàn giao xe bảo dưỡng ------------------------------------------------------------------------------
create or replace function public.submit_maintenance_handover(
  p_id uuid, p_phase text, p_paths text[], p_checklist jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row  public.maintenance_appointments;
  v_path text;
begin
  select * into v_row from public.maintenance_appointments m
   where m.id = p_id and m.driver_id = auth.uid();
  if v_row.id is null then
    raise exception 'BOOKING_NOT_ASSIGNED';
  end if;

  if not ((p_phase = 'pickup' and v_row.driver_stage = 'arrived')
       or (p_phase = 'return' and v_row.driver_stage = 'returning')) then
    raise exception 'STATE_CONFLICT';
  end if;

  if cardinality(p_paths) <> 4 or (select count(distinct x) from unnest(p_paths) x) <> 4 then
    raise exception 'HANDOVER_PHOTOS_INVALID';
  end if;

  foreach v_path in array p_paths loop
    if v_path !~ ('^' || p_id::text || '/' || auth.uid()::text || '/' || p_phase || '-(front|rear|left|right)-[0-9]+\.jpg$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'booking-proofs' and o.name = v_path) then
      raise exception 'HANDOVER_PHOTOS_INVALID';
    end if;
  end loop;

  insert into public.maintenance_handovers (appointment_id, phase, photo_paths, checklist)
  values (p_id, p_phase, p_paths, coalesce(p_checklist, '{}'::jsonb))
  on conflict (appointment_id, phase)
  do update set photo_paths = excluded.photo_paths, checklist = excluded.checklist, created_at = now();
end;
$$;

-- 10. Khách xem tài xế của đơn bảo dưỡng ----------------------------------------------------------------------
create or replace function public.get_my_maintenance_driver(p_id uuid)
returns table (
  full_name text, phone text, vehicle_plate text, vehicle_make text, vehicle_model text, driver_stage text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.full_name, p.phone, d.vehicle_plate, d.vehicle_make, d.vehicle_model, m.driver_stage
    from public.maintenance_appointments m
    join public.profiles p on p.id = m.driver_id
    left join public.drivers d on d.id = m.driver_id
   where m.id = p_id and m.user_id = auth.uid() and m.driver_id is not null;
$$;

-- 11. Quyền thực thi ---------------------------------------------------------------------------------------------
revoke execute on function public.list_open_maintenance()                       from public, anon;
revoke execute on function public.accept_maintenance(uuid)                      from public, anon;
revoke execute on function public.advance_maintenance(uuid, text)               from public, anon;
revoke execute on function public.driver_cancel_maintenance(uuid)               from public, anon;
revoke execute on function public.submit_maintenance_handover(uuid, text, text[], jsonb) from public, anon;
revoke execute on function public.get_my_maintenance_driver(uuid)               from public, anon;
grant  execute on function public.list_open_maintenance()                       to authenticated;
grant  execute on function public.accept_maintenance(uuid)                      to authenticated;
grant  execute on function public.advance_maintenance(uuid, text)               to authenticated;
grant  execute on function public.driver_cancel_maintenance(uuid)               to authenticated;
grant  execute on function public.submit_maintenance_handover(uuid, text, text[], jsonb) to authenticated;
grant  execute on function public.get_my_maintenance_driver(uuid)               to authenticated;

-- 12. Realtime cho đơn bảo dưỡng (tài xế và khách thấy đổi bước ngay) -----------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'maintenance_appointments'
  ) then
    alter publication supabase_realtime add table public.maintenance_appointments;
  end if;
end;
$$;
