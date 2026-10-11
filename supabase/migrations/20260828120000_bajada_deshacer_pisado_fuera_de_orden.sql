-- ===========================================================================
-- LAS 10 FILAS DE PUERTO, DEVUELTAS AL VALOR QUE SU PROPIA DOCTRINA PIDE
--
-- Deshace un PISADO FUERA DE ORDEN entre dos migraciones que tocan las mismas
-- columnas. No es "cambiar los datos para que encajen con el codigo": es
-- restaurar exactamente lo que la migracion del reparto de la rampa
-- (20260824183458) ya habia escrito, y que 20260827153607 borro al aplicarse
-- DESPUES con valores calculados ANTES.
--
-- La propia 20260824183458 lo dejo avisado por escrito, en su §0:
--
--     "OJO: hay OTRA propuesta sin aplicar sobre las mismas columnas
--      (PROPUESTA_NO_APLICADA_dureza_trabajo_fuera_de_zona.sql, 2026-08-22, el
--      tercer cubo). Diez filas salen en las dos. Si se aplican las dos, la
--      buena es el backfill completo; aplicar estos `update` a mano DESPUES de
--      aquellos deja los valores correctos, pero al reves no."
--
-- Se aplicaron al reves. Estas son esas diez filas.
-- ===========================================================================
--
-- ---------------------------------------------------------------------------
-- §1  La prueba de que 240/300 es un fosil, no el valor bueno
-- ---------------------------------------------------------------------------
-- Su fila 813 es `8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;`
-- en una celda de ciclismo Z6. Lo persistido dice `recovery_amount = 240`.
-- Doscientos cuarenta segundos son EXACTAMENTE los cuatro minutos de la rampa
-- `4’ prog PZ4-PZ5`. Es decir: la base afirma que subir progresando de PZ4 a
-- PZ5 es DESCANSAR.
--
-- Medido, no deducido (`scripts/eval/_bajada-tres-hipotesis.ts` (archivo 2026-10-11-scripts-versionados), sobre la fila real):
--
--     A) tres cubos + reparto de rampa (la formula VIVA)  recup   0 · dens 1,0000
--     B) dos cubos  + reparto de rampa                    recup 900 · dens 0,1176
--     C) tres cubos, rampa tratada como PASO MUDO         recup 240 · dens 0,3333  <-- lo persistido
--
-- La hipotesis C reproduce lo persistido BIT A BIT en las diez filas. Y "rampa
-- como paso mudo" es justo el codigo anterior al 2026-08-24 — el dia en que el
-- entrenador dijo, con estas palabras, ***«solo el tramo final que llega a
-- Z6»***: una rampa es TRABAJO, y se reparte entre las zonas que atraviesa.
--
-- Los valores de 20260827153607 se calcularon el 2026-08-22 (lo dice su §0) y
-- se aplicaron el 2026-08-27. Entre medias cambio la regla de la rampa. Por eso
-- el fichero, que en el resto del catalogo esta bien, en estas diez filas
-- arrastra la regla derogada.
--
-- ---------------------------------------------------------------------------
-- §2  Que cambia, medido — y que NO cambia
-- ---------------------------------------------------------------------------
--   filas de `workouts` tocadas ....... 10  (de 3.416, el 0,29%)
--   columnas tocadas .................. 2   (`recovery_amount` y `density`)
--   filas de `workout_blocks` tocadas . 0
--
-- NO se mueve NI UNA de estas, en NINGUNA de las diez (verificado fila a fila
-- con `scripts/eval/_bajada-migracion.ts` (archivo 2026-10-11-scripts-versionados)): `zone_amount`, `longest_bout`,
-- `pieces`, `continuity`, `measure_unit` y — la importante — **`hardness`**.
--
-- Que la dureza no se mueva no es casualidad: en estas diez la densidad NO es
-- fiable (`densityReliable = false`, porque los `/bajada` son descansos SIN
-- medida y cortan la racha sin sumar), asi que la dureza se apoya solo en la
-- continuidad. Consecuencias, todas comprobables:
--
--   · `select-rung-by-hardness` elige EXACTAMENTE el mismo peldano en las 411
--     celdas: ordena por `hardness`, y `hardness` no cambia.
--   · `progression_mechanic` / `hardness_span` de los bloques 155-164 no se
--     mueven: `computeLadderMechanic` los calcula midiendo las `structure`, no
--     leyendo estas columnas. Los 502 bloques siguen 502 en sincro / 0 fuera.
--   · Spearman contra SU orden sobre sus 327 escaleras de >=8 peldanos se queda
--     en **0,6350**, identico: esa vara tambien mide desde la `structure`.
--
-- ---------------------------------------------------------------------------
-- §3  LO QUE ESTO NO ARREGLA, y hay que decirlo  ⚠️
-- ---------------------------------------------------------------------------
-- `recovery_amount = 0` en seis de las diez sigue sin ser la verdad. La
-- `/bajada` ES la recuperacion — el entrenador baja el puerto cuatro veces — y
-- vale unos 225 s cada una. Ese numero EXISTE y se sabe despejar
-- (`lib/workouts/descanso-derivado.ts`: `PlannedDuration − trabajo − descanso
-- escrito`, validado con residuo CERO en sus 7 filas de control), pero se
-- despeja de `PlannedDuration`, **y ninguna columna del catalogo la guarda**.
--
-- Asi que hoy hay dos numeros posibles y los dos son falsos:
--   · 240 s dice que la rampa es descanso  → contradice su decision del 24-ago;
--   · 0 s dice que no baja nunca           → contradice lo que el escribio.
--
-- Se elige el 0 por una razon escrita ya en el repo (commit f0c7abd):
-- ***«nunca se sirve una densidad calculada sobre un numero que el no puso»***.
-- El 0 va acompanado de `densityReliable = false` en la formula viva, que es la
-- forma honesta de decir "no lo se". El 240 finge saberlo, y lo que finge saber
-- es una regla derogada.
--
-- Cerrar el hueco de verdad pide una columna `planned_duration_s` en `workouts`
-- y un backfill desde su export de TrainingPeaks. Queda propuesto y NO hecho.
--
-- ---------------------------------------------------------------------------
-- §4  Como deshacerlo
-- ---------------------------------------------------------------------------
-- El bloque §6 de este mismo fichero restaura los valores que 20260827153607
-- dejo (leidos de la base el 2026-08-28). Va comentado; para deshacer,
-- descomentalo y ejecutalo solo a el.
--
-- ---------------------------------------------------------------------------
-- §5  EL RECALCULO
--     Idempotente: cada `update` solo toca su fila si todavia no tiene el valor
--     nuevo, con tolerancia de coma flotante. Y cada uno lleva su GUARDA: si el
--     trabajo de la fila (`zone_amount`, `pieces`, `longest_bout`) no es el que
--     se midio, la migracion ABORTA en vez de escribir a ciegas.
-- ---------------------------------------------------------------------------

begin;

do $$
declare
  v_count int;
begin
  -- Guarda 0: siguen siendo exactamente estas diez filas, en sus diez bloques.
  select count(*) into v_count from public.workouts
   where id in (677, 745, 813, 881, 949, 1017, 1085, 1153, 1221, 1304)
     and block_id in (155, 156, 157, 158, 159, 160, 161, 162, 163, 164)
     and variation_index = 5;
  if v_count <> 10 then
    raise exception 'ABORTA: se esperaban 10 filas de puerto (v5 de los bloques 155-164), hay %', v_count;
  end if;

  -- Guarda 1: EL TRABAJO NO SE MUEVE. Estas tres columnas describen el trabajo
  -- de la fila y esta migracion no toca ninguna: si alguna no vale lo que se
  -- midio, la `structure` ha cambiado desde entonces y estos valores ya no son
  -- los que salen de la formula. Mejor abortar que escribir un numero viejo.
  select count(*) into v_count from public.workouts w
   where (w.id, w.zone_amount, w.pieces, w.longest_bout) in (
     (677,   60, 1,  60), (745,   60, 1,  60), (813,  120, 1, 120), (881,  120, 1, 120),
     (949,  120, 1, 120), (1017, 180, 1, 180), (1085, 180, 1, 180), (1153, 180, 1, 180),
     (1221, 240, 1, 240), (1304, 240, 1, 240)
   );
  if v_count <> 10 then
    raise exception 'ABORTA: el trabajo de alguna de las 10 filas ha cambiado (zone_amount/pieces/longest_bout). Regenera con scripts/eval/_bajada-migracion.ts';
  end if;

  -- Guarda 2: la dureza ya vale 1 en las diez, y esta migracion NO la toca.
  select count(*) into v_count from public.workouts
   where id in (677, 745, 813, 881, 949, 1017, 1085, 1153, 1221, 1304)
     and abs(coalesce(hardness, -1) - 1) < 1e-9;
  if v_count <> 10 then
    raise exception 'ABORTA: alguna de las 10 no tiene hardness = 1; la premisa de "la dureza no se mueve" ya no se cumple';
  end if;
end $$;

-- ciclismo·Z6·desarrollo_habilidad·N1   recup 300→0 · dens 0,1667→1,0000 · dureza 1,0000 (no se mueve)
--   «7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;»
update public.workouts set recovery_amount = 0, density = 1, metrics_computed_at = now()
  where id = 677 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(density, -1) - 1) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N2   recup 300→0 · dens 0,1667→1,0000
update public.workouts set recovery_amount = 0, density = 1, metrics_computed_at = now()
  where id = 745 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(density, -1) - 1) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N3   recup 240→0 · dens 0,3333→1,0000
--   «8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;»
update public.workouts set recovery_amount = 0, density = 1, metrics_computed_at = now()
  where id = 813 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(density, -1) - 1) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N4   recup 240→0 · dens 0,3333→1,0000
update public.workouts set recovery_amount = 0, density = 1, metrics_computed_at = now()
  where id = 881 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(density, -1) - 1) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N5   recup 240→0 · dens 0,3333→1,0000
update public.workouts set recovery_amount = 0, density = 1, metrics_computed_at = now()
  where id = 949 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(density, -1) - 1) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N6   recup 300→0 · dens 0,3750→1,0000
--   «10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 3’PZ6/bajada;»
update public.workouts set recovery_amount = 0, density = 1, metrics_computed_at = now()
  where id = 1017 and (abs(coalesce(recovery_amount, -1) - 0) > 1e-6 or abs(coalesce(density, -1) - 1) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N7   recup 480→60 · dens 0,2727→0,7500
--   «10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out»
update public.workouts set recovery_amount = 60, density = 0.75, metrics_computed_at = now()
  where id = 1085 and (abs(coalesce(recovery_amount, -1) - 60) > 1e-6 or abs(coalesce(density, -1) - 0.75) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N8   recup 480→60 · dens 0,2727→0,7500
update public.workouts set recovery_amount = 60, density = 0.75, metrics_computed_at = now()
  where id = 1153 and (abs(coalesce(recovery_amount, -1) - 60) > 1e-6 or abs(coalesce(density, -1) - 0.75) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N9   recup 600→120 · dens 0,2857→0,6667
--   «10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 4’PZ6/bajada; 2’all out»
update public.workouts set recovery_amount = 120, density = 0.6666666666666666, metrics_computed_at = now()
  where id = 1221 and (abs(coalesce(recovery_amount, -1) - 120) > 1e-6 or abs(coalesce(density, -1) - 0.6666666666666666) > 1e-9);
-- ciclismo·Z6·desarrollo_habilidad·N10  recup 600→120 · dens 0,2857→0,6667
--   «10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out»
update public.workouts set recovery_amount = 120, density = 0.6666666666666666, metrics_computed_at = now()
  where id = 1304 and (abs(coalesce(recovery_amount, -1) - 120) > 1e-6 or abs(coalesce(density, -1) - 0.6666666666666666) > 1e-9);

-- ---------------------------------------------------------------------------
-- VERIFICACION FINAL: si las diez no han quedado con su valor, ABORTA y la
-- transaccion entera se deshace.
-- ---------------------------------------------------------------------------
do $$
declare
  v_mal int;
begin
  select count(*) into v_mal from public.workouts w
   where w.id in (677, 745, 813, 881, 949, 1017, 1085, 1153, 1221, 1304)
     and (w.id, round(w.recovery_amount::numeric, 6)) not in (
       (677, 0), (745, 0), (813, 0), (881, 0), (949, 0), (1017, 0),
       (1085, 60), (1153, 60), (1221, 120), (1304, 120)
     );
  if v_mal <> 0 then
    raise exception 'ABORTA: % filas no quedaron con el recovery_amount esperado', v_mal;
  end if;

  -- Y la dureza sigue intacta en las diez.
  select count(*) into v_mal from public.workouts
   where id in (677, 745, 813, 881, 949, 1017, 1085, 1153, 1221, 1304)
     and abs(coalesce(hardness, -1) - 1) >= 1e-9;
  if v_mal <> 0 then
    raise exception 'ABORTA: la dureza se movio en % filas, y esta migracion no la toca', v_mal;
  end if;
end $$;

commit;

-- ---------------------------------------------------------------------------
-- §6  VUELTA ATRAS — restaura lo que 20260827153607 dejo (leido 2026-08-28).
--     NO ejecutado. Descomenta solo este bloque para deshacer.
-- ---------------------------------------------------------------------------
/*
begin;
update public.workouts set recovery_amount = 300, density = 0.16666666666666666 where id = 677;
update public.workouts set recovery_amount = 300, density = 0.16666666666666666 where id = 745;
update public.workouts set recovery_amount = 240, density = 0.3333333333333333  where id = 813;
update public.workouts set recovery_amount = 240, density = 0.3333333333333333  where id = 881;
update public.workouts set recovery_amount = 240, density = 0.3333333333333333  where id = 949;
update public.workouts set recovery_amount = 300, density = 0.375               where id = 1017;
update public.workouts set recovery_amount = 480, density = 0.2727272727272727  where id = 1085;
update public.workouts set recovery_amount = 480, density = 0.2727272727272727  where id = 1153;
update public.workouts set recovery_amount = 600, density = 0.2857142857142857  where id = 1221;
update public.workouts set recovery_amount = 600, density = 0.2857142857142857  where id = 1304;
commit;
*/
