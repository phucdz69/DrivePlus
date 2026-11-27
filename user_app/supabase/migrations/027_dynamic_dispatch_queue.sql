-- ============================================================================
-- 027_dynamic_dispatch_queue.sql
-- NÂNG CẤP ĐIỀU PHỐI ĐỘNG (DYNAMIC DISPATCH QUEUE) CHO DRIVEPLUS
-- ============================================================================
-- 1. Bổ sung cột requeued_at vào bookings nếu chưa có.
-- 2. Cập nhật ràng buộc bookings_cancel_reason_check chấp nhận 'unmatched_timeout'.
-- 3. Hàm tính mốc thời gian bắt đầu điều phối FIFO (booking_dispatch_started_at).
-- 4. Hàm tính bán kính động mở rộng 3 cấp độ: 3km -> 5km -> 8km (dispatch_radius_km).
-- 5. Nâng cấp dispatch_booking kết hợp bán kính động, trừ điểm phạt, giữ nguyên status 'pending'.
-- 6. Nâng cấp cancel_unmatched_bookings tự hủy an toàn sau 3 phút.
-- 7. Cung cấp RPC tương thích cho Partner (dispatch_candidate_bookings, offer_booking_to_best_driver).
-- ============================================================================

begin;

-- 1. Đảm bảo cột requeued_at tồn tại trên bảng bookings
alter table public.bookings
  add column if not exists requeued_at timestamptz;

-- 2. Mở rộng ràng buộc lý do hủy trên bookings cho phép 'unmatched_timeout'
alter table public.bookings drop constraint if exists bookings_cancel_reason_check;
alter table public.bookings add constraint bookings_cancel_reason_check
  check (cancel_reason is null or cancel_reason in (
    'changed_mind', 'wrong_address', 'driver_too_far', 'driver_asked_cancel',
    'booked_by_mistake', 'other', 'unmatched_timeout'
  ));

alter table public.bookings drop constraint if exists bookings_cancelled_by_check;
alter table public.bookings add constraint bookings_cancelled_by_check
  check (cancelled_by is null or cancelled_by in ('customer', 'driver', 'admin', 'system'));

-- 3. Mốc bắt đầu điều phối của chuyến (cho hàng chờ FIFO)
create or replace function public.booking_dispatch_started_at(
  p_requeued timestamptz,
  p_created timestamptz,
  p_scheduled timestamptz
) returns timestamptz
language sql immutable set search_path = public as $$
  select greatest(
    coalesce(p_requeued, p_created),
    coalesce(p_scheduled, p_created) - interval '1 hour'
  );
$$;

-- 4. Bán kính tìm kiếm động mở rộng theo thời gian chờ (3km -> 5km -> 8km)
create or replace function public.dispatch_radius_km(p_started timestamptz)
returns numeric
language sql stable set search_path = public as $$
  select case
    when now() - coalesce(p_started, now()) < interval '60 seconds' then 3.0
    when now() - coalesce(p_started, now()) < interval '120 seconds' then 5.0
    else 8.0
  end::numeric;
$$;

-- 5. Điều phối chính: chọn 1 tài xế tốt nhất theo bán kính động và điểm mềm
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

  -- Khớp loại xe
  v_vehicle := case v_booking.car_type
    when '4seats'  then 'car_4'
    when 'luxury'  then 'car_4'
    when '7seats'  then 'car_7'
    when '16seats' then 'car_16'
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
      return; -- Đã mời thành công tài xế có điểm số cao nhất
    exception when unique_violation then
      continue; -- Tài xế này vừa nhận lời mời khác, thử ngay ứng viên kế tiếp
    end;
  end loop;
end;
$$;

-- 6. Tự hủy chuyến pending không tìm được tài xế sau 3 phút
create or replace function public.cancel_unmatched_bookings(p_after interval default interval '3 minutes')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_cancelled_ids uuid[];
begin
  with targets as (
    select b.id
      from public.bookings b
     where b.status = 'pending'
       and b.driver_id is null
       and b.preferred_driver_id is null
       and public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) <= now() - p_after
       and not exists (
         select 1 from public.booking_offers o
          where o.booking_id = b.id and o.status = 'pending' and o.expires_at > now()
       )
     for update of b skip locked
  ), updated as (
    update public.bookings b
       set status = 'cancelled',
           cancelled_by = 'system',
           cancel_reason = 'unmatched_timeout',
           cancel_note = 'Không tìm thấy tài xế sau thời gian chờ (3 phút)',
           cancelled_at = now()
      from targets t
     where b.id = t.id
    returning b.id
  )
  select coalesce(array_agg(id), '{}') into v_cancelled_ids from updated;

  v_count := coalesce(array_length(v_cancelled_ids, 1), 0);

  if v_count > 0 then
    -- Đóng các lời mời pending của các chuyến vừa hủy
    update public.booking_offers
       set status = 'cancelled',
           responded_at = coalesce(responded_at, now())
     where booking_id = any(v_cancelled_ids)
       and status = 'pending';
  end if;

  return v_count;
end;
$$;

-- 7. RPC hỗ trợ hàng chờ FIFO cho Partner
create or replace function public.dispatch_candidate_bookings(p_limit int default 100)
returns table (booking_id uuid)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select b.id
      from public.bookings b
     where b.status = 'pending'
       and b.driver_id is null
       and public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) <= now()
       and not exists (
         select 1 from public.booking_offers o
          where o.booking_id = b.id and o.status = 'pending' and o.expires_at > now()
       )
     order by public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) asc
     limit greatest(p_limit, 1);
end;
$$;

create or replace function public.offer_booking_to_best_driver(p_booking uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer_id uuid;
begin
  perform public.dispatch_booking(p_booking);
  select id into v_offer_id
    from public.booking_offers
   where booking_id = p_booking and status = 'pending'
   order by created_at desc
   limit 1;
  return v_offer_id;
end;
$$;

commit;
