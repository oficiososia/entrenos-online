-- G1: Schema base para sesiones compuestas
-- Aplicado al remoto via MCP apply_migration (name: workout_sessions_and_seed).
-- Este archivo refleja exactamente el SQL aplicado (esquema + tablas + RLS).
-- El seed de 15 plantillas vive en el archivo siguiente.

-- 1. Tabla principal workout_sessions
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  discipline_id smallint not null references public.disciplines(id) on delete restrict,
  level_id smallint references public.athlete_levels(id) on delete set null,
  owner_user_id uuid references auth.users(id) on delete cascade,
  notes text,
  total_duration_estimate_s int,
  kind text not null default 'session' check (kind in ('session','template')),
  created_at timestamptz not null default now()
);
create index workout_sessions_disc_idx on public.workout_sessions(discipline_id);
create index workout_sessions_owner_idx on public.workout_sessions(owner_user_id) where owner_user_id is not null;
create index workout_sessions_kind_idx on public.workout_sessions(kind);

alter table public.workout_sessions enable row level security;

create policy "workout_sessions_read" on public.workout_sessions
  for select to authenticated
  using (owner_user_id is null or owner_user_id = auth.uid());

create policy "workout_sessions_owner_write" on public.workout_sessions
  for insert to authenticated
  with check (owner_user_id = auth.uid());

create policy "workout_sessions_owner_update" on public.workout_sessions
  for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());

create policy "workout_sessions_owner_delete" on public.workout_sessions
  for delete to authenticated
  using (owner_user_id = auth.uid());

-- 2. session_segments
create table public.session_segments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  position smallint not null,
  segment_kind text not null check (segment_kind in ('warmup','main','cooldown','transition','free')),
  workout_id int references public.workouts(id) on delete set null,
  custom_description text,
  duration_seconds int,
  volume_meters int,
  notes text,
  check (workout_id is not null or custom_description is not null),
  unique(session_id, position)
);
create index session_segments_session_idx on public.session_segments(session_id);

alter table public.session_segments enable row level security;

create policy "session_segments_read" on public.session_segments
  for select to authenticated
  using (
    exists (
      select 1 from public.workout_sessions s
      where s.id = session_segments.session_id
        and (s.owner_user_id is null or s.owner_user_id = auth.uid())
    )
  );

create policy "session_segments_owner_write" on public.session_segments
  for all to authenticated
  using (
    exists (
      select 1 from public.workout_sessions s
      where s.id = session_segments.session_id and s.owner_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions s
      where s.id = session_segments.session_id and s.owner_user_id = auth.uid()
    )
  );

-- 3. workout_assignments: añadir session_id (nullable, no-breaking)
alter table public.workout_assignments
  add column session_id uuid references public.workout_sessions(id) on delete set null;
create index workout_assignments_session_idx on public.workout_assignments(session_id) where session_id is not null;
