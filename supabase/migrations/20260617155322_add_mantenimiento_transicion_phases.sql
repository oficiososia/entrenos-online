-- Migration: add_mantenimiento_transicion_phases
-- Adds 'transicion' (id=5) and 'mantenimiento' (id=6) to training_phases.
--
-- Context: These two phases support the Fase 1 detraining/offseason logic
-- introduced in the D4.3 periodization engine:
--   - transicion (id=5): post-A-race recovery block (4–6 weeks low intensity)
--   - mantenimiento (id=6): offseason holding block when CTL_obj < CTL_act * 0.95
--
-- The DB already had these rows when this file was reconstructed (the original
-- migration was applied remotely but the local .sql file was missing).
-- Using ON CONFLICT DO NOTHING makes this idempotent — safe to re-run.
-- Existing ids/order_index will NOT be overwritten if they already exist.

INSERT INTO training_phases (id, code, name, color_hex, order_index)
VALUES
  (5, 'transicion',    'Transición',    '#A78BFA', 5),
  (6, 'mantenimiento', 'Mantenimiento', '#64748B', 6)
ON CONFLICT (id) DO NOTHING;
