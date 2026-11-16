-- Extend maintenance requests for customer vehicle details and pickup coordination.
alter table public.maintenance_appointments
  add column if not exists vehicle_make text,
  add column if not exists vehicle_type text,
  add column if not exists vehicle_name text,
  add column if not exists license_plate text,
  add column if not exists registration_year integer,
  add column if not exists last_maintenance text,
  add column if not exists pickup_address text,
  add column if not exists pickup_latitude numeric(10, 7),
  add column if not exists pickup_longitude numeric(10, 7),
  add column if not exists transport_fee numeric(12, 0),
  add column if not exists repair_quote numeric(12, 0),
  add column if not exists customer_approved_at timestamptz;

alter table public.maintenance_appointments
  drop constraint if exists maintenance_appointments_status_check;

alter table public.maintenance_appointments
  add constraint maintenance_appointments_status_check
  check (status in ('pending', 'quoted', 'confirmed', 'in_progress', 'completed', 'cancelled'));

alter table public.maintenance_appointments
  drop constraint if exists maintenance_appointments_quoted_repair_quote_check;

alter table public.maintenance_appointments
  add constraint maintenance_appointments_quoted_repair_quote_check
  check (status <> 'quoted' or repair_quote is not null);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'maintenance_appointments_registration_year_check'
      and conrelid = 'public.maintenance_appointments'::regclass
  ) then
    alter table public.maintenance_appointments
      add constraint maintenance_appointments_registration_year_check
      check (registration_year is null or registration_year between 1900 and 2100);
  end if;
end
$$;

drop policy if exists "maintenance_cancel_own"
  on public.maintenance_appointments;

create policy "maintenance_cancel_own"
  on public.maintenance_appointments
  for update to authenticated
  using (auth.uid() = user_id and status in ('pending', 'quoted'))
  with check (auth.uid() = user_id and status = 'cancelled');

drop policy if exists "maintenance_approve_quote_own"
  on public.maintenance_appointments;

create policy "maintenance_approve_quote_own"
  on public.maintenance_appointments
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
