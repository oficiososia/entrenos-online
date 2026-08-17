-- FUSIÓN "Objetivo del bloque": una sola fuente de verdad.
--
-- WHY: `mesocycles.notes` (editable inline en la barra del timeline,
-- mesocycle-bar.tsx) y `mesocycles.coach_block_objective` (editable en el
-- paso "Objetivos de los bloques", block-objective-editor.tsx) llevaban la
-- MISMA etiqueta visible "Objetivo del bloque" para DOS columnas distintas,
-- sin que nada impidiera que divergieran. Decisión del coach (docs/specs/…
-- pendiente de archivar): `coach_block_objective` gana — es la
-- semánticamente correcta (nombrada explícitamente "del coach") — y
-- `mesocycles.notes` deja de alimentar esa pantalla. El texto automático por
-- fase (NOTE_BY_PHASE en lib/periodization/build-default-macro.ts, NOTES/
-- BLOCK_NOTES en lib/methodologies/propose-structure.ts) deja de escribirse
-- en `notes` al crear planes — pasa a ser una SUGERENCIA de interfaz
-- (placeholder), no un dato guardado.
--
-- Auditoría en BD (2026-08-09, proyecto nlxoxzvtykvjuzbwkubs): de 17
-- mesociclos existentes, 0 tenían `coach_block_objective`, y de los 17
-- `notes`, 16 eran EXACTAMENTE uno de los textos de plantilla de abajo (nadie
-- los escribió — los puso el generador al crear el plan). El único que no
-- coincidía con ninguna plantilla era "DEMO-QA" (atleta de pruebas) — texto
-- real, aunque no sea una frase de objetivo con intención.
--
-- BACKFILL NO DESTRUCTIVO: copia a `coach_block_objective` el texto de
-- `notes` que NO coincide con NINGUNA plantilla conocida (unión de
-- NOTE_BY_PHASE/TAPER_NOTE_NO_EVENT/"Vuelta a base tras la transición" de
-- build-default-macro.ts y NOTES/BLOCK_NOTES de propose-structure.ts) — es
-- decir, texto que alguien escribió de verdad y que de otro modo se perdería
-- de esta pantalla en cuanto deje de leer `notes`. `mesocycles.notes` NO se
-- toca ni se borra: la columna se queda (por si acaso / otros posibles
-- consumidores), simplemente deja de ser la fuente de este campo.
--
-- `char_length(notes) <= 500` respeta el mismo CHECK que ya tiene la columna
-- (mesocycles_coach_block_objective_len_check,
-- 20260720130000_mesocycle_block_objective.sql) — un `notes` legado más largo
-- se deja tal cual (no migra) en vez de romper todo el UPDATE.
-- `coach_block_objective is null` hace el backfill idempotente: si esta
-- migración se re-ejecuta, o si el coach ya fijó un objetivo real desde la
-- UI antes de que esto corra, nunca lo pisa.
update public.mesocycles
set coach_block_objective = notes
where coach_block_objective is null
  and notes is not null
  and btrim(notes) <> ''
  and char_length(notes) <= 500
  and notes not in (
    -- propose-structure.ts — NOTES (meta-fases base/build/peak/race)
    'Base aeróbica con volumen progresivo',
    'Construcción de capacidad específica',
    'Afinamiento y especificidad',
    'Tapering y competición',
    -- propose-structure.ts — BLOCK_NOTES (block_issurin)
    'Acumulación (volumen máximo)',
    'Transmutación (intensidad)',
    'Realización (especificidad)',
    -- build-default-macro.ts — NOTE_BY_PHASE (macro anclado al evento)
    'Trabajo específico de la prueba',
    'Pico de carga específica',
    'Afinamiento (taper) hasta el día del evento',
    'Transición post-competición (fin de temporada)',
    -- build-default-macro.ts — TAPER_NOTE_NO_EVENT
    'Afinamiento (taper) al cierre del plan — sin fecha de evento, se ancla en el fin del plan',
    -- build-default-macro.ts — buildPostEventTail (cola tras transición)
    'Vuelta a base tras la transición'
  );
