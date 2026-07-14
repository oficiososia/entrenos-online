-- Override de duración PLANEADA por asignación — cablea longSessionTargets
-- (seed-plan-volume-core.ts, resolveLongSessionDuration en discipline-volume.ts)
-- hasta el entreno REAL asignado (workout_assignments), sin escribir en
-- workout_blocks.target_duration_seconds (contenido de catálogo compartido
-- entre atletas/niveles — mutarlo por atleta lo rompería para todos).
--
-- Root cause (veredicto de realismo it13): la duración del rodaje/salida larga
-- salía SIEMPRE de workout_blocks.target_duration_seconds, indexada al NIVEL
-- del atleta (p.ej. "Ciclismo largo N6" = 208 min), no a la DISTANCIA del
-- objetivo → un maratoniano y un Ironman con el mismo nivel recibían el MISMO
-- largo tope durante toda la preparación (maratón 1h37, IM bici 3h28, planos).
--
-- Mirrors planned_tss (20260611130000_add_planned_tss_to_assignments.sql):
-- misma idea (override por asignación de un valor que por defecto viene del
-- catálogo), misma tabla, mismo patrón nullable.
alter table public.workout_assignments
  add column if not exists planned_duration_s integer
  check (planned_duration_s is null or planned_duration_s > 0);

comment on column public.workout_assignments.planned_duration_s is
  'Override de duración PLANEADA (segundos) para esta asignación. NULL = usa el default del catálogo (workout_blocks.target_duration_seconds vía workout_id), sin cambios. Escrito SOLO para la sesión LARGA (isLong, una por disciplina-larga y semana — build-week-schedule.ts) por assignCatalogWorkouts, con el target de resolveLongSessionDuration (discipline-volume.ts) que seedPlanVolumeCore computa escalado a la DISTANCIA del objetivo — así el rodaje/salida larga crece con la carrera (maratón > 10k, IM > olímpico) en vez de quedar plano al nivel del catálogo (veredicto de realismo it13).';
