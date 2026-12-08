-- ============================================================================
-- 01_users_and_drivers.sql
-- Người dùng (profiles), Tài xế (drivers), Đăng ký/Duyệt tài xế, Tài xế quen
-- (favorite_drivers), Hàm tiện ích chung & Storage bucket (booking-proofs).
-- Hợp nhất từ: 001, 004(set_updated_at), 005, 007, 009, 011(bucket), 013,
--              014(active_services, touch_driver_location), 015(code, favorites),
--              016(heading), 031(bucket), 035(vehicle update & grants).
-- Idempotent: An toàn khi chạy trên DB mới hoặc chạy lại nhiều lần.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. HÀM TIỆN ÍCH CHUNG
-- ----------------------------------------------------------------------------

-- Tự cập nhật cột updated_at mỗi khi dòng được sửa
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Khoảng cách đường chim bay giữa 2 tọa độ (km)
create or replace function public.driver_distance_km(
  lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision
) returns double precision
language sql immutable as $$
  select 6371 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

-- ----------------------------------------------------------------------------
-- 2. BẢNG PROFILES (HỒ SƠ NGƯỜI DÙNG)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  email      text,
  phone      text,
  avatar_url text,
  role       text not null default 'user'
    check (role in ('user', 'driver', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles drop constraint if exists profiles_phone_format;
alter table public.profiles
  add constraint profiles_phone_format
  check (phone is null or phone ~ '^0[0-9]{9}$') not valid;

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Chặn app tự sửa role: chỉ cho sửa họ tên, SĐT và ảnh đại diện
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Tự tạo profile khi có tài khoản auth mới (bản chuẩn từ 009)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, phone, full_name)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.phone, ''), new.raw_user_meta_data ->> 'phone'),
    new.raw_user_meta_data ->> 'full_name'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. BẢNG DRIVERS (HỒ SƠ TÀI XẾ)
-- ----------------------------------------------------------------------------
create table if not exists public.drivers (
  id                  uuid primary key references public.profiles(id) on delete cascade,
  license_number      text,
  license_class       text,
  national_id         text,
  vehicle_type        text,
  vehicle_plate       text,
  vehicle_make        text,
  vehicle_model       text,
  vehicle_seats       int check (vehicle_seats in (4, 7, 16)),
  driver_code         text,
  status              text not null default 'pending'
    check (status in ('pending', 'approved', 'suspended')),
  is_online           boolean not null default false,
  lat                 double precision,
  lng                 double precision,
  heading             double precision,
  location_updated_at timestamptz,
  active_services     text[] not null
    default array['car', 'hire_driver', 'airport', 'maintenance', 'inspection'],
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Đảm bảo tương thích nếu bảng đã tồn tại từ bản cũ
alter table public.drivers
  add column if not exists national_id     text,
  add column if not exists vehicle_type    text,
  add column if not exists driver_code     text,
  add column if not exists heading         double precision,
  add column if not exists active_services text[] not null
    default array['car', 'hire_driver', 'airport', 'maintenance', 'inspection'];

alter table public.drivers alter column license_number drop not null;
alter table public.drivers alter column license_class  drop not null;

alter table public.drivers drop constraint if exists drivers_vehicle_type_check;
alter table public.drivers
  add constraint drivers_vehicle_type_check
  check (vehicle_type is null or vehicle_type in ('motorbike', 'car_4', 'car_7'));

alter table public.drivers drop constraint if exists drivers_national_id_format;
alter table public.drivers
  add constraint drivers_national_id_format
  check (national_id is null or national_id ~ '^([0-9]{9}|[0-9]{12})$') not valid;

alter table public.drivers drop constraint if exists drivers_active_services_check;
alter table public.drivers
  add constraint drivers_active_services_check
  check (active_services <@ array['car', 'hire_driver', 'airport', 'maintenance', 'inspection']::text[]);

create unique index if not exists drivers_national_id_unique
  on public.drivers (national_id) where national_id is not null;

-- Mã tài xế (dạng DPxxxxxx)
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

update public.drivers set driver_code = public.generate_driver_code() where driver_code is null;

create unique index if not exists drivers_driver_code_key on public.drivers (driver_code);

-- RLS & Quyền cập nhật trên bảng drivers (bản đầy đủ nhất từ 035)
alter table public.drivers enable row level security;

drop policy if exists "drivers_select_own" on public.drivers;
create policy "drivers_select_own" on public.drivers
  for select to authenticated
  using (auth.uid() = id);

drop policy if exists "drivers_update_own" on public.drivers;
create policy "drivers_update_own" on public.drivers
  for update to authenticated
  using (auth.uid() = id and status = 'approved')
  with check (auth.uid() = id);

revoke update on public.drivers from authenticated;
grant update (
  is_online,
  lat,
  lng,
  heading,
  active_services,
  vehicle_plate,
  vehicle_make,
  vehicle_model,
  vehicle_seats,
  license_class
) on public.drivers to authenticated;

drop trigger if exists drivers_set_updated_at on public.drivers;
create trigger drivers_set_updated_at
  before update on public.drivers
  for each row execute function public.set_updated_at();

-- Mỗi lần app ghi tọa độ lat/lng đều làm mới location_updated_at (bản 014)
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

-- ----------------------------------------------------------------------------
-- 4. CẤU HÌNH DUYỆT & ĐĂNG KÝ / CẬP NHẬT TÀI XẾ
-- ----------------------------------------------------------------------------
create table if not exists public.driver_settings (
  id           boolean primary key default true check (id),
  auto_approve boolean not null default false
);

alter table public.driver_settings alter column auto_approve set default false;
insert into public.driver_settings (id, auto_approve)
values (true, false)
on conflict (id) do nothing;

alter table public.driver_settings enable row level security;
revoke all on public.driver_settings from anon, authenticated;

create or replace function public.set_driver_auto_approve(p_enabled boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.driver_settings set auto_approve = p_enabled where id;
  return case when p_enabled then 'Tài xế đăng ký sẽ được duyệt tự động' else 'Tài xế đăng ký cần duyệt thủ công' end;
end;
$$;
revoke execute on function public.set_driver_auto_approve(boolean) from public, anon, authenticated;

-- Đăng ký tài xế tự phục vụ (gọi từ driver_app sau khi tạo auth.users)
create or replace function public.register_driver(p_national_id text, p_vehicle_type text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_existing public.drivers;
  v_auto     boolean;
  v_status   text;
  v_seats    int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_vehicle_type is null or p_vehicle_type not in ('motorbike', 'car_4', 'car_7') then
    raise exception 'INVALID_VEHICLE_TYPE';
  end if;
  if p_national_id is null or p_national_id !~ '^([0-9]{9}|[0-9]{12})$' then
    raise exception 'INVALID_NATIONAL_ID';
  end if;
  if exists (select 1 from public.drivers where national_id = p_national_id and id <> v_uid) then
    raise exception 'NATIONAL_ID_TAKEN';
  end if;

  v_seats := case p_vehicle_type when 'car_4' then 4 when 'car_7' then 7 else null end;

  select * into v_existing from public.drivers where id = v_uid;
  if v_existing.id is not null then
    if v_existing.status = 'pending' then
      update public.drivers
         set national_id = p_national_id, vehicle_type = p_vehicle_type, vehicle_seats = v_seats
       where id = v_uid;
    end if;
    return v_existing.status;
  end if;

  select auto_approve into v_auto from public.driver_settings where id;
  v_status := case when coalesce(v_auto, false) then 'approved' else 'pending' end;

  insert into public.drivers (id, national_id, vehicle_type, vehicle_seats, status)
  values (v_uid, p_national_id, p_vehicle_type, v_seats, v_status);

  if v_status = 'approved' then
    update public.profiles set role = 'driver' where id = v_uid;
  end if;
  return v_status;
end;
$$;
revoke execute on function public.register_driver(text, text) from public, anon;
grant  execute on function public.register_driver(text, text) to authenticated;

-- Duyệt tài xế thủ công qua email (SQL Editor / service_role)
create or replace function public.approve_driver(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then
    raise exception 'Không tìm thấy tài khoản %', p_email;
  end if;

  update public.drivers set status = 'approved' where id = v_id;
  if not found then
    raise exception 'Tài khoản % chưa đăng ký làm tài xế', p_email;
  end if;

  update public.profiles set role = 'driver' where id = v_id;
  return 'Đã duyệt tài xế ' || p_email;
end;
$$;
revoke execute on function public.approve_driver(text) from public, anon, authenticated;

-- Tài xế tự cập nhật thông tin xe & hạng GPLX (bản 035)
create or replace function public.update_my_driver_vehicle(
  p_vehicle_plate text default null,
  p_vehicle_make  text default null,
  p_vehicle_model text default null,
  p_vehicle_seats int default null,
  p_license_class text default null
)
returns public.drivers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.drivers;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if p_vehicle_seats is not null and p_vehicle_seats not in (4, 7, 16) then
    raise exception 'INVALID_VEHICLE_SEATS';
  end if;

  update public.drivers
     set vehicle_plate = coalesce(nullif(upper(btrim(p_vehicle_plate)), ''), vehicle_plate),
         vehicle_make  = coalesce(nullif(btrim(p_vehicle_make), ''), vehicle_make),
         vehicle_model = coalesce(nullif(btrim(p_vehicle_model), ''), vehicle_model),
         vehicle_seats = coalesce(p_vehicle_seats, vehicle_seats),
         license_class = coalesce(nullif(upper(btrim(p_license_class)), ''), license_class),
         updated_at = now()
   where id = v_uid
   returning * into v_row;

  if v_row.id is null then
    raise exception 'NOT_DRIVER';
  end if;

  return v_row;
end;
$$;
revoke execute on function public.update_my_driver_vehicle(text, text, text, int, text) from public, anon;
grant  execute on function public.update_my_driver_vehicle(text, text, text, int, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. DANH SÁCH TÀI XẾ YÊU THÍCH (FAVORITE DRIVERS)
-- ----------------------------------------------------------------------------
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

revoke all on public.favorite_drivers from anon, authenticated;
grant select, delete on public.favorite_drivers to authenticated;

-- ----------------------------------------------------------------------------
-- 6. STORAGE BUCKET ẢNH BÀN GIAO XE (booking-proofs - private)
-- ----------------------------------------------------------------------------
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

commit;
