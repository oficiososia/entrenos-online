-- Reconstructed from supabase_migrations.schema_migrations (orphan)
-- Columnas escalares en strava_activities
alter table public.strava_activities
  add column if not exists description  text,
  add column if not exists suffer_score integer,
  add column if not exists device_name  text,
  add column if not exists gear_id      text,
  add column if not exists map_polyline text;

-- Detalle pesado por actividad (jsonb)
create table if not exists public.strava_activity_details (
  activity_id        bigint primary key references public.strava_activities(id) on delete cascade,
  hr_zone_buckets    jsonb,
  power_zone_buckets jsonb,
  splits_metric      jsonb,
  best_efforts       jsonb,
  streams            jsonb,
  updated_at         timestamptz not null default now()
);
alter table public.strava_activity_details enable row level security;
drop policy if exists "strava_activity_details_athlete_read" on public.strava_activity_details;
create policy "strava_activity_details_athlete_read" on public.strava_activity_details
  for select to authenticated
  using (exists (
    select 1 from public.strava_activities sa
    join public.athletes a on a.id = sa.athlete_id
    where sa.id = activity_id and a.user_id = auth.uid()
  ));

-- Meta del atleta (zonas personales + totales)
create table if not exists public.strava_athlete_meta (
  athlete_id  uuid primary key references public.athletes(id) on delete cascade,
  hr_zones    jsonb,
  power_zones jsonb,
  stats       jsonb,
  updated_at  timestamptz not null default now()
);
alter table public.strava_athlete_meta enable row level security;
drop policy if exists "strava_athlete_meta_self_read" on public.strava_athlete_meta;
create policy "strava_athlete_meta_self_read" on public.strava_athlete_meta
  for select to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.user_id = auth.uid()
  ));

-- RPC: upsert de detalle (verifica que la actividad es del atleta)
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
  p_streams            jsonb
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
  set description = coalesce(p_description, sa.description),
      suffer_score = coalesce(p_suffer_score, sa.suffer_score),
      device_name = coalesce(p_device_name, sa.device_name),
      gear_id = coalesce(p_gear_id, sa.gear_id),
      map_polyline = coalesce(p_map_polyline, sa.map_polyline)
  where sa.id = p_id;

  insert into public.strava_activity_details(activity_id, hr_zone_buckets, power_zone_buckets, splits_metric, best_efforts, streams)
  values (p_id, p_hr_zone_buckets, p_power_zone_buckets, p_splits_metric, p_best_efforts, p_streams)
  on conflict (activity_id) do update set
    hr_zone_buckets   = coalesce(excluded.hr_zone_buckets, strava_activity_details.hr_zone_buckets),
    power_zone_buckets= coalesce(excluded.power_zone_buckets, strava_activity_details.power_zone_buckets),
    splits_metric     = coalesce(excluded.splits_metric, strava_activity_details.splits_metric),
    best_efforts      = coalesce(excluded.best_efforts, strava_activity_details.best_efforts),
    streams           = coalesce(excluded.streams, strava_activity_details.streams),
    updated_at        = now();
end;
$$;

-- RPC: upsert de meta del atleta
create or replace function public.strava_upsert_athlete_meta(
  p_hr_zones    jsonb,
  p_power_zones jsonb,
  p_stats       jsonb
) returns void
language plpgsql security definer set search_path = public, pg_catalog
as $$
declare v_athlete uuid;
begin
  select id into v_athlete from public.athletes where user_id = auth.uid();
  if v_athlete is null then raise exception 'no athlete linked to current user'; end if;
  insert into public.strava_athlete_meta(athlete_id, hr_zones, power_zones, stats)
  values (v_athlete, p_hr_zones, p_power_zones, p_stats)
  on conflict (athlete_id) do update set
    hr_zones    = coalesce(excluded.hr_zones, strava_athlete_meta.hr_zones),
    power_zones = coalesce(excluded.power_zones, strava_athlete_meta.power_zones),
    stats       = coalesce(excluded.stats, strava_athlete_meta.stats),
    updated_at  = now();
end;
$$;

revoke execute on function public.strava_upsert_activity_details(
  bigint, text, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb
) from public;
revoke execute on function public.strava_upsert_athlete_meta(jsonb, jsonb, jsonb) from public;

grant execute on function public.strava_upsert_activity_details(
  bigint, text, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb
) to authenticated;
grant execute on function public.strava_upsert_athlete_meta(jsonb, jsonb, jsonb) to authenticated;
