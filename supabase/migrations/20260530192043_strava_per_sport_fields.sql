-- Reconstructed from supabase_migrations.schema_migrations (orphan)
-- Campos extra que diferencian por deporte
alter table public.strava_activities
  add column if not exists max_speed             numeric,
  add column if not exists average_cadence       numeric,  -- strides/min run, rpm bike
  add column if not exists pool_length           numeric,  -- m (swim piscina)
  add column if not exists average_swim_cadence  numeric,  -- strokes/min (swim)
  add column if not exists device_watts          boolean;

-- laps en detalle (importante en ride y swim)
alter table public.strava_activity_details
  add column if not exists laps jsonb;

-- Reescribimos upsert summary para incluir los nuevos campos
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
  p_commute                boolean default false,
  p_max_speed              numeric default null,
  p_average_cadence        numeric default null,
  p_pool_length            numeric default null,
  p_average_swim_cadence   numeric default null,
  p_device_watts           boolean default null
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare v_athlete uuid;
begin
  select id into v_athlete from public.athletes where user_id = auth.uid();
  if v_athlete is null then raise exception 'no athlete linked to current user'; end if;

  insert into public.strava_activities(
    id, athlete_id, start_date, start_date_local, name, sport_type,
    distance_m, moving_time_s, elapsed_time_s, total_elevation_gain,
    average_speed_ms, average_heartrate, max_heartrate, average_watts,
    weighted_average_watts, max_watts, kilojoules, calories,
    has_heartrate, trainer, commute,
    max_speed, average_cadence, pool_length, average_swim_cadence, device_watts,
    fetched_at
  ) values (
    p_id, v_athlete, p_start_date, p_start_date_local, p_name, p_sport_type,
    p_distance_m, p_moving_time_s, p_elapsed_time_s, p_total_elevation_gain,
    p_average_speed_ms, p_average_heartrate, p_max_heartrate, p_average_watts,
    p_weighted_average_watts, p_max_watts, p_kilojoules, p_calories,
    p_has_heartrate, p_trainer, p_commute,
    p_max_speed, p_average_cadence, p_pool_length, p_average_swim_cadence, p_device_watts,
    now()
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
    average_heartrate      = coalesce(excluded.average_heartrate, strava_activities.average_heartrate),
    max_heartrate          = coalesce(excluded.max_heartrate, strava_activities.max_heartrate),
    average_watts          = coalesce(excluded.average_watts, strava_activities.average_watts),
    weighted_average_watts = coalesce(excluded.weighted_average_watts, strava_activities.weighted_average_watts),
    max_watts              = coalesce(excluded.max_watts, strava_activities.max_watts),
    kilojoules             = coalesce(excluded.kilojoules, strava_activities.kilojoules),
    calories               = coalesce(excluded.calories, strava_activities.calories),
    has_heartrate          = excluded.has_heartrate,
    trainer                = excluded.trainer,
    commute                = excluded.commute,
    max_speed              = coalesce(excluded.max_speed, strava_activities.max_speed),
    average_cadence        = coalesce(excluded.average_cadence, strava_activities.average_cadence),
    pool_length            = coalesce(excluded.pool_length, strava_activities.pool_length),
    average_swim_cadence   = coalesce(excluded.average_swim_cadence, strava_activities.average_swim_cadence),
    device_watts           = coalesce(excluded.device_watts, strava_activities.device_watts),
    fetched_at             = now()
  where strava_activities.athlete_id = v_athlete;
end;
$$;

-- Reescribimos upsert detail para añadir laps
create or replace function public.strava_upsert_activity_details(
  p_id                 bigint,
  p_description        text,
  p_suffer_score       integer,
  p_device_name        text,
  p_gear_id            text,
  p_map_polyline       text,
  p_hr_zone_buckets    jsonb,
  p_power_zone_buckets jsonb,
  p_splits_metric      jsonb,
  p_best_efforts       jsonb,
  p_streams            jsonb,
  p_laps               jsonb default null
) returns void
language plpgsql security definer set search_path = public, pg_catalog
as $$
declare v_athlete uuid;
begin
  select id into v_athlete from public.athletes where user_id = auth.uid();
  if v_athlete is null then raise exception 'no athlete linked to current user'; end if;
  if not exists (select 1 from public.strava_activities sa
                  where sa.id = p_id and sa.athlete_id = v_athlete) then
    raise exception 'activity not owned';
  end if;

  update public.strava_activities sa
  set description  = coalesce(p_description, sa.description),
      suffer_score = coalesce(p_suffer_score, sa.suffer_score),
      device_name  = coalesce(p_device_name, sa.device_name),
      gear_id      = coalesce(p_gear_id, sa.gear_id),
      map_polyline = coalesce(p_map_polyline, sa.map_polyline)
  where sa.id = p_id;

  insert into public.strava_activity_details(activity_id, hr_zone_buckets, power_zone_buckets, splits_metric, best_efforts, streams, laps)
  values (p_id, p_hr_zone_buckets, p_power_zone_buckets, p_splits_metric, p_best_efforts, p_streams, p_laps)
  on conflict (activity_id) do update set
    hr_zone_buckets   = coalesce(excluded.hr_zone_buckets, strava_activity_details.hr_zone_buckets),
    power_zone_buckets= coalesce(excluded.power_zone_buckets, strava_activity_details.power_zone_buckets),
    splits_metric     = coalesce(excluded.splits_metric, strava_activity_details.splits_metric),
    best_efforts      = coalesce(excluded.best_efforts, strava_activity_details.best_efforts),
    streams           = coalesce(excluded.streams, strava_activity_details.streams),
    laps              = coalesce(excluded.laps, strava_activity_details.laps),
    updated_at        = now();
end;
$$;

-- Otorgar permisos a las firmas nuevas
grant execute on function public.strava_upsert_activity(
  bigint, timestamptz, timestamptz, text, text, numeric, integer, integer,
  numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, boolean, boolean, boolean, numeric, numeric, numeric, numeric, boolean
) to authenticated;
grant execute on function public.strava_upsert_activity_details(
  bigint, text, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb
) to authenticated;
revoke execute on function public.strava_upsert_activity(
  bigint, timestamptz, timestamptz, text, text, numeric, integer, integer,
  numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, boolean, boolean, boolean, numeric, numeric, numeric, numeric, boolean
) from public;
revoke execute on function public.strava_upsert_activity_details(
  bigint, text, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb
) from public;
