-- Quitar `activation_regime`: la activación no tiene eje intrínseco.
--
-- Tercer intento y último. El eje de la activación se ha buscado en dos sitios
-- y no estaba en ninguno:
--
--   1. `activation_zone_band` (20260805190000) — banda de zona, por doctrina
--      Cejuela. Falso: la zona no predice la activación.
--   2. `activation_regime` (20260805200000) — régimen del main (sostenido /
--      máximo). Cierto SOLO en la temporada 2024-25 (10/10 y 4/4 sin
--      excepciones), que es justo la que se descartó por estar muerta. En
--      2025-26 no se sostiene y aparecen formas que la regla no predecía.
--
-- Lo que dicen los datos (167 pares zona↔calentamiento, tres análisis
-- independientes por disciplina, `historico-tp\analisis-zona-calentamiento\`):
-- la activación es una PLANTILLA que el entrenador mantiene 3-4 semanas y
-- luego sustituye. Cuando cambia, cambia para todas las zonas a la vez.
--
--   · Carrera — `4x40" progresivos` idéntico carácter a carácter 12 de 12,
--     de Z5 a Z8, entre el 8-ene y el 19-mar-2025. Y dos sesiones Z5
--     separadas por 7 días con activaciones distintas.
--   · Natación — `8x50/10" prog 1-4` ante Z5 y Z6 en la misma temporada.
--   · Ciclismo — el escalado que parecía por zona (Z4→8, Z5→12 repeticiones)
--     es del calendario: sube a 12 el 24-feb-2026, se congela cuatro semanas,
--     y cae a 6 el 26-mar al cambiar el bloque. La MISMA zona Z4 recibe 8, 6
--     y 6 según la fecha.
--
-- Conclusión: "qué activación toca" no es un atributo de la pieza, es de su
-- ASOCIACIÓN a una ventana de semanas — la misma capa donde ya se dejó la
-- progresión en 20260805200000. Una activación es, simplemente, una pieza de
-- una disciplina. Menos piezas, no más.

drop index if exists public.workout_sessions_activation_lookup_idx;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_piece_axes_check;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_activation_regime_check;

-- Se elimina sin migrar datos: la columna nunca llegó a poblarse (0 filas).
alter table public.workout_sessions
  drop column if exists activation_regime;

-- `size_band` SÍ se queda: es el único eje que los datos sostienen. En el
-- rodaje de carrera la preparación es literalmente relleno — `prep = duración
-- total − 16'`, r=0,98 sobre el histórico. No escala con nada más.
alter table public.workout_sessions
  add constraint workout_sessions_piece_axes_check
  check (size_band is null or piece_kind in ('preparation', 'warmup'));

create index if not exists workout_sessions_activation_lookup_idx
  on public.workout_sessions (discipline_id)
  where piece_kind = 'activation';
