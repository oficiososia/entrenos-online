-- Palanca doble: discipline_id opcional
-- ---------------------------------------------------------------------------
-- Desbloquea dos capacidades de una vez (docs/specs/entrenos-complejos/):
--   (a) arco-calentamientos.md  → una PIEZA de calentamiento SIN disciplina =
--       multidisciplina, compartible entre bici y carrera (y quien quiera).
--   (b) transiciones-bricks.md  → un SEGMENTO puede llevar su propia disciplina;
--       si es null, HEREDA la de la sesión padre (bricks bici→carrera dejan de
--       aplanarse a una sola disciplina).
--
-- APLICADA. No figura en `supabase_migrations.schema_migrations` —se corrió fuera
-- de la herramienta de migraciones— pero el efecto ESTÁ: comprobado 2026-08-29,
-- `workout_sessions.discipline_id` tiene is_nullable = YES y
-- `session_segments.discipline_id` existe. La cabecera decía «No aplicada desde
-- el asistente» y era falso.
--
-- Idempotente/defensiva: `drop not null` es idempotente por naturaleza y
-- la columna nueva se añade con `if not exists`.
-- ---------------------------------------------------------------------------

-- (a) La sesión puede no tener disciplina líder = pieza multidisciplina.
--     La FK a disciplines SIGUE viva (una FK sobre columna nullable es válida:
--     null simplemente no la comprueba).
alter table public.workout_sessions
  alter column discipline_id drop not null;

comment on column public.workout_sessions.discipline_id is
  'Disciplina líder de la sesión (FK disciplines). NULL = pieza MULTIDISCIPLINA: '
  'un calentamiento/vuelta a la calma sin disciplina propia, compartible entre '
  'bici y carrera (el selector de piezas la ofrece a ambas). Ver '
  'docs/specs/entrenos-complejos/arco-calentamientos.md.';

-- (b) El segmento puede declarar SU disciplina (bricks). NULL = hereda de la
--     sesión padre (comportamiento actual: la disciplina es de la sesión).
alter table public.session_segments
  add column if not exists discipline_id bigint references public.disciplines(id);

comment on column public.session_segments.discipline_id is
  'Disciplina propia del segmento (FK disciplines). NULL = HEREDA la de la '
  'workout_session padre. Distinto de NULL solo en bricks/transiciones, donde un '
  'segmento es de otra disciplina que la sesión (p.ej. sesión líder ciclismo con '
  'un segmento de carrera). Ver docs/specs/entrenos-complejos/transiciones-bricks.md.';

-- Índice para el filtro/agregación por disciplina de segmento (parcial: solo las
-- filas que declaran disciplina propia — la inmensa mayoría hereda con NULL).
create index if not exists session_segments_discipline_id_idx
  on public.session_segments (discipline_id)
  where discipline_id is not null;
