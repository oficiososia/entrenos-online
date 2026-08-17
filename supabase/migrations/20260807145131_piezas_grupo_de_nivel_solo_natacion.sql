-- Grupo de nivel de una pieza. Rango, no numero suelto: los datos no dan para
-- una pieza por nivel, dan para TRES grupos — y solo en natacion.
--
-- Por que solo natacion: es la unica disciplina donde el calentamiento tiene
-- contenido tecnico de carga. Un N2 no ejecuta con sentido un
-- `3x 4x75 25PM LAT 25GAMBRILL 25ROCE AGUA`: lo hace mal y consolida el error.
-- En bici y carrera la preparacion es un ritual invariante (`20'Z1` 19 veces)
-- y meterle niveles seria fabricar variedad que el entrenador no tiene.
--
-- Y lo que cambia con el nivel es la COMPLEJIDAD, no el volumen. El volumen ya
-- escala por `size_band`; escalarlo tambien por nivel es contar dos veces la
-- misma variable y produce al principiante con mas calentamiento que serie.
--
-- NULL = sirve a cualquier nivel. Es el caso de bici, carrera y todas las
-- activaciones.
alter table public.workout_sessions
  add column if not exists level_min smallint,
  add column if not exists level_max smallint;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_level_range_check;

alter table public.workout_sessions
  add constraint workout_sessions_level_range_check
  check (
    (level_min is null and level_max is null)
    or (level_min between 1 and 10 and level_max between 1 and 10 and level_min <= level_max)
  );

comment on column public.workout_sessions.level_min is
  'Nivel minimo al que sirve la pieza. NULL = cualquiera. Solo se usa en las preparaciones de natacion, donde lo que cambia con el nivel es la COMPLEJIDAD tecnica (no el volumen, que ya escala por size_band).';

create index if not exists workout_sessions_nivel_lookup_idx
  on public.workout_sessions (discipline_id, piece_kind, level_min, level_max);

-- Clasificacion por COMPLEJIDAD, con regla explicita:
--   N1-3   uno o dos elementos, sin drills con nombre ni tecnica combinada
--   N4-6   patrones alternados o dos-tres elementos, material simple
--   N7-10  drills con nombre propio (PM LAT, GAMBRILL, ROCE AGUA,
--          punos-ok-manos), tres o mas elementos, o material + tecnica juntos
--
-- Es un criterio MIO leyendo sus literales, no un dato extraido: queda
-- pendiente de que el entrenador lo revise pieza a pieza.
update workout_sessions set level_min = 1, level_max = 3
 where piece_kind = 'preparation' and name in (
   'Preparación natacion · 4x100/15" Z1',
   'Preparación natacion · 600 AL VLM',
   'Preparación natacion · 800/20" AL PA Z1',
   'Preparación natacion · 400/20" TUBO PA Z1',
   'Preparación natacion · 4x100/10". 75Z1-25DESC'
 );

update workout_sessions set level_min = 4, level_max = 6
 where piece_kind = 'preparation' and name in (
   'Preparación natacion · 8x50/10" 1 Z1 - 1 25M25Z1',
   'Preparación natacion · 4x200/15" 50Z2-150Z1. saltando estimulo',
   'Preparación natacion · 12x50/10". 1 Z1 - 1 PROG Z2',
   'Preparación natacion · 2x 200 5CLPROG-5CLZ1',
   'Preparación natacion · 1000 variando entre pies y tecnica nado Z1.',
   'Preparación natacion · 4x150/10" 50Z1 - 25DESC',
   'Preparación natacion · 400/20"AL 25PN ESP - 75 Z1'
 );

update workout_sessions set level_min = 7, level_max = 10
 where piece_kind = 'preparation' and name in (
   'Preparación natacion · 4x150/10" 50Z1-25 DESC-50Z1-25ESP',
   'Preparación natacion · 4x200/10" TUBO BR pa 75Z1-25 MAX DESL.',
   'Preparación natacion · 3x 4x75/10" 25PM LAT 25GAMBRILL 25ROCE AGUA',
   'Preparación natacion · 4x200/15" br tubo pa (25 rem - 25 prog)',
   'Preparación natacion · 12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa',
   'Preparación natacion · 6x100/10" 1. Z1 1. puños-ok-manos-prog',
   'Preparación natacion · 8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP'
 );