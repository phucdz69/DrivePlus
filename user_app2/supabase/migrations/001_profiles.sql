-- 1. Tạo bảng profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  phone text,
  avatar_url text,
  role text not null default 'user'
    check (role in ('user', 'driver', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Bật RLS (mỗi người chỉ thấy dữ liệu của mình)
alter table public.profiles enable row level security;

-- 3. Cho phép người dùng đọc profile của chính mình
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (auth.uid() = id);

-- 4. Cho phép người dùng sửa profile của chính mình
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 5. Chặn app tự sửa role: chỉ cho sửa họ tên và ảnh đại diện
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

-- 6. Tự tạo profile khi có tài khoản mới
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

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();