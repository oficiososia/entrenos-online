-- ROLLBACK de referencia para
-- supabase/migrations/20260812160000_delete_bloque_634_natacion_tres_partes.sql
-- NO SE APLICA AUTOMÁTICAMENTE. Guardado solo como registro del estado
-- previo, por si hace falta deshacer el borrado del bloque 634. Ejecutar
-- manualmente y EN ORDEN si hace falta (el INSERT de workout_blocks tiene
-- que ir antes que los 3 de workouts, porque workouts.block_id ->
-- workout_blocks.id).
--
-- Snapshot tomado 2026-08-12 antes de aplicar el borrado, contra Supabase
-- nlxoxzvtykvjuzbwkubs. Todos los literales de este archivo se generaron
-- con format('%L', ...) contra las filas REALES (no se transcribieron a
-- mano), para no arriesgar un error de escapado en las comillas de la
-- notación ("4x8' Z4 r=2'", "8x30\" Z6 r=45\"").
--
-- Verificado antes del borrado: CERO filas colgando de este bloque o de
-- sus 3 workouts en las 9 tablas con FK relevante (workout_assignments,
-- ai_workout_proposals, session_segments, workout_tag_assignments,
-- workout_variations, mesocycles, athlete_goal_events,
-- ai_assignment_decisions x2, workout_families, workouts.parent_workout_id).
-- Este rollback restaura el bloque y sus 3 workouts a su estado exacto;
-- no hay nada más que reconectar.

-- ============================================================
-- 1) Re-inserta el bloque 634 (natación · Z4 · desarrollo_generico · N10).
-- ============================================================
insert into workout_blocks (id, discipline_id, zone_id, objective_id, level_id, target_duration_seconds, target_volume_meters, notes, structure, progression_rules, owner_user_id, progression_proposal_source, progression_rules_accepted_at, default_warmup_session_id, default_cooldown_session_id, estimated_tss, name, zone_volume_seconds, zone_volume_meters, family_id, level_locked, derived_from_canonical_at, progression_mechanic, hardness_span, progression_semantics, swim_role) values ('634', '1', '10', '5', '10', '2400', NULL, 'Series de umbral con activación Z6', '{"steps": [{"reps": 4, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z4"}, "duration_s": 480}, {"type": "rest", "duration_s": 120}]}], "version": 1}'::jsonb, NULL, '9388b85d-83e4-49c9-8627-af64c789cb37', NULL, NULL, '6d918005-6129-440c-a8ca-fdf2435e42de', NULL, NULL, 'Z4 · desarrollo_generico · N10', NULL, NULL, NULL, 'f', NULL, 'mixta', '0.585', NULL, NULL);

-- ============================================================
-- 2) Re-inserta los 3 workouts (peldaños) del bloque 634, en orden de id.
--    variation_index=1 = parte principal (Z4, umbral); 2 = activación Z6;
--    3 = continuo Z1.
-- ============================================================
insert into workouts (id, block_id, variation_index, description, created_at, structure, structure_status, peldano_locked, parent_workout_id, source, measure_unit, zone_amount, recovery_amount, longest_bout, pieces, density, continuity, hardness, metrics_computed_at, execution_notes) values ('3663', '634', '1', '4x8'' Z4 r=2''', '2026-08-11 06:47:06.154508+00', '{"steps": [{"reps": 4, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z4"}, "duration_s": 480}, {"type": "rest", "duration_s": 120}]}], "version": 1}'::jsonb, 'parsed', 'f', NULL, NULL, 's', '1920', '480', '480', '4', '0.8', '0.25', '0.415', '2026-08-11 06:53:44.399+00', NULL);
insert into workouts (id, block_id, variation_index, description, created_at, structure, structure_status, peldano_locked, parent_workout_id, source, measure_unit, zone_amount, recovery_amount, longest_bout, pieces, density, continuity, hardness, metrics_computed_at, execution_notes) values ('3664', '634', '2', '8x30" Z6 r=45"', '2026-08-11 06:47:06.37832+00', '{"steps": [{"reps": 8, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z6"}, "duration_s": 30}, {"type": "rest", "duration_s": 45}]}], "version": 1}'::jsonb, 'parsed', 'f', NULL, NULL, 's', '240', '360', '30', '8', '0.4', '0.125', '0.2075', '2026-08-11 06:53:44.618+00', NULL);
insert into workouts (id, block_id, variation_index, description, created_at, structure, structure_status, peldano_locked, parent_workout_id, source, measure_unit, zone_amount, recovery_amount, longest_bout, pieces, density, continuity, hardness, metrics_computed_at, execution_notes) values ('3665', '634', '3', '2000Z1', '2026-08-11 06:47:06.607966+00', '{"steps": [{"type": "interval", "target": {"zone": "Z1"}, "distance_m": 2000}], "version": 1}'::jsonb, 'parsed', 'f', NULL, NULL, 'm', '2000', '0', '2000', '1', '1', '1', '1', '2026-08-11 06:47:04.77+00', NULL);

-- Tras este rollback, el bloque 634 vuelve exactamente al estado previo al
-- borrado: 3 workouts (vi=1 #3663, vi=2 #3664, vi=3 #3665), family_id NULL,
-- name/notes con el mismo contenido. Vuelve a aparecer en el recuento de
-- bloques sin familia (115 en vez de 114) y en la coordenada natación · Z4 ·
-- desarrollo_generico como "aparte" (no forma una escalera de 10 niveles).
