-- ============================================================================
-- DRIVEPLUS - FILE CẬP NHẬT DATABASE CHO ADMIN WEB & ĐIỀU PHỐI (023, 024, 025)
-- Hướng dẫn: Mở Supabase Dashboard > SQL Editor > Dán toàn bộ file này > Bấm Run.
-- Chuẩn hóa hoàn toàn theo PostgreSQL PL/pgSQL & kiến trúc của driver_app.
-- Chạy lại nhiều lần vẫn an toàn (Idempotent).
-- ============================================================================

begin;

-- ============================================================================
-- 1. HÀM KIỂM TRA QUYỀN ADMIN (is_admin & admin_require)
-- ============================================================================
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.admin_require()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.admin_require() from public, anon, authenticated;

-- ============================================================================
-- 2. BẢNG AUDIT LOG CHO ADMIN
-- ============================================================================
create table if not exists public.admin_audit_log (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null default auth.uid() references auth.users (id),
  action      text not null,
  target_type text not null,
  target_id   uuid,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists admin_audit_log_target_idx
  on public.admin_audit_log (target_type, target_id, created_at desc);

alter table public.admin_audit_log enable row level security;

drop policy if exists admin_audit_log_select on public.admin_audit_log;
create policy admin_audit_log_select on public.admin_audit_log
  for select to authenticated using (public.is_admin());

revoke all on public.admin_audit_log from anon, authenticated;
grant select on public.admin_audit_log to authenticated;

-- Policy SELECT toàn quyền cho admin trên các bảng chính
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'drivers', 'bookings', 'booking_offers', 'maintenance_appointments',
    'booking_handovers', 'maintenance_handovers', 'booking_ratings',
    'booking_cancellations', 'payments'
  ] loop
    if exists (select 1 from information_schema.tables where table_name = t) then
      execute format('drop policy if exists admin_select_all on public.%I', t);
      execute format(
        'create policy admin_select_all on public.%I for select to authenticated using (public.is_admin())',
        t
      );
    end if;
  end loop;
end;
$$;

-- ============================================================================
-- 3. HỖ TRỢ ĐIỂM DỪNG (STOPS) & PHỤ PHÍ ĐIỂM DỪNG (024)
-- ============================================================================
alter table public.bookings
  add column if not exists stops jsonb not null default '[]'::jsonb;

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

alter table public.pricing_rules
  add column if not exists stop_fee bigint not null default 5000 check (stop_fee >= 0);

-- ============================================================================
-- 4. RPC DUYỆT / KHÓA TÀI XẾ (admin_set_driver_status)
-- ============================================================================
create or replace function public.admin_set_driver_status(
  p_driver_id uuid,
  p_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_status text;
  v_name text;
begin
  perform public.admin_require();

  if p_status not in ('pending', 'approved', 'suspended') then
    raise exception 'Trạng thái không hợp lệ: %', p_status using errcode = '22023';
  end if;

  select d.status into v_old_status
    from public.drivers d
   where d.id = p_driver_id;

  if not found then
    raise exception 'Không tìm thấy tài xế: %', p_driver_id using errcode = 'P0002';
  end if;

  select p.full_name into v_name
    from public.profiles p
   where p.id = p_driver_id;

  if p_status = 'suspended' then
    if exists (
      select 1 from public.bookings
       where driver_id = p_driver_id
         and status in ('accepted', 'arrived', 'in_progress')
    ) then
      raise exception 'DRIVER_HAS_ACTIVE_TRIP: Tài xế đang thực hiện chuyến đi, không thể khóa'
        using errcode = 'P0001';
    end if;

    update public.drivers set is_online = false where id = p_driver_id;
    update public.booking_offers
       set status = 'cancelled', responded_at = now()
     where driver_id = p_driver_id and status = 'pending';
  end if;

  update public.drivers
     set status = p_status,
         updated_at = now()
   where id = p_driver_id;

  if p_status = 'approved' then
    update public.profiles
       set role = 'driver',
           updated_at = now()
     where id = p_driver_id
       and role <> 'admin';
  end if;

  insert into public.admin_audit_log (action, target_type, target_id, payload)
  values (
    'set_driver_status',
    'driver',
    p_driver_id,
    jsonb_build_object(
      'driver_name', v_name,
      'old_status', v_old_status,
      'new_status', p_status,
      'reason', p_reason
    )
  );

  return jsonb_build_object(
    'ok', true,
    'driver_id', p_driver_id,
    'old_status', v_old_status,
    'status', p_status
  );
end;
$$;

revoke execute on function public.admin_set_driver_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_driver_status(uuid, text, text) to authenticated;

-- Tùy chọn: Bật / Tắt tự động duyệt tài xế mới
create or replace function public.admin_set_auto_approve(p_auto boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.admin_require();

  if exists (select 1 from information_schema.tables where table_name = 'driver_settings') then
    update public.driver_settings set auto_approve = p_auto;
  end if;

  insert into public.admin_audit_log (action, target_type, payload)
  values ('set_auto_approve', 'system', jsonb_build_object('auto_approve', p_auto));

  return p_auto;
end;
$$;

revoke execute on function public.admin_set_auto_approve(boolean) from public, anon;
grant execute on function public.admin_set_auto_approve(boolean) to authenticated;

-- ============================================================================
-- 5. RPC QUÉT TÀI XẾ TRONG BÁN KÍNH X KM (admin_drivers_in_radius)
-- ============================================================================
create or replace function public.admin_drivers_in_radius(
  p_booking_id uuid,
  p_radius_km numeric default 10
)
returns table (
  driver_id uuid,
  driver_name text,
  driver_phone text,
  driver_code text,
  vehicle_plate text,
  vehicle_make text,
  vehicle_model text,
  vehicle_seats int,
  vehicle_type text,
  distance_km numeric,
  lat double precision,
  lng double precision,
  heading double precision,
  rating numeric,
  location_updated_at timestamptz,
  is_busy boolean,
  active_services text[]
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plat double precision;
  v_plng double precision;
begin
  perform public.admin_require();

  select pickup_lat, pickup_lng
    into v_plat, v_plng
    from public.bookings
   where id = p_booking_id;

  if not found then
    raise exception 'Không tìm thấy chuyến đi: %', p_booking_id using errcode = 'P0002';
  end if;

  if v_plat is null or v_plng is null then
    raise exception 'Chuyến đi thiếu tọa độ điểm đón' using errcode = '22023';
  end if;

  return query
  select
    d.id as driver_id,
    p.full_name as driver_name,
    p.phone as driver_phone,
    d.driver_code,
    d.vehicle_plate,
    d.vehicle_make,
    d.vehicle_model,
    d.vehicle_seats,
    d.vehicle_type,
    round(public.driver_distance_km(d.lat, d.lng, v_plat, v_plng)::numeric, 2) as distance_km,
    d.lat,
    d.lng,
    d.heading,
    coalesce((
      select round(avg(r.rating)::numeric, 1)
        from public.booking_ratings r
       where r.driver_id = d.id
    ), 4.8) as rating,
    d.location_updated_at,
    (
      exists (
        select 1 from public.bookings b
         where b.driver_id = d.id and b.status in ('accepted', 'arrived', 'in_progress')
      )
      or exists (
        select 1 from public.maintenance_appointments m
         where m.driver_id = d.id and m.driver_stage in ('accepted', 'arrived', 'picked_up', 'returning')
      )
    ) as is_busy,
    d.active_services
  from public.drivers d
  join public.profiles p on p.id = d.id
  where d.status = 'approved'
    and d.is_online = true
    and d.lat is not null and d.lng is not null
    and public.driver_distance_km(d.lat, d.lng, v_plat, v_plng) <= p_radius_km::double precision
  order by distance_km asc;
end;
$$;

revoke execute on function public.admin_drivers_in_radius(uuid, numeric) from public, anon;
grant execute on function public.admin_drivers_in_radius(uuid, numeric) to authenticated;

-- ============================================================================
-- 6. RPC GẮN CUỐC THỦ CÔNG (admin_force_offer)
-- Tuân thủ chặt chẽ chuẩn PostgreSQL & cơ chế Realtime của driver_app
-- ============================================================================
create or replace function public.admin_force_offer(
  p_booking_id uuid,
  p_driver_id uuid,
  p_ttl_seconds int default 60
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_driver public.drivers;
  v_driver_name text;
  v_offer_id uuid;
  v_expires_at timestamptz;
begin
  perform public.admin_require();

  -- 1. Kiểm tra chuyến đi
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Không tìm thấy chuyến: %', p_booking_id using errcode = 'P0002';
  end if;
  if v_booking.status <> 'pending' then
    raise exception 'Chuyến không ở trạng thái pending (hiện tại: %)', v_booking.status using errcode = 'P0001';
  end if;

  -- 2. Kiểm tra tài xế (select riêng vào v_driver theo chuẩn PL/pgSQL của driver_app)
  select * into v_driver from public.drivers where id = p_driver_id;
  if not found then
    raise exception 'Không tìm thấy tài xế: %', p_driver_id using errcode = 'P0002';
  end if;
  if v_driver.status <> 'approved' then
    raise exception 'Tài xế chưa được duyệt (status: %)', v_driver.status using errcode = 'P0001';
  end if;

  -- Lấy tên tài xế từ bảng profiles
  select p.full_name into v_driver_name from public.profiles p where p.id = p_driver_id;

  -- 3. Chuẩn bị lời mời: Xóa lời mời cũ giữa booking này và driver này (nếu có trước đó)
  -- Theo đúng chuẩn của 015_favorite_drivers để tạo dòng INSERT mới, kích hoạt Realtime tới driver_app
  delete from public.booking_offers
   where booking_id = p_booking_id and driver_id = p_driver_id;

  -- Hủy bất kỳ offer pending nào khác của chuyến này hoặc của tài xế này
  update public.booking_offers
     set status = 'cancelled', responded_at = now()
   where (booking_id = p_booking_id or driver_id = p_driver_id) and status = 'pending';

  v_expires_at := now() + (greatest(15, coalesce(p_ttl_seconds, 60)) || ' seconds')::interval;

  -- 4. Tạo lời mời trực tiếp cho tài xế
  insert into public.booking_offers (
    booking_id, driver_id, score, expires_at, service_type, car_type,
    pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
    distance_km, estimated_price, scheduled_at, status
  ) values (
    p_booking_id, p_driver_id, 999.0, v_expires_at, v_booking.service_type, v_booking.car_type,
    v_booking.pickup_address, v_booking.pickup_lat, v_booking.pickup_lng,
    v_booking.dropoff_address, v_booking.dropoff_lat, v_booking.dropoff_lng,
    v_booking.distance_km, v_booking.estimated_price, v_booking.scheduled_at, 'pending'
  ) returning id into v_offer_id;

  -- 5. Ghi nhật ký audit
  insert into public.admin_audit_log (action, target_type, target_id, payload)
  values (
    'force_offer',
    'booking',
    p_booking_id,
    jsonb_build_object(
      'driver_id', p_driver_id,
      'driver_name', v_driver_name,
      'offer_id', v_offer_id,
      'ttl_seconds', coalesce(p_ttl_seconds, 60),
      'expires_at', v_expires_at
    )
  );

  return jsonb_build_object(
    'ok', true,
    'offer_id', v_offer_id,
    'booking_id', p_booking_id,
    'driver_id', p_driver_id,
    'driver_name', v_driver_name,
    'expires_at', v_expires_at
  );
end;
$$;

revoke execute on function public.admin_force_offer(uuid, uuid, int) from public, anon;
grant execute on function public.admin_force_offer(uuid, uuid, int) to authenticated;

-- ============================================================================
-- 7. TỔNG HỢP VIEWS HIỂN THỊ ADMIN (admin_bookings_v & admin_drivers_v)
-- An toàn: Bật security_invoker = true và chặn người dùng thường qua is_admin()
-- ============================================================================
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
  -- Khách
  cp.full_name as customer_name,
  cp.phone as customer_phone,
  cp.email as customer_email,
  -- Tài xế
  dp.full_name as driver_name,
  dp.phone as driver_phone,
  d.vehicle_plate,
  d.vehicle_make,
  d.vehicle_model,
  d.lat as driver_lat,
  d.lng as driver_lng,
  d.heading as driver_heading,
  -- Lời mời pending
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

revoke all on public.admin_bookings_v from anon, public;
revoke all on public.admin_drivers_v from anon, public;
grant select on public.admin_bookings_v to authenticated;
grant select on public.admin_drivers_v to authenticated;

commit;


-- 6. HỖ TRỢ XÁC NHẬN TIẾN ĐỘ TỪNG ĐIỂM DỪNG (026)
create or replace function public.advance_booking_stop(
  p_booking_id uuid,
  p_stop_index int,
  p_action text -- 'arrive' hoặc 'complete'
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

revoke execute on function public.advance_booking_stop(uuid, int, text) from public, anon;
grant execute on function public.advance_booking_stop(uuid, int, text) to authenticated;
