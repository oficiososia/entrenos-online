-- Phase A: athlete_goal_events (A/B/C races) + microcycles.target_tss
--
-- Adds:
--   - public.set_updated_at() generic trigger function (idempotent).
--   - public.athlete_goal_events: races/goal events per athlete with
--     priority (A/B/C), optional sport, with RLS for athlete (self) and
--     coach (athletes.coach_id = auth.uid()).
--   - public.microcycles.target_tss: weekly TSS target (nullable, 0..2000).

-- Generic updated_at trigger function (idempotent)
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- A1: athlete_goal_events
create table if not exists public.athlete_goal_events (
  id           uuid primary key default gen_random_uuid(),
  athlete_id   uuid not null references public.athletes(id) on delete cascade,
  event_date   date not null,
  name         text not null check (char_length(name) between 1 and 120),
  priority     text not null check (priority in ('A','B','C')),
  sport        text check (sport is null or sport in ('triathlon','run','bike','swim','duathlon','other')),
  notes        text,
  created_by   uuid references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists athlete_goal_events_athlete_date_idx
  on public.athlete_goal_events (athlete_id, event_date);

-- Note: omitted partial index `where event_date >= current_date` because
-- current_date is not IMMUTABLE and Postgres rejects it in index predicates.
-- The composite (athlete_id, event_date) index above is sufficient for
-- range scans like `event_date >= now()::date`.

drop trigger if exists trg_athlete_goal_events_updated on public.athlete_goal_events;
create trigger trg_athlete_goal_events_updated
  before update on public.athlete_goal_events
  for each row execute function public.set_updated_at();

alter table public.athlete_goal_events enable row level security;

-- Athlete sees own events
drop policy if exists goal_events_athlete_select on public.athlete_goal_events;
create policy goal_events_athlete_select on public.athlete_goal_events
  for select to authenticated using (
    athlete_id in (select id from public.athletes where user_id = auth.uid())
  );

-- Athlete can modify own events
drop policy if exists goal_events_athlete_modify on public.athlete_goal_events;
create policy goal_events_athlete_modify on public.athlete_goal_events
  for all to authenticated using (
    athlete_id in (select id from public.athletes where user_id = auth.uid())
  ) with check (
    athlete_id in (select id from public.athletes where user_id = auth.uid())
  );

-- Coach can manage events for their athletes
drop policy if exists goal_events_coach_modify on public.athlete_goal_events;
create policy goal_events_coach_modify on public.athlete_goal_events
  for all to authenticated using (
    athlete_id in (select id from public.athletes where coach_id = auth.uid())
  ) with check (
    athlete_id in (select id from public.athletes where coach_id = auth.uid())
  );

-- A2: microcycles.target_tss
alter table public.microcycles
  add column if not exists target_tss numeric(6,1)
    check (target_tss is null or (target_tss >= 0 and target_tss <= 2000));

comment on column public.microcycles.target_tss is
  'TSS target semanal del microciclo. NULL = no fijado.';
