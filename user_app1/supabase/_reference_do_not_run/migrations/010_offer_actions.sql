-- 0. Giới hạn độ dài nhận xét đánh giá
alter table public.booking_ratings
  add constraint booking_ratings_comment_len
  check (comment is null or char_length(comment) <= 500) not valid;

-- 1. Nhận lời mời (nội bộ). Trả về id chuyến nếu nhận được, null nếu không
create or replace function public.accept_offer_for_driver(p_offer uuid, p_driver uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
  v_rows int;
begin
  select o.booking_id into v_booking
  from public.booking_offers o
  where o.id = p_offer
    and o.driver_id = p_driver
    and o.status = 'offered'
    and o.expires_at > now()
  for update;

  if not found then
    return null;
  end if;

  -- Tài xế đang có chuyến khác thì không nhận thêm
  if exists (
    select 1 from public.bookings x
    where x.driver_id = p_driver and x.status in ('accepted', 'in_progress')
  ) then
    return null;
  end if;

  update public.bookings
  set driver_id = p_driver, status = 'accepted'
  where id = v_booking and status = 'pending' and driver_id is null;

  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    -- Chuyến đã bị khách hủy hoặc người khác nhận trước
    update public.booking_offers
    set status = 'cancelled', responded_at = now()
    where id = p_offer;
    return null;
  end if;

  update public.booking_offers
  set status = 'accepted', responded_at = now()
  where id = p_offer;

  -- Hủy các lời mời còn lại của chuyến này
  update public.booking_offers
  set status = 'cancelled', responded_at = now()
  where booking_id = v_booking and id <> p_offer and status = 'offered';

  return v_booking;
end;
$$;

-- 2. Từ chối lời mời (nội bộ), và mời ngay tài xế kế tiếp
create or replace function public.decline_offer_for_driver(p_offer uuid, p_driver uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
begin
  update public.booking_offers
  set status = 'declined', responded_at = now()
  where id = p_offer and driver_id = p_driver and status = 'offered'
  returning booking_id into v_booking;

  if not found then
    return false;
  end if;

  perform public.offer_booking_to_best_driver(v_booking);
  return true;
end;
$$;

-- 3. Các hàm app gọi (dùng auth.uid())
create or replace function public.accept_offer(p_offer uuid)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.accept_offer_for_driver(p_offer, auth.uid());
$$;

create or replace function public.decline_offer(p_offer uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select public.decline_offer_for_driver(p_offer, auth.uid());
$$;

-- 4. Lời mời đang chờ của tài xế, kèm thông tin chuyến (không lộ SĐT khách)
create or replace function public.my_active_offers()
returns table (
  offer_id uuid,
  booking_id uuid,
  expires_at timestamptz,
  service_type text,
  car_type text,
  pickup_address text,
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_address text,
  dropoff_lat double precision,
  dropoff_lng double precision,
  distance_km numeric,
  estimated_price numeric,
  scheduled_at timestamptz,
  note text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, b.id, o.expires_at, b.service_type, b.car_type,
         b.pickup_address, b.pickup_lat, b.pickup_lng,
         b.dropoff_address, b.dropoff_lat, b.dropoff_lng,
         b.distance_km, b.estimated_price, b.scheduled_at, b.note
  from public.booking_offers o
  join public.bookings b on b.id = o.booking_id
  where o.driver_id = auth.uid()
    and o.status = 'offered'
    and o.expires_at > now()
    and b.status = 'pending'
  order by o.offered_at desc;
$$;

-- 5. Quyền: hàm nội bộ chỉ hệ thống gọi, hàm bọc chỉ người đã đăng nhập gọi
revoke execute on function public.accept_offer_for_driver(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.decline_offer_for_driver(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.accept_offer(uuid) from public, anon;
revoke execute on function public.decline_offer(uuid) from public, anon;
revoke execute on function public.my_active_offers() from public, anon;
grant execute on function public.accept_offer(uuid) to authenticated;
grant execute on function public.decline_offer(uuid) to authenticated;
grant execute on function public.my_active_offers() to authenticated;