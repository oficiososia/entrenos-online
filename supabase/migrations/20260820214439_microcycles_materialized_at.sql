-- R2 · EL SELLO DE MATERIALIZACIÓN
--
-- Añade `microcycles.materialized_at`: CUÁNDO pasó el motor por esta semana
-- escribiendo su calendario. Columna nueva, nullable, sin default y sin
-- índice: no rompe ninguna lectura ni escritura existente.
--
-- POR QUÉ UN SELLO Y NO UN ESTADO: el ESTADO de una semana
-- (sembrada / materializada / en_curso / vivida) depende de HOY, así que
-- persistirlo sería fabricar una columna que es verdad el domingo y mentira el
-- lunes, y que solo un job nocturno —que este producto no tiene— podría
-- mantener cierta. El estado se DERIVA
-- (lib/periodization/plan-temporal-state.ts::estadoDeSemana) del cruce de
-- `week_start` contra hoy con el recuento de `workout_assignments`. Esta
-- columna responde «¿cuándo?», que es un hecho del pasado e inmutable, no
-- «¿en qué estado está?».

ALTER TABLE public.microcycles
  ADD COLUMN IF NOT EXISTS materialized_at timestamptz NULL;

COMMENT ON COLUMN public.microcycles.materialized_at IS
  'SELLO, no estado: cuándo pasó el motor por esta semana escribiendo su calendario. '
  'NULL = nunca. El ESTADO de la semana (sembrada/materializada/en_curso/vivida) NO se '
  'guarda: se deriva de week_start vs hoy y del recuento de workout_assignments '
  '(lib/periodization/plan-temporal-state.ts::estadoDeSemana). Esta columna responde '
  '"¿cuándo?", no "¿en qué estado está?" — un hecho del pasado, que es inmutable.';

-- Backfill: la mejor aproximación disponible a «cuándo se escribió esta
-- semana» es la asignación más antigua del microciclo (`microcycles` no tiene
-- created_at). Las semanas sin asignaciones se quedan en NULL: es la verdad.
UPDATE public.microcycles m
   SET materialized_at = sub.primera
  FROM (
    SELECT microcycle_id, min(created_at) AS primera
      FROM public.workout_assignments
     WHERE microcycle_id IS NOT NULL
     GROUP BY microcycle_id
  ) sub
 WHERE sub.microcycle_id = m.id
   AND m.materialized_at IS NULL;
