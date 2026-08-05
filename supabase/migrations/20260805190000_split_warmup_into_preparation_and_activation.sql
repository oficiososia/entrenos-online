-- Partir el calentamiento en dos piezas: preparación y activación.
--
-- Por qué. El destilado de los dos años del entrenador
-- (docs/specs/importacion-historico-coach/metodologia-destilada.md §P2) muestra
-- una secuencia de TRES tramos, no dos:
--
--   PREPARACIÓN          →  ACTIVACIÓN            →  BLOQUE PRINCIPAL
--   Bici:    50' Z1         4x1' Z5 /2'              3x8' race pace
--   Carrera: 20' Z1         4x40" progresivos        6x800/1' Z6
--   Natación: 800-1200m téc. 8x50 progresivos        bloque de calidad
--
-- Y los dos tramos ESCALAN CON COSAS DISTINTAS:
--   · la preparación, con el TAMAÑO de la sesión y la disciplina. Es la misma
--     antes de un Z2 que antes de un Z6: no sabe qué viene después.
--   · la activación, con la DEMANDA del bloque principal. Es lo único que sí
--     lo sabe. Es potenciación, no calentamiento.
--
-- Meterlos en un único `warmup` obligaba a multiplicar el catálogo (zona ×
-- tamaño × nivel). Separados, se SUMA: 3 preparaciones + 3 activaciones por
-- disciplina en vez de 45 piezas monolíticas que además no recombinan.
--
-- `warmup` sigue siendo válido a propósito: las 15 piezas sembradas en
-- 20260526250100 lo usan y el código actual las lee. La migración ABRE el
-- modelo; el reparto real llega cuando se siembre el catálogo extraído del
-- histórico.

alter table public.workout_sessions
  drop constraint if exists workout_sessions_piece_kind_check;

alter table public.workout_sessions
  add constraint workout_sessions_piece_kind_check
  check (piece_kind = any (array[
    'warmup',       -- legado: calentamiento sin partir (las 15 piezas semilla)
    'preparation',  -- soltar/rodar. Indexa por disciplina × tamaño de sesión
    'activation',   -- progresivos/toques. Indexa por disciplina × banda de zona
    'main_block',
    'cooldown',
    'transition',
    'full_session'
  ]));

-- Banda de zona a la que sirve una ACTIVACIÓN.
--
-- Las cuatro bandas NO son taxonomía nueva: salen del mapeo Cejuela → catálogo
-- que ya fijó docs/metodologias/z1-base-clasificacion.md §3 (VT1 = techo de Z2,
-- VT2 = techo de Z4).
--
--   macro_z1      Z1-Z2  por debajo de VT1 — NO lleva activación: los primeros
--                        minutos de la sesión ya son la rampa
--   macro_z2      Z3-Z4  entre umbrales — progresivos cortos, solo encontrar
--                        el ritmo
--   macro_z3      Z5-Z6  por encima de VT2 — toques reales: la cinética del
--                        VO2 es lenta y sin esto se pierde la primera serie
--   neuromuscular Z7-Z8  encender el sistema nervioso con recuperación
--                        completa, sin acumular lactato
alter table public.workout_sessions
  add column if not exists activation_zone_band text;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_activation_zone_band_check;

alter table public.workout_sessions
  add constraint workout_sessions_activation_zone_band_check
  check (
    activation_zone_band is null
    or activation_zone_band = any (array['macro_z2', 'macro_z3', 'neuromuscular'])
  );

-- No existe banda `macro_z1` en la tabla A PROPÓSITO: en Z1-Z2 la pieza no se
-- crea, no se crea vacía. Poder guardarla invitaría a rellenarla.

-- Tamaño de sesión al que sirve una PREPARACIÓN.
--
-- Es el eje que las 15 piezas semilla ya usaban sin nombrarlo (corto/medio/
-- largo, con level_id NULL). Aquí pasa a ser un dato consultable en vez de una
-- convención escondida en el nombre.
--
-- El volumen se escala SOLO por aquí. Escalarlo además por nivel es contar dos
-- veces la misma variable: un N2 ya tiene sesiones más cortas por ser N2, y ese
-- doble conteo es lo que produce al principiante con más calentamiento que
-- serie principal.
alter table public.workout_sessions
  add column if not exists size_band text;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_size_band_check;

alter table public.workout_sessions
  add constraint workout_sessions_size_band_check
  check (
    size_band is null
    or size_band = any (array['corto', 'medio', 'largo'])
  );

-- Coherencia: cada eje solo tiene sentido en su pieza. Sin esto acabaríamos con
-- preparaciones que dicen servir a una banda de zona, que es justo la confusión
-- que esta migración viene a deshacer.
alter table public.workout_sessions
  drop constraint if exists workout_sessions_piece_axes_check;

alter table public.workout_sessions
  add constraint workout_sessions_piece_axes_check
  check (
    (activation_zone_band is null or piece_kind = 'activation')
    and (size_band is null or piece_kind in ('preparation', 'warmup'))
  );

comment on column public.workout_sessions.activation_zone_band is
  'Banda de zona del bloque PRINCIPAL a la que sirve esta activación (Cejuela: macro_z2 = Z3-Z4 entre umbrales, macro_z3 = Z5-Z6 sobre VT2, neuromuscular = Z7-Z8). Solo para piece_kind = activation. En Z1-Z2 no se crea pieza.';

comment on column public.workout_sessions.size_band is
  'Tamaño de sesión al que sirve esta preparación. Único eje por el que se escala el volumen del calentamiento — el nivel escala la COMPLEJIDAD, no el volumen.';

create index if not exists workout_sessions_activation_lookup_idx
  on public.workout_sessions (discipline_id, activation_zone_band)
  where piece_kind = 'activation';

create index if not exists workout_sessions_preparation_lookup_idx
  on public.workout_sessions (discipline_id, size_band)
  where piece_kind = 'preparation';
