-- 030_motorbike_booking.sql
-- Hỗ trợ đặt xe máy (car_type = 'motorbike') đồng bộ giữa user_app3, backend, driver_app.
-- Chạy SAU 027_dynamic_dispatch_queue.sql. An toàn khi chạy lại nhiều lần.

begin;

-- 1. Bổ sung bảng giá cho 'motorbike' trong pricing_rules
insert into public.pricing_rules (
  car_type,
  base_price,
  base_km,
  tiers,
  min_fare,
  waiting_per_hour,
  rounding,
  stop_fee,
  is_active
) values (
  'motorbike',
  12000,
  2,
  '[
    {"from_km": 3, "to_km": 12, "per_km": 5000},
    {"from_km": 13, "to_km": 25, "per_km": 4500},
    {"from_km": 26, "to_km": null, "per_km": 4000}
  ]'::jsonb,
  12000,
  30000,
  1000,
  3000,
  true
)
on conflict (car_type) do update set
  base_price = excluded.base_price,
  base_km = excluded.base_km,
  tiers = excluded.tiers,
  min_fare = excluded.min_fare,
  waiting_per_hour = excluded.waiting_per_hour,
  rounding = excluded.rounding,
  stop_fee = excluded.stop_fee,
  is_active = excluded.is_active;

-- 2. Cập nhật dispatch_booking: map car_type = 'motorbike' -> vehicle_type = 'motorbike'
create or replace function public.dispatch_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_cand record;
  v_attempts int;
  v_vehicle text;
  v_started_at timestamptz;
  v_radius numeric;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.id is null or v_booking.status <> 'pending' then
    return;
  end if;

  -- Yêu cầu riêng: nếu khách chọn tài xế chỉ định
  if v_booking.preferred_driver_id is not null then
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
          booking_id, driver_id, status, expires_at, is_private, service_type, car_type,
          pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
          distance_km, estimated_price, scheduled_at
        ) values (
          p_booking_id, v_booking.preferred_driver_id, 'pending', now() + interval '3 minutes', true,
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

  -- Nếu đang có lời mời pending cho chuyến này thì chờ tài xế đó phản hồi (15s)
  if exists (select 1 from public.booking_offers where booking_id = p_booking_id and status = 'pending') then
    return;
  end if;

  -- Đã mời đủ 5 tài xế mà chưa ai nhận -> chuyến giữ pending
  select count(*) into v_attempts from public.booking_offers where booking_id = p_booking_id;
  if v_attempts >= 5 then
    return;
  end if;

  -- Khớp loại xe (bao gồm motorbike)
  v_vehicle := case v_booking.car_type
    when 'motorbike' then 'motorbike'
    when '4seats'    then 'car_4'
    when 'luxury'    then 'car_4'
    when '7seats'    then 'car_7'
    when '16seats'   then 'car_16'
    else 'car_4' end;

  -- Tính bán kính tìm kiếm động dựa vào thời gian chờ (3km -> 5km -> 8km)
  v_started_at := public.booking_dispatch_started_at(v_booking.requeued_at, v_booking.created_at, v_booking.scheduled_at);
  v_radius := public.dispatch_radius_km(v_started_at);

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
         and public.driver_distance_km(d.lat, d.lng, v_booking.pickup_lat, v_booking.pickup_lng) <= v_radius
    )
    select driver_id, dist, avg_rating, trips,
           (0.6 * (1.0 - (dist / v_radius)) + 0.4 * (avg_rating / 5.0))
             * case when trips < 20 then 1.2 else 1.0 end
             - penalty as score
      from cands
     order by score desc
     limit 5
  loop
    begin
      insert into public.booking_offers (
        booking_id, driver_id, status, score, expires_at, service_type, car_type,
        pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
        distance_km, estimated_price, scheduled_at
      ) values (
        p_booking_id, v_cand.driver_id, 'pending', v_cand.score, now() + interval '15 seconds',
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

commit;
