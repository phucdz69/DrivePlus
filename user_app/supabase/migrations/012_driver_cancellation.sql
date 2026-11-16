-- 012: Tài xế hủy chuyến có lý do. Chạy SAU 010 và 011.

create table if not exists public.booking_cancellations (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  driver_id  uuid not null references auth.users (id),
  reason     text not null check (reason in ('customer_no_show', 'vehicle_issue', 'safety', 'other')),
  is_excused boolean not null,
  created_at timestamptz not null default now()
);

alter table public.booking_cancellations enable row level security;

drop policy if exists booking_cancellations_select_own on public.booking_cancellations;
create policy booking_cancellations_select_own on public.booking_cancellations
  for select to authenticated using (driver_id = auth.uid());

revoke all on public.booking_cancellations from anon, authenticated;
grant select on public.booking_cancellations to authenticated;

create or replace function public.driver_cancel_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings;
  v_excused boolean;
begin
  if p_reason not in ('customer_no_show', 'vehicle_issue', 'safety', 'other') then
    raise exception 'INVALID_REASON';
  end if;

  select * into v_booking from public.bookings
   where id = p_booking_id and driver_id = auth.uid() and status in ('accepted', 'arrived') for update;
  if v_booking.id is null then
    raise exception 'STATE_CONFLICT';
  end if;

  v_excused :=
       v_booking.accepted_at >= now() - interval '2 minutes'
    or (p_reason = 'customer_no_show' and v_booking.arrived_at is not null
        and v_booking.arrived_at <= now() - interval '5 minutes')
    or p_reason in ('vehicle_issue', 'safety');

  insert into public.booking_cancellations (booking_id, driver_id, reason, is_excused)
  values (p_booking_id, auth.uid(), p_reason, v_excused);

  -- Trả chuyến về pending; ràng buộc unique (booking_id, driver_id) ở booking_offers
  -- tự loại tài xế vừa hủy khỏi lượt tìm kế tiếp.
  update public.bookings
     set status = 'pending', driver_id = null,
         accepted_at = null, arrived_at = null, started_at = null
   where id = p_booking_id;

  perform public.dispatch_booking(p_booking_id);
end;
$$;

revoke execute on function public.driver_cancel_booking(uuid, text) from public, anon;
grant execute on function public.driver_cancel_booking(uuid, text) to authenticated;

-- Tỷ lệ hủy trên 10 chuyến gần nhất, cờ Admin và phí hủy của khách: để backend/Admin làm sau.
