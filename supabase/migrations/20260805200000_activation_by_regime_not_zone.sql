-- Corregir el eje de la ACTIVACIÓN: régimen del bloque principal, no su zona.
--
-- La migración anterior (20260805190000) indexaba la activación por banda de
-- zona, siguiendo la doctrina Cejuela. Parecía sólido y era falso: las tres
-- extracciones independientes del histórico de dos años (1.118 segmentos con
-- literal verificado) coinciden en que la zona NO es el eje.
--
--   · Carrera — las 12 activaciones que preceden a un bloque principal son
--     TODAS `4x40" progresivos`, delante de Z5, Z6, Z7 y Z8 sin excepción.
--   · Natación — plantilla: `8x50/10" prog 1-4` en el 46%.
--   · Ciclismo — parecía escalar (`4x1' Z5 /2'` 10 de 10 ante mains
--     sostenidos), pero lo que hace es IMITAR EL RÉGIMEN del main, no
--     graduarlo: cuando el main es "al 100%", la activación pasa a
--     `Nx30" al 100%`. Son dos regímenes, no una escala.
--
-- Y el caso que separa las dos hipótesis está fechado: `6x30" PROG /1'30"`
-- idéntico el 18-ene, 25-ene y 1-feb (main Z6) y también el 8-feb (main Z5).
-- Cambia la zona del día y la activación no se entera.
--
-- Indexar por zona habría fabricado variedad que el entrenador NO hace, que es
-- exactamente el error contra el que avisó el juez experto: "un generador que
-- enriquece su firma la está destruyendo".

drop index if exists public.workout_sessions_activation_lookup_idx;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_piece_axes_check;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_activation_zone_band_check;

-- Se elimina sin más: la columna se creó hoy, ningún código la lee y ninguna
-- fila la usa. No hay nada que preservar.
alter table public.workout_sessions
  drop column if exists activation_zone_band;

-- Régimen del bloque principal al que sirve una activación.
--
--   'sostenido'  el main se sostiene (umbral, ritmo de carrera, series largas).
--                La activación toca esa intensidad: `4x1' Z5 /2'`.
--   'maximo'     el main es neuromuscular / al 100%. La activación imita ese
--                gesto: `Nx30" al 100%`, `Nx20" Z7`, con recuperación completa.
--
-- NULL = INVARIANTE: la misma activación sirve a cualquier main. No es un dato
-- que falte, es el caso MAYORITARIO — carrera y natación son así, y forzarles
-- un régimen inventaría una distinción que el entrenador no hace.
alter table public.workout_sessions
  add column if not exists activation_regime text;

alter table public.workout_sessions
  add constraint workout_sessions_activation_regime_check
  check (
    activation_regime is null
    or activation_regime = any (array['sostenido', 'maximo'])
  );

alter table public.workout_sessions
  add constraint workout_sessions_piece_axes_check
  check (
    (activation_regime is null or piece_kind = 'activation')
    and (size_band is null or piece_kind in ('preparation', 'warmup'))
  );

comment on column public.workout_sessions.activation_regime is
  'Régimen del bloque principal al que sirve esta activacion: sostenido (la activacion toca esa intensidad) o maximo (la imita como gesto neuromuscular). NULL = invariante, sirve a cualquier main — es el caso mayoritario (carrera y natacion). Verificado sobre 1.118 segmentos del historico: la ZONA del main no predice la activacion; el regimen si.';

create index if not exists workout_sessions_activation_lookup_idx
  on public.workout_sessions (discipline_id, activation_regime)
  where piece_kind = 'activation';

-- PENDIENTE, deliberadamente fuera de esta migración: la activación tiene
-- progresión PROPIA a lo largo del mesociclo (en bici, `Nx20"Z7/1'40` sube de
-- 8 a 12 repeticiones en febrero, se congela en 12 todo marzo mientras el main
-- crece de 3' a 6', y cae a 6 al cambiar el formato del main). Eso no es un
-- atributo de la PIEZA sino de su ASOCIACIÓN a una semana, y vive en la capa
-- que asocia piezas a microciclos — no aquí.
