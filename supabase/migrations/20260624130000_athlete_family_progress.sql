-- PFM Task A — Progreso del atleta por familia de entrenos
-- Spec: docs/specs/planificador-familias-metodologia/03-design.md
-- Tablas referenciadas (verificadas en migrations/):
--   athletes.id         uuid (20260524180000_athletes_and_levels.sql)
--   workout_families.id uuid (20260621120000_familia_propagacion_niveles_f1.sql)
--   microcycles.id      uuid (20260524190000_periodization_schema.sql)

create table public.athlete_family_progress (
  id                  uuid        primary key default gen_random_uuid(),
  athlete_id          uuid        not null references public.athletes(id)         on delete cascade,
  family_id           uuid        not null references public.workout_families(id)  on delete cascade,
  current_level       smallint    not null check (current_level between 1 and 10),
  inferred            boolean     not null default false,
  last_assigned_at    timestamptz,
  last_microcycle_id  uuid        references public.microcycles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (athlete_id, family_id)
);

comment on table public.athlete_family_progress is
  'Peldaño actual del atleta dentro de cada familia de entrenos. '
  'current_level = 1..10 (mismo rango que variation_index en workouts). '
  'inferred=true cuando se calculó por heurística, false cuando fue persistido explícitamente.';

-- Trigger updated_at (reutiliza touch_updated_at de 20260524180000_athletes_and_levels.sql)
create trigger athlete_family_progress_updated_at
  before update on public.athlete_family_progress
  for each row execute function public.touch_updated_at();

-- Índices de acceso frecuente
create index idx_afp_athlete  on public.athlete_family_progress(athlete_id);
create index idx_afp_family   on public.athlete_family_progress(family_id);

-- ---------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------
alter table public.athlete_family_progress enable row level security;

-- Coach puede SELECT en los registros de sus atletas
create policy "afp_coach_select"
  on public.athlete_family_progress
  for select
  using (
    exists (
      select 1 from public.athletes a
      where a.id = athlete_id
        and a.coach_id = auth.uid()
    )
  );

-- Solo service_role puede INSERT/UPDATE/DELETE directamente.
-- Las operaciones de escritura se canalizan por el RPC upsert_athlete_family_progress
-- (SECURITY DEFINER) que puede escribir sin importar el rol del llamante.
create policy "afp_service_write"
  on public.athlete_family_progress
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- ---------------------------------------------------------------
-- RPC upsert atómico (SECURITY DEFINER — puede escribir aunque el cliente sea 'authenticated')
-- ---------------------------------------------------------------
create or replace function public.upsert_athlete_family_progress(
  p_athlete_id    uuid,
  p_family_id     uuid,
  p_new_level     smallint,
  p_inferred      boolean,
  p_microcycle_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Guard de propiedad: solo service_role o el coach dueño del atleta.
  -- Evita que cualquier 'authenticated' escriba progreso de atletas ajenos.
  if auth.role() <> 'service_role'
     and not exists (
       select 1 from public.athletes a
       where a.id = p_athlete_id and a.coach_id = auth.uid()
     ) then
    raise exception 'not authorized to update family progress for athlete %', p_athlete_id
      using errcode = '42501';
  end if;

  insert into public.athlete_family_progress
    (athlete_id, family_id, current_level, inferred, last_assigned_at, last_microcycle_id)
  values
    (p_athlete_id, p_family_id, p_new_level, p_inferred, now(), p_microcycle_id)
  on conflict (athlete_id, family_id)
  do update set
    current_level      = p_new_level,
    inferred           = p_inferred,
    last_assigned_at   = now(),
    last_microcycle_id = p_microcycle_id,
    updated_at         = now();
end;
$$;

comment on function public.upsert_athlete_family_progress is
  'Upsert atómico del peldaño del atleta en una familia. SECURITY DEFINER con '
  'guard de propiedad: solo service_role o el coach dueño del atleta. '
  'Llamado desde el motor de selección (lib/planning/family-progress.ts).';

revoke execute on function public.upsert_athlete_family_progress from anon;
grant execute on function public.upsert_athlete_family_progress to authenticated;
