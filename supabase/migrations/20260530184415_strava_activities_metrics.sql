-- Reconstructed from supabase_migrations.schema_migrations (orphan)
-- Ampliar strava_activities con metricas que mostraremos en la UI
alter table public.strava_activities
  add column if not exists average_heartrate     numeric,
  add column if not exists max_heartrate         numeric,
  add column if not exists average_watts         numeric,
  add column if not exists weighted_average_watts numeric,
  add column if not exists max_watts             numeric,
  add column if not exists kilojoules            numeric,
  add column if not exists calories              numeric,
  add column if not exists has_heartrate         boolean default false,
  add column if not exists trainer               boolean default false,
  add column if not exists commute               boolean default false;

-- Actualizar el RPC para aceptar los nuevos campos
create or replace function public.strava_upsert_activity(
  p_id                     bigint,
  p_start_date             timestamptz,
  p_start_date_local       timestamptz,
  p_name                   text,
  p_sport_type             text,
  p_distance_m             numeric,
  p_moving_time_s          integer,
  p_elapsed_time_s         integer,
  p_total_elevation_gain   numeric,
  p_average_speed_ms       numeric,
  p_average_heartrate      numeric default null,
  p_max_heartrate          numeric default null,
  p_average_watts          numeric default null,
  p_weighted_average_watts numeric default null,
  p_max_watts              numeric default null,
  p_kilojoules             numeric default null,
  p_calories               numeric default null,
  p_has_heartrate          boolean default false,
  p_trainer                boolean default false,
  p_commute                boolean default false
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
begin
  select id into v_athlete from public.athletes where user_id = auth.uid();
  if v_athlete is null then
    raise exception 'no athlete linked to current user';
  end if;

  insert into public.strava_activities(
    id, athlete_id, start_date, start_date_local, name, sport_type,
    distance_m, moving_time_s, elapsed_time_s, total_elevation_gain,
    average_speed_ms, average_heartrate, max_heartrate, average_watts,
    weighted_average_watts, max_watts, kilojoules, calories,
    has_heartrate, trainer, commute, fetched_at
  ) values (
    p_id, v_athlete, p_start_date, p_start_date_local, p_name, p_sport_type,
    p_distance_m, p_moving_time_s, p_elapsed_time_s, p_total_elevation_gain,
    p_average_speed_ms, p_average_heartrate, p_max_heartrate, p_average_watts,
    p_weighted_average_watts, p_max_watts, p_kilojoules, p_calories,
    p_has_heartrate, p_trainer, p_commute, now()
  )
  on conflict (id) do update set
    start_date             = excluded.start_date,
    start_date_local       = excluded.start_date_local,
    name                   = excluded.name,
    sport_type             = excluded.sport_type,
    distance_m             = excluded.distance_m,
    moving_time_s          = excluded.moving_time_s,
    elapsed_time_s         = excluded.elapsed_time_s,
    total_elevation_gain   = excluded.total_elevation_gain,
    average_speed_ms       = excluded.average_speed_ms,
    average_heartrate      = excluded.average_heartrate,
    max_heartrate          = excluded.max_heartrate,
    average_watts          = excluded.average_watts,
    weighted_average_watts = excluded.weighted_average_watts,
    max_watts              = excluded.max_watts,
    kilojoules             = excluded.kilojoules,
    calories               = excluded.calories,
    has_heartrate          = excluded.has_heartrate,
    trainer                = excluded.trainer,
    commute                = excluded.commute,
    fetched_at             = now()
  where strava_activities.athlete_id = v_athlete;
end;
$$;

revoke execute on function public.strava_upsert_activity(
  bigint, timestamptz, timestamptz, text, text, numeric, integer, integer,
  numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, boolean, boolean, boolean
) from public;
grant execute on function public.strava_upsert_activity(
  bigint, timestamptz, timestamptz, text, text, numeric, integer, integer,
  numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, boolean, boolean, boolean
) to authenticated;
