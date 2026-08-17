-- D4.3 · dureza de entreno — persistencia de lib/workouts/hardness.ts.
--
-- measureHardness(structure) mide, a volumen-en-zona constante, las DOS
-- mecánicas que el coach usa para progresar un peldaño (DENSIDAD: estrangular
-- el descanso; CONTINUIDAD: juntar los trozos — ver
-- docs/specs/autoria-directa-entrenador/doctrina-escalera.md §1 y la
-- validación empírica en docs/specs/autoria-directa-entrenador/dureza-validacion.md,
-- Spearman 0.652 contra el orden real del coach en 163 escaleras). Hasta ahora
-- esas métricas solo existían EN MEMORIA, recalculadas cada vez que hacía
-- falta comparar peldaños. Esta migración las persiste para que los agentes
-- (vía MCP/SQL) puedan filtrar por dureza, encontrar entrenos comparables y
-- situar una referencia en la escala sin reimplementar la medida.
--
-- TODAS las columnas de abajo son DERIVADAS de `structure` — NUNCA se editan a
-- mano. Se recalculan con las funciones puras de lib/workouts/hardness-metrics.ts:
--   - `computeWorkoutHardnessPatch(structure)` → las 9 columnas de `workouts`.
--     Se invoca en cada INSERT/UPDATE que toca `structure` (catalog-cell-core.ts,
--     propagate-family.ts, save-block-actions.ts, actions.ts — ver el informe de
--     la tarea D4.3 para la lista completa de sitios de escritura cubiertos) y en
--     el backfill (scripts/backfill-hardness-metrics.ts).
--   - `computeLadderMechanic(...)` → las 2 columnas de `workout_blocks`, vía
--     `syncBlockLadderMechanic` (lib/library/block-hardness-sync.ts), que relee
--     los peldaños del block (sus `workouts`, ordenados por variation_index) y
--     recalcula la mecánica dominante de la escalera.
--
-- NULL es información HONESTA, no un cero falso: significa "no medible" (sin
-- estructura, sin zona objetivo, series por distancia sin ritmo del atleta —
-- ver las notas de measureHardness) o "aún sin calcular" (fila anterior a esta
-- migración/backfill). `metrics_computed_at` desambigua las dos: NULL = nunca
-- se ha calculado; fijado con el resto de columnas en NULL = se calculó y no
-- es medible. scripts/verify-hardness-metrics.ts es el guardia que detecta si
-- alguna fila se queda desincronizada de su `structure` actual (fallo
-- silencioso de un camino de escritura, o edición manual fuera de la app).

alter table public.workouts
  add column measure_unit        text check (measure_unit in ('s', 'm')),
  add column zone_amount         numeric,
  add column recovery_amount     numeric,
  add column longest_bout        numeric,
  add column pieces              smallint,
  add column density             numeric check (density between 0 and 1),
  add column continuity          numeric check (continuity between 0 and 1),
  add column hardness            numeric check (hardness between 0 and 1),
  add column metrics_computed_at timestamptz;

comment on column public.workouts.measure_unit is
  'DERIVADA de structure vía measureHardness() (lib/workouts/hardness.ts): unidad de zone_amount/recovery_amount/longest_bout — ''s'' (segundos) o ''m'' (metros: natación y series de carrera por distancia). NULL = no medible o aún sin calcular. NUNCA se edita a mano; se recalcula en cada escritura de structure (lib/workouts/hardness-metrics.ts::computeWorkoutHardnessPatch) y en scripts/backfill-hardness-metrics.ts.';

comment on column public.workouts.zone_amount is
  'DERIVADA: trabajo total en la zona objetivo, en la unidad de measure_unit (measureHardness().zoneSeconds). NULL = no medible o aún sin calcular.';

comment on column public.workouts.recovery_amount is
  'DERIVADA: descanso + tramos fuera de la zona objetivo, en la unidad de measure_unit (measureHardness().recoverySeconds). NULL = no medible o aún sin calcular.';

comment on column public.workouts.longest_bout is
  'DERIVADA: tramo continuo más largo EN zona, en la unidad de measure_unit (measureHardness().longestBoutSeconds). NULL = no medible o aún sin calcular.';

comment on column public.workouts.pieces is
  'DERIVADA: número de trozos separados en zona — los corta el descanso o un tramo de otra zona (measureHardness().pieces). NULL = no medible o aún sin calcular.';

comment on column public.workouts.density is
  'DERIVADA ∈ [0,1]: zona / (zona + recuperación) — mecánica de "estrangular el descanso" (doctrina-escalera.md §1). 1 = sin descanso. Ver measureHardness().density. NULL = no medible o aún sin calcular.';

comment on column public.workouts.continuity is
  'DERIVADA ∈ [0,1]: trozo más largo / trabajo total en zona — mecánica de "juntar los trozos" (doctrina-escalera.md §1). 1 = una sola pieza continua. Ver measureHardness().continuity. NULL = no medible o aún sin calcular.';

comment on column public.workouts.hardness is
  'DERIVADA ∈ [0,1]: dureza combinada (30% densidad / 70% continuidad — DEFAULT_HARDNESS_WEIGHTS en hardness.ts, calibrado contra el orden real del coach: Spearman 0.652 en 163 escaleras, ver dureza-validacion.md). Ver measureHardness().hardness y hardnessToRung() para la escala 1-10 del coach. NULL = no medible o aún sin calcular.';

comment on column public.workouts.metrics_computed_at is
  'Timestamp del último cálculo de las 8 columnas de dureza anteriores. Desambigua su NULL: metrics_computed_at NULL = nunca se ha calculado (fila anterior al backfill); fijado con density/continuity/hardness en NULL = se calculó y measureHardness() determinó que NO es medible. Si sospechas desincronía con structure, corre scripts/verify-hardness-metrics.ts.';

create index if not exists idx_workouts_hardness
  on public.workouts (hardness);

alter table public.workout_blocks
  add column progression_mechanic text check (progression_mechanic in ('densidad', 'consolidacion', 'mixta', 'plana')),
  add column hardness_span        numeric;

comment on column public.workout_blocks.progression_mechanic is
  'DERIVADA: mecánica dominante de la escalera de peldaños de este block (sus `workouts`, ordenados por variation_index) — ''densidad'' (el descanso se estrangula más de lo que se juntan los trozos), ''consolidacion'' (al revés), ''mixta'' (ambas se mueven parecido) o ''plana'' (ninguna se mueve: sin progresión real dentro del block). Regla EXTRAÍDA de scripts/eval/hardness-validate.ts a lib/workouts/hardness-metrics.ts (classifyProgressionMechanic) para que el script de validación y esta columna no diverjan. NULL = menos de 2 peldaños medibles (no hay recorrido que describir) o aún sin calcular. Se recalcula vía lib/library/block-hardness-sync.ts::syncBlockLadderMechanic en cada escritura que toca los peldaños del block, y en scripts/backfill-hardness-metrics.ts.';

comment on column public.workout_blocks.hardness_span is
  'DERIVADA: recorrido de dureza del peldaño 1 al último — measureHardness().hardness del último peldaño MEDIBLE menos el del primero, en orden de variation_index (computeLadderMechanic() en lib/workouts/hardness-metrics.ts). Cerca de 0 (o negativo) delata una escalera que NO progresa de verdad, incluida la que pica a mitad y descarga hasta volver al punto de partida. NULL = menos de 2 peldaños medibles o aún sin calcular.';

create index if not exists idx_workout_blocks_progression_mechanic
  on public.workout_blocks (progression_mechanic);
