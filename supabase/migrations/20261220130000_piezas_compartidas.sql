-- Piezas compartidas (20-dic-2026, fase 6 del rediseño de la biblioteca). NO APLICADA.
--
-- Plan: docs/biblioteca-plan.md (fase 6). Deshacer: REVERTIR_NO_APLICADA_piezas_compartidas.sql.
-- Tests: lib/library/piezas/migracion-piezas-compartidas.test.ts (PGlite).
--
-- Qué hace:
--   1. `workout_sessions.firma`: la forma de la pieza (la calcula la app con
--      el mismo lector que los peldaños). Con ella, guardar una pieza que ya
--      existe REUSA la suya en vez de crear otra igual. Única por dueño y tipo
--      de pieza; las de antes quedan sin firma (no se rellenan aquí).
--   2. Un tipo de pieza nuevo, `suave`: el suave ENTRE bloques de una serie.
--   3. `peldano_suaves`: qué suave va en cada hueco entre bloques de un
--      peldaño (posición 1 = entre el bloque 1 y el 2). Una pieza la pueden
--      usar muchos peldaños.
--
-- Acceso: cada entrenador lee y escribe solo sus enlaces. La pieza sigue con
-- las políticas de `workout_sessions` de siempre.

begin;

-- 1 · La firma de la pieza ---------------------------------------------------

alter table public.workout_sessions
  add column firma text
    constraint workout_sessions_firma_forma check (firma is null or char_length(firma) between 1 and 2000);

create unique index workout_sessions_firma_por_dueno
  on public.workout_sessions (owner_user_id, piece_kind, firma)
  where firma is not null;

-- 2 · El suave entre bloques es un tipo de pieza -----------------------------

alter table public.workout_sessions
  drop constraint if exists workout_sessions_piece_kind_check;

alter table public.workout_sessions
  add constraint workout_sessions_piece_kind_check
  check (piece_kind = any (array[
    'warmup',
    'preparation',
    'activation',
    'main_block',
    'cooldown',
    'transition',
    'full_session',
    'suave'         -- el suave ENTRE bloques de una serie (20-dic)
  ]));

-- 3 · Los suaves de cada peldaño ---------------------------------------------

create table public.peldano_suaves (
  workout_id bigint not null references public.workouts(id) on delete cascade,
  posicion smallint not null check (posicion between 1 and 20),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (workout_id, posicion)
);

comment on table public.peldano_suaves is
  'El suave entre bloques de un peldaño (posición k = entre el bloque k y el k+1), como pieza compartida.';

create index peldano_suaves_session on public.peldano_suaves (session_id);
create index peldano_suaves_owner on public.peldano_suaves (owner_user_id);

alter table public.peldano_suaves enable row level security;

create policy peldano_suaves_select on public.peldano_suaves
  for select to authenticated using (owner_user_id = (select auth.uid()));
create policy peldano_suaves_insert on public.peldano_suaves
  for insert to authenticated with check (owner_user_id = (select auth.uid()));
create policy peldano_suaves_update on public.peldano_suaves
  for update to authenticated
  using (owner_user_id = (select auth.uid()))
  with check (owner_user_id = (select auth.uid()));
create policy peldano_suaves_delete on public.peldano_suaves
  for delete to authenticated using (owner_user_id = (select auth.uid()));

revoke all on public.peldano_suaves from anon, authenticated;
grant select, insert, update, delete on public.peldano_suaves to authenticated;
grant all on public.peldano_suaves to service_role;

commit;
