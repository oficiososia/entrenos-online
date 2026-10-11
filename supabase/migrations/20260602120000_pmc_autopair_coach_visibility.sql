-- =====================================================================
-- 20260602120000_pmc_autopair_coach_visibility
-- PMC foundation: athlete physiology, TSS/IF columns, auto-match trigger,
-- coach read RLS on strava_* tables.
--
-- Deviations from original plan:
--   * `athlete_thresholds` already exists keyed (athlete_id, discipline_id)
--     for pace/FTP-per-discipline. To avoid breaking that schema, the new
--     cross-discipline fields (ftp_watts, threshold_hr, max_hr,
--     threshold_pace_s_per_km, css_swim_s_per_100m) live in a sibling
--     table `athlete_physiology` keyed by athlete_id only.
--   * There is no `coaches` table. Coach is a `profiles` row (role='coach'),
--     and `athletes.coach_id` FKs directly to `profiles.id` (= auth.users.id).
--     So coach RLS uses `coach_id = auth.uid()` directly.
--   * `workouts` has no discipline_code column; chain is
--     workouts -> workout_blocks.discipline_id -> disciplines.code.
-- =====================================================================

-- ---------------------------------------------------------------------
-- (A) Athlete physiology (HR-based globals + aggregate ftp/threshold pace)
-- ---------------------------------------------------------------------
create table if not exists public.athlete_physiology (
  athlete_id              uuid primary key references public.athletes(id) on delete cascade,
  ftp_watts               integer,   -- FTP absolute (W) for cycling TSS
  threshold_hr            integer,   -- LTHR for HR-based TSS
  max_hr                  integer,
  threshold_pace_s_per_km integer,   -- running threshold (s/km)
  css_swim_s_per_100m     integer,   -- swim CSS (s/100m)
  updated_at              timestamptz not null default now(),
  updated_by              uuid
);

alter table public.athlete_physiology enable row level security;

drop policy if exists athlete_physiology_athlete_read on public.athlete_physiology;
create policy athlete_physiology_athlete_read on public.athlete_physiology
  for select to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.user_id = auth.uid()
  ));

drop policy if exists athlete_physiology_athlete_write on public.athlete_physiology;
create policy athlete_physiology_athlete_write on public.athlete_physiology
  for all to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.user_id = auth.uid()
  ));

drop policy if exists athlete_physiology_coach_rw on public.athlete_physiology;
create policy athlete_physiology_coach_rw on public.athlete_physiology
  for all to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.coach_id = auth.uid()
  ));

-- ---------------------------------------------------------------------
-- (B) PMC columns on strava_activities
-- ---------------------------------------------------------------------
alter table public.strava_activities
  add column if not exists tss          numeric(8,2),
  add column if not exists if_factor    numeric(4,3),
  add column if not exists manual_pair  boolean not null default false;

-- ---------------------------------------------------------------------
-- (C) Auto-match function + trigger.
-- Discipline chain: workouts -> workout_blocks.discipline_id -> disciplines.code
-- Athlete chain:    workout_assignments -> microcycles -> mesocycles ->
--                   periodizations.athlete_id
-- ---------------------------------------------------------------------
create or replace function public.auto_match_activity_to_assignment(p_activity_id bigint)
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

  if v_manual then return; end if;
  if v_discipline is null then return; end if;
  if v_athlete_id is null or v_date is null then return; end if;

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

create or replace function public.trg_auto_match_activity()
returns trigger
language plpgsql
as $$
begin
  perform public.auto_match_activity_to_assignment(new.id);
  return new;
end;
$$;

drop trigger if exists strava_activities_auto_match on public.strava_activities;
create trigger strava_activities_auto_match
  after insert or update of sport_type, start_date_local, athlete_id, manual_pair
  on public.strava_activities
  for each row execute function public.trg_auto_match_activity();

-- ---------------------------------------------------------------------
-- (D) Coach read RLS on Strava tables (NOT on strava_connections - tokens).
-- ---------------------------------------------------------------------
drop policy if exists strava_activities_coach_read on public.strava_activities;
create policy strava_activities_coach_read on public.strava_activities
  for select to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = strava_activities.athlete_id
      and a.coach_id = auth.uid()
  ));

drop policy if exists strava_activity_details_coach_read on public.strava_activity_details;
create policy strava_activity_details_coach_read on public.strava_activity_details
  for select to authenticated
  using (exists (
    select 1 from public.strava_activities sa
    join public.athletes a on a.id = sa.athlete_id
    where sa.id = strava_activity_details.activity_id
      and a.coach_id = auth.uid()
  ));

drop policy if exists strava_athlete_meta_coach_read on public.strava_athlete_meta;
create policy strava_athlete_meta_coach_read on public.strava_athlete_meta
  for select to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = strava_athlete_meta.athlete_id
      and a.coach_id = auth.uid()
  ));
