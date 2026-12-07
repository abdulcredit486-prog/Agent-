-- Link AI-Crew-Sync public.tasks to control_plane.tasks (by shared key + ids).

create table if not exists control_plane.crew_task_links (
  crew_task_id uuid primary key,
  control_task_id uuid not null references control_plane.tasks (id) on delete cascade,
  crew_key text not null,
  last_synced_at timestamptz not null default now(),
  last_crew_status text,
  unique (control_task_id),
  unique (crew_key)
);

create index if not exists crew_task_links_synced_idx
  on control_plane.crew_task_links (last_synced_at desc);

alter table control_plane.crew_task_links enable row level security;

create policy crew_task_links_select_authenticated
  on control_plane.crew_task_links for select
  to authenticated
  using (true);

grant select on control_plane.crew_task_links to authenticated;
grant all on control_plane.crew_task_links to service_role;

create or replace view public.cp_crew_task_links
with (security_invoker = true)
as select * from control_plane.crew_task_links;

grant select on public.cp_crew_task_links to authenticated, service_role;
grant insert, update, delete on public.cp_crew_task_links to service_role;

notify pgrst, 'reload schema';
