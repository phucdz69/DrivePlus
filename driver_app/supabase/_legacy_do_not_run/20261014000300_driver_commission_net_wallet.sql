create or replace function public.complete_driver_booking(p_booking_id uuid)
returns setof public.bookings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_driver public.drivers%rowtype;
  completed_booking public.bookings%rowtype;
  driver_net_amount numeric(12, 2);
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

  driver_net_amount := completed_booking.fare_amount
    - round(completed_booking.fare_amount * 0.30, 0);

  update public.drivers
  set wallet_balance = wallet_balance + driver_net_amount,
      updated_at = now()
  where id = current_driver.id;

  return next completed_booking;
end;
$$;
