-- 031_tight_sync_and_fixes.sql
-- Đồng bộ chặt chẽ user_app3 <-> driver_app <-> Supabase:
--   1. Mở rộng hire_pricing_rules hỗ trợ sàn giá tối thiểu theo quãng đường (tránh cuốc dài giá rẻ ~1.500đ/km)
--   2. Bảng maintenance_centers (Bảo dưỡng & Đăng kiểm ở TP.HCM, Hà Nội, Đà Nẵng) dùng chung user_app3 & driver_app
--   3. RPC list_nearby_hire_drivers: liệt kê tài xế thật đang online để HireDriverScreen hiển thị (không lộ SĐT/CCCD)
--   4. Gia cố bucket booking-proofs & quyền đọc/ghi ảnh bàn giao xe, đánh giá sao
-- An toàn khi chạy lại nhiều lần.

begin;

-- ============================================================================
-- 1. Mở rộng bảng hire_pricing_rules (thêm sàn giá theo quãng đường)
-- ============================================================================
alter table public.hire_pricing_rules
  add column if not exists base_km numeric not null default 2 check (base_km >= 0),
  add column if not exists base_distance_price int not null default 60000 check (base_distance_price >= 0),
  add column if not exists per_km int not null default 12000 check (per_km >= 0);

update public.hire_pricing_rules
   set base_km = coalesce(base_km, 2),
       base_distance_price = greatest(coalesce(base_distance_price, 60000), 60000),
       per_km = greatest(coalesce(per_km, 12000), 12000)
 where id = 'default';

-- ============================================================================
-- 2. Bảng cơ sở bảo dưỡng & trung tâm đăng kiểm (maintenance_centers)
-- ============================================================================
create table if not exists public.maintenance_centers (
  id text primary key,
  name text not null,
  address text not null,
  city text not null,
  service_scope text[] not null default array['periodic', 'inspection'],
  latitude double precision not null,
  longitude double precision not null,
  rating numeric(2,1) not null default 4.8,
  is_propose boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.maintenance_centers enable row level security;

drop policy if exists "maintenance_centers_select_all" on public.maintenance_centers;
create policy "maintenance_centers_select_all" on public.maintenance_centers
  for select to anon, authenticated
  using (is_active = true);

revoke all on public.maintenance_centers from public;
grant select on public.maintenance_centers to anon, authenticated;

insert into public.maintenance_centers (
  id, name, address, city, service_scope, latitude, longitude, rating, is_propose, is_active
) values
  ('center_1', 'DrivePlus Auto Care Q7', '123 Nguyễn Văn Linh, P. Tân Phong, Quận 7, TP.HCM', 'TP.HCM', array['periodic', 'inspection'], 10.7298, 106.7180, 4.9, true, true),
  ('center_2', 'DrivePlus Service Q4', '45 Tôn Thất Thuyết, P. 1, Quận 4, TP.HCM', 'TP.HCM', array['periodic'], 10.7604, 106.7040, 4.7, false, true),
  ('center_3', 'DrivePlus Workshop Q1', '89 Nguyễn Du, P. Bến Nghé, Quận 1, TP.HCM', 'TP.HCM', array['periodic', 'inspection'], 10.7750, 106.7000, 4.8, false, true),
  ('center_4', 'Trung tâm Đăng kiểm 50-03V TP.HCM', '107 Phú Châu, P. Tam Bình, TP. Thủ Đức, TP.HCM', 'TP.HCM', array['inspection'], 10.8695, 106.7372, 4.8, false, true),
  ('center_hn_1', 'DrivePlus Auto Care Cầu Giấy', '18 Phạm Hùng, P. Mỹ Đình 2, Q. Nam Từ Liêm, Hà Nội', 'Hà Nội', array['periodic', 'inspection'], 21.0285, 105.7782, 4.9, true, true),
  ('center_hn_2', 'DrivePlus Service Hai Bà Trưng', '210 Trần Khát Chân, P. Thanh Nhàn, Q. Hai Bà Trưng, Hà Nội', 'Hà Nội', array['periodic'], 21.0086, 105.8569, 4.8, false, true),
  ('center_hn_3', 'Trung tâm Đăng kiểm 29-03V Hà Nội', '3 Đường Láng (Cầu Giấy), P. Láng Thượng, Q. Đống Đa, Hà Nội', 'Hà Nội', array['inspection'], 21.0280, 105.8037, 4.8, true, true),
  ('center_dn_1', 'DrivePlus Care Hải Châu', '156 Nguyễn Hữu Thọ, P. Hòa Thuận Tây, Q. Hải Châu, Đà Nẵng', 'Đà Nẵng', array['periodic', 'inspection'], 16.0471, 108.2097, 4.8, false, true)
on conflict (id) do update set
  name = excluded.name,
  address = excluded.address,
  city = excluded.city,
  service_scope = excluded.service_scope,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  rating = excluded.rating,
  is_propose = excluded.is_propose,
  is_active = excluded.is_active;

-- ============================================================================
-- 3. RPC liệt kê tài xế đang trực tuyến phục vụ Thuê tài xế (ẩn SĐT/CCCD)
-- ============================================================================
drop function if exists public.list_nearby_hire_drivers(double precision, double precision, int);
create or replace function public.list_nearby_hire_drivers(
  p_lat double precision default null,
  p_lng double precision default null,
  p_limit int default 10
)
returns table (
  driver_id uuid,
  driver_code text,
  full_name text,
  vehicle_type text,
  vehicle_plate text,
  vehicle_make text,
  vehicle_model text,
  avg_rating numeric,
  rated_count int,
  completed_trips int,
  distance_km double precision,
  is_online boolean,
  is_favorite boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    d.id as driver_id,
    d.driver_code,
    p.full_name,
    d.vehicle_type,
    d.vehicle_plate,
    d.vehicle_make,
    d.vehicle_model,
    coalesce((
      select round(avg(r.rating)::numeric, 1)
      from public.booking_ratings r
      where r.driver_id = d.id
    ), 4.8) as avg_rating,
    (select count(*)::int from public.booking_ratings r where r.driver_id = d.id) as rated_count,
    (select count(*)::int from public.bookings b where b.driver_id = d.id and b.status = 'completed') as completed_trips,
    case
      when p_lat is not null and p_lng is not null and d.lat is not null and d.lng is not null
        then round(public.driver_distance_km(p_lat, p_lng, d.lat, d.lng)::numeric, 1)::double precision
      else null
    end as distance_km,
    d.is_online,
    exists (
      select 1 from public.favorite_drivers f
      where f.user_id = auth.uid() and f.driver_id = d.id
    ) as is_favorite
  from public.drivers d
  join public.profiles p on p.id = d.id
  where auth.uid() is not null
    and d.status = 'approved'
    and d.is_online = true
    and 'hire_driver' = any (d.active_services)
    and not public.driver_is_busy(d.id)
  order by
    case
      when p_lat is not null and p_lng is not null and d.lat is not null and d.lng is not null
        then public.driver_distance_km(p_lat, p_lng, d.lat, d.lng)
      else 99999
    end asc,
    d.location_updated_at desc nulls last
  limit greatest(1, least(coalesce(p_limit, 10), 20));
$$;

revoke execute on function public.list_nearby_hire_drivers(double precision, double precision, int) from public, anon;
grant execute on function public.list_nearby_hire_drivers(double precision, double precision, int) to authenticated;

-- ============================================================================
-- 4. Gia cố bucket ảnh bàn giao (booking-proofs) cho Web & Mobile
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'booking-proofs',
  'booking-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- ============================================================================
-- 5. Cập nhật advance_booking: không bắt buộc ảnh bàn giao xe đối với Thuê tài xế
-- ============================================================================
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

commit;
