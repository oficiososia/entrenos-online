-- =============================================================================
-- GRUPOS DE ATLETAS · fase 1 (SIN APLICAR)
-- =============================================================================
--
-- QUÉ
--   1. `athlete_groups`: el grupo del entrenador (nombre, color) y lo que el
--      grupo DECIDE y sus atletas heredan: ciclo de recuperación, días y horas
--      de referencia.
--   2. `athlete_group_members`: a qué grupo pertenece cada atleta. La clave
--      primaria es `athlete_id` → UN atleta, UN grupo (o ninguno: sin fila).
--      Lleva además las EXCEPCIONES explícitas de ese atleta frente a su
--      grupo (`ciclo_propio`, `objetivos_propios`, `dias_horas_propios`).
--   3. `athlete_goal_events.group_id`: las carreras objetivo A/B/C DEL GRUPO
--      viven en la MISMA tabla que las del atleta (un concepto, un sitio):
--      una fila es de un atleta O de un grupo, nunca de los dos.
--
-- DECISIONES (dueño, 12-oct-2026)
--   · Un atleta pertenece a UN solo grupo o a ninguno.
--   · Precedencia única: excepción explícita del atleta → grupo → ficha.
--     El resolvedor es `lib/grupos/quien-manda.ts`; ninguna regla vive aquí.
--
-- POR QUÉ UNA TABLA DE PERTENENCIA Y NO `athletes.group_id`
--   · `athletes` es la tabla que comparten las dos apps y la que está en plena
--     unificación de conceptos; la pertenencia y sus excepciones son UN
--     concepto (estar en un grupo y en qué no le hace caso) y viven juntas.
--   · Salir del grupo es borrar UNA fila: las excepciones se van con ella
--     (solo tienen sentido frente a un grupo) y la ficha vuelve a mandar sin
--     dejar banderas huérfanas en `athletes`.
--   · La unicidad la da la PK (athlete_id), igual de fuerte que una columna.
--
-- POR QUÉ LAS EXCEPCIONES SON BANDERAS Y NO OTRO NÚMERO
--   «Excepción» significa «para este atleta manda su ficha, no el grupo». El
--   valor sigue siendo el de la ficha (`athletes.recovery_cycle_weeks`, sus
--   carreras): no hay un segundo ciclo guardado en otra parte.
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA IGUAL
--   `lib/grupos/pertenencia.ts` y `lib/grupos/grupos-queries.ts` detectan la
--   tabla ausente (42P01 / PGRST205) o la columna ausente (42703): la vista de
--   atletas dice «pendiente de activar», nadie está en un grupo y el motor
--   resuelve como siempre (plan → ficha).
--
-- RLS: el entrenador ve y escribe sus grupos, sus pertenencias (solo de SUS
-- atletas en SUS grupos) y las carreras de sus grupos. El atleta puede LEER su
-- grupo, su pertenencia y las carreras de su grupo (la app del atleta aún no
-- las pinta; queda preparado).
--
-- Reversible:
--   delete from public.athlete_goal_events where group_id is not null;
--   alter table public.athlete_goal_events drop constraint athlete_goal_events_dueno_unico;
--   alter table public.athlete_goal_events drop constraint athlete_goal_events_grupo_sin_plan;
--   alter table public.athlete_goal_events drop column group_id;
--   alter table public.athlete_goal_events alter column athlete_id set not null;
--   drop table public.athlete_group_members;
--   drop table public.athlete_groups;
-- =============================================================================

-- 1 · El grupo -----------------------------------------------------------------

create table if not exists public.athlete_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- Clave de la paleta fija de `lib/grupos/colores.ts` (no un hex libre: el
  -- color tiene que leerse igual en claro y en oscuro).
  color text not null default 'azul'
    check (color in ('azul', 'verde', 'ambar', 'rojo', 'violeta', 'turquesa', 'rosa', 'gris')),
  -- N del patrón «N+1» (semanas de CARGA por descarga), mismo vocabulario y
  -- rango usable que `periodizations.recovery_cycle_weeks_override`
  -- (`ciclo-de-recuperacion.ts`). null = el grupo no lo decide.
  recovery_cycle_weeks smallint check (recovery_cycle_weeks between 1 and 8),
  -- Días y horas DE REFERENCIA del grupo. Se guardan ya; el motor todavía lee
  -- los de la ficha de cada atleta (pendiente de la unificación de horas).
  available_days integer[]
    check (available_days is null or (
      available_days <@ array[1, 2, 3, 4, 5, 6, 7]
      and array_length(available_days, 1) between 1 and 7
    )),
  weekly_hours_target numeric(4, 1)
    check (weekly_hours_target is null or weekly_hours_target between 0 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.athlete_groups is
  'Grupo de atletas de un entrenador. Lo que el grupo decide (ciclo, objetivos en athlete_goal_events.group_id, días/horas de referencia) lo heredan sus miembros salvo excepción. Resolvedor: lib/grupos/quien-manda.ts.';

-- Dos grupos del mismo entrenador no se llaman igual (sin distinguir mayúsculas).
create unique index if not exists athlete_groups_nombre_unico
  on public.athlete_groups (coach_id, lower(btrim(name)));

drop trigger if exists trg_athlete_groups_updated on public.athlete_groups;
create trigger trg_athlete_groups_updated
  before update on public.athlete_groups
  for each row execute function public.set_updated_at();

alter table public.athlete_groups enable row level security;

drop policy if exists athlete_groups_owner on public.athlete_groups;
create policy athlete_groups_owner on public.athlete_groups
  for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

-- 2 · La pertenencia (un atleta, un grupo) + sus excepciones -------------------

create table if not exists public.athlete_group_members (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  group_id uuid not null references public.athlete_groups(id) on delete cascade,
  -- Excepciones explícitas: true = para ESTE atleta manda su ficha.
  ciclo_propio boolean not null default false,
  objetivos_propios boolean not null default false,
  dias_horas_propios boolean not null default false,
  added_at timestamptz not null default now()
);

comment on table public.athlete_group_members is
  'A qué grupo pertenece cada atleta (PK = athlete_id: uno como mucho) y en qué campos tiene excepción explícita (manda su ficha en vez del grupo).';

create index if not exists athlete_group_members_group on public.athlete_group_members (group_id);

alter table public.athlete_group_members enable row level security;

-- El entrenador: solo atletas SUYOS en grupos SUYOS (las dos mitades se
-- comprueban; si no, podría colar a un atleta ajeno en su grupo o al revés).
drop policy if exists athlete_group_members_coach on public.athlete_group_members;
create policy athlete_group_members_coach on public.athlete_group_members
  for all to authenticated
  using (
    athlete_id in (select a.id from public.athletes a where a.coach_id = (select auth.uid()))
    and group_id in (select g.id from public.athlete_groups g where g.coach_id = (select auth.uid()))
  )
  with check (
    athlete_id in (select a.id from public.athletes a where a.coach_id = (select auth.uid()))
    and group_id in (select g.id from public.athlete_groups g where g.coach_id = (select auth.uid()))
  );

-- El atleta: lee su pertenencia.
drop policy if exists athlete_group_members_self_read on public.athlete_group_members;
create policy athlete_group_members_self_read on public.athlete_group_members
  for select to authenticated
  using (athlete_id in (select a.id from public.athletes a where a.user_id = (select auth.uid())));

-- El atleta: lee SU grupo (nombre, color, ciclo).
drop policy if exists athlete_groups_member_read on public.athlete_groups;
create policy athlete_groups_member_read on public.athlete_groups
  for select to authenticated
  using (
    id in (
      select m.group_id
      from public.athlete_group_members m
      join public.athletes a on a.id = m.athlete_id
      where a.user_id = (select auth.uid())
    )
  );

-- 3 · Carreras objetivo del grupo en la MISMA tabla ----------------------------

alter table public.athlete_goal_events
  add column if not exists group_id uuid references public.athlete_groups(id) on delete cascade;

alter table public.athlete_goal_events alter column athlete_id drop not null;

-- Una carrera es de un atleta O de un grupo. Las existentes (todas con
-- athlete_id) cumplen.
alter table public.athlete_goal_events drop constraint if exists athlete_goal_events_dueno_unico;
alter table public.athlete_goal_events
  add constraint athlete_goal_events_dueno_unico check (num_nonnulls(athlete_id, group_id) = 1);

-- La carrera del grupo no se vincula a un plan: el vínculo plan↔carrera es de
-- cada atleta (`periodization_id` apunta a UN plan de UN atleta).
alter table public.athlete_goal_events drop constraint if exists athlete_goal_events_grupo_sin_plan;
alter table public.athlete_goal_events
  add constraint athlete_goal_events_grupo_sin_plan check (group_id is null or periodization_id is null);

create index if not exists athlete_goal_events_group
  on public.athlete_goal_events (group_id)
  where group_id is not null;

-- Las políticas existentes miran `athlete_id IN (...)`: con athlete_id null
-- no ven las filas de grupo. Se añaden las del grupo.
drop policy if exists goal_events_coach_group on public.athlete_goal_events;
create policy goal_events_coach_group on public.athlete_goal_events
  for all to authenticated
  using (group_id in (select g.id from public.athlete_groups g where g.coach_id = (select auth.uid())))
  with check (group_id in (select g.id from public.athlete_groups g where g.coach_id = (select auth.uid())));

drop policy if exists goal_events_group_member_read on public.athlete_goal_events;
create policy goal_events_group_member_read on public.athlete_goal_events
  for select to authenticated
  using (
    group_id in (
      select m.group_id
      from public.athlete_group_members m
      join public.athletes a on a.id = m.athlete_id
      where a.user_id = (select auth.uid())
    )
  );
