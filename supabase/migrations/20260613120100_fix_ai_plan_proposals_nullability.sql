-- Phase C fix: make mesocycle_id, periodization_id, and quality_score nullable
-- in ai_plan_proposals.
--
-- Rationale:
--   mesocycle_id   — macro proposals have no mesocycle at creation time; meso
--                    proposals supply it correctly.
--   periodization_id — macro proposals obtain the periodization_id AFTER the
--                      orchestrate_macro_commit RPC runs (which happens
--                      immediately after INSERT). An UPDATE fills it in. Until
--                      that UPDATE completes the column must be nullable.
--   quality_score  — meso proposals are not scored by the plan-quality scorer
--                    (it is designed for macro). NULL means "not scored", which
--                    is a valid state for a pending proposal.

alter table public.ai_plan_proposals
  alter column mesocycle_id      drop not null,
  alter column periodization_id  drop not null,
  alter column quality_score     drop not null;
