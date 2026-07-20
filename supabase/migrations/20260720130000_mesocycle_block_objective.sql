-- G7 FASE 1 — CAPA DE INTENCIÓN POR MESOCICLO
-- (docs/specs/intencion-mesociclo/plan.md).
--
-- Un PASO nuevo "Objetivos de los bloques" vive DENTRO del plan, ANTES de la
-- Foto. En Fase 1 el coach fija a MANO, por cada mesociclo: el MODO
-- (base|calidad|descarga|afinamiento, ya persistido en `coach_block_mode`) +
-- una FRASE de objetivo libre. Esta migración añade esa frase.
--
-- Diseño: UNA columna nullable en `mesocycles`, EXACTAMENTE el mismo patrón que
-- coach_block_mode / coach_limiter_discipline
-- (20260714130000_mesocycle_block_mode.sql): un escalar 1:1 con el mesociclo,
-- sin tabla ni historial/versionado (el coach fija el objetivo hacia adelante;
-- nadie ha pedido auditar objetivos pasados). Es un texto descriptivo del
-- coach; en Fase 1 NO alimenta el motor de reparto de zona
-- (computeZoneDistribution intacto) — el copiloto conductor que lo consumirá
-- llega en Fase 2. El tope de 500 caracteres calza con la validación de la
-- server action `saveMesocycleBlockMode` (z.string().max(500)) y con el
-- `maxLength` del Textarea del editor.
alter table public.mesocycles
  add column coach_block_objective text null;

alter table public.mesocycles
  add constraint mesocycles_coach_block_objective_len_check
  check (coach_block_objective is null or char_length(coach_block_objective) <= 500);

comment on column public.mesocycles.coach_block_objective is
  'Frase de objetivo libre que el coach fija para ESTE mesociclo en el paso "Objetivos de los bloques" (G7 Fase 1, docs/specs/intencion-mesociclo/plan.md). NULL = sin objetivo declarado. Texto descriptivo (<=500 chars); en Fase 1 no alimenta el motor de reparto de zona — el copiloto conductor que lo consumirá llega en Fase 2. Se persiste junto a coach_block_mode / coach_limiter_discipline desde la misma server action (saveMesocycleBlockMode).';
