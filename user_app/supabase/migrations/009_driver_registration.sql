-- 009: Đăng ký tài xế đơn giản (giống đăng ký khách, thêm số CCCD và loại phương tiện).
-- Chạy trong Supabase SQL Editor, SAU 001-008. Chạy lại nhiều lần vẫn an toàn.
--
-- Cách hoạt động: tài khoản được tạo như khách bình thường (trigger gốc của 001), sau đó app gọi
-- RPC register_driver để tạo hồ sơ tài xế. Không sửa trigger đăng ký nên không ảnh hưởng user_app.

-- 1. drivers: thêm CCCD + loại phương tiện, bỏ bắt buộc GPLX ----------------------------------
alter table public.drivers
  add column if not exists national_id  text,
  add column if not exists vehicle_type text;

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

-- Một CCCD chỉ đăng ký được một hồ sơ tài xế.
create unique index if not exists drivers_national_id_unique
  on public.drivers (national_id) where national_id is not null;

-- 2. Khôi phục trigger tạo profile về bản gốc của 001 ------------------------------------------
-- (nếu trước đó đã chạy bản 009 cũ có xử lý tài xế trong trigger thì bước này gỡ nó ra).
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

-- 3. Cấu hình duyệt tài xế ------------------------------------------------------------------------
-- Giai đoạn dev/demo: tài xế đăng ký xong được duyệt ngay (013 cũng đặt cấu hình này cho DB đã chạy 009).
-- Quay lại duyệt thủ công:  select public.set_driver_auto_approve(false);
-- Duyệt tay một tài xế:     select public.approve_driver('email');
create table if not exists public.driver_settings (
  id           boolean primary key default true check (id),
  auto_approve boolean not null default true
);
insert into public.driver_settings (id) values (true) on conflict (id) do nothing;

-- Bật RLS và không có policy nào: app không đọc/ghi được, chỉ hàm security definer dùng.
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

-- 4. register_driver: app gọi sau khi đăng ký/đăng nhập để tạo hồ sơ tài xế -------------------------
-- Trả về trạng thái hồ sơ ('pending' hoặc 'approved'). Gọi lại nhiều lần an toàn.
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
    -- Đã có hồ sơ: chỉ cho cập nhật thông tin đăng ký khi còn chờ duyệt, không đổi trạng thái.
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

-- 5. Duyệt tài xế: chạy trong SQL Editor, ví dụ  select public.approve_driver('taixe@gmail.com');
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

-- Chỉ chạy được từ SQL Editor / service role, không gọi được từ app.
revoke execute on function public.approve_driver(text) from public, anon, authenticated;
