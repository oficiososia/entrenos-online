-- La firma de una pieza, única POR DEPORTE (21-dic-2026, arreglo de la fase 6
-- del rediseño de la biblioteca). NO APLICADA.
--
-- Va DESPUÉS de 20261220130000_piezas_compartidas.sql (que crea la columna y
-- el índice). Deshacer: REVERTIR_NO_APLICADA_piezas_firma_por_disciplina.sql.
-- Tests: lib/library/piezas/migracion-piezas-compartidas.test.ts (PGlite).
--
-- Qué hace: recrea el índice único de la firma con `discipline_id`:
--   antes  (owner_user_id, piece_kind, firma)
--   ahora  (owner_user_id, piece_kind, discipline_id, firma)
--
-- Por qué: la app busca la pieza igual POR DEPORTE (`buscarPiezaPorFirma`,
-- lib/library/piezas/firma-de-pieza.ts, filtra por `discipline_id`), pero el
-- índice no lo llevaba. Un calentamiento de bici y uno de carrera escritos
-- igual («10' Z1 + 3x1' Z3») firman igual: el de carrera no encuentra el de
-- bici (otro deporte), intenta crear el suyo y choca con el índice (23505).
-- Con la disciplina en el índice, cada deporte tiene la suya.
--
-- Nada que rellenar: las filas que cumplían el índice viejo cumplen el nuevo
-- (es más permisivo). Las de sin dueño (compartidas) siguen sin limitarse:
-- en un índice único los NULL no chocan entre sí.

begin;

drop index if exists public.workout_sessions_firma_por_dueno;

create unique index workout_sessions_firma_por_dueno
  on public.workout_sessions (owner_user_id, piece_kind, discipline_id, firma)
  where firma is not null;

commit;
