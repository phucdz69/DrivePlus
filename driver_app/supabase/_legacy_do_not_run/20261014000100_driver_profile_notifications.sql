alter table public.drivers
  add column if not exists avatar_url text;

grant update (avatar_url) on public.drivers to authenticated;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete cascade,
  notification_type text not null default 'system'
    check (notification_type in ('booking', 'wallet', 'system')),
  title text not null,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_driver_created_at_idx
  on public.notifications (driver_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "Drivers can read their notifications" on public.notifications;
create policy "Drivers can read their notifications"
  on public.notifications for select to authenticated
  using (
    driver_id in (select id from public.drivers where user_id = auth.uid())
  );

grant select on public.notifications to authenticated;
revoke insert, update, delete on public.notifications from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-avatars', 'driver-avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Drivers manage their own avatars" on storage.objects;
create policy "Drivers manage their own avatars"
  on storage.objects for all to authenticated
  using (
    bucket_id = 'driver-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'driver-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
