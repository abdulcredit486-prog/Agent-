-- Add "held" approval status for admin pause before next stage.
-- Pipeline advancement is handled in decide-approval Edge Function.

alter type control_plane.approval_status add value if not exists 'held';
