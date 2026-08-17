-- Migration: workout_assignments.is_manual_override
--
-- WHY: `isEngineSeededAssignment` (lib/periodization/assign-catalog-workouts.ts)
-- decide si "Rellenar foto"/"Regenerar" puede borrar y recrear una fila de
-- `workout_assignments`. Hasta hoy usaba `planned_tss is null` como proxy de
-- AUTORÍA -- un accidente histórico: esa columna nació (migración
-- 20260611130000_add_planned_tss_to_assignments.sql) como un campo de CARGA
-- ("TSS planificado por el orquestador IA D4.3 al asignar el workout"), no de
-- PROCEDENCIA. El commit que la reutilizó como firma de propiedad seis semanas
-- después (c8ada2b, "fix(periodizacion): rellenar la foto ya no borra el
-- trabajo del coach ni de la IA") ya documentaba el límite por escrito: "sin
-- una columna de PROCEDENCIA en workout_assignments, las filas de
-- orchestrate_micro_commit... siguen siendo indistinguibles" del motor.
--
-- `workout_assignments` era la ÚNICA tabla de la familia "foto" sin su
-- `is_manual_override` -- sus tres hermanas ya lo tienen, mismo tipo/default/
-- contrato:
--   - microcycle_zone_targets        (20260603150000_training_methodologies.sql)
--   - microcycle_plan_volume         (20260701150000_plan_volume_manual_override.sql)
--   - microcycle_zone_distribution   (20260809120000_zone_distribution_manual_override.sql)
--
-- CUTOVER: cambio de comportamiento CERO. El backfill de abajo reproduce
-- EXACTAMENTE la clasificación que `isEngineSeededAssignment` hace HOY con
-- sus 8 condiciones -- is_manual_override pasa a true en cada fila donde esa
-- función devolvería `false` (NO es del motor). Verificado a mano contra
-- información_schema antes de aplicar esta migración: de 584 filas, 151
-- deberían quedar true (100% coincide con planned_tss is null en el dataset
-- de hoy) y 433 false.
--
-- REGLA NO NEGOCIABLE (riesgo asimétrico): ante cualquier ambigüedad, la fila
-- se backfillea PROTEGIDA (true). Que el motor no regenere algo regenerable
-- es una molestia; que borre algo que el coach movió, aceptó, duplicó o
-- clonó destruye su trabajo. Por eso el backfill de abajo es un OR de las 8
-- condiciones (cualquiera que dispare protege), nunca un AND.
--
-- A partir de este commit `isEngineSeededAssignment` lee también esta
-- columna (además de las 8 condiciones de siempre, que se MANTIENEN a
-- propósito -- ver el docblock de la función para el porqué de conservar
-- `planned_tss is null` como red de seguridad adicional). Cada escritor de
-- `workout_assignments` la marca explícitamente desde ahora:
--   true  -- assignWorkout / assignSession / moveAssignment
--           (app/(app)/periodization/actions.ts), acceptAsCustom
--           (app/(app)/chat/proposals-actions.ts), assignStrengthSessions
--           (lib/periodization/assign-strength-sessions.ts),
--           buildDuplicatedAssignmentRows (lib/periodization/duplicate-week.ts),
--           buildClonedAssignmentRows (lib/periodization/clone-periodization.ts),
--           orchestrate_micro_commit (RPC -- ver la migración hermana
--           20260810110100_patch_micro_commit_manual_override.sql).
--   false -- assignCatalogWorkouts, el motor (lib/periodization/
--           assign-catalog-workouts.ts) -- único sembrador que debe seguir
--           siendo regenerable.
alter table public.workout_assignments
  add column if not exists is_manual_override boolean not null default false;

comment on column public.workout_assignments.is_manual_override is
  'true cuando la fila es autoría directa del coach o una propuesta de IA que el coach ACEPTÓ explícitamente (asignada a mano, arrastrada, duplicada, clonada, o comprometida vía orchestrate_micro_commit). El motor (assignCatalogWorkouts) siempre escribe false y nunca borra/reescribe una fila con is_manual_override=true -- ver isEngineSeededAssignment en lib/periodization/assign-catalog-workouts.ts. Backfill inicial (esta migración) EXACTAMENTE equivalente a NOT isEngineSeededAssignment(fila) sobre el predicado de 8 condiciones vigente hasta hoy -- cambio de comportamiento cero en el cutover.';

-- Backfill: reproduce el predicado de 8 condiciones de isEngineSeededAssignment
-- (assign-catalog-workouts.ts), invertido -- true en TODA fila que esa
-- función clasificaría como "NO es del motor". Deliberadamente NO filtra por
-- `status`: la función tampoco lo hace (es un predicado de PROPIEDAD, no de
-- ALCANCE) -- el filtro por status='planned' vive una capa arriba, en el
-- caller (loadPlannedAssignments), y es ortogonal a esto.
update public.workout_assignments
set is_manual_override = true
where
  workout_id is null
  or session_id is not null
  or scheduled_time is not null
  or override_warmup_session_id is not null
  or override_cooldown_session_id is not null
  or (custom_description is not null and custom_description not like '⚙ GENERADO:%')
  or (generated_status is not null and generated_status <> 'pending')
  or planned_tss is null;
