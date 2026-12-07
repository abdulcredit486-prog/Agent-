-- BMAD Control Plane — initial schema (isolated schema; does not touch AI-Crew-Sync public.tasks)

create extension if not exists "pgcrypto";

create schema if not exists control_plane;

comment on schema control_plane is
  'BMAD control-plane tables (assignments, approvals, health, audit). Isolated from AI-Crew-Sync public schema.';

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type control_plane.user_kind as enum ('human', 'agent');

create type control_plane.bmad_role as enum ('po', 'ba', 'developer', 'tester', 'admin');

create type control_plane.assignment_status as enum (
  'draft',
  'active',
  'completed',
  'cancelled'
);

create type control_plane.task_status as enum (
  'open',
  'claimed',
  'blocked',
  'done',
  'cancelled'
);

create type control_plane.approval_status as enum (
  'pending',
  'approved',
  'rejected'
);

create type control_plane.health_subject_type as enum (
  'agent',
  'service',
  'laptop'
);

create type control_plane.health_status as enum (
  'ok',
  'degraded',
  'down'
);

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------

create table control_plane.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  display_name text not null,
  kind control_plane.user_kind not null default 'human',
  primary_role control_plane.bmad_role,
  auth_user_id uuid unique,
  agent_handle text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_human_or_agent check (
    (kind = 'human' and agent_handle is null)
    or (kind = 'agent' and agent_handle is not null)
  )
);

create index users_auth_user_id_idx on control_plane.users (auth_user_id);
create index users_primary_role_idx on control_plane.users (primary_role);

-- ---------------------------------------------------------------------------
-- laptops
-- ---------------------------------------------------------------------------

create table control_plane.laptops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references control_plane.users (id) on delete cascade,
  hostname text not null,
  label text,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, hostname)
);

create index laptops_user_id_idx on control_plane.laptops (user_id);

-- ---------------------------------------------------------------------------
-- sessions (Cursor windows)
-- ---------------------------------------------------------------------------

create table control_plane.sessions (
  id uuid primary key default gen_random_uuid(),
  laptop_id uuid references control_plane.laptops (id) on delete set null,
  user_id uuid not null references control_plane.users (id) on delete cascade,
  agent_handle text,
  mcp_session_id text,
  role control_plane.bmad_role,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  last_heartbeat_at timestamptz
);

create index sessions_user_id_idx on control_plane.sessions (user_id);
create index sessions_laptop_id_idx on control_plane.sessions (laptop_id);
create index sessions_active_idx on control_plane.sessions (user_id)
  where ended_at is null;

-- ---------------------------------------------------------------------------
-- assignments
-- ---------------------------------------------------------------------------

create table control_plane.assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  assignee_user_id uuid references control_plane.users (id) on delete set null,
  role control_plane.bmad_role,
  status control_plane.assignment_status not null default 'draft',
  created_by uuid references control_plane.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignments_title_not_blank check (length(trim(title)) > 0)
);

create index assignments_assignee_idx on control_plane.assignments (assignee_user_id);
create index assignments_status_idx on control_plane.assignments (status);

-- ---------------------------------------------------------------------------
-- tasks (workflow work items) — NOT public.tasks (AI-Crew-Sync)
-- ---------------------------------------------------------------------------

create table control_plane.tasks (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid references control_plane.assignments (id) on delete set null,
  key text not null unique,
  title text not null,
  description text not null default '',
  status control_plane.task_status not null default 'open',
  claimed_by uuid references control_plane.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint tasks_title_not_blank check (length(trim(title)) > 0),
  constraint tasks_key_not_blank check (length(trim(key)) > 0)
);

create index tasks_assignment_id_idx on control_plane.tasks (assignment_id);
create index tasks_status_idx on control_plane.tasks (status);
create index tasks_claimed_by_idx on control_plane.tasks (claimed_by);

create table control_plane.task_dependencies (
  task_id uuid not null references control_plane.tasks (id) on delete cascade,
  depends_on_task_id uuid not null references control_plane.tasks (id) on delete cascade,
  primary key (task_id, depends_on_task_id),
  constraint task_dependencies_no_self check (task_id <> depends_on_task_id)
);

-- ---------------------------------------------------------------------------
-- approvals
-- ---------------------------------------------------------------------------

create table control_plane.approvals (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references control_plane.tasks (id) on delete cascade,
  assignment_id uuid references control_plane.assignments (id) on delete cascade,
  requested_by uuid references control_plane.users (id) on delete set null,
  approver_user_id uuid references control_plane.users (id) on delete set null,
  status control_plane.approval_status not null default 'pending',
  reason text not null default '',
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint approvals_has_subject check (
    task_id is not null or assignment_id is not null
  )
);

create index approvals_status_idx on control_plane.approvals (status);
create index approvals_task_id_idx on control_plane.approvals (task_id);

-- ---------------------------------------------------------------------------
-- health
-- ---------------------------------------------------------------------------

create table control_plane.health (
  id uuid primary key default gen_random_uuid(),
  subject_type control_plane.health_subject_type not null,
  subject_id text not null,
  status control_plane.health_status not null default 'ok',
  detail jsonb not null default '{}'::jsonb,
  reported_at timestamptz not null default now(),
  unique (subject_type, subject_id)
);

create index health_status_idx on control_plane.health (status);
create index health_reported_at_idx on control_plane.health (reported_at desc);

-- ---------------------------------------------------------------------------
-- audit
-- ---------------------------------------------------------------------------

create table control_plane.audit (
  id bigserial primary key,
  actor_user_id uuid references control_plane.users (id) on delete set null,
  actor_handle text,
  action text not null,
  resource_type text not null,
  resource_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint audit_action_not_blank check (length(trim(action)) > 0)
);

create index audit_created_at_idx on control_plane.audit (created_at desc);
create index audit_resource_idx on control_plane.audit (resource_type, resource_id);
create index audit_actor_user_id_idx on control_plane.audit (actor_user_id);

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------

create or replace function control_plane.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger users_set_updated_at
  before update on control_plane.users
  for each row execute function control_plane.set_updated_at();

create trigger laptops_set_updated_at
  before update on control_plane.laptops
  for each row execute function control_plane.set_updated_at();

create trigger assignments_set_updated_at
  before update on control_plane.assignments
  for each row execute function control_plane.set_updated_at();

create trigger tasks_set_updated_at
  before update on control_plane.tasks
  for each row execute function control_plane.set_updated_at();
