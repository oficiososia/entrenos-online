-- Seed de entrenos de BASE AERÓBICA en zonas bajas (Z1 / Z2)
-- Marco metodológico: Roberto Cejuela (≤VT1 = Z1 aeróbico extensivo/recuperación; VT1–VT2 = Z2 aeróbico base).
-- Cierra el hueco del catálogo (Z1=0, Z2=0) que impedía completar planes de fase base / polarizada.
--
-- Roles -> objetivos (clave única discipline+zone+objective+level):
--   Recuperación / Suave -> desarrollo_activar (2)
--   Rodaje / Aeróbico    -> desarrollo_generico (5)
--   Largo                -> desarrollo_progresion (4)
--
-- Convención: structure = SERIE PRINCIPAL (calentamiento/enfriamiento van aparte).
--   Z1 = continuo, sin calentamiento aparte (el suave es el calentamiento).
--   Z2 = serie principal; el calentamiento lo añade el sistema.
-- Natación por distance_m; ciclismo/carrera por duration_s.
-- Idempotente: ON CONFLICT DO NOTHING + guarda anti-duplicado en workouts.

with seed(discipline_id, zone_id, objective_id, level_n, dur_s, vol_m, name, descr, structure) as (
  values
    -- ===================== NATACIÓN (discipline 1) =====================
    -- Suave Z1 (recuperación) — continuo
    (1::smallint, 1::smallint, 2::smallint, 1::smallint, null::int, 1200::int,
      'Natación suave (recuperación) N1', '1200 continuo suave Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"distance_m":1200}]}'::jsonb),
    (1, 1, 2, 5, null, 2000,
      'Natación suave (recuperación) N5', '2000 continuo suave Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"distance_m":2000}]}'::jsonb),
    (1, 1, 2, 8, null, 2800,
      'Natación suave (recuperación) N8', '2800 continuo suave Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"distance_m":2800}]}'::jsonb),
    -- Aeróbico Z2 — serie / continuo
    (1, 4, 5, 1, null, 1800,
      'Natación aeróbica base N1', '6x300 Z2 (r=30")',
      '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","target":{"zone":"Z2"},"distance_m":300},{"type":"rest","duration_s":30}]}]}'::jsonb),
    (1, 4, 5, 5, null, 2800,
      'Natación aeróbica base N5', '2800 continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2800}]}'::jsonb),
    (1, 4, 5, 8, null, 3800,
      'Natación aeróbica base N8', '3800 continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3800}]}'::jsonb),
    -- Largo Z1 — continuo fácil (el grueso del volumen)
    (1, 1, 4, 1, null, 2500,
      'Natación largo continuo N1', '2500 continuo fácil Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"distance_m":2500}]}'::jsonb),
    (1, 1, 4, 5, null, 3500,
      'Natación largo continuo N5', '3500 continuo fácil Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"distance_m":3500}]}'::jsonb),
    (1, 1, 4, 8, null, 4500,
      'Natación largo continuo N8', '4500 continuo fácil Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"distance_m":4500}]}'::jsonb),

    -- ===================== CICLISMO (discipline 2) =====================
    -- Recuperación Z1 — continuo
    (2, 2, 2, 1, 2400, null,
      'Ciclismo recuperación N1', '40'' continuo Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"duration_s":2400}]}'::jsonb),
    (2, 2, 2, 5, 3600, null,
      'Ciclismo recuperación N5', '60'' continuo Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"duration_s":3600}]}'::jsonb),
    (2, 2, 2, 8, 4500, null,
      'Ciclismo recuperación N8', '75'' continuo Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"duration_s":4500}]}'::jsonb),
    -- Rodaje Z2 — continuo
    (2, 5, 5, 1, 4500, null,
      'Ciclismo rodaje aeróbico N1', '75'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":4500}]}'::jsonb),
    (2, 5, 5, 5, 7200, null,
      'Ciclismo rodaje aeróbico N5', '120'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":7200}]}'::jsonb),
    (2, 5, 5, 8, 9000, null,
      'Ciclismo rodaje aeróbico N8', '150'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":9000}]}'::jsonb),
    -- Largo Z2 — continuo (N8 240'' requiere subir cap del planner para programarse)
    (2, 5, 4, 1, 7200, null,
      'Ciclismo largo N1', '120'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":7200}]}'::jsonb),
    (2, 5, 4, 5, 10800, null,
      'Ciclismo largo N5', '180'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":10800}]}'::jsonb),
    (2, 5, 4, 8, 14400, null,
      'Ciclismo largo N8', '240'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":14400}]}'::jsonb),

    -- ===================== CARRERA (discipline 3) =====================
    -- Recuperación Z1 — continuo
    (3, 3, 2, 1, 1800, null,
      'Carrera recuperación N1', '30'' continuo Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"duration_s":1800}]}'::jsonb),
    (3, 3, 2, 5, 2400, null,
      'Carrera recuperación N5', '40'' continuo Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"duration_s":2400}]}'::jsonb),
    (3, 3, 2, 8, 3000, null,
      'Carrera recuperación N8', '50'' continuo Z1',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z1"},"duration_s":3000}]}'::jsonb),
    -- Rodaje Z2 — continuo
    (3, 6, 5, 1, 2700, null,
      'Carrera rodaje aeróbico N1', '45'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":2700}]}'::jsonb),
    (3, 6, 5, 5, 3600, null,
      'Carrera rodaje aeróbico N5', '60'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":3600}]}'::jsonb),
    (3, 6, 5, 8, 4500, null,
      'Carrera rodaje aeróbico N8', '75'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":4500}]}'::jsonb),
    -- Largo Z2 — continuo
    (3, 6, 4, 1, 3600, null,
      'Carrera largo N1', '60'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":3600}]}'::jsonb),
    (3, 6, 4, 5, 5400, null,
      'Carrera largo N5', '90'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":5400}]}'::jsonb),
    (3, 6, 4, 8, 7200, null,
      'Carrera largo N8', '120'' continuo Z2',
      '{"version":1,"steps":[{"type":"interval","target":{"zone":"Z2"},"duration_s":7200}]}'::jsonb)
),
ins_blocks as (
  insert into public.workout_blocks (
    discipline_id, zone_id, objective_id, level_id,
    target_duration_seconds, target_volume_meters,
    zone_volume_seconds, zone_volume_meters,
    name, notes, structure
  )
  select s.discipline_id, s.zone_id, s.objective_id, al.id,
         s.dur_s, s.vol_m,
         s.dur_s, s.vol_m,
         s.name,
         'Base aeróbica (marco Cejuela). structure = serie principal; cal/enfriamiento aparte.',
         s.structure
  from seed s
  join public.athlete_levels al on al.n = s.level_n
  on conflict (discipline_id, zone_id, objective_id, level_id) do nothing
  returning id, discipline_id, zone_id, objective_id, level_id
)
insert into public.workouts (block_id, variation_index, description, structure, structure_status)
select b.id, 1, s.descr, s.structure, 'manual'
from ins_blocks b
join public.athlete_levels al on al.id = b.level_id
join seed s
  on s.discipline_id = b.discipline_id
 and s.zone_id       = b.zone_id
 and s.objective_id  = b.objective_id
 and s.level_n       = al.n
where not exists (
  select 1 from public.workouts w where w.block_id = b.id and w.variation_index = 1
);
