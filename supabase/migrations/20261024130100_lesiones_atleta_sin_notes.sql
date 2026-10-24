-- =============================================================================
-- GESTIÓN DE LESIONES — L7: el atleta deja de poder leer `notes` de sus lesiones
-- =============================================================================
--
-- Propuesta gestion-de-lesiones §8.6. Hasta hoy la policy
-- `athlete_injuries_athlete_read` (20260803165059) dejaba al atleta hacer un
-- SELECT directo de `athlete_injuries`, `notes` del entrenador incluidas. La
-- RLS no filtra columnas y el entrenador y el atleta son el mismo rol
-- (`authenticated`), así que la columna no se puede esconder con un GRANT: el
-- atleta pasa a leer SOLO por `fn_mis_lesiones()` (20261024130000), que no
-- devuelve `notes` ni `title`.
--
-- ORDEN: aplicar DESPUÉS de 20261024130000 y de desplegar la app del atleta
--   que lee por `fn_mis_lesiones()`. Antes de esa app no hay pantalla que lea
--   `athlete_injuries` en la app del atleta (grep 24-oct), así que tampoco se
--   rompe nada si se aplica antes.
--
-- LO QUE SIGUE IGUAL: `athlete_injuries_coach_all` (el entrenador, todo) y
--   `injury_stages_athlete_read` (sus etapas, sin texto privado).
--
-- CÓMO REVERTIR: volver a crear la policy de 20260803165059:
--   create policy athlete_injuries_athlete_read on public.athlete_injuries
--     for select to authenticated using (public.fn_athlete_is_self(athlete_id));
-- =============================================================================

begin;

drop policy if exists athlete_injuries_athlete_read on public.athlete_injuries;

commit;
