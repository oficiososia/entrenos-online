-- La DISTANCIA PLANIFICADA de una sesión puesta al atleta (23-oct-2026).
--
-- El entrenador la pidió para el resumen de la semana del calendario (como
-- TrainingPeaks): los metros de nado y los km de carrera planificados. Hasta
-- ahora la distancia solo existía en el bloque del catálogo
-- (`workout_blocks.target_volume_meters`); un entreno «Libre» (los 194 de lo
-- planificado de TP de sep-oct) no tenía dónde guardarla.
--
-- Aditiva: columna nullable, sin valor por defecto (NULL = nadie la fijó, no
-- es cero). La lee la cuenta única (`lib/periodization/totales-por-disciplina.ts`,
-- manda sobre la del bloque) y la escribe el importador de lo planificado de TP
-- (`lib/importacion-tp/planificadas-al-calendario-escritura.ts`). El relleno de
-- las ya importadas lo hace `scripts/rellenar-distancia-planificada-tp.ts`.

alter table public.workout_assignments
  add column if not exists planned_distance_m numeric;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workout_assignments_planned_distance_m_check'
  ) then
    alter table public.workout_assignments
      add constraint workout_assignments_planned_distance_m_check
      check (planned_distance_m is null or planned_distance_m >= 0);
  end if;
end $$;

comment on column public.workout_assignments.planned_distance_m is
  'Distancia planificada en metros de esta sesión (manda sobre workout_blocks.target_volume_meters). NULL = no fijada (no es cero). La de TP: corpus_sesiones.distancia_planificada_m (en carrera, TP la calcula desde el ritmo).';
