-- 011: Vòng đời chuyến (đã đến, bắt đầu, hoàn thành), bàn giao ảnh xe, thông tin liên hệ, vị trí live.
-- Chạy SAU 010.

-- 1. Tài xế chỉ đọc được chuyến của mình; mọi ghi qua RPC -----------------------
drop policy if exists bookings_select_assigned_driver on public.bookings;
create policy bookings_select_assigned_driver on public.bookings
  for select to authenticated using (driver_id = auth.uid());

-- 2. booking_handovers ------------------------------------------------------------
create table if not exists public.booking_handovers (
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  phase       text not null check (phase in ('pickup', 'return')),
  photo_paths text[] not null check (cardinality(photo_paths) = 4),
  checklist   jsonb not null default '{}'::jsonb,
  created_by  uuid not null default auth.uid() references auth.users (id),
  created_at  timestamptz not null default now(),
  primary key (booking_id, phase)
);

alter table public.booking_handovers enable row level security;

drop policy if exists booking_handovers_select_parties on public.booking_handovers;
create policy booking_handovers_select_parties on public.booking_handovers
  for select to authenticated using (
    exists (select 1 from public.bookings b
             where b.id = booking_id and (b.driver_id = auth.uid() or b.user_id = auth.uid()))
  );

revoke all on public.booking_handovers from anon, authenticated;
grant select on public.booking_handovers to authenticated;

-- 3. Bucket ảnh bàn giao (private) -------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-proofs', 'booking-proofs', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

-- Đường dẫn: <bookingId>/<uid>/<phase>-<angle>-<ts>.jpg
drop policy if exists booking_proofs_driver_insert on storage.objects;
create policy booking_proofs_driver_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'booking-proofs'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.bookings b
       where b.id::text = (storage.foldername(name))[1]
         and b.driver_id = auth.uid()
         and b.status in ('arrived', 'in_progress')
    )
  );

drop policy if exists booking_proofs_parties_select on storage.objects;
create policy booking_proofs_parties_select on storage.objects
  for select to authenticated using (
    bucket_id = 'booking-proofs'
    and exists (
      select 1 from public.bookings b
       where b.id::text = (storage.foldername(name))[1]
         and (b.driver_id = auth.uid() or b.user_id = auth.uid())
    )
  );

-- 4. advance_booking: optimistic concurrency theo whitelist ---------------------------
create or replace function public.advance_booking(p_booking_id uuid, p_next_status text)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_prev    text;
  v_service text;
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

  select service_type into v_service from public.bookings
   where id = p_booking_id and driver_id = auth.uid();

  -- Thuê tài xế bắt buộc có ảnh bàn giao trước khi bắt đầu và ảnh trả xe trước khi kết thúc.
  if v_service = 'hire_driver' then
    if p_next_status = 'in_progress' and not exists (
      select 1 from public.booking_handovers where booking_id = p_booking_id and phase = 'pickup') then
      raise exception 'HANDOVER_REQUIRED';
    end if;
    if p_next_status = 'completed' and not exists (
      select 1 from public.booking_handovers where booking_id = p_booking_id and phase = 'return') then
      raise exception 'HANDOVER_REQUIRED';
    end if;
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

-- 5. submit_handover ----------------------------------------------------------------
create or replace function public.submit_handover(
  p_booking_id uuid, p_phase text, p_paths text[], p_checklist jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings;
  v_path    text;
begin
  select * into v_booking from public.bookings where id = p_booking_id and driver_id = auth.uid();
  if v_booking.id is null then raise exception 'BOOKING_NOT_ASSIGNED'; end if;

  if not ((p_phase = 'pickup' and v_booking.status = 'arrived')
       or (p_phase = 'return' and v_booking.status = 'in_progress')) then
    raise exception 'STATE_CONFLICT';
  end if;

  if cardinality(p_paths) <> 4 or (select count(distinct x) from unnest(p_paths) x) <> 4 then
    raise exception 'HANDOVER_PHOTOS_INVALID';
  end if;

  foreach v_path in array p_paths loop
    if v_path !~ ('^' || p_booking_id::text || '/' || auth.uid()::text || '/' || p_phase || '-(front|rear|left|right)-[0-9]+\.jpg$')
       or not exists (select 1 from storage.objects where bucket_id = 'booking-proofs' and name = v_path) then
      raise exception 'HANDOVER_PHOTOS_INVALID';
    end if;
  end loop;

  insert into public.booking_handovers (booking_id, phase, photo_paths, checklist)
  values (p_booking_id, p_phase, p_paths, coalesce(p_checklist, '{}'::jsonb))
  on conflict (booking_id, phase)
  do update set photo_paths = excluded.photo_paths, checklist = excluded.checklist, created_at = now();
end;
$$;

-- 6. Thông tin liên hệ --------------------------------------------------------------
create or replace function public.get_booking_contact(p_booking_id uuid)
returns table (full_name text, phone text)
language sql stable security definer set search_path = public as $$
  select p.full_name, p.phone
    from public.bookings b
    join public.profiles p on p.id = b.user_id
   where b.id = p_booking_id and b.driver_id = auth.uid()
     and b.status in ('accepted', 'arrived', 'in_progress');
$$;

-- Dùng cho user_app: khách xem tài xế của chuyến mình.
create or replace function public.get_my_booking_driver(p_booking_id uuid)
returns table (full_name text, phone text, vehicle_plate text, vehicle_make text, vehicle_model text)
language sql stable security definer set search_path = public as $$
  select p.full_name, p.phone, d.vehicle_plate, d.vehicle_make, d.vehicle_model
    from public.bookings b
    join public.profiles p on p.id = b.driver_id
    join public.drivers d on d.id = b.driver_id
   where b.id = p_booking_id and b.user_id = auth.uid()
     and b.status in ('accepted', 'arrived', 'in_progress', 'completed');
$$;

revoke execute on function public.advance_booking(uuid, text) from public, anon;
revoke execute on function public.submit_handover(uuid, text, text[], jsonb) from public, anon;
revoke execute on function public.get_booking_contact(uuid) from public, anon;
revoke execute on function public.get_my_booking_driver(uuid) from public, anon;
grant execute on function public.advance_booking(uuid, text) to authenticated;
grant execute on function public.submit_handover(uuid, text, text[], jsonb) to authenticated;
grant execute on function public.get_booking_contact(uuid) to authenticated;
grant execute on function public.get_my_booking_driver(uuid) to authenticated;

-- 7. Broadcast vị trí (private channel) ------------------------------------------------
-- Topic: driver_tracking_<bookingId>. Kiểm chứng cú pháp Realtime Authorization theo docs Supabase
-- trước khi dùng, vì policy trên realtime.messages có thể thay đổi giữa các phiên bản.
-- Nếu bước này lỗi, các phần khác của migration vẫn được giữ; app chỉ mất việc gửi vị trí live.
do $tracking$
begin
drop policy if exists driver_tracking_send on realtime.messages;
create policy driver_tracking_send on realtime.messages
  for insert to authenticated with check (
    realtime.messages.extension = 'broadcast'
    and exists (
      select 1 from public.bookings b
       where 'driver_tracking_' || b.id::text = (select realtime.topic())
         and b.driver_id = auth.uid()
         and b.status in ('accepted', 'arrived', 'in_progress')
    )
  );

drop policy if exists driver_tracking_receive on realtime.messages;
create policy driver_tracking_receive on realtime.messages
  for select to authenticated using (
    realtime.messages.extension = 'broadcast'
    and exists (
      select 1 from public.bookings b
       where 'driver_tracking_' || b.id::text = (select realtime.topic())
         and (b.driver_id = auth.uid() or b.user_id = auth.uid())
    )
  );
exception when others then
  raise notice 'Không tạo được policy Realtime cho driver_tracking: %', sqlerrm;
end;
$tracking$;
