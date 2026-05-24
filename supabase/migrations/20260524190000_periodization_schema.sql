-- Fase 6 — Periodización. Aplicada en Supabase vía MCP.
-- training_phases (catálogo) + periodizations + mesocycles + microcycles + workout_assignments
-- Todas con RLS cadena → athletes.coach_id = auth.uid()

create table public.training_phases (
  id          smallint primary key generated always as identity,
  code        text not null unique,
  name        text not null,
  color_hex   text not null,
  order_index smallint not null
);

insert into public.training_phases (code, name, color_hex, order_index) values
  ('base',         'Base',         '#94A3B8', 1),
  ('especifico',   'Específico',   '#0EA5E9', 2),
  ('pico',         'Pico',         '#F59E0B', 3),
  ('descarga',     'Descarga',     '#22C55E', 4),
  ('transicion',   'Transición',   '#A78BFA', 5);

create table public.periodizations (
  id           uuid primary key default gen_random_uuid(),
  athlete_id   uuid not null references public.athletes(id) on delete cascade,
  name         text not null,
  start_date   date not null,
  end_date     date not null,
  target_event text,
  notes        text,
  created_at   timestamptz not null default now(),
  check (end_date > start_date)
);
create index periodizations_athlete_idx on public.periodizations(athlete_id);
create index periodizations_dates_idx on public.periodizations(start_date, end_date);

create table public.mesocycles (
  id              uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  phase_id        smallint not null references public.training_phases(id),
  start_date      date not null,
  end_date        date not null,
  order_index     smallint not null,
  notes           text,
  check (end_date > start_date)
);
create index mesocycles_periodization_idx on public.mesocycles(periodization_id, order_index);

create table public.microcycles (
  id              uuid primary key default gen_random_uuid(),
  mesocycle_id    uuid not null references public.mesocycles(id) on delete cascade,
  week_start      date not null,
  intensity_target text check (intensity_target in ('baja','media','alta','recup')),
  notes           text,
  unique (mesocycle_id, week_start)
);
create index microcycles_meso_idx on public.microcycles(mesocycle_id, week_start);

create table public.workout_assignments (
  id                 uuid primary key default gen_random_uuid(),
  microcycle_id      uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date     date not null,
  scheduled_time     time,
  workout_id         int  references public.workouts(id) on delete set null,
  custom_description text,
  status             text not null default 'planned'
                      check (status in ('planned','completed','skipped')),
  athlete_feedback   text,
  created_at         timestamptz not null default now(),
  check (workout_id is not null or custom_description is not null)
);
create index wa_microcycle_idx on public.workout_assignments(microcycle_id);
create index wa_date_idx on public.workout_assignments(scheduled_date);

-- RLS chain → athletes.coach_id
alter table public.periodizations enable row level security;
create policy "periodizations_owner" on public.periodizations
  for all
  using (exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()))
  with check (exists (select 1 from public.athletes a where a.id = athlete_id and a.coach_id = auth.uid()));

alter table public.mesocycles enable row level security;
create policy "mesocycles_owner" on public.mesocycles
  for all
  using (exists (
    select 1 from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ));

alter table public.microcycles enable row level security;
create policy "microcycles_owner" on public.microcycles
  for all
  using (exists (
    select 1 from public.mesocycles m
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where m.id = mesocycle_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.mesocycles m
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where m.id = mesocycle_id and a.coach_id = auth.uid()
  ));

alter table public.workout_assignments enable row level security;
create policy "wa_owner" on public.workout_assignments
  for all
  using (exists (
    select 1 from public.microcycles mc
    join public.mesocycles m on m.id = mc.mesocycle_id
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where mc.id = microcycle_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.microcycles mc
    join public.mesocycles m on m.id = mc.mesocycle_id
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a on a.id = p.athlete_id
    where mc.id = microcycle_id and a.coach_id = auth.uid()
  ));

alter table public.training_phases enable row level security;
create policy "training_phases_read_all" on public.training_phases
  for select using (true);
