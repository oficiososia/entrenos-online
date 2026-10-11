-- Corrige la SALIDA de los 9 niveles GENERADOS de la familia natación · Z3 ·
-- desarrollo_activar (bloques 524-532). El ancla (bloque 512, N3,
-- source NULL = del entrenador en este catálogo) NO se toca.
--
-- ## El bug (ya diagnosticado — ver cabecera de scripts/backfill-swim-z3-levels.ts (archivo 2026-10-11-scripts-versionados))
-- Ese script observó que la salida del ancla #512 (105 s) coincidía
-- EXACTAMENTE con level_thresholds.z4_pace_seconds de N3 y trató esa
-- coincidencia de UN solo dato como intención de diseño, propagándola con
-- send_off(n) = send_off(ancla) × pace(n)/pace(ancla) — es decir, copió el
-- RITMO DE UMBRAL (Z4) a un bloque de Z3 (más lento que Z4). Medido en BD:
-- la salida vieja es IDÉNTICA a level_thresholds.z4_pace_seconds en los 10
-- niveles ⇒ descanso EXACTAMENTE 0 a ritmo Z4 y NEGATIVO a ritmo Z3 (-7.8 a
-- -14.4 s según nivel) en los 10 niveles. Entreno inejecutable. Además cada
-- bloque generado tiene 2 peldaños de texto IDÉNTICO (no hay escalera).
--
-- ## El fix — arquitectura respaldada por literatura ya investigada
-- (memoria del proyecto entrenos-online, topic_key
-- research/descanso-por-zonas-y-salida-en-nado — brief ya cerrado, no se
-- re-investiga aquí). Números derivados y verificados corriendo
-- scripts/fix-swim-z3-rest-based-send-offs.ts (archivo 2026-10-11-scripts-versionados) (dry-run, re-auditable):
--
--   salida = tiempo_estimado_repe(ritmo_Z3_real, 100m) + descanso_objetivo(Z3, 100m)
--
-- redondeado a 5 s (reloj de piscina):
-- - ritmo_Z3_real: NO el ritmo de umbral (Z4) del nivel, sino el ritmo Z3
--   real — level_thresholds.z4_pace_seconds + la banda Z3 de
--   zone_definitions (pct_low=0.850/pct_high=0.940, fracción de VELOCIDAD)
--   vía computePaceZone (lib/zones.ts, la MISMA función que usa
--   getAthleteZones para las 8 zonas reales de un atleta). Z3 es una BANDA,
--   no un punto: se usa el PUNTO MEDIO de la banda como "el" ritmo Z3 del
--   nivel — DECISIÓN de este cambio (no un hecho de la literatura, que da
--   un rango 10-30s de descanso, no un punto de ritmo). Ver cabecera del
--   script para la palanca si el coach prefiere anclar a un extremo.
-- - descanso_objetivo: restSecondsForRep(100,"Z3") de
--   lib/ai/swim/session-validity.ts = 15 s con el multiplicador CODIFICADO
--   (ZONE_REST_MULTIPLIER.Z3=1.0). Ese mismo módulo documenta un valor
--   MEDIDO del histórico del entrenador (0.67, n=14, ≈10 s) que NO está
--   activo en el multiplicador — no se recalibra esa constante en este
--   cambio, se usa la función tal como está.
-- Resultado: descanso implícito +13.0 a +17.2 s a ritmo Z3 en los 9 niveles
-- (piso investigado Z3 = 10 s vía el guardarraíl NUEVO
-- isRestBelowZoneFloor de session-validity.ts — ninguna fila lo dispara).
--
-- ## Duplicación de peldaños
-- Los 2 peldaños de cada bloque generado (vi=1 y vi=2) son texto IDÉNTICO.
-- Se colapsan a UNO (se conserva vi=1, se retira vi=2): inventar un segundo
-- peldaño realmente distinto exigiría una decisión de dosificación que
-- sigue siendo doctrina del entrenador, así que se prefiere no fingir una
-- progresión que no existe antes que inventarla. EXCEPCIÓN de seguridad: el
-- bloque 530 (N8) tiene 3 asignaciones YA programadas a un atleta real
-- (2026-08-26 y 2026-09-08 sobre el vi=1 #2700; 2026-09-03 sobre el vi=2
-- #2701 que se retira) — como ambos peldaños son AHORA MISMO texto
-- idéntico, esa asignación se REAPUNTA a #2700 antes de borrar #2701: el
-- atleta ve exactamente la misma prescripción (ya corregida), sin perder
-- esa fila de su plan.
--
-- ## Procedencia
-- El backfill original dejó los 18 workouts con source=NULL, que en este
-- catálogo significa "del entrenador" — mismo problema ya corregido para
-- las piezas sintéticas de calentamiento
-- (20260811214917_retire_swim_warmup_generada_pieces). Los 9 workouts que
-- sobreviven quedan con source='llm_variation' (workouts_source_check:
-- coach|llm_variation|voice, NULL=histórico/catálogo): son una variación
-- derivada determinísticamente del ancla, no autoría del coach ni de voz.
--
-- ## Alcance — SOLO los 9 bloques GENERADOS (524-532)
-- El bloque 512 (ancla) NO se toca. Con esta misma fórmula su descanso
-- implícito también es negativo (8x100Z3 c/1'45" → -12.6 s a ritmo Z3,
-- +0.0 s a ritmo Z4 EXACTO — el mismo patrón que los 9 generados, porque de
-- ahí lo copiaron), pero el entrenador no ha confirmado si esa prescripción
-- es su literal o no; queda para que él decida. Ningún otro bloque, familia
-- ni plan se toca.
--
-- Reversible: scripts/tmp-rollback-fix-swim-z3-send-offs-20260812.sql (archivo 2026-10-11-scripts-versionados)
-- (snapshot completo tomado antes de aplicar esta migración, statements
-- generados con quote_literal contra el estado real en BD).

do $$
declare
  v_count int;
begin
  -- GUARDIA 1 — confirma que los 9 bloques generados están en el estado
  -- EXACTO esperado: 2 peldaños por bloque, los 18 con source NULL. Si algo
  -- cambió desde el análisis, abortar en vez de escribir a ciegas.
  select count(*) into v_count
  from workouts w
  join workout_blocks b on b.id = w.block_id
  where b.id in (524,525,526,527,528,529,530,531,532)
    and w.variation_index in (1,2)
    and w.source is null;
  if v_count <> 18 then
    raise exception 'Abortado: se esperaban 18 workouts (9 bloques x 2 peldaños, source NULL), se encontraron %', v_count;
  end if;

  -- GUARDIA 2 — confirma la descripción VIEJA exacta de cada peldaño vi=1
  -- (la salida rota, ritmo de umbral Z4 copiado tal cual). Aborta si alguna
  -- difiere del valor medido en el análisis.
  if (select description from workouts where id = 2688) <> '6x100Z3 c/2''' then
    raise exception 'Abortado: workout 2688 (bloque 524) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2690) <> '7x100Z3 c/1''50"' then
    raise exception 'Abortado: workout 2690 (bloque 525) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2692) <> '9x100Z3 c/1''40"' then
    raise exception 'Abortado: workout 2692 (bloque 526) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2694) <> '10x100Z3 c/1''35"' then
    raise exception 'Abortado: workout 2694 (bloque 527) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2696) <> '10x100Z3 c/1''30"' then
    raise exception 'Abortado: workout 2696 (bloque 528) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2698) <> '11x100Z3 c/1''20"' then
    raise exception 'Abortado: workout 2698 (bloque 529) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2700) <> '12x100Z3 c/1''15"' then
    raise exception 'Abortado: workout 2700 (bloque 530) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2702) <> '13x100Z3 c/1''10"' then
    raise exception 'Abortado: workout 2702 (bloque 531) no tiene la descripción vieja esperada.';
  end if;
  if (select description from workouts where id = 2704) <> '14x100Z3 c/1''5"' then
    raise exception 'Abortado: workout 2704 (bloque 532) no tiene la descripción vieja esperada.';
  end if;

  -- GUARDIA 3 — confirma que solo existen las 3 asignaciones ya conocidas
  -- sobre estos 18 workouts, y que las 2 del bloque 530 (el único con
  -- asignaciones) siguen en 'planned' (ninguna completada) antes de
  -- reapuntar nada.
  select count(*) into v_count
  from workout_assignments
  where workout_id in (2688,2689,2690,2691,2692,2693,2694,2695,2696,2697,2698,2699,2700,2701,2702,2703,2704,2705);
  if v_count <> 3 then
    raise exception 'Abortado: se esperaban 3 workout_assignments sobre estos 18 workouts, se encontraron %', v_count;
  end if;
  select count(*) into v_count
  from workout_assignments
  where workout_id in (2700,2701) and status <> 'planned';
  if v_count <> 0 then
    raise exception 'Abortado: hay asignaciones del bloque 530 que no están en estado planned — revisar a mano antes de reapuntar.';
  end if;
  if not exists (select 1 from workout_assignments where id = 'dfa07945-977b-4335-8e30-ca96e5834112' and workout_id = 2701) then
    raise exception 'Abortado: la asignación dfa07945-977b-4335-8e30-ca96e5834112 ya no apunta a workout 2701 como se esperaba.';
  end if;

  -- PASO 1 — reapuntar la única asignación sobre un peldaño vi=2 (bloque
  -- 530) a su gemelo vi=1 ANTES de borrarlo. Ahora mismo #2700 y #2701 son
  -- texto IDÉNTICO, así que el atleta ve exactamente la misma prescripción
  -- (después, ya corregida) — no se pierde ninguna fila de un plan real.
  update workout_assignments
  set workout_id = 2700
  where id = 'dfa07945-977b-4335-8e30-ca96e5834112';

  -- PASO 2 — borrar los 9 peldaños vi=2 (duplicados exactos de vi=1: no hay
  -- una escalera real que fingir inventando un segundo peldaño distinto).
  delete from workouts
  where id in (2689,2691,2693,2695,2697,2699,2701,2703,2705);

  -- PASO 3 — corregir el peldaño vi=1 superviviente de cada bloque: nueva
  -- salida (ritmo Z3 real + descanso objetivo Z3, redondeado a 5s), MISMA
  -- dosis (reps intactos — esa progresión ya estaba bien derivada), y marca
  -- de procedencia (source='llm_variation': variación derivada, no
  -- autoría del coach).
  update workouts set
    description = '6x100Z3 c/2''30"',
    structure = '{"steps":[{"reps":6,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":150}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2688;

  update workouts set
    description = '7x100Z3 c/2''20"',
    structure = '{"steps":[{"reps":7,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":140}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2690;

  update workouts set
    description = '9x100Z3 c/2''5"',
    structure = '{"steps":[{"reps":9,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":125}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2692;

  update workouts set
    description = '10x100Z3 c/2''',
    structure = '{"steps":[{"reps":10,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":120}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2694;

  update workouts set
    description = '10x100Z3 c/1''55"',
    structure = '{"steps":[{"reps":10,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":115}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2696;

  update workouts set
    description = '11x100Z3 c/1''45"',
    structure = '{"steps":[{"reps":11,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":105}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2698;

  update workouts set
    description = '12x100Z3 c/1''40"',
    structure = '{"steps":[{"reps":12,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":100}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2700;

  update workouts set
    description = '13x100Z3 c/1''35"',
    structure = '{"steps":[{"reps":13,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":95}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2702;

  update workouts set
    description = '14x100Z3 c/1''30"',
    structure = '{"steps":[{"reps":14,"type":"repeat","children":[{"type":"interval","target":{"zone":"Z3"},"distance_m":100,"send_off_s":90}]}],"version":1}'::jsonb,
    source = 'llm_variation'
  where id = 2704;

  -- PASO 4 — actualizar workout_blocks.notes de los 9 bloques generados: la
  -- nota vieja describía la fórmula ROTA (salida = ritmo de umbral Z4) como
  -- si fuera correcta; dejarla así sería documentación falsa.
  update workout_blocks set notes =
    'CORREGIDO 2026-08-12 -- la nota anterior describía la fórmula ROTA ' ||
    '(salida = ritmo de umbral Z4 del ancla escalado, que dejaba descanso 0 ' ||
    'a ritmo Z4 y negativo a ritmo Z3 en los 10 niveles). Salida nueva = ' ||
    'ritmo Z3 real del nivel (level_thresholds.z4_pace_seconds + banda Z3 de ' ||
    'zone_definitions vía computePaceZone de lib/zones.ts) + descanso ' ||
    'objetivo Z3 (restSecondsForRep(100,"Z3")=15s, lib/ai/swim/session-' ||
    'validity.ts), redondeado a 5s. Ver scripts/fix-swim-z3-rest-based-send-' ||
    'offs.ts para la derivación completa y memoria del proyecto ' ||
    'entrenos-online, topic_key research/descanso-por-zonas-y-salida-en-nado, ' ||
    'para la literatura. Dosis (número de repes) SIN CAMBIOS. El 2º peldaño ' ||
    '(antes texto idéntico al 1º) se retiró: no había una escalera real que ' ||
    'preservar. El bloque 512 (ancla, N3, source NULL = del entrenador) NO ' ||
    'se tocó: su descanso implícito con esta misma fórmula también es ' ||
    'negativo, pero queda para que el entrenador decida.'
  where id in (524,525,526,527,528,529,530,531,532);
end $$;
