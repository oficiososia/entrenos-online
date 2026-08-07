-- Familia nueva: rodaje Z1 con progresivos (carrera).
--
-- Extraída del histórico del entrenador, no inventada. 24 sesiones de la
-- temporada 2025-26 (el 19,7% de su carrera) con los tres actos y NINGÚN
-- bloque principal — él las confirmó: son un tipo de rodaje, Z1 por función,
-- con progresivos cortos dentro "por no hacer todo continuo".
--
-- Esqueleto único, dosis variable:  N' suaves + Mx40" progresivos + P' suaves
--
-- Dato que separa este objeto del calentamiento y que justifica la familia:
-- `6x40" progresivos` aparece 21 veces en 2025-26 y NUNCA antes de un día de
-- calidad. Vive solo en los rodajes fáciles. El mismo texto que en un día de
-- series sería un puente, aquí es el contenido.
-- (`historico-tp\analisis-zona-calentamiento\carrera\informe.md`)
--
-- OBJETIVO = `mantenimiento`. La coordenada (disciplina, zona, objetivo,
-- nivel) es ÚNICA y `carrera × Z1 × desarrollo_activar` ya la ocupa la familia
-- "Carrera recuperación" (N1-N10, 30'→60' continuos). Este objeto es distinto:
-- los progresivos mantienen calidad neuromuscular dentro de un rodaje suave,
-- sin añadir carga. Si el entrenador prefiere otro objetivo, es un UPDATE de
-- `objective_id` — nada más depende de esa elección.
--
-- QUÉ NO SE INVENTA (por eso `structure_status = 'partial'`):
--   · El DESCANSO entre progresivos. No lo escribe en ninguna de las 24.
--   · La ZONA de los progresivos. Solo aparece escrita una vez en dos años
--     (`6x30" prog a z5`), y extrapolar de n=1 sería fabricar doctrina.
-- La descripción lleva su literal; la estructura, solo lo que él prescribió.
-- Queda pendiente de curación del entrenador.
--
-- LA REGLA DE ESCALADO (`workout_families.scaling_rule`) copia la convención
-- de su familia hermana "Carrera recuperación" (carrera × Z1): bloque de 4
-- semanas, +8% por semana sobre la base de cada nivel, y descarga al 60% en la
-- cuarta. No se inventa una progresión nueva para un objeto que vive en la
-- misma zona y disciplina. Sin `scaling_rule` la propagación por niveles se
-- aborta, así que no es opcional.
--
-- LA ESCALERA escala por la duración del RODAJE, no por la dosis de
-- progresivos — que es casi invariante en su histórico (6x40" domina). N1-N8
-- usan dosis observadas en sus sesiones; N9 y N10 EXTRAPOLAN por encima de su
-- máximo escrito (40' de preparación) para completar los diez peldaños.

do $$
declare
  v_family uuid := gen_random_uuid();
  v_disc int;
  v_zone int;
  v_obj int;
  v_block int;
  v_owner uuid;
  v_canonical int;
  r record;
begin
  select id into strict v_disc from disciplines where code = 'carrera';
  -- OJO: las zonas van POR DISCIPLINA (hay un Z1 de nado, otro de bici y
  -- otro de carrera). Filtrar solo por `code` devuelve tres filas.
  select id into strict v_zone from zones where code = 'Z1' and discipline_id = v_disc;
  select id into strict v_obj from objectives where code = 'mantenimiento';
  -- Mismo dueño que su familia hermana de carrera × Z1.
  select owner_user_id into v_owner from workout_families
   where discipline_id = v_disc and zone_id = v_zone limit 1;

  -- Cortafuegos: si la coordenada ya estuviera ocupada, abortar antes de
  -- tocar nada. La escalera está curada y no se pisa por accidente.
  if exists (
    select 1 from workout_blocks
    where discipline_id = v_disc and zone_id = v_zone and objective_id = v_obj
  ) then
    raise exception 'carrera x Z1 x mantenimiento ya tiene bloques: abortado';
  end if;

  -- La familia es una fila propia: `workout_blocks.family_id` es una clave
  -- foránea contra `workout_families`.
  insert into workout_families (id, discipline_id, zone_id, objective_id,
                                owner_user_id, name, notes, scaling_rule)
  values (
    v_family, v_disc, v_zone, v_obj, v_owner,
    'Rodaje Z1 con progresivos',
    'Extraída de 24 sesiones reales de 2025-26 (19,7% de su carrera). Los progresivos van SIN zona ni descanso prescritos: no los escribe. Pendiente de curación.',
    jsonb_build_object(
      'dimension', 'duration_s',
      'weeks', 4,
      'deload_week', 4,
      'deload_pct', 0.6,
      'by_level', jsonb_build_object()
    )
  );

  for r in
    select * from (values
      -- nivel, rodaje_s, reps, cierre_s, extrapolado
      (1,   600, 4,  300, false),
      (2,   900, 6,  300, false),
      (3,  1200, 6,  300, false),
      (4,  1500, 6,  300, false),
      (5,  1800, 6,  300, false),
      (6,  1800, 6,  600, false),
      (7,  2100, 6,  600, false),
      (8,  2400, 6,  600, false),
      (9,  2700, 8,  600, true),
      (10, 3000, 8,  600, true)
    ) as t(nivel, rodaje_s, reps, cierre_s, extrapolado)
  loop
    insert into workout_blocks (
      discipline_id, zone_id, objective_id, level_id, family_id,
      name, target_duration_seconds, notes
    ) values (
      v_disc, v_zone, v_obj, r.nivel, v_family,
      format('Rodaje Z1 con progresivos N%s', r.nivel),
      r.rodaje_s + (r.reps * 40) + r.cierre_s,
      case when r.extrapolado
        then 'Peldaño EXTRAPOLADO: por encima del rodaje mas largo que el entrenador tiene escrito (40 min). Revisar.'
        else 'Dosis observada en el historico 2025-26.'
      end
    ) returning id into v_block;

    -- La regla de escalado se rellena nivel a nivel con la misma pendiente
    -- que la familia hermana: +8% semanal sobre la base del peldaño.
    update workout_families
       set scaling_rule = jsonb_set(
             scaling_rule, array['by_level', format('N%s', r.nivel)],
             jsonb_build_object(
               'base', r.rodaje_s + (r.reps * 40) + r.cierre_s,
               'increment', round((r.rodaje_s + (r.reps * 40) + r.cierre_s) * 0.08)
             ), true)
     where id = v_family;

    if r.nivel = 10 then
      v_canonical := v_block;
    end if;

    insert into workouts (
      block_id, variation_index, description, structure_status,
      peldano_locked, source, measure_unit, structure
    ) values (
      v_block, 1,
      format('%s'' suaves + %sx40" progresivos + %s'' suaves',
             r.rodaje_s / 60, r.reps, r.cierre_s / 60),
      'partial',
      false,
      'coach',
      's',
      jsonb_build_object(
        'version', 1,
        'steps', jsonb_build_array(
          jsonb_build_object('type', 'interval', 'target', jsonb_build_object('zone', 'Z1'), 'duration_s', r.rodaje_s),
          -- Sin `target` y sin `rest`: el entrenador no prescribe ni la zona
          -- de los progresivos ni el descanso entre ellos.
          jsonb_build_object('type', 'repeat', 'reps', r.reps, 'children', jsonb_build_array(
            jsonb_build_object('type', 'interval', 'duration_s', 40, 'note', 'progresivo')
          )),
          jsonb_build_object('type', 'interval', 'target', jsonb_build_object('zone', 'Z1'), 'duration_s', r.cierre_s)
        )
      )
    );
  end loop;

  -- N10 es el peldaño canónico que ata la familia, igual que en las demás.
  update workout_families set canonical_block_id = v_canonical where id = v_family;
end $$;
