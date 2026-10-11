-- ===========================================================================
-- RECÁLCULO de las columnas de dureza afectadas por EL REPARTO DE LA RAMPA
-- entre las zonas que atraviesa (`RAMPA_REPARTO_UNIFORME`,
-- lib/workouts/hardness.ts, decisión suya del 2026-08-24)
--
-- ESTADO: **APLICADA el 2026-08-24** como `20260824183458_dureza_rampa_por_zonas`,
-- con su visto bueno. El §6 de abajo es la vuelta atrás y NO se ejecutó.
-- ===========================================================================
--
-- ---------------------------------------------------------------------------
-- §0  Por qué esto es una lista de `update` y no una consulta
-- ---------------------------------------------------------------------------
-- La fórmula de la dureza vive en TypeScript, no en SQL: recorre el árbol de
-- `workouts.structure`, aplica repeticiones y hereda la zona de la celda.
-- Postgres no puede reproducir eso, así que la alternativa honesta es enumerar
-- las filas con su valor nuevo. Los valores salen de
-- `scripts/eval/_rampa-migracion.ts` (archivo 2026-10-11-scripts-versionados), que los recalcula LEYENDO la base con la
-- misma función que usa la app.
--
-- ALTERNATIVA, probablemente mejor: `npx tsx scripts/backfill-hardness-metrics.ts`
-- recalcula TODO el catálogo con la fórmula viva y no puede quedarse obsoleto.
-- Esta migración existe para poder VER exactamente qué cambia antes de decidir,
-- y para poder deshacerlo (§4).
--
-- OJO: hay OTRA propuesta sin aplicar sobre las mismas columnas
-- (`PROPUESTA_NO_APLICADA_dureza_trabajo_fuera_de_zona.sql`, 2026-08-22, el
-- tercer cubo). Diez filas salen en las dos. Si se aplican las dos, la buena es
-- el backfill completo; aplicar estos `update` a mano DESPUÉS de aquéllos deja
-- los valores correctos, pero al revés no.
--
-- ^ ESE AVISO YA CADUCÓ, y se deja escrito palabra por palabra porque
--   20260828170531 lo cita literal como prueba. Lo que pasó: esa «otra
--   propuesta» se aplicó el 2026-08-27 como
--   `20260827153607_dureza_trabajo_fuera_de_zona.sql` — es decir, DESPUÉS que
--   ésta y con valores calculados ANTES, que es justo el orden malo que el
--   párrafo de arriba advertía. Las diez filas se restauraron en
--   `20260828170531_bajada_deshacer_pisado_fuera_de_orden.sql`.
--
-- ---------------------------------------------------------------------------
-- §1  Qué cambia, medido (`scripts/eval/_rampa-y-descanso-abierto-delta.ts` (archivo 2026-10-11-scripts-versionados))
-- ---------------------------------------------------------------------------
--   filas de `workouts` tocadas ........... 49
--   coordenadas afectadas ................. 10  (ciclismo·Z6·desarrollo_habilidad·N1 · ciclismo·Z6·desarrollo_habilidad·N10 · ciclismo·Z6·desarrollo_habilidad·N2 · ciclismo·Z6·desarrollo_habilidad·N3 · ciclismo·Z6·desarrollo_habilidad·N4 · ciclismo·Z6·desarrollo_habilidad·N5 · ciclismo·Z6·desarrollo_habilidad·N6 · ciclismo·Z6·desarrollo_habilidad·N7 · ciclismo·Z6·desarrollo_habilidad·N8 · ciclismo·Z6·desarrollo_habilidad·N9)
--
-- Lo que NO se mueve en ninguna fila del catálogo: `pieces`, `continuity`,
-- `measure_unit` y `hardness`. La rampa se parte en tramos CONTIGUOS, así que
-- la forma del entreno no cambia; y en estas filas la densidad ya era no fiable
-- (el relleno `distance_m: 1` de un parser antiguo), así que la dureza se
-- apoyaba solo en la continuidad — que tampoco se mueve.
--   ESCALERAS REORDENADAS POR DUREZA: 0 de 475. `select-rung-by-hardness`
--   elige EXACTAMENTE el mismo peldaño en las 475 celdas, antes y después.
--
-- ---------------------------------------------------------------------------
-- §2  Qué se corrige, en sus palabras
-- ---------------------------------------------------------------------------
-- «solo el tramo final que llega a Z6». Un `8’ puerto progresivos PZ3 a PZ6`
-- pasaba por Z3, Z4, Z5 y Z6 y contaba los 480 s ENTEROS como Z6, porque una
-- `ramp` no lleva `target.zone` y este módulo la trataba como paso mudo que
-- hereda la zona de la celda. Ahora cada zona cruzada se lleva su parte:
-- 480/4 = 120 s de Z6.
--
-- ---------------------------------------------------------------------------
-- §3  LO QUE ESTO NO ARREGLA  ⚠️ y conviene mirar antes de aplicar
-- ---------------------------------------------------------------------------
-- Con el volumen en zona partido, dentro de la celda `ciclismo·Z6·D.MA` los
-- peldaños de rampa dejan de tener el mismo `zone_amount` que los de serie.
-- El eje de COLUMNA de la rejilla (`lib/library/matriz-celda.ts`) es el volumen
-- en zona, así que esos peldaños se mueven de columna. Es la consecuencia
-- correcta de la decisión —antes estaban en una columna que no les tocaba—
-- pero hay que MIRAR la rejilla de esa celda después de aplicar.
--
-- ---------------------------------------------------------------------------
-- §4  Cómo deshacerlo
-- ---------------------------------------------------------------------------
-- El bloque `§6 VUELTA ATRÁS` del final restaura los valores que están HOY en
-- la base (leídos el 2026-08-24). Está comentado; para deshacer, descoméntalo
-- y ejecútalo solo a él.
--
-- ---------------------------------------------------------------------------
-- §5  EL RECÁLCULO  (idempotente: cada `update` solo toca su fila si todavía
--     NO tiene el valor nuevo, con tolerancia de coma flotante)
-- ---------------------------------------------------------------------------

begin;

-- ciclismo·Z6·desarrollo_habilidad·N1        zona 480→240 · recup 0→0  «4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 240, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 670 and (abs(coalesce(zone_amount, -1) - 240) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N1        zona 60→60 · recup 900→0  «7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;»
update public.workouts set zone_amount = 60, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 677 and (abs(coalesce(zone_amount, -1) - 60) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N1        zona 480→120 · recup 0→0  «2x(4’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 120, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 684 and (abs(coalesce(zone_amount, -1) - 120) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N1        zona 495→247.5 · recup 0→0  «3x2’45" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 247.5, recovery_amount = 0, longest_bout = 82.5, density = 1, hardness = 0.3333333333333333, metrics_computed_at = now()
  where id = 705 and (abs(coalesce(zone_amount, -1) - 247.5) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N1        zona 540→270 · recup 0→0  «3x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 270, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.3333333333333333, metrics_computed_at = now()
  where id = 712 and (abs(coalesce(zone_amount, -1) - 270) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N2        zona 480→240 · recup 0→0  «4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 240, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 738 and (abs(coalesce(zone_amount, -1) - 240) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N2        zona 60→60 · recup 900→0  «7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;»
update public.workouts set zone_amount = 60, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 745 and (abs(coalesce(zone_amount, -1) - 60) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N2        zona 480→120 · recup 0→0  «2x(4’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 120, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 752 and (abs(coalesce(zone_amount, -1) - 120) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N2        zona 495→247.5 · recup 0→0  «3x2’45" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 247.5, recovery_amount = 0, longest_bout = 82.5, density = 1, hardness = 0.3333333333333333, metrics_computed_at = now()
  where id = 773 and (abs(coalesce(zone_amount, -1) - 247.5) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N2        zona 540→270 · recup 0→0  «3x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 270, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.3333333333333333, metrics_computed_at = now()
  where id = 780 and (abs(coalesce(zone_amount, -1) - 270) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N3        zona 600→300 · recup 0→0  «5x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 300, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 806 and (abs(coalesce(zone_amount, -1) - 300) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N3        zona 120→120 · recup 900→0  «8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;»
update public.workouts set zone_amount = 120, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 813 and (abs(coalesce(zone_amount, -1) - 120) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N3        zona 600→150 · recup 0→0  «2x(5’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 150, recovery_amount = 0, longest_bout = 75, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 820 and (abs(coalesce(zone_amount, -1) - 150) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N3        zona 540→270 · recup 0→0  «4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 270, recovery_amount = 0, longest_bout = 67.5, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 841 and (abs(coalesce(zone_amount, -1) - 270) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N3        zona 600→300 · recup 0→0  «4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 300, recovery_amount = 0, longest_bout = 75, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 848 and (abs(coalesce(zone_amount, -1) - 300) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N4        zona 600→300 · recup 0→0  «5x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 300, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 874 and (abs(coalesce(zone_amount, -1) - 300) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N4        zona 120→120 · recup 900→0  «8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;»
update public.workouts set zone_amount = 120, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 881 and (abs(coalesce(zone_amount, -1) - 120) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N4        zona 600→150 · recup 0→0  «2x(5’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 150, recovery_amount = 0, longest_bout = 75, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 888 and (abs(coalesce(zone_amount, -1) - 150) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N4        zona 540→270 · recup 0→0  «4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 270, recovery_amount = 0, longest_bout = 67.5, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 909 and (abs(coalesce(zone_amount, -1) - 270) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N4        zona 600→300 · recup 0→0  «4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 300, recovery_amount = 0, longest_bout = 75, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 916 and (abs(coalesce(zone_amount, -1) - 300) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N5        zona 720→360 · recup 0→0  «6x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 360, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.16666666666666666, metrics_computed_at = now()
  where id = 942 and (abs(coalesce(zone_amount, -1) - 360) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N5        zona 120→120 · recup 900→0  «8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;»
update public.workouts set zone_amount = 120, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 949 and (abs(coalesce(zone_amount, -1) - 120) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N5        zona 720→180 · recup 0→0  «2x(6’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 180, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 956 and (abs(coalesce(zone_amount, -1) - 180) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N5        zona 600→300 · recup 0→0  «4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 300, recovery_amount = 0, longest_bout = 75, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 977 and (abs(coalesce(zone_amount, -1) - 300) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N5        zona 720→360 · recup 0→0  «4x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 360, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 984 and (abs(coalesce(zone_amount, -1) - 360) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N6        zona 840→420 · recup 0→0  «7x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 420, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.14285714285714285, metrics_computed_at = now()
  where id = 1010 and (abs(coalesce(zone_amount, -1) - 420) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N6        zona 180→180 · recup 1140→0  «10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 3’PZ6/bajada;»
update public.workouts set zone_amount = 180, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 1, metrics_computed_at = now()
  where id = 1017 and (abs(coalesce(zone_amount, -1) - 180) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N6        zona 840→210 · recup 0→0  «2x(7’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 210, recovery_amount = 0, longest_bout = 105, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 1024 and (abs(coalesce(zone_amount, -1) - 210) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N6        zona 720→360 · recup 0→0  «4x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 360, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 1045 and (abs(coalesce(zone_amount, -1) - 360) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N6        zona 900→450 · recup 0→0  «5x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 450, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 1052 and (abs(coalesce(zone_amount, -1) - 450) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N7        zona 960→480 · recup 0→0  «8x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.125, metrics_computed_at = now()
  where id = 1078 and (abs(coalesce(zone_amount, -1) - 480) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N7        zona 180→180 · recup 1380→60  «10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1»
update public.workouts set zone_amount = 180, recovery_amount = 60, longest_bout = 180, density = 0.75, hardness = 1, metrics_computed_at = now()
  where id = 1085 and (abs(coalesce(zone_amount, -1) - 180) > 1e-6 or abs(coalesce(recovery_amount, -1) - 60) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N7        zona 960→240 · recup 0→0  «2x(8’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 240, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 1092 and (abs(coalesce(zone_amount, -1) - 240) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N7        zona 1080→540 · recup 0→0  «6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 540, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.16666666666666666, metrics_computed_at = now()
  where id = 1113 and (abs(coalesce(zone_amount, -1) - 540) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N7        zona 960→480 · recup 0→0  «4x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 1120 and (abs(coalesce(zone_amount, -1) - 480) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N8        zona 960→480 · recup 0→0  «8x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 60, density = 1, hardness = 0.125, metrics_computed_at = now()
  where id = 1146 and (abs(coalesce(zone_amount, -1) - 480) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N8        zona 180→180 · recup 1380→60  «10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1»
update public.workouts set zone_amount = 180, recovery_amount = 60, longest_bout = 180, density = 0.75, hardness = 1, metrics_computed_at = now()
  where id = 1153 and (abs(coalesce(zone_amount, -1) - 180) > 1e-6 or abs(coalesce(recovery_amount, -1) - 60) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N8        zona 960→240 · recup 0→0  «2x(8’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 240, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 1160 and (abs(coalesce(zone_amount, -1) - 240) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N8        zona 1080→540 · recup 0→0  «6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 540, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.16666666666666666, metrics_computed_at = now()
  where id = 1181 and (abs(coalesce(zone_amount, -1) - 540) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N8        zona 960→480 · recup 0→0  «4x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.25, metrics_computed_at = now()
  where id = 1188 and (abs(coalesce(zone_amount, -1) - 480) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N9        zona 1020→255 · recup 0→0  «9x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 255, recovery_amount = 0, longest_bout = 127.5, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 1214 and (abs(coalesce(zone_amount, -1) - 255) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N9        zona 240→240 · recup 1440→120  «10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 4’PZ6/bajada; 2»
update public.workouts set zone_amount = 240, recovery_amount = 120, longest_bout = 240, density = 0.6666666666666666, hardness = 1, metrics_computed_at = now()
  where id = 1221 and (abs(coalesce(zone_amount, -1) - 240) > 1e-6 or abs(coalesce(recovery_amount, -1) - 120) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N9        zona 1080→270 · recup 0→0  «2x(9’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 270, recovery_amount = 0, longest_bout = 135, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 1228 and (abs(coalesce(zone_amount, -1) - 270) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N9        zona 1080→540 · recup 0→0  «6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 540, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.16666666666666666, metrics_computed_at = now()
  where id = 1249 and (abs(coalesce(zone_amount, -1) - 540) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N9        zona 1200→600 · recup 0→0  «5x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 1256 and (abs(coalesce(zone_amount, -1) - 600) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N10       zona 240→240 · recup 1560→120  «10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2»
update public.workouts set zone_amount = 240, recovery_amount = 120, longest_bout = 240, density = 0.6666666666666666, hardness = 1, metrics_computed_at = now()
  where id = 1304 and (abs(coalesce(zone_amount, -1) - 240) > 1e-6 or abs(coalesce(recovery_amount, -1) - 120) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N10       zona 1200→300 · recup 0→0  «2x(10’ progresivos PZ3 a PZ6)r’:bajada»
update public.workouts set zone_amount = 300, recovery_amount = 0, longest_bout = 150, density = 1, hardness = 0.5, metrics_computed_at = now()
  where id = 1314 and (abs(coalesce(zone_amount, -1) - 300) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N10       zona 1260→630 · recup 0→0  «7x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 630, recovery_amount = 0, longest_bout = 90, density = 1, hardness = 0.14285714285714285, metrics_computed_at = now()
  where id = 1344 and (abs(coalesce(zone_amount, -1) - 630) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);
-- ciclismo·Z6·desarrollo_habilidad·N10       zona 1200→600 · recup 0→0  «5x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada»
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.19999999999999998, metrics_computed_at = now()
  where id = 1354 and (abs(coalesce(zone_amount, -1) - 600) > 1e-6 or abs(coalesce(recovery_amount, -1) - 0) > 1e-6);

commit;

/*
-- §6  VUELTA ATRÁS — restaura los valores leídos de la base el 2026-08-24
begin;
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.25 where id = 670;
update public.workouts set zone_amount = 60, recovery_amount = 900, longest_bout = 60, density = 0.0625, hardness = 1 where id = 677;
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 240, density = 1, hardness = 0.5 where id = 684;
update public.workouts set zone_amount = 495, recovery_amount = 0, longest_bout = 165, density = 1, hardness = 0.3333333333333333 where id = 705;
update public.workouts set zone_amount = 540, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.3333333333333333 where id = 712;
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.25 where id = 738;
update public.workouts set zone_amount = 60, recovery_amount = 900, longest_bout = 60, density = 0.0625, hardness = 1 where id = 745;
update public.workouts set zone_amount = 480, recovery_amount = 0, longest_bout = 240, density = 1, hardness = 0.5 where id = 752;
update public.workouts set zone_amount = 495, recovery_amount = 0, longest_bout = 165, density = 1, hardness = 0.3333333333333333 where id = 773;
update public.workouts set zone_amount = 540, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.3333333333333333 where id = 780;
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.19999999999999998 where id = 806;
update public.workouts set zone_amount = 120, recovery_amount = 900, longest_bout = 120, density = 0.11764705882352941, hardness = 1 where id = 813;
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 300, density = 1, hardness = 0.5 where id = 820;
update public.workouts set zone_amount = 540, recovery_amount = 0, longest_bout = 135, density = 1, hardness = 0.25 where id = 841;
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 150, density = 1, hardness = 0.25 where id = 848;
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.19999999999999998 where id = 874;
update public.workouts set zone_amount = 120, recovery_amount = 900, longest_bout = 120, density = 0.11764705882352941, hardness = 1 where id = 881;
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 300, density = 1, hardness = 0.5 where id = 888;
update public.workouts set zone_amount = 540, recovery_amount = 0, longest_bout = 135, density = 1, hardness = 0.25 where id = 909;
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 150, density = 1, hardness = 0.25 where id = 916;
update public.workouts set zone_amount = 720, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.16666666666666666 where id = 942;
update public.workouts set zone_amount = 120, recovery_amount = 900, longest_bout = 120, density = 0.11764705882352941, hardness = 1 where id = 949;
update public.workouts set zone_amount = 720, recovery_amount = 0, longest_bout = 360, density = 1, hardness = 0.5 where id = 956;
update public.workouts set zone_amount = 600, recovery_amount = 0, longest_bout = 150, density = 1, hardness = 0.25 where id = 977;
update public.workouts set zone_amount = 720, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.25 where id = 984;
update public.workouts set zone_amount = 840, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.14285714285714285 where id = 1010;
update public.workouts set zone_amount = 180, recovery_amount = 1140, longest_bout = 180, density = 0.13636363636363635, hardness = 1 where id = 1017;
update public.workouts set zone_amount = 840, recovery_amount = 0, longest_bout = 420, density = 1, hardness = 0.5 where id = 1024;
update public.workouts set zone_amount = 720, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.25 where id = 1045;
update public.workouts set zone_amount = 900, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.19999999999999998 where id = 1052;
update public.workouts set zone_amount = 960, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.125 where id = 1078;
update public.workouts set zone_amount = 180, recovery_amount = 1380, longest_bout = 180, density = 0.11538461538461539, hardness = 1 where id = 1085;
update public.workouts set zone_amount = 960, recovery_amount = 0, longest_bout = 480, density = 1, hardness = 0.5 where id = 1092;
update public.workouts set zone_amount = 1080, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.16666666666666666 where id = 1113;
update public.workouts set zone_amount = 960, recovery_amount = 0, longest_bout = 240, density = 1, hardness = 0.25 where id = 1120;
update public.workouts set zone_amount = 960, recovery_amount = 0, longest_bout = 120, density = 1, hardness = 0.125 where id = 1146;
update public.workouts set zone_amount = 180, recovery_amount = 1380, longest_bout = 180, density = 0.11538461538461539, hardness = 1 where id = 1153;
update public.workouts set zone_amount = 960, recovery_amount = 0, longest_bout = 480, density = 1, hardness = 0.5 where id = 1160;
update public.workouts set zone_amount = 1080, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.16666666666666666 where id = 1181;
update public.workouts set zone_amount = 960, recovery_amount = 0, longest_bout = 240, density = 1, hardness = 0.25 where id = 1188;
update public.workouts set zone_amount = 1020, recovery_amount = 0, longest_bout = 510, density = 1, hardness = 0.5 where id = 1214;
update public.workouts set zone_amount = 240, recovery_amount = 1440, longest_bout = 240, density = 0.14285714285714285, hardness = 1 where id = 1221;
update public.workouts set zone_amount = 1080, recovery_amount = 0, longest_bout = 540, density = 1, hardness = 0.5 where id = 1228;
update public.workouts set zone_amount = 1080, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.16666666666666666 where id = 1249;
update public.workouts set zone_amount = 1200, recovery_amount = 0, longest_bout = 240, density = 1, hardness = 0.19999999999999998 where id = 1256;
update public.workouts set zone_amount = 240, recovery_amount = 1560, longest_bout = 240, density = 0.13333333333333333, hardness = 1 where id = 1304;
update public.workouts set zone_amount = 1200, recovery_amount = 0, longest_bout = 600, density = 1, hardness = 0.5 where id = 1314;
update public.workouts set zone_amount = 1260, recovery_amount = 0, longest_bout = 180, density = 1, hardness = 0.14285714285714285 where id = 1344;
update public.workouts set zone_amount = 1200, recovery_amount = 0, longest_bout = 240, density = 1, hardness = 0.19999999999999998 where id = 1354;
commit;
*/
