-- Expose control_plane tables to PostgREST via public views.
-- Keeps AI-Crew-Sync public.tasks untouched; SPA/API use cp_* view names
-- until control_plane is added to the project's Exposed schemas in Dashboard.

create or replace view public.cp_users
with (security_invoker = true)
as select * from control_plane.users;

create or replace view public.cp_laptops
with (security_invoker = true)
as select * from control_plane.laptops;

create or replace view public.cp_sessions
with (security_invoker = true)
as select * from control_plane.sessions;

create or replace view public.cp_assignments
with (security_invoker = true)
as select * from control_plane.assignments;

create or replace view public.cp_tasks
with (security_invoker = true)
as select * from control_plane.tasks;

create or replace view public.cp_task_dependencies
with (security_invoker = true)
as select * from control_plane.task_dependencies;

create or replace view public.cp_approvals
with (security_invoker = true)
as select * from control_plane.approvals;

create or replace view public.cp_health
with (security_invoker = true)
as select * from control_plane.health;

create or replace view public.cp_audit
with (security_invoker = true)
as select * from control_plane.audit;

grant select on
  public.cp_users,
  public.cp_laptops,
  public.cp_sessions,
  public.cp_assignments,
  public.cp_tasks,
  public.cp_task_dependencies,
  public.cp_approvals,
  public.cp_health,
  public.cp_audit
to authenticated, service_role;

grant insert, update, delete on
  public.cp_users,
  public.cp_laptops,
  public.cp_sessions,
  public.cp_assignments,
  public.cp_tasks,
  public.cp_task_dependencies,
  public.cp_approvals,
  public.cp_health
to authenticated, service_role;

grant insert on public.cp_audit to authenticated, service_role;

notify pgrst, 'reload schema';
