/**
 * SOLO DE TESTS. El esquema mínimo de producción (28-oct-2026) que tocan las
 * migraciones del «hecho» —casar actividades con la sesión del día y su
 * carga—, para ejecutarlas DE VERDAD sobre PGlite:
 * `migracion-casar-libres.test.ts` (20261028120000) y
 * `migracion-carga-nuestra.test.ts` (20261028140000).
 */
export const ANA = "10000000-0000-0000-0000-000000000001";
export const LUIS = "10000000-0000-0000-0000-000000000002";
export const MC_ANA = "30000000-0000-0000-0000-000000000001";
export const MC_LUIS = "30000000-0000-0000-0000-000000000002";

export const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.athletes (id uuid primary key);
create table public.periodizations (id uuid primary key default gen_random_uuid(), athlete_id uuid not null references public.athletes(id));
create table public.mesocycles (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id));
create table public.microcycles (id uuid primary key, mesocycle_id uuid not null references public.mesocycles(id));
create table public.disciplines (id integer primary key, code text not null);
create table public.workout_blocks (id integer primary key, discipline_id integer references public.disciplines(id), target_duration_seconds integer);
create table public.workouts (id integer primary key, block_id integer references public.workout_blocks(id));
create table public.workout_sessions (id uuid primary key, discipline_id integer references public.disciplines(id), total_duration_estimate_s integer);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time time,
  workout_id integer references public.workouts(id),
  session_id uuid references public.workout_sessions(id),
  custom_description text,
  status text not null default 'planned',
  generated_status text,
  planned_duration_s integer,
  actual_tss numeric,
  actual_tss_source text,
  completed_at timestamptz,
  completed_by text,
  created_at timestamptz not null default now()
);
create table public.strength_session_items (id uuid primary key default gen_random_uuid(), assignment_id uuid references public.workout_assignments(id) on delete cascade);
create table public.intervals_activities (
  id text primary key,
  athlete_id uuid references public.athletes(id) on delete cascade,
  start_date_local timestamptz,
  type text,
  moving_time_s integer,
  elapsed_time_s integer,
  tss numeric,
  training_load integer,
  manual_pair boolean not null default false,
  matched_assignment_id uuid references public.workout_assignments(id) on delete set null
);

insert into public.disciplines values (1, 'natacion'), (2, 'ciclismo'), (3, 'carrera'), (4, 'gimnasio');
insert into public.workout_blocks values (10, 3, 3600), (20, 2, 5400);
insert into public.workouts values (100, 10), (200, 20);
insert into public.athletes values ('${ANA}'), ('${LUIS}');
with p as (insert into public.periodizations (athlete_id) values ('${ANA}') returning id),
     m as (insert into public.mesocycles (periodization_id) select id from p returning id)
insert into public.microcycles select '${MC_ANA}', id from m;
with p as (insert into public.periodizations (athlete_id) values ('${LUIS}') returning id),
     m as (insert into public.mesocycles (periodization_id) select id from p returning id)
insert into public.microcycles select '${MC_LUIS}', id from m;

-- Lo que hay en producción el 28-oct (20261024180000_retira_strava.sql).
create or replace function private.asignacion_ocupada(p_assignment_id uuid, p_excepto_intervals text)
returns boolean language sql stable security definer set search_path to 'public', 'pg_catalog' as $function$
  select exists (
    select 1 from public.intervals_activities ia
     where ia.matched_assignment_id = p_assignment_id
       and ia.id is distinct from p_excepto_intervals
  )
$function$;
create or replace function private.asignacion_libre(p_athlete_id uuid, p_fecha date, p_disciplina text, p_excepto_intervals text)
returns uuid language sql stable as $$ select null::uuid $$;
create or replace function private.trg_intervals_auto_match()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_catalog' as $function$
begin
  perform private.auto_match_intervals_activity(new.id);
  return null;
end;
$function$;
create or replace function private.trg_sincronizar_hecho()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_catalog' as $function$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.sincronizar_hecho(old.matched_assignment_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and new.matched_assignment_id is distinct from
         (case when tg_op = 'UPDATE' then old.matched_assignment_id end) then
    perform private.sincronizar_hecho(new.matched_assignment_id);
  end if;
  return null;
end;
$function$;
-- Se crean aquí para que existan los triggers; la migración las reemplaza.
create or replace function private.auto_match_intervals_activity(p_activity_id text) returns void language sql as $$ select $$;
create or replace function private.sincronizar_hecho(p_assignment_id uuid) returns void language sql as $$ select $$;
create or replace function private.trg_hecho_coherente() returns trigger language plpgsql as $$ begin return new; end $$;

create trigger intervals_activities_auto_match
  after insert or update of type, start_date_local, athlete_id, manual_pair
  on public.intervals_activities
  for each row execute function private.trg_intervals_auto_match();
create trigger intervals_activities_sincronizar_hecho
  after insert or delete or update of matched_assignment_id, tss, start_date_local
  on public.intervals_activities
  for each row execute function private.trg_sincronizar_hecho();
create trigger workout_assignments_hecho_coherente
  before insert or update on public.workout_assignments
  for each row execute function private.trg_hecho_coherente();
`;
