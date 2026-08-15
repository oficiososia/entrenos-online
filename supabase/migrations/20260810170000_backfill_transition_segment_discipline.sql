-- Backfill session_segments.discipline_id para los 7 bricks reales ya
-- migrados en 20260617160000_remodel_bricks_to_sessions.sql.
--
-- *** NO APLICADA A PROPÓSITO ***
-- Instrucción del encargo (docs/specs/biblioteca-transiciones/design.md):
-- un backfill toca FILAS EXISTENTES, así que se deja escrita sin ejecutar.
-- El coach decide cuándo correrla (ver decisión #2 del diseño). Este fichero
-- no se ha aplicado vía MCP ni CLI — vive aquí inerte hasta que se aplique
-- a propósito (`supabase db push` o el dashboard, como el resto de
-- migraciones de este repo con drift de historial).
--
-- POR QUÉ (design.md §2, "gap real #1"):
-- `session_segments.discipline_id` existe (columna nullable, NULL = hereda
-- la disciplina de la sesión) pero nunca se pobló al remodelar los bricks.
-- Con TODOS los segmentos en NULL, `effectiveSegmentDiscipline`
-- (lib/workouts/brick-split.ts) cae siempre al líder de la sesión (ciclismo)
-- — incluso para el segmento de Carrera. Efecto real: `isBrickSession` da
-- `false` con datos reales (los tests de brick-split.test.ts pasan porque
-- usan fixtures con disciplineCode relleno a mano, no estos datos), y la
-- contabilidad de horas/dureza por disciplina — ya enganchada en
-- lib/periodization/fetch-foto-core.ts, lib/periodization/queries.ts y
-- lib/coaching/analysis-queries.ts — no ve la carga de carrera de NINGUNO
-- de los 7 bricks.
--
-- QUÉ HACE: en los segmentos `main` de esas 7 sesiones, fija discipline_id a
-- ciclismo cuando el texto empieza por "Bici" y a carrera cuando empieza por
-- "Carrera" (y natación por si acaso, aunque hoy los 7 son bici→carrera). Los
-- segmentos `transition` se dejan en NULL a propósito — heredan el líder
-- (TRANSITION_COST=0 hoy, decisión del coach 2026-08-08 registrada en
-- brick-split.ts: "suma simple, sin coste extra").
--
-- ALCANCE: acotado a las sesiones que YA son bricks (tienen un segmento
-- `transition`) — no toca ningún otro `session_segments` de la BD.
--
-- REVERSIBLE: correr el mismo WHERE con `set discipline_id = null` deshace
-- exactamente este cambio.

with brick_sessions as (
  select distinct ws.id
  from workout_sessions ws
  join session_segments ss on ss.session_id = ws.id
  where ws.kind = 'session'
    and ss.segment_kind = 'transition'
)
update session_segments ss
set discipline_id = case
  when ss.custom_description ilike 'Bici%' then
    (select id from disciplines where code = 'ciclismo')
  when ss.custom_description ilike 'Carrera%' then
    (select id from disciplines where code = 'carrera')
  when ss.custom_description ilike 'Nado%' or ss.custom_description ilike 'Natación%' then
    (select id from disciplines where code = 'natacion')
  else ss.discipline_id
end
where ss.session_id in (select id from brick_sessions)
  and ss.segment_kind = 'main'
  and ss.discipline_id is null
  and (
    ss.custom_description ilike 'Bici%'
    or ss.custom_description ilike 'Carrera%'
    or ss.custom_description ilike 'Nado%'
    or ss.custom_description ilike 'Natación%'
  );
