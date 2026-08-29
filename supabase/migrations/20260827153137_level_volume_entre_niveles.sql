-- ============================================================================
-- DISEÑO — persistencia (parcial) del eje NUEVO "volumen entre niveles" de
--          lib/workouts/level-volume.ts.
-- ============================================================================
--
-- ESTADO: APLICADA 2026-08-27 (versión 20260827153137). Comprobado contra la
-- base el 2026-08-29: están las 2 columnas `level_volume_*` de `workouts` y
-- las 3 de `workout_blocks`. Ya no lleva el prefijo PROPUESTA_NO_APLICADA_ ni
-- le corresponde; el texto que decía «NO APLICADA … a propósito» era falso.
-- El §3 ("qué queda deliberadamente sin hacer") SIGUE VIGENTE: describe lo que
-- esta migración no persiste, no un permiso pendiente.
--
-- ENCARGO: diseñar el eje nuevo que compara ENTRE NIVELES (workout_blocks.
-- level_id) de una misma family_id — dominio donde measureHardness()
-- (density/continuity, calibrado a volumen constante DENTRO de una celda) no
-- aplica. Motor + tests en lib/workouts/level-volume.ts (measureLevelVolume /
-- rankLevelVolume) — ESE fichero es la fuente de verdad de la fórmula; este
-- SQL solo decide dónde vivirían sus resultados si el coach decide
-- persistirlos. Contexto completo: engram, proyecto entrenos-online,
-- topic_key `motor/eje-volumen-entre-niveles`.
--
-- `lib/workouts/hardness.ts` NO SE TOCA por este diseño ni por el motor que
-- lo acompaña — ni sus columnas (measure_unit/zone_amount/recovery_amount/
-- longest_bout/pieces/density/continuity/hardness/metrics_computed_at en
-- `workouts`, ni progression_mechanic/hardness_span en `workout_blocks`,
-- migración 20260802130000). Ese es OTRO eje (variaciones dentro de UN
-- nivel — el que ya interpreta lib/library/ladder-health.ts) y sigue siendo
-- la herramienta correcta ahí.
--
-- ----------------------------------------------------------------------------
-- §1  Qué NO hace falta duplicar
-- ----------------------------------------------------------------------------
-- `measureLevelVolume(structure).workAmount` es, por diseño (ver el docblock
-- de level-volume.ts, test de paridad en level-volume.test.ts), EXACTAMENTE
-- `measureHardness(structure).zoneSeconds` — que YA está persistido como
-- `workouts.zone_amount` (migración 20260802130000). El término de TRABAJO
-- de este eje nuevo no necesita columna propia: se lee de `zone_amount`.
--
-- ----------------------------------------------------------------------------
-- §2  Lo que SÍ es nuevo: el descanso retenido (por workout) y el ranking
--     normalizado (por nivel, dentro de su familia)
-- ----------------------------------------------------------------------------
-- Dos capas, igual que en el motor (ver level-volume.ts):
--
--   (a) INGREDIENTE crudo, derivable de UN solo `workouts.structure` — mismo
--       nivel de granularidad que zone_amount/pieces/density. Va en
--       `workouts`.
--   (b) RESULTADO normalizado, que depende del TECHO de la familia (el mayor
--       zone_amount entre los niveles de la misma family_id) — mismo tipo de
--       dependencia que ya tiene `workout_blocks.hardness_span` (depende de
--       los OTROS peldaños del block). Va en `workout_blocks`, un valor por
--       nivel (fila), calculado contra sus hermanos de family_id.

alter table public.workouts
  add column if not exists level_volume_avg_rest_seconds numeric,
  add column if not exists level_volume_rest_gap_count    smallint;

comment on column public.workouts.level_volume_avg_rest_seconds is
  'DERIVADA de structure vía measureLevelVolume() (lib/workouts/level-volume.ts): media en SEGUNDOS de los huecos de descanso RETENIDOS -- incluye el descanso mismo-unidad cuando measure_unit=''s'' y el descanso cross-unit que measureHardness()/flatten() descarta (send-off de natación, rest en la unidad no dominante) cuando es expresable en segundos. NO es measureHardness().recoverySeconds (esa sigue viviendo en recovery_amount, en la unidad measure_unit, y para measure_unit=''m'' es DISTANCIA no tiempo). NULL = no medible o aún sin calcular. Ver el docblock de level-volume.ts, seccion "El obstaculo", para el porque de la distincion.';

comment on column public.workouts.level_volume_rest_gap_count is
  'DERIVADA: numero de huecos que entraron en level_volume_avg_rest_seconds. 0 = sin señal de descanso en segundos (puede ser un tramo genuinamente continuo O un caso donde el parser no capturo el descanso -- ver el hueco documentado en workout_blocks.id=21, "subiendo puerto" sin rest entre repeticiones). NULL = no medible o aun sin calcular.';

-- ----------------------------------------------------------------------------
-- workout_blocks — el resultado NORMALIZADO, un valor por NIVEL (fila),
-- calculado contra el techo de zone_amount de su family_id.
-- ----------------------------------------------------------------------------
-- OJO: esto es un eje DISTINTO de progression_mechanic/hardness_span (que
-- comparan variation_index DENTRO de este mismo block). Prefijo
-- `level_volume_` a propósito para que no se confundan en un `select *`.

alter table public.workout_blocks
  add column if not exists level_volume_work_rel       numeric check (level_volume_work_rel between 0 and 1),
  add column if not exists level_volume_rest_component numeric check (level_volume_rest_component between 0 and 1),
  add column if not exists level_volume_score          numeric check (level_volume_score between 0 and 1);

comment on column public.workout_blocks.level_volume_work_rel is
  'DERIVADA: zone_amount de un workout representativo de ESTE nivel / techo de zone_amount entre TODOS los niveles (level_id) de la misma family_id (rankLevelVolume().workRel, lib/workouts/level-volume.ts). Ratio-al-techo (NeWER), NO min-max: el nivel mas bajo no baja a 0, baja a su proporcion real. Comparable SOLO dentro de la misma family_id. NULL = no medible, familia con un unico nivel, o aun sin calcular.';

comment on column public.workout_blocks.level_volume_rest_component is
  'DERIVADA: exp(-avgRestSeconds / REST_SATURATION_TAU_S) de ese mismo workout representativo (rankLevelVolume().restComponent). 1 = sin descanso (o sin señal), decae con saturacion (Seiler & Hetlelid 2005) cuanto mas descanso. REST_SATURATION_TAU_S es PROPUESTA DE PARTIDA (60s), pendiente de calibrar -- ver lib/workouts/level-volume.ts. NULL = no medible o aun sin calcular.';

comment on column public.workout_blocks.level_volume_score is
  'DERIVADA: combinado de level_volume_work_rel y level_volume_rest_component con DEFAULT_LEVEL_VOLUME_WEIGHTS (lib/workouts/level-volume.ts) -- 50/50, PROPUESTA DE PARTIDA pendiente de que el coach la calibre (parametro nombrado, no escondido en la formula). Comparable SOLO entre niveles de la misma family_id -- NO es una escala universal. NULL = no medible o aun sin calcular.';

-- ============================================================================
-- §3  Lo que este fichero DELIBERADAMENTE deja sin hacer
-- ============================================================================
--
-- (1) NINGÚN BACKFILL. A diferencia de la migración de hardness (20260802130000,
--     que sí trae su UPDATE de backfill porque el cálculo es una función pura
--     de UNA fila), rellenar `level_volume_score` exige leer TODOS los niveles
--     de cada family_id, calcular el techo y rankear -- una función nueva
--     (`syncFamilyLevelVolume(family_id)` o similar, gemela de
--     `syncBlockLadderMechanic` en lib/library/block-hardness-sync.ts pero
--     agrupando por family_id+level_id en vez de block_id+variation_index) que
--     ESTE encargo (modelo + motor, cero interfaz) no incluye. Sin ella, estas
--     columnas quedarían NULL para siempre -- añadirlas ahora sin esa función
--     sería peor que no añadirlas (columnas muertas).
--
-- (2) NINGÚN TRIGGER. Los pesos (DEFAULT_LEVEL_VOLUME_WEIGHTS,
--     REST_SATURATION_TAU_S) son DOCTRINA PENDIENTE DE CALIBRAR -- cablear un
--     trigger SQL que los hardcodee sería fijar en la base de datos un valor
--     que el propio motor marca como propuesta, no como decisión.
--
-- (3) NINGÚN ÍNDICE. Sin backfill no hay filas que indexar todavía.
--
-- Recomendación: NO aplicar esto todavía. Cuando el coach decide (a) que
-- quiere este eje visible fuera de un test/script puntual, y (b) qué peso y
-- qué tau usar (o un rango a barrer), el trabajo que falta es mecánico:
-- escribir `syncFamilyLevelVolume` (mismo molde que syncBlockLadderMechanic),
-- backfill, y recién entonces decidir si hace falta índice. Hasta ese momento,
-- `measureLevelVolume`/`rankLevelVolume` se pueden llamar bajo demanda (un
-- script, un endpoint puntual, un agente) sin persistir nada -- exactamente
-- como se generó la tabla del listón de aceptación de este encargo.
-- ============================================================================
