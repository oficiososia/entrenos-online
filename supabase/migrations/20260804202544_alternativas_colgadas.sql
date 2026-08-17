-- =============================================================================
-- ALTERNATIVAS COLGADAS — abrir el número sin tocar la espina
-- =============================================================================
--
-- EL MODELO (decidido con el coach sobre el mock "mas entrenos del mismo
-- objetivo", 2026-08-04):
--
--   * Los 10 peldanos del coach son la ESPINA intocable de cada celda:
--     `workouts.variation_index` 1..10, UNIQUE por bloque. La rejilla, las
--     escaleras y el motor del plan solo ven la espina.
--   * Lo generado por IA NO ocupa indice: CUELGA de su peldano semilla con
--     `variation_index NULL` + `parent_workout_id = semilla` +
--     `source = 'llm_variation'`, SIEMPRE medido (columnas de dureza de la
--     migracion 20260802130000) antes de guardarse.
--   * El popover de la celda ensena "+N alternativas" bajo cada peldano con
--     [Promocionar] (la colgada toma un indice: hueco libre o intercambio —
--     el desplazado pasa a colgada del promovido) y [Descartar] (se borra).
--
-- Hasta hoy `variation_index` era NOT NULL: no habia sitio donde dejar una
-- alternativa sin robarle un indice a la espina (el parche previo era
-- "variation_index a partir de 11", que ensuciaba la escalera). Esta
-- migracion suelta ese candado y lo sustituye por uno mas preciso.
--
-- LO QUE SE QUEDA (a proposito, no por olvido):
--   * CHECK `workouts_variation_index_check` (1..10): con variation_index
--     NULL el predicado evalua a UNKNOWN y el CHECK pasa — SQL estandar. La
--     espina sigue capada a 10.
--   * UNIQUE `workouts_block_id_variation_index_key` (block_id,
--     variation_index): Postgres permite multiples NULL en un UNIQUE — todas
--     las colgadas de un bloque conviven; dos peldanos con el mismo indice
--     siguen prohibidos.
--
-- INTERACCION CONOCIDA (documentada, no un bug silencioso): el FK
-- `workouts_parent_workout_id_fkey` es ON DELETE SET NULL. Borrar un peldano
-- SEMILLA que tenga colgadas intentaria dejarlas con indice NULL y semilla
-- NULL, y el CHECK nuevo lo RECHAZA: el DELETE del peldano falla. Es el
-- comportamiento honesto (nada se pierde en silencio) — el coach descarta o
-- promociona las colgadas antes de borrar su semilla. Si en el futuro se
-- quiere borrado en cascada de colgadas, sera una decision explicita (trigger
-- o cambio de FK), no un efecto secundario de esta migracion.
-- =============================================================================

-- 1. Soltar el candado: el indice de peldano pasa a ser opcional.
alter table public.workouts
  alter column variation_index drop not null;

-- 2. El candado nuevo, mas preciso: una fila SIN indice solo puede existir si
--    cuelga de una semilla. (Espina: indice no nulo. Colgada: semilla no nula.
--    Ambas cosas a la vez tambien vale: una copia con linaje sigue siendo
--    espina.) NOT VALID no hace falta: todas las filas existentes tienen
--    variation_index no nulo, asi que validan por definicion.
alter table public.workouts
  add constraint workouts_variation_or_parent_check
  check (variation_index is not null or parent_workout_id is not null);

-- 3. Buscar las colgadas de un bloque es la query del popover (y de los
--    verbos del copiloto). Parcial: solo indexa colgadas (~decenas), no las
--    ~2.700 filas de la espina.
create index if not exists workouts_hanging_by_block_idx
  on public.workouts (block_id, parent_workout_id)
  where variation_index is null;

-- 4. Que el esquema cuente el modelo.
comment on column public.workouts.variation_index is
  'Peldano dentro de la escalera de su bloque (1..10, UNIQUE por bloque) — la ESPINA del coach. NULL = alternativa COLGADA: no ocupa indice, cuelga de parent_workout_id (CHECK workouts_variation_or_parent_check) y espera a que el coach la promocione ([Promocionar] le da indice — a hueco libre o con intercambio) o la descarte. El motor del plan, las escaleras y la rejilla filtran variation_index IS NOT NULL.';

comment on constraint workouts_variation_or_parent_check on public.workouts is
  'Una fila sin indice de peldano (colgada) SIEMPRE tiene semilla. Consecuencia deliberada con el FK ON DELETE SET NULL de parent_workout_id: borrar una semilla con colgadas falla — descartarlas o promocionarlas primero.';

comment on index public.workouts_hanging_by_block_idx is
  'Colgadas de un bloque (variation_index IS NULL) agrupables por semilla — la query del popover "+N alternativas" y de los verbos generate_workout_alternative / raise_workout_volume.';
