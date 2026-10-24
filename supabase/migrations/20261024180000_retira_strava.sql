-- =============================================================================
-- RETIRA STRAVA DEL PRODUCTO (decisión del dueño, 24-oct-2026)
--
-- Por qué: la API Policy de Strava prohíbe mostrar sus datos a terceros (el
-- entrenador), cachearlos más de 7 días y usarlos con IA. Lo hecho sale desde
-- ahora de TrainingPeaks (importado) e intervals.icu (y, más adelante, Garmin
-- directo). El código de las dos apps ya no lee ni escribe nada de aquí.
--
-- NO SE APLICA POR EL CONECTOR (rechaza DROP/DELETE): lo pega el dueño en el
-- SQL Editor de Supabase, ENTERO y en este orden.
--
-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ ANTES DE PEGAR ESTO: revocar los tokens en Strava. Borrar la fila de      │
-- │ `strava_connections` NO revoca nada en Strava: la autorización seguiría   │
-- │ viva en la cuenta del atleta. Por cada conexión hay que llamar a          │
-- │   POST https://www.strava.com/oauth/deauthorize  (access_token=…)         │
-- │ Lo hace `scripts/revocar-strava.ts` (en seco por defecto; `--de-verdad`   │
-- │ para revocar). Medido el 24-oct: 1 conexión.                              │
-- └──────────────────────────────────────────────────────────────────────────┘
--
-- Lo que se pierde (medido el 24-oct): 87 actividades de Strava de 1 atleta
-- (28-mar → 29-ago-2026), 66 de ellas con sesión de TrainingPeaks el mismo
-- día (esas siguen contando por TrainingPeaks); 23 filas de detalle (streams,
-- zonas, mejores esfuerzos), 1 fila de meta y 1 conexión. Las sesiones del
-- plan que quedaron «hechas» SOLO por una actividad de Strava vuelven a
-- «planificada» al borrarla (el trigger de «hecho» recalcula; lo marcado a
-- mano por el entrenador o el atleta no se toca).
--
-- Va en una transacción: o entra todo o nada.
-- =============================================================================

begin;

-- 1. El «hecho» y el emparejado dejan de mirar Strava -------------------------
--    (antes de borrar las filas: los triggers de borrado recalculan con esto)

create or replace function private.asignacion_ocupada(
  p_assignment_id uuid,
  p_excepto_intervals text
)
returns boolean
language sql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
  select exists (
    select 1 from public.intervals_activities ia
     where ia.matched_assignment_id = p_assignment_id
       and ia.id is distinct from p_excepto_intervals
  )
$function$;

create or replace function private.asignacion_libre(
  p_athlete_id uuid,
  p_fecha date,
  p_disciplina text,
  p_excepto_intervals text
)
returns uuid
language sql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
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
     and not private.asignacion_ocupada(wa.id, p_excepto_intervals)
   order by wa.scheduled_date asc
   limit 1
$function$;

create or replace function private.auto_match_intervals_activity(p_activity_id text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_athlete_id uuid;
  v_date       date;
  v_discipline text;
  v_manual     boolean;
begin
  select a.athlete_id,
         (a.start_date_local at time zone 'UTC')::date,
         private.disciplina_de_deporte(a.type),
         coalesce(a.manual_pair, false)
    into v_athlete_id, v_date, v_discipline, v_manual
    from public.intervals_activities a
   where a.id = p_activity_id;

  if v_manual then return; end if;
  if v_discipline is null then return; end if;
  if v_athlete_id is null or v_date is null then return; end if;

  update public.intervals_activities
     set matched_assignment_id =
           private.asignacion_libre(v_athlete_id, v_date, v_discipline, p_activity_id)
   where id = p_activity_id;
end;
$function$;

create or replace function private.trg_intervals_auto_match()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.auto_match_intervals_activity(new.id);
  return null;
end;
$function$;

create or replace function private.sincronizar_hecho(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_n      integer;
  v_tss    numeric;
  v_inicio timestamptz;
begin
  if p_assignment_id is null then
    return;
  end if;

  -- Las actividades emparejadas (hoy, solo intervals.icu: Strava se retiró el
  -- 24-oct-2026; TrainingPeaks no se empareja con el plan).
  select count(*), sum(ia.tss), min(ia.start_date_local)
    into v_n, v_tss, v_inicio
    from public.intervals_activities ia
   where ia.matched_assignment_id = p_assignment_id;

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
$function$;

create or replace function private.trg_hecho_coherente()
returns trigger
language plpgsql
set search_path to 'public', 'pg_catalog'
as $function$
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
  -- TSS vuelve a ser el de sus actividades, no un hueco.
  if tg_op = 'UPDATE' and not v_sync
     and old.actual_tss is not null and new.actual_tss is null then
    select sum(ia.tss), case when count(ia.tss) > 0 then 'actividad' end
      into new.actual_tss, new.actual_tss_source
      from public.intervals_activities ia
     where ia.matched_assignment_id = new.id;
  end if;

  return new;
end;
$function$;

-- Las firmas viejas (con `p_excepto_strava`) ya no las llama nadie.
drop function if exists private.asignacion_libre(uuid, date, text, bigint, text);
drop function if exists private.asignacion_ocupada(uuid, bigint, text);

-- El «antes» de intervals.icu solo existía para soltar la asignación de una
-- fila con gemela de Strava.
drop trigger if exists intervals_activities_antes on public.intervals_activities;
drop function if exists private.trg_intervals_antes();

-- 2. Borrar los datos (los triggers de «hecho» de strava_activities recalculan
--    cada sesión emparejada con la función nueva) --------------------------------

delete from public.strava_activity_details;
delete from public.strava_activities;
delete from public.strava_athlete_meta;
delete from public.strava_connections;
delete from private.webhook_secrets where name = 'strava_webhook';

-- 3. Quitar tablas, triggers, funciones y RPC de Strava ------------------------

-- Los dos triggers de intervals.icu nombran matched_strava_id en su UPDATE OF:
-- se rehacen sin esa columna antes de quitarla (si no, 2BP01).
drop trigger if exists intervals_activities_auto_match on public.intervals_activities;
create trigger intervals_activities_auto_match
  after insert or update of type, start_date_local, athlete_id, manual_pair
  on public.intervals_activities
  for each row execute function private.trg_intervals_auto_match();
drop trigger if exists intervals_activities_sincronizar_hecho on public.intervals_activities;
create trigger intervals_activities_sincronizar_hecho
  after insert or delete or update of matched_assignment_id, tss, start_date_local
  on public.intervals_activities
  for each row execute function private.trg_sincronizar_hecho();

-- El enlace de intervals.icu con su gemela de Strava (y su índice).
alter table public.intervals_activities drop column if exists matched_strava_id;
alter table public.intervals_activities drop column if exists strava_id;

-- Las tablas (con sus triggers, policies, índices y FKs).
drop table if exists public.strava_activity_details;
drop table if exists public.strava_activities;
drop table if exists public.strava_athlete_meta;
drop table if exists public.strava_connections;

-- Las funciones de sus triggers.
drop function if exists private.trg_vincular_intervals();
drop function if exists public.trg_auto_match_activity();

-- El emparejado de Strava.
drop function if exists public.auto_match_activity_to_assignment(bigint);
drop function if exists private.auto_match_activity_to_assignment(bigint);

-- Las RPC de la conexión y la sincronización (app del atleta).
drop function if exists public.strava_disconnect();
drop function if exists public.strava_get_tokens();
drop function if exists public.strava_save_connection(bigint, text, text, timestamptz, text);
drop function if exists public.strava_status();
drop function if exists public.strava_update_tokens(text, text, timestamptz);
drop function if exists public.strava_upsert_activity(bigint, timestamptz, timestamptz, text, text, numeric, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, boolean, boolean, boolean, numeric, numeric, numeric, numeric, boolean);
drop function if exists public.strava_upsert_activity_details(bigint, text, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb);
drop function if exists public.strava_upsert_athlete_meta(jsonb, jsonb, jsonb);

-- Las RPC del webhook de Strava.
drop function if exists public.strava_webhook_activity_fetched_at(text, bigint, bigint);
drop function if exists public.strava_webhook_activity_weather(text, bigint, bigint);
drop function if exists public.strava_webhook_delete_activity(text, bigint, bigint);
drop function if exists public.strava_webhook_delete_connection(text, bigint);
drop function if exists public.strava_webhook_get_connection(text, bigint);
drop function if exists public.strava_webhook_resolve_athlete(text, bigint);
drop function if exists public.strava_webhook_update_tokens(text, bigint, text, text, timestamptz);
drop function if exists public.strava_webhook_update_weather(text, bigint, bigint, jsonb);
drop function if exists public.strava_webhook_upsert_activity(text, bigint, bigint, timestamptz, timestamptz, text, text, numeric, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, boolean, boolean, boolean, boolean, numeric, numeric, text, integer, text, text, text);
drop function if exists public.strava_webhook_upsert_activity_details(text, bigint, bigint, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb);

-- `private.assert_webhook_secret` y `private.webhook_secrets` se QUEDAN: son
-- genéricos (nombre + sha256) y los reutiliza la traída de intervals.icu
-- (`icu_traida_*`, migración 20261024170000). Solo cambian sus mensajes, que
-- decían «strava webhook».
create or replace function private.assert_webhook_secret(p_name text, p_secret text)
returns void
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_expected bytea;
begin
  select secret_sha256 into v_expected
  from private.webhook_secrets
  where name = p_name;

  if v_expected is null then
    raise exception 'webhook %: secret not configured', p_name
      using errcode = '28000';
  end if;

  if p_secret is null or length(p_secret) = 0 then
    raise exception 'webhook %: unauthorized', p_name
      using errcode = '28000';
  end if;

  if extensions.digest(p_secret, 'sha256') <> v_expected then
    raise exception 'webhook %: unauthorized', p_name
      using errcode = '28000';
  end if;
end;
$function$;

-- 4. Comprobación: nada de Strava en pie ---------------------------------------
do $$
declare v_n int;
begin
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosrc ilike '%strava_activities%';
  if v_n > 0 then
    raise exception 'retira_strava: quedan % funciones que leen strava_activities', v_n;
  end if;
end $$;

commit;
