-- Migration 013: cancel_unmatched_bookings
-- Tự động hủy các chuyến pending quá hạn không tìm được tài xế
create or replace function public.cancel_unmatched_bookings(p_after interval default interval '3 minutes')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_cancelled_ids uuid[];
begin
  -- 1. Tìm và chuyển sang 'cancelled' các booking thỏa mãn:
  --    - status = 'pending'
  --    - driver_id is null
  --    - created_at <= now() - p_after
  --    - không có lời mời nào đang 'offered' còn hạn (expires_at > now())
  with target_bookings as (
    select b.id
    from public.bookings b
    where b.status = 'pending'
      and b.driver_id is null
      and b.created_at <= now() - p_after
      and not exists (
        select 1
        from public.booking_offers o
        where o.booking_id = b.id
          and o.status = 'offered'
          and o.expires_at > now()
      )
    for update skip locked
  ),
  updated as (
    update public.bookings b
    set status = 'cancelled'
    from target_bookings tb
    where b.id = tb.id
    returning b.id
  )
  select coalesce(array_agg(id), '{}') into v_cancelled_ids
  from updated;

  v_count := coalesce(array_length(v_cancelled_ids, 1), 0);

  -- 2. Với các lời mời còn sót (đang 'offered') của các chuyến vừa hủy:
  --    chuyển sang 'cancelled' theo đúng ràng buộc status của booking_offers
  if v_count > 0 then
    update public.booking_offers
    set status = 'cancelled',
        responded_at = coalesce(responded_at, now())
    where booking_id = any(v_cancelled_ids)
      and status = 'offered';
  end if;

  return v_count;
end;
$$;

-- Chỉ backend/service_role mới có quyền gọi hàm này
revoke execute on function public.cancel_unmatched_bookings(interval) from public, anon, authenticated;

