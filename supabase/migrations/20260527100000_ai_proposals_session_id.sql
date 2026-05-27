-- G5: Allow ai_workout_proposals to reference a workout_sessions row.
--
-- Before this migration, a proposal always pointed to a single `workout_id`.
-- The IA can now propose full composed sessions (warmup + main + cooldown);
-- those sessions live in `workout_sessions` and are referenced via
-- `session_id`. Exactly one of (workout_id, session_id) must be present.

alter table public.ai_workout_proposals
  add column if not exists session_id uuid references public.workout_sessions(id) on delete set null;

-- workout_id must become nullable so a proposal can carry just a session.
alter table public.ai_workout_proposals
  alter column workout_id drop not null;

-- XOR-style check: at least one target must be present.
alter table public.ai_workout_proposals
  drop constraint if exists ai_proposals_target_present;
alter table public.ai_workout_proposals
  add constraint ai_proposals_target_present
  check (workout_id is not null or session_id is not null);

create index if not exists ai_proposals_session_idx
  on public.ai_workout_proposals(session_id)
  where session_id is not null;
