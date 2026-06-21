-- Remodela los 7 bricks (bloques 359-365) — que estaban mal modelados como un
-- único bloque de ciclismo con bici+transición+carrera dentro — en SESIONES
-- multi-segmento (bici principal + transición + carrera principal).
--
-- Por qué: un brick es multi-disciplina; como bloque de ciclismo la IA lo
-- planificaba como ciclismo puro (ignora la carga de carrera). Como sesión, deja
-- de contaminar el emparejamiento de la IA (que solo auto-asigna workouts) y
-- queda disponible en el catálogo para asignación manual.
--
-- discipline_id de la sesión = ciclismo (disciplina líder; arranca en bici).
-- FK verificado: 0 referencias en workout_assignments / session_segments.

-- ── Brick 362 — Z2 iniciación N3 ────────────────────────────────────────────
with s as (
  insert into public.workout_sessions (name, discipline_id, level_id, kind, owner_user_id, notes, total_duration_estimate_s)
  values ('Brick Z2 iniciación 75 min N3', (select id from public.disciplines where code='ciclismo'), (select id from public.athlete_levels where n=3), 'session', null, 'Remodelado desde bloque brick #362', 4500)
  returning id
)
insert into public.session_segments (session_id, position, segment_kind, custom_description, duration_seconds)
select id, 0, 'main', 'Bici 60 min Z2', 3600 from s
union all select id, 1, 'transition', 'Transición (cambio bici→carrera)', null from s
union all select id, 2, 'main', 'Carrera 15 min Z2', 900 from s;

-- ── Brick 359 — Z2 aeróbico N8 ──────────────────────────────────────────────
with s as (
  insert into public.workout_sessions (name, discipline_id, level_id, kind, owner_user_id, notes, total_duration_estimate_s)
  values ('Brick Z2 aeróbico 75 min N8', (select id from public.disciplines where code='ciclismo'), (select id from public.athlete_levels where n=8), 'session', null, 'Remodelado desde bloque brick #359', 4500)
  returning id
)
insert into public.session_segments (session_id, position, segment_kind, custom_description, duration_seconds)
select id, 0, 'main', 'Bici 60 min Z2', 3600 from s
union all select id, 1, 'transition', 'Transición (cambio bici→carrera)', null from s
union all select id, 2, 'main', 'Carrera 15 min Z2', 900 from s;

-- ── Brick 360 — Z2 aeróbico N9 ──────────────────────────────────────────────
with s as (
  insert into public.workout_sessions (name, discipline_id, level_id, kind, owner_user_id, notes, total_duration_estimate_s)
  values ('Brick Z2 aeróbico 95 min N9', (select id from public.disciplines where code='ciclismo'), (select id from public.athlete_levels where n=9), 'session', null, 'Remodelado desde bloque brick #360', 5700)
  returning id
)
insert into public.session_segments (session_id, position, segment_kind, custom_description, duration_seconds)
select id, 0, 'main', 'Bici 75 min Z2', 4500 from s
union all select id, 1, 'transition', 'Transición (cambio bici→carrera)', null from s
union all select id, 2, 'main', 'Carrera 20 min Z2', 1200 from s;

-- ── Brick 361 — Z2 largo N10 ────────────────────────────────────────────────
with s as (
  insert into public.workout_sessions (name, discipline_id, level_id, kind, owner_user_id, notes, total_duration_estimate_s)
  values ('Brick Z2 largo 115 min N10', (select id from public.disciplines where code='ciclismo'), (select id from public.athlete_levels where n=10), 'session', null, 'Remodelado desde bloque brick #361', 6900)
  returning id
)
insert into public.session_segments (session_id, position, segment_kind, custom_description, duration_seconds)
select id, 0, 'main', 'Bici 90 min Z2', 5400 from s
union all select id, 1, 'transition', 'Transición (cambio bici→carrera)', null from s
union all select id, 2, 'main', 'Carrera 25 min Z2', 1500 from s;

-- ── Brick 363 — tempo N8 ────────────────────────────────────────────────────
with s as (
  insert into public.workout_sessions (name, discipline_id, level_id, kind, owner_user_id, notes, total_duration_estimate_s)
  values ('Brick tempo 95 min N8', (select id from public.disciplines where code='ciclismo'), (select id from public.athlete_levels where n=8), 'session', null, 'Remodelado desde bloque brick #363', 5700)
  returning id
)
insert into public.session_segments (session_id, position, segment_kind, custom_description, duration_seconds)
select id, 0, 'main', 'Bici 75 min — calentamiento 10 Z1 + 2×20 Z3 (r5) + Z1', 4500 from s
union all select id, 1, 'transition', 'Transición (cambio bici→carrera)', null from s
union all select id, 2, 'main', 'Carrera 20 min Z2', 1200 from s;

-- ── Brick 364 — tempo N9 ────────────────────────────────────────────────────
with s as (
  insert into public.workout_sessions (name, discipline_id, level_id, kind, owner_user_id, notes, total_duration_estimate_s)
  values ('Brick tempo 115 min N9', (select id from public.disciplines where code='ciclismo'), (select id from public.athlete_levels where n=9), 'session', null, 'Remodelado desde bloque brick #364', 6900)
  returning id
)
insert into public.session_segments (session_id, position, segment_kind, custom_description, duration_seconds)
select id, 0, 'main', 'Bici 90 min — calentamiento 10 Z1 + 2×20 Z3 (r5) + Z1', 5400 from s
union all select id, 1, 'transition', 'Transición (cambio bici→carrera)', null from s
union all select id, 2, 'main', 'Carrera 25 min Z2-Z3', 1500 from s;

-- ── Brick 365 — tempo intenso N10 ──────────────────────────────────────────
with s as (
  insert into public.workout_sessions (name, discipline_id, level_id, kind, owner_user_id, notes, total_duration_estimate_s)
  values ('Brick tempo intenso 130 min N10', (select id from public.disciplines where code='ciclismo'), (select id from public.athlete_levels where n=10), 'session', null, 'Remodelado desde bloque brick #365', 7800)
  returning id
)
insert into public.session_segments (session_id, position, segment_kind, custom_description, duration_seconds)
select id, 0, 'main', 'Bici 90 min — 3×15 Z3', 5400 from s
union all select id, 1, 'transition', 'Transición (cambio bici→carrera)', null from s
union all select id, 2, 'main', 'Carrera 30 min Z3', 1800 from s;

-- ── Limpieza de los bloques-brick originales (orden por FKs) ────────────────
delete from public.workout_variations      where block_id between 359 and 365;
delete from public.workout_tag_assignments  where block_id between 359 and 365;
delete from public.workouts                 where block_id between 359 and 365;
delete from public.workout_blocks           where id       between 359 and 365;
