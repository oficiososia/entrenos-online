-- G1: Seed de 15 plantillas (warm-ups + cool-downs) por disciplina
-- Aplicado al remoto via MCP apply_migration (name: workout_sessions_seed_templates).
-- owner_user_id = NULL → plantillas del sistema, lectura para `authenticated`.
-- discipline_id: natacion=1, ciclismo=2, carrera=3
-- Cada plantilla: 1 session (kind='template') + 1 session_segment con custom_description.

with templates(name, discipline_id, total_s, segment_kind, descr, volume_m) as (
  values
    -- Natacion (3 warmup + 2 cooldown)
    ('Calentamiento natacion corto'::text, 1::smallint, 600, 'warmup'::text,
      '400m suave + 4x50m progresivos r:15s + 100m tecnica', 700),
    ('Calentamiento natacion medio',        1::smallint, 900, 'warmup',
      '600m suave + 6x50m progresivos r:15s + 200m tecnica', 1100),
    ('Calentamiento natacion largo',        1::smallint,1200, 'warmup',
      '800m suave + 8x50m progresivos r:15s + 200m tecnica + 4x25m sprints suaves', 1500),
    ('Vuelta a la calma natacion corto',    1::smallint, 300, 'cooldown',
      '200m suave alternando estilos', 200),
    ('Vuelta a la calma natacion medio',    1::smallint, 600, 'cooldown',
      '400m muy suave + 100m espalda', 500),

    -- Ciclismo (3 warmup + 2 cooldown)
    ('Calentamiento bici corto',            2::smallint, 600, 'warmup',
      '10'' Z1 progresivo', null),
    ('Calentamiento bici medio',            2::smallint,1200, 'warmup',
      '10'' Z1 + 5x30s a Z4 r:30s suave + 5'' Z2', null),
    ('Calentamiento bici largo',            2::smallint,1500, 'warmup',
      '15'' Z1 + 5x1min Z3 r:1min Z1 + 5'' Z2', null),
    ('Vuelta a la calma bici corto',        2::smallint, 300, 'cooldown',
      '5'' Z1 cadencia alta', null),
    ('Vuelta a la calma bici medio',        2::smallint, 600, 'cooldown',
      '10'' Z1 cadencia 90rpm', null),

    -- Carrera (3 warmup + 2 cooldown)
    ('Calentamiento carrera corto',         3::smallint, 720, 'warmup',
      '8'' Z1 + movilidad dinamica + 4x80m progresivos', null),
    ('Calentamiento carrera medio',         3::smallint, 900, 'warmup',
      '10'' Z1 + movilidad + 4x100m progresivos r:caminando', null),
    ('Calentamiento carrera largo',         3::smallint,1200, 'warmup',
      '15'' Z1 + movilidad dinamica + 6x100m progresivos + 2x30s sprint suave', null),
    ('Vuelta a la calma carrera corto',     3::smallint, 480, 'cooldown',
      '8'' Z1 + estiramientos guiados', null),
    ('Vuelta a la calma carrera medio',     3::smallint, 600, 'cooldown',
      '10'' Z1 + estiramientos + movilidad', null)
),
inserted_sessions as (
  insert into public.workout_sessions
    (name, discipline_id, owner_user_id, kind, total_duration_estimate_s, notes)
  select
    t.name, t.discipline_id, null, 'template', t.total_s, null
  from templates t
  returning id, name
)
insert into public.session_segments
  (session_id, position, segment_kind, workout_id, custom_description, duration_seconds, volume_meters, notes)
select
  s.id, 1::smallint, t.segment_kind, null, t.descr, t.total_s, t.volume_m, null
from inserted_sessions s
join templates t on t.name = s.name;
