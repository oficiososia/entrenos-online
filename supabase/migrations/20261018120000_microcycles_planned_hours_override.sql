-- =============================================================================
-- LAS HORAS DE UNA SEMANA SUELTA, PUESTAS A MANO: microcycles.planned_hours_override
-- (APLICADA el 18-oct-2026)
-- =============================================================================
--
-- Lo pidió el entrenador el 18-oct-2026: «poder editar las horas de una semana
-- suelta en el mapa de temporada», tocando la celda de la fila «Horas».
--
-- Hasta hoy las horas de cada semana se CALCULAN: horas del bloque
-- (`mesocycles.weekly_hours_target`) × fase × reparto × el factor de la
-- semana (patrón de carga y descarga, `mesocycles.deload_factor`, ENTRADA) y
-- el recorte de las carreras. Esta columna guarda las horas que él pone a una
-- semana: mandan sobre lo calculado, repartidas entre los deportes en la
-- misma proporción (lib/periodization/horas-a-mano.ts). El tipo de semana
-- (`microcycle_type`) no cambia. NULL = las calculadas.
--
-- Efecto: el mapa de temporada (carga prevista y CTL/TSB), el motor que
-- siembra horas y TSS del plan (seed-plan-volume-core.ts,
-- seed-target-tss-core.ts) y la copia del plan del grupo a cada atleta.
--
-- Sin esta migración el código sigue funcionando: la lectura
-- (`leerHorasAMano`, lib/periodization/horas-a-mano-queries.ts, y la de la
-- estructura del mapa) detecta el 42703 y usa las calculadas, y la escritura
-- guarda todo lo demás y avisa «falta aplicar un cambio»
-- (`MENSAJE_HORAS_A_MANO_PENDIENTE`).
--
-- Solo añade una columna nula: no cambia ninguna fila, ni políticas RLS (las
-- de `microcycles` ya cubren toda la fila), ni funciones.
--
-- Reversible:
--   alter table public.microcycles drop constraint if exists microcycles_planned_hours_override_check;
--   alter table public.microcycles drop column if exists planned_hours_override;
-- =============================================================================

alter table public.microcycles
  add column if not exists planned_hours_override numeric null;

alter table public.microcycles drop constraint if exists microcycles_planned_hours_override_check;

alter table public.microcycles
  add constraint microcycles_planned_hours_override_check check (
    planned_hours_override is null
    or (planned_hours_override >= 0 and planned_hours_override <= 40)
  );

comment on column public.microcycles.planned_hours_override is
  'Horas de la semana puestas a mano por el entrenador (18-oct-2026), de 0 a 40: mandan sobre las calculadas (bloque, patrón, descarga, ENTRADA, carreras) y se reparten entre los deportes en la misma proporción. NULL = las calculadas (lib/periodization/horas-a-mano.ts).';
