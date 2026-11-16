-- 025: Thao tác quản trị nâng cao cho admin_web (Phase 2 & 5). Chạy SAU 024.
-- Bao gồm:
--   1. admin_set_driver_status: Duyệt / khóa / mở khóa tài xế kèm audit log
--   2. admin_set_auto_approve: Bật/tắt tự động duyệt tài xế mới
--   3. admin_drivers_in_radius: Quét danh sách tài xế online trong bán kính X km quanh khách
--   4. admin_force_offer: Gán cuốc thủ công cho tài xế được chọn (bán kính X km)
--   5. admin_bookings_v & admin_drivers_v: Views tổng hợp phục vụ giao diện admin
--
-- Chạy lại nhiều lần vẫn an toàn.

begin;

-- ============================================================================
-- 1. admin_set_driver_status: Duyệt / Khóa / Mở khóa tài xế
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

  select d.status, p.full_name into v_old_status, v_name
    from public.drivers d
    join public.profiles p on p.id = d.id
   where d.id = p_driver_id;

  if not found then
    raise exception 'Không tìm thấy tài xế: %', p_driver_id using errcode = 'P0002';
  end if;

  -- Nếu đang chở khách mà admin muốn khóa, cần cảnh báo (cho phép nếu bắt buộc)
  if p_status = 'suspended' then
    if exists (
      select 1 from public.bookings
       where driver_id = p_driver_id
         and status in ('accepted', 'arrived', 'in_progress')
    ) then
      raise exception 'DRIVER_HAS_ACTIVE_TRIP: Tài xế đang thực hiện chuyến đi, không thể khóa ngay lúc này'
        using errcode = 'P0001';
    end if;

    -- Tắt online và hủy các lời mời đang chờ
    update public.drivers set is_online = false where id = p_driver_id;
    update public.booking_offers
       set status = 'cancelled', responded_at = now()
     where driver_id = p_driver_id and status = 'pending';
  end if;

  -- Cập nhật trạng thái
  update public.drivers
     set status = p_status,
         updated_at = now()
   where id = p_driver_id;

  -- Nếu duyệt approved, đảm bảo profiles.role = 'driver'
  if p_status = 'approved' then
    update public.profiles
       set role = 'driver',
           updated_at = now()
     where id = p_driver_id
       and role <> 'admin'; -- Không hạ quyền admin nếu có
  end if;

  -- Ghi nhật ký audit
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

-- ============================================================================
-- 2. admin_set_auto_approve: Bật / Tắt chế độ tự động duyệt tài xế
-- ============================================================================
create or replace function public.admin_set_auto_approve(p_auto boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.admin_require();

  -- Cập nhật bảng driver_settings nếu có (từ migration 009)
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
-- 3. admin_drivers_in_radius: Quét tài xế online trong bán kính X km quanh điểm đón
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
  v_status text;
begin
  perform public.admin_require();

  select pickup_lat, pickup_lng, status
    into v_plat, v_plng, v_status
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
    coalesce(d.driver_code, 'DP-' || upper(substr(d.id::text, 1, 6))) as driver_code,
    d.vehicle_plate,
    d.vehicle_make,
    d.vehicle_model,
    d.vehicle_seats,
    d.vehicle_type,
    round((
      6371 * 2 * asin(sqrt(
        power(sin(radians(d.lat - v_plat) / 2), 2) +
        cos(radians(v_plat)) * cos(radians(d.lat)) * power(sin(radians(d.lng - v_plng) / 2), 2)
      ))
    )::numeric, 2) as distance_km,
    d.lat,
    d.lng,
    d.heading,
    coalesce(public.driver_recent_rating(d.id), 4.5) as rating,
    d.location_updated_at,
    exists(
      select 1 from public.bookings b
       where b.driver_id = d.id
         and b.status in ('accepted', 'arrived', 'in_progress')
    ) as is_busy,
    d.active_services
  from public.drivers d
  join public.profiles p on p.id = d.id
  where d.status = 'approved'
    and d.is_online = true
    and d.lat is not null
    and d.lng is not null
    and (
      6371 * 2 * asin(sqrt(
        power(sin(radians(d.lat - v_plat) / 2), 2) +
        cos(radians(v_plat)) * cos(radians(d.lat)) * power(sin(radians(d.lng - v_plng) / 2), 2)
      ))
    ) <= p_radius_km
  order by distance_km asc;
end;
$$;

revoke execute on function public.admin_drivers_in_radius(uuid, numeric) from public, anon;
grant execute on function public.admin_drivers_in_radius(uuid, numeric) to authenticated;

-- ============================================================================
-- 4. admin_force_offer: Gán cuốc thủ công cho tài xế trong danh sách quét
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
  v_b public.bookings;
  v_d public.drivers;
  v_p public.profiles;
  v_offer_id uuid;
  v_expires timestamptz;
  v_dist numeric;
begin
  perform public.admin_require();

  -- Khóa dòng booking
  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Không tìm thấy chuyến đi: %', p_booking_id using errcode = 'P0002';
  end if;

  if v_b.status <> 'pending' then
    raise exception 'Chỉ có thể gán cuốc khi chuyến ở trạng thái pending (hiện tại: %)', v_b.status
      using errcode = 'P0001';
  end if;

  -- Kiểm tra tài xế
  select * into v_d from public.drivers where id = p_driver_id;
  if not found or v_d.status <> 'approved' then
    raise exception 'Tài xế chưa được duyệt hoặc không tồn tại' using errcode = 'P0001';
  end if;

  select * into v_p from public.profiles where id = p_driver_id;

  -- Tính khoảng cách
  if v_b.pickup_lat is not null and v_b.pickup_lng is not null and v_d.lat is not null and v_d.lng is not null then
    v_dist := round((
      6371 * 2 * asin(sqrt(
        power(sin(radians(v_d.lat - v_b.pickup_lat) / 2), 2) +
        cos(radians(v_b.pickup_lat)) * cos(radians(v_d.lat)) * power(sin(radians(v_d.lng - v_b.pickup_lng) / 2), 2)
      ))
    )::numeric, 2);
  else
    v_dist := null;
  end if;

  -- 1. Chuẩn bị lời mời: Xóa lời mời cũ giữa booking này và driver này (nếu có)
  -- theo đúng chuẩn của 015_favorite_drivers để tạo dòng INSERT mới, kích hoạt Realtime tới driver_app
  delete from public.booking_offers
   where booking_id = p_booking_id and driver_id = p_driver_id;

  -- Hủy lời mời pending hiện tại của chuyến hoặc của tài xế này
  update public.booking_offers
     set status = 'cancelled', responded_at = now()
   where (booking_id = p_booking_id or driver_id = p_driver_id) and status = 'pending';

  v_expires := now() + make_interval(secs => greatest(15, coalesce(p_ttl_seconds, 60)));

  -- 2. Tạo lời mời cho tài xế được chỉ định
  insert into public.booking_offers (
    booking_id, driver_id, status, expires_at, created_at, responded_at,
    service_type, car_type, pickup_address, pickup_lat, pickup_lng,
    dropoff_address, dropoff_lat, dropoff_lng, distance_km, estimated_price,
    scheduled_at, score
  ) values (
    v_b.id, v_d.id, 'pending', v_expires, now(), null,
    v_b.service_type, v_b.car_type, v_b.pickup_address, v_b.pickup_lat, v_b.pickup_lng,
    v_b.dropoff_address, v_b.dropoff_lat, v_b.dropoff_lng, v_b.distance_km, v_b.estimated_price,
    v_b.scheduled_at, 999.0
  )
  returning id into v_offer_id;

  -- Ghi log audit
  insert into public.admin_audit_log (action, target_type, target_id, payload)
  values (
    'force_offer',
    'booking',
    v_b.id,
    jsonb_build_object(
      'driver_id', v_d.id,
      'driver_name', v_p.full_name,
      'driver_phone', v_p.phone,
      'distance_km', v_dist,
      'expires_at', v_expires,
      'offer_id', v_offer_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'offer_id', v_offer_id,
    'booking_id', v_b.id,
    'driver_id', v_d.id,
    'driver_name', v_p.full_name,
    'expires_at', v_expires
  );
end;
$$;

revoke execute on function public.admin_force_offer(uuid, uuid, int) from public, anon;
grant execute on function public.admin_force_offer(uuid, uuid, int) to authenticated;

-- ============================================================================
-- 5. Views: admin_bookings_v & admin_drivers_v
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
  -- Khách hàng
  p_cust.full_name as customer_name,
  p_cust.phone as customer_phone,
  p_cust.email as customer_email,
  -- Tài xế
  p_drv.full_name as driver_name,
  p_drv.phone as driver_phone,
  d.vehicle_plate,
  d.vehicle_make,
  d.vehicle_model,
  d.lat as driver_lat,
  d.lng as driver_lng,
  d.heading as driver_heading,
  -- Lời mời pending gần nhất (nếu đang chờ tài xế)
  o.id as pending_offer_id,
  o.driver_id as pending_offer_driver_id,
  o.expires_at as pending_offer_expires_at,
  p_off.full_name as pending_driver_name
from public.bookings b
left join public.profiles p_cust on p_cust.id = b.user_id
left join public.profiles p_drv on p_drv.id = b.driver_id
left join public.drivers d on d.id = b.driver_id
left join lateral (
  select o_sub.id, o_sub.driver_id, o_sub.expires_at
    from public.booking_offers o_sub
   where o_sub.booking_id = b.id
     and o_sub.status = 'pending'
     and o_sub.expires_at > now()
   order by o_sub.created_at desc
   limit 1
) o on true
left join public.profiles p_off on p_off.id = o.driver_id;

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
  coalesce(public.driver_recent_rating(d.id), 4.5) as rating,
  (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed') as completed_trips,
  exists(
    select 1 from public.bookings b
     where b.driver_id = d.id
       and b.status in ('accepted', 'arrived', 'in_progress')
  ) as is_busy
from public.drivers d
join public.profiles p on p.id = d.id;

commit;
