-- Phase A — Training methodologies catalog
--
-- Adds support for the coach to select a training methodology (Polarized 80/20,
-- Sweet Spot, Pyramidal, Friel, Block, Linear) when creating a periodization,
-- and for the AI to read methodology-specific guidance when designing weeks.
--
-- Tables added:
--   training_methodologies         catalog (6 seeded methodologies)
--   methodology_zone_templates     % targets per (methodology, phase, zone) + AI guidance
--   microcycle_zone_targets        per-microcycle % targets (auto-derived, manually overridable)
--
-- Columns added:
--   periodizations.methodology_id  optional FK; null = no methodology selected (legacy)
--
-- Phase codes used: 'base', 'build', 'peak', 'race'
-- Zone codes used:  'Z1', 'Z2', 'Z3', 'Z4', 'Z5'

-- ============================================================
-- 1. Catalog: training_methodologies
-- ============================================================
create table if not exists public.training_methodologies (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,

  -- UI / human-facing
  description_short text not null,
  description_long text not null,
  when_to_use text[] not null default '{}',
  when_not_to_use text[] not null default '{}',
  coach_tips text[] not null default '{}',
  athlete_explanation text not null,
  evidence_summary text not null,

  -- AI-facing
  ai_system_instructions text not null,

  -- Meta
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

comment on table public.training_methodologies is
  'Catalog of training methodologies the coach can select when creating a periodization. AI reads ai_system_instructions to constrain planning behavior.';

comment on column public.training_methodologies.ai_system_instructions is
  'Imperative instructions injected into the AI system prompt when this methodology is active. Includes distribution %, recovery rules, weekly cadence.';

-- RLS: anyone authenticated can read (it is a global catalog)
alter table public.training_methodologies enable row level security;

create policy "training_methodologies_read_all"
  on public.training_methodologies
  for select
  to authenticated
  using (true);

-- Writes restricted to service_role (managed by migrations, not UI)
-- No write policy for authenticated users.


-- ============================================================
-- 2. Zone targets per phase: methodology_zone_templates
-- ============================================================
create table if not exists public.methodology_zone_templates (
  methodology_id uuid not null references public.training_methodologies(id) on delete cascade,
  phase_code text not null check (phase_code in ('base', 'build', 'peak', 'race')),
  zone_code text not null check (zone_code in ('Z1', 'Z2', 'Z3', 'Z4', 'Z5')),
  target_pct numeric(5,2) not null check (target_pct >= 0 and target_pct <= 100),
  primary key (methodology_id, phase_code, zone_code)
);

comment on table public.methodology_zone_templates is
  'Target % of weekly training time per zone for each (methodology, phase). Sum across zones for a given (methodology, phase) should be ~100.';

-- Phase-level guidance (one row per methodology+phase)
create table if not exists public.methodology_phase_guidance (
  methodology_id uuid not null references public.training_methodologies(id) on delete cascade,
  phase_code text not null check (phase_code in ('base', 'build', 'peak', 'race')),
  phase_focus text not null,
  ai_guidance text not null,
  weekly_pattern text not null,
  warnings text[] not null default '{}',
  tss_weekly_min integer,
  tss_weekly_max integer,
  primary key (methodology_id, phase_code)
);

comment on table public.methodology_phase_guidance is
  'Per-phase AI guidance, typical weekly pattern, warnings, and TSS range. Read by AI when planning a microcycle for a given methodology+phase.';

-- RLS for both: read-only for authenticated
alter table public.methodology_zone_templates enable row level security;
alter table public.methodology_phase_guidance enable row level security;

create policy "methodology_zone_templates_read_all"
  on public.methodology_zone_templates
  for select
  to authenticated
  using (true);

create policy "methodology_phase_guidance_read_all"
  on public.methodology_phase_guidance
  for select
  to authenticated
  using (true);


-- ============================================================
-- 3. Per-microcycle zone targets (auto + override)
-- ============================================================
create table if not exists public.microcycle_zone_targets (
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  zone_code text not null check (zone_code in ('Z1', 'Z2', 'Z3', 'Z4', 'Z5')),
  target_pct numeric(5,2) not null check (target_pct >= 0 and target_pct <= 100),
  is_manual_override boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (microcycle_id, zone_code)
);

comment on table public.microcycle_zone_targets is
  'Effective zone target % for a microcycle. Auto-seeded from methodology_zone_templates when periodization is created; coach can override (is_manual_override=true).';

alter table public.microcycle_zone_targets enable row level security;

-- Coach owns via periodization → athlete → coach_id
create policy "microcycle_zone_targets_coach_owner"
  on public.microcycle_zone_targets
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.microcycles mc
      join public.mesocycles ms on ms.id = mc.mesocycle_id
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where mc.id = microcycle_zone_targets.microcycle_id
        and a.coach_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.microcycles mc
      join public.mesocycles ms on ms.id = mc.mesocycle_id
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where mc.id = microcycle_zone_targets.microcycle_id
        and a.coach_id = auth.uid()
    )
  );

-- Athlete read-only access (for visualization in athlete app)
create policy "microcycle_zone_targets_athlete_read"
  on public.microcycle_zone_targets
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.microcycles mc
      join public.mesocycles ms on ms.id = mc.mesocycle_id
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where mc.id = microcycle_zone_targets.microcycle_id
        and a.user_id = auth.uid()
    )
  );


-- ============================================================
-- 4. Link periodizations → methodology
-- ============================================================
alter table public.periodizations
  add column if not exists methodology_id uuid references public.training_methodologies(id) on delete set null;

comment on column public.periodizations.methodology_id is
  'Optional FK to training_methodologies. When set, the AI uses methodology-specific guidance when planning.';

create index if not exists periodizations_methodology_id_idx
  on public.periodizations(methodology_id)
  where methodology_id is not null;
