-- BMAD Control Plane — seed four BMAD roles + sample health rows.
-- Safe to re-run: uses fixed UUIDs and ON CONFLICT DO NOTHING.
-- Apply AFTER migrations. Does not create Auth logins; link auth_user_id later.

insert into control_plane.users (
  id,
  email,
  display_name,
  kind,
  primary_role,
  agent_handle
) values
  (
    '11111111-1111-1111-1111-111111111101',
    'po@example.com',
    'Product Owner',
    'human',
    'po',
    null
  ),
  (
    '11111111-1111-1111-1111-111111111102',
    'ba@example.com',
    'Business Analyst',
    'human',
    'ba',
    null
  ),
  (
    '11111111-1111-1111-1111-111111111103',
    'developer@example.com',
    'Developer',
    'human',
    'developer',
    null
  ),
  (
    '11111111-1111-1111-1111-111111111104',
    'tester@example.com',
    'Tester',
    'human',
    'tester',
    null
  ),
  (
    '22222222-2222-2222-2222-222222222201',
    null,
    'Agent PO',
    'agent',
    'po',
    'po'
  ),
  (
    '22222222-2222-2222-2222-222222222202',
    null,
    'Agent BA',
    'agent',
    'ba',
    'ba'
  ),
  (
    '22222222-2222-2222-2222-222222222203',
    null,
    'Agent Developer',
    'agent',
    'developer',
    'developer'
  ),
  (
    '22222222-2222-2222-2222-222222222204',
    null,
    'Agent Tester',
    'agent',
    'tester',
    'tester'
  )
on conflict (id) do nothing;

insert into control_plane.laptops (id, user_id, hostname, label, last_seen_at)
values
  (
    '33333333-3333-3333-3333-333333333301',
    '11111111-1111-1111-1111-111111111101',
    'po-laptop',
    'PO machine',
    now()
  ),
  (
    '33333333-3333-3333-3333-333333333302',
    '11111111-1111-1111-1111-111111111102',
    'ba-laptop',
    'BA machine',
    now()
  ),
  (
    '33333333-3333-3333-3333-333333333303',
    '11111111-1111-1111-1111-111111111103',
    'dev-laptop',
    'Developer machine',
    now()
  ),
  (
    '33333333-3333-3333-3333-333333333304',
    '11111111-1111-1111-1111-111111111104',
    'tester-laptop',
    'Tester machine',
    now()
  )
on conflict (id) do nothing;

insert into control_plane.health (subject_type, subject_id, status, detail)
values
  ('service', 'postgrest', 'ok', '{"note": "seed"}'::jsonb),
  ('service', 'edge-functions', 'ok', '{"note": "seed"}'::jsonb),
  ('service', 'admin-dashboard', 'ok', '{"note": "seed"}'::jsonb),
  ('service', 'ai-crew-sync', 'ok', '{"note": "seed"}'::jsonb)
on conflict (subject_type, subject_id) do nothing;

insert into control_plane.audit (
  actor_handle,
  action,
  resource_type,
  resource_id,
  payload
) values (
  'system',
  'seed.applied',
  'control_plane',
  'seed.sql',
  '{"roles": ["po", "ba", "developer", "tester"], "hosting": "supabase-only", "schema": "control_plane"}'::jsonb
);
