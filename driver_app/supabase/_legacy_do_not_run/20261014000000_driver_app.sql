create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  phone text not null,
  vehicle_plate text not null default '',
  vehicle_type text not null default 'car_4'
    check (vehicle_type in ('car_4', 'car_7')),
  status text not null default 'pending_approval'
    check (status in ('pending_approval', 'approved', 'rejected', 'suspended')),
  is_online boolean not null default false,
  active_services text[] not null default '{}',
  latitude double precision,
  longitude double precision,
  location_updated_at timestamptz,
  rating numeric(2, 1) not null default 5.0
    check (rating >= 0 and rating <= 5),
  wallet_balance numeric(12, 2) not null default 0
    check (wallet_balance >= 0),
  document_paths jsonb not null default '{}'::jsonb,
  face_photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid references public.drivers(id),
  service_type text not null
    check (service_type in ('passenger', 'airport', 'inspection', 'maintenance', 'hourly')),
  status text not null default 'pending'
    check (status in (
      'pending', 'accepted', 'driver_en_route', 'in_progress',
      'at_center', 'returning_vehicle', 'completed', 'cancelled'
    )),
  pickup_address text not null,
  destination_address text not null,
  pickup_latitude double precision,
  pickup_longitude double precision,
  destination_latitude double precision,
  destination_longitude double precision,
  fare_amount numeric(12, 2) not null check (fare_amount >= 0),
  start_time timestamptz,
  end_time timestamptz,
  completed_at timestamptz,
  pickup_vehicle_proof jsonb not null default '[]'::jsonb,
  vehicle_checklist jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 seconds'),
  accepted_at timestamptz
);

create table if not exists public.booking_contacts (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  customer_name text not null default 'Khách hàng',
  customer_phone text
);

create table if not exists public.driver_payout_requests (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  bank_name text not null,
  account_holder text not null,
  account_number text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'paid')),
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_drivers_updated_at on public.drivers;
create trigger set_drivers_updated_at
  before update on public.drivers
  for each row execute procedure public.set_updated_at();

create or replace function public.create_driver_for_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'role', '') = 'driver' then
    insert into public.drivers (user_id, full_name, phone, vehicle_plate, vehicle_type)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'full_name', 'Tài xế'),
      coalesce(new.phone, new.raw_user_meta_data ->> 'phone', ''),
      coalesce(new.raw_user_meta_data ->> 'vehicle_plate', ''),
      coalesce(new.raw_user_meta_data ->> 'vehicle_type', 'car_4')
    )
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_driver on auth.users;
create trigger on_auth_user_created_driver
  after insert on auth.users
  for each row execute procedure public.create_driver_for_new_auth_user();

create or replace function public.driver_distance_km(
  latitude_a double precision,
  longitude_a double precision,
  latitude_b double precision,
  longitude_b double precision
)
returns double precision
language sql
immutable
strict
as $$
  select 6371 * 2 * asin(
    least(
      1,
      sqrt(
        sin(radians(latitude_b - latitude_a) / 2) ^ 2 +
        cos(radians(latitude_a)) * cos(radians(latitude_b)) *
        sin(radians(longitude_b - longitude_a) / 2) ^ 2
      )
    )
  );
$$;

create or replace function public.driver_can_see_booking(booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.bookings b
    join public.drivers d on d.user_id = auth.uid()
    where b.id = booking_id
      and (
        b.driver_id = d.id
        or (
          b.status = 'pending'
          and b.expires_at > now()
          and d.status = 'approved'
          and d.is_online
          and b.service_type = any(d.active_services)
          and public.driver_distance_km(
            d.latitude, d.longitude, b.pickup_latitude, b.pickup_longitude
          ) < 5
        )
      )
  );
$$;

create or replace function public.accept_booking(p_booking_id uuid)
returns setof public.bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_driver public.drivers%rowtype;
begin
  select * into current_driver
  from public.drivers
  where user_id = auth.uid()
    and status = 'approved'
    and is_online
  for update;

  if not found then
    raise exception 'Driver is not approved or online';
  end if;

  return query
    update public.bookings b
    set driver_id = current_driver.id,
        status = 'accepted',
        accepted_at = now()
    where b.id = p_booking_id
      and b.status = 'pending'
      and b.expires_at > now()
      and b.service_type = any(current_driver.active_services)
      and public.driver_distance_km(
        current_driver.latitude,
        current_driver.longitude,
        b.pickup_latitude,
        b.pickup_longitude
      ) < 5
    returning b.*;

  if not found then
    raise exception 'Ride is no longer available or is outside the eligible range';
  end if;
end;
$$;

create or replace function public.advance_driver_booking(
  p_booking_id uuid,
  p_next_status text
)
returns setof public.bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_driver public.drivers%rowtype;
begin
  select * into current_driver
  from public.drivers
  where user_id = auth.uid()
    and status = 'approved'
  for update;

  if not found then
    raise exception 'Approved driver profile not found';
  end if;

  return query
    update public.bookings b
    set status = p_next_status,
        start_time = case
          when p_next_status = 'in_progress' then coalesce(b.start_time, now())
          else b.start_time
        end
    where b.id = p_booking_id
      and b.driver_id = current_driver.id
      and (
        (b.status = 'accepted' and p_next_status = 'driver_en_route')
        or (
          b.status = 'driver_en_route'
          and p_next_status = 'in_progress'
          and b.service_type not in ('inspection', 'maintenance')
        )
        or (
          b.status = 'in_progress'
          and p_next_status = 'at_center'
          and b.service_type in ('inspection', 'maintenance')
        )
        or (
          b.status = 'at_center'
          and p_next_status = 'returning_vehicle'
          and b.service_type in ('inspection', 'maintenance')
        )
      )
    returning b.*;

  if not found then
    raise exception 'Booking cannot move to the requested status';
  end if;
end;
$$;

create or replace function public.submit_vehicle_pickup_checklist(
  p_booking_id uuid,
  p_checklist jsonb,
  p_proof_paths jsonb
)
returns setof public.bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_driver public.drivers%rowtype;
begin
  select * into current_driver
  from public.drivers
  where user_id = auth.uid()
    and status = 'approved'
  for update;

  if not found then
    raise exception 'Approved driver profile not found';
  end if;
  if jsonb_typeof(p_checklist) is distinct from 'object' then
    raise exception 'Vehicle checklist must be a JSON object';
  end if;
  if jsonb_typeof(p_proof_paths) is distinct from 'array' then
    raise exception 'Exactly four vehicle proof photos are required';
  end if;
  if jsonb_array_length(p_proof_paths) <> 4 then
    raise exception 'Exactly four vehicle proof photos are required';
  end if;
  if exists (
    select 1
    from jsonb_array_elements_text(p_proof_paths) as proof(path)
    where proof.path is null
      or split_part(proof.path, '/', 1) <> p_booking_id::text
      or split_part(proof.path, '/', 2) <> auth.uid()::text
      or not (
        split_part(proof.path, '/', 3) like any (
          array['front-%', 'rear-%', 'left-%', 'right-%']
        )
      )
      or not exists (
        select 1
        from storage.objects object
        where object.bucket_id = 'booking-proofs'
          and object.name = proof.path
      )
  ) then
    raise exception 'Vehicle proof photos must be uploaded to this booking';
  end if;
  if (
    select count(distinct proof.path)
    from jsonb_array_elements_text(p_proof_paths) as proof(path)
  ) <> 4 then
    raise exception 'Four different vehicle proof photos are required';
  end if;

  return query
    update public.bookings b
    set status = 'in_progress',
        start_time = coalesce(b.start_time, now()),
        vehicle_checklist = p_checklist,
        pickup_vehicle_proof = p_proof_paths
    where b.id = p_booking_id
      and b.driver_id = current_driver.id
      and b.status = 'driver_en_route'
      and b.service_type in ('inspection', 'maintenance')
    returning b.*;

  if not found then
    raise exception 'Vehicle checklist cannot be submitted for this booking';
  end if;
end;
$$;

create or replace function public.complete_driver_booking(p_booking_id uuid)
returns setof public.bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_driver public.drivers%rowtype;
  completed_booking public.bookings%rowtype;
begin
  select * into current_driver
  from public.drivers
  where user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Driver profile not found';
  end if;

  update public.bookings
  set status = 'completed',
      end_time = coalesce(end_time, now()),
      completed_at = now()
  where id = p_booking_id
    and driver_id = current_driver.id
    and status in ('in_progress', 'at_center', 'returning_vehicle')
  returning * into completed_booking;

  if not found then
    raise exception 'Booking cannot be completed';
  end if;

  update public.drivers
  set wallet_balance = wallet_balance + completed_booking.fare_amount,
      updated_at = now()
  where id = current_driver.id;

  return next completed_booking;
end;
$$;

create or replace function public.request_driver_withdrawal(
  p_amount numeric,
  p_bank_name text,
  p_account_holder text,
  p_account_number text
)
returns setof public.driver_payout_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_driver public.drivers%rowtype;
  request_row public.driver_payout_requests%rowtype;
  reserved_amount numeric(12, 2);
begin
  select * into current_driver
  from public.drivers
  where user_id = auth.uid()
    and status = 'approved'
  for update;

  if not found then
    raise exception 'Approved driver profile not found';
  end if;

  if p_amount <= 0 or length(trim(coalesce(p_bank_name, ''))) = 0
    or length(trim(coalesce(p_account_holder, ''))) = 0
    or length(trim(coalesce(p_account_number, ''))) = 0 then
    raise exception 'Valid amount and bank account details are required';
  end if;

  select coalesce(sum(amount), 0) into reserved_amount
  from public.driver_payout_requests
  where driver_id = current_driver.id
    and status in ('pending', 'approved');

  if p_amount > current_driver.wallet_balance - reserved_amount then
    raise exception 'Withdrawal amount exceeds the available balance';
  end if;

  insert into public.driver_payout_requests (
    driver_id, amount, bank_name, account_holder, account_number
  )
  values (
    current_driver.id, p_amount, trim(p_bank_name),
    trim(p_account_holder), trim(p_account_number)
  )
  returning * into request_row;

  return next request_row;
end;
$$;

alter table public.drivers enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_contacts enable row level security;
alter table public.driver_payout_requests enable row level security;

drop policy if exists "Drivers can read their own profile" on public.drivers;
create policy "Drivers can read their own profile"
  on public.drivers for select to authenticated
  using (user_id = auth.uid());

revoke update on public.drivers from public, anon, authenticated;
drop policy if exists "Drivers can update their own profile" on public.drivers;
create policy "Drivers can update their own profile"
  on public.drivers for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Drivers can read eligible bookings" on public.bookings;
create policy "Drivers can read eligible bookings"
  on public.bookings for select to authenticated
  using (public.driver_can_see_booking(id));

drop policy if exists "Drivers can update assigned bookings" on public.bookings;

drop policy if exists "Drivers can read assigned booking contacts" on public.booking_contacts;
create policy "Drivers can read assigned booking contacts"
  on public.booking_contacts for select to authenticated
  using (
    exists (
      select 1
      from public.bookings b
      join public.drivers d on d.id = b.driver_id
      where b.id = booking_contacts.booking_id
        and d.user_id = auth.uid()
    )
  );

drop policy if exists "Drivers can read their payout requests" on public.driver_payout_requests;
create policy "Drivers can read their payout requests"
  on public.driver_payout_requests for select to authenticated
  using (
    driver_id in (select id from public.drivers where user_id = auth.uid())
  );

revoke all on public.bookings from anon, authenticated;
grant select on public.drivers, public.bookings, public.booking_contacts,
  public.driver_payout_requests to authenticated;
grant update (
  full_name, phone, vehicle_plate, vehicle_type, active_services, is_online,
  latitude, longitude, location_updated_at, document_paths, face_photo_path
) on public.drivers to authenticated;
revoke all on function public.create_driver_for_new_auth_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.driver_can_see_booking(uuid) from public, anon;
revoke all on function public.accept_booking(uuid) from public, anon;
revoke all on function public.advance_driver_booking(uuid, text) from public, anon;
revoke all on function public.submit_vehicle_pickup_checklist(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.complete_driver_booking(uuid) from public, anon;
revoke all on function public.request_driver_withdrawal(numeric, text, text, text) from public, anon;
grant execute on function public.driver_can_see_booking(uuid) to authenticated;
grant execute on function public.accept_booking(uuid) to authenticated;
grant execute on function public.advance_driver_booking(uuid, text) to authenticated;
grant execute on function public.submit_vehicle_pickup_checklist(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.complete_driver_booking(uuid) to authenticated;
grant execute on function public.request_driver_withdrawal(numeric, text, text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('driver-documents', 'driver-documents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('booking-proofs', 'booking-proofs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

revoke all on function public.driver_distance_km(double precision, double precision, double precision, double precision) from public, anon, authenticated;

drop policy if exists "Drivers manage their own documents" on storage.objects;
create policy "Drivers manage their own documents"
  on storage.objects for all to authenticated
  using (
    bucket_id = 'driver-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'driver-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Drivers upload assigned booking proofs" on storage.objects;
create policy "Drivers upload assigned booking proofs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'booking-proofs'
    and exists (
      select 1
      from public.bookings b
      join public.drivers d on d.id = b.driver_id
      where b.id::text = (storage.foldername(name))[1]
        and d.user_id = auth.uid()
        and b.status in ('accepted', 'driver_en_route')
    )
  );

drop policy if exists "Drivers read assigned booking proofs" on storage.objects;
create policy "Drivers read assigned booking proofs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'booking-proofs'
    and exists (
      select 1
      from public.bookings b
      join public.drivers d on d.id = b.driver_id
      where b.id::text = (storage.foldername(name))[1]
        and d.user_id = auth.uid()
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.bookings;
  end if;
exception
  when duplicate_object then null;
end;
$$;
