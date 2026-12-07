-- BMAD Control Plane — Row Level Security on control_plane.*
-- Edge Functions use the service role (bypasses RLS). Browser uses anon key + JWT.

alter table control_plane.users enable row level security;
alter table control_plane.laptops enable row level security;
alter table control_plane.sessions enable row level security;
alter table control_plane.assignments enable row level security;
alter table control_plane.tasks enable row level security;
alter table control_plane.task_dependencies enable row level security;
alter table control_plane.approvals enable row level security;
alter table control_plane.health enable row level security;
alter table control_plane.audit enable row level security;

create or replace function control_plane.current_control_user_id()
returns uuid
language sql
stable
security definer
set search_path = control_plane, public
as $$
  select id
  from control_plane.users
  where auth_user_id = auth.uid()
  limit 1;
$$;

revoke all on function control_plane.current_control_user_id() from public;
grant execute on function control_plane.current_control_user_id() to authenticated;

-- users
create policy users_select_authenticated
  on control_plane.users for select
  to authenticated
  using (true);

create policy users_update_self
  on control_plane.users for update
  to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- laptops
create policy laptops_select_authenticated
  on control_plane.laptops for select
  to authenticated
  using (true);

create policy laptops_insert_own
  on control_plane.laptops for insert
  to authenticated
  with check (user_id = control_plane.current_control_user_id());

create policy laptops_update_own
  on control_plane.laptops for update
  to authenticated
  using (user_id = control_plane.current_control_user_id())
  with check (user_id = control_plane.current_control_user_id());

-- sessions
create policy sessions_select_authenticated
  on control_plane.sessions for select
  to authenticated
  using (true);

create policy sessions_insert_own
  on control_plane.sessions for insert
  to authenticated
  with check (user_id = control_plane.current_control_user_id());

create policy sessions_update_own
  on control_plane.sessions for update
  to authenticated
  using (user_id = control_plane.current_control_user_id())
  with check (user_id = control_plane.current_control_user_id());

-- assignments
create policy assignments_select_authenticated
  on control_plane.assignments for select
  to authenticated
  using (true);

create policy assignments_insert_authenticated
  on control_plane.assignments for insert
  to authenticated
  with check (created_by = control_plane.current_control_user_id());

create policy assignments_update_authenticated
  on control_plane.assignments for update
  to authenticated
  using (
    created_by = control_plane.current_control_user_id()
    or assignee_user_id = control_plane.current_control_user_id()
  )
  with check (
    created_by = control_plane.current_control_user_id()
    or assignee_user_id = control_plane.current_control_user_id()
  );

-- tasks
create policy tasks_select_authenticated
  on control_plane.tasks for select
  to authenticated
  using (true);

create policy tasks_insert_authenticated
  on control_plane.tasks for insert
  to authenticated
  with check (true);

create policy tasks_update_authenticated
  on control_plane.tasks for update
  to authenticated
  using (true)
  with check (true);

-- task_dependencies
create policy task_dependencies_select_authenticated
  on control_plane.task_dependencies for select
  to authenticated
  using (true);

create policy task_dependencies_write_authenticated
  on control_plane.task_dependencies for all
  to authenticated
  using (true)
  with check (true);

-- approvals
create policy approvals_select_authenticated
  on control_plane.approvals for select
  to authenticated
  using (true);

create policy approvals_insert_authenticated
  on control_plane.approvals for insert
  to authenticated
  with check (requested_by = control_plane.current_control_user_id());

create policy approvals_update_authenticated
  on control_plane.approvals for update
  to authenticated
  using (
    requested_by = control_plane.current_control_user_id()
    or approver_user_id = control_plane.current_control_user_id()
    or approver_user_id is null
  )
  with check (true);

-- health
create policy health_select_authenticated
  on control_plane.health for select
  to authenticated
  using (true);

create policy health_upsert_authenticated
  on control_plane.health for insert
  to authenticated
  with check (true);

create policy health_update_authenticated
  on control_plane.health for update
  to authenticated
  using (true)
  with check (true);

-- audit: append-only for authenticated
create policy audit_select_authenticated
  on control_plane.audit for select
  to authenticated
  using (true);

create policy audit_insert_authenticated
  on control_plane.audit for insert
  to authenticated
  with check (true);
