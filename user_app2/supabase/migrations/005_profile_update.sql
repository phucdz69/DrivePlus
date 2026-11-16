-- 1. Cho phép app sửa thêm cột phone (role vẫn bị chặn)
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

-- 2. SĐT phải gồm 10 số, bắt đầu bằng 0 (chỉ kiểm tra dòng mới hoặc dòng được sửa)
alter table public.profiles
  add constraint profiles_phone_format
  check (phone is null or phone ~ '^0[0-9]{9}$') not valid;

-- 3. Tự cập nhật updated_at khi sửa profile
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();