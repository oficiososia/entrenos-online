-- Borra el bloque 634 (natación · Z4 · desarrollo_generico · N10) y sus 3
-- workouts. No es un nivel de una escalera de 10 -- es una sesión suelta de
-- 3 partes que se importó como si fuera "N10" de una coordenada que en
-- realidad no tiene ninguna otra fila.
--
-- ## La decisión del entrenador
-- Verificación de solo lectura previa (memoria del proyecto entrenos-online,
-- topic_key `catalogo/bloque-512-y-bloques-sin-familia`) le presentó los 115
-- workout_blocks sin family_id agrupados en 13 coordenadas, con el bloque
-- 634 marcado aparte ("no es una escalera de 10 niveles sino una sesión
-- suelta de 3 partes"). Su respuesta, literal: "Todo lo que he visto que son
-- tres partes puedes eliminarlo." Es el único bloque de los 115 con esa
-- forma -- no hay un puñado, hay uno solo.
--
-- ## Por qué es "tres partes" y no una escalera
-- El bloque tiene 3 workouts (variation_index 1/2/3), pero a diferencia de
-- CUALQUIER otro bloque de los 115 -- donde las variaciones son textos
-- ALTERNATIVOS intercambiables de dificultad equivalente (el "peldaño") --
-- aquí cada workout es un ROL DISTINTO de una misma sesión, pensados para
-- hacerse los tres seguidos, no elegir uno:
--   vi=1 (#3663) "4x8' Z4 r=2'"      -- parte principal, umbral Z4
--   vi=2 (#3664) "8x30" Z6 r=45""    -- activación Z6
--   vi=3 (#3665) "2000Z1"            -- continuo Z1
-- measure_unit lo confirma: 's', 's', 'm' -- mezclado, y natación NO mezcla
-- unidad en su modelo (él prescribe en metros; ningún otro bloque de
-- natación entre los 115 usa duration_s como medida principal de una
-- repetición, solo como descanso/send-off, que es normal). Es también el
-- ÚNICO bloque de los 115 con `name` y `notes` poblados -- los 114
-- restantes tienen ambos NULL -- y el único creado fuera de los dos lotes
-- de importación documentados (24-may siembra inicial, 3-ago reimportación
-- MD5-verificada de carrera): este es del 11 de agosto, ayer.
--
-- ## Comprobación de dependencias -- CERO, en las 9 tablas con FK relevante
-- workout_assignments.workout_id, ai_workout_proposals.workout_id,
-- session_segments.workout_id (sobre #3663/#3664/#3665), y
-- workout_tag_assignments.block_id, workout_variations.block_id,
-- mesocycles.peak_block_id, athlete_goal_events.peak_block_id,
-- ai_assignment_decisions.proposed_block_id, .final_block_id,
-- workout_families.canonical_block_id, workouts.parent_workout_id (sobre el
-- bloque 634) -- las 10 en cero. No cuelga ninguna asignación, plan ni
-- propuesta de ningún atleta. Las GUARDIAS de abajo lo vuelven a confirmar
-- en el momento de aplicar, no solo en este análisis previo.
--
-- ## Alcance -- SOLO el bloque 634 y sus 3 workouts
-- No se toca ningún otro bloque de los 115. Los bloques "en tiempo" que el
-- entrenador pidió "quitar de momento" de la propuesta (que, comprobado uno
-- a uno, resultan ser este mismo bloque 634 -- es el único de los 17 de
-- natación con contenido en minutos/segundos en vez de metros) quedan
-- cubiertos por este mismo borrado: no hace falta un cambio de BD aparte
-- para "quitarlos de la propuesta" porque la propuesta vive fuera de la
-- BD (es el agrupamiento por family_id NULL) y dejan de aparecer en ella en
-- cuanto la fila desaparece. No se asigna ninguna familia -- eso sigue
-- pendiente de su aprobación.
--
-- Reversible: scripts/tmp-rollback-delete-bloque-634-tres-partes-20260812.sql (archivo 2026-10-11-scripts-versionados)
-- (snapshot completo tomado antes de aplicar esta migración, statements
-- generados con format('%L', ...) contra el estado real en BD).

do $$
declare
  v_count int;
begin
  -- GUARDIA 1 -- confirma que el bloque 634 sigue en el estado EXACTO
  -- esperado (mismo name/notes autogenerados, mismo target, sin family_id).
  -- Si algo cambió desde el análisis, abortar en vez de borrar a ciegas.
  select count(*) into v_count
  from workout_blocks
  where id = 634
    and family_id is null
    and name = 'Z4 · desarrollo_generico · N10'
    and notes = 'Series de umbral con activación Z6'
    and target_duration_seconds = 2400
    and target_volume_meters is null;
  if v_count <> 1 then
    raise exception 'Abortado: el bloque 634 no está en el estado esperado (family_id NULL, name/notes/target sin cambios). Revisar antes de continuar.';
  end if;

  -- GUARDIA 2 -- confirma los 3 workouts exactos (ids, orden, contenido y
  -- measure_unit mezclado que motiva el borrado).
  select count(*) into v_count
  from workouts
  where block_id = 634
    and id in (3663, 3664, 3665)
    and (
      (id = 3663 and variation_index = 1 and description = '4x8'' Z4 r=2''' and measure_unit = 's')
      or (id = 3664 and variation_index = 2 and description = '8x30" Z6 r=45"' and measure_unit = 's')
      or (id = 3665 and variation_index = 3 and description = '2000Z1' and measure_unit = 'm')
    );
  if v_count <> 3 then
    raise exception 'Abortado: los 3 workouts del bloque 634 no están en el estado esperado (ids/descripciones/measure_unit). Revisar antes de continuar.';
  end if;
  select count(*) into v_count from workouts where block_id = 634;
  if v_count <> 3 then
    raise exception 'Abortado: el bloque 634 tiene % workouts, se esperaban exactamente 3.', v_count;
  end if;

  -- GUARDIA 3 -- re-confirma en el momento de aplicar que sigue sin colgar
  -- nada (asignaciones, propuestas IA, segmentos de sesión, tags,
  -- variaciones, mesociclos, eventos-objetivo, decisiones de asignación IA,
  -- familias, u otro workout que use estos 3 como parent).
  select count(*) into v_count from workout_assignments where workout_id in (3663, 3664, 3665);
  if v_count <> 0 then
    raise exception 'Abortado: hay % workout_assignments sobre los workouts del bloque 634 -- hay que reapuntar a mano antes de continuar.', v_count;
  end if;
  select count(*) into v_count from ai_workout_proposals where workout_id in (3663, 3664, 3665);
  if v_count <> 0 then
    raise exception 'Abortado: hay % ai_workout_proposals sobre los workouts del bloque 634.', v_count;
  end if;
  select count(*) into v_count from session_segments where workout_id in (3663, 3664, 3665);
  if v_count <> 0 then
    raise exception 'Abortado: hay % session_segments sobre los workouts del bloque 634.', v_count;
  end if;
  select count(*) into v_count from workouts where parent_workout_id in (3663, 3664, 3665);
  if v_count <> 0 then
    raise exception 'Abortado: hay % workouts con parent_workout_id apuntando al bloque 634.', v_count;
  end if;
  select count(*) into v_count from workout_tag_assignments where block_id = 634;
  if v_count <> 0 then
    raise exception 'Abortado: hay % workout_tag_assignments sobre el bloque 634.', v_count;
  end if;
  select count(*) into v_count from workout_variations where block_id = 634;
  if v_count <> 0 then
    raise exception 'Abortado: hay % workout_variations sobre el bloque 634.', v_count;
  end if;
  select count(*) into v_count from mesocycles where peak_block_id = 634;
  if v_count <> 0 then
    raise exception 'Abortado: hay % mesocycles usando el bloque 634 como peak_block_id.', v_count;
  end if;
  select count(*) into v_count from athlete_goal_events where peak_block_id = 634;
  if v_count <> 0 then
    raise exception 'Abortado: hay % athlete_goal_events usando el bloque 634 como peak_block_id.', v_count;
  end if;
  select count(*) into v_count from ai_assignment_decisions where proposed_block_id = 634 or final_block_id = 634;
  if v_count <> 0 then
    raise exception 'Abortado: hay % ai_assignment_decisions referenciando el bloque 634.', v_count;
  end if;
  select count(*) into v_count from workout_families where canonical_block_id = 634;
  if v_count <> 0 then
    raise exception 'Abortado: hay % workout_families con el bloque 634 como canonical_block_id.', v_count;
  end if;

  -- PASO 1 -- borrar el bloque 634. workouts.block_id -> workout_blocks.id
  -- es ON DELETE CASCADE: los 3 workouts (#3663/#3664/#3665) se borran
  -- automáticamente con esta única sentencia.
  delete from workout_blocks where id = 634;

  -- GUARDIA FINAL -- confirma que el borrado en cascada funcionó como se
  -- esperaba.
  select count(*) into v_count from workouts where block_id = 634;
  if v_count <> 0 then
    raise exception 'El borrado en cascada no retiró los workouts del bloque 634 (quedan %).', v_count;
  end if;
end $$;
