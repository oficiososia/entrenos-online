-- =============================================================================
-- Lote 5 (BD) · 6/6 — auto_match_activity_to_assignment comprueba de quién es la actividad
-- =============================================================================
--
-- QUÉ
--   Parte la función en dos:
--     · private.auto_match_activity_to_assignment(bigint) — el emparejado de
--       siempre, cuerpo idéntico, SIN comprobación y SIN exposición: vive en
--       `private` (PostgREST no la sirve) y solo la ejecutan postgres y
--       service_role.
--     · public.auto_match_activity_to_assignment(bigint) — la RPC que llaman las
--       dos apps, misma firma. Ahora comprueba que quien llama es el ATLETA
--       dueño de la actividad (athletes.user_id) o su ENTRENADOR
--       (athletes.coach_id) y, si lo es, delega en la privada.
--   El trigger `strava_activities_auto_match` (trg_auto_match_activity) pasa a
--   SECURITY DEFINER y llama directamente a la privada.
--
-- POR QUÉ (agujero)
--   La pública era SECURITY DEFINER y no miraba propiedad: cualquier usuario
--   con sesión (un atleta cualquiera) podía re-emparejar por id la actividad de
--   otro atleta y moverle `matched_assignment_id`. Las RLS no cuentan dentro de
--   una DEFINER.
--
-- POR QUÉ NO ROMPE EL WEBHOOK NI LA SINCRONIZACIÓN
--   Nadie con clave anon llama a la RPC: el webhook de Strava
--   (entrenos-atleta/lib/strava/webhook.ts) solo llama a las strava_webhook_*,
--   que verifican el secreto y escriben `strava_activities`; el emparejado le
--   llega por el TRIGGER. Ese camino ya no pasa por la pública: el trigger
--   (ahora DEFINER, propietario postgres) llama a la privada, así que no le
--   afecta ni la comprobación (allí auth.uid() es NULL) ni el REVOKE de anon de
--   20261011100200. Lo mismo para los demás escritores de la tabla:
--   strava_upsert_activity (atleta, DEFINER), el UPDATE directo del atleta en
--   pair-actions.ts (authenticated, por RLS) y cualquier script con
--   service_role. El trigger solo se dispara si la escritura ya estaba
--   autorizada; una función que devuelve `trigger` no se puede llamar por RPC.
--
--   Llamadores de la pública, todos con sesión y todos sobre actividades
--   propias, que siguen pasando:
--     · entrenos-online/app/api/coach/repair/[athleteId]/route.ts (entrenador
--       del atleta → coach_id = auth.uid()).
--     · entrenos-atleta/app/api/strava/repair/route.ts y
--       entrenos-atleta/app/(app)/strava/pair-actions.ts (el propio atleta →
--       user_id = auth.uid()).
--   Sin sesión (auth.uid() NULL) la pública solo sigue abierta a service_role
--   y a una conexión directa sin JWT (SQL de mantenimiento como postgres).
--
-- QUÉ DEVUELVE AL QUE NO TIENE PERMISO
--   ERROR 42501 «sin permiso sobre la actividad», tanto si la actividad es de
--   otro como si no existe: no sirve de oráculo para saber qué ids existen.
--   Los llamadores ya cuentan un error como `failed` y siguen.
--
-- PRUEBA
--   Cuerpo actual leído con pg_get_functiondef el 2026-10-11 (el de la privada
--   es idéntico). Test de escenarios (dueño, entrenador, otro usuario, anon,
--   camino webhook) en el scratchpad del lote: lote5-test-auto-match.sql.
--
-- CÓMO REVERTIR
--   1. create or replace function public.auto_match_activity_to_assignment(bigint)
--      con el cuerpo de private.auto_match_activity_to_assignment (es el
--      original), security definer, search_path public, pg_catalog.
--   2. create or replace function public.trg_auto_match_activity() ... security
--      invoker, `perform public.auto_match_activity_to_assignment(new.id)`.
--   3. drop function private.auto_match_activity_to_assignment(bigint);
-- =============================================================================

create schema if not exists private;

-- 1. El emparejado, sin comprobación y sin exposición ------------------------
create or replace function private.auto_match_activity_to_assignment(p_activity_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete_id    uuid;
  v_date          date;
  v_discipline    text;
  v_assignment_id uuid;
  v_manual        boolean;
begin
  select a.athlete_id,
         (a.start_date_local at time zone 'UTC')::date,
         case a.sport_type
           when 'Run' then 'carrera'
           when 'TrailRun' then 'carrera'
           when 'VirtualRun' then 'carrera'
           when 'Ride' then 'ciclismo'
           when 'VirtualRide' then 'ciclismo'
           when 'GravelRide' then 'ciclismo'
           when 'MountainBikeRide' then 'ciclismo'
           when 'EBikeRide' then 'ciclismo'
           when 'EMountainBikeRide' then 'ciclismo'
           when 'Swim' then 'natacion'
           else null
         end,
         coalesce(a.manual_pair, false)
    into v_athlete_id, v_date, v_discipline, v_manual
    from public.strava_activities a
   where a.id = p_activity_id;

  -- never overwrite a manual pair
  if v_manual then return; end if;
  if v_discipline is null then return; end if;
  if v_athlete_id is null or v_date is null then return; end if;

  -- find first unmatched assignment for that athlete, that date, that discipline
  select wa.id
    into v_assignment_id
    from public.workout_assignments wa
    join public.microcycles    mc on mc.id = wa.microcycle_id
    join public.mesocycles     ms on ms.id = mc.mesocycle_id
    join public.periodizations p  on p.id  = ms.periodization_id
    join public.workouts       w  on w.id  = wa.workout_id
    join public.workout_blocks wb on wb.id = w.block_id
    join public.disciplines    d  on d.id  = wb.discipline_id
   where p.athlete_id      = v_athlete_id
     and wa.scheduled_date = v_date
     and d.code            = v_discipline
     and not exists (
       select 1 from public.strava_activities sa
        where sa.matched_assignment_id = wa.id
          and sa.id <> p_activity_id
     )
   order by wa.scheduled_date asc
   limit 1;

  update public.strava_activities
     set matched_assignment_id = v_assignment_id
   where id = p_activity_id;
end;
$$;

revoke all on function private.auto_match_activity_to_assignment(bigint) from public, anon, authenticated;
grant execute on function private.auto_match_activity_to_assignment(bigint) to service_role;

-- 2. La RPC pública: solo el atleta dueño o su entrenador --------------------
create or replace function public.auto_match_activity_to_assignment(p_activity_id bigint)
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
    -- Sin usuario: solo service_role o una conexión directa sin JWT.
    if v_role is distinct from 'service_role'
       and nullif(current_setting('request.jwt.claims', true), '') is not null then
      raise exception 'sin permiso sobre la actividad %', p_activity_id
        using errcode = '42501';
    end if;
  elsif not exists (
    select 1
      from public.strava_activities sa
      join public.athletes a on a.id = sa.athlete_id
     where sa.id = p_activity_id
       and (a.user_id = v_uid or a.coach_id = v_uid)
  ) then
    raise exception 'sin permiso sobre la actividad %', p_activity_id
      using errcode = '42501';
  end if;

  perform private.auto_match_activity_to_assignment(p_activity_id);
end;
$$;

revoke all on function public.auto_match_activity_to_assignment(bigint) from public, anon;
grant execute on function public.auto_match_activity_to_assignment(bigint) to authenticated, service_role;

-- 3. El trigger va directo a la privada -------------------------------------
create or replace function public.trg_auto_match_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform private.auto_match_activity_to_assignment(new.id);
  return new;
end;
$$;

revoke all on function public.trg_auto_match_activity() from public, anon, authenticated;
