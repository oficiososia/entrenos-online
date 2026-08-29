-- ============================================================================
-- «EL BLOQUE ES EL ENTRENAMIENTO COMPLETO» — una AFIRMACIÓN, no una ausencia
-- ============================================================================
--
-- ── EL PROBLEMA, MEDIDO EN PRODUCCIÓN (2026-08-29) ──────────────────────────
--
-- Hoy la única forma de decir «este entreno no lleva calentamiento» es dejar
-- `default_warmup_session_id` en NULL. Y ese NULL significa DOS cosas a la vez:
--
--     (a) «no lleva — el bloque ya es la sesión entera»
--     (b) «todavía no se lo han puesto»
--
-- Que se confunden no es una sospecha, está contado. De los 502 bloques del
-- catálogo, 70 no tienen calentamiento — y **los 70 son de natación**:
--
--     natación Z1   20 de 20   (100 %)      ← plausiblemente (a)
--     natación Z2   10 de 10   (100 %)      ← plausiblemente (a)
--     natación Z4   20 de 20   (100 %)      ← (b) sin discusión posible
--     natación Z5   10 de 30   ( 33 %)      ← (b)
--     natación Z6   10 de 40   ( 25 %)      ← (b)
--
-- Nadie sostiene que una serie de Z4 en el agua deba nadarse sin calentar. El
-- mismo NULL cubre el caso deliberado y el descuido, así que **ninguna pantalla
-- puede decir la verdad sobre ninguno de los dos**: el detalle de la asignación
-- muestra «Puedes asignárselos arriba» a un bloque que no los quiere, y el
-- reparto masivo mete a los cinco grupos en el mismo cubo «Sin calentamiento».
--
-- ── QUÉ AÑADE ESTA MIGRACIÓN ────────────────────────────────────────────────
--
-- Una columna booleana y una restricción. Con ella los tres estados quedan
-- separados y son exhaustivos:
--
--     is_whole_workout = true                     → EL ENTRENO COMPLETO
--                                                   (y las dos piezas, NULL)
--     is_whole_workout = false + piezas NULL      → SIN ASIGNAR (el hueco)
--     is_whole_workout = false + alguna pieza     → CON MONTAJE
--
-- ── QUÉ NO HACE ─────────────────────────────────────────────────────────────
--
-- **No marca ni un solo bloque.** El defecto es `false`, que es la lectura
-- honesta de lo que hay hoy: un hueco. Cuáles de sus bloques son el entreno
-- completo es doctrina suya sobre su biblioteca, y va aparte, en
-- `PROPUESTA_NO_APLICADA_barrido_entreno_completo.sql`, que él aprueba o no.
--
-- Tampoco borra ningún calentamiento: la restricción solo mira las filas que
-- alguien marque a partir de ahora, y ninguna se marca aquí.

begin;

-- ── La columna ─────────────────────────────────────────────────────────────
-- `not null default false`: un booleano de tres estados sería la misma
-- ambigüedad que se viene a quitar. El «no se sabe» ya lo dice la combinación
-- (false + piezas NULL), y esa combinación tiene nombre propio: SIN ASIGNAR.
alter table public.workout_blocks
  add column if not exists is_whole_workout boolean not null default false;

comment on column public.workout_blocks.is_whole_workout is
  'true = este bloque ES el entrenamiento completo: no lleva calentamiento ni vuelta a la calma, y eso es una decisión del entrenador, no un dato que falte. Exige que default_warmup_session_id y default_cooldown_session_id sean NULL (restricción workout_blocks_entreno_completo_sin_piezas). false + las dos piezas NULL significa «todavía no se le han puesto».';

-- ── La restricción: la marca y las piezas no pueden contradecirse ──────────
-- Sin ella habría un cuarto estado —«es el entreno completo Y lleva
-- calentamiento»— que no significa nada, y cada pantalla elegiría por su cuenta
-- a cuál de los dos hacer caso. Se declara `not valid` + `validate` en dos
-- pasos por costumbre de la casa; sobre una tabla de 502 filas donde la columna
-- acaba de nacer en `false`, valida en microsegundos.
alter table public.workout_blocks
  drop constraint if exists workout_blocks_entreno_completo_sin_piezas;

alter table public.workout_blocks
  add constraint workout_blocks_entreno_completo_sin_piezas
  check (
    not is_whole_workout
    or (default_warmup_session_id is null and default_cooldown_session_id is null)
  )
  not valid;

alter table public.workout_blocks
  validate constraint workout_blocks_entreno_completo_sin_piezas;

-- ── Índice parcial ─────────────────────────────────────────────────────────
-- Mismo criterio que los dos índices de `20260824145527`: la inmensa mayoría de
-- las filas valen `false` y un índice sobre cientos de `false` no sirve de nada.
-- Este se recorre desde el reparto, que necesita saber a quién NO proponerle
-- pieza.
create index if not exists workout_blocks_entreno_completo_idx
  on public.workout_blocks(id)
  where is_whole_workout;

commit;

-- ============================================================================
-- CÓMO COMPROBAR QUE NO CAMBIA NADA
-- ============================================================================
--   select count(*) from public.workout_blocks where is_whole_workout;   -- 0
--
--   select count(*) filter (where default_warmup_session_id is null) as sin_cal,
--          count(*) as total
--     from public.workout_blocks;                                  -- 70 / 502
