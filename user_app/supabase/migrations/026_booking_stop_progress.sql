-- 026: Hỗ trợ xác nhận đến nơi và hoàn thành từng điểm dừng cho tài xế (Multi-stop Trip Progress)
-- Chạy SAU 025. An toàn, không phá vỡ logic cũ.

create or replace function public.advance_booking_stop(
  p_booking_id uuid,
  p_stop_index int,
  p_action text -- 'arrive' hoặc 'complete'
)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings;
  v_stops   jsonb;
  v_stop    jsonb;
  v_len     int;
begin
  select * into v_booking from public.bookings
   where id = p_booking_id and driver_id = auth.uid();

  if v_booking.id is null then
    raise exception 'BOOKING_NOT_ASSIGNED';
  end if;

  if v_booking.status <> 'in_progress' then
    raise exception 'INVALID_TRANSITION';
  end if;

  v_stops := coalesce(v_booking.stops, '[]'::jsonb);
  v_len := jsonb_array_length(v_stops);

  if p_stop_index < 0 or p_stop_index >= v_len then
    raise exception 'INVALID_STOP_INDEX';
  end if;

  v_stop := v_stops->p_stop_index;

  if p_action = 'arrive' then
    v_stop := jsonb_set(v_stop, '{status}', '"arrived"'::jsonb);
    v_stop := jsonb_set(v_stop, '{arrived_at}', to_jsonb(now()::text));
  elsif p_action = 'complete' then
    v_stop := jsonb_set(v_stop, '{status}', '"completed"'::jsonb);
    v_stop := jsonb_set(v_stop, '{completed_at}', to_jsonb(now()::text));
  else
    raise exception 'INVALID_ACTION';
  end if;

  v_stops := jsonb_set(v_stops, array[p_stop_index::text], v_stop);

  update public.bookings
     set stops = v_stops,
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

revoke execute on function public.advance_booking_stop(uuid, int, text) from public, anon;
grant execute on function public.advance_booking_stop(uuid, int, text) to authenticated;
