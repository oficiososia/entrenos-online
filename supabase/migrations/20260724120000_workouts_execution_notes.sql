-- Separa la ANOTACIÓN DE EJECUCIÓN de la ESTRUCTURA en `workouts`.
--
-- Hoy `workouts.description` mezcla dos cosas de naturaleza distinta:
--
--   (a) ESTRUCTURA — series, volúmenes, zonas y descansos. ESCALA por nivel:
--       `10x1' PZ6 r'=1' PZ2`  →  N6 hace `6x1'`, N10 hace `16x1'`.
--   (b) ANOTACIÓN  — cómo/dónde ejecutarlo (`cuesta 5-7%`, `en llano`,
--       `subiendo puerto`). NO es dosis y NO escala por nivel.
--
-- Medición sobre los 2.466 peldaños del catálogo (2026-07-24): de las 263
-- celdas (disciplina × zona × objetivo × peldaño) que existen en más de un
-- nivel, en las 263 la anotación es IDÉNTICA en los 10 niveles — 0 casos de
-- variación. La estructura, en cambio, cambia en todos. Por eso la anotación
-- se arrastra tal cual al derivar niveles y la estructura se regenera.
--
-- Al separarlas, regenerar la estructura de un nivel (propagateFamily /
-- escalado) deja de llevarse por delante la anotación: son columnas distintas
-- y la anotación se copia verbatim. Esto es lo que hoy bloquea poder regenerar
-- POR DEBAJO del nivel del autor.
--
-- Granularidad: por PELDAÑO (fila de `workouts`), no por bloque ni por familia.
-- Medido: dentro de un mismo bloque, la anotación varía entre peldaños en
-- 51 de los 73 bloques de ciclismo con más de un peldaño. La columna va donde
-- está `description`, que es exactamente el campo que se está partiendo en dos.
--
-- NO hace backfill: la extracción sobre los datos existentes se hace aparte,
-- con `lib/workouts/split-description.ts` y revisión del entrenador.

alter table public.workouts
  add column if not exists execution_notes text;

-- Una anotación existe o no existe; nunca es la cadena vacía.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workouts_execution_notes_not_blank'
  ) then
    alter table public.workouts
      add constraint workouts_execution_notes_not_blank
      check (execution_notes is null or length(btrim(execution_notes)) > 0);
  end if;
end $$;

comment on column public.workouts.execution_notes is
  'Anotación de ejecución del peldaño: cómo/dónde hacerlo (`cuesta 5-7%`, `en llano`, `subiendo puerto`). NO es dosis ni volumen y NO escala por nivel: se arrastra verbatim al derivar los 10 niveles de una familia. Acaba en <description> del .zwo y en la columna description del export a TrainingPeaks. NULL = sin anotación.';

comment on column public.workouts.description is
  'Estructura del peldaño en la notación del entrenador (series, volúmenes, zonas, descansos). ESCALA por nivel. La anotación de ejecución va aparte, en execution_notes.';
