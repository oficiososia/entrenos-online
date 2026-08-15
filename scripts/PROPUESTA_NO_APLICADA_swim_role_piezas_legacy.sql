-- ============================================================================
-- PROPUESTA — NO APLICADA. NO ESTÁ EN supabase/migrations/ A PROPÓSITO.
--
--   Fecha:    2026-08-14
--   Qué es:   backfill de `session_segments.swim_role` en las 59 piezas de
--             calentamiento/vuelta a la calma del modelo VIEJO (una sola serie).
--   Aplicar:  psql / editor SQL de Supabase, a mano, cuando el entrenador lo
--             apruebe. Si se decide adoptar, MOVER a supabase/migrations/ con
--             marca de tiempo y borrar este fichero.
-- ============================================================================
--
-- POR QUÉ HACE FALTA
-- ------------------
-- El ajuste del calentamiento por nivel (`lib/library/warmup-cooldown-resolver.ts`,
-- `ajustarCalentamiento`) aplica su doctrina de zona —"Z1 no lleva activación;
-- de Z2 para arriba sí"— mirando `session_segments.swim_role === 'preset'`.
--
-- Estado medido en BD el 2026-08-14:
--
--   piece_kind     series   sin swim_role   piezas
--   -----------    ------   -------------   ------
--   warmup            136               2       53   ← modelo NUEVO (compuesto)
--   preparation        28              28       28   ← modelo VIEJO (1 serie)
--   activation         18              18       18   ← modelo VIEJO (1 serie)
--   cooldown           13              13       13   ← modelo VIEJO (1 serie)
--
-- Las 53 piezas compuestas (`piece_kind='warmup'`, migración 20260812190000)
-- SÍ traen el rol y la regla les aplica. Las 59 del modelo viejo lo tienen a
-- NULL, así que para ellas la regla de zona no puede dispararse: son invisibles
-- al eje de activación. Una de ellas está enganchada HOY a 10 bloques
-- (`4308a429…`, "Preparación natacion · 4x100/10\". 75Z1-25DESC").
--
-- QUÉ HACE — nada más que rellenar el rol que su propio `piece_kind` ya declara
-- ------------------------------------------------------------------------
-- No inventa clasificación ninguna: en el modelo viejo el TIPO DE PIEZA ERA el
-- rol (una pieza `activation` es, por construcción, una activación). Solo se
-- copia esa información al sitio donde el código la lee hoy.
--
--   piece_kind='preparation' → swim_role='warmup'   (preparación)
--   piece_kind='activation'  → swim_role='preset'   (activación)
--   piece_kind='cooldown'    → swim_role='cooldown'
--
-- Solo toca filas con `swim_role IS NULL`: no pisa nada ya clasificado.
--
-- QUÉ **NO** HACE, DELIBERADAMENTE
-- --------------------------------
-- 1. NO reengancha bloques. Qué pieza le toca a qué bloque es decisión del
--    entrenador (su histórico dice que el foco técnico no ordena: cae en
--    cualquier casilla). El selector ya ordena por tamaño y avisa del encaje;
--    elegir sigue siendo suyo.
-- 2. NO retira las piezas viejas. Las 53 compuestas cubren de 350 a 3.900 m y
--    superan a las 59 sueltas, pero jubilarlas es una decisión de catálogo, no
--    de esquema. Además hay 10 bloques colgando de una de ellas.
-- 3. NO toca las 2 series `warmup` sin rol (la rampa compartida de bici/carrera
--    y otra): en bici/carrera la activación no está separada en serie propia,
--    así que ponerle un rol sería afirmar algo que la pieza no dice.
--
-- CÓMO SE REVIERTE
-- ----------------
-- Al final del fichero, comentado. Devuelve a NULL exactamente las filas que
-- este script tocó, identificadas por el mismo criterio (piece_kind + el rol
-- que este script les habría puesto). Como el script solo escribe donde había
-- NULL, la reversión es exacta salvo que alguien clasifique a mano por medio.
-- ============================================================================

BEGIN;

-- Antes: cuántas filas se van a tocar (debería imprimir 59).
-- SELECT s.piece_kind, count(*)
--   FROM session_segments g JOIN workout_sessions s ON s.id = g.session_id
--  WHERE g.swim_role IS NULL
--    AND s.piece_kind IN ('preparation','activation','cooldown')
--  GROUP BY 1;

UPDATE session_segments AS g
   SET swim_role = CASE s.piece_kind
                     WHEN 'preparation' THEN 'warmup'
                     WHEN 'activation'  THEN 'preset'
                     WHEN 'cooldown'    THEN 'cooldown'
                   END
  FROM workout_sessions AS s
 WHERE s.id = g.session_id
   AND g.swim_role IS NULL
   AND s.piece_kind IN ('preparation', 'activation', 'cooldown');

-- Comprobación: 0 filas de esas tres clases deben quedar sin rol.
-- SELECT count(*)
--   FROM session_segments g JOIN workout_sessions s ON s.id = g.session_id
--  WHERE g.swim_role IS NULL
--    AND s.piece_kind IN ('preparation','activation','cooldown');

COMMIT;

-- ============================================================================
-- REVERSIÓN
-- ============================================================================
-- BEGIN;
-- UPDATE session_segments AS g
--    SET swim_role = NULL
--   FROM workout_sessions AS s
--  WHERE s.id = g.session_id
--    AND s.piece_kind IN ('preparation', 'activation', 'cooldown')
--    AND g.swim_role = CASE s.piece_kind
--                        WHEN 'preparation' THEN 'warmup'
--                        WHEN 'activation'  THEN 'preset'
--                        WHEN 'cooldown'    THEN 'cooldown'
--                      END;
-- COMMIT;
