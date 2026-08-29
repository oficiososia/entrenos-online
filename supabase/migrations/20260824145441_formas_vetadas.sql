-- ============================================================================
-- APLICADA 2026-08-24 (versión 20260824145441). Comprobado contra la base el
-- 2026-08-29: la tabla `rejected_cell_shapes` existe. La cabecera decía
-- «PROPUESTA — NO APLICADA» y era falso.
--
-- Rechazar una casilla: el veto es de esa FORMA en toda la celda, y sobrevive
-- a cerrar la pantalla.
--
-- ── Qué encargo cierra ──────────────────────────────────────────────────────
-- Decisión suya, 2026-08-21, preguntada y contestada:
--   «El veto es de esa FORMA en toda la celda, no de esa celda concreta: si
--    rechaza 24x25, no se la vuelves a proponer en ninguna columna de esa
--    coordenada. Es lo que evita que borre lo mismo dos veces.»
--   «Sobrevive a cerrar la pantalla.»
--
-- Hasta hoy lo único parecido era desmarcar una casilla en el cartel de crecer
-- la rejilla, y eso vive en estado de React: al cerrar se pierde, porque el
-- panel remonta el diálogo con una `key` nueva. Si volvía a pulsar, le salía lo
-- mismo. Lo que el código llamaba `rechazadas` era el veredicto del verificador
-- —volumen, continuidad, piso de descanso—, no su opinión.
--
-- ── VOCABULARIO, que aquí está cruzado ──────────────────────────────────────
-- Su «celda» es lo que el código llama CASILLA (un cuadro de la rejilla).
-- Su «bloque» es lo que el código llama FAMILIA.
-- Esta tabla veta una FORMA dentro de un `workout_blocks` — la COORDENADA
-- entera (disciplina × zona × objetivo × nivel), que es el alcance que él pidió.
--
-- ── La clave del veto ───────────────────────────────────────────────────────
-- `firmaDeForma` (lib/ai/cell-matrix-generator.ts): `volumen|partes|bNº|rNº`.
-- Es la FORMA, no el texto: lleva la estructura (cuántas series enganchadas,
-- cuántas recuperaciones) pero NO el tamaño del descanso. Eso es a propósito y
-- se midió: si el tamaño entrara, `14x100 r=25"` y `14x100 r=15"` serían dos
-- formas distintas y el veto de una no cubriría la otra — que es exactamente el
-- dial prohibido de mover el descanso para fabricar una fila que no existe.
--
-- No se inventa otra clave: se reutiliza la que ya usa el verificador para
-- detectar duplicados, para que vetar y deduplicar hablen de lo mismo.
--
-- ── ESTA MIGRACIÓN NO SE HA EJECUTADO ───────────────────────────────────────
-- Es idempotente y se puede aplicar cuando él lo diga. Mientras no se aplique,
-- el código lo detecta y lo DICE (no se lo traga como «no hay vetos»):
-- ver `lib/library/vetos-de-forma.ts`.
-- ============================================================================

begin;

create table if not exists public.rejected_cell_shapes (
  id bigint generated always as identity primary key,

  -- La COORDENADA entera. `on delete cascade`: si desaparece el bloque, sus
  -- vetos no tienen de qué hablar.
  block_id bigint not null references public.workout_blocks(id) on delete cascade,

  -- `firmaDeForma`: volumen|reps x pieza+…|b{series}|r{recuperaciones}.
  shape_signature text not null,

  -- El texto que tenía delante cuando la rechazó. NO es la clave — es para
  -- poder enseñarle QUÉ vetó cuando revise la lista, en su notación y no en una
  -- firma que no ha escrito nadie.
  sample_text text,

  -- Suyo, para que se pueda deshacer y auditar.
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),

  -- Vetar dos veces la misma forma en el mismo bloque es vetarla una vez.
  -- Con esto el alta es un upsert y no hace falta leer antes de escribir.
  constraint rejected_cell_shapes_unicos unique (block_id, shape_signature)
);

comment on table public.rejected_cell_shapes is
  'Formas de casilla que el entrenador ha rechazado. El veto es de la FORMA en toda la coordenada (workout_blocks), no de una casilla concreta: si rechaza 24x25 no vuelve a proponerse en ninguna columna de esa celda. Decisión suya, 2026-08-21.';
comment on column public.rejected_cell_shapes.shape_signature is
  'Clave = firmaDeForma() de lib/ai/cell-matrix-generator.ts: volumen|partes|b{series enganchadas}|r{recuperaciones}. Lleva la estructura pero NO el tamaño del descanso, para que mover el recupero no fabrique una forma «nueva» que esquive el veto.';
comment on column public.rejected_cell_shapes.sample_text is
  'El entreno que tenía delante al rechazarlo. Solo para enseñárselo: la clave es la firma.';

create index if not exists rejected_cell_shapes_block_idx
  on public.rejected_cell_shapes (block_id);

alter table public.rejected_cell_shapes enable row level security;

-- ----------------------------------------------------------------------------
-- RLS: la MISMA que gobierna el catálogo, no una inventada aquí.
--
-- El catálogo (`workouts`, `workout_blocks`) es global y compartido, y quien
-- escribe en él es cualquiera con `profiles.role = 'coach'` — así lo dejó
-- `20260603130000_catalog_rls_coach_only_writes.sql`. Un veto es una opinión
-- SOBRE el catálogo, así que va con el mismo reparto.
--
-- (Se comprobó antes de escribir esto: `workout_blocks` NO tiene `coach_id`.
-- Tiene `owner_user_id`, que es nullable y no es quien gobierna las policies del
-- catálogo. Colgar el veto de ahí habría dejado sin vetos los bloques con
-- `owner_user_id` nulo, y el código lo habría enseñado como «no hay vetos».)
--
-- `auth.uid()` va envuelto en un subselect a propósito, para que Postgres lo
-- evalúe UNA vez y no por fila. Es el initplan que ya costó 2,2 s por filtro en
-- esta casa y que arrastra su propia migración de arreglo.
-- ----------------------------------------------------------------------------
drop policy if exists rejected_cell_shapes_coach_all on public.rejected_cell_shapes;
create policy rejected_cell_shapes_coach_all
  on public.rejected_cell_shapes
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'coach'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'coach'
    )
  );

commit;

-- ============================================================================
-- CÓMO SE DESHACE, entero:
--
--   begin;
--   drop policy if exists rejected_cell_shapes_coach_all on public.rejected_cell_shapes;
--   drop table if exists public.rejected_cell_shapes;
--   commit;
--
-- Y para quitar UN veto suelto sin tirar la tabla:
--
--   delete from public.rejected_cell_shapes
--    where block_id = :bloque and shape_signature = :firma;
--
-- ── DESPUÉS DE APLICARLA ────────────────────────────────────────────────────
-- Hay que regenerar `lib/database.types.ts`. Mientras no esté ahí,
-- `lib/library/vetos-de-forma.ts` habla con la tabla por un camino tipado a
-- mano y lo dice en su cabecera; en cuanto los tipos existan, ese rodeo se
-- quita y el compilador vuelve a cubrir estas cuatro columnas.
-- ============================================================================
