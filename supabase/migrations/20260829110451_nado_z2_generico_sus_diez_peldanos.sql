-- APLICADA el 2026-08-29 (registrada como 20260829110451). El fichero lleva el
-- texto entero; lo que se ejecutó son los mismos UPDATE sin el `begin/commit`,
-- porque el aplicador ya abre su propia transacción.
--
-- ============================================================================
-- natación · Z2 · desarrollo_generico — SUS DIEZ PELDAÑOS, en vez de diez inventados
-- ============================================================================
--
-- Los diez que había no los escribió él: eran `machine_generated`, diez
-- «N m continuo Z2» de 2.000 a 4.000 m sacados de una curva. Él no prescribe
-- así ni una vez en dos años de histórico: prescribe SERIES.
--
-- Estos diez SÍ son suyos. Cada uno aparece literalmente en su histórico de
-- TrainingPeaks y la fecha de la sesión va al lado de cada UPDATE.
--
-- ── SUS DOS DECISIONES, que son las que gobiernan esta migración ───────────
--
-- 1. EL PELDAÑO ES SOLO LA SERIE. «Solo la serie — el montaje lo pone el
--    sistema.» Su Z2 siempre viene montada (activación → serie → toque de
--    velocidad → a veces dobla → vuelta a la calma), pero lo que se guarda
--    como peldaño es la SERIE SOLA.
--
--    Por eso los volúmenes BAJAN: los viejos (2.000-4.000) medían la sesión
--    entera; los suyos (1.200-2.800) miden la serie. No es un recorte: es
--    que lo viejo contaba dos cosas distintas como si fueran una.
--
-- 2. EL MATERIAL ES UNA VARIACIÓN, NO EL CONCEPTO. «Un Z2 sin palas sigue
--    siendo Z2.» El `BR PA` no entra en la coordenada: el parser lo mete
--    DENTRO del paso (`mode:"brazada"`, `equipment:["palas"]`), que es
--    metadato del trozo. Ni un índice único ni una firma de identidad del
--    catálogo lo mira. Y lo demuestra ÉL en su propia sesión del N10: la
--    primera serie lleva palas y la segunda, idéntica, no.
--
-- ── EL N10, y por qué NO lleva el `4x50 TOPE /40"` dentro ──────────────────
--
-- Su sesión del 2024-09-18, entera:
--   4x100/10" 1 Z1 1 Z2 │ 7x200/20" BR PA Z2 │ 4x50 TOPE /40" │ 7x200/20" Z2 │ 4x50 TOPE /40" │ 100 Z1
--   └── activación 400 ─┘ └─ serie 1: 1.400 ─┘ └─ toque 200 ──┘ └ serie 2:1.400┘ └─ toque 200 ──┘ └ v.calma 100 ┘
--   TrainingPeaks mide 3.700 m = 400+1.400+200+1.400+200+100. Cuadra al metro.
--
-- La prueba de que el toque NO es del peldaño está en que la MISMA sesión se
-- repite tres veces (09-18, 09-25, 10-02) y:
--   · las series no se mueven:  1.400 + 1.400 = 2.800 las tres veces;
--   · el toque SÍ cambia:       4x50 (200 m) el 09-18, 6x50 (300 m) las otras dos.
-- Si el toque fuera parte del peldaño habría tres peldaños distintos. Hay uno.
--
-- Y el censo lo confirma: «TOPE» sale en 36 de las 227 sesiones de natación de
-- su histórico, repartido por Z1, Z2, Z4, Z5 y Z6. No es una cosa del Z2 de
-- desarrollo: es una pieza de montaje que él intercala en media biblioteca.
--
-- Además, la forma con el toque dentro NO REPARSEA: el parser devuelve
-- `unparsed` y CERO metros para `2x [7x200/20" BR PA Z2 + 4x50 TOPE /40"]`.
-- Un peldaño que mide cero no puede entrar. La forma que entra son SUS DOS
-- SERIES tal como las escribió, quitado el montaje —con palas la primera y sin
-- ellas la segunda—, que reparsea limpia y mide los 2.800 m exactos.
--
-- ── COMPROBADO ANTES DE ESCRIBIR ──────────────────────────────────────────
-- Los diez pasan por `lib/workouts/parser.ts` con `status='parsed'`, sin
-- texto sin parsear y sin aplanados, y el volumen que sale de la estructura
-- cuadra al metro con el medido en su histórico
-- (`scripts/eval/_z2-nado-reparseo.ts`).
--
-- La `structure` que se escribe aquí ES la que devuelve ese parser, así que
-- «guardar machaca» no puede morderla: re-parsear este texto devuelve esto
-- mismo. Y la regla de `catalog-cell-core.ts` («si el texto no cambia, manda
-- la guardada») la protege igualmente.
--
-- ── SU ORTOGRAFÍA, SIN RETOCAR ────────────────────────────────────────────
-- Se escribe como la escribe ÉL, no como quedaría bonita: `11x200/10"Z2 BR PA`
-- lleva la zona pegada a la comilla porque así la escribió el 2024-12-23.
-- Los segundos son `"` U+0022 en su CSV y en su biblioteca. Ninguno de los
-- diez lleva marca de MINUTOS, así que el apóstrofo `’` U+2019 no aparece.
--
-- ── PARA REVERTIR ─────────────────────────────────────────────────────────
-- Los valores viejos van íntegros en el bloque de abajo del todo, uno por
-- peldaño, con su `description`, su `structure` y sus métricas. Copiar, pegar
-- y ejecutar deja el catálogo exactamente como estaba.
-- ============================================================================

begin;

-- ── N1 ─────────────────────────────────────────────────────────────────────
-- ANTES: «2000m continuo Z2»  (2000 m, machine_generated)
-- AHORA: «3x 2x200Z2/10"»  (1200 m)
-- Suyo, de: 2024-12-28 y 2025-01-03 (x2), la parte Z2 de una sesión Z4
update public.workouts set
  description        = '3x 2x200Z2/10"',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"}},{"type":"rest","duration_s":10}]}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 1200,
  recovery_amount    = 0,
  longest_bout       = 200,
  pieces             = 6,
  density            = 1,
  continuity         = 0.16666666666666666,
  hardness           = 0.16666666666666666,
  metrics_computed_at = now()
where id = 2481;   -- block 398, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":2,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"}},{"type":"rest","duration_s":10}]}]}]}'::jsonb,
  target_volume_meters    = 1200,
  target_duration_seconds = null,
  zone_volume_meters      = 1200,
  notes = 'Serie de Z2 suya, del 2024-12-28 y 2025-01-03 (x2), la parte Z2 de una sesión Z4. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 398;

-- ── N2 ─────────────────────────────────────────────────────────────────────
-- ANTES: «2250m continuo Z2»  (2250 m, machine_generated)
-- AHORA: «7x200/20" BR PA Z2»  (1400 m)
-- Suyo, de: 2024-09-18 / 09-25 / 10-02 (x3)
update public.workouts set
  description        = '7x200/20" BR PA Z2',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 1400,
  recovery_amount    = 0,
  longest_bout       = 200,
  pieces             = 7,
  density            = 1,
  continuity         = 0.14285714285714285,
  hardness           = 0.14285714285714285,
  metrics_computed_at = now()
where id = 2521;   -- block 432, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}'::jsonb,
  target_volume_meters    = 1400,
  target_duration_seconds = null,
  zone_volume_meters      = 1400,
  notes = 'Serie de Z2 suya, del 2024-09-18 / 09-25 / 10-02 (x3). El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 432;

-- ── N3 ─────────────────────────────────────────────────────────────────────
-- ANTES: «2475m continuo Z2»  (2475 m, machine_generated)
-- AHORA: «8x200/10" BR PA Z2»  (1600 m)
-- Suyo, de: 2024-08-29
update public.workouts set
  description        = '8x200/10" BR PA Z2',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":8,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":10}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 1600,
  recovery_amount    = 0,
  longest_bout       = 200,
  pieces             = 8,
  density            = 1,
  continuity         = 0.125,
  hardness           = 0.125,
  metrics_computed_at = now()
where id = 2530;   -- block 441, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":8,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":10}]}]}'::jsonb,
  target_volume_meters    = 1600,
  target_duration_seconds = null,
  zone_volume_meters      = 1600,
  notes = 'Serie de Z2 suya, del 2024-08-29. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 441;

-- ── N4 ─────────────────────────────────────────────────────────────────────
-- ANTES: «2675m continuo Z2»  (2675 m, machine_generated)
-- AHORA: «6x300/20" BR PA Z2»  (1800 m)
-- Suyo, de: 2024-10-09
update public.workouts set
  description        = '6x300/20" BR PA Z2',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 1800,
  recovery_amount    = 0,
  longest_bout       = 300,
  pieces             = 6,
  density            = 1,
  continuity         = 0.16666666666666666,
  hardness           = 0.16666666666666666,
  metrics_computed_at = now()
where id = 2539;   -- block 450, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":6,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}'::jsonb,
  target_volume_meters    = 1800,
  target_duration_seconds = null,
  zone_volume_meters      = 1800,
  notes = 'Serie de Z2 suya, del 2024-10-09. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 450;

-- ── N5 ─────────────────────────────────────────────────────────────────────
-- ANTES: «2875m continuo Z2»  (2875 m, machine_generated)
-- AHORA: «5x400/20" Z2 BR PA»  (2000 m)
-- Suyo, de: 2025-12-27
update public.workouts set
  description        = '5x400/20" Z2 BR PA',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":5,"children":[{"type":"interval","distance_m":400,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 2000,
  recovery_amount    = 0,
  longest_bout       = 400,
  pieces             = 5,
  density            = 1,
  continuity         = 0.2,
  hardness           = 0.19999999999999998,
  metrics_computed_at = now()
where id = 2482;   -- block 399, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":5,"children":[{"type":"interval","distance_m":400,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}'::jsonb,
  target_volume_meters    = 2000,
  target_duration_seconds = null,
  zone_volume_meters      = 2000,
  notes = 'Serie de Z2 suya, del 2025-12-27. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 399;

-- ── N6 ─────────────────────────────────────────────────────────────────────
-- ANTES: «3075m continuo Z2»  (3075 m, machine_generated)
-- AHORA: «7x300/15" Z2 BR PA»  (2100 m)
-- Suyo, de: 2025-01-09
update public.workouts set
  description        = '7x300/15" Z2 BR PA',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":15}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 2100,
  recovery_amount    = 0,
  longest_bout       = 300,
  pieces             = 7,
  density            = 1,
  continuity         = 0.14285714285714285,
  hardness           = 0.14285714285714285,
  metrics_computed_at = now()
where id = 2557;   -- block 468, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":15}]}]}'::jsonb,
  target_volume_meters    = 2100,
  target_duration_seconds = null,
  zone_volume_meters      = 2100,
  notes = 'Serie de Z2 suya, del 2025-01-09. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 468;

-- ── N7 ─────────────────────────────────────────────────────────────────────
-- ANTES: «3325m continuo Z2»  (3325 m, machine_generated)
-- AHORA: «11x200/10"Z2 BR PA»  (2200 m)
-- Suyo, de: 2024-12-23
update public.workouts set
  description        = '11x200/10"Z2 BR PA',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":11,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":10}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 2200,
  recovery_amount    = 0,
  longest_bout       = 200,
  pieces             = 11,
  density            = 1,
  continuity         = 0.09090909090909091,
  hardness           = 0.09090909090909091,
  metrics_computed_at = now()
where id = 2566;   -- block 477, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":11,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":10}]}]}'::jsonb,
  target_volume_meters    = 2200,
  target_duration_seconds = null,
  zone_volume_meters      = 2200,
  notes = 'Serie de Z2 suya, del 2024-12-23. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 477;

-- ── N8 ─────────────────────────────────────────────────────────────────────
-- ANTES: «3550m continuo Z2»  (3550 m, machine_generated)
-- AHORA: «12x200/10"Z2 BR PA»  (2400 m)
-- Suyo, de: 2025-01-02
update public.workouts set
  description        = '12x200/10"Z2 BR PA',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":12,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":10}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 2400,
  recovery_amount    = 0,
  longest_bout       = 200,
  pieces             = 12,
  density            = 1,
  continuity         = 0.08333333333333333,
  hardness           = 0.08333333333333333,
  metrics_computed_at = now()
where id = 2483;   -- block 400, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":12,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":10}]}]}'::jsonb,
  target_volume_meters    = 2400,
  target_duration_seconds = null,
  zone_volume_meters      = 2400,
  notes = 'Serie de Z2 suya, del 2025-01-02. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 400;

-- ── N9 ─────────────────────────────────────────────────────────────────────
-- ANTES: «3750m continuo Z2»  (3750 m, machine_generated)
-- AHORA: «3x 3x300/20" Z2 BR PA»  (2700 m)
-- Suyo, de: 2026-06-29
update public.workouts set
  description        = '3x 3x300/20" Z2 BR PA',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 2700,
  recovery_amount    = 0,
  longest_bout       = 300,
  pieces             = 9,
  density            = 1,
  continuity         = 0.1111111111111111,
  hardness           = 0.1111111111111111,
  metrics_computed_at = now()
where id = 2584;   -- block 495, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":3,"children":[{"type":"repeat","reps":3,"children":[{"type":"interval","distance_m":300,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]}]}]}'::jsonb,
  target_volume_meters    = 2700,
  target_duration_seconds = null,
  zone_volume_meters      = 2700,
  notes = 'Serie de Z2 suya, del 2026-06-29. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 495;

-- ── N10 ────────────────────────────────────────────────────────────────────
-- ANTES: «4000m continuo Z2»  (4000 m, machine_generated)
-- AHORA: «7x200/20" BR PA Z2 7x200/20" Z2»  (2800 m)
-- Suyo, de: 2024-09-18 / 09-25 / 10-02 (x3), sus DOS series sin el montaje
update public.workouts set
  description        = '7x200/20" BR PA Z2 7x200/20" Z2',
  structure          = '{"version":1,"steps":[{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]},{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"}},{"type":"rest","duration_s":20}]}]}'::jsonb,
  structure_status   = 'parsed',
  source             = 'coach_imported',
  execution_notes    = null,
  measure_unit       = 'm',
  zone_amount        = 2800,
  recovery_amount    = 0,
  longest_bout       = 200,
  pieces             = 14,
  density            = 1,
  continuity         = 0.07142857142857142,
  hardness           = 0.07142857142857142,
  metrics_computed_at = now()
where id = 2593;   -- block 504, variación 1

update public.workout_blocks set
  structure               = '{"version":1,"steps":[{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"},"mode":"brazada","equipment":["palas"]},{"type":"rest","duration_s":20}]},{"type":"repeat","reps":7,"children":[{"type":"interval","distance_m":200,"target":{"zone":"Z2"}},{"type":"rest","duration_s":20}]}]}'::jsonb,
  target_volume_meters    = 2800,
  target_duration_seconds = null,
  zone_volume_meters      = 2800,
  notes = 'Serie de Z2 suya, del 2024-09-18 / 09-25 / 10-02 (x3), sus DOS series sin el montaje. El peldaño es SOLO LA SERIE: la activación, el toque de velocidad y la vuelta a la calma los pone el montaje.'
where id = 504;

commit;

-- ============================================================================
-- DESHACER — los valores que había, íntegros. Quitar el `-- ` y ejecutar.
-- ============================================================================
-- N1 (block 398, workout 2481)
--   update public.workouts set
--     description = '2000m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2000}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 2000, recovery_amount = 0,
--     longest_bout = 2000, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2481;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2000}],"version":1}'::jsonb,
--     target_volume_meters = 2000,
--     target_duration_seconds = null,
--     zone_volume_meters = 2000,
--     notes = 'Base aeróbica (marco Cejuela). structure = serie principal; cal/enfriamiento aparte.'
--   where id = 398;
--
-- N2 (block 432, workout 2521)
--   update public.workouts set
--     description = '2250m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2250}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 2250, recovery_amount = 0,
--     longest_bout = 2250, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2521;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2250}],"version":1}'::jsonb,
--     target_volume_meters = 2250,
--     target_duration_seconds = null,
--     zone_volume_meters = 2250,
--     notes = 'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.'
--   where id = 432;
--
-- N3 (block 441, workout 2530)
--   update public.workouts set
--     description = '2475m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2475}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 2475, recovery_amount = 0,
--     longest_bout = 2475, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2530;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2475}],"version":1}'::jsonb,
--     target_volume_meters = 2475,
--     target_duration_seconds = null,
--     zone_volume_meters = 2475,
--     notes = 'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.'
--   where id = 441;
--
-- N4 (block 450, workout 2539)
--   update public.workouts set
--     description = '2675m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2675}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 2675, recovery_amount = 0,
--     longest_bout = 2675, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2539;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2675}],"version":1}'::jsonb,
--     target_volume_meters = 2675,
--     target_duration_seconds = null,
--     zone_volume_meters = 2675,
--     notes = 'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.'
--   where id = 450;
--
-- N5 (block 399, workout 2482)
--   update public.workouts set
--     description = '2875m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2875}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 2875, recovery_amount = 0,
--     longest_bout = 2875, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2482;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":2875}],"version":1}'::jsonb,
--     target_volume_meters = 2875,
--     target_duration_seconds = null,
--     zone_volume_meters = 2875,
--     notes = 'Base aeróbica (marco Cejuela). structure = serie principal; cal/enfriamiento aparte.'
--   where id = 399;
--
-- N6 (block 468, workout 2557)
--   update public.workouts set
--     description = '3075m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3075}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 3075, recovery_amount = 0,
--     longest_bout = 3075, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2557;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3075}],"version":1}'::jsonb,
--     target_volume_meters = 3075,
--     target_duration_seconds = null,
--     zone_volume_meters = 3075,
--     notes = 'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.'
--   where id = 468;
--
-- N7 (block 477, workout 2566)
--   update public.workouts set
--     description = '3325m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3325}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 3325, recovery_amount = 0,
--     longest_bout = 3325, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2566;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3325}],"version":1}'::jsonb,
--     target_volume_meters = 3325,
--     target_duration_seconds = null,
--     zone_volume_meters = 3325,
--     notes = 'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.'
--   where id = 477;
--
-- N8 (block 400, workout 2483)
--   update public.workouts set
--     description = '3550m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3550}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 3550, recovery_amount = 0,
--     longest_bout = 3550, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2483;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3550}],"version":1}'::jsonb,
--     target_volume_meters = 3550,
--     target_duration_seconds = null,
--     zone_volume_meters = 3550,
--     notes = 'Base aeróbica (marco Cejuela). structure = serie principal; cal/enfriamiento aparte.'
--   where id = 400;
--
-- N9 (block 495, workout 2584)
--   update public.workouts set
--     description = '3750m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3750}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 3750, recovery_amount = 0,
--     longest_bout = 3750, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2584;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":3750}],"version":1}'::jsonb,
--     target_volume_meters = 3750,
--     target_duration_seconds = null,
--     zone_volume_meters = 3750,
--     notes = 'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.'
--   where id = 495;
--
-- N10 (block 504, workout 2593)
--   update public.workouts set
--     description = '4000m continuo Z2',
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":4000}],"version":1}'::jsonb,
--     structure_status = 'manual',
--     source = 'machine_generated',
--     execution_notes = null,
--     measure_unit = 'm',
--     zone_amount = 4000, recovery_amount = 0,
--     longest_bout = 4000, pieces = 1,
--     density = 1, continuity = 1, hardness = 1
--   where id = 2593;
--   update public.workout_blocks set
--     structure = '{"steps":[{"type":"interval","target":{"zone":"Z2"},"distance_m":4000}],"version":1}'::jsonb,
--     target_volume_meters = 4000,
--     target_duration_seconds = null,
--     zone_volume_meters = 4000,
--     notes = 'Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.'
--   where id = 504;
--

-- ============================================================================
-- COMPROBACIÓN
-- ============================================================================
--   select wb.level_id, w.description, w.zone_amount, w.pieces, wb.target_volume_meters
--     from workout_blocks wb join workouts w on w.block_id = wb.id
--    where wb.id in (398,432,441,450,399,468,477,400,495,504)
--    order by wb.level_id;
-- Los diez tienen que salir con serie (no «continuo») y volumen 1.200→2.800.
