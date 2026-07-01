-- Migracion: vector rico del atleta (Fase 1 del copiloto de individualizacion)
-- ─────────────────────────────────────────────────────────────────────────────
--
-- Contexto: docs/specs/copiloto-individualizacion/plan-implementacion.md (Fase 1),
-- diseno.md seccion 2.8, parametros-y-variables.md (decisiones LOCKED del coach,
-- 2026-06-30). Esta migracion NO se aplica todavia; solo se versiona el fichero.
--
-- Diferencia respecto al SQL de ejemplo en diseno.md 2.8:
--   - No existe una tabla `athlete_profiles`: el perfil del atleta vive en
--     `athletes` directamente. Los campos nuevos de perfil van ahi.
--   - `athlete_thresholds` no tiene columna `discipline` (texto) ni `tested_at`:
--     tiene `discipline_id` (FK a `disciplines`) y `updated_at`. El indice de
--     frescura (D-G, aviso a 45 dias) se crea sobre esas columnas reales.
--   - La tabla de planes se llama `periodizations` (no `periodization_plans`).
--   - `athlete_goal_events.priority` ya existe como texto sin CHECK; esta
--     migracion le anade el CHECK ('A','B','C') que faltaba, ademas de los
--     campos nuevos `target_ctl` y `tsb_target_race_day` (default +20, D-G/D-D).
--
-- Idempotente donde es posible (ADD COLUMN IF NOT EXISTS, CREATE ... IF NOT
-- EXISTS, DROP CONSTRAINT IF EXISTS antes de recrear un CHECK).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. athletes: vector rico de perfil (D-A limitador, D-F genero/ciclo, anos,
--    peso, ciclo de recuperacion ya existe -- ver recovery_cycle_weeks previo).
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.athletes
  add column if not exists years_training smallint,
  add column if not exists body_weight_kg numeric(5,2),
  add column if not exists performance_limiter_swim text,
  add column if not exists performance_limiter_bike text,
  add column if not exists performance_limiter_run text,
  add column if not exists gender text,
  add column if not exists menstrual_cycle_tracking boolean not null default false;

-- recovery_cycle_weeks ya existe en athletes (visto en database.types.ts); no se
-- toca aqui. Se documenta solo para que quede claro que no falta nada de D-D.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'athletes_performance_limiter_swim_check'
  ) then
    alter table public.athletes
      add constraint athletes_performance_limiter_swim_check
      check (performance_limiter_swim in ('vo2max', 'economy', 'strength', 'none'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'athletes_performance_limiter_bike_check'
  ) then
    alter table public.athletes
      add constraint athletes_performance_limiter_bike_check
      check (performance_limiter_bike in ('vo2max', 'economy', 'strength', 'none'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'athletes_performance_limiter_run_check'
  ) then
    alter table public.athletes
      add constraint athletes_performance_limiter_run_check
      check (performance_limiter_run in ('vo2max', 'economy', 'strength', 'none'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'athletes_gender_check'
  ) then
    alter table public.athletes
      add constraint athletes_gender_check
      check (gender in ('male', 'female', 'other', 'prefer_not_to_say'));
  end if;
end $$;

comment on column public.athletes.years_training is 'Anos de entrenamiento (moderador de carga maxima y tasa de adaptacion). Fase 1 del copiloto de individualizacion.';
comment on column public.athletes.body_weight_kg is 'Peso corporal en kg (normalizacion w/kg, flag RED-S). Fase 1 del copiloto de individualizacion.';
comment on column public.athletes.performance_limiter_swim is 'Limitador declarado por el coach para natacion: vo2max, economy, strength o none. D-A: sesgo proporcional a la brecha (k=0.10 default), heuristica no evidencia.';
comment on column public.athletes.performance_limiter_bike is 'Limitador declarado por el coach para ciclismo. Ver performance_limiter_swim.';
comment on column public.athletes.performance_limiter_run is 'Limitador declarado por el coach para carrera. Ver performance_limiter_swim.';
comment on column public.athletes.gender is 'D-F: dato capturado en V1. El ajuste fino de zonas por genero/ciclo queda para V2; en V1 solo alimenta el aviso en el rationale.';
comment on column public.athletes.menstrual_cycle_tracking is 'D-F: si el coach hace seguimiento del ciclo menstrual de la atleta. V1 solo captura el dato; el ajuste de zonas es V2.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. athlete_goal_events: ancla PMC (target_ctl, prioridad, TSB objetivo dia A)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.athlete_goal_events
  add column if not exists target_ctl numeric(6,2),
  add column if not exists tsb_target_race_day numeric not null default 20;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'athlete_goal_events_priority_check'
  ) then
    alter table public.athlete_goal_events
      add constraint athlete_goal_events_priority_check
      check (priority in ('A', 'B', 'C'));
  end if;
end $$;

comment on column public.athlete_goal_events.target_ctl is 'CTL objetivo en la fecha del evento. Sustituye el ctl_actual*1.15 hardcodeado (Fase 2); base de computeRampRate.';
comment on column public.athlete_goal_events.priority is 'Prioridad TrainingPeaks-style: A = taper completo, B = taper 2-3 dias, C = train-through sin taper.';
comment on column public.athlete_goal_events.tsb_target_race_day is 'D-G/D-D: TSB (forma) objetivo el dia del evento. Default +20 (heuristica de practitioner, Coggan/Couzens; no peer-reviewed). Carrera B: 0-10, carrera C: -10-0.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. athlete_thresholds: indice de frescura (D-G, aviso a 45 dias)
-- ─────────────────────────────────────────────────────────────────────────────
-- No existe columna `discipline` (texto) ni `tested_at`: la tabla real usa
-- discipline_id (FK a disciplines) y updated_at. El indice acelera la lectura
-- "umbral mas reciente por atleta/disciplina" que alimenta el aviso de frescura.

create index if not exists athlete_thresholds_athlete_discipline_updated_idx
  on public.athlete_thresholds (athlete_id, discipline_id, updated_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. coach_dial_overrides: los 3 diales del panel de individualizacion
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.coach_dial_overrides (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.periodizations(id) on delete cascade,
  dial_name   text not null,
  value       numeric(4,3) not null check (value between -1 and 1),
  updated_at  timestamptz not null default now(),
  unique (plan_id, dial_name)
);

comment on table public.coach_dial_overrides is 'Diales del coach por plan (objetivos-y-diales.md): volume_vs_intensity, progresion_base_vs_especifico, limiter_emphasis. value en [-1,1], multiplicador weight*(1+value*0.20) con tope 0.40.';

alter table public.coach_dial_overrides enable row level security;

drop policy if exists coach_dial_overrides_owner on public.coach_dial_overrides;
create policy coach_dial_overrides_owner on public.coach_dial_overrides
  for all
  using (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = coach_dial_overrides.plan_id and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = coach_dial_overrides.plan_id and a.coach_id = (select auth.uid())
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. period_objectives: objetivos por periodo, texto libre por disciplina
-- ─────────────────────────────────────────────────────────────────────────────
-- Nota (pre-implementacion-gate.md §1): el diseno original era un catalogo
-- cerrado de 7 objetivos (enum). El coach lo redefinio a texto libre por
-- disciplina; el catalogo de 7 se degrada a chips de sugerencia en la UI, no
-- llega al backend como enum. Por eso `free_text` es la columna de entrada y
-- no hay columna `objective` cerrada.

create table if not exists public.period_objectives (
  id                 uuid primary key default gen_random_uuid(),
  plan_id            uuid not null references public.periodizations(id) on delete cascade,
  discipline         text not null check (discipline in ('swim', 'bike', 'run')),
  week_from          int not null,
  week_to            int not null,
  free_text          text not null,
  zone_weight_delta  jsonb,
  volume_delta_pct   numeric,
  rationale          text,
  confidence         text,
  status             text not null default 'proposed' check (status in ('proposed', 'accepted', 'discarded')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (week_to >= week_from)
);

comment on table public.period_objectives is 'Objetivos por periodo (Modo B), texto libre por disciplina y rango de semanas. El texto se persiste siempre (proposed/accepted/discarded); zone_weight_delta SUSTITUYE (no multiplica) phase_sequence_factor de esa disciplina/tramo si status=accepted.';
comment on column public.period_objectives.free_text is 'Frase del coach por disciplina, p.ej. "mas enfasis en umbral". Input al modelo, no un enum; el catalogo de 7 sugerido en UI solo inserta texto editable.';
comment on column public.period_objectives.zone_weight_delta is 'Delta de peso por zona propuesto por el modelo a partir de free_text, normalizado a suma 0. Solo se aplica si status=accepted.';
comment on column public.period_objectives.confidence is 'Marcador de confianza del rationale: [evidencia] solo para Bosquet/Nielsen/Impellizzeri/Buist/Silva Oliveira/Filipas(direccion)/Karsten/Joyner(direccion); el resto [heuristica].';

create index if not exists period_objectives_plan_idx
  on public.period_objectives (plan_id);

alter table public.period_objectives enable row level security;

drop policy if exists period_objectives_owner on public.period_objectives;
create policy period_objectives_owner on public.period_objectives
  for all
  using (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = period_objectives.plan_id and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = period_objectives.plan_id and a.coach_id = (select auth.uid())
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- Fin. Regenerar tipos tras aplicar: mcp supabase generate_typescript_types
-- (o el script npm equivalente) -- pendiente hasta que esta migracion se
-- aplique de verdad en la BD.
-- ─────────────────────────────────────────────────────────────────────────────
