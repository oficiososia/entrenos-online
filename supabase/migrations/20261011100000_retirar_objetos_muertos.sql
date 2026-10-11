-- =============================================================================
-- Lote 5 (BD) · 1/5 — Retirada de objetos muertos (sin datos que conservar)
-- =============================================================================
--
-- QUÉ
--   1. Tabla  public._migrate_7c_backup                         (41 filas, VOLCADAS antes)
--   2. Columnas 100% NULL de 20260827153137_level_volume_entre_niveles:
--        workout_blocks.level_volume_work_rel
--        workout_blocks.level_volume_rest_component
--        workout_blocks.level_volume_score
--        workouts.level_volume_avg_rest_seconds
--        workouts.level_volume_rest_gap_count
--      (sus 3 CHECK `between 0 and 1` caen con ellas)
--   3. Funciones sin llamador:
--        auto_tag_all_blocks()
--        filter_workouts_grouped(text,text[],text[],text[],integer[],text,integer,text[])
--        workout_block_variation_count(integer)
--        strava_upsert_activity_details(...) — SOLO el overload legado de 11 args
--          (sin p_laps). El de 12 args, que es el que llama la app del atleta,
--          se queda.
--
-- POR QUÉ
--   Censo de la BD del 2026-10-11 (lote 5 de la limpieza), revalidado ese mismo
--   día contra la base y contra el código actual de LOS DOS repos que comparten
--   el proyecto (entrenos-online y entrenos-atleta).
--
-- PRUEBA DE NO-USO (2026-10-11, `git grep` en ambos repos, sin supabase/migrations)
--   _migrate_7c_backup ........ solo lib/database.types.ts (ambos) y docs/. 0 FKs
--                               entrantes, 0 policies, 0 funciones/vistas que la lean.
--                               Último created_at 2026-06-08.
--   level_volume_* (5) ........ solo lib/database.types.ts (ambos). 0 funciones,
--                               0 vistas, 0 índices. count(col)=0 en las cinco
--                               (workout_blocks 502 filas, workouts 3416).
--                               lib/workouts/level-volume.ts calcula la medida EN
--                               MEMORIA y nunca la persiste: nadie escribe estas
--                               columnas desde que se crearon.
--   auto_tag_all_blocks ....... 0 refs en código (solo docs/bd/), no está en
--                               NINGUNA migración (se creó fuera del registro), 0
--                               funciones/policies que la llamen. Ejecutable por anon.
--   filter_workouts_grouped ... solo un COMENTARIO en lib/periodization/queries.ts:1602
--                               (la llamada real de ese bloque es a
--                               get_blocks_with_all_tags). 0 en entrenos-atleta.
--   workout_block_variation_count  0 refs en código, policies, funciones ni vistas.
--   strava_upsert_activity_details (11 args)
--                               entrenos-atleta/lib/strava/detail.ts:167 pasa
--                               SIEMPRE p_laps → resuelve el overload de 12. No hay
--                               otro llamador en ninguno de los dos repos.
--
-- COPIA DE SEGURIDAD
--   C:\Users\migue\Desktop\entrenos-archivo\2026-10-11-bd-tablas-retiradas\
--     _migrate_7c_backup.json       (41 filas; suma de control comprobada contra la base)
--     _migrate_7c_backup.ddl.sql    (DDL + receta de restauración)
--     funciones_retiradas.sql       (cuerpo exacto de las funciones que se borran aquí)
--
-- CÓMO REVERTIR
--   - Tabla: ejecutar _migrate_7c_backup.ddl.sql y su receta de restauración.
--   - Columnas: re-ejecutar el bloque `alter table ... add column` de
--     supabase/migrations/20260827153137_level_volume_entre_niveles.sql (vuelven
--     vacías, que es como estaban).
--   - Funciones: ejecutar funciones_retiradas.sql de la carpeta de archivo, y
--     restaurar sus GRANT (las cuatro eran ejecutables por anon y authenticated).
--
-- DESPUÉS DE APLICAR
--   Regenerar lib/database.types.ts en AMBOS repos (desaparecen la tabla, las
--   columnas y las funciones de los tipos).
-- =============================================================================

begin;

-- 1. Tabla de backup de la migración 7c (junio)
drop table if exists public._migrate_7c_backup;

-- 2. Columnas level_volume_* (derivadas que nadie persiste)
alter table public.workout_blocks
  drop column if exists level_volume_work_rel,
  drop column if exists level_volume_rest_component,
  drop column if exists level_volume_score;

alter table public.workouts
  drop column if exists level_volume_avg_rest_seconds,
  drop column if exists level_volume_rest_gap_count;

-- 3. Funciones sin llamador
drop function if exists public.auto_tag_all_blocks();
drop function if exists public.filter_workouts_grouped(text, text[], text[], text[], integer[], text, integer, text[]);
drop function if exists public.workout_block_variation_count(integer);
drop function if exists public.strava_upsert_activity_details(
  bigint, text, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb
);

commit;
