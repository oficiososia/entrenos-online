-- ROLLBACK de referencia para
-- 20260812120000_fix_swim_z3_desarrollo_activar_rest_send_offs.sql
-- NO SE APLICA AUTOMÁTICAMENTE. Guardado solo como registro del estado
-- previo, por si hace falta deshacer la corrección de salidas. Ejecutar
-- manualmente y EN ORDEN si hace falta (el orden importa: el INSERT de los
-- peldaños vi=2 tiene que ir antes de reapuntarles la asignación, por la FK
-- workout_assignments_workout_id_fkey).
--
-- Snapshot tomado 2026-08-12 antes de aplicar la corrección, contra Supabase
-- nlxoxzvtykvjuzbwkubs. Todos los literales de este archivo se generaron con
-- quote_literal(...) contra las filas REALES (no se transcribieron a mano),
-- para no arriesgar un error de escapado en las comillas de la notación
-- (`c/2'30"` etc.).

-- ============================================================
-- 1) Re-inserta los 9 peldaños vi=2 (duplicados exactos de vi=1, retirados
--    por el PASO 2 de la migración) con su id/contenido original.
-- ============================================================
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2689, 524, 2, '6x100Z3 c/2''', '{"steps": [{"reps": 6, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 120}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2691, 525, 2, '7x100Z3 c/1''50"', '{"steps": [{"reps": 7, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 110}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2693, 526, 2, '9x100Z3 c/1''40"', '{"steps": [{"reps": 9, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 100}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2695, 527, 2, '10x100Z3 c/1''35"', '{"steps": [{"reps": 10, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 95}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2697, 528, 2, '10x100Z3 c/1''30"', '{"steps": [{"reps": 10, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 90}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2699, 529, 2, '11x100Z3 c/1''20"', '{"steps": [{"reps": 11, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 80}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2701, 530, 2, '12x100Z3 c/1''15"', '{"steps": [{"reps": 12, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 75}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2703, 531, 2, '13x100Z3 c/1''10"', '{"steps": [{"reps": 13, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 70}]}], "version": 1}'::jsonb, 'parsed', false, null);
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2705, 532, 2, '14x100Z3 c/1''5"', '{"steps": [{"reps": 14, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 65}]}], "version": 1}'::jsonb, 'parsed', false, null);

-- ============================================================
-- 2) Reapunta la asignación del bloque 530 de vuelta a su vi=2 original
--    (#2701). El PASO 1 de la migración la había movido a #2700.
-- ============================================================
update workout_assignments
set workout_id = 2701
where id = 'dfa07945-977b-4335-8e30-ca96e5834112';

-- ============================================================
-- 3) Restaura la descripción/estructura/procedencia ORIGINAL (rota) de los
--    9 peldaños vi=1 que la migración corrigió.
-- ============================================================
update workouts set description = '6x100Z3 c/2''', structure = '{"steps": [{"reps": 6, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 120}]}], "version": 1}'::jsonb, source = null where id = 2688;
update workouts set description = '7x100Z3 c/1''50"', structure = '{"steps": [{"reps": 7, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 110}]}], "version": 1}'::jsonb, source = null where id = 2690;
update workouts set description = '9x100Z3 c/1''40"', structure = '{"steps": [{"reps": 9, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 100}]}], "version": 1}'::jsonb, source = null where id = 2692;
update workouts set description = '10x100Z3 c/1''35"', structure = '{"steps": [{"reps": 10, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 95}]}], "version": 1}'::jsonb, source = null where id = 2694;
update workouts set description = '10x100Z3 c/1''30"', structure = '{"steps": [{"reps": 10, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 90}]}], "version": 1}'::jsonb, source = null where id = 2696;
update workouts set description = '11x100Z3 c/1''20"', structure = '{"steps": [{"reps": 11, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 80}]}], "version": 1}'::jsonb, source = null where id = 2698;
update workouts set description = '12x100Z3 c/1''15"', structure = '{"steps": [{"reps": 12, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 75}]}], "version": 1}'::jsonb, source = null where id = 2700;
update workouts set description = '13x100Z3 c/1''10"', structure = '{"steps": [{"reps": 13, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 70}]}], "version": 1}'::jsonb, source = null where id = 2702;
update workouts set description = '14x100Z3 c/1''5"', structure = '{"steps": [{"reps": 14, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 65}]}], "version": 1}'::jsonb, source = null where id = 2704;

-- ============================================================
-- 4) Restaura workout_blocks.notes al texto original ("PARA REVISIÓN DEL
--    COACH... generado por scripts/backfill-swim-z3-levels.ts...").
-- ============================================================
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 2'' = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N1). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 524;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''50" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N2). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 525;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''40" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N4). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 526;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''35" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N5). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 527;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''30" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N6). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 528;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''20" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N7). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 529;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''15" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N8). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 530;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''10" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N9). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 531;
update workout_blocks set notes = 'PARA REVISIÓN DEL COACH — nivel generado por scripts/backfill-swim-z3-levels.ts. Derivado del canónico #512 (N3: 8x100Z3 c/1''45"). Dosis: nº de repes por la curva Z3 de defaultScalingRule anclada en N3. Send-off: 1''5" = el del ancla escalado por level_thresholds.z4_pace_seconds (N3 105s → N10). La familia NO tiene scaling_rule calibrada (Z3 no es tier medido): propagar desde aquí abortaría. Revisa dosis y send-off antes de calibrarla. El ancla describe sus peldaños solo como "crol" (sin notación): revisa también el original.' where id = 532;

-- Tras este rollback, la familia natación·Z3·desarrollo_activar vuelve
-- exactamente al estado previo a 20260812120000: 18 workouts en los bloques
-- 524-532 (2 por bloque, gemelos, source NULL), la asignación
-- dfa07945-977b-4335-8e30-ca96e5834112 de vuelta en workout_id=2701, y las
-- notes de los 9 bloques con el texto "PARA REVISIÓN DEL COACH" original.
