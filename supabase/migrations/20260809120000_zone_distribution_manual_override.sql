-- Migration: microcycle_zone_distribution.is_manual_override
--
-- WHY: la foto ya distinguia "valor del motor" vs "editado a mano" en sus DOS
-- tablas hermanas — microcycle_zone_targets (el % de zona, migracion
-- 20260603150000_training_methodologies.sql) y microcycle_plan_volume (las
-- horas, migracion 20260701150000_plan_volume_manual_override.sql). La tercera,
-- microcycle_zone_distribution (las SESIONES por zona x disciplina, el popover
-- de la celda de la foto), no tenia marca equivalente. Consecuencia real:
-- `fillFotoGridCore` en modo "overwrite" ("Regenerar") hacia
-- `delete().in("microcycle_id", …)` INCONDICIONAL sobre esta tabla y borraba EN
-- SILENCIO las sesiones que el entrenador habia escrito a mano.
--
-- Comportamiento tras esta migracion (identico al de las hermanas):
--   - upsertZoneDistribution (edicion inline del coach en el popover de la
--     celda) marca is_manual_override = true.
--   - fillFotoGridCore en modo overwrite NI BORRA NI REESCRIBE las filas con
--     is_manual_override = true; el resto de la rejilla se recalcula igual que
--     siempre. En modo fill-empty no cambia nada (esas semanas no tienen filas).
--   - El valor por defecto es false: todo lo que siembra el motor
--     (fillFotoGridCore) nunca se marca como override.
--
-- Tipo/default calcados de microcycle_plan_volume.is_manual_override:
-- boolean not null default false. Tampoco lleva indice propio, por el mismo
-- motivo que alli: las consultas siempre filtran primero por microcycle_id
-- (que ya tiene indice) y el booleano solo acota dentro de la semana.

alter table public.microcycle_zone_distribution
  add column if not exists is_manual_override boolean not null default false;

comment on column public.microcycle_zone_distribution.is_manual_override is
  'true cuando el coach edito estas sesiones a mano (upsertZoneDistribution); '
  'el motor (fillFotoGridCore) nunca borra ni reescribe filas con '
  'is_manual_override=true, ni siquiera en modo overwrite ("Regenerar").';
