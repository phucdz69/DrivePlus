-- 017: Khách hủy chuyến có lý do (đặt xe, thuê tài xế, xe sân bay dùng chung bảng bookings). Chạy SAU 010 và 011.
-- Khách hủy được khi chuyến còn pending, accepted hoặc arrived. Chuyến đã in_progress phải qua Admin.
-- Phí hủy 10.000đ khi tài xế đã đến: chưa triển khai (xem CLAUDE.md, quy tắc nghiệp vụ).

alter table public.bookings
  add column if not exists cancel_reason text,
  add column if not exists cancel_note text,
  add column if not exists cancelled_by text,
  add column if not exists cancelled_at timestamptz;

alter table public.bookings drop constraint if exists bookings_cancel_reason_check;
alter table public.bookings add constraint bookings_cancel_reason_check
  check (cancel_reason is null or cancel_reason in (
    'changed_mind', 'wrong_address', 'driver_too_far', 'driver_asked_cancel', 'booked_by_mistake', 'other'
  ));

alter table public.bookings drop constraint if exists bookings_cancelled_by_check;
alter table public.bookings add constraint bookings_cancelled_by_check
  check (cancelled_by is null or cancelled_by in ('customer', 'driver', 'admin'));

-- Khách không còn tự đổi status sang cancelled được nữa: bắt buộc đi qua RPC để luôn có lý do.
drop policy if exists "bookings_cancel_own" on public.bookings;
revoke update on public.bookings from authenticated;

create or replace function public.customer_cancel_booking(p_booking_id uuid, p_reason text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_updated int;
begin
  if p_reason is null or p_reason not in (
    'changed_mind', 'wrong_address', 'driver_too_far', 'driver_asked_cancel', 'booked_by_mistake', 'other'
  ) then
    raise exception 'INVALID_REASON';
  end if;
  if p_reason = 'other' and v_note is null then
    raise exception 'NOTE_REQUIRED';
  end if;

  update public.bookings
     set status = 'cancelled',
         cancel_reason = p_reason,
         cancel_note = left(v_note, 300),
         cancelled_by = 'customer',
         cancelled_at = now()
   where id = p_booking_id
     and user_id = auth.uid()
     and status in ('pending', 'accepted', 'arrived');

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'STATE_CONFLICT';
  end if;
end;
$$;

revoke execute on function public.customer_cancel_booking(uuid, text, text) from public, anon;
grant execute on function public.customer_cancel_booking(uuid, text, text) to authenticated;
