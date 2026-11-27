create or replace function public.booking_dispatch_started_at(
  p_requeued timestamptz,
  p_created timestamptz,
  p_scheduled timestamptz
)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select greatest(
    coalesce(p_requeued, p_created),
    coalesce(p_scheduled, p_created) - interval '1 hour'
  );
$$;

create or replace function public.dispatch_radius_km(p_started timestamptz)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case
    when now() - p_started < interval '60 seconds' then 3.0
    when now() - p_started < interval '120 seconds' then 5.0
    else 8.0
  end::numeric;
$$;

update public.booking_offers
set status = 'expired'
where status = 'offered'
  and expires_at <= now();

create unique index if not exists booking_offers_one_live_per_driver
  on public.booking_offers (driver_id)
  where status = 'offered';

create or replace function public.rank_drivers_for_booking(p_booking uuid)
returns table (
  driver_id uuid,
  distance_km numeric,
  rating numeric,
  completed_trips bigint,
  score numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select
      x.id,
      x.service_type,
      x.car_type,
      x.pickup_lat,
      x.pickup_lng,
      public.booking_dispatch_started_at(x.requeued_at, x.created_at, x.scheduled_at) as started_at
    from public.bookings x
    where x.id = p_booking
      and x.status = 'pending'
      and x.driver_id is null
      and x.pickup_lat is not null
      and x.pickup_lng is not null
      and public.booking_dispatch_started_at(x.requeued_at, x.created_at, x.scheduled_at) <= now()
  ),
  candidates as (
    select
      d.id as driver_id,
      (2 * 6371 * asin(least(1.0, sqrt(
        power(sin(radians(d.lat - b.pickup_lat) / 2), 2)
        + cos(radians(b.pickup_lat)) * cos(radians(d.lat))
          * power(sin(radians(d.lng - b.pickup_lng) / 2), 2)
      ))))::numeric as dist_km,
      public.dispatch_radius_km(b.started_at) as radius_km,
      coalesce(public.driver_recent_rating(d.id), 4.5) as avg_rating,
      (select count(*) from public.bookings t
        where t.driver_id = d.id and t.status = 'completed') as done_trips
    from public.drivers d
    cross join b
    where d.status = 'approved'
      and d.is_online
      and d.lat is not null
      and d.lng is not null
      and d.location_updated_at > now() - interval '2 minutes'
      and (
        b.service_type = 'hire_driver'
        or d.vehicle_seats >= case b.car_type when '7seats' then 7 when '16seats' then 16 else 4 end
      )
      and not exists (
        select 1 from public.bookings t
        where t.driver_id = d.id and t.status in ('accepted', 'arrived', 'in_progress')
      )
      and not exists (
        select 1 from public.booking_offers o
        where o.driver_id = d.id and o.status = 'offered' and o.expires_at > now()
      )
      and not exists (
        select 1 from public.booking_offers o
        where o.booking_id = b.id and o.driver_id = d.id
      )
  )
  select
    c.driver_id,
    round(c.dist_km, 2),
    round(c.avg_rating, 2),
    c.done_trips,
    round(
      ((0.6 * (1 - c.dist_km / c.radius_km) + 0.4 * (c.avg_rating / 5.0))
        * case when c.done_trips < 20 then 1.2 else 1.0 end)::numeric,
      4
    ) as score
  from candidates c
  where c.dist_km <= c.radius_km
  order by score desc, c.dist_km asc;
$$;

create or replace function public.offer_booking_to_best_driver(p_booking uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_driver uuid;
  v_attempts int;
  v_best record;
  v_offer uuid;
begin
  select status, driver_id into v_status, v_driver
  from public.bookings
  where id = p_booking
  for update;

  if not found or v_status <> 'pending' or v_driver is not null then
    return null;
  end if;

  update public.booking_offers
  set status = 'expired'
  where booking_id = p_booking and status = 'offered' and expires_at <= now();

  if exists (
    select 1 from public.booking_offers
    where booking_id = p_booking and status = 'offered'
  ) then
    return null;
  end if;

  select count(*) into v_attempts
  from public.booking_offers
  where booking_id = p_booking;

  if v_attempts >= 5 then
    return null;
  end if;

  select * into v_best
  from public.rank_drivers_for_booking(p_booking)
  limit 1;

  if not found then
    return null;
  end if;

  update public.booking_offers
  set status = 'expired'
  where driver_id = v_best.driver_id and status = 'offered' and expires_at <= now();

  insert into public.booking_offers (booking_id, driver_id, attempt, score, distance_km, expires_at)
  values (p_booking, v_best.driver_id, v_attempts + 1, v_best.score, v_best.distance_km, now() + interval '15 seconds')
  returning id into v_offer;

  return v_offer;
end;
$$;

create or replace function public.dispatch_candidate_bookings(p_limit int default 100)
returns table (booking_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(t.id order by t.started_at), '{}')
  into v_ids
  from (
    select b.id,
           public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) as started_at
    from public.bookings b
    where b.status = 'pending'
      and b.driver_id is null
      and public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) <= now()
      and not exists (
        select 1
        from public.booking_offers o
        where o.booking_id = b.id
          and o.status = 'offered'
          and o.expires_at > now()
      )
    order by public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at)
    limit greatest(p_limit, 1)
  ) t;

  return query select unnest(v_ids);
end;
$$;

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
  with target_bookings as (
    select b.id
    from public.bookings b
    where b.status = 'pending'
      and b.driver_id is null
      and public.booking_dispatch_started_at(b.requeued_at, b.created_at, b.scheduled_at) <= now() - p_after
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

  if v_count > 0 then
    insert into public.booking_cancellations (
      booking_id,
      cancelled_by,
      actor_id,
      from_status,
      reason,
      note,
      fee,
      fee_paid
    )
    select id, 'system', null, 'pending', 'unmatched_timeout', 'Không tìm thấy tài xế sau thời gian chờ', 0, 0
    from unnest(v_cancelled_ids) as id;

    update public.booking_offers
    set status = 'cancelled',
        responded_at = coalesce(responded_at, now())
    where booking_id = any(v_cancelled_ids)
      and status = 'offered';
  end if;

  return v_count;
end;
$$;

revoke execute on function public.booking_dispatch_started_at(timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.dispatch_radius_km(timestamptz) from public, anon, authenticated;
revoke execute on function public.dispatch_candidate_bookings(int) from public, anon, authenticated;
revoke execute on function public.rank_drivers_for_booking(uuid) from public, anon, authenticated;
revoke execute on function public.offer_booking_to_best_driver(uuid) from public, anon, authenticated;
revoke execute on function public.cancel_unmatched_bookings(interval) from public, anon, authenticated;
