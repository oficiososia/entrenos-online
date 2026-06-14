-- Fix: microcycle_zone_targets.zone_code stuck at the legacy 5-zone model.
--
-- The canonical zone model is Z1–Z8 (see public.zones and
-- methodology_zone_templates, whose check was already widened to Z1–Z8).
-- microcycle_zone_targets was left at Z1–Z5, so seeding it from the templates
-- (which now contain Z6/Z7/Z8 rows) violates the check constraint:
--
--   - orchestrate_macro_materialize() inserts inside a single plpgsql
--     transaction with no exception handling → the violation aborts the whole
--     RPC → accepting a macro proposal fails (surfaced in prod as a generic
--     "Server Components render" error).
--   - createPeriodization() (dialog path) catches the insert error as
--     non-fatal → no crash, but the periodization silently ends up with ZERO
--     zone targets.
--
-- Widen microcycle_zone_targets.zone_code to the canonical Z1–Z8 set so the
-- consumer table tracks methodology_zone_templates. Strictly additive: no
-- existing Z1–Z5 row can violate the wider constraint.

alter table public.microcycle_zone_targets
  drop constraint if exists microcycle_zone_targets_zone_code_check;

alter table public.microcycle_zone_targets
  add constraint microcycle_zone_targets_zone_code_check
  check (zone_code = any (array['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8']));

comment on constraint microcycle_zone_targets_zone_code_check
  on public.microcycle_zone_targets is
  'Canonical zone model is Z1–Z8 (see public.zones). Keep in sync with methodology_zone_templates.zone_code.';
