-- =============================================================================
-- SUBIDA POR SEMANA DE CARGA DEL PLAN: periodizations.load_ramp_per_week (SIN APLICAR)
-- =============================================================================
--
-- Lo pidió el entrenador el 26-oct-2026: «sube la rampa, y que pueda ser
-- configurable cómo de rápido queremos subir». El motor sube cada semana de
-- carga de un ciclo un porcentaje sobre la anterior
-- (lib/periodization/rampa-del-ciclo.ts): por defecto el suyo, medido en sus
-- planes de TrainingPeaks (mediana +4 % por semana de carga; suave 2 %,
-- rápida 6,5 %: su P25 y su P75).
--
-- Esta columna guarda el AJUSTE del entrenador para UN plan (el control
-- «Subida» de la barra del mapa de temporada). NULL = la suya (0,04). El plan
-- de un atleta que viene del plan de su grupo (`group_plan_id`) y no tiene
-- ajuste propio usa el del grupo. El CHECK es el suelo y el techo de
-- `subidaPorSemana` (0 a 0,15).
--
-- Sin esta migración el código sigue funcionando: la lectura
-- (`leerSubidasDePlanes`, lib/periodization/subida-del-plan-queries.ts)
-- detecta el 42703 y usa la suya, y la escritura guarda todo lo demás del
-- mapa y avisa «falta aplicar un cambio» (`MENSAJE_SUBIDA_PENDIENTE`).
--
-- Aditiva: ninguna función de la base lee ni escribe esta columna.
--
-- Reversible:
--   alter table public.periodizations drop constraint if exists periodizations_load_ramp_per_week_check;
--   alter table public.periodizations drop column if exists load_ramp_per_week;
-- =============================================================================

alter table public.periodizations
  add column if not exists load_ramp_per_week numeric null;

alter table public.periodizations drop constraint if exists periodizations_load_ramp_per_week_check;

alter table public.periodizations
  add constraint periodizations_load_ramp_per_week_check check (
    load_ramp_per_week is null
    or (load_ramp_per_week >= 0 and load_ramp_per_week <= 0.15)
  );

comment on column public.periodizations.load_ramp_per_week is
  'Subida de las horas de una semana de carga a la siguiente dentro de un ciclo, que ajustó el entrenador para este plan (26-oct-2026), entre 0 y 0,15. NULL = la suya, medida en sus planes (0,04; lib/periodization/rampa-del-ciclo.ts). El plan de un atleta sin ajuste propio usa el de su plan de grupo (group_plan_id).';
