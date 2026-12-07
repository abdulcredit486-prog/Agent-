-- Allow a signed-in Auth user to claim a seed control_plane.users row by email
-- (first login when auth_user_id is still null).

drop policy if exists users_update_self on control_plane.users;

create policy users_update_self
  on control_plane.users for update
  to authenticated
  using (
    auth_user_id = auth.uid()
    or (
      auth_user_id is null
      and email is not null
      and email = auth.jwt() ->> 'email'
    )
  )
  with check (
    auth_user_id = auth.uid()
  );

-- Public Storage bucket for Admin SPA (Phase 4).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'admin-dashboard',
  'admin-dashboard',
  true,
  52428800,
  array[
    'text/html',
    'text/css',
    'application/javascript',
    'text/javascript',
    'image/svg+xml',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/json',
    'font/woff',
    'font/woff2'
  ]
)
on conflict (id) do update
set public = excluded.public;

-- Public read for SPA assets.
drop policy if exists admin_dashboard_public_read on storage.objects;
create policy admin_dashboard_public_read
  on storage.objects for select
  to public
  using (bucket_id = 'admin-dashboard');

-- Service role / authenticated uploads (deploy + maintainers).
drop policy if exists admin_dashboard_auth_write on storage.objects;
create policy admin_dashboard_auth_write
  on storage.objects for all
  to authenticated, service_role
  using (bucket_id = 'admin-dashboard')
  with check (bucket_id = 'admin-dashboard');
