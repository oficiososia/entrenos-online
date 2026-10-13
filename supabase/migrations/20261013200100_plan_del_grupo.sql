-- =============================================================================
-- GRUPOS DE ATLETAS · fase 2 — EL PLAN DE TEMPORADA DEL GRUPO (SIN APLICAR)
-- =============================================================================
--
-- Diseño y decisiones del dueño (13-oct-2026): docs/specs/grupos/plan-del-grupo.md
--
-- QUÉ
--   1. `periodizations.group_id`: el plan del grupo ES una periodización
--      (D2: no se duplica el concepto «plan/bloque/semana»). Una fila es de un
--      atleta O de un grupo, nunca de los dos — el mismo patrón que las
--      carreras de la fase 1 (`athlete_goal_events.group_id`).
--   2. `periodizations.group_plan_id`: el plan de un ATLETA que recibe el plan
--      de un grupo apunta a él (null = plan propio).
--   3. `group_plan_slots`: los HUECOS del plan del grupo (D1). Un hueco es una
--      coordenada de su doctrina —día de la semana, disciplina, familia y
--      peldaño, con el entreno de referencia que él eligió—, no un entreno
--      concreto: cada atleta recibe el de SU nivel. `fijado = true` = el mismo
--      entreno para todos (un test). Se borran en blando (`borrado_en`) para
--      que «Aplicar» pueda quitar a los atletas lo que el grupo quitó.
--      `revision` sube en cada cambio: es lo que dice «este hueco cambió desde
--      la última vez que llegó a Luis».
--   4. `workout_assignments.group_slot_id` / `group_slot_revision` /
--      `group_application_id`: el VÍNCULO VIVO. La fila del atleta sale de ese
--      hueco, en esa revisión, por esa aplicación. `grupo_aviso` = el porqué de
--      algo que hay que revisar (D8: «el grupo lo tiene el martes y Luis no
--      entrena los martes; va al miércoles porque…»). null = nada que revisar.
--   5. `group_slot_overrides`: EL REGISTRO de lo que el entrenador cambió a
--      mano en un atleta sobre un hueco del grupo (D3): quitado (lápida),
--      cambiado por otro entreno, movido de día. Guarda lo que tenía el grupo
--      (`antes`) y lo que tiene ahora (`despues`), se ve en el plan del atleta
--      y en la ficha del grupo, «Aplicar» no lo vuelve a pisar y «Volver a lo
--      del grupo» lo borra. Un conflicto NO es otra tabla: es un override cuya
--      `revision_vista` es menor que la `revision` actual del hueco (el grupo
--      cambió algo que en ese atleta está tocado a mano). «Mantener el mío»
--      sube `revision_vista`; «Adoptar el del grupo» borra el override.
--   6. `group_plan_applications`: cada «Aplicar» (D4) es una versión: número,
--      quién, cuándo, el resumen de la vista previa y los lotes de deshacer de
--      cada atleta (`lotes`), para deshacer la aplicación entera de una vez (D5).
--   7. `lotes_automaticos.tipo` admite 'grupo'.
--
-- LO QUE NO HACE
--   · No toca filas existentes: todas las columnas nuevas son nulas o tienen
--     valor por defecto, y ningún plan de atleta cambia al aplicar esto.
--   · Ninguna regla vive aquí: el resolvedor de huecos, la elección de día y el
--     planificador de «Aplicar» están en `lib/grupos/` (puros y con test).
--
-- SIN APLICAR, EL CÓDIGO FUNCIONA IGUAL
--   `lib/grupos/plan-del-grupo-queries.ts` detecta las tablas/columnas ausentes
--   (42P01 / PGRST205 / 42703) y la ficha del grupo dice «Plan del grupo ·
--   pendiente de activar». Los caminos de edición del atleta registran el
--   cambio solo si la columna `group_slot_id` existe (si no, no hay nada del
--   grupo que registrar).
--
-- REQUIERE 20261013090000_grupos_rls_sin_recursion (va antes): la política
-- del plan de grupo usa su `fn_grupo_del_entrenador`.
--
-- RLS
--   El entrenador ve y escribe el plan de SUS grupos (las funciones
--   `fn_*_managed_by_coach` aprenden que un plan puede ser de un grupo), sus
--   huecos, aplicaciones y los overrides de SUS atletas. El atleta no lee el
--   plan del grupo (lee el suyo, como siempre).
--
-- CENSO DE LECTORES DE `periodizations` QUE ASUMEN ATLETA (69 consultas, 13-oct)
--   · Los listados usan `athletes!inner(...)` (lib/periodization/queries.ts,
--     lib/search/global-search.ts, lib/mcp/plan.ts, el contador del roster con
--     `is_test`) o filtran por `athlete_id` (lib/ai/tools.ts…): un plan de
--     grupo (athlete_id null) no aparece en ninguno.
--   · El resto lee por `id` un plan que ya saben que es de atleta.
--   · El contador sin filtro de `lib/athletes/roster-queries.ts` (con test
--     incluido) se acota a `athlete_id is not null` en el mismo cambio.
--
-- Reversible:
--   alter table public.lotes_automaticos drop constraint lotes_automaticos_tipo_check;
--   alter table public.lotes_automaticos add constraint lotes_automaticos_tipo_check
--     check (tipo in ('rellenar','regenerar','completar_semana','duplicar','horizonte'));
--   alter table public.workout_assignments drop column group_slot_id,
--     drop column group_slot_revision, drop column group_application_id, drop column grupo_aviso;
--   drop table public.group_slot_overrides;
--   drop table public.group_plan_applications;
--   drop table public.group_plan_slots;
--   delete from public.periodizations where group_id is not null;
--   alter table public.periodizations drop column group_plan_id, drop column group_id;
--   alter table public.periodizations alter column athlete_id set not null;
--   (y restaurar las cuatro fn_*_managed_by_coach del bloque 2 a su join con athletes)
-- =============================================================================

-- 1 · El plan puede ser de un grupo -------------------------------------------

alter table public.periodizations
  add column if not exists group_id uuid references public.athlete_groups(id) on delete cascade;

alter table public.periodizations
  add column if not exists group_plan_id uuid references public.periodizations(id) on delete set null;

alter table public.periodizations alter column athlete_id drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'periodizations_dueno_unico') then
    alter table public.periodizations
      add constraint periodizations_dueno_unico
      check ((athlete_id is null) <> (group_id is null));
  end if;
  -- Solo el plan de un ATLETA puede colgar del plan de un grupo.
  if not exists (select 1 from pg_constraint where conname = 'periodizations_vinculo_de_atleta') then
    alter table public.periodizations
      add constraint periodizations_vinculo_de_atleta
      check (group_plan_id is null or athlete_id is not null);
  end if;
end $$;

create index if not exists periodizations_group_id_idx
  on public.periodizations (group_id) where group_id is not null;
create index if not exists periodizations_group_plan_id_idx
  on public.periodizations (group_plan_id) where group_plan_id is not null;

-- 2 · RLS: las funciones de propiedad aprenden que un plan puede ser de un grupo

create or replace function public.fn_periodization_managed_by_coach(p_periodization_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from periodizations p
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where p.id = p_periodization_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

create or replace function public.fn_mesocycle_managed_by_coach(p_meso_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from mesocycles meso
      join periodizations p on p.id = meso.periodization_id
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where meso.id = p_meso_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

create or replace function public.fn_microcycle_managed_by_coach(p_mc_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where mc.id = p_mc_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

-- La política de `periodizations` mira `athlete_id`; la del grupo va aparte.
drop policy if exists periodizations_group_owner on public.periodizations;
-- Con la función SECURITY DEFINER de 20261013090000 (una subconsulta a
-- athlete_groups volvería a entrar en el círculo de RLS que esa arregla).
create policy periodizations_group_owner on public.periodizations
  for all
  using (group_id is not null and public.fn_grupo_del_entrenador(group_id))
  with check (group_id is not null and public.fn_grupo_del_entrenador(group_id));

-- 3 · Los huecos del plan del grupo ---------------------------------------------

create table if not exists public.group_plan_slots (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  -- 1 = lunes … 7 = domingo, el día que el grupo lo hace.
  day_of_week smallint not null check (day_of_week between 1 and 7),
  -- Orden dentro del día (varias sesiones por día).
  orden smallint not null default 0,
  scheduled_time time,
  -- Código de disciplina (`disciplines.code`): natacion | ciclismo | carrera | gimnasio…
  discipline text not null check (char_length(discipline) between 1 and 40),
  zone text,
  -- La escalera: familia del catálogo + posición del peldaño (1-based) en la
  -- escalera de SU nivel. null en un hueco sin familia (texto libre, fijado).
  family_id uuid,
  peldano smallint check (peldano is null or peldano between 1 and 50),
  -- El entreno de referencia que él eligió al poner el hueco y su nivel (lo
  -- que se ve en la vista del grupo; el contenido si la familia no resuelve).
  workout_id integer references public.workouts(id) on delete set null,
  nivel_ref smallint check (nivel_ref is null or nivel_ref between 1 and 10),
  -- Texto libre (fuerza, «test en pista»…) cuando no hay entreno de catálogo.
  titulo text check (titulo is null or char_length(titulo) <= 200),
  fijado boolean not null default false,
  notas text check (notas is null or char_length(notas) <= 2000),
  revision integer not null default 1 check (revision >= 1),
  borrado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (workout_id is not null or titulo is not null)
);

create index if not exists group_plan_slots_plan_idx on public.group_plan_slots (periodization_id);
create index if not exists group_plan_slots_micro_idx on public.group_plan_slots (microcycle_id);

alter table public.group_plan_slots enable row level security;
drop policy if exists group_plan_slots_coach on public.group_plan_slots;
create policy group_plan_slots_coach on public.group_plan_slots
  for all
  using (public.fn_periodization_managed_by_coach(periodization_id))
  with check (public.fn_periodization_managed_by_coach(periodization_id));

-- 4 · Cada «Aplicar» es una versión ---------------------------------------------

create table if not exists public.group_plan_applications (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  version integer not null check (version >= 1),
  creado_por uuid default auth.uid() references auth.users(id) on delete set null,
  creado_en timestamptz not null default now(),
  -- Lo que dijo la vista previa (por atleta): cuántos entran, se quedan, se
  -- mueven, conflictos. Para el historial; no se vuelve a calcular.
  resumen jsonb not null default '{}'::jsonb,
  -- [{ athlete_id, periodization_id, lote_id }] — los lotes de deshacer.
  lotes jsonb not null default '[]'::jsonb,
  deshecho_en timestamptz,
  unique (periodization_id, version)
);

alter table public.group_plan_applications enable row level security;
drop policy if exists group_plan_applications_coach on public.group_plan_applications;
create policy group_plan_applications_coach on public.group_plan_applications
  for all
  using (public.fn_periodization_managed_by_coach(periodization_id))
  with check (public.fn_periodization_managed_by_coach(periodization_id));

-- 5 · El vínculo vivo en la fila del atleta --------------------------------------

alter table public.workout_assignments
  add column if not exists group_slot_id uuid references public.group_plan_slots(id) on delete set null,
  add column if not exists group_slot_revision integer,
  add column if not exists group_application_id uuid references public.group_plan_applications(id) on delete set null,
  add column if not exists grupo_aviso text check (grupo_aviso is null or char_length(grupo_aviso) <= 500);

create index if not exists workout_assignments_group_slot_idx
  on public.workout_assignments (group_slot_id) where group_slot_id is not null;

-- 6 · Lo cambiado a mano en un atleta (lápidas y overrides) ----------------------

create table if not exists public.group_slot_overrides (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  slot_id uuid not null references public.group_plan_slots(id) on delete cascade,
  tipo text not null check (tipo in ('quitado', 'cambiado', 'movido')),
  -- La fila del atleta afectada (null en una lápida: ya no existe). Sin FK a
  -- propósito: la lápida sobrevive al borrado de la fila.
  assignment_id uuid,
  -- La revisión del hueco que el entrenador tenía delante al cambiarlo (o la
  -- última que decidió mantener). Menor que `group_plan_slots.revision` =
  -- conflicto pendiente de decidir.
  revision_vista integer not null default 1,
  -- Lo que tenía el grupo para este atleta: { fecha, titulo, workout_id, disciplina, zona }.
  antes jsonb not null default '{}'::jsonb,
  -- Lo que tiene ahora: { fecha, titulo, workout_id } (null en una lápida).
  despues jsonb,
  creado_por uuid default auth.uid() references auth.users(id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (athlete_id, slot_id)
);

create index if not exists group_slot_overrides_slot_idx on public.group_slot_overrides (slot_id);

alter table public.group_slot_overrides enable row level security;
drop policy if exists group_slot_overrides_coach on public.group_slot_overrides;
create policy group_slot_overrides_coach on public.group_slot_overrides
  for all
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));

-- 7 · Los lotes de deshacer conocen la aplicación del grupo ---------------------

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'lotes_automaticos') then
    alter table public.lotes_automaticos drop constraint if exists lotes_automaticos_tipo_check;
    alter table public.lotes_automaticos add constraint lotes_automaticos_tipo_check
      check (tipo in ('rellenar', 'regenerar', 'completar_semana', 'duplicar', 'horizonte', 'grupo'));
  end if;
end $$;
