-- Cuantas veces escribio el entrenador esta pieza en su historico.
--
-- No es un contador de uso de la app: es FRECUENCIA HISTORICA, y es el unico
-- criterio honesto para elegir una activacion. Los datos dicen que la
-- activacion no depende de la zona ni del nivel — depende de la plantilla
-- vigente, que todavia no modelamos. Mientras tanto, "la que mas escribe" es
-- mejor default que "la primera que salga".
alter table public.workout_sessions
  add column if not exists historical_uses smallint;

comment on column public.workout_sessions.historical_uses is
  'Veces que el entrenador escribio esta pieza en su historico (2025-26). Criterio de preferencia cuando no hay otro eje — sobre todo en las activaciones, que no tienen ni zona ni nivel.';

update public.workout_sessions
   set historical_uses = (regexp_match(notes, 'Escrito (\d+) veces'))[1]::smallint
 where notes ~ 'Escrito \d+ veces' and historical_uses is null;