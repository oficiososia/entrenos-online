-- ROLLBACK de referencia para
-- 20260812130000_fix_swim_z3_desarrollo_activar_block_512.sql
-- NO SE APLICA AUTOMÁTICAMENTE. Guardado solo como registro del estado
-- previo, por si hace falta deshacer la corrección del bloque 512. Ejecutar
-- manualmente y EN ORDEN si hace falta (el orden importa: el INSERT del
-- peldaño vi=2 tiene que ir antes de que cualquier otra cosa pueda depender
-- de él, aunque en este caso no había ninguna FK colgando -- ver GUARDIA 3
-- de la migración).
--
-- Snapshot tomado 2026-08-12 antes de aplicar la corrección, contra Supabase
-- nlxoxzvtykvjuzbwkubs. Todos los literales de este archivo se generaron con
-- quote_literal(...) contra las filas REALES (no se transcribieron a mano),
-- para no arriesgar un error de escapado en las comillas de la notación
-- (`c/1'45"` etc.).

-- ============================================================
-- 1) Re-inserta el peldaño vi=2 (#2596, duplicado exacto de vi=1, retirado
--    por el PASO 1 de la migración) con su id/contenido original.
-- ============================================================
insert into workouts (id, block_id, variation_index, description, structure, structure_status, peldano_locked, source) values (2596, 512, 2, '8x100Z3 c/1''45"', '{"steps": [{"reps": 8, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 105}]}], "version": 1}'::jsonb, 'parsed', false, null);

-- ============================================================
-- 2) Restaura la descripción/estructura/procedencia ORIGINAL (rota) del
--    peldaño vi=1 (#2595) que la migración corrigió.
-- ============================================================
update workouts set description = '8x100Z3 c/1''45"', structure = '{"steps": [{"reps": 8, "type": "repeat", "children": [{"type": "interval", "target": {"zone": "Z3"}, "distance_m": 100, "send_off_s": 105}]}], "version": 1}'::jsonb, source = null where id = 2595;

-- ============================================================
-- 3) Restaura workout_blocks.notes al estado original (NULL -- el bloque
--    512 nunca tuvo el aviso "PARA REVISIÓN DEL COACH" de los 9 generados,
--    porque se leía como su bloque).
-- ============================================================
update workout_blocks set notes = null where id = 512;

-- Tras este rollback, el bloque 512 vuelve exactamente al estado previo a
-- 20260812130000: 2 workouts (#2595 vi=1, #2596 vi=2, gemelos, source
-- NULL, salida 1'45") y notes=NULL. La familia natación·Z3·desarrollo_
-- activar vuelve a tener 9 niveles corregidos y 1 (el 512) sin corregir.
