-- Corrige `progression_mechanic` / `hardness_span` de los 10 niveles de la
-- familia natación · Z3 · desarrollo_activar (bloques 512, 524-532), que
-- quedaron OBSOLETOS tras las dos migraciones de hoy que corrigieron esa
-- familia por SQL crudo:
--   - 20260812120000_fix_swim_z3_desarrollo_activar_rest_send_offs.sql (9
--     bloques generados, 524-532)
--   - 20260812130000_fix_swim_z3_desarrollo_activar_block_512.sql (ancla, 512)
--
-- ## El bug — por qué quedaron obsoletas
-- Ambas migraciones colapsaron los 2 peldaños gemelos (texto idéntico) de
-- cada bloque a UNO solo (se conservó vi=1, se retiró vi=2). Esa escritura
-- pasó por SQL crudo, no por la app -- y `syncBlockLadderMechanic`
-- (lib/library/block-hardness-sync.ts) SOLO se invoca desde los caminos de
-- escritura de la aplicación (catalog-cell-core.ts, propagate-family.ts,
-- server actions de app/(app)/library) tras tocar los peldaños de un block.
-- Una migración SQL no pasa por ahí, así que `workout_blocks.progression_
-- mechanic`/`hardness_span` de estos 10 bloques se quedaron con el valor
-- calculado cuando cada uno tenía 2 peldaños IDÉNTICOS: 'plana' / 0 (ninguna
-- de las dos dimensiones se movía -- density/continuity iguales en ambos
-- peldaños gemelos).
--
-- ## Por qué el valor correcto es NULL, no 'plana' -- verificado en código
-- `computeLadderMechanic` (lib/workouts/hardness-metrics.ts) devuelve `null`
-- cuando hay MENOS DE 2 peldaños medibles: "0 o 1 punto no tiene recorrido
-- que describir, y no es una escalera" (comentario de la función). Con el
-- colapso de hoy cada uno de estos 10 bloques tiene exactamente 1 peldaño
-- (medible: measure_unit='m', density/continuity/hardness no NULL -- ver
-- workouts 2595,2688,2690,2692,2694,2696,2698,2700,2702,2704 en block_id
-- 512,524-532 respectivamente), así que `computeLadderMechanic` da `null`,
-- no una clasificación de "plana". La distinción importa: 'plana' significa
-- "la escalera EXISTE (≥2 peldaños medibles) y no progresa" (rd<0.02 Y
-- rc<0.02 en `classifyProgressionMechanic`); NULL significa "no hay
-- escalera que medir". Confirmado por CUATRO fuentes independientes:
--   1. El test `lib/library/block-hardness-sync.test.ts` ("un solo peldaño
--      medible → sigue en NULL (no hay recorrido con 1 punto)").
--   2. La implementación de `computeLadderMechanic` (`measurable.length < 2
--      → return null`, lib/workouts/hardness-metrics.ts).
--   3. El comentario de la propia columna en la migración que la creó
--      (20260802130000_workout_hardness_metrics.sql): "NULL = menos de 2
--      peldaños medibles (no hay recorrido que describir) o aún sin
--      calcular."
--   4. `scripts/verify-hardness-metrics.ts` (el guardia anti-obsolescencia
--      del D4.3) ejecutado en vivo contra la base 2026-08-12: recalcula
--      `computeLadderMechanic` fresco desde los peldaños actuales de cada
--      block y reporta, para estos 10 ids exactos:
--        ✗ block 512/524/525/526/527/528/529/530/531/532:
--          persistido=plana (span 0.000) · esperado=NULL
--      (esa misma corrida encontró otros 5 bloques desincronizados por un
--      motivo DISTINTO y no relacionado con las migraciones de hoy -- 138,
--      139, 141, 608, 620 -- documentados en engram, catalogo/arreglo-
--      familia-z3-nado-salidas, fuera del alcance de este cambio).
--
-- ## Alcance -- SOLO estas 10 filas de workout_blocks
-- Ningún otro bloque, workout ni tabla se toca. Los workouts en sí (measure_
-- unit/zone_amount/density/continuity/hardness de los 10 peldaños
-- supervivientes) NO están desincronizados: `send_off_s` no entra en la
-- fórmula de dureza para entrenos en metros (measureHardness en
-- lib/workouts/hardness.ts corta la racha con el send-off pero no suma su
-- valor -- ver el bloque `crossUnit`), así que cambiar el send-off no cambia
-- density/continuity/hardness/pieces; confirmado por la misma corrida del
-- guard (0 workouts desincronizados). Solo el AGREGADO a nivel de block
-- (progression_mechanic/hardness_span, derivado de CUÁNTOS peldaños hay y
-- cómo se comparan entre sí) quedó obsoleto por el colapso de 2→1.
--
-- Reversible: scripts/tmp-rollback-sync-block-hardness-z3-20260812.sql (archivo 2026-10-11-scripts-versionados)
-- (escrito ANTES de aplicar esta migración, contra el estado real
-- confirmado en BD: los 10 bloques uniformemente en 'plana'/0).

do $$
declare
  v_count int;
begin
  -- GUARDIA 1 -- confirma que los 10 bloques siguen en el estado EXACTO
  -- esperado (el obsoleto: 'plana'/0, heredado de cuando tenían 2 peldaños
  -- gemelos). Si algo cambió desde el análisis, abortar en vez de escribir
  -- a ciegas.
  select count(*) into v_count
  from workout_blocks
  where id in (512,524,525,526,527,528,529,530,531,532)
    and progression_mechanic = 'plana'
    and hardness_span = 0;
  if v_count <> 10 then
    raise exception 'Abortado: se esperaban 10 workout_blocks en plana/0, se encontraron %', v_count;
  end if;

  -- GUARDIA 2 -- confirma que cada uno de los 10 bloques tiene EXACTAMENTE 1
  -- peldaño (variation_index IS NOT NULL) -- la precondición que hace NULL
  -- el valor correcto (computeLadderMechanic exige ≥2 medibles). Si algún
  -- bloque ganó un peldaño desde el análisis, abortar: con 2+ puede que
  -- 'plana' vuelva a ser una clasificación legítima y este UPDATE sería
  -- incorrecto.
  select count(*) into v_count
  from (
    select w.block_id, count(*) as n
    from workouts w
    where w.block_id in (512,524,525,526,527,528,529,530,531,532)
      and w.variation_index is not null
    group by w.block_id
    having count(*) <> 1
  ) mal;
  if v_count <> 0 then
    raise exception 'Abortado: % de los 10 bloques tienen distinto de 1 peldaño -- revisar antes de continuar.', v_count;
  end if;

  -- PASO 1 -- sincronizar: con 1 solo peldaño no hay recorrido que
  -- clasificar. Mismo valor que escribiría syncBlockLadderMechanic
  -- (lib/library/block-hardness-sync.ts) si hubiera corrido tras el
  -- colapso de hoy.
  update workout_blocks
  set progression_mechanic = null,
      hardness_span = null
  where id in (512,524,525,526,527,528,529,530,531,532);

  -- GUARDIA FINAL -- confirma que el UPDATE tocó exactamente 10 filas y que
  -- las 10 quedaron en NULL/NULL.
  select count(*) into v_count
  from workout_blocks
  where id in (512,524,525,526,527,528,529,530,531,532)
    and progression_mechanic is null
    and hardness_span is null;
  if v_count <> 10 then
    raise exception 'El UPDATE no dejó las 10 filas en NULL/NULL (quedan %).', v_count;
  end if;
end $$;
