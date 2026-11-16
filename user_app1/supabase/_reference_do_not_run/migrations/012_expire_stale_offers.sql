-- Migration 012: expire_stale_offers
-- Chuyển tất cả lời mời quá hạn sang 'expired'
create or replace function public.expire_stale_offers()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.booking_offers
  set status = 'expired'
  where status = 'offered'
    and expires_at <= now();

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.expire_stale_offers() from public, anon, authenticated;

