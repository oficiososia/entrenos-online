-- ============================================================================
-- APLICADA 2026-08-27 (version 20260827153607). Se aplico SOLO el bloque de
-- ida (el `begin;`/`commit;` de §5). El bloque §6 VUELTA ATRAS de mas abajo va
-- dentro de un comentario `/* */` y NO se ejecuto — pero conviene saberlo antes
-- de correr este fichero entero en otro entorno: descomentarlo deshace todo.
--
-- OJO CON LO QUE ESTO NO ARREGLA. Seis filas reciben `hardness = 1` y YA lo
-- eran. Lo que la migracion corrige en ellas es el DESCANSO (`recovery_amount`
-- 0 → 300 s): la base creia que no descansaban. La dureza se queda saturada, y
-- eso deja entrenos de 1 minuto de trabajo y 5 de descanso puntuando dureza
-- maxima. No lo empeora — ya estaba asi — pero es el mejor ejemplo de por que
-- la vara de dureza no ordena entre niveles. Ver docs/diseno/dureza-eco-o-tss.md.
-- ============================================================================

-- ===========================================================================
-- RECÁLCULO de las columnas de dureza afectadas por el TERCER CUBO
-- (`ZONA_AJENA_MINIMA_DE_TRABAJO`, lib/workouts/hardness.ts, 2026-08-22)
--
-- ESTADO: **APLICADA** — lo dice la cabecera de arriba y lo confirma la base el
-- 2026-08-29: los ids 401, 484, 567 y 658 traen ya el `recovery_amount` y la
-- `hardness` exactos que escriben los UPDATE de abajo (250/0,100 · 250/0,090909
-- · 250/0,083333 · 960/0,217857). Aquí decía «NO APLICADA … a propósito», en
-- contradicción con las primeras líneas de este mismo fichero.
-- Toca 81 filas de `workouts` y 11 de `workout_blocks`, y una de ellas
-- (bloque 83) MOVIÓ LA ELECCIÓN DEL PLAN — esa decisión ya está tomada, no
-- pendiente. Lee el §3 entero igualmente.
-- ===========================================================================
--
-- ---------------------------------------------------------------------------
-- §0  Por qué esto es una lista de `update` y no una consulta
-- ---------------------------------------------------------------------------
-- La fórmula de la dureza vive en TypeScript (`lib/workouts/hardness.ts`), no
-- en SQL: recorre el árbol de `workouts.structure`, aplica las repeticiones,
-- hereda la zona de la celda y despeja el descanso que esconde una salida
-- `C/…` con el ritmo del nivel. Postgres no puede reproducir eso, así que la
-- alternativa honesta es enumerar las filas con su valor nuevo.
--
-- Los valores de abajo salen de `scripts/eval/_fuera-de-zona-migracion.ts` (archivo 2026-10-11-scripts-versionados),
-- que los recalcula LEYENDO la base con la misma función que usa la app. Si
-- `structure` cambia entre hoy y el día que se aplique esto, hay que volver a
-- generarlo — el guard de `scripts/verify-hardness-metrics.ts` lo detectaría.
--
-- ALTERNATIVA, y probablemente la mejor: `npx tsx scripts/backfill-hardness-metrics.ts`
-- recalcula TODO el catálogo con la fórmula viva y no puede quedarse obsoleto.
-- Esta migración existe para que se pueda VER exactamente qué cambia antes de
-- decidir, y para poder deshacerlo (§4).
--
-- ---------------------------------------------------------------------------
-- §1  Qué cambia, medido
-- ---------------------------------------------------------------------------
--   filas de `workouts` tocadas .......... 81  (de 3.409 medibles, 2.38%)
--   coordenadas afectadas ................ 29
--   escaleras con `hardness_span` nuevo ... 11
--
-- Lo que NO se toca, en ninguna fila del catálogo: `zone_amount`, `pieces`,
-- `longest_bout`, `continuity` y `measure_unit`. El tramo de zona ajena sigue
-- CORTANDO la racha exactamente como antes, así que la forma del entreno no se
-- mueve — verificado sobre las 3.409 filas medibles con
-- `scripts/eval/_fuera-de-zona-delta.ts` (archivo 2026-10-11-scripts-versionados) (0 filas con la forma cambiada).
--
-- `density` solo puede SUBIR (sale recuperación del denominador) y `hardness`
-- con ella. Mediana +0,0152 · máximo +0,2775.
--
-- ---------------------------------------------------------------------------
-- §2  Lo que este recálculo SÍ mejora, contra su propio orden
-- ---------------------------------------------------------------------------
-- Correlación de Spearman entre la dureza y el orden que él dio a sus 326
-- escaleras de >=8 peldaños (`scripts/eval/_fuera-de-zona-orden.ts` (archivo 2026-10-11-scripts-versionados)):
--
--                        vara vieja   vara nueva
--   todas las escaleras     0,6281      0,6316
--   solo las 29 tocadas     0,3759      0,4153
--   escalera a escalera:  mejora 10 · empeora 1 · igual 315
--   escaleras perfectas (rho=1):  38 → 38  (no se rompe ninguna)
--
-- ---------------------------------------------------------------------------
-- §3  LA QUE EMPEORA, y por qué NO es culpa de este cambio  ⚠️ DECISIÓN SUYA
-- ---------------------------------------------------------------------------
-- Bloque 83 — ciclismo·Z5·desarrollo_habilidad·N10. Sus tres peldaños
-- `Puerto 4km sensacion PZ4/Z5 últimos 300m/600m/1000m PZ6`.
--
--   orden por dureza, vara vieja: #8 #4 #5 #9 #10 | #1(0,722) #2(0,745) #3(0,775) | #6 #7
--   orden por dureza, vara nueva: #8 #4 #5 #9 #10 | #6 #7 | #1 #2 #3 (los tres 1,000)
--
-- Los tres pasan de estar repartidos a EMPATAR en lo más duro de la celda, y
-- `hardness_span` pasa de −0,2225 a −0,5000. Eso importa porque
-- `select-rung-by-hardness.ts` RESERVA el peldaño más duro para el pico con
-- cupo (`topRungPhases`/`maxTopRungUses`): el pico de esa celda cambiaría de
-- entreno.
--
-- LA CAUSA NO ES EL TERCER CUBO. Es que esos tres se miden contra **Z6**
-- cuando la celda es **Z5**: `inferTargetZone` coge la zona más ALTA presente,
-- y ahí los 300 m finales de PZ6 le ganan a los 3.700 m de puerto a PZ4/PZ5.
-- La vara vieja los ordenaba "bien" por casualidad — metía los 3.700 m de
-- puerto en la RECUPERACIÓN, y como el trozo de Z6 crece de peldaño a peldaño,
-- esa recuperación falsa encogía y la densidad subía. Correlaba con su orden
-- midiendo otra cosa.
--
-- Y es exactamente la regla que **él derogó el 2026-08-13**: la zona titular es
-- la dominante POR DOSIS PONDERADA, no la más alta ("no es lo mismo 5 minutos
-- de Z4 que de Z6"). Esa decisión sigue sin implementar, bloqueada a que él
-- fije la tabla de pesos (`ECO_ZONE_VALUE`, lib/planning/zone-distribution.ts).
--
-- Tres salidas, y la elección es suya:
--   (a) aplicar tal cual y aceptar que el pico de esa celda son los tres puertos;
--   (b) dejar el bloque 83 fuera de este recálculo (borrar sus 3 `update` y su
--       fila de `workout_blocks`) hasta que la zona titular esté resuelta;
--   (c) resolver antes la zona titular ponderada, que arregla la causa.
--
-- ---------------------------------------------------------------------------
-- §4  Cómo deshacerlo
-- ---------------------------------------------------------------------------
-- El bloque `§6 VUELTA ATRÁS` de este mismo fichero restaura los valores que
-- están HOY en la base (leídos el 2026-08-22). Está comentado; para
-- deshacer, descoméntalo y ejecútalo solo a él.
--
-- ---------------------------------------------------------------------------
-- §5  EL RECÁLCULO  (idempotente: cada `update` solo toca su fila si todavía
--     NO tiene el valor nuevo, con tolerancia de coma flotante)
-- ---------------------------------------------------------------------------

begin;

-- natacion·Z6·mantenimiento·N8           recup 450→250 · dureza 0.1000→0.1000  «4x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 4x50Z5 C/1’»
update public.workouts set recovery_amount = 250, density = 0.6666666666666666, hardness = 0.09999999999999999, metrics_computed_at = now()
  where id = 401 and (abs(coalesce(recovery_amount, -1) - 250) > 1e-6 or abs(coalesce(hardness, -1) - 0.09999999999999999) > 1e-9);
-- natacion·Z6·mantenimiento·N9           recup 500→250 · dureza 0.0909→0.0909  «5x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 5x50Z5 C/1’»
update public.workouts set recovery_amount = 250, density = 0.6875, hardness = 0.09090909090909091, metrics_computed_at = now()
  where id = 484 and (abs(coalesce(recovery_amount, -1) - 250) > 1e-6 or abs(coalesce(hardness, -1) - 0.09090909090909091) > 1e-9);
-- natacion·Z6·mantenimiento·N10          recup 550→250 · dureza 0.0833→0.0833  «6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’»
update public.workouts set recovery_amount = 250, density = 0.7058823529411765, hardness = 0.08333333333333333, metrics_computed_at = now()
  where id = 567 and (abs(coalesce(recovery_amount, -1) - 250) > 1e-6 or abs(coalesce(hardness, -1) - 0.08333333333333333) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N1     recup 1200→960 · dureza 0.2103→0.2179  «4x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 960, density = 0.14285714285714285, hardness = 0.21785714285714283, metrics_computed_at = now()
  where id = 658 and (abs(coalesce(recovery_amount, -1) - 960) > 1e-6 or abs(coalesce(hardness, -1) - 0.21785714285714283) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N1     recup 1200→960 · dureza 0.2141→0.2224  «4x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 960, density = 0.15789473684210525, hardness = 0.22236842105263155, metrics_computed_at = now()
  where id = 665 and (abs(coalesce(recovery_amount, -1) - 960) > 1e-6 or abs(coalesce(hardness, -1) - 0.22236842105263155) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N1     recup 1200→960 · dureza 0.2179→0.2267  «4x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 960, density = 0.1724137931034483, hardness = 0.22672413793103446, metrics_computed_at = now()
  where id = 672 and (abs(coalesce(recovery_amount, -1) - 960) > 1e-6 or abs(coalesce(hardness, -1) - 0.22672413793103446) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N1    recup 900→300 · dureza 1.0000→1.0000  «7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;»
update public.workouts set recovery_amount = 300, density = 0.16666666666666666, hardness = 1, metrics_computed_at = now()
  where id = 677 and (abs(coalesce(recovery_amount, -1) - 300) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N1     recup 1080→720 · dureza 0.2137→0.2295  «4x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 720, density = 0.18181818181818182, hardness = 0.22954545454545452, metrics_computed_at = now()
  where id = 700 and (abs(coalesce(recovery_amount, -1) - 720) > 1e-6 or abs(coalesce(hardness, -1) - 0.22954545454545452) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N1     recup 1040→720 · dureza 0.2193→0.2350  «4x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 720, density = 0.2, hardness = 0.235, metrics_computed_at = now()
  where id = 707 and (abs(coalesce(recovery_amount, -1) - 720) > 1e-6 or abs(coalesce(hardness, -1) - 0.235) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N1     recup 1000→720 · dureza 0.2250→0.2402  «4x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 720, density = 0.21739130434782608, hardness = 0.24021739130434783, metrics_computed_at = now()
  where id = 714 and (abs(coalesce(recovery_amount, -1) - 720) > 1e-6 or abs(coalesce(hardness, -1) - 0.24021739130434783) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N2     recup 1200→960 · dureza 0.2103→0.2179  «4x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 960, density = 0.14285714285714285, hardness = 0.21785714285714283, metrics_computed_at = now()
  where id = 726 and (abs(coalesce(recovery_amount, -1) - 960) > 1e-6 or abs(coalesce(hardness, -1) - 0.21785714285714283) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N2     recup 1200→960 · dureza 0.2141→0.2224  «4x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 960, density = 0.15789473684210525, hardness = 0.22236842105263155, metrics_computed_at = now()
  where id = 733 and (abs(coalesce(recovery_amount, -1) - 960) > 1e-6 or abs(coalesce(hardness, -1) - 0.22236842105263155) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N2     recup 1200→960 · dureza 0.2179→0.2267  «4x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 960, density = 0.1724137931034483, hardness = 0.22672413793103446, metrics_computed_at = now()
  where id = 740 and (abs(coalesce(recovery_amount, -1) - 960) > 1e-6 or abs(coalesce(hardness, -1) - 0.22672413793103446) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N2    recup 900→300 · dureza 1.0000→1.0000  «7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;»
update public.workouts set recovery_amount = 300, density = 0.16666666666666666, hardness = 1, metrics_computed_at = now()
  where id = 745 and (abs(coalesce(recovery_amount, -1) - 300) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N2     recup 1080→720 · dureza 0.2137→0.2295  «4x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 720, density = 0.18181818181818182, hardness = 0.22954545454545452, metrics_computed_at = now()
  where id = 768 and (abs(coalesce(recovery_amount, -1) - 720) > 1e-6 or abs(coalesce(hardness, -1) - 0.22954545454545452) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N2     recup 1040→720 · dureza 0.2193→0.2350  «4x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 720, density = 0.2, hardness = 0.235, metrics_computed_at = now()
  where id = 775 and (abs(coalesce(recovery_amount, -1) - 720) > 1e-6 or abs(coalesce(hardness, -1) - 0.235) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N2     recup 1000→720 · dureza 0.2250→0.2402  «4x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 720, density = 0.21739130434782608, hardness = 0.24021739130434783, metrics_computed_at = now()
  where id = 782 and (abs(coalesce(recovery_amount, -1) - 720) > 1e-6 or abs(coalesce(hardness, -1) - 0.24021739130434783) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N3     recup 1500→1200 · dureza 0.1753→0.1829  «5x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1200, density = 0.14285714285714285, hardness = 0.18285714285714283, metrics_computed_at = now()
  where id = 794 and (abs(coalesce(recovery_amount, -1) - 1200) > 1e-6 or abs(coalesce(hardness, -1) - 0.18285714285714283) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N3     recup 1500→1200 · dureza 0.1791→0.1874  «5x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1200, density = 0.15789473684210525, hardness = 0.18736842105263157, metrics_computed_at = now()
  where id = 801 and (abs(coalesce(recovery_amount, -1) - 1200) > 1e-6 or abs(coalesce(hardness, -1) - 0.18736842105263157) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N3     recup 1500→1200 · dureza 0.1829→0.1917  «5x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1200, density = 0.1724137931034483, hardness = 0.19172413793103446, metrics_computed_at = now()
  where id = 808 and (abs(coalesce(recovery_amount, -1) - 1200) > 1e-6 or abs(coalesce(hardness, -1) - 0.19172413793103446) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N3    recup 900→240 · dureza 1.0000→1.0000  «8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;»
update public.workouts set recovery_amount = 240, density = 0.3333333333333333, hardness = 1, metrics_computed_at = now()
  where id = 813 and (abs(coalesce(recovery_amount, -1) - 240) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N3     recup 1350→900 · dureza 0.1787→0.1945  «5x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 900, density = 0.18181818181818182, hardness = 0.19454545454545452, metrics_computed_at = now()
  where id = 836 and (abs(coalesce(recovery_amount, -1) - 900) > 1e-6 or abs(coalesce(hardness, -1) - 0.19454545454545452) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N3     recup 1300→900 · dureza 0.1843→0.2000  «5x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 900, density = 0.2, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 843 and (abs(coalesce(recovery_amount, -1) - 900) > 1e-6 or abs(coalesce(hardness, -1) - 0.19999999999999998) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N3     recup 1250→900 · dureza 0.1900→0.2052  «5x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 900, density = 0.21739130434782608, hardness = 0.2052173913043478, metrics_computed_at = now()
  where id = 850 and (abs(coalesce(recovery_amount, -1) - 900) > 1e-6 or abs(coalesce(hardness, -1) - 0.2052173913043478) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N4     recup 1500→1200 · dureza 0.1753→0.1829  «5x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1200, density = 0.14285714285714285, hardness = 0.18285714285714283, metrics_computed_at = now()
  where id = 862 and (abs(coalesce(recovery_amount, -1) - 1200) > 1e-6 or abs(coalesce(hardness, -1) - 0.18285714285714283) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N4     recup 1500→1200 · dureza 0.1791→0.1874  «5x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1200, density = 0.15789473684210525, hardness = 0.18736842105263157, metrics_computed_at = now()
  where id = 869 and (abs(coalesce(recovery_amount, -1) - 1200) > 1e-6 or abs(coalesce(hardness, -1) - 0.18736842105263157) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N4     recup 1500→1200 · dureza 0.1829→0.1917  «5x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1200, density = 0.1724137931034483, hardness = 0.19172413793103446, metrics_computed_at = now()
  where id = 876 and (abs(coalesce(recovery_amount, -1) - 1200) > 1e-6 or abs(coalesce(hardness, -1) - 0.19172413793103446) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N4    recup 900→240 · dureza 1.0000→1.0000  «8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;»
update public.workouts set recovery_amount = 240, density = 0.3333333333333333, hardness = 1, metrics_computed_at = now()
  where id = 881 and (abs(coalesce(recovery_amount, -1) - 240) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N4     recup 1350→900 · dureza 0.1787→0.1945  «5x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 900, density = 0.18181818181818182, hardness = 0.19454545454545452, metrics_computed_at = now()
  where id = 904 and (abs(coalesce(recovery_amount, -1) - 900) > 1e-6 or abs(coalesce(hardness, -1) - 0.19454545454545452) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N4     recup 1300→900 · dureza 0.1843→0.2000  «5x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 900, density = 0.2, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 911 and (abs(coalesce(recovery_amount, -1) - 900) > 1e-6 or abs(coalesce(hardness, -1) - 0.19999999999999998) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N4     recup 1250→900 · dureza 0.1900→0.2052  «5x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 900, density = 0.21739130434782608, hardness = 0.2052173913043478, metrics_computed_at = now()
  where id = 918 and (abs(coalesce(recovery_amount, -1) - 900) > 1e-6 or abs(coalesce(hardness, -1) - 0.2052173913043478) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N5     recup 1800→1440 · dureza 0.1520→0.1595  «6x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.14285714285714285, hardness = 0.1595238095238095, metrics_computed_at = now()
  where id = 930 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.1595238095238095) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N5     recup 1800→1440 · dureza 0.1558→0.1640  «6x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.15789473684210525, hardness = 0.16403508771929823, metrics_computed_at = now()
  where id = 937 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.16403508771929823) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N5     recup 1800→1440 · dureza 0.1595→0.1684  «6x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.1724137931034483, hardness = 0.16839080459770114, metrics_computed_at = now()
  where id = 944 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.16839080459770114) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N5    recup 900→240 · dureza 1.0000→1.0000  «8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;»
update public.workouts set recovery_amount = 240, density = 0.3333333333333333, hardness = 1, metrics_computed_at = now()
  where id = 949 and (abs(coalesce(recovery_amount, -1) - 240) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N5     recup 1620→1080 · dureza 0.1554→0.1712  «6x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1080, density = 0.18181818181818182, hardness = 0.1712121212121212, metrics_computed_at = now()
  where id = 972 and (abs(coalesce(recovery_amount, -1) - 1080) > 1e-6 or abs(coalesce(hardness, -1) - 0.1712121212121212) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N5     recup 1560→1080 · dureza 0.1609→0.1767  «6x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1080, density = 0.2, hardness = 0.17666666666666664, metrics_computed_at = now()
  where id = 979 and (abs(coalesce(recovery_amount, -1) - 1080) > 1e-6 or abs(coalesce(hardness, -1) - 0.17666666666666664) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N5     recup 1500→1080 · dureza 0.1667→0.1819  «6x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1080, density = 0.21739130434782608, hardness = 0.18188405797101448, metrics_computed_at = now()
  where id = 986 and (abs(coalesce(recovery_amount, -1) - 1080) > 1e-6 or abs(coalesce(hardness, -1) - 0.18188405797101448) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N6     recup 1800→1440 · dureza 0.1520→0.1595  «6x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.14285714285714285, hardness = 0.1595238095238095, metrics_computed_at = now()
  where id = 998 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.1595238095238095) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N6     recup 1800→1440 · dureza 0.1558→0.1640  «6x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.15789473684210525, hardness = 0.16403508771929823, metrics_computed_at = now()
  where id = 1005 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.16403508771929823) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N6     recup 1800→1440 · dureza 0.1595→0.1684  «6x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.1724137931034483, hardness = 0.16839080459770114, metrics_computed_at = now()
  where id = 1012 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.16839080459770114) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N6    recup 1140→300 · dureza 1.0000→1.0000  «10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 3’PZ6/bajada;»
update public.workouts set recovery_amount = 300, density = 0.375, hardness = 1, metrics_computed_at = now()
  where id = 1017 and (abs(coalesce(recovery_amount, -1) - 300) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N6     recup 1620→1080 · dureza 0.1554→0.1712  «6x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1080, density = 0.18181818181818182, hardness = 0.1712121212121212, metrics_computed_at = now()
  where id = 1040 and (abs(coalesce(recovery_amount, -1) - 1080) > 1e-6 or abs(coalesce(hardness, -1) - 0.1712121212121212) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N6     recup 1560→1080 · dureza 0.1609→0.1767  «6x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1080, density = 0.2, hardness = 0.17666666666666664, metrics_computed_at = now()
  where id = 1047 and (abs(coalesce(recovery_amount, -1) - 1080) > 1e-6 or abs(coalesce(hardness, -1) - 0.17666666666666664) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N6     recup 1500→1080 · dureza 0.1667→0.1819  «6x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1080, density = 0.21739130434782608, hardness = 0.18188405797101448, metrics_computed_at = now()
  where id = 1054 and (abs(coalesce(recovery_amount, -1) - 1080) > 1e-6 or abs(coalesce(hardness, -1) - 0.18188405797101448) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N7     recup 2100→1680 · dureza 0.1353→0.1429  «7x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1680, density = 0.14285714285714285, hardness = 0.14285714285714285, metrics_computed_at = now()
  where id = 1066 and (abs(coalesce(recovery_amount, -1) - 1680) > 1e-6 or abs(coalesce(hardness, -1) - 0.14285714285714285) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N7     recup 2100→1680 · dureza 0.1391→0.1474  «7x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1680, density = 0.15789473684210525, hardness = 0.14736842105263157, metrics_computed_at = now()
  where id = 1073 and (abs(coalesce(recovery_amount, -1) - 1680) > 1e-6 or abs(coalesce(hardness, -1) - 0.14736842105263157) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N7     recup 2100→1680 · dureza 0.1429→0.1517  «7x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1680, density = 0.1724137931034483, hardness = 0.15172413793103448, metrics_computed_at = now()
  where id = 1080 and (abs(coalesce(recovery_amount, -1) - 1680) > 1e-6 or abs(coalesce(hardness, -1) - 0.15172413793103448) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N7    recup 1380→480 · dureza 1.0000→1.0000  «10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’a»
update public.workouts set recovery_amount = 480, density = 0.2727272727272727, hardness = 1, metrics_computed_at = now()
  where id = 1085 and (abs(coalesce(recovery_amount, -1) - 480) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N7     recup 1890→1260 · dureza 0.1387→0.1545  «7x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1260, density = 0.18181818181818182, hardness = 0.15454545454545454, metrics_computed_at = now()
  where id = 1108 and (abs(coalesce(recovery_amount, -1) - 1260) > 1e-6 or abs(coalesce(hardness, -1) - 0.15454545454545454) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N7     recup 1820→1260 · dureza 0.1443→0.1600  «7x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1260, density = 0.2, hardness = 0.15999999999999998, metrics_computed_at = now()
  where id = 1115 and (abs(coalesce(recovery_amount, -1) - 1260) > 1e-6 or abs(coalesce(hardness, -1) - 0.15999999999999998) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N7     recup 1750→1260 · dureza 0.1500→0.1652  «7x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1260, density = 0.21739130434782608, hardness = 0.16521739130434782, metrics_computed_at = now()
  where id = 1122 and (abs(coalesce(recovery_amount, -1) - 1260) > 1e-6 or abs(coalesce(hardness, -1) - 0.16521739130434782) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N8     recup 2400→1920 · dureza 0.1228→0.1304  «8x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1920, density = 0.14285714285714285, hardness = 0.13035714285714284, metrics_computed_at = now()
  where id = 1134 and (abs(coalesce(recovery_amount, -1) - 1920) > 1e-6 or abs(coalesce(hardness, -1) - 0.13035714285714284) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N8     recup 2400→1920 · dureza 0.1266→0.1349  «8x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1920, density = 0.15789473684210525, hardness = 0.13486842105263158, metrics_computed_at = now()
  where id = 1141 and (abs(coalesce(recovery_amount, -1) - 1920) > 1e-6 or abs(coalesce(hardness, -1) - 0.13486842105263158) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N8     recup 2400→1920 · dureza 0.1304→0.1392  «8x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 1920, density = 0.1724137931034483, hardness = 0.13922413793103447, metrics_computed_at = now()
  where id = 1148 and (abs(coalesce(recovery_amount, -1) - 1920) > 1e-6 or abs(coalesce(hardness, -1) - 0.13922413793103447) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N8    recup 1380→480 · dureza 1.0000→1.0000  «10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’a»
update public.workouts set recovery_amount = 480, density = 0.2727272727272727, hardness = 1, metrics_computed_at = now()
  where id = 1153 and (abs(coalesce(recovery_amount, -1) - 480) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N8     recup 2160→1440 · dureza 0.1262→0.1420  «8x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.18181818181818182, hardness = 0.14204545454545453, metrics_computed_at = now()
  where id = 1176 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.14204545454545453) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N8     recup 2080→1440 · dureza 0.1318→0.1475  «8x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.2, hardness = 0.1475, metrics_computed_at = now()
  where id = 1183 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.1475) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N8     recup 2000→1440 · dureza 0.1375→0.1527  «8x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1440, density = 0.21739130434782608, hardness = 0.1527173913043478, metrics_computed_at = now()
  where id = 1190 and (abs(coalesce(recovery_amount, -1) - 1440) > 1e-6 or abs(coalesce(hardness, -1) - 0.1527173913043478) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N9     recup 2700→2160 · dureza 0.1131→0.1206  «9x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 2160, density = 0.14285714285714285, hardness = 0.12063492063492062, metrics_computed_at = now()
  where id = 1202 and (abs(coalesce(recovery_amount, -1) - 2160) > 1e-6 or abs(coalesce(hardness, -1) - 0.12063492063492062) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N9     recup 2700→2160 · dureza 0.1169→0.1251  «9x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 2160, density = 0.15789473684210525, hardness = 0.12514619883040934, metrics_computed_at = now()
  where id = 1209 and (abs(coalesce(recovery_amount, -1) - 2160) > 1e-6 or abs(coalesce(hardness, -1) - 0.12514619883040934) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N9     recup 2700→2160 · dureza 0.1206→0.1295  «9x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 2160, density = 0.1724137931034483, hardness = 0.12950191570881225, metrics_computed_at = now()
  where id = 1216 and (abs(coalesce(recovery_amount, -1) - 2160) > 1e-6 or abs(coalesce(hardness, -1) - 0.12950191570881225) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N9    recup 1440→600 · dureza 1.0000→1.0000  «10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 4’PZ6/bajada; 2’a»
update public.workouts set recovery_amount = 600, density = 0.2857142857142857, hardness = 1, metrics_computed_at = now()
  where id = 1221 and (abs(coalesce(recovery_amount, -1) - 600) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N9     recup 2430→1620 · dureza 0.1165→0.1323  «9x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1620, density = 0.18181818181818182, hardness = 0.13232323232323231, metrics_computed_at = now()
  where id = 1244 and (abs(coalesce(recovery_amount, -1) - 1620) > 1e-6 or abs(coalesce(hardness, -1) - 0.13232323232323231) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N9     recup 2340→1620 · dureza 0.1220→0.1378  «9x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1620, density = 0.2, hardness = 0.13777777777777778, metrics_computed_at = now()
  where id = 1251 and (abs(coalesce(recovery_amount, -1) - 1620) > 1e-6 or abs(coalesce(hardness, -1) - 0.13777777777777778) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N9     recup 2250→1620 · dureza 0.1278→0.1430  «9x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1620, density = 0.21739130434782608, hardness = 0.1429951690821256, metrics_computed_at = now()
  where id = 1258 and (abs(coalesce(recovery_amount, -1) - 1620) > 1e-6 or abs(coalesce(hardness, -1) - 0.1429951690821256) > 1e-9);
-- ciclismo·Z5·desarrollo_habilidad·N10   recup 3700→0 · dureza 0.7225→1.0000  «Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6»
update public.workouts set recovery_amount = 0, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 1263 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z5·desarrollo_habilidad·N10   recup 3400→0 · dureza 0.7450→1.0000  «Puerto 4km sensacion PZ4/Z5 últimos 600m PZ6»
update public.workouts set recovery_amount = 0, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 1271 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N10    recup 3000→2400 · dureza 0.1053→0.1129  «10x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 2400, density = 0.14285714285714285, hardness = 0.11285714285714285, metrics_computed_at = now()
  where id = 1276 and (abs(coalesce(recovery_amount, -1) - 2400) > 1e-6 or abs(coalesce(hardness, -1) - 0.11285714285714285) > 1e-9);
-- ciclismo·Z5·desarrollo_habilidad·N10   recup 3000→0 · dureza 0.7750→1.0000  «Puerto 4km sensacion PZ4/Z5 últimos 1000m PZ6»
update public.workouts set recovery_amount = 0, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 1281 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N10    recup 3000→2400 · dureza 0.1091→0.1174  «10x(60"Z6 r’:60"Z1 + 45"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 2400, density = 0.15789473684210525, hardness = 0.11736842105263157, metrics_computed_at = now()
  where id = 1286 and (abs(coalesce(recovery_amount, -1) - 2400) > 1e-6 or abs(coalesce(hardness, -1) - 0.11736842105263157) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N10    recup 3000→2400 · dureza 0.1129→0.1217  «10x(60"Z6 r’:60"Z1 + 50"Z7) R’:3’Z1»
update public.workouts set recovery_amount = 2400, density = 0.1724137931034483, hardness = 0.12172413793103448, metrics_computed_at = now()
  where id = 1296 and (abs(coalesce(recovery_amount, -1) - 2400) > 1e-6 or abs(coalesce(hardness, -1) - 0.12172413793103448) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N10   recup 1560→600 · dureza 1.0000→1.0000  «10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’a»
update public.workouts set recovery_amount = 600, density = 0.2857142857142857, hardness = 1, metrics_computed_at = now()
  where id = 1304 and (abs(coalesce(recovery_amount, -1) - 600) > 1e-6 or abs(coalesce(hardness, -1) - 1) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N10    recup 2700→1800 · dureza 0.1087→0.1245  «10x(1’30"Z6 +40" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1800, density = 0.18181818181818182, hardness = 0.12454545454545454, metrics_computed_at = now()
  where id = 1336 and (abs(coalesce(recovery_amount, -1) - 1800) > 1e-6 or abs(coalesce(hardness, -1) - 0.12454545454545454) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N10    recup 2600→1800 · dureza 0.1143→0.1300  «10x(1’20"Z6 +45" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1800, density = 0.2, hardness = 0.13, metrics_computed_at = now()
  where id = 1346 and (abs(coalesce(recovery_amount, -1) - 1800) > 1e-6 or abs(coalesce(hardness, -1) - 0.13) > 1e-9);
-- ciclismo·Z7·desarrollo_generico·N10    recup 2500→1800 · dureza 0.1200→0.1352  «10x(1’10"Z6 +50" Z7)R’=3’Z1»
update public.workouts set recovery_amount = 1800, density = 0.21739130434782608, hardness = 0.13521739130434782, metrics_computed_at = now()
  where id = 1356 and (abs(coalesce(recovery_amount, -1) - 1800) > 1e-6 or abs(coalesce(hardness, -1) - 0.13521739130434782) > 1e-9);
-- natacion·Z6·mantenimiento·N3           recup 250→200 · dureza 0.2500→0.2500  «2x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45" R=100Z1 + 1x50Z5 C/1’30»
update public.workouts set recovery_amount = 200, density = 0.5, hardness = 0.25, metrics_computed_at = now()
  where id = 3613 and (abs(coalesce(recovery_amount, -1) - 200) > 1e-6 or abs(coalesce(hardness, -1) - 0.25) > 1e-9);
-- natacion·Z6·mantenimiento·N4           recup 300→200 · dureza 0.2000→0.2000  «2x50Z6 C/1’30 R=100Z1 + 6x25Z6 C/45" R=100Z1 + 2x50Z5 C/1’30»
update public.workouts set recovery_amount = 200, density = 0.5555555555555556, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 3623 and (abs(coalesce(recovery_amount, -1) - 200) > 1e-6 or abs(coalesce(hardness, -1) - 0.19999999999999998) > 1e-9);
-- natacion·Z6·mantenimiento·N5           recup 300→200 · dureza 0.1667→0.1667  «2x50Z6 C/1’15 R=100Z1 + 8x25Z6 C/40" R=100Z1 + 2x50Z5 C/1’15»
update public.workouts set recovery_amount = 200, density = 0.6, hardness = 0.16666666666666666, metrics_computed_at = now()
  where id = 3633 and (abs(coalesce(recovery_amount, -1) - 200) > 1e-6 or abs(coalesce(hardness, -1) - 0.16666666666666666) > 1e-9);
-- natacion·Z6·mantenimiento·N6           recup 350→250 · dureza 0.1250→0.1250  «2x50Z6 C/1’15 R=150Z1 + 12x25Z6 C/40" R=100Z1 + 2x50Z5 C/1’15»
update public.workouts set recovery_amount = 250, density = 0.6153846153846154, hardness = 0.125, metrics_computed_at = now()
  where id = 3643 and (abs(coalesce(recovery_amount, -1) - 250) > 1e-6 or abs(coalesce(hardness, -1) - 0.125) > 1e-9);
-- natacion·Z6·mantenimiento·N7           recup 400→250 · dureza 0.1111→0.1111  «3x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 3x50Z5 C/1’»
update public.workouts set recovery_amount = 250, density = 0.6428571428571429, hardness = 0.1111111111111111, metrics_computed_at = now()
  where id = 3653 and (abs(coalesce(recovery_amount, -1) - 250) > 1e-6 or abs(coalesce(hardness, -1) - 0.1111111111111111) > 1e-9);

-- --- escaleras: hardness_span y progression_mechanic ---
-- ciclismo·Z7·desarrollo_generico·N1     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204994, progression_mechanic = 'densidad' where id = 215;
-- ciclismo·Z7·desarrollo_generico·N2     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204994, progression_mechanic = 'densidad' where id = 216;
-- ciclismo·Z7·desarrollo_generico·N3     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 217;
-- ciclismo·Z7·desarrollo_generico·N4     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 218;
-- ciclismo·Z7·desarrollo_generico·N5     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 219;
-- ciclismo·Z7·desarrollo_generico·N6     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 220;
-- ciclismo·Z7·desarrollo_generico·N7     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 221;
-- ciclismo·Z7·desarrollo_generico·N8     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 222;
-- ciclismo·Z7·desarrollo_generico·N9     span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 223;
-- ciclismo·Z5·desarrollo_habilidad·N10   span -0.222500 → -0.500000
update public.workout_blocks set hardness_span = -0.5, progression_mechanic = 'consolidacion' where id = 83;
-- ciclismo·Z7·desarrollo_generico·N10    span 0.014706 → 0.022360
update public.workout_blocks set hardness_span = 0.022360248447204967, progression_mechanic = 'densidad' where id = 224;

commit;

-- ---------------------------------------------------------------------------
-- §6  VUELTA ATRÁS  (descomentar para deshacer)
-- ---------------------------------------------------------------------------
/*
begin;
update public.workouts set recovery_amount = 450, density = 0.5263157894736842, hardness = 0.09999999999999999, metrics_computed_at = now() where id = 401;
update public.workouts set recovery_amount = 500, density = 0.5238095238095238, hardness = 0.09090909090909091, metrics_computed_at = now() where id = 484;
update public.workouts set recovery_amount = 550, density = 0.5217391304347826, hardness = 0.08333333333333333, metrics_computed_at = now() where id = 567;
update public.workouts set recovery_amount = 1200, density = 0.11764705882352941, hardness = 0.2102941176470588, metrics_computed_at = now() where id = 658;
update public.workouts set recovery_amount = 1200, density = 0.13043478260869565, hardness = 0.21413043478260868, metrics_computed_at = now() where id = 665;
update public.workouts set recovery_amount = 1200, density = 0.14285714285714285, hardness = 0.21785714285714283, metrics_computed_at = now() where id = 672;
update public.workouts set recovery_amount = 900, density = 0.0625, hardness = 1, metrics_computed_at = now() where id = 677;
update public.workouts set recovery_amount = 1080, density = 0.12903225806451613, hardness = 0.21370967741935482, metrics_computed_at = now() where id = 700;
update public.workouts set recovery_amount = 1040, density = 0.14754098360655737, hardness = 0.2192622950819672, metrics_computed_at = now() where id = 707;
update public.workouts set recovery_amount = 1000, density = 0.16666666666666666, hardness = 0.22499999999999998, metrics_computed_at = now() where id = 714;
update public.workouts set recovery_amount = 1200, density = 0.11764705882352941, hardness = 0.2102941176470588, metrics_computed_at = now() where id = 726;
update public.workouts set recovery_amount = 1200, density = 0.13043478260869565, hardness = 0.21413043478260868, metrics_computed_at = now() where id = 733;
update public.workouts set recovery_amount = 1200, density = 0.14285714285714285, hardness = 0.21785714285714283, metrics_computed_at = now() where id = 740;
update public.workouts set recovery_amount = 900, density = 0.0625, hardness = 1, metrics_computed_at = now() where id = 745;
update public.workouts set recovery_amount = 1080, density = 0.12903225806451613, hardness = 0.21370967741935482, metrics_computed_at = now() where id = 768;
update public.workouts set recovery_amount = 1040, density = 0.14754098360655737, hardness = 0.2192622950819672, metrics_computed_at = now() where id = 775;
update public.workouts set recovery_amount = 1000, density = 0.16666666666666666, hardness = 0.22499999999999998, metrics_computed_at = now() where id = 782;
update public.workouts set recovery_amount = 1500, density = 0.11764705882352941, hardness = 0.17529411764705882, metrics_computed_at = now() where id = 794;
update public.workouts set recovery_amount = 1500, density = 0.13043478260869565, hardness = 0.17913043478260868, metrics_computed_at = now() where id = 801;
update public.workouts set recovery_amount = 1500, density = 0.14285714285714285, hardness = 0.18285714285714283, metrics_computed_at = now() where id = 808;
update public.workouts set recovery_amount = 900, density = 0.11764705882352941, hardness = 1, metrics_computed_at = now() where id = 813;
update public.workouts set recovery_amount = 1350, density = 0.12903225806451613, hardness = 0.1787096774193548, metrics_computed_at = now() where id = 836;
update public.workouts set recovery_amount = 1300, density = 0.14754098360655737, hardness = 0.1842622950819672, metrics_computed_at = now() where id = 843;
update public.workouts set recovery_amount = 1250, density = 0.16666666666666666, hardness = 0.18999999999999997, metrics_computed_at = now() where id = 850;
update public.workouts set recovery_amount = 1500, density = 0.11764705882352941, hardness = 0.17529411764705882, metrics_computed_at = now() where id = 862;
update public.workouts set recovery_amount = 1500, density = 0.13043478260869565, hardness = 0.17913043478260868, metrics_computed_at = now() where id = 869;
update public.workouts set recovery_amount = 1500, density = 0.14285714285714285, hardness = 0.18285714285714283, metrics_computed_at = now() where id = 876;
update public.workouts set recovery_amount = 900, density = 0.11764705882352941, hardness = 1, metrics_computed_at = now() where id = 881;
update public.workouts set recovery_amount = 1350, density = 0.12903225806451613, hardness = 0.1787096774193548, metrics_computed_at = now() where id = 904;
update public.workouts set recovery_amount = 1300, density = 0.14754098360655737, hardness = 0.1842622950819672, metrics_computed_at = now() where id = 911;
update public.workouts set recovery_amount = 1250, density = 0.16666666666666666, hardness = 0.18999999999999997, metrics_computed_at = now() where id = 918;
update public.workouts set recovery_amount = 1800, density = 0.11764705882352941, hardness = 0.15196078431372548, metrics_computed_at = now() where id = 930;
update public.workouts set recovery_amount = 1800, density = 0.13043478260869565, hardness = 0.15579710144927533, metrics_computed_at = now() where id = 937;
update public.workouts set recovery_amount = 1800, density = 0.14285714285714285, hardness = 0.1595238095238095, metrics_computed_at = now() where id = 944;
update public.workouts set recovery_amount = 900, density = 0.11764705882352941, hardness = 1, metrics_computed_at = now() where id = 949;
update public.workouts set recovery_amount = 1620, density = 0.12903225806451613, hardness = 0.1553763440860215, metrics_computed_at = now() where id = 972;
update public.workouts set recovery_amount = 1560, density = 0.14754098360655737, hardness = 0.16092896174863386, metrics_computed_at = now() where id = 979;
update public.workouts set recovery_amount = 1500, density = 0.16666666666666666, hardness = 0.16666666666666666, metrics_computed_at = now() where id = 986;
update public.workouts set recovery_amount = 1800, density = 0.11764705882352941, hardness = 0.15196078431372548, metrics_computed_at = now() where id = 998;
update public.workouts set recovery_amount = 1800, density = 0.13043478260869565, hardness = 0.15579710144927533, metrics_computed_at = now() where id = 1005;
update public.workouts set recovery_amount = 1800, density = 0.14285714285714285, hardness = 0.1595238095238095, metrics_computed_at = now() where id = 1012;
update public.workouts set recovery_amount = 1140, density = 0.13636363636363635, hardness = 1, metrics_computed_at = now() where id = 1017;
update public.workouts set recovery_amount = 1620, density = 0.12903225806451613, hardness = 0.1553763440860215, metrics_computed_at = now() where id = 1040;
update public.workouts set recovery_amount = 1560, density = 0.14754098360655737, hardness = 0.16092896174863386, metrics_computed_at = now() where id = 1047;
update public.workouts set recovery_amount = 1500, density = 0.16666666666666666, hardness = 0.16666666666666666, metrics_computed_at = now() where id = 1054;
update public.workouts set recovery_amount = 2100, density = 0.11764705882352941, hardness = 0.13529411764705881, metrics_computed_at = now() where id = 1066;
update public.workouts set recovery_amount = 2100, density = 0.13043478260869565, hardness = 0.13913043478260867, metrics_computed_at = now() where id = 1073;
update public.workouts set recovery_amount = 2100, density = 0.14285714285714285, hardness = 0.14285714285714285, metrics_computed_at = now() where id = 1080;
update public.workouts set recovery_amount = 1380, density = 0.11538461538461539, hardness = 1, metrics_computed_at = now() where id = 1085;
update public.workouts set recovery_amount = 1890, density = 0.12903225806451613, hardness = 0.13870967741935483, metrics_computed_at = now() where id = 1108;
update public.workouts set recovery_amount = 1820, density = 0.14754098360655737, hardness = 0.1442622950819672, metrics_computed_at = now() where id = 1115;
update public.workouts set recovery_amount = 1750, density = 0.16666666666666666, hardness = 0.15, metrics_computed_at = now() where id = 1122;
update public.workouts set recovery_amount = 2400, density = 0.11764705882352941, hardness = 0.12279411764705882, metrics_computed_at = now() where id = 1134;
update public.workouts set recovery_amount = 2400, density = 0.13043478260869565, hardness = 0.1266304347826087, metrics_computed_at = now() where id = 1141;
update public.workouts set recovery_amount = 2400, density = 0.14285714285714285, hardness = 0.13035714285714284, metrics_computed_at = now() where id = 1148;
update public.workouts set recovery_amount = 1380, density = 0.11538461538461539, hardness = 1, metrics_computed_at = now() where id = 1153;
update public.workouts set recovery_amount = 2160, density = 0.12903225806451613, hardness = 0.12620967741935482, metrics_computed_at = now() where id = 1176;
update public.workouts set recovery_amount = 2080, density = 0.14754098360655737, hardness = 0.1317622950819672, metrics_computed_at = now() where id = 1183;
update public.workouts set recovery_amount = 2000, density = 0.16666666666666666, hardness = 0.13749999999999998, metrics_computed_at = now() where id = 1190;
update public.workouts set recovery_amount = 2700, density = 0.11764705882352941, hardness = 0.11307189542483659, metrics_computed_at = now() where id = 1202;
update public.workouts set recovery_amount = 2700, density = 0.13043478260869565, hardness = 0.11690821256038646, metrics_computed_at = now() where id = 1209;
update public.workouts set recovery_amount = 2700, density = 0.14285714285714285, hardness = 0.12063492063492062, metrics_computed_at = now() where id = 1216;
update public.workouts set recovery_amount = 1440, density = 0.14285714285714285, hardness = 1, metrics_computed_at = now() where id = 1221;
update public.workouts set recovery_amount = 2430, density = 0.12903225806451613, hardness = 0.1164874551971326, metrics_computed_at = now() where id = 1244;
update public.workouts set recovery_amount = 2340, density = 0.14754098360655737, hardness = 0.12204007285974497, metrics_computed_at = now() where id = 1251;
update public.workouts set recovery_amount = 2250, density = 0.16666666666666666, hardness = 0.12777777777777777, metrics_computed_at = now() where id = 1258;
update public.workouts set recovery_amount = 3700, density = 0.075, hardness = 0.7224999999999999, metrics_computed_at = now() where id = 1263;
update public.workouts set recovery_amount = 3400, density = 0.15, hardness = 0.745, metrics_computed_at = now() where id = 1271;
update public.workouts set recovery_amount = 3000, density = 0.11764705882352941, hardness = 0.10529411764705882, metrics_computed_at = now() where id = 1276;
update public.workouts set recovery_amount = 3000, density = 0.25, hardness = 0.7749999999999999, metrics_computed_at = now() where id = 1281;
update public.workouts set recovery_amount = 3000, density = 0.13043478260869565, hardness = 0.10913043478260868, metrics_computed_at = now() where id = 1286;
update public.workouts set recovery_amount = 3000, density = 0.14285714285714285, hardness = 0.11285714285714285, metrics_computed_at = now() where id = 1296;
update public.workouts set recovery_amount = 1560, density = 0.13333333333333333, hardness = 1, metrics_computed_at = now() where id = 1304;
update public.workouts set recovery_amount = 2700, density = 0.12903225806451613, hardness = 0.10870967741935483, metrics_computed_at = now() where id = 1336;
update public.workouts set recovery_amount = 2600, density = 0.14754098360655737, hardness = 0.1142622950819672, metrics_computed_at = now() where id = 1346;
update public.workouts set recovery_amount = 2500, density = 0.16666666666666666, hardness = 0.12, metrics_computed_at = now() where id = 1356;
update public.workouts set recovery_amount = 250, density = 0.4444444444444444, hardness = 0.25, metrics_computed_at = now() where id = 3613;
update public.workouts set recovery_amount = 300, density = 0.45454545454545453, hardness = 0.19999999999999998, metrics_computed_at = now() where id = 3623;
update public.workouts set recovery_amount = 300, density = 0.5, hardness = 0.16666666666666666, metrics_computed_at = now() where id = 3633;
update public.workouts set recovery_amount = 350, density = 0.5333333333333333, hardness = 0.125, metrics_computed_at = now() where id = 3643;
update public.workouts set recovery_amount = 400, density = 0.5294117647058824, hardness = 0.1111111111111111, metrics_computed_at = now() where id = 3653;
update public.workout_blocks set hardness_span = 0.01470588235294118, progression_mechanic = 'densidad' where id = 215;
update public.workout_blocks set hardness_span = 0.01470588235294118, progression_mechanic = 'densidad' where id = 216;
update public.workout_blocks set hardness_span = 0.014705882352941152, progression_mechanic = 'densidad' where id = 217;
update public.workout_blocks set hardness_span = 0.014705882352941152, progression_mechanic = 'densidad' where id = 218;
update public.workout_blocks set hardness_span = 0.01470588235294118, progression_mechanic = 'densidad' where id = 219;
update public.workout_blocks set hardness_span = 0.01470588235294118, progression_mechanic = 'densidad' where id = 220;
update public.workout_blocks set hardness_span = 0.01470588235294118, progression_mechanic = 'densidad' where id = 221;
update public.workout_blocks set hardness_span = 0.014705882352941166, progression_mechanic = 'densidad' where id = 222;
update public.workout_blocks set hardness_span = 0.01470588235294118, progression_mechanic = 'densidad' where id = 223;
update public.workout_blocks set hardness_span = -0.22249999999999992, progression_mechanic = 'mixta' where id = 83;
update public.workout_blocks set hardness_span = 0.01470588235294118, progression_mechanic = 'densidad' where id = 224;
commit;
*/
