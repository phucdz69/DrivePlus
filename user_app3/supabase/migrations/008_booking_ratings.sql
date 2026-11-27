create table if not exists public.booking_ratings (
  booking_id uuid primary key
    references public.bookings(id) on delete cascade,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  driver_id uuid not null
    references auth.users(id) on delete cascade,
  rating integer not null
    check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

alter table public.booking_ratings enable row level security;

revoke all on table public.booking_ratings from public, anon, authenticated;
grant select on table public.booking_ratings to authenticated;
grant insert (booking_id, driver_id, rating, comment)
  on table public.booking_ratings to authenticated;

drop policy if exists "booking_ratings_insert_completed_own"
  on public.booking_ratings;
create policy "booking_ratings_insert_completed_own"
  on public.booking_ratings
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.bookings b
      where b.id = booking_ratings.booking_id
        and b.user_id = auth.uid()
        and b.status = 'completed'
        and b.driver_id is not null
        and b.driver_id = booking_ratings.driver_id
    )
  );

drop policy if exists "booking_ratings_select_customer_or_driver"
  on public.booking_ratings;
create policy "booking_ratings_select_customer_or_driver"
  on public.booking_ratings
  for select to authenticated
  using (
    auth.uid() = user_id
    or auth.uid() = driver_id
  );
