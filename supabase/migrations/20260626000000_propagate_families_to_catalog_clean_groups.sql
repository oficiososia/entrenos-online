-- ============================================================================
-- Migración: Propagar familias a todos los grupos limpios del catálogo
-- 20260626000000_propagate_families_to_catalog_clean_groups.sql
--
-- ESTRATEGIA:
--   Para cada grupo (discipline_id, zone_id, objective_id) SIN family_id y
--   sin incompatibilidades estructurales, se:
--     1. Inserta una workout_family (owner_user_id=NULL = seed)
--        usando NOT EXISTS guard (el UNIQUE no dispara con NULL=NULL en Postgres)
--     2. Actualiza workout_blocks de ese grupo con family_id + level_locked=true
--
-- EXCLUIDOS (grupos ambiguos — incompatibilidad interval/repeat en primer step):
--   - Natación Z6 "Habilidad de mantener" (disc=1, zone=16, obj=3) — 10 bloques
--   - Natación Z8 "Mantenimiento"          (disc=1, zone=22, obj=1) — 6 bloques
--   - Carrera Z5  "Mantenimiento"           (disc=3, zone=15, obj=1) — 10 bloques
--   - Carrera Z6  "Mantenimiento"           (disc=3, zone=18, obj=1) — 10 bloques
--   - Carrera Z6  "Activar y recuperar"     (disc=3, zone=18, obj=2) — 10 bloques
--   - Carrera Z8  "Desarrollo"              (disc=3, zone=24, obj=5) — 8 bloques
--
-- RESULTADO ESPERADO:
--   - 29 familias nuevas creadas (+ las 10 ya existentes = 39 total)
--   - 248 bloques vinculados (+ los 90 ya vinculados = 338 total)
--   - 54 bloques excluidos (6 grupos ambiguos) pendientes de revisión manual
--
-- NO se modifica structure de ningún bloque.
-- NO se tocan los 90 bloques que ya tienen family_id.
-- La migración es IDEMPOTENTE: re-ejecutarla es segura.
-- ============================================================================

DO $$
DECLARE
  v_family_id uuid;
  v_canonical_id integer;
BEGIN

  -- ============================================================
  -- Helper: para cada grupo limpio, insert family + update blocks
  -- ============================================================

  -- Natación Z5 Activar y recuperar (disc=1, zone=13, obj=2)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb
  JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=13 AND wb.objective_id=2 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 13, 2, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=13 AND o.id=2)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=13 AND f.objective_id=2 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN
      SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=13 AND f.objective_id=2 AND f.owner_user_id IS NULL LIMIT 1;
    END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true
    WHERE discipline_id=1 AND zone_id=13 AND objective_id=2 AND family_id IS NULL;
  END IF;

  -- Natación Z5 Habilidad de mantener (disc=1, zone=13, obj=3)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=13 AND wb.objective_id=3 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 13, 3, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=13 AND o.id=3)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=13 AND f.objective_id=3 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=13 AND f.objective_id=3 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=13 AND objective_id=3 AND family_id IS NULL;
  END IF;

  -- Natación Z5 Mantenimiento (disc=1, zone=13, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=13 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 13, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=13 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=13 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=13 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=13 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Natación Z6 Activar y recuperar (disc=1, zone=16, obj=2)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=16 AND wb.objective_id=2 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 16, 2, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=16 AND o.id=2)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=16 AND f.objective_id=2 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=16 AND f.objective_id=2 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=16 AND objective_id=2 AND family_id IS NULL;
  END IF;

  -- Natación Z6 Mantenimiento (disc=1, zone=16, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=16 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 16, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=16 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=16 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=16 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=16 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Natación Z6 Progresión a máximo volumen de zona (disc=1, zone=16, obj=4)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=16 AND wb.objective_id=4 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 16, 4, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=16 AND o.id=4)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=16 AND f.objective_id=4 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=16 AND f.objective_id=4 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=16 AND objective_id=4 AND family_id IS NULL;
  END IF;

  -- Natación Z7 Desarrollo (disc=1, zone=19, obj=5)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=19 AND wb.objective_id=5 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 19, 5, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=19 AND o.id=5)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=19 AND f.objective_id=5 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=19 AND f.objective_id=5 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=19 AND objective_id=5 AND family_id IS NULL;
  END IF;

  -- Natación Z7 Mantenimiento (disc=1, zone=19, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=19 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 19, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=19 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=19 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=19 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=19 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Natación Z8 Desarrollo (disc=1, zone=22, obj=5)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=1 AND wb.zone_id=22 AND wb.objective_id=5 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 1, 22, 5, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=1 AND z.id=22 AND o.id=5)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=22 AND f.objective_id=5 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=1 AND f.zone_id=22 AND f.objective_id=5 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=1 AND zone_id=22 AND objective_id=5 AND family_id IS NULL;
  END IF;

  -- EXCLUIDO: Natación Z6 "Habilidad de mantener" (disc=1, zone=16, obj=3) — AMBIGUO (interval vs repeat)
  -- EXCLUIDO: Natación Z8 "Mantenimiento" (disc=1, zone=22, obj=1) — AMBIGUO (repeat vs interval)

  -- ---- Ciclismo ----

  -- Ciclismo Z4 Activar y recuperar (disc=2, zone=11, obj=2) [singleton N10]
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=11 AND wb.objective_id=2 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 11, 2, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=11 AND o.id=2)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=11 AND f.objective_id=2 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=11 AND f.objective_id=2 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=11 AND objective_id=2 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z4 Mantenimiento (disc=2, zone=11, obj=1) [singleton N10]
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=11 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 11, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=11 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=11 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=11 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=11 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z5 Habilidad de mantener (disc=2, zone=14, obj=3) [singleton N10]
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=14 AND wb.objective_id=3 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 14, 3, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=14 AND o.id=3)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=14 AND f.objective_id=3 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=14 AND f.objective_id=3 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=14 AND objective_id=3 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z5 Mantenimiento (disc=2, zone=14, obj=1) [singleton N10]
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=14 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 14, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=14 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=14 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=14 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=14 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z6 Activar y recuperar (disc=2, zone=17, obj=2)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=17 AND wb.objective_id=2 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 17, 2, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=17 AND o.id=2)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=17 AND f.objective_id=2 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=17 AND f.objective_id=2 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=17 AND objective_id=2 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z6 Habilidad de mantener (disc=2, zone=17, obj=3)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=17 AND wb.objective_id=3 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 17, 3, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=17 AND o.id=3)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=17 AND f.objective_id=3 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=17 AND f.objective_id=3 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=17 AND objective_id=3 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z6 Mantenimiento (disc=2, zone=17, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=17 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 17, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=17 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=17 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=17 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=17 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z7 Desarrollo (disc=2, zone=20, obj=5)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=20 AND wb.objective_id=5 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 20, 5, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=20 AND o.id=5)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=20 AND f.objective_id=5 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=20 AND f.objective_id=5 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=20 AND objective_id=5 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z7 Mantenimiento (disc=2, zone=20, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=20 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 20, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=20 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=20 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=20 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=20 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z8 Desarrollo (disc=2, zone=23, obj=5)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=23 AND wb.objective_id=5 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 23, 5, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=23 AND o.id=5)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=23 AND f.objective_id=5 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=23 AND f.objective_id=5 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=23 AND objective_id=5 AND family_id IS NULL;
  END IF;

  -- Ciclismo Z8 Mantenimiento (disc=2, zone=23, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=2 AND wb.zone_id=23 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 2, 23, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=2 AND z.id=23 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=23 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=2 AND f.zone_id=23 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=2 AND zone_id=23 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- ---- Carrera ----

  -- Carrera Z3 Activar y recuperar (disc=3, zone=9, obj=2)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=9 AND wb.objective_id=2 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 9, 2, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=9 AND o.id=2)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=9 AND f.objective_id=2 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=9 AND f.objective_id=2 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=9 AND objective_id=2 AND family_id IS NULL;
  END IF;

  -- Carrera Z3 Mantenimiento (disc=3, zone=9, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=9 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 9, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=9 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=9 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=9 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=9 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Carrera Z4 Activar y recuperar (disc=3, zone=12, obj=2)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=12 AND wb.objective_id=2 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 12, 2, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=12 AND o.id=2)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=12 AND f.objective_id=2 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=12 AND f.objective_id=2 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=12 AND objective_id=2 AND family_id IS NULL;
  END IF;

  -- Carrera Z4 Habilidad de mantener (disc=3, zone=12, obj=3)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=12 AND wb.objective_id=3 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 12, 3, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=12 AND o.id=3)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=12 AND f.objective_id=3 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=12 AND f.objective_id=3 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=12 AND objective_id=3 AND family_id IS NULL;
  END IF;

  -- Carrera Z4 Mantenimiento (disc=3, zone=12, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=12 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 12, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=12 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=12 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=12 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=12 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Carrera Z5 Activar y recuperar (disc=3, zone=15, obj=2)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=15 AND wb.objective_id=2 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 15, 2, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=15 AND o.id=2)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=15 AND f.objective_id=2 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=15 AND f.objective_id=2 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=15 AND objective_id=2 AND family_id IS NULL;
  END IF;

  -- EXCLUIDO: Carrera Z5 "Mantenimiento" (disc=3, zone=15, obj=1) — AMBIGUO (repeat vs interval)
  -- EXCLUIDO: Carrera Z6 "Mantenimiento" (disc=3, zone=18, obj=1) — AMBIGUO (repeat vs interval)
  -- EXCLUIDO: Carrera Z6 "Activar y recuperar" (disc=3, zone=18, obj=2) — AMBIGUO (interval vs repeat)

  -- Carrera Z7 Desarrollo (disc=3, zone=21, obj=5)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=21 AND wb.objective_id=5 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 21, 5, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=21 AND o.id=5)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=21 AND f.objective_id=5 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=21 AND f.objective_id=5 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=21 AND objective_id=5 AND family_id IS NULL;
  END IF;

  -- Carrera Z7 Mantenimiento (disc=3, zone=21, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=21 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 21, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=21 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=21 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=21 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=21 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- Carrera Z8 Mantenimiento (disc=3, zone=24, obj=1)
  SELECT wb.id INTO v_canonical_id
  FROM workout_blocks wb JOIN athlete_levels al ON al.id = wb.level_id
  WHERE wb.discipline_id=3 AND wb.zone_id=24 AND wb.objective_id=1 AND wb.family_id IS NULL
  ORDER BY al.n DESC LIMIT 1;
  IF v_canonical_id IS NOT NULL THEN
    INSERT INTO workout_families (id, discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id, name)
    SELECT gen_random_uuid(), 3, 24, 1, NULL, v_canonical_id,
           (SELECT o.name || ' · ' || d.name || ' ' || z.code FROM disciplines d, zones z, objectives o WHERE d.id=3 AND z.id=24 AND o.id=1)
    WHERE NOT EXISTS (SELECT 1 FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=24 AND f.objective_id=1 AND f.owner_user_id IS NULL)
    RETURNING id INTO v_family_id;
    IF v_family_id IS NULL THEN SELECT id INTO v_family_id FROM workout_families f WHERE f.discipline_id=3 AND f.zone_id=24 AND f.objective_id=1 AND f.owner_user_id IS NULL LIMIT 1; END IF;
    UPDATE workout_blocks SET family_id=v_family_id, level_locked=true WHERE discipline_id=3 AND zone_id=24 AND objective_id=1 AND family_id IS NULL;
  END IF;

  -- EXCLUIDO: Carrera Z8 "Desarrollo" (disc=3, zone=24, obj=5) — AMBIGUO (interval vs repeat)

END $$;
