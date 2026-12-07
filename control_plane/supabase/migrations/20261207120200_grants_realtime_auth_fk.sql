-- BMAD Control Plane — grants, Realtime, Auth FK, expose schema for PostgREST

alter table control_plane.users
  drop constraint if exists users_auth_user_id_fkey;

alter table control_plane.users
  add constraint users_auth_user_id_fkey
  foreign key (auth_user_id)
  references auth.users (id)
  on delete set null;

grant usage on schema control_plane to anon, authenticated, service_role;

grant select on table
  control_plane.users,
  control_plane.laptops,
  control_plane.sessions,
  control_plane.assignments,
  control_plane.tasks,
  control_plane.task_dependencies,
  control_plane.approvals,
  control_plane.health,
  control_plane.audit
to authenticated;

grant insert, update on table
  control_plane.users,
  control_plane.laptops,
  control_plane.sessions,
  control_plane.assignments,
  control_plane.tasks,
  control_plane.task_dependencies,
  control_plane.approvals,
  control_plane.health
to authenticated;

grant insert on table control_plane.audit to authenticated;

grant all on all tables in schema control_plane to service_role;
grant usage, select on sequence control_plane.audit_id_seq to authenticated, service_role;

revoke all on all tables in schema control_plane from anon;

-- Realtime for SPA (Phase 4+)
alter publication supabase_realtime add table control_plane.assignments;
alter publication supabase_realtime add table control_plane.tasks;
alter publication supabase_realtime add table control_plane.approvals;
alter publication supabase_realtime add table control_plane.health;
alter publication supabase_realtime add table control_plane.sessions;

-- Ensure PostgREST can see the schema (service_role / dashboard also list exposed schemas).
-- Authenticator search path includes control_plane for this project.
notify pgrst, 'reload schema';
