-- Umbrales por atleta (manuales) + definiciones de zonas estándar (% del umbral).
-- Fase Z-back: traducir zonas genéricas Z1-Z8 a ritmos/potencias reales por atleta.
-- Aplicada vía MCP apply_migration.

-- ---------------------------------------------------------------------------
-- Tabla 1: athlete_thresholds — el "ancla" de cada atleta por disciplina.
-- ---------------------------------------------------------------------------
create table public.athlete_thresholds (
  athlete_id    uuid not null references public.athletes(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete restrict,
  -- Natación/carrera: ritmo umbral en segundos (seg/100m o seg/km). Menos = más rápido.
  threshold_pace_seconds int,
  -- Ciclismo: FTP en W/kg.
  threshold_cycling_decimal numeric(4,2),
  updated_at    timestamptz not null default now(),
  notes         text,
  primary key (athlete_id, discipline_id),
  -- Documentado: pace para disciplinas 1 (natación) y 3 (carrera);
  -- decimal para disciplina 2 (ciclismo). Al menos uno presente.
  check (threshold_pace_seconds is not null or threshold_cycling_decimal is not null)
);

comment on table public.athlete_thresholds is
  'Umbral manual por atleta y disciplina (ancla para traducir zonas Z1-Z8 a ritmos/W·kg reales).';
comment on column public.athlete_thresholds.threshold_pace_seconds is
  'Natación: ritmo CSS en seg/100m. Carrera: ritmo umbral en seg/km. NULL para ciclismo.';
comment on column public.athlete_thresholds.threshold_cycling_decimal is
  'Ciclismo: FTP en W/kg. NULL para natación/carrera.';

alter table public.athlete_thresholds enable row level security;

-- RLS: el coach (dueño del atleta) puede leer/escribir los umbrales de SUS atletas.
create policy "athlete_thresholds_coach_rw" on public.athlete_thresholds
  for all to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_thresholds.athlete_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.athletes a
    where a.id = athlete_thresholds.athlete_id and a.coach_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- Tabla 2: zone_definitions — % estándar de cada zona Z1-Z8 por disciplina.
-- ---------------------------------------------------------------------------
create table public.zone_definitions (
  discipline_id smallint not null references public.disciplines(id) on delete cascade,
  zone_code     text not null,   -- 'Z1'..'Z8'
  -- Rango como fracción de la VELOCIDAD umbral (no del pace en tiempo).
  -- Para ciclismo es fracción del FTP (W/kg) directo.
  pct_low       numeric(4,3) not null,
  pct_high      numeric(4,3) not null,
  label         text,
  order_index   smallint not null,
  primary key (discipline_id, zone_code),
  check (pct_low > 0 and pct_high >= pct_low)
);

comment on table public.zone_definitions is
  'Definición estándar de zonas Z1-Z8 como fracción del umbral (velocidad para natación/carrera, FTP para ciclismo). Umbral ≈ frontera Z4. Fuente: modelo coherente de triatlón aprobado por Borja.';
comment on column public.zone_definitions.pct_low is
  'Fracción baja del umbral (velocidad/FTP). Para pace, corresponde al extremo MÁS LENTO de la zona.';
comment on column public.zone_definitions.pct_high is
  'Fracción alta del umbral (velocidad/FTP). Para pace, corresponde al extremo MÁS RÁPIDO de la zona.';

alter table public.zone_definitions enable row level security;

create policy "zone_definitions_read" on public.zone_definitions
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Seed: mismos % para las 3 disciplinas (modelo de triatlón coherente).
-- Umbral ≈ frontera Z4 (la zona Z4 cruza el 1.0).
-- ---------------------------------------------------------------------------
insert into public.zone_definitions (discipline_id, zone_code, pct_low, pct_high, label, order_index)
select disc.discipline_id, d.zone_code, d.pct_low, d.pct_high, d.label, d.order_index
from (
  values
    ('Z1', 0.600, 0.750, 'Recuperación',   1),
    ('Z2', 0.750, 0.850, 'Aeróbico base',  2),
    ('Z3', 0.850, 0.940, 'Tempo',          3),
    ('Z4', 0.940, 1.050, 'Umbral',         4),
    ('Z5', 1.050, 1.120, 'Sobre-umbral',   5),
    ('Z6', 1.120, 1.200, 'VO2max',         6),
    ('Z7', 1.200, 1.350, 'Anaeróbico',     7),
    ('Z8', 1.350, 1.600, 'Neuromuscular',  8)
) as d(zone_code, pct_low, pct_high, label, order_index)
cross join (values (1::smallint), (2::smallint), (3::smallint)) as disc(discipline_id);
