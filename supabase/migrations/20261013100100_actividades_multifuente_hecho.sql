-- =============================================================================
-- Actividades de varias fuentes · 2/2 — el «hecho» y el emparejado sobre las dos fuentes
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR las dos apps con la rama
--   `actividades-multifuente`, y DESPUÉS de 20261013100000 (usa sus columnas
--   `tss` y `manual_pair` de `intervals_activities`). El código nuevo entiende
--   `completed_by` / `actual_tss_source` = 'strava' y = 'actividad'; el viejo
--   (`components/athletes/pmc-tss-panel.tsx`) trataría 'actividad' como una
--   corrección del entrenador.
--
-- QUÉ
--   La regla de la base para «actividad» (diseño:
--   docs/specs/actividades-multifuente/diseno.md): una fila de
--   `intervals_activities` con `matched_strava_id` puesto NO es una actividad,
--   es una fuente más de la de Strava. Con eso:
--
--   1. `private.disciplina_de_deporte(text)` — UN sitio para el «deporte →
--      disciplina» del emparejado (antes, un CASE dentro de la función), con
--      los tipos que intervals.icu tiene y Strava no (OpenWaterSwim…).
--   2. `private.asignacion_ocupada(...)` — una asignación ya tomada por
--      CUALQUIER actividad (fila de Strava, o de intervals.icu sin gemela) no
--      se le da a otra.
--   3. `private.auto_match_activity_to_assignment(bigint)` — el de siempre,
--      con 1 y 2. `private.auto_match_intervals_activity(text)` — el mismo para
--      intervals.icu, y su RPC `public.auto_match_intervals_activity(text)` con
--      la misma comprobación de propiedad que la de Strava (20261011100500).
--   4. `private.sincronizar_hecho(uuid)` — la asignación se recalcula desde SUS
--      ACTIVIDADES: filas de Strava + filas de intervals.icu sin gemela. La
--      misma sesión por las dos vías cuenta UNA vez (TSS y fecha).
--   5. `private.trg_hecho_coherente()` — al quitar una corrección del
--      entrenador, el TSS vuelve a ser el de las actividades (las dos tablas).
--   6. Triggers en `intervals_activities`: antes de escribir, una fila con
--      gemela suelta su asignación; después, emparejado automático (o, al
--      enlazarse con su gemela, le PASA la asignación) y «hecho».
--   7. Trigger en `strava_activities`: cuando llega una actividad de Strava que
--      intervals.icu ya tenía con su id EXACTO (`strava_id`, o `source =
--      'STRAVA'` + `external_id`), las enlaza. Solo por id: la detección
--      aproximada vive en TypeScript (`lib/actividades/fusion.ts`) y la base
--      solo respeta el enlace.
--   8. `completed_by` y `actual_tss_source`: 'strava' → 'actividad' (venga de
--      la fuente que venga).
--
-- POR QUÉ
--   Decisión del dueño (2026-10-13): el motor no debe depender de Strava. Hasta
--   hoy solo una actividad de Strava daba una sesión por hecha; un atleta sin
--   Strava (todo por intervals.icu desde su Garmin/COROS) no completaba nada.
--
-- PRUEBA (2026-10-13, antes de aplicar)
--   `intervals_activities`: 0 filas → el backfill del final toca 0 filas.
--   Asignaciones con completed_by/actual_tss_source = 'strava': las que haya
--   (se renombran a 'actividad', sin tocar nada más).
--   Escenarios probados en un Postgres 16 local con el esquema mínimo
--   (scratchpad de la rama): solo Strava · solo intervals.icu · las dos
--   (intervals primero y Strava después, y al revés) · desenlazar · borrar
--   la de Strava · corrección del entrenador.
--
-- IDEMPOTENTE: `create or replace`, `drop trigger if exists`, restricciones
--   recreadas, y los UPDATE del renombrado no hacen nada la segunda vez.
--
-- CÓMO REVERTIR
--   1. drop trigger intervals_activities_antes, intervals_activities_auto_match,
--      intervals_activities_sincronizar_hecho on public.intervals_activities;
--      drop trigger strava_activities_vincular_intervals on public.strava_activities;
--   2. drop function public.auto_match_intervals_activity(text),
--      private.auto_match_intervals_activity(text), private.trg_intervals_antes(),
--      private.trg_intervals_auto_match(), private.trg_vincular_intervals(),
--      private.asignacion_ocupada(uuid, bigint, text), private.disciplina_de_deporte(text);
--   3. Restaurar los cuerpos de 20261011100500 (auto_match) y 20261011110100
--      (sincronizar_hecho, trg_hecho_coherente).
--   4. update public.workout_assignments set completed_by = 'strava' where completed_by = 'actividad';
--      update public.workout_assignments set actual_tss_source = 'strava' where actual_tss_source = 'actividad';
--      y las restricciones con ('athlete','coach','strava') / ('coach','strava').
-- =============================================================================

begin;

create schema if not exists private;

-- 1. Deporte → disciplina, en un sitio -----------------------------------------
create or replace function private.disciplina_de_deporte(p_deporte text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case p_deporte
    when 'Run' then 'carrera'
    when 'TrailRun' then 'carrera'
    when 'VirtualRun' then 'carrera'
    when 'Ride' then 'ciclismo'
    when 'VirtualRide' then 'ciclismo'
    when 'GravelRide' then 'ciclismo'
    when 'MountainBikeRide' then 'ciclismo'
    when 'EBikeRide' then 'ciclismo'
    when 'EMountainBikeRide' then 'ciclismo'
    when 'TrackRide' then 'ciclismo'
    when 'Cyclocross' then 'ciclismo'
    when 'Swim' then 'natacion'
    when 'OpenWaterSwim' then 'natacion'
    else null
  end
$$;

-- 2. ¿La asignación ya tiene actividad? ----------------------------------------
create or replace function private.asignacion_ocupada(
  p_assignment_id uuid,
  p_excepto_strava bigint,
  p_excepto_intervals text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
           select 1 from public.strava_activities sa
            where sa.matched_assignment_id = p_assignment_id
              and sa.id is distinct from p_excepto_strava
         )
      or exists (
           select 1 from public.intervals_activities ia
            where ia.matched_assignment_id = p_assignment_id
              and ia.matched_strava_id is null
              and ia.id is distinct from p_excepto_intervals
         )
$$;

revoke all on function private.asignacion_ocupada(uuid, bigint, text) from public, anon, authenticated;

-- La primera asignación libre de ese atleta, ese día y esa disciplina.
create or replace function private.asignacion_libre(
  p_athlete_id uuid,
  p_fecha date,
  p_disciplina text,
  p_excepto_strava bigint,
  p_excepto_intervals text
)
returns uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select wa.id
    from public.workout_assignments wa
    join public.microcycles    mc on mc.id = wa.microcycle_id
    join public.mesocycles     ms on ms.id = mc.mesocycle_id
    join public.periodizations p  on p.id  = ms.periodization_id
    join public.workouts       w  on w.id  = wa.workout_id
    join public.workout_blocks wb on wb.id = w.block_id
    join public.disciplines    d  on d.id  = wb.discipline_id
   where p.athlete_id      = p_athlete_id
     and wa.scheduled_date = p_fecha
     and d.code            = p_disciplina
     and not private.asignacion_ocupada(wa.id, p_excepto_strava, p_excepto_intervals)
   order by wa.scheduled_date asc
   limit 1
$$;

revoke all on function private.asignacion_libre(uuid, date, text, bigint, text) from public, anon, authenticated;

-- 3. El emparejado automático, para las dos fuentes ----------------------------
create or replace function private.auto_match_activity_to_assignment(p_activity_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete_id uuid;
  v_date       date;
  v_discipline text;
  v_manual     boolean;
begin
  select a.athlete_id,
         (a.start_date_local at time zone 'UTC')::date,
         private.disciplina_de_deporte(a.sport_type),
         coalesce(a.manual_pair, false)
    into v_athlete_id, v_date, v_discipline, v_manual
    from public.strava_activities a
   where a.id = p_activity_id;

  -- Nunca se pisa un emparejado a mano.
  if v_manual then return; end if;
  if v_discipline is null then return; end if;
  if v_athlete_id is null or v_date is null then return; end if;

  update public.strava_activities
     set matched_assignment_id =
           private.asignacion_libre(v_athlete_id, v_date, v_discipline, p_activity_id, null)
   where id = p_activity_id;
end;
$$;

revoke all on function private.auto_match_activity_to_assignment(bigint) from public, anon, authenticated;
grant execute on function private.auto_match_activity_to_assignment(bigint) to service_role;

create or replace function private.auto_match_intervals_activity(p_activity_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete_id uuid;
  v_date       date;
  v_discipline text;
  v_manual     boolean;
  v_gemela     bigint;
begin
  select a.athlete_id,
         (a.start_date_local at time zone 'UTC')::date,
         private.disciplina_de_deporte(a.type),
         coalesce(a.manual_pair, false),
         a.matched_strava_id
    into v_athlete_id, v_date, v_discipline, v_manual, v_gemela
    from public.intervals_activities a
   where a.id = p_activity_id;

  -- Con gemela de Strava no es una actividad: la emparejada es la gemela.
  if v_gemela is not null then return; end if;
  if v_manual then return; end if;
  if v_discipline is null then return; end if;
  if v_athlete_id is null or v_date is null then return; end if;

  update public.intervals_activities
     set matched_assignment_id =
           private.asignacion_libre(v_athlete_id, v_date, v_discipline, null, p_activity_id)
   where id = p_activity_id;
end;
$$;

revoke all on function private.auto_match_intervals_activity(text) from public, anon, authenticated;
grant execute on function private.auto_match_intervals_activity(text) to service_role;

-- La RPC: solo el atleta dueño o su entrenador (como la de Strava).
create or replace function public.auto_match_intervals_activity(p_activity_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid  uuid := auth.uid();
  v_role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
begin
  if v_uid is null then
    if v_role is distinct from 'service_role'
       and nullif(current_setting('request.jwt.claims', true), '') is not null then
      raise exception 'sin permiso sobre la actividad %', p_activity_id
        using errcode = '42501';
    end if;
  elsif not exists (
    select 1
      from public.intervals_activities ia
      join public.athletes a on a.id = ia.athlete_id
     where ia.id = p_activity_id
       and (a.user_id = v_uid or a.coach_id = v_uid)
  ) then
    raise exception 'sin permiso sobre la actividad %', p_activity_id
      using errcode = '42501';
  end if;

  perform private.auto_match_intervals_activity(p_activity_id);
end;
$$;

revoke all on function public.auto_match_intervals_activity(text) from public, anon;
grant execute on function public.auto_match_intervals_activity(text) to authenticated, service_role;

-- 8a. 'strava' → 'actividad' (antes de las funciones que escriben el valor nuevo)
alter table public.workout_assignments
  drop constraint if exists workout_assignments_completed_by_chk,
  drop constraint if exists workout_assignments_actual_tss_source_chk;

update public.workout_assignments set completed_by = 'actividad' where completed_by = 'strava';
update public.workout_assignments set actual_tss_source = 'actividad' where actual_tss_source = 'strava';

alter table public.workout_assignments
  add constraint workout_assignments_completed_by_chk
    check (completed_by is null or completed_by in ('athlete', 'coach', 'actividad')),
  add constraint workout_assignments_actual_tss_source_chk
    check (actual_tss_source is null or actual_tss_source in ('coach', 'actividad'));

comment on column public.workout_assignments.completed_by is
  'Quién la dio por hecha: athlete (su RPC), coach (su app), actividad (emparejado con una actividad, de Strava o de intervals.icu). NULL si no está hecha o si es anterior a 2026-10-11.';
comment on column public.workout_assignments.actual_tss_source is
  'De dónde sale actual_tss: coach (corrección a mano, manda) o actividad (suma de las actividades emparejadas, de cualquier fuente; se recalcula sola).';

-- 4. La asignación, recalculada desde SUS ACTIVIDADES -------------------------
create or replace function private.sincronizar_hecho(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_n      integer;
  v_tss    numeric;
  v_inicio timestamptz;
begin
  if p_assignment_id is null then
    return;
  end if;

  -- Las actividades: filas de Strava + filas de intervals.icu SIN gemela (la
  -- que tiene gemela es la misma sesión que su fila de Strava: no se cuenta).
  select count(*), sum(x.tss), min(x.start_date_local)
    into v_n, v_tss, v_inicio
    from (
      select sa.tss, sa.start_date_local
        from public.strava_activities sa
       where sa.matched_assignment_id = p_assignment_id
      union all
      select ia.tss, ia.start_date_local
        from public.intervals_activities ia
       where ia.matched_assignment_id = p_assignment_id
         and ia.matched_strava_id is null
    ) x;

  perform set_config('entrenos.sincronizando_hecho', 'on', true);

  if v_n > 0 then
    update public.workout_assignments wa
       set status            = case when wa.status = 'skipped' then 'skipped' else 'completed' end,
           completed_at      = case when wa.status = 'skipped' then null else v_inicio end,
           completed_by      = case
                                 when wa.status = 'skipped' then null
                                 when wa.status = 'completed' and wa.completed_by in ('athlete', 'coach') then wa.completed_by
                                 else 'actividad'
                               end,
           actual_tss        = case when wa.actual_tss_source = 'coach' then wa.actual_tss else v_tss end,
           actual_tss_source = case
                                 when wa.actual_tss_source = 'coach' then 'coach'
                                 when v_tss is null then null
                                 else 'actividad'
                               end
     where wa.id = p_assignment_id;
  else
    update public.workout_assignments wa
       set actual_tss        = case when wa.actual_tss_source = 'actividad' then null else wa.actual_tss end,
           actual_tss_source = case when wa.actual_tss_source = 'actividad' then null else wa.actual_tss_source end,
           status            = case when wa.completed_by = 'actividad' then 'planned' else wa.status end,
           completed_at      = case when wa.completed_by = 'actividad' then null else wa.completed_at end,
           completed_by      = case when wa.completed_by = 'actividad' then null else wa.completed_by end
     where wa.id = p_assignment_id
       and (wa.actual_tss_source = 'actividad' or wa.completed_by = 'actividad');
  end if;

  perform set_config('entrenos.sincronizando_hecho', 'off', true);
end;
$$;

revoke all on function private.sincronizar_hecho(uuid) from public, anon, authenticated;
grant execute on function private.sincronizar_hecho(uuid) to service_role;

-- 5. Quitar una corrección devuelve el TSS de las actividades -----------------
create or replace function private.trg_hecho_coherente()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_sync boolean := coalesce(current_setting('entrenos.sincronizando_hecho', true), '') = 'on';
begin
  -- Quien solo toca completed_at (la corrección a mano del entrenador lo hacía
  -- así) está diciendo «hecho» / «no hecho»: el status le sigue.
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    if old.completed_at is null and new.completed_at is not null then
      new.status := 'completed';
    elsif old.completed_at is not null and new.completed_at is null and old.status = 'completed' then
      new.status := 'planned';
    end if;
  end if;

  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
    if new.completed_by is null and not v_sync and auth.uid() is not null then
      -- El atleta llega por su RPC, que se identifica; cualquier otra
      -- escritura con sesión es la app del entrenador.
      new.completed_by := 'coach';
    end if;
  else
    new.completed_at := null;
    new.completed_by := null;
  end if;

  if new.actual_tss is null then
    new.actual_tss_source := null;
  elsif not v_sync then
    -- Un TSS escrito fuera del emparejado sin decir de dónde es la corrección
    -- del entrenador (`upsertActualTss` era y es su único escritor).
    if tg_op = 'INSERT' then
      new.actual_tss_source := coalesce(new.actual_tss_source, 'coach');
    elsif new.actual_tss is distinct from old.actual_tss
          and new.actual_tss_source is not distinct from old.actual_tss_source then
      new.actual_tss_source := 'coach';
    end if;
  end if;

  -- Si se QUITA la corrección y la sesión tiene actividades emparejadas, el
  -- TSS vuelve a ser el de sus actividades (de cualquier fuente), no un hueco.
  if tg_op = 'UPDATE' and not v_sync
     and old.actual_tss is not null and new.actual_tss is null then
    select sum(x.tss), case when count(x.tss) > 0 then 'actividad' end
      into new.actual_tss, new.actual_tss_source
      from (
        select sa.tss from public.strava_activities sa
         where sa.matched_assignment_id = new.id
        union all
        select ia.tss from public.intervals_activities ia
         where ia.matched_assignment_id = new.id
           and ia.matched_strava_id is null
      ) x;
  end if;

  return new;
end;
$$;

-- 6. Triggers en intervals_activities -----------------------------------------

-- Antes de escribir: una fila con gemela de Strava no es una actividad, así
-- que no puede tener asignación (la tiene, si acaso, su gemela).
create or replace function private.trg_intervals_antes()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if new.matched_strava_id is not null then
    new.matched_assignment_id := null;
    new.manual_pair := false;
  end if;
  return new;
end;
$$;

drop trigger if exists intervals_activities_antes on public.intervals_activities;
create trigger intervals_activities_antes
  before insert or update on public.intervals_activities
  for each row execute function private.trg_intervals_antes();

-- Después: al ENLAZARSE con su gemela, le pasa la asignación que tenía (la
-- sesión sigue hecha, por una sola actividad); si no tiene gemela, emparejado
-- automático. Al perder la gemela (se borró la de Strava: la FK pone NULL),
-- vuelve a ser una actividad y se empareja sola.
create or replace function private.trg_intervals_auto_match()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.matched_strava_id is not null then
    if tg_op = 'UPDATE' and old.matched_strava_id is null and old.matched_assignment_id is not null then
      -- La gemela toma la asignación, salvo que la tenga puesta A MANO.
      update public.strava_activities sa
         set matched_assignment_id = old.matched_assignment_id,
             manual_pair = coalesce(old.manual_pair, false)
       where sa.id = new.matched_strava_id
         and not coalesce(sa.manual_pair, false)
         and sa.matched_assignment_id is distinct from old.matched_assignment_id;
    end if;
    return null;
  end if;

  perform private.auto_match_intervals_activity(new.id);
  return null;
end;
$$;

revoke all on function private.trg_intervals_auto_match() from public, anon, authenticated;

drop trigger if exists intervals_activities_auto_match on public.intervals_activities;
create trigger intervals_activities_auto_match
  after insert or update of type, start_date_local, athlete_id, manual_pair, matched_strava_id
  on public.intervals_activities
  for each row execute function private.trg_intervals_auto_match();

-- El «hecho»: el mismo disparador que el de Strava (solo mira
-- matched_assignment_id de OLD y NEW, sirve para las dos tablas).
drop trigger if exists intervals_activities_sincronizar_hecho on public.intervals_activities;
create trigger intervals_activities_sincronizar_hecho
  after insert or delete or update of matched_assignment_id, tss, start_date_local, matched_strava_id
  on public.intervals_activities
  for each row execute function private.trg_sincronizar_hecho();

-- 7. Strava llega DESPUÉS: enlace exacto por id --------------------------------
create or replace function private.trg_vincular_intervals()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  update public.intervals_activities ia
     set matched_strava_id = new.id
   where ia.athlete_id = new.athlete_id
     and ia.matched_strava_id is null
     and (ia.strava_id = new.id::text
          or (ia.source = 'STRAVA' and ia.external_id = new.id::text));
  return null;
end;
$$;

revoke all on function private.trg_vincular_intervals() from public, anon, authenticated;

drop trigger if exists strava_activities_vincular_intervals on public.strava_activities;
create trigger strava_activities_vincular_intervals
  after insert on public.strava_activities
  for each row execute function private.trg_vincular_intervals();

-- 9. Backfill (idempotente; hoy 0 filas en intervals_activities) --------------
-- Enlaces exactos que ya existan…
update public.intervals_activities ia
   set matched_strava_id = sa.id
  from public.strava_activities sa
 where ia.matched_strava_id is null
   and sa.athlete_id = ia.athlete_id
   and (ia.strava_id = sa.id::text or (ia.source = 'STRAVA' and ia.external_id = sa.id::text));

-- …y el emparejado de las que no tienen gemela ni asignación.
select private.auto_match_intervals_activity(ia.id)
  from public.intervals_activities ia
 where ia.matched_strava_id is null
   and ia.matched_assignment_id is null
   and not ia.manual_pair;

commit;
