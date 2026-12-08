-- ============================================================================
-- 03_maintenance_and_inspection.sql
-- Bảo dưỡng định kỳ & Đăng kiểm hộ: maintenance_appointments,
-- maintenance_centers, maintenance_handovers, hàm driver_is_busy,
-- toàn bộ luồng báo giá thương lượng & bàn giao ảnh bảo dưỡng/đăng kiểm,
-- và list_nearby_hire_drivers (đặt sau driver_is_busy).
-- Hợp nhất từ: 003, 004(maintenance), 006, 007(insert_own), 014(maintenance),
--              019(payment_method), 031(centers, list_nearby_hire_drivers),
--              032(negotiation), 033(inspection_details), 034(advance_maintenance).
-- Idempotent: An toàn khi chạy trên DB mới hoặc chạy lại nhiều lần.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. BẢNG MAINTENANCE_APPOINTMENTS (ĐƠN BẢO DƯỠNG & ĐĂNG KIỂM HỘ)
-- ----------------------------------------------------------------------------
create table if not exists public.maintenance_appointments (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  driver_id            uuid references auth.users(id),
  service_type         text not null default 'periodic'
    check (service_type in ('periodic', 'inspection')),
  status               text not null default 'pending',
  driver_stage         text,
  driver_accepted_at   timestamptz,
  package_id           text,
  package_name         text,
  center_id            text,
  center_name          text,
  center_address       text,
  center_latitude      numeric(10, 7),
  center_longitude     numeric(10, 7),
  customer_name        text not null,
  customer_phone       text not null,
  car_model            text not null,
  vehicle_make         text,
  vehicle_type         text,
  vehicle_name         text,
  license_plate        text,
  registration_year    integer,
  last_maintenance     text,
  pickup_address       text,
  pickup_latitude      numeric(10, 7),
  pickup_longitude     numeric(10, 7),
  scheduled_at         timestamptz not null,
  note                 text,
  negotiated_note      text,
  inspection_details   jsonb,
  base_price           numeric(12,0),
  vat_amount           numeric(12,0),
  total_price          numeric(12,0),
  transport_fee        numeric(12,0),
  repair_quote         numeric(12,0),
  payment_method       text not null default 'cash',
  customer_approved_at timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

alter table public.maintenance_appointments
  add column if not exists vehicle_make         text,
  add column if not exists vehicle_type         text,
  add column if not exists vehicle_name         text,
  add column if not exists license_plate        text,
  add column if not exists registration_year    integer,
  add column if not exists last_maintenance     text,
  add column if not exists pickup_address       text,
  add column if not exists pickup_latitude      numeric(10, 7),
  add column if not exists pickup_longitude     numeric(10, 7),
  add column if not exists transport_fee        numeric(12, 0),
  add column if not exists repair_quote         numeric(12, 0),
  add column if not exists customer_approved_at timestamptz,
  add column if not exists driver_id            uuid references auth.users(id),
  add column if not exists driver_stage         text,
  add column if not exists driver_accepted_at   timestamptz,
  add column if not exists negotiated_note      text,
  add column if not exists inspection_details   jsonb,
  add column if not exists center_latitude      numeric(10, 7),
  add column if not exists center_longitude     numeric(10, 7),
  add column if not exists payment_method       text not null default 'cash';

comment on column public.maintenance_appointments.inspection_details is
  'Structured inspection request metadata (vehicle_group, plate_color, expiry_status, expiry_date, documents, addons, center_lat, center_lng).';

-- Chuẩn hóa payment_method trước khi tạo constraint
do $$
declare
  r record;
begin
  for r in (
    select c.conname
      from pg_constraint c
      join pg_class t on c.conrelid = t.oid
      join pg_namespace n on t.relnamespace = n.oid
     where n.nspname = 'public'
       and t.relname = 'maintenance_appointments'
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%payment_method%'
  ) loop
    execute format('alter table public.maintenance_appointments drop constraint %I', r.conname);
  end loop;
end;
$$;

update public.maintenance_appointments
   set payment_method = 'cash'
 where payment_method is null or payment_method not in ('cash', 'wallet');

alter table public.maintenance_appointments
  alter column payment_method set default 'cash',
  alter column payment_method set not null;

alter table public.maintenance_appointments drop constraint if exists maintenance_appointments_payment_method_check;
alter table public.maintenance_appointments
  add constraint maintenance_appointments_payment_method_check
  check (payment_method in ('cash', 'wallet'));

alter table public.maintenance_appointments drop constraint if exists maintenance_appointments_status_check;
alter table public.maintenance_appointments
  add constraint maintenance_appointments_status_check
  check (status in ('pending', 'quoted', 'confirmed', 'in_progress', 'completed', 'cancelled'));

alter table public.maintenance_appointments drop constraint if exists maintenance_appointments_quoted_repair_quote_check;
alter table public.maintenance_appointments
  add constraint maintenance_appointments_quoted_repair_quote_check
  check (status <> 'quoted' or repair_quote is not null);

alter table public.maintenance_appointments drop constraint if exists maintenance_appointments_registration_year_check;
alter table public.maintenance_appointments
  add constraint maintenance_appointments_registration_year_check
  check (registration_year is null or registration_year between 1900 and 2100);

alter table public.maintenance_appointments drop constraint if exists maintenance_driver_stage_check;
alter table public.maintenance_appointments
  add constraint maintenance_driver_stage_check
  check (driver_stage is null
         or driver_stage in ('accepted', 'arrived', 'picked_up', 'at_center', 'returning', 'delivered'));

-- Mỗi tài xế chỉ có một đơn bảo dưỡng/đăng kiểm "đang di chuyển"
create unique index if not exists maintenance_one_moving_job_per_driver
  on public.maintenance_appointments (driver_id)
  where driver_stage in ('accepted', 'arrived', 'picked_up', 'returning');

create index if not exists maintenance_open_by_time
  on public.maintenance_appointments (scheduled_at)
  where driver_id is null and status in ('pending', 'quoted', 'confirmed');

-- Triggers
drop trigger if exists maintenance_set_updated_at on public.maintenance_appointments;
create trigger maintenance_set_updated_at
  before update on public.maintenance_appointments
  for each row execute function public.set_updated_at();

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

-- RLS & Phân quyền
alter table public.maintenance_appointments enable row level security;

drop policy if exists "maintenance_select_own" on public.maintenance_appointments;
create policy "maintenance_select_own" on public.maintenance_appointments
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists maintenance_select_assigned_driver on public.maintenance_appointments;
create policy maintenance_select_assigned_driver on public.maintenance_appointments
  for select to authenticated
  using (driver_id = auth.uid());

drop policy if exists "maintenance_insert_own" on public.maintenance_appointments;
create policy "maintenance_insert_own" on public.maintenance_appointments
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and status = 'pending'
    and transport_fee is null
    and repair_quote is null
    and customer_approved_at is null
  );

drop policy if exists "maintenance_cancel_own" on public.maintenance_appointments;
create policy "maintenance_cancel_own" on public.maintenance_appointments
  for update to authenticated
  using (
    auth.uid() = user_id
    and status in ('pending', 'quoted')
    and (driver_stage is null or driver_stage in ('accepted', 'arrived'))
  )
  with check (auth.uid() = user_id and status = 'cancelled');

drop policy if exists "maintenance_approve_quote_own" on public.maintenance_appointments;
create policy "maintenance_approve_quote_own" on public.maintenance_appointments
  for update to authenticated
  using (auth.uid() = user_id and status = 'quoted')
  with check (
    auth.uid() = user_id
    and status = 'confirmed'
    and customer_approved_at is not null
  );

revoke update on public.maintenance_appointments from authenticated;
grant update (status, customer_approved_at)
  on public.maintenance_appointments to authenticated;

-- ----------------------------------------------------------------------------
-- 2. BẢNG CƠ SỞ BẢO DƯỠNG & TRUNG TÂM ĐĂNG KIỂM (MAINTENANCE_CENTERS)
-- ----------------------------------------------------------------------------
create table if not exists public.maintenance_centers (
  id            text primary key,
  name          text not null,
  address       text not null,
  city          text not null,
  service_scope text[] not null default array['periodic', 'inspection'],
  latitude      double precision not null,
  longitude     double precision not null,
  rating        numeric(2,1) not null default 4.8,
  is_propose    boolean not null default false,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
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
  ('center_dn_1', 'DrivePlus Care Hải Châu', '156 Nguyễn Hữu Thọ, P. Hòa Thuận Tây, Q. Hải Châu, Đà Nẵng', 'Đà Nẵng', array['periodic', 'inspection'], 16.0471, 108.2097, 4.8, false, true),
  ('center_hp_1', 'Trung tâm Đăng kiểm 15-01V Hải Phòng', 'Đường Phạm Văn Đồng, P. Anh Dũng, Q. Dương Kinh, Hải Phòng', 'Hải Phòng', array['inspection'], 20.8065, 106.6838, 4.8, false, true),
  ('center_qn_1', 'Trung tâm Đăng kiểm 14-01D Quảng Ninh', 'Phường Bãi Cháy, TP. Hạ Long, Quảng Ninh', 'Quảng Ninh', array['inspection'], 20.9599, 107.0428, 4.7, false, true),
  ('center_bn_1', 'Trung tâm Đăng kiểm 99-01S Bắc Ninh', 'Lô 33 KCN Đại Đồng - Hoàn Sơn, Tiên Du, Bắc Ninh', 'Bắc Ninh', array['inspection'], 21.1194, 105.9863, 4.8, false, true),
  ('center_hy_1', 'Trung tâm Đăng kiểm 89-01S Hưng Yên', 'QL39A, P. An Tảo, TP. Hưng Yên, Hưng Yên', 'Hưng Yên', array['inspection'], 20.6657, 106.0681, 4.8, false, true),
  ('center_th_1', 'Trung tâm Đăng kiểm 36-01S Thanh Hóa', 'Đại lộ Lê Lợi, P. Đông Hương, TP. Thanh Hóa, Thanh Hóa', 'Thanh Hóa', array['inspection'], 19.8067, 105.7852, 4.7, false, true),
  ('center_na_1', 'Trung tâm Đăng kiểm 37-01S Nghệ An', 'Số 72 Phan Bội Châu, TP. Vinh, Nghệ An', 'Nghệ An', array['inspection'], 18.6852, 105.6672, 4.8, false, true),
  ('center_hue_1', 'Trung tâm Đăng kiểm 75-01S Thừa Thiên Huế', '332 Điện Biên Phủ, P. Trường An, TP. Huế', 'Huế', array['inspection'], 16.4498, 107.5815, 4.8, false, true),
  ('center_kh_1', 'Trung tâm Đăng kiểm 79-01S Khánh Hòa', 'Số 01 Nguyễn Khuyến, Vĩnh Hải, TP. Nha Trang, Khánh Hòa', 'Khánh Hòa', array['inspection'], 12.2756, 109.1931, 4.8, false, true),
  ('center_ld_1', 'Trung tâm Đăng kiểm 49-01S Lâm Đồng', 'Số 01 Tô Hiến Thành, P. 3, TP. Đà Lạt, Lâm Đồng', 'Lâm Đồng', array['inspection'], 11.9261, 108.4455, 4.7, false, true),
  ('center_bd_1', 'Trung tâm Đăng kiểm 61-01S Bình Dương', 'Đại lộ Bình Dương, P. Phú Hòa, TP. Thủ Dầu Một, Bình Dương', 'Bình Dương', array['inspection'], 10.9735, 106.6661, 4.8, false, true),
  ('center_dng_1', 'Trung tâm Đăng kiểm 60-01S Đồng Nai', 'KCN Biên Hòa 2, P. An Bình, TP. Biên Hòa, Đồng Nai', 'Đồng Nai', array['inspection'], 10.9278, 106.8576, 4.8, false, true),
  ('center_vt_1', 'Trung tâm Đăng kiểm 72-01S Bà Rịa - Vũng Tàu', 'QL51, P. Phước Trung, TP. Bà Rịa, Bà Rịa - Vũng Tàu', 'Bà Rịa - Vũng Tàu', array['inspection'], 10.4992, 107.1674, 4.8, false, true),
  ('center_ct_1', 'Trung tâm Đăng kiểm 65-01V Cần Thơ', 'Đường Cách Mạng Tháng Tám, Q. Bình Thủy, TP. Cần Thơ', 'Cần Thơ', array['inspection'], 10.0681, 105.7586, 4.8, false, true),
  ('center_maint_hp_1', 'DrivePlus Auto Care Lê Hồng Phong', '268 Lê Hồng Phong, Q. Hải An, Hải Phòng', 'Hải Phòng', array['periodic'], 20.8449, 106.7155, 4.8, false, true),
  ('center_maint_qn_1', 'DrivePlus Service Hạ Long', '79 Nguyễn Văn Cừ, P. Hồng Hải, TP. Hạ Long, Quảng Ninh', 'Quảng Ninh', array['periodic'], 20.9554, 107.1181, 4.8, false, true),
  ('center_maint_bn_1', 'DrivePlus Care Bắc Ninh', 'Đường Lý Thái Tổ, P. Võ Cường, TP. Bắc Ninh, Bắc Ninh', 'Bắc Ninh', array['periodic'], 21.1714, 106.0598, 4.8, false, true),
  ('center_maint_hy_1', 'DrivePlus Service Hưng Yên', 'KĐT Ecopark / QL5B, Văn Giang, Hưng Yên', 'Hưng Yên', array['periodic'], 20.9612, 105.9324, 4.8, false, true),
  ('center_maint_th_1', 'DrivePlus Workshop Thanh Hóa', 'Đại lộ Hùng Vương, P. Đông Hải, TP. Thanh Hóa, Thanh Hóa', 'Thanh Hóa', array['periodic'], 19.7985, 105.7988, 4.7, false, true),
  ('center_maint_na_1', 'DrivePlus Service TP. Vinh', 'Đại lộ V.I. Lê Nin, P. Hà Huy Tập, TP. Vinh, Nghệ An', 'Nghệ An', array['periodic'], 18.6932, 105.6894, 4.8, false, true),
  ('center_maint_hue_1', 'DrivePlus Care Huế', '45 An Dương Vương, P. An Đông, TP. Huế', 'Huế', array['periodic'], 16.4534, 107.6067, 4.8, false, true),
  ('center_maint_kh_1', 'DrivePlus Service Nha Trang', 'Đường 23 Tháng 10, Vĩnh Hiệp, TP. Nha Trang, Khánh Hòa', 'Khánh Hòa', array['periodic'], 12.2489, 109.1642, 4.8, false, true),
  ('center_maint_ld_1', 'DrivePlus Care Đà Lạt', '120 Hùng Vương, P. 11, TP. Đà Lạt, Lâm Đồng', 'Lâm Đồng', array['periodic'], 11.9465, 108.4748, 4.7, false, true),
  ('center_maint_bd_1', 'DrivePlus Auto Care Bình Dương', '389 Đại lộ Bình Dương, P. Phú Thọ, TP. Thủ Dầu Một, Bình Dương', 'Bình Dương', array['periodic'], 10.9776, 106.6632, 4.8, false, true),
  ('center_maint_dng_1', 'DrivePlus Workshop Biên Hòa', '102 Xa lộ Hà Nội, P. Tam Hòa, TP. Biên Hòa, Đồng Nai', 'Đồng Nai', array['periodic'], 10.9467, 106.8669, 4.8, false, true),
  ('center_maint_vt_1', 'DrivePlus Service Vũng Tàu', '215 Đường 30 Tháng 4, P. Rạch Dừa, TP. Vũng Tàu', 'Bà Rịa - Vũng Tàu', array['periodic'], 10.3821, 107.1112, 4.8, false, true),
  ('center_maint_ct_1', 'DrivePlus Auto Care Cần Thơ', '188 Nguyễn Văn Cừ, Q. Ninh Kiều, TP. Cần Thơ', 'Cần Thơ', array['periodic'], 10.0365, 105.7623, 4.8, false, true)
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

-- ----------------------------------------------------------------------------
-- 3. BẢNG ẢNH BÀN GIAO XE BẢO DƯỠNG (MAINTENANCE_HANDOVERS) & STORAGE POLICIES
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. HÀM KIỂM TRA TÀI XẾ ĐANG BẬN & LIỆT KÊ TÀI XẾ THUÊ GẦN ĐÂY
-- ----------------------------------------------------------------------------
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

-- Liệt kê tài xế đang trực tuyến phục vụ Thuê tài xế (ẩn SĐT/CCCD) - 031
drop function if exists public.list_nearby_hire_drivers(double precision, double precision, int);
create or replace function public.list_nearby_hire_drivers(
  p_lat   double precision default null,
  p_lng   double precision default null,
  p_limit int default 10
)
returns table (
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
  distance_km     double precision,
  is_online       boolean,
  is_favorite     boolean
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
grant  execute on function public.list_nearby_hire_drivers(double precision, double precision, int) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPC BẢO DƯỠNG & ĐĂNG KIỂM HỘ (TÀI XẾ & KHÁCH HÀNG)
-- ----------------------------------------------------------------------------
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

-- Driver gửi báo giá thương lượng (032)
create or replace function public.driver_quote_maintenance(
  p_id            uuid,
  p_transport_fee numeric,
  p_repair_quote  numeric,
  p_note          text default null
)
returns public.maintenance_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row       public.maintenance_appointments;
  v_transport numeric;
  v_repair    numeric;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_row
    from public.maintenance_appointments
   where id = p_id and driver_id = auth.uid()
   for update;

  if v_row.id is null then
    raise exception 'BOOKING_NOT_ASSIGNED';
  end if;
  if v_row.status = 'cancelled' then
    raise exception 'MAINTENANCE_CANCELLED';
  end if;
  if v_row.status = 'completed' or v_row.driver_stage = 'delivered' then
    raise exception 'STATE_CONFLICT';
  end if;

  v_transport := greatest(0, round(coalesce(p_transport_fee, 0)));
  v_repair := greatest(0, round(coalesce(p_repair_quote, 0)));

  if (v_transport + v_repair) <= 0 then
    raise exception 'Tổng chi phí thương lượng phải lớn hơn 0đ';
  end if;

  update public.maintenance_appointments
     set transport_fee = v_transport,
         repair_quote = v_repair,
         negotiated_note = coalesce(nullif(btrim(p_note), ''), negotiated_note),
         customer_approved_at = null,
         status = 'quoted',
         updated_at = now()
   where id = p_id
   returning * into v_row;

  return v_row;
end;
$$;

-- User đồng ý giá thương lượng & chọn Tiền mặt / Ví (032)
create or replace function public.customer_approve_maintenance_quote(
  p_id             uuid,
  p_payment_method text default 'cash'
)
returns public.maintenance_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row         public.maintenance_appointments;
  v_method      text;
  v_total       bigint;
  v_balance     bigint;
  v_next_status text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  v_method := lower(btrim(coalesce(p_payment_method, 'cash')));
  if v_method not in ('cash', 'wallet') then
    raise exception 'Phương thức thanh toán không hợp lệ (chỉ hỗ trợ cash hoặc wallet)';
  end if;

  select * into v_row
    from public.maintenance_appointments
   where id = p_id and user_id = auth.uid()
   for update;

  if v_row.id is null then
    raise exception 'Không tìm thấy yêu cầu bảo dưỡng/đăng kiểm của bạn';
  end if;
  if v_row.status <> 'quoted' then
    raise exception 'STATE_CONFLICT: Đơn hiện không ở trạng thái chờ duyệt báo giá';
  end if;

  v_total := round(coalesce(v_row.repair_quote, 0) + coalesce(v_row.transport_fee, 0))::bigint;

  if v_method = 'wallet' and v_total > 0 then
    select coalesce(w.balance, 0) into v_balance
      from public.wallets w
     where w.user_id = auth.uid();

    if coalesce(v_balance, 0) < v_total then
      raise exception 'INSUFFICIENT_WALLET_BALANCE: Số dư ví (%đ) chưa đủ thanh toán (%đ). Vui lòng nạp thêm ví hoặc chọn Tiền mặt.',
        coalesce(v_balance, 0), v_total using errcode = 'P0001';
    end if;
  end if;

  v_next_status := case
    when v_row.driver_stage = 'delivered' then 'completed'
    when v_row.driver_stage in ('picked_up', 'at_center', 'returning') then 'in_progress'
    else 'confirmed'
  end;

  update public.maintenance_appointments
     set payment_method = v_method,
         customer_approved_at = now(),
         status = v_next_status,
         updated_at = now()
   where id = p_id
   returning * into v_row;

  return v_row;
end;
$$;

-- Chuyển bước đơn bảo dưỡng/đăng kiểm (bản mới nhất từ 034: bắt buộc khách duyệt giá trước 'delivered')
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

  if p_next = 'delivered' then
    if v_current.customer_approved_at is null
       or v_current.status in ('pending', 'quoted')
       or (coalesce(v_current.repair_quote, 0) + coalesce(v_current.transport_fee, 0)) <= 0 then
      raise exception 'CUSTOMER_APPROVAL_REQUIRED: Khách hàng chưa xác nhận báo giá và phương thức thanh toán. Vui lòng chờ khách duyệt trên ứng dụng trước khi trả xe.';
    end if;
  end if;

  if p_next = 'picked_up' and not exists (
       select 1 from public.maintenance_handovers h where h.appointment_id = p_id and h.phase = 'pickup') then
    raise exception 'HANDOVER_REQUIRED';
  end if;
  if p_next = 'delivered' and not exists (
       select 1 from public.maintenance_handovers h where h.appointment_id = p_id and h.phase = 'return') then
    raise exception 'HANDOVER_REQUIRED';
  end if;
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
                    end,
           updated_at = now()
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

revoke execute on function public.list_open_maintenance()                                from public, anon;
revoke execute on function public.accept_maintenance(uuid)                               from public, anon;
revoke execute on function public.driver_quote_maintenance(uuid, numeric, numeric, text) from public, anon;
revoke execute on function public.customer_approve_maintenance_quote(uuid, text)         from public, anon;
revoke execute on function public.advance_maintenance(uuid, text)                        from public, anon;
revoke execute on function public.driver_cancel_maintenance(uuid)                        from public, anon;
revoke execute on function public.submit_maintenance_handover(uuid, text, text[], jsonb) from public, anon;
revoke execute on function public.get_my_maintenance_driver(uuid)                        from public, anon;

grant execute on function public.list_open_maintenance()                                to authenticated;
grant execute on function public.accept_maintenance(uuid)                               to authenticated;
grant execute on function public.driver_quote_maintenance(uuid, numeric, numeric, text) to authenticated;
grant execute on function public.customer_approve_maintenance_quote(uuid, text)         to authenticated;
grant execute on function public.advance_maintenance(uuid, text)                        to authenticated;
grant execute on function public.driver_cancel_maintenance(uuid)                        to authenticated;
grant execute on function public.submit_maintenance_handover(uuid, text, text[], jsonb) to authenticated;
grant execute on function public.get_my_maintenance_driver(uuid)                        to authenticated;

commit;
