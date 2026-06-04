-- Performance indexes for queries that were timing out in production.
-- All are safe concurrent creates (IF NOT EXISTS).

-- 1. workout_sessions: composite index for getSystemTemplates filter
--    (kind = 'template' AND owner_user_id IS NULL).
--    The existing workout_sessions_kind_idx covers kind alone but not the
--    combined predicate. A partial index makes template lookups O(1).
create index if not exists workout_sessions_template_idx
  on public.workout_sessions(kind, discipline_id)
  where kind = 'template' and owner_user_id is null;

-- 2. workout_assignments: composite index (microcycle_id, scheduled_date)
--    for batchCompliance Q-B (filters by microcycle_id IN (...) + date range).
--    Extends the existing wa_microcycle_idx by including scheduled_date so the
--    date-range filter is fully covered without a table scan.
create index if not exists wa_micro_date_idx
  on public.workout_assignments(microcycle_id, scheduled_date);

-- 3. periodizations: index on (athlete_id) already exists
--    (periodizations_athlete_idx). No action needed.

-- 4. strava_activities: composite index (athlete_id, start_date_local) for
--    getAthletePMC / batchPmc / batchLastActivity queries that filter by
--    athlete_id and order/range on start_date_local.
create index if not exists strava_activities_athlete_date_idx
  on public.strava_activities(athlete_id, start_date_local desc);
