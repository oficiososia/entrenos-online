-- INCREMENT 2 de los MODOS DE BLOQUE (lib/periodization/block-modes.ts).
--
-- Increment 1 (226b479, 39af3ac) dejo la capa PURA de modos
-- (base/calidad/descarga/afinamiento) cableada a la bateria de eval, pero el
-- `blockMode` solo llegaba por PARAMETRO (Scenario.mode en
-- scripts/eval/build-plans.ts) -- no habia forma de que un coach real lo
-- fijara para un mesociclo concreto. Esta migracion persiste el modo (y un
-- override separado de a que disciplina priorizar en ESE bloque) para que el
-- motor lo lea de BD en vez de recibirlo solo por parametro.
--
-- Diseno: DOS COLUMNAS NULLABLE en `mesocycles`, no una tabla nueva. Sigue
-- EXACTAMENTE el mismo patron que `mesocycles.loading_pattern`
-- (20260525170000_athlete_availability_and_event_type.sql para
-- weekly_hours_target; loading_pattern anadido con el mismo criterio): un
-- escalar 1:1 con el mesociclo, sin necesidad de historial/versionado (el
-- coach cambia el modo hacia adelante, no necesita auditar modos pasados).
-- Una tabla aparte solo se justificaria para versionado/auditoria, que nadie
-- ha pedido. `is_manual_override` (la precedencia de "no tocar esta celda")
-- sigue viviendo en `microcycle_zone_targets`, un nivel por debajo: el modo
-- es un INPUT al calculo, no una fila de resultado.
--
-- `coach_block_mode` (base|calidad|descarga|afinamiento, NULL = sin modo
-- declarado): cuando esta presente, seedMicrocycleZoneTargets /
-- recomputeZoneTargetsForDials componen el reparto de zona via
-- `applyBlockMode` en vez de `applyZoneEmphasis` a secas (ver
-- ZoneEmphasisContext.blockMode en lib/methodologies/seed-zone-targets.ts).
-- Sin modo, el mesociclo sigue heredando los 3 diales del plan
-- (coach_dial_overrides) exactamente como antes de este incremento.
--
-- `coach_limiter_discipline` (natacion|ciclismo|carrera, NULL = sin
-- override): control SEPARADO del modo (ver "SEPARACION DE EJES" en
-- block-modes.ts) -- deja al coach priorizar una disciplina distinta para
-- ESTE bloque sin tocar el limitador declarado del atleta
-- (athletes.performance_limiter_swim/bike/run, que sigue siendo el default
-- cuando esta columna es NULL). Reutiliza computeGapNormalizado /
-- computeLimiterZoneBias sin cambios: solo cambia QUE disciplina se le pasa.
alter table public.mesocycles
  add column coach_block_mode text null,
  add column coach_limiter_discipline text null;

alter table public.mesocycles
  add constraint mesocycles_coach_block_mode_check
  check (coach_block_mode in ('base', 'calidad', 'descarga', 'afinamiento'));

alter table public.mesocycles
  add constraint mesocycles_coach_limiter_discipline_check
  check (coach_limiter_discipline in ('natacion', 'ciclismo', 'carrera'));

comment on column public.mesocycles.coach_block_mode is
  'Modo de bloque legible para el coach (lib/periodization/block-modes.ts: base|calidad|descarga|afinamiento). NULL = sin modo declarado -- el reparto de zona de este mesociclo sigue componiendose solo con applyZoneEmphasis + los diales de coach_dial_overrides (comportamiento previo a este incremento). Con un modo, el seed y el recompute componen via applyBlockMode en su lugar.';

comment on column public.mesocycles.coach_limiter_discipline is
  'Override POR MESOCICLO de que disciplina priorizar (natacion|ciclismo|carrera) para el sesgo de zona del limitador (computeLimiterZoneBias) en ESTE bloque, independiente del limitador declarado del atleta (athletes.performance_limiter_*). NULL = hereda el limitador declarado del atleta (comportamiento previo). Control SEPARADO del modo -- ver "SEPARACION DE EJES" en lib/periodization/block-modes.ts.';
