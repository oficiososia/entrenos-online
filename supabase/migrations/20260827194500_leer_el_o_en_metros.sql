-- ============================================================================
-- APLICADA 2026-08-27, POR DOS CAMINOS Y A PROPOSITO. Leelo antes de reusar
-- este fichero en otro entorno.
--
--  · Las 22 primeras filas se aplicaron con este SQL tal cual, por
--    `apply_migration` (nombre `leer_el_o_en_metros_1_de_6`).
--  · Las 106 restantes con `scripts/tmp-aplicar-o-en-metros.ts`, que RECALCULA
--    cada fila con el parser ya corregido (commit fe97de5) en vez de arrastrar
--    el JSON congelado de aqui. Motivo: son 135 KB y moverlo entero por la
--    herramienta de migraciones era caro y fragil — los apostrofos U+2019 se
--    corrompen al pasar por segun que tuberia. El script lleva tres guardas
--    duras: descripcion exacta, y que `zone_amount` y `pieces` NO se muevan.
--
-- VERIFICADO al terminar contra la tabla de valores esperados del final de este
-- mismo fichero: **0 filas con un recovery_amount distinto del esperado**, y 0
-- filas siguen en `recovery_amount = 0`. Las dos vias dan lo mismo, que era lo
-- que habia que comprobar.
--
-- PENDIENTE, y conviene no olvidarlo: `workout_blocks` NO se toco. 24 de los 32
-- bloques cambiaran su `progression_mechanic` / `hardness_span` la proxima vez
-- que se resincronicen (`syncBlockLadderMechanic`), y en los 10 de Z7 ese
-- `consolidacion -> densidad` es ARTEFACTO de medir la escalera con dos varas
-- —en ninguno de los 32 escribio el `o` en los diez peldanos—, no doctrina nueva.
-- ============================================================================

-- ============================================================================
-- ESTADO: **APLICADA** — lo dice la cabecera de arriba y lo confirma la base el
-- 2026-08-29: los ids 391, 561, 332 y 195 traen ya `recovery_amount` 600, 600,
-- 400 y 600, ninguno en 0. Aquí decía «NO APLICADA … a propósito», en
-- contradicción con las primeras líneas de este mismo fichero. La convención
-- que se cita —`PROPUESTA_NO_APLICADA_titulos_por_familia.sql`— sí sigue viva:
-- ese fichero existe, conserva su prefijo y sigue sin aplicar. Lee el fichero
-- entero igualmente antes de reusarlo en otro entorno.
-- ============================================================================
--
-- Generada por scripts/tmp-generar-migracion-o-en-metros.ts (re-ejecutable:
-- lee BD + parser y reescribe este fichero).
--
-- ## QUÉ ARREGLA
--
-- Él escribe el MISMO descanso de dos formas: `R':3' o 200Z1` — tres minutos,
-- o los doscientos metros de Z1 que se tarda en nadarlos. Su frase: «la
-- referencia es el ritmo de Z1, que es a lo que se descansa; pero como ya está
-- en metros, el descanso es el que es».
--
-- El parser se quedaba SIEMPRE con el lado izquierdo (segundos) y mandaba los
-- metros a una nota. Como el entreno va en METROS, la medida tiraba ese
-- descanso entero: 128 filas con el descanso escrito y recovery_amount = 0.
-- Determinista: en NINGUNA de ellas se leyó el lado en metros.
--
-- Arreglado en lib/workouts/parser.ts (`resolverEquivalencia`): con dos formas
-- escritas se queda la que está en la unidad del TRABAJO, y la otra sigue en la
-- nota del paso. Esta migración lleva ese arreglo a las filas YA GUARDADAS —
-- sin ella su `structure` conserva `duration_s` donde debe ir `distance_m`, y
-- el primer Guardar que las re-parsee las movería sin decir nada.
--
-- ## LO QUE CAMBIA, MEDIDO
--
--   · filas tocadas: 128
--   · recovery_amount: 0 en las 128, y pasa a ser > 0 en las 128
--   · zone_amount (el TRABAJO) cambia en 0 filas
--   · pieces cambia en 0 filas
--   · density cambia en 128 · hardness cambia en 10
--   · bloques con peldaños tocados: 32; de ellos cambian de
--     progression_mechanic o hardness_span: 24
--   block 115 (Z6, nivel 1): mecánica densidad → mixta · span 0.2000 → 0.3000
--   block 116 (Z6, nivel 2): mecánica densidad → mixta · span 0.2000 → 0.3000
--   block 117 (Z6, nivel 3): mecánica densidad → mixta · span 0.2000 → 0.3000
--   block 118 (Z6, nivel 4): mecánica densidad → densidad · span 0.0833 → 0.2083
--   block 119 (Z6, nivel 5): mecánica densidad → densidad · span 0.0833 → 0.2226
--   block 120 (Z6, nivel 6): mecánica densidad → densidad · span 0.0833 → 0.2226
--   block 121 (Z6, nivel 7): mecánica densidad → densidad · span 0.0889 → 0.2432
--   block 122 (Z6, nivel 8): mecánica densidad → densidad · span 0.0333 → 0.1976
--   block 123 (Z6, nivel 9): mecánica densidad → densidad · span 0.0455 → 0.2205
--   block 124 (Z6, nivel 10): mecánica densidad → densidad · span 0.0556 → 0.2306
--   block 195 (Z7, nivel 1): mecánica consolidacion → densidad · span 0.0833 → 0.0833
--   block 196 (Z7, nivel 2): mecánica consolidacion → densidad · span 0.0833 → 0.0833
--   block 197 (Z7, nivel 3): mecánica consolidacion → densidad · span 0.0417 → 0.0417
--   block 198 (Z7, nivel 4): mecánica consolidacion → densidad · span 0.0417 → 0.0417
--   block 199 (Z7, nivel 5): mecánica consolidacion → densidad · span 0.0417 → 0.0417
--   block 200 (Z7, nivel 6): mecánica consolidacion → densidad · span 0.0417 → 0.0417
--   block 201 (Z7, nivel 7): mecánica consolidacion → densidad · span 0.0952 → 0.0952
--   block 202 (Z7, nivel 8): mecánica consolidacion → densidad · span 0.0804 → 0.0804
--   block 203 (Z7, nivel 9): mecánica consolidacion → densidad · span 0.0694 → 0.0694
--   block 204 (Z7, nivel 10): mecánica consolidacion → densidad · span 0.0611 → 0.0611
--   block 255 (Z8, nivel 5): mecánica densidad → mixta · span 0.1667 → 0.1667
--   block 256 (Z8, nivel 6): mecánica densidad → mixta · span 0.1667 → 0.1667
--   block 257 (Z8, nivel 7): mecánica densidad → mixta · span 0.1875 → 0.1875
--   block 258 (Z8, nivel 8): mecánica densidad → mixta · span 0.1875 → 0.1875
--
--
-- ## EL AVISO QUE HAY QUE LEER ANTES DE APLICARLA: LAS DOS VARAS
--
-- En NINGUNO de los 32 bloques escribió la equivalencia `o` en TODOS los
-- peldaños. Contar el descanso solo donde él lo escribió en metros deja la
-- escalera medida con dos varas: unos peldaños con su descanso contado y
-- otros con el 0 de siempre. Medido peldaño a peldaño:
--   · escaleras que quedan ENTERAS con el descanso contado: 16 de 32
--   · escaleras que siguen mezclando: 16 de 32
--   block 115 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 116 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 117 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 118 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 119 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 120 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 121 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 122 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 123 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 124 (Z6): peldaños con descanso contado 9/10 → 10/10
--   block 195 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 196 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 197 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 198 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 199 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 200 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 201 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 202 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 203 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 204 (Z7): peldaños con descanso contado 0/10 → 8/10
--   block 209 (Z7): peldaños con descanso contado 1/10 → 2/10
--   block 210 (Z7): peldaños con descanso contado 1/10 → 2/10
--   block 211 (Z7): peldaños con descanso contado 1/10 → 6/10
--   block 212 (Z7): peldaños con descanso contado 1/10 → 6/10
--   block 213 (Z7): peldaños con descanso contado 1/10 → 6/10
--   block 214 (Z7): peldaños con descanso contado 1/10 → 6/10
--   block 255 (Z8): peldaños con descanso contado 8/10 → 10/10
--   block 256 (Z8): peldaños con descanso contado 8/10 → 10/10
--   block 257 (Z8): peldaños con descanso contado 8/10 → 10/10
--   block 258 (Z8): peldaños con descanso contado 8/10 → 10/10
--   block 259 (Z8): peldaños con descanso contado 6/10 → 10/10
--   block 260 (Z8): peldaños con descanso contado 6/10 → 10/10
--
-- Dónde ayuda y dónde estorba, en concreto:
--   · Bloques 115-124 (Z6) y 255-260 (Z8): los DEMÁS peldaños YA cuentan su
--     descanso; el peldaño con `o` era el único que decía 0 y desentonaba.
--     Ahí esto QUITA una vara doble que existe hoy — y se ve en el orden: la
--     ρ de Spearman contra SU orden sube en 10 escaleras y no baja en ninguna.
--   · Bloques 195-204 y 209-214 (Z7): los otros peldaños escriben el descanso
--     como salida (`c/2'`), que no se cuenta ni antes ni después. Ahí el
--     `consolidacion → densidad` de la lista de arriba sale de una serie de
--     densidad medio arreglada, no de doctrina nueva. La dureza de esas filas
--     NO se mueve (su densidad sigue sin ser fiable por los `c/`), solo la
--     ETIQUETA de mecánica del bloque.
--
-- ## LO QUE ESTA MIGRACIÓN NO TOCA
--
-- `workout_blocks`. Si se aplica, hay que resincronizar los bloques de arriba
-- con el camino de siempre (`syncBlockLadderMechanic` / el backfill de
-- scripts/verify-hardness-metrics.ts), que es quien sabe escribir esa tabla.
-- `structure_status` y `source` tampoco: siguen diciendo lo que decían.
--
-- Cada fila se comprueba por id + block_id + DESCRIPCIÓN EXACTA antes de
-- tocarla, y al final se vuelve a contar. Cualquier desajuste aborta entera.

do $$
declare
  v_count int;
begin
  -- Guarda 0 (global): siguen siendo exactamente 128 filas con la equivalencia.
  select count(*) into v_count from public.workouts
   where id in (5,15,20,25,30,35,40,45,47,55,65,70,75,80,85,90,95,97,105,115,120,125,130,135,140,145,147,155,165,170,175,180,185,190,195,197,205,207,214,218,219,226,232,238,244,250,256,259,268,270,277,281,282,289,295,301,307,313,319,322,332,334,342,347,348,355,356,362,363,369,370,376,377,384,391,395,406,408,417,423,424,432,433,440,441,448,449,456,457,465,473,478,489,491,500,506,507,509,515,516,517,523,524,531,532,539,540,548,556,561,572,574,583,589,590,592,598,599,600,606,607,614,615,622,623,631,639,644);
  if v_count <> 128 then
    raise exception 'ABORTA: se esperaban 128 filas, hay %', v_count;
  end if;

  -- id 391 · block 201 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 391 and block_id = 201 and description = '3x(1x100 c/4’;2x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 391 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 391;

  -- id 561 · block 123 · celda Z6 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 561 and block_id = 123 and description = '6x300 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 561 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1800,
    recovery_amount = 600,
    longest_bout = 300,
    pieces = 6,
    density = 0.75,
    continuity = 0.16666666666666666,
    hardness = 0.3416666666666666,
    metrics_computed_at = now()
   where id = 561;

  -- id 332 · block 201 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 332 and block_id = 201 and description = '2x(7x50 c/1’) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 332 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 700,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 14,
    density = 0.6363636363636364,
    continuity = 0.07142857142857142,
    hardness = 0.07142857142857142,
    metrics_computed_at = now()
   where id = 332;

  -- id 195 · block 198 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 195 and block_id = 198 and description = '3x(1x75 c/4’;2x50 c/1’30) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 195 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 9,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 195;

  -- id 623 · block 204 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 623 and block_id = 204 and description = '3x(2x100 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 623 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 900,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 18,
    density = 0.6,
    continuity = 0.1111111111111111,
    hardness = 0.1111111111111111,
    metrics_computed_at = now()
   where id = 623;

  -- id 256 · block 199 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 256 and block_id = 199 and description = '3x(2x75 c/4’;3x50 c/1’15) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 256 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 900,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 15,
    density = 0.6,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 256;

  -- id 509 · block 259 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 509 and block_id = 259 and description = '4x(50 c/40"+ 2x25/5"Z8)/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 509 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":50,"send_off_s":40},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 2400,
    longest_bout = 50,
    pieces = 12,
    density = 0.14285714285714285,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 509;

  -- id 322 · block 120 · celda Z6 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 322 and block_id = 120 and description = '4x250 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 322 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":250,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1000,
    recovery_amount = 400,
    longest_bout = 250,
    pieces = 4,
    density = 0.7142857142857143,
    continuity = 0.25,
    hardness = 0.38928571428571423,
    metrics_computed_at = now()
   where id = 322;

  -- id 491 · block 259 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 491 and block_id = 259 and description = '4x(4x25/5"Z8)/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 491 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 2400,
    longest_bout = 25,
    pieces = 16,
    density = 0.14285714285714285,
    continuity = 0.0625,
    hardness = 0.0625,
    metrics_computed_at = now()
   where id = 491;

  -- id 282 · block 200 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 282 and block_id = 200 and description = '2x(4x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 282 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 8,
    density = 0.6,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 282;

  -- id 347 · block 211 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 347 and block_id = 211 and description = '2x(2x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 347 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 4,
    density = 0.42857142857142855,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 347;

  -- id 408 · block 258 · celda Z8 · recovery_amount 0 -> 2000
  select count(*) into v_count from public.workouts
   where id = 408 and block_id = 258 and description = '4x(4x25/5"Z8)/10’ o 500Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 408 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":500,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 2000,
    longest_bout = 25,
    pieces = 16,
    density = 0.16666666666666666,
    continuity = 0.0625,
    hardness = 0.0625,
    metrics_computed_at = now()
   where id = 408;

  -- id 140 · block 197 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 140 and block_id = 197 and description = '3x(1x75 c/4’;1x50 c/1’30) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 140 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 375,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 6,
    density = 0.38461538461538464,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 140;

  -- id 80 · block 196 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 80 and block_id = 196 and description = '2x(1x75 c/5’;1x75 c/2’30; 2x25/5")R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 80 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":150}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 8,
    density = 0.5,
    continuity = 0.1875,
    hardness = 0.18749999999999997,
    metrics_computed_at = now()
   where id = 80;

  -- id 507 · block 203 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 507 and block_id = 203 and description = '2x(6x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 507 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 900,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 12,
    density = 0.6923076923076923,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 507;

  -- id 432 · block 212 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 432 and block_id = 212 and description = '2x(1x100 c/4’;2x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 432 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 432;

  -- id 424 · block 202 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 424 and block_id = 202 and description = '2x(5x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 424 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":5,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 10,
    density = 0.6521739130434783,
    continuity = 0.1,
    hardness = 0.09999999999999999,
    metrics_computed_at = now()
   where id = 424;

  -- id 478 · block 122 · celda Z6 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 478 and block_id = 122 and description = '6x250 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 478 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":250,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1500,
    recovery_amount = 600,
    longest_bout = 250,
    pieces = 6,
    density = 0.7142857142857143,
    continuity = 0.16666666666666666,
    hardness = 0.33095238095238094,
    metrics_computed_at = now()
   where id = 478;

  -- id 423 · block 212 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 423 and block_id = 212 and description = '2x(2x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 423 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 4,
    density = 0.42857142857142855,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 423;

  -- id 465 · block 202 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 465 and block_id = 202 and description = '3x(2x100 c/4’;1x50 c/1’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 465 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 465;

  -- id 105 · block 197 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 105 and block_id = 197 and description = '2x(4x50 c/1’30) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 105 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 8,
    density = 0.5,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 105;

  -- id 515 · block 213 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 515 and block_id = 213 and description = '2x(1x100 c/4’;3x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 515 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 8,
    density = 0.5555555555555556,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 515;

  -- id 348 · block 201 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 348 and block_id = 201 and description = '2x(4x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 348 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 8,
    density = 0.6,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 348;

  -- id 219 · block 199 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 219 and block_id = 199 and description = '2x(4x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 219 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 8,
    density = 0.6,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 219;

  -- id 556 · block 203 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 556 and block_id = 203 and description = '3x(2x100 c/4’;1x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 556 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 825,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5789473684210527,
    continuity = 0.12121212121212122,
    hardness = 0.1212121212121212,
    metrics_computed_at = now()
   where id = 556;

  -- id 572 · block 204 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 572 and block_id = 204 and description = '2x(10x50 c/1’) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 572 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":10,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1000,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 20,
    density = 0.7142857142857143,
    continuity = 0.05,
    hardness = 0.049999999999999996,
    metrics_computed_at = now()
   where id = 572;

  -- id 145 · block 197 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 145 and block_id = 197 and description = '3x(1x75 c/4’;2x50 c/1’30) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 145 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 9,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 145;

  -- id 440 · block 212 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 440 and block_id = 212 and description = '2x(1x100 c/4’;1x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 440 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 4,
    density = 0.4666666666666667,
    continuity = 0.2857142857142857,
    hardness = 0.2857142857142857,
    metrics_computed_at = now()
   where id = 440;

  -- id 631 · block 204 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 631 and block_id = 204 and description = '3x(2x100 c/4’;2x50 c/1’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 631 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 900,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.6,
    continuity = 0.1111111111111111,
    hardness = 0.1111111111111111,
    metrics_computed_at = now()
   where id = 631;

  -- id 205 · block 199 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 205 and block_id = 199 and description = '2x(6x50 c/1’15) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 205 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 12,
    density = 0.6,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 205;

  -- id 97 · block 116 · celda Z6 · recovery_amount 0 -> 300
  select count(*) into v_count from public.workouts
   where id = 97 and block_id = 116 and description = '3x200 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 97 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 300,
    longest_bout = 200,
    pieces = 3,
    density = 0.6666666666666666,
    continuity = 0.3333333333333333,
    hardness = 0.4333333333333333,
    metrics_computed_at = now()
   where id = 97;

  -- id 334 · block 257 · celda Z8 · recovery_amount 0 -> 2000
  select count(*) into v_count from public.workouts
   where id = 334 and block_id = 257 and description = '4x(4x25/5"Z8)/10’ o 500Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 334 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":500,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 2000,
    longest_bout = 25,
    pieces = 16,
    density = 0.16666666666666666,
    continuity = 0.0625,
    hardness = 0.0625,
    metrics_computed_at = now()
   where id = 334;

  -- id 417 · block 258 · celda Z8 · recovery_amount 0 -> 2000
  select count(*) into v_count from public.workouts
   where id = 417 and block_id = 258 and description = '4x(5x25/5"Z8)/10’ o 500Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 417 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":5,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":500,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 2000,
    longest_bout = 25,
    pieces = 20,
    density = 0.2,
    continuity = 0.05,
    hardness = 0.049999999999999996,
    metrics_computed_at = now()
   where id = 417;

  -- id 85 · block 196 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 85 and block_id = 196 and description = '2x(1x75 c/5’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 85 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 10,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 85;

  -- id 165 · block 198 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 165 and block_id = 198 and description = '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 165 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":105}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 165;

  -- id 583 · block 260 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 583 and block_id = 260 and description = '4x(6x25/5"Z8)/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 583 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 2400,
    longest_bout = 25,
    pieces = 24,
    density = 0.2,
    continuity = 0.041666666666666664,
    hardness = 0.041666666666666664,
    metrics_computed_at = now()
   where id = 583;

  -- id 65 · block 196 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 65 and block_id = 196 and description = '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 65 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":105}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 65;

  -- id 47 · block 115 · celda Z6 · recovery_amount 0 -> 300
  select count(*) into v_count from public.workouts
   where id = 47 and block_id = 115 and description = '3x200 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 47 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 300,
    longest_bout = 200,
    pieces = 3,
    density = 0.6666666666666666,
    continuity = 0.3333333333333333,
    hardness = 0.4333333333333333,
    metrics_computed_at = now()
   where id = 47;

  -- id 20 · block 195 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 20 and block_id = 195 and description = '2x(1x75 c/5’;2x50 c/2’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 20 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 20;

  -- id 55 · block 196 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 55 and block_id = 196 and description = '2x(3x50 c/2’ ) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 55 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 6,
    density = 0.42857142857142855,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 55;

  -- id 125 · block 197 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 125 and block_id = 197 and description = '2x(1x75 c/4’;2x50 c/1’30) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 125 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 125;

  -- id 115 · block 197 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 115 and block_id = 197 and description = '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 115 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":105}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 115;

  -- id 175 · block 198 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 175 and block_id = 198 and description = '2x(1x75 c/4’;2x50 c/1’30) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 175 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 175;

  -- id 147 · block 117 · celda Z6 · recovery_amount 0 -> 300
  select count(*) into v_count from public.workouts
   where id = 147 and block_id = 117 and description = '3x200 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 147 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 300,
    longest_bout = 200,
    pieces = 3,
    density = 0.6666666666666666,
    continuity = 0.3333333333333333,
    hardness = 0.4333333333333333,
    metrics_computed_at = now()
   where id = 147;

  -- id 197 · block 118 · celda Z6 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 197 and block_id = 118 and description = '4x200 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 197 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 800,
    recovery_amount = 400,
    longest_bout = 200,
    pieces = 4,
    density = 0.6666666666666666,
    continuity = 0.25,
    hardness = 0.375,
    metrics_computed_at = now()
   where id = 197;

  -- id 35 · block 195 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 35 and block_id = 195 and description = '2x(2x75 c/5’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 35 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 12,
    density = 0.5555555555555556,
    continuity = 0.15,
    hardness = 0.15,
    metrics_computed_at = now()
   where id = 35;

  -- id 319 · block 200 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 319 and block_id = 200 and description = '3x(1x75 c/4’;3x50 c/1’15) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 319 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 675,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 12,
    density = 0.5294117647058824,
    continuity = 0.1111111111111111,
    hardness = 0.1111111111111111,
    metrics_computed_at = now()
   where id = 319;

  -- id 363 · block 201 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 363 and block_id = 201 and description = '3x(1x100 c/4’;2x50 c/1’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 363 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 363;

  -- id 232 · block 199 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 232 and block_id = 199 and description = '3x(1x75 c/4’;2x50 c/1’15) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 232 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 9,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 232;

  -- id 268 · block 200 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 268 and block_id = 200 and description = '2x(6x50 c/1’15) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 268 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 12,
    density = 0.6,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 268;

  -- id 295 · block 200 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 295 and block_id = 200 and description = '3x(1x75 c/4’;2x50 c/1’15) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 295 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 9,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 295;

  -- id 218 · block 209 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 218 and block_id = 209 and description = '2x(2x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 218 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 4,
    density = 0.42857142857142855,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 218;

  -- id 226 · block 199 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 226 and block_id = 199 and description = '3x(1x75 c/4’;2x50 c/1’15)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 226 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 9,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 226;

  -- id 592 · block 260 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 592 and block_id = 260 and description = '4x(50 c/40"+ 2x25/5"Z8)/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 592 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":50,"send_off_s":40},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 2400,
    longest_bout = 50,
    pieces = 12,
    density = 0.14285714285714285,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 592;

  -- id 45 · block 195 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 45 and block_id = 195 and description = '2x(1x75 c/5’;2x50 c/2’ ) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 45 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 45;

  -- id 185 · block 198 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 185 and block_id = 198 and description = '2x(1x75 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 185 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 10,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 185;

  -- id 259 · block 119 · celda Z6 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 259 and block_id = 119 and description = '4x250 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 259 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":250,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1000,
    recovery_amount = 400,
    longest_bout = 250,
    pieces = 4,
    density = 0.7142857142857143,
    continuity = 0.25,
    hardness = 0.38928571428571423,
    metrics_computed_at = now()
   where id = 259;

  -- id 214 · block 255 · celda Z8 · recovery_amount 0 -> 1600
  select count(*) into v_count from public.workouts
   where id = 214 and block_id = 255 and description = '4x(4x25/5"Z8)/10’ o 400Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 214 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":400,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 1600,
    longest_bout = 25,
    pieces = 16,
    density = 0.2,
    continuity = 0.0625,
    hardness = 0.0625,
    metrics_computed_at = now()
   where id = 214;

  -- id 120 · block 197 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 120 and block_id = 197 and description = '2x(1x75 c/4’;2x50 c/1’30)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 120 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 120;

  -- id 301 · block 200 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 301 and block_id = 200 and description = '3x(1x75 c/4’;1x75 c/2’;2x25/5")R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 301 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 12,
    density = 0.5,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 301;

  -- id 207 · block 255 · celda Z8 · recovery_amount 0 -> 1600
  select count(*) into v_count from public.workouts
   where id = 207 and block_id = 255 and description = '4x(3x25/5"Z8)/10’ o 400Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 207 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":400,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 1600,
    longest_bout = 25,
    pieces = 12,
    density = 0.15789473684210525,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 207;

  -- id 281 · block 210 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 281 and block_id = 210 and description = '2x(2x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 281 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 4,
    density = 0.42857142857142855,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 281;

  -- id 15 · block 195 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 15 and block_id = 195 and description = '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 15 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":105}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 15;

  -- id 130 · block 197 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 130 and block_id = 197 and description = '2x(1x75 c/4’; 2x25/5")R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 130 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 250,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.38461538461538464,
    continuity = 0.3,
    hardness = 0.3,
    metrics_computed_at = now()
   where id = 130;

  -- id 75 · block 196 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 75 and block_id = 196 and description = '2x(1x75 c/5’;2x50 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 75 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 75;

  -- id 70 · block 196 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 70 and block_id = 196 and description = '2x(1x75 c/5’;2x50 c/2’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 70 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 70;

  -- id 170 · block 198 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 170 and block_id = 198 and description = '2x(1x75 c/4’;2x50 c/1’30)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 170 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 170;

  -- id 606 · block 214 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 606 and block_id = 214 and description = '2x(1x100 c/4’;2x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 606 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5555555555555556,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 606;

  -- id 95 · block 196 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 95 and block_id = 196 and description = '2x(1x75 c/5’;2x50 c/2’ ) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 95 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 95;

  -- id 250 · block 199 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 250 and block_id = 199 and description = '3x(2x75 c/4’;2x50 c/1’15) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 250 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 12,
    density = 0.5555555555555556,
    continuity = 0.1,
    hardness = 0.09999999999999999,
    metrics_computed_at = now()
   where id = 250;

  -- id 40 · block 195 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 40 and block_id = 195 and description = '3x(1x75 c/5’;1x50 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 40 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 375,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 6,
    density = 0.38461538461538464,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 40;

  -- id 517 · block 259 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 517 and block_id = 259 and description = '4x(2x25/5"+50c/40"+2x25/5")/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 517 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"interval","distance_m":50,"send_off_s":40},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 2400,
    longest_bout = 50,
    pieces = 20,
    density = 0.2,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 517;

  -- id 489 · block 203 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 489 and block_id = 203 and description = '2x(9x50 c/1’) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 489 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":9,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 900,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 18,
    density = 0.6923076923076923,
    continuity = 0.05555555555555555,
    hardness = 0.05555555555555555,
    metrics_computed_at = now()
   where id = 489;

  -- id 500 · block 259 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 500 and block_id = 259 and description = '4x(6x25/5"Z8)/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 500 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 2400,
    longest_bout = 25,
    pieces = 24,
    density = 0.2,
    continuity = 0.041666666666666664,
    hardness = 0.041666666666666664,
    metrics_computed_at = now()
   where id = 500;

  -- id 180 · block 198 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 180 and block_id = 198 and description = '2x(1x75 c/4’;1x75 c/2’30; 2x25/5")R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 180 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":150}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 8,
    density = 0.5,
    continuity = 0.1875,
    hardness = 0.18749999999999997,
    metrics_computed_at = now()
   where id = 180;

  -- id 244 · block 199 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 244 and block_id = 199 and description = '3x(2x75 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 244 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 18,
    density = 0.5555555555555556,
    continuity = 0.1,
    hardness = 0.09999999999999999,
    metrics_computed_at = now()
   where id = 244;

  -- id 30 · block 195 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 30 and block_id = 195 and description = '2x(2x75 c/5’; 2x25/5")R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 30 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 8,
    density = 0.5,
    continuity = 0.1875,
    hardness = 0.18749999999999997,
    metrics_computed_at = now()
   where id = 30;

  -- id 270 · block 256 · celda Z8 · recovery_amount 0 -> 1600
  select count(*) into v_count from public.workouts
   where id = 270 and block_id = 256 and description = '4x(3x25/5"Z8)/10’ o 400Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 270 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":400,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 1600,
    longest_bout = 25,
    pieces = 12,
    density = 0.15789473684210525,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 270;

  -- id 448 · block 212 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 448 and block_id = 212 and description = '2x(1x100 c/4’;1x75 c/2’;1x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 448 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.2222222222222222,
    hardness = 0.2222222222222222,
    metrics_computed_at = now()
   where id = 448;

  -- id 370 · block 201 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 370 and block_id = 201 and description = '3x(1x100 c/4’;1x75 c/2’;2x25/5")R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 370 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 675,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.5294117647058824,
    continuity = 0.14814814814814814,
    hardness = 0.14814814814814814,
    metrics_computed_at = now()
   where id = 370;

  -- id 456 · block 212 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 456 and block_id = 212 and description = '2x(1x100 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 456 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 10,
    density = 0.5,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 456;

  -- id 406 · block 202 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 406 and block_id = 202 and description = '2x(8x50 c/1’) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 406 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":8,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 800,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 16,
    density = 0.6666666666666666,
    continuity = 0.0625,
    hardness = 0.0625,
    metrics_computed_at = now()
   where id = 406;

  -- id 622 · block 214 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 622 and block_id = 214 and description = '2x(1x100 c/4’;6x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 622 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 14,
    density = 0.5555555555555556,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 622;

  -- id 516 · block 203 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 516 and block_id = 203 and description = '3x(1x100 c/4’;3x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 516 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 516;

  -- id 523 · block 213 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 523 and block_id = 213 and description = '2x(1x100 c/4’;2x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 523 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5555555555555556,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 523;

  -- id 155 · block 198 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 155 and block_id = 198 and description = '2x(4x50 c/1’30) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 155 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 8,
    density = 0.5,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 155;

  -- id 441 · block 202 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 441 and block_id = 202 and description = '3x(1x100 c/4’;2x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 441 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 441;

  -- id 607 · block 204 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 607 and block_id = 204 and description = '3x(1x100 c/4’;3x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 607 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 975,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.6190476190476191,
    continuity = 0.10256410256410256,
    hardness = 0.10256410256410256,
    metrics_computed_at = now()
   where id = 607;

  -- id 356 · block 201 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 356 and block_id = 201 and description = '3x(1x100 c/4’;2x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 356 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 356;

  -- id 135 · block 197 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 135 and block_id = 197 and description = '2x(1x75 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 135 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 10,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 135;

  -- id 524 · block 203 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 524 and block_id = 203 and description = '3x(1x100 c/4’;2x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 524 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 524;

  -- id 599 · block 204 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 599 and block_id = 204 and description = '3x(1x100 c/4’;4x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 599 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 900,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 15,
    density = 0.6,
    continuity = 0.1111111111111111,
    hardness = 0.1111111111111111,
    metrics_computed_at = now()
   where id = 599;

  -- id 355 · block 211 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 355 and block_id = 211 and description = '2x(1x100 c/4’;2x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 355 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 355;

  -- id 377 · block 201 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 377 and block_id = 201 and description = '3x(1x100 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 377 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 15,
    density = 0.5,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 377;

  -- id 540 · block 203 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 540 and block_id = 203 and description = '3x(2x100 c/4’;2x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 540 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 540;

  -- id 598 · block 214 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 598 and block_id = 214 and description = '2x(1x100 c/4’;3x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 598 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 8,
    density = 0.5555555555555556,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 598;

  -- id 457 · block 202 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 457 and block_id = 202 and description = '3x(2x100 c/4’;2x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 457 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 457;

  -- id 473 · block 202 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 473 and block_id = 202 and description = '3x(2x100 c/4’;1x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 473 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 825,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5789473684210527,
    continuity = 0.12121212121212122,
    hardness = 0.1212121212121212,
    metrics_computed_at = now()
   where id = 473;

  -- id 532 · block 203 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 532 and block_id = 203 and description = '3x(1x100 c/4’;1x75 c/2’;2x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 532 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 825,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.5789473684210527,
    continuity = 0.12121212121212122,
    hardness = 0.1212121212121212,
    metrics_computed_at = now()
   where id = 532;

  -- id 369 · block 211 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 369 and block_id = 211 and description = '2x(1x100 c/4’;1x75 c/2’;1x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 369 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.2222222222222222,
    hardness = 0.2222222222222222,
    metrics_computed_at = now()
   where id = 369;

  -- id 639 · block 204 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 639 and block_id = 204 and description = '3x(2x100 c/4’;2x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 639 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1050,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.6363636363636364,
    continuity = 0.09523809523809523,
    hardness = 0.09523809523809522,
    metrics_computed_at = now()
   where id = 639;

  -- id 395 · block 121 · celda Z6 · recovery_amount 0 -> 500
  select count(*) into v_count from public.workouts
   where id = 395 and block_id = 121 and description = '5x250 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 395 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":5,"children":[{"type":"interval","distance_m":250,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1250,
    recovery_amount = 500,
    longest_bout = 250,
    pieces = 5,
    density = 0.7142857142857143,
    continuity = 0.2,
    hardness = 0.35428571428571426,
    metrics_computed_at = now()
   where id = 395;

  -- id 548 · block 203 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 548 and block_id = 203 and description = '3x(2x100 c/4’;1x50 c/1’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 548 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 548;

  -- id 590 · block 204 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 590 and block_id = 204 and description = '2x(6x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 590 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 900,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 12,
    density = 0.6923076923076923,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 590;

  -- id 589 · block 214 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 589 and block_id = 214 and description = '2x(3x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 589 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 589;

  -- id 384 · block 201 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 384 and block_id = 201 and description = '3x(1x100 c/4’;2x50 c/1’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 384 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 9,
    density = 0.5,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 384;

  -- id 506 · block 213 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 506 and block_id = 213 and description = '2x(3x75 Z7 r’:1’30") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 506 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":75,"target":{"zone":"Z7"}},{"type":"rest","duration_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 506;

  -- id 539 · block 213 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 539 and block_id = 213 and description = '2x(1x100 c/4’;6x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 539 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 14,
    density = 0.5555555555555556,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 539;

  -- id 644 · block 124 · celda Z6 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 644 and block_id = 124 and description = '6x300 Z6  r’=2’30 o 100 Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 644 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z6"}},{"type":"rest","distance_m":100,"target":{"zone":"Z1"}}],"note":"o 2''30"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 1800,
    recovery_amount = 600,
    longest_bout = 300,
    pieces = 6,
    density = 0.75,
    continuity = 0.16666666666666666,
    hardness = 0.3416666666666666,
    metrics_computed_at = now()
   where id = 644;

  -- id 5 · block 195 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 5 and block_id = 195 and description = '2x(3x50 c/2’ ) R’;3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 5 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 300,
    recovery_amount = 400,
    longest_bout = 50,
    pieces = 6,
    density = 0.42857142857142855,
    continuity = 0.16666666666666666,
    hardness = 0.16666666666666666,
    metrics_computed_at = now()
   where id = 5;

  -- id 25 · block 195 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 25 and block_id = 195 and description = '2x(1x75 c/5’;2x50 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 25 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 75,
    pieces = 6,
    density = 0.4666666666666667,
    continuity = 0.21428571428571427,
    hardness = 0.2142857142857143,
    metrics_computed_at = now()
   where id = 25;

  -- id 90 · block 196 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 90 and block_id = 196 and description = '3x(1x75 c/5’;1x50 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 90 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":300}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 375,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 6,
    density = 0.38461538461538464,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 90;

  -- id 190 · block 198 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 190 and block_id = 198 and description = '3x(1x75 c/4’;1x50 c/1’30) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 190 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":90}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 375,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 6,
    density = 0.38461538461538464,
    continuity = 0.2,
    hardness = 0.19999999999999998,
    metrics_computed_at = now()
   where id = 190;

  -- id 238 · block 199 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 238 and block_id = 199 and description = '3x(1x75 c/4’;1x75 c/2’;2x25/5")R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 238 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 12,
    density = 0.5,
    continuity = 0.125,
    hardness = 0.125,
    metrics_computed_at = now()
   where id = 238;

  -- id 362 · block 211 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 362 and block_id = 211 and description = '2x(1x100 c/4’;1x75 c/2’) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 362 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 350,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 4,
    density = 0.4666666666666667,
    continuity = 0.2857142857142857,
    hardness = 0.2857142857142857,
    metrics_computed_at = now()
   where id = 362;

  -- id 289 · block 200 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 289 and block_id = 200 and description = '3x(1x75 c/4’;2x50 c/1’15)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 289 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 9,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 289;

  -- id 307 · block 200 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 307 and block_id = 200 and description = '3x(1x75 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 307 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 15,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 307;

  -- id 433 · block 202 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 433 and block_id = 202 and description = '3x(1x100 c/4’;3x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 433 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 750,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.5555555555555556,
    continuity = 0.13333333333333333,
    hardness = 0.13333333333333333,
    metrics_computed_at = now()
   where id = 433;

  -- id 313 · block 200 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 313 and block_id = 200 and description = '3x(1x75 c/4’;2x50 c/1’15) R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 313 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":240}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":75}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 525,
    recovery_amount = 600,
    longest_bout = 75,
    pieces = 9,
    density = 0.4666666666666667,
    continuity = 0.14285714285714285,
    hardness = 0.14285714285714285,
    metrics_computed_at = now()
   where id = 313;

  -- id 376 · block 211 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 376 and block_id = 211 and description = '2x(1x100 c/4’;4x25/5") R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 376 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 10,
    density = 0.5,
    continuity = 0.25,
    hardness = 0.25,
    metrics_computed_at = now()
   where id = 376;

  -- id 600 · block 260 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 600 and block_id = 260 and description = '4x(2x25/5"+50c/40"+2x25/5")/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 600 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"interval","distance_m":50,"send_off_s":40},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":25},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 600,
    recovery_amount = 2400,
    longest_bout = 50,
    pieces = 20,
    density = 0.2,
    continuity = 0.08333333333333333,
    hardness = 0.08333333333333333,
    metrics_computed_at = now()
   where id = 600;

  -- id 277 · block 256 · celda Z8 · recovery_amount 0 -> 1600
  select count(*) into v_count from public.workouts
   where id = 277 and block_id = 256 and description = '4x(4x25/5"Z8)/10’ o 400Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 277 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":400,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 1600,
    longest_bout = 25,
    pieces = 16,
    density = 0.2,
    continuity = 0.0625,
    hardness = 0.0625,
    metrics_computed_at = now()
   where id = 277;

  -- id 342 · block 257 · celda Z8 · recovery_amount 0 -> 2000
  select count(*) into v_count from public.workouts
   where id = 342 and block_id = 257 and description = '4x(5x25/5"Z8)/10’ o 500Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 342 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":5,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":500,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 500,
    recovery_amount = 2000,
    longest_bout = 25,
    pieces = 20,
    density = 0.2,
    continuity = 0.05,
    hardness = 0.049999999999999996,
    metrics_computed_at = now()
   where id = 342;

  -- id 574 · block 260 · celda Z8 · recovery_amount 0 -> 2400
  select count(*) into v_count from public.workouts
   where id = 574 and block_id = 260 and description = '4x(4x25/5"Z8)/10’ o 600Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 574 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":4,"children":[{"type":"repeat","reps":4,"children":[{"type":"interval","distance_m":25,"target":{"zone":"Z8"}},{"type":"rest","duration_s":5}]},{"type":"rest","distance_m":600,"target":{"zone":"Z1"}}],"note":"o 10''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 400,
    recovery_amount = 2400,
    longest_bout = 25,
    pieces = 16,
    density = 0.14285714285714285,
    continuity = 0.0625,
    hardness = 0.0625,
    metrics_computed_at = now()
   where id = 574;

  -- id 449 · block 202 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 449 and block_id = 202 and description = '3x(1x100 c/4’;1x75 c/2’;2x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 449 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 825,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.5789473684210527,
    continuity = 0.12121212121212122,
    hardness = 0.1212121212121212,
    metrics_computed_at = now()
   where id = 449;

  -- id 531 · block 213 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 531 and block_id = 213 and description = '2x(1x100 c/4’;1x75 c/2’;1x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 531 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.2222222222222222,
    hardness = 0.2222222222222222,
    metrics_computed_at = now()
   where id = 531;

  -- id 615 · block 204 · celda Z7 · recovery_amount 0 -> 600
  select count(*) into v_count from public.workouts
   where id = 615 and block_id = 204 and description = '3x(1x100 c/4’;1x75 c/2’;1x50 c/1’;1x100 c/2’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 615 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":120}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 975,
    recovery_amount = 600,
    longest_bout = 100,
    pieces = 12,
    density = 0.6190476190476191,
    continuity = 0.10256410256410256,
    hardness = 0.10256410256410256,
    metrics_computed_at = now()
   where id = 615;

  -- id 614 · block 214 · celda Z7 · recovery_amount 0 -> 400
  select count(*) into v_count from public.workouts
   where id = 614 and block_id = 214 and description = '2x(1x100 c/4’;1x75 c/2’;1x50 c/1’)R’:3’ o 200Z1';
  if v_count <> 1 then
    raise exception 'ABORTA: workout 614 no está o su descripción cambió';
  end if;
  update public.workouts set
    structure = '{"version":1,"steps":[{"type":"repeat","reps":2,"children":[{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":100,"send_off_s":240}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":75,"send_off_s":120}]},{"type":"repeat","reps":1,"children":[{"type":"interval","distance_m":50,"send_off_s":60}]},{"type":"rest","distance_m":200,"target":{"zone":"Z1"}}],"note":"o 3''"}]}'::jsonb,
    measure_unit = 'm',
    zone_amount = 450,
    recovery_amount = 400,
    longest_bout = 100,
    pieces = 6,
    density = 0.5294117647058824,
    continuity = 0.2222222222222222,
    hardness = 0.2222222222222222,
    metrics_computed_at = now()
   where id = 614;

  -- Verificación final: ninguna de las filas tocadas puede quedar con
  -- recovery_amount = 0 ni nulo — es justo el defecto que esto cierra.
  select count(*) into v_count from public.workouts
   where id in (5,15,20,25,30,35,40,45,47,55,65,70,75,80,85,90,95,97,105,115,120,125,130,135,140,145,147,155,165,170,175,180,185,190,195,197,205,207,214,218,219,226,232,238,244,250,256,259,268,270,277,281,282,289,295,301,307,313,319,322,332,334,342,347,348,355,356,362,363,369,370,376,377,384,391,395,406,408,417,423,424,432,433,440,441,448,449,456,457,465,473,478,489,491,500,506,507,509,515,516,517,523,524,531,532,539,540,548,556,561,572,574,583,589,590,592,598,599,600,606,607,614,615,622,623,631,639,644)
     and coalesce(recovery_amount, 0) = 0;
  if v_count <> 0 then
    raise exception 'ABORTA: % filas siguen con recovery_amount 0 tras el update', v_count;
  end if;

  -- Y cada fila tiene que quedar con EXACTAMENTE el descanso esperado
  -- (los metros que él escribió), no con uno cualquiera.
  select count(*) into v_count
    from public.workouts w
    join (values
      (5, 400::numeric),
      (15, 400::numeric),
      (20, 400::numeric),
      (25, 400::numeric),
      (30, 400::numeric),
      (35, 400::numeric),
      (40, 600::numeric),
      (45, 400::numeric),
      (47, 300::numeric),
      (55, 400::numeric),
      (65, 400::numeric),
      (70, 400::numeric),
      (75, 400::numeric),
      (80, 400::numeric),
      (85, 400::numeric),
      (90, 600::numeric),
      (95, 400::numeric),
      (97, 300::numeric),
      (105, 400::numeric),
      (115, 400::numeric),
      (120, 400::numeric),
      (125, 400::numeric),
      (130, 400::numeric),
      (135, 400::numeric),
      (140, 600::numeric),
      (145, 600::numeric),
      (147, 300::numeric),
      (155, 400::numeric),
      (165, 400::numeric),
      (170, 400::numeric),
      (175, 400::numeric),
      (180, 400::numeric),
      (185, 400::numeric),
      (190, 600::numeric),
      (195, 600::numeric),
      (197, 400::numeric),
      (205, 400::numeric),
      (207, 1600::numeric),
      (214, 1600::numeric),
      (218, 400::numeric),
      (219, 400::numeric),
      (226, 600::numeric),
      (232, 600::numeric),
      (238, 600::numeric),
      (244, 600::numeric),
      (250, 600::numeric),
      (256, 600::numeric),
      (259, 400::numeric),
      (268, 400::numeric),
      (270, 1600::numeric),
      (277, 1600::numeric),
      (281, 400::numeric),
      (282, 400::numeric),
      (289, 600::numeric),
      (295, 600::numeric),
      (301, 600::numeric),
      (307, 600::numeric),
      (313, 600::numeric),
      (319, 600::numeric),
      (322, 400::numeric),
      (332, 400::numeric),
      (334, 2000::numeric),
      (342, 2000::numeric),
      (347, 400::numeric),
      (348, 400::numeric),
      (355, 400::numeric),
      (356, 600::numeric),
      (362, 400::numeric),
      (363, 600::numeric),
      (369, 400::numeric),
      (370, 600::numeric),
      (376, 400::numeric),
      (377, 600::numeric),
      (384, 600::numeric),
      (391, 600::numeric),
      (395, 500::numeric),
      (406, 400::numeric),
      (408, 2000::numeric),
      (417, 2000::numeric),
      (423, 400::numeric),
      (424, 400::numeric),
      (432, 400::numeric),
      (433, 600::numeric),
      (440, 400::numeric),
      (441, 600::numeric),
      (448, 400::numeric),
      (449, 600::numeric),
      (456, 400::numeric),
      (457, 600::numeric),
      (465, 600::numeric),
      (473, 600::numeric),
      (478, 600::numeric),
      (489, 400::numeric),
      (491, 2400::numeric),
      (500, 2400::numeric),
      (506, 400::numeric),
      (507, 400::numeric),
      (509, 2400::numeric),
      (515, 400::numeric),
      (516, 600::numeric),
      (517, 2400::numeric),
      (523, 400::numeric),
      (524, 600::numeric),
      (531, 400::numeric),
      (532, 600::numeric),
      (539, 400::numeric),
      (540, 600::numeric),
      (548, 600::numeric),
      (556, 600::numeric),
      (561, 600::numeric),
      (572, 400::numeric),
      (574, 2400::numeric),
      (583, 2400::numeric),
      (589, 400::numeric),
      (590, 400::numeric),
      (592, 2400::numeric),
      (598, 400::numeric),
      (599, 600::numeric),
      (600, 2400::numeric),
      (606, 400::numeric),
      (607, 600::numeric),
      (614, 400::numeric),
      (615, 600::numeric),
      (622, 400::numeric),
      (623, 600::numeric),
      (631, 600::numeric),
      (639, 600::numeric),
      (644, 600::numeric)
    ) as esperado(id, ra) on esperado.id = w.id
   where w.recovery_amount is distinct from esperado.ra;
  if v_count <> 0 then
    raise exception 'ABORTA: % filas con un recovery_amount distinto del esperado', v_count;
  end if;
end $$;
