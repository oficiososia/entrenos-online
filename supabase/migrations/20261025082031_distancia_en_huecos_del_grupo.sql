-- =============================================================================
-- LA DISTANCIA PEDIDA EN LOS HUECOS DEL GRUPO — `group_plan_slots.distancia_pedida_m`
-- =============================================================================
--
-- Análoga a `duracion_pedida_s` (20261016200000). Las asignaciones del atleta
-- guardan su distancia planificada (`workout_assignments.planned_distance_m`,
-- p. ej. lo que se importa de TrainingPeaks), pero el hueco del grupo no tenía
-- dónde: los huecos de TP del grupo (Adarraga, 22-oct) perdían sus metros y a
-- cada atleta le llegaba la sesión sin distancia.
--
-- Esta migración añade `distancia_pedida_m numeric` (null = no la dijo; > 0).
-- «Aplicar» la copia a `planned_distance_m` de la fila de cada atleta (salvo
-- donde el entrenador cambió algo a mano); «Poner hueco», «Duplicar» del grupo
-- y la importación de TP la conservan. La RLS NO cambia (la política de
-- `group_plan_slots` no mira columnas).
--
-- Idempotente. Aditiva. Reversible:
--   alter table public.group_plan_slots drop column distancia_pedida_m;
-- =============================================================================

alter table public.group_plan_slots
  add column if not exists distancia_pedida_m numeric
  check (distancia_pedida_m is null or distancia_pedida_m > 0);

comment on column public.group_plan_slots.distancia_pedida_m is
  'Distancia que el entrenador pidió para la sesión (m); null = no la dijo. «Aplicar» la lleva a workout_assignments.planned_distance_m de cada atleta (25-oct-2026).';
