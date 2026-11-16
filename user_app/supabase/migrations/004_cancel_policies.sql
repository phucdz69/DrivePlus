-- 1. Khách chỉ được sửa dòng của mình, chỉ khi đang pending, và chỉ để chuyển sang cancelled
create policy "bookings_cancel_own" on public.bookings
  for update to authenticated
  using (auth.uid() = user_id and status = 'pending')
  with check (auth.uid() = user_id and status = 'cancelled');

create policy "maintenance_cancel_own" on public.maintenance_appointments
  for update to authenticated
  using (auth.uid() = user_id and status = 'pending')
  with check (auth.uid() = user_id and status = 'cancelled');

-- 2. Chỉ cho app sửa đúng cột status, không cho sửa giá, địa chỉ, driver_id...
revoke update on public.bookings from authenticated;
grant update (status) on public.bookings to authenticated;

revoke update on public.maintenance_appointments from authenticated;
grant update (status) on public.maintenance_appointments to authenticated;

-- 3. Tự cập nhật updated_at mỗi khi dòng được sửa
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

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

create trigger maintenance_set_updated_at
  before update on public.maintenance_appointments
  for each row execute function public.set_updated_at();