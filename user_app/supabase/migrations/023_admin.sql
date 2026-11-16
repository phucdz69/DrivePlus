-- 023: Quyền quản trị cho admin_web (Phase 1: nền). Chạy SAU 022. Chạy lại nhiều lần vẫn an toàn.
--
-- Nguyên tắc:
--   * Trình duyệt chỉ dùng anon key. Quyền admin nằm ở DB: is_admin() + policy SELECT + RPC admin_*.
--   * File này chỉ THÊM policy/hàm/bảng mới, không sửa hàm hay policy cũ của user_app/driver_app.
--   * Admin chỉ được ĐỌC trực tiếp. Mọi thao tác ghi đi qua RPC security definer (thêm ở các phase sau).
--
-- Cấp quyền admin đầu tiên (chạy tay trong SQL Editor, user thường không tự đổi được role):
--   update public.profiles set role = 'admin' where email = 'admin@example.com';

-- 1. is_admin() ---------------------------------------------------------------------------------
-- security definer để đọc profiles mà không bị RLS chặn (và không đệ quy khi policy gọi lại hàm này).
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

-- 2. Policy SELECT cho admin ----------------------------------------------------------------------
-- Policy cùng loại được cộng (OR) với policy cũ, nên khách/tài xế vẫn chỉ thấy dữ liệu của mình.
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'drivers', 'bookings', 'booking_offers', 'maintenance_appointments',
    'booking_handovers', 'maintenance_handovers', 'booking_ratings',
    'booking_cancellations', 'payments'
  ] loop
    execute format('drop policy if exists admin_select_all on public.%I', t);
    execute format(
      'create policy admin_select_all on public.%I for select to authenticated using (public.is_admin())',
      t
    );
  end loop;
end;
$$;

-- 3. Storage: admin tạo signed URL xem ảnh bàn giao (Phase 4) -----------------------------------
drop policy if exists booking_proofs_admin_select on storage.objects;
create policy booking_proofs_admin_select on storage.objects
  for select to authenticated using (
    bucket_id = 'booking-proofs' and public.is_admin()
  );

-- 4. Nhật ký thao tác admin ---------------------------------------------------------------------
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

-- Chỉ đọc. Ghi vào bảng này chỉ qua RPC admin_* (security definer, chạy bằng quyền chủ sở hữu).
revoke all on public.admin_audit_log from anon, authenticated;
grant select on public.admin_audit_log to authenticated;

-- 5. Helper cho các RPC admin_* ở các phase sau --------------------------------------------------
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
