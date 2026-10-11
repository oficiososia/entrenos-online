-- Reconstructed from supabase_migrations.schema_migrations (orphan: existed in prod, not on disk)
create or replace function public.strava_upsert_activity(
  p_id                   bigint,
  p_start_date           timestamptz,
  p_start_date_local     timestamptz,
  p_name                 text,
  p_sport_type           text,
  p_distance_m           numeric,
  p_moving_time_s        integer,
  p_elapsed_time_s       integer,
  p_total_elevation_gain numeric,
  p_average_speed_ms     numeric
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
    average_speed_ms, fetched_at
  ) values (
    p_id, v_athlete, p_start_date, p_start_date_local, p_name, p_sport_type,
    p_distance_m, p_moving_time_s, p_elapsed_time_s, p_total_elevation_gain,
    p_average_speed_ms, now()
  )
  on conflict (id) do update set
    start_date            = excluded.start_date,
    start_date_local      = excluded.start_date_local,
    name                  = excluded.name,
    sport_type            = excluded.sport_type,
    distance_m            = excluded.distance_m,
    moving_time_s         = excluded.moving_time_s,
    elapsed_time_s        = excluded.elapsed_time_s,
    total_elevation_gain  = excluded.total_elevation_gain,
    average_speed_ms      = excluded.average_speed_ms,
    fetched_at            = now()
  where strava_activities.athlete_id = v_athlete; -- nunca tocar actividades de otro atleta
end;
$$;

revoke execute on function public.strava_upsert_activity(bigint, timestamptz, timestamptz, text, text, numeric, integer, integer, numeric, numeric) from public;
grant execute on function public.strava_upsert_activity(bigint, timestamptz, timestamptz, text, text, numeric, integer, integer, numeric, numeric) to authenticated;
