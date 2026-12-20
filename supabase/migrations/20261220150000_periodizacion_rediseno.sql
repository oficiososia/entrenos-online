-- Periodización rediseñada — lo que piden de la base de datos las fases 4, 6,
-- 8, 9 y 10 (20-dic-2026). NO APLICADA: se aprueba de una vez.
--
-- Plan: docs/periodizacion-plan.md. Deshacer: REVERTIR_NO_APLICADA_periodizacion_rediseno.sql.
-- Tests: lib/temporada/migracion-periodizacion-rediseno.test.ts (PGlite).
--
-- Qué hace (todo son columnas nuevas nulas o con valor por defecto y una
-- tabla nueva; no reescribe ninguna fila ni toca `athlete_groups`):
--
--   Fase 4 · Los cambios del grupo llegan solos, con aviso
--     · `group_plan_applications.automatica`: la aplicación la hizo la app al
--       guardar en el grupo (no un «Aplicar» a mano).
--     · `group_plan_avisos_vistos`: qué atleta (su Temporada) ya vio el aviso
--       de una aplicación («El grupo cambió 3 sesiones el 20-dic»).
--   Fase 6 · Sesiones opcionales
--     · `workout_assignments.opcional` y `group_plan_slots.opcional` (viaja
--       del grupo al atleta): no cuentan como no hechas ni suman al previsto.
--   Fase 8 · Bloques anclados a la carrera A
--     · `periodizations.carrera_ancla_id` + `carrera_ancla_fecha`: la carrera
--       A de la temporada y la fecha con la que se anclaron los bloques; si la
--       carrera cambia de fecha, la app propone moverlos (nunca solo).
--   Fase 9 · Envío continuo al reloj
--     · `periodizations.horizonte_semanas` (1–8; null = el de la app, 2):
--       cuántas semanas por delante se mandan solas a intervals.icu.
--   Fase 10 · «Últimos cambios» por temporada
--     · `temporada_instantaneas`: la temporada ENTERA antes de un cambio, para
--       deshacerlo aunque se recargue. La fila de la lista va en la tabla
--       genérica `ultimos_cambios` (ámbito `periodizacion`, la crea la
--       biblioteca en 20261220120000_ultimos_cambios.sql) con
--       `deshacer = {"instantanea_id": …}`: aquí no hay una segunda lista.
--
-- Acceso: las columnas heredan las políticas de su tabla. Las dos tablas
-- nuevas son del entrenador del plan o del atleta (las funciones de siempre,
-- `fn_periodization_managed_by_coach` y `fn_athlete_managed_by_coach`).

begin;

-- Fase 4 ----------------------------------------------------------------------

alter table public.group_plan_applications
  add column if not exists automatica boolean not null default false;

comment on column public.group_plan_applications.automatica is
  'La aplicó la app al guardar un cambio del grupo (fase 4), no un «Aplicar» a mano.';

create table if not exists public.group_plan_avisos_vistos (
  application_id uuid not null references public.group_plan_applications(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  visto_en timestamptz not null default now(),
  primary key (application_id, athlete_id)
);

comment on table public.group_plan_avisos_vistos is
  'Qué atleta (en su Temporada) ya vio el aviso de una aplicación del plan de su grupo.';

alter table public.group_plan_avisos_vistos enable row level security;
create policy group_plan_avisos_vistos_coach on public.group_plan_avisos_vistos
  for all to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));
revoke all on public.group_plan_avisos_vistos from anon;
grant select, insert, delete on public.group_plan_avisos_vistos to authenticated;
grant all on public.group_plan_avisos_vistos to service_role;

-- Fase 6 ----------------------------------------------------------------------

alter table public.workout_assignments
  add column if not exists opcional boolean not null default false;
alter table public.group_plan_slots
  add column if not exists opcional boolean not null default false;

comment on column public.workout_assignments.opcional is
  'Sesión opcional: no cuenta como no hecha ni suma al volumen previsto (fase 6).';
comment on column public.group_plan_slots.opcional is
  'Sesión opcional del grupo: llega opcional a cada atleta (fase 6).';

-- Fase 8 ----------------------------------------------------------------------

alter table public.periodizations
  add column if not exists carrera_ancla_id uuid references public.carreras(id) on delete set null,
  add column if not exists carrera_ancla_fecha date;

-- Sin carrera no hay fecha de anclaje (borrar la carrera deja la fecha: la app
-- la limpia al proponer qué hacer).
alter table public.periodizations
  add constraint periodizations_ancla_con_fecha
  check (carrera_ancla_id is null or carrera_ancla_fecha is not null);

comment on column public.periodizations.carrera_ancla_id is
  'La carrera A a la que se anclan los bloques de la temporada (fase 8).';
comment on column public.periodizations.carrera_ancla_fecha is
  'La fecha de la carrera A cuando se anclaron los bloques: si la carrera se mueve, la app lo detecta.';

create index if not exists periodizations_carrera_ancla_idx
  on public.periodizations (carrera_ancla_id) where carrera_ancla_id is not null;

-- Fase 9 ----------------------------------------------------------------------

alter table public.periodizations
  add column if not exists horizonte_semanas smallint
  check (horizonte_semanas is null or horizonte_semanas between 1 and 8);

comment on column public.periodizations.horizonte_semanas is
  'Semanas por delante que se mandan solas al reloj (fase 9). null = las de la app (2).';

-- Fase 10 ---------------------------------------------------------------------

create table if not exists public.temporada_instantaneas (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- La temporada entera (bloques, semanas, sesiones) tal como estaba ANTES.
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object'),
  created_at timestamptz not null default now()
);

comment on table public.temporada_instantaneas is
  'La temporada entera antes de un cambio (fase 10). La lista de «Últimos cambios» la apunta con deshacer = {"instantanea_id": …}.';

create index if not exists temporada_instantaneas_plan_fecha
  on public.temporada_instantaneas (periodization_id, created_at desc);

alter table public.temporada_instantaneas enable row level security;
create policy temporada_instantaneas_select on public.temporada_instantaneas
  for select to authenticated
  using (owner_id = (select auth.uid()) and public.fn_periodization_managed_by_coach(periodization_id));
create policy temporada_instantaneas_insert on public.temporada_instantaneas
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.fn_periodization_managed_by_coach(periodization_id));
create policy temporada_instantaneas_delete on public.temporada_instantaneas
  for delete to authenticated
  using (owner_id = (select auth.uid()));
-- Lo guardado no se reescribe: sin UPDATE.
revoke all on public.temporada_instantaneas from anon, authenticated;
grant select, insert, delete on public.temporada_instantaneas to authenticated;
grant all on public.temporada_instantaneas to service_role;

commit;
