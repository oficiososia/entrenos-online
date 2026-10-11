-- =============================================================================
-- Borrar las DOS versiones viejas de strava_upsert_activity
-- =============================================================================
-- QUÉ PASÓ. `create or replace function` solo reemplaza cuando la FIRMA es
-- idéntica. Si cambian los parámetros, Postgres NO reemplaza: crea una
-- SOBRECARGA nueva y deja la vieja viva. Las cuatro migraciones de mayo que
-- fueron ampliando esta función creyeron estar reemplazándola:
--
--   20260530174745_strava_upsert_activity_rpc.sql     -> creó la de 10 params
--   20260530184415_strava_activities_metrics.sql      -> creó la de 20
--   20260530192043_strava_per_sport_fields.sql        -> creó la de 25
--
-- Resultado: TRES funciones con el mismo nombre conviviendo en producción
-- desde mayo, y nadie se enteró porque el único llamador
-- (`app/api/strava/sync/route.ts`) manda los 25 parámetros y eso desambigua.
--
-- POR QUÉ HAY QUE QUITARLAS. Con parámetros con nombre, Postgres elige la
-- función cuyos parámetros contienen todos los nombres dados y cuyo resto
-- tiene DEFAULT. La de 20 tiene 10 defaults y la de 25 tiene 15, así que una
-- llamada con un subconjunto de nombres puede encajar en las DOS a la vez y
-- reventar con «function is not unique». Es una mina esperando a la primera
-- llamada que no mande los 25 — por ejemplo, la primera vez que alguien
-- refactorice el sync para no enviar campos vacíos.
--
-- POR QUÉ ES SEGURO BORRARLAS. La firma de 25 es un SUPERCONJUNTO ESTRICTO de
-- las otras dos: mismos nombres de parámetro, mismos tipos, en el mismo orden,
-- y 5/15 más al final. Nada de lo que hacían las viejas se pierde.
--
-- Comprobado antes de borrar (2026-08-15):
--   - `strava_upsert_activity` solo se llama desde
--     `app/api/strava/sync/route.ts`, con los 25 parámetros.
--   - El repo del entrenador (`entrenos-online`), que comparte esta misma base
--     de datos, NO la llama en ningún sitio: solo aparece en sus tipos
--     generados.
--   - `strava_upsert_activity_detailS` (plural) es OTRA función distinta y no
--     la toca esto.
-- =============================================================================

drop function if exists public.strava_upsert_activity(
  bigint, timestamptz, timestamptz, text, text,
  numeric, integer, integer, numeric, numeric
);

drop function if exists public.strava_upsert_activity(
  bigint, timestamptz, timestamptz, text, text,
  numeric, integer, integer, numeric, numeric,
  numeric, numeric, numeric, numeric, numeric,
  numeric, numeric, boolean, boolean, boolean
);

-- La de 25 parámetros se queda, intacta y sin tocar.
