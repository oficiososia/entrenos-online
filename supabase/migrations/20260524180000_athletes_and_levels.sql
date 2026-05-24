-- Fase 5 — Atletas: tabla athletes + athlete_discipline_levels con RLS por coach.
-- Aplicada en Supabase (project nlxoxzvtykvjuzbwkubs) vía MCP apply_migration.

-- Atletas (1 coach → N atletas)
create table public.athletes (
  id          uuid primary key default gen_random_uuid(),
  coach_id    uuid not null references public.profiles(id) on delete cascade,
  first_name  text not null,
  last_name   text not null,
  email       text,
  birthdate   date,
  notes       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
comment on table public.athletes is 'Atletas que entrena el coach (owner = coach_id)';

create index athletes_coach_idx on public.athletes(coach_id);
create index athletes_active_idx on public.athletes(coach_id, is_active);

-- Nivel del atleta por disciplina
create table public.athlete_discipline_levels (
  athlete_id    uuid     not null references public.athletes(id)        on delete cascade,
  discipline_id smallint not null references public.disciplines(id)     on delete cascade,
  level_id      smallint not null references public.athlete_levels(id),
  updated_at    timestamptz not null default now(),
  primary key (athlete_id, discipline_id)
);
comment on table public.athlete_discipline_levels is
  'Nivel actual de cada atleta por disciplina (independiente entre natación, ciclismo y carrera)';

-- RLS: cada coach sólo ve sus propios atletas
alter table public.athletes enable row level security;
create policy "athletes_owner" on public.athletes
  for all
  using (coach_id = auth.uid())
  with check (coach_id = auth.uid());

alter table public.athlete_discipline_levels enable row level security;
create policy "adl_owner" on public.athlete_discipline_levels
  for all
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.coach_id = auth.uid()
  ));

-- Trigger para actualizar updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

create trigger adl_set_updated_at
  before update on public.athlete_discipline_levels
  for each row execute function public.touch_updated_at();
