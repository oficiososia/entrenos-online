-- MEJORA 2 — CHIP DE PROCEDENCIA, AHORA DURABLE
-- (components/periodization/block-objective-editor.tsx, paso "Objetivos de
-- los bloques").
--
-- El chip "Ajustado por ti" / "Propuesta del plan" de cada tarjeta de bloque
-- comparaba el borrador vivo contra el snapshot de props recibido al MONTAR
-- el componente -- un estado DE SESIÓN: si el coach guardaba un ajuste y
-- volvía a cargar la pantalla en una visita nueva, el chip arrancaba otra vez
-- en "Propuesta del plan" (no había forma de distinguir "recién propuesto" de
-- "el coach ya lo ajustó ayer"). Esta migración lo persiste.
--
-- Diseño: UNA columna en `mesocycles`, EXACTAMENTE el mismo patrón que
-- `coach_block_mode` / `coach_limiter_discipline` (20260714130000) y
-- `coach_block_objective` (20260720130000): un escalar 1:1 con el mesociclo,
-- sin tabla ni historial/versionado -- a nadie le hace falta auditar CUÁNDO
-- se ajustó, solo si YA se ajustó alguna vez.
--
-- `not null default false` (no NULL, a diferencia de las columnas hermanas de
-- arriba que sí son NULL-por-defecto porque NULL les aporta un significado
-- propio -- "sin modo/objetivo declarado"): aquí no hay un tercer estado que
-- NULL pudiera representar, es un flag puro de dos valores. Mismo criterio
-- que `athletes.is_test` (20260717120000_athletes_is_test.sql). El ADD COLUMN
-- con default constante es metadata-only (sin reescritura de tabla) en
-- Postgres 11+, así que NOT NULL no encarece esta migración frente a NULL.
--
-- La ESCRIBE `saveBlockIntents` (app/(app)/periodization/[id]/
-- mesocycle-mode-actions.ts): marca `true` INCONDICIONALMENTE para cada
-- bloque que guarda -- llegar a esa función ya significa "el coach acaba de
-- guardar este bloque" (persistDirty en block-objective-editor.tsx solo envía
-- los bloques con cambios), incluso cuando SOLO cambiaron las disciplinas.
-- Nunca vuelve a `false` en V1 (no hay acción de "revertir a propuesta del
-- copiloto"); si hiciera falta en el futuro, la columna ya admite el update.
--
-- La LEE `fetchMesocyclesForModePicker`, con el mismo fallback DEFENSIVO 42703
-- que ya usa para `coach_block_objective`: si esta migración aún no está
-- aplicada, el picker sigue funcionando y degrada `coach_block_adjusted` a
-- `false` -- el chip cae entero al comportamiento de SESIÓN (`touchedIds`)
-- que ya existía antes de esta mejora.
--
-- DEPLOY-GATED: esta migración NO se aplica desde el asistente -- el coach la
-- aplica con su propia auth de Supabase cuando lo decida.
alter table public.mesocycles
  add column if not exists coach_block_adjusted boolean not null default false;

comment on column public.mesocycles.coach_block_adjusted is
  'true si el coach ha guardado alguna vez un cambio en la intención de ESTE bloque (modo, limitador, frase o disciplinas) desde el paso "Objetivos de los bloques" (saveBlockIntents, mejora 2). false = el bloque sigue siendo, tal cual, la propuesta que sembró el copiloto al crear el plan (propose-block-objectives.ts / createPeriodization). Alimenta el chip de PROCEDENCIA ("Ajustado por ti" / "Propuesta del plan") en components/periodization/block-objective-editor.tsx de forma DURABLE (sobrevive a recargar la pantalla); mientras esta columna no esté aplicada, fetchMesocyclesForModePicker la degrada a false y el chip cae al fallback de SESIÓN (touchedIds) que ya existía.';
