-- Añade columna `name` a workout_blocks
--
-- Contexto
-- --------
-- Hoy el nombre del bloque vive en `notes` (un abuso de campo): save-block-actions.ts
-- inserta `notes: name.trim()`. Este campo es confuso porque `notes` debería ser para
-- notas reales del coach, no para el nombre del bloque.
--
-- Esta migración es ADITIVA y no destructiva:
--   1. Añade la columna `name text` (nullable; no se pone NOT NULL todavía porque
--      filas con notes NULL existirán como name NULL; está bien en esta fase aditiva).
--   2. Backfill inmediato: todas las filas que tienen un valor en `notes` lo copian
--      a `name`. Filas con notes IS NULL quedan con name IS NULL (aceptable).
--   3. La columna `notes` NO se borra — permanece disponible para notas reales del
--      coach. El código que escribe `notes: name.trim()` se actualizará en el siguiente
--      paso de código (F2-T1) una vez la migración esté aplicada y los tipos regenerados.
--
-- Orden seguro de rollout:
--   1. Aplicar esta migración (add column + backfill).
--   2. Regenerar lib/database.types.ts (npx supabase gen types typescript …).
--   3. Cambiar save-block-actions.ts: name: name.trim(), notes: null (en vez de notes: name.trim()).
--   4. Actualizar reads en queries.ts y UI: leer `name ?? notes` como fallback para filas antiguas.
--   5. En una fase posterior (F3): poner NOT NULL + DROP COLUMN notes.

alter table public.workout_blocks
  add column if not exists name text;

-- Backfill: el valor actual de notes ES el nombre del bloque en todas las filas existentes.
-- Solo se rellena donde name es null y notes no lo es (idempotente).
update public.workout_blocks
  set name = notes
  where name is null
    and notes is not null;

-- Índice opcional para búsquedas por nombre desde la biblioteca.
create index if not exists workout_blocks_name_idx
  on public.workout_blocks (name);
