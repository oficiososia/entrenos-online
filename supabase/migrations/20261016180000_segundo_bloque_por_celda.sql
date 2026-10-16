-- =============================================================================
-- EL SEGUNDO BLOQUE POR CELDA Y NIVEL — `workout_blocks.bloque_n`
-- =============================================================================
--
-- Su decisión del 16-oct («Pide un entreno», docs/specs/pide-un-entreno/
-- propuesta.md §8.3): cuando los diez de un nivel son suyos y quiere otra
-- escalera de la misma zona y objetivo, se abre un SEGUNDO bloque con su propio
-- orden de diez, en vez de pisar uno suyo. Medido el 16-oct: 32 de sus 55 N10
-- están llenos de los suyos.
--
-- Hoy el UNIQUE (discipline_id, zone_id, objective_id, level_id) lo prohíbe.
-- Esta migración:
--   · añade `bloque_n smallint not null default 1` (1…9): todo lo que existe
--     es el bloque 1, y quien escribe sin decir bloque sigue escribiendo el 1;
--   · cambia el UNIQUE de la coordenada para que lleve `bloque_n`.
-- La RLS NO cambia (las políticas de `workout_blocks` no miran la coordenada).
--
-- Lo que hay que saber ANTES de aplicarla: las lecturas que agrupan una celda
-- por nivel (la rejilla, la hoja del catálogo, la pantalla de niveles…) ven
-- UN bloque por nivel; con un segundo bloque escrito, lo mezclan. La lista
-- está en el informe de «Pide un entreno»; el código de escritura ya trabaja
-- bloque a bloque (`lib/library/segundo-bloque.ts`).
--
-- Idempotente. Su ensayo: ENSAYO_20261016180000_segundo_bloque_por_celda.sql.
-- =============================================================================

alter table public.workout_blocks
  add column if not exists bloque_n smallint not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workout_blocks_bloque_n_check') then
    alter table public.workout_blocks
      add constraint workout_blocks_bloque_n_check check (bloque_n between 1 and 9);
  end if;
end $$;

alter table public.workout_blocks
  drop constraint if exists workout_blocks_discipline_id_zone_id_objective_id_level_id_key;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workout_blocks_coordenada_bloque_key') then
    alter table public.workout_blocks
      add constraint workout_blocks_coordenada_bloque_key
      unique (discipline_id, zone_id, objective_id, level_id, bloque_n);
  end if;
end $$;

comment on column public.workout_blocks.bloque_n is
  'Número de bloque de la celda en ese nivel (1 = el de siempre). Un nivel con sus diez llenos abre el 2 (Pide un entreno, 16-oct-2026).';
