begin;

revoke all on public.bookings from anon;
revoke all on public.bookings from public;
revoke insert, delete, truncate, references, trigger on public.bookings from authenticated;
drop policy if exists bookings_insert_own on public.bookings;

commit;