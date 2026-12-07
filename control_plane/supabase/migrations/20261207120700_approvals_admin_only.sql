-- Approvals may only be *decided* via Edge Function decide-approval (service role).
-- Authenticated clients can read; they cannot flip status to approved/rejected/held.

drop policy if exists approvals_update_authenticated on control_plane.approvals;
drop policy if exists approvals_insert_authenticated on control_plane.approvals;

-- Humans/agents may request a pending gate only (never insert already-approved).
create policy approvals_insert_pending_authenticated
  on control_plane.approvals for insert
  to authenticated
  with check (
    status = 'pending'
    and requested_by = control_plane.current_control_user_id()
  );

-- No UPDATE policy for authenticated → PostgREST users cannot auto-approve.
-- decide-approval uses service role and bypasses RLS.
