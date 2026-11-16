-- 018: Tài xế hủy chuyến bị trừ điểm điều phối. Chạy SAU 012 và 015.
-- Mỗi lần hủy (bảng booking_cancellations, kể cả lý do hợp lệ) trừ 0,1 điểm trong 30 ngày, tối đa trừ 0,5.
-- Điểm điều phối nằm khoảng 0 đến 1,2 nên tài xế hủy nhiều sẽ xếp sau và ít nhận chuyến hơn.
-- Tài xế vẫn được nhận chuyến, chỉ giảm thứ tự ưu tiên. Hàm dưới là dispatch_booking của 015, chỉ đổi phần tính điểm.

create or replace function public.driver_cancel_penalty(p_driver_id uuid)
returns numeric
language sql stable security definer set search_path = public as $$
  select least(0.5, 0.1 * count(*))
    from public.booking_cancellations
   where driver_id = p_driver_id and created_at > now() - interval '30 days';
$$;
revoke execute on function public.driver_cancel_penalty(uuid) from public, anon, authenticated;

create or replace function public.dispatch_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_cand    record;
  v_attempts int;
  v_vehicle  text;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.id is null or v_booking.status <> 'pending' then
    return;
  end if;

  -- Yêu cầu riêng: chỉ gửi cho đúng tài xế khách chọn, không tự chuyển sang tài xế khác.
  if v_booking.preferred_driver_id is not null then
    -- Tài xế đã nhận rồi hủy: yêu cầu quay về pending, để khách tự chọn gửi lại hoặc tìm tài xế khác.
    if v_booking.preferred_state = 'accepted' then
      update public.bookings set preferred_state = 'declined' where id = p_booking_id;
      return;
    end if;

    if v_booking.preferred_state = 'waiting'
       and not exists (
         select 1 from public.booking_offers o
          where o.booking_id = p_booking_id and o.driver_id = v_booking.preferred_driver_id
       ) then
      if exists (select 1 from public.drivers d where d.id = v_booking.preferred_driver_id and d.status = 'approved') then
        insert into public.booking_offers (
          booking_id, driver_id, expires_at, is_private, service_type, car_type,
          pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
          distance_km, estimated_price, scheduled_at
        ) values (
          p_booking_id, v_booking.preferred_driver_id, now() + interval '3 minutes', true,
          v_booking.service_type, v_booking.car_type,
          v_booking.pickup_address, v_booking.pickup_lat, v_booking.pickup_lng,
          v_booking.dropoff_address, v_booking.dropoff_lat, v_booking.dropoff_lng,
          v_booking.distance_km, v_booking.estimated_price, v_booking.scheduled_at
        );
      else
        update public.bookings set preferred_state = 'declined' where id = p_booking_id;
      end if;
    end if;
    return;
  end if;

  if v_booking.pickup_lat is null then
    return;
  end if;

  if exists (select 1 from public.booking_offers where booking_id = p_booking_id and status = 'pending') then
    return;
  end if;

  select count(*) into v_attempts from public.booking_offers where booking_id = p_booking_id;
  if v_attempts >= 5 then
    return;
  end if;

  v_vehicle := case v_booking.car_type
    when '4seats'  then 'car_4'
    when 'luxury'  then 'car_4'
    when '7seats'  then 'car_7'
    when '16seats' then 'car_16'
    else 'car_4' end;

  for v_cand in
    with cands as (
      select d.id as driver_id,
             public.driver_distance_km(d.lat, d.lng, v_booking.pickup_lat, v_booking.pickup_lng) as dist,
             coalesce((
               select avg(r.rating) from (
                 select rating from public.booking_ratings
                  where driver_id = d.id order by created_at desc limit 10
               ) r
             ), 4.5) as avg_rating,
             (select count(*) from public.bookings b
               where b.driver_id = d.id and b.status = 'completed') as trips,
             public.driver_cancel_penalty(d.id) as penalty
        from public.drivers d
       where d.status = 'approved'
         and d.is_online
         and d.lat is not null and d.lng is not null
         and d.location_updated_at > now() - interval '2 minutes'
         and v_booking.service_type = any (d.active_services)
         and (v_booking.service_type = 'hire_driver' or d.vehicle_type = v_vehicle)
         and not public.driver_is_busy(d.id)
         and not exists (select 1 from public.booking_offers o
                          where o.driver_id = d.id and (o.status = 'pending' or o.booking_id = p_booking_id))
         and public.driver_distance_km(d.lat, d.lng, v_booking.pickup_lat, v_booking.pickup_lng) <= 5
    )
    select driver_id, dist, avg_rating, trips,
           (0.6 * (1 - dist / 5.0) + 0.4 * (avg_rating / 5.0))
             * case when trips < 20 then 1.2 else 1.0 end
             - penalty as score
      from cands
     order by score desc
     limit 5
  loop
    begin
      insert into public.booking_offers (
        booking_id, driver_id, score, expires_at, service_type, car_type,
        pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
        distance_km, estimated_price, scheduled_at
      ) values (
        p_booking_id, v_cand.driver_id, v_cand.score, now() + interval '15 seconds',
        v_booking.service_type, v_booking.car_type,
        v_booking.pickup_address, v_booking.pickup_lat, v_booking.pickup_lng,
        v_booking.dropoff_address, v_booking.dropoff_lat, v_booking.dropoff_lng,
        v_booking.distance_km, v_booking.estimated_price, v_booking.scheduled_at
      );
      return;
    exception when unique_violation then
      continue;
    end;
  end loop;
end;
$$;
revoke execute on function public.dispatch_booking(uuid) from public, anon, authenticated;
