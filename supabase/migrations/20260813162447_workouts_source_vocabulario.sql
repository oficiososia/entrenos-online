-- ---------------------------------------------------------------------------
-- VOCABULARIO DE PROCEDENCIA en `workouts.source`
--
-- Espejo SQL de `lib/library/version-lineage.ts`. Si añades un valor allí,
-- añádelo aquí — y al revés.
--
-- ESTA MIGRACIÓN NO TOCA NI UNA FILA. Solo ENSANCHA el CHECK para que el
-- vocabulario nuevo se pueda escribir. Es puramente permisiva: todo lo que
-- valía antes sigue valiendo, ninguna fila existente cambia, y el rollback es
-- una línea. El reetiquetado de las 3.064 filas con `source` NULL vive aparte, en
--   supabase/migrations/20260827164425_workouts_source_backfill.sql
-- y lo decidió el entrenador, no esta migración.
--
-- ACTUALIZADO 2026-08-29: aquí ponía «SIN APLICAR» y el fichero se citaba con su
-- nombre viejo, `PROPUESTA_NO_APLICADA_workouts_source_backfill.sql`. Las dos
-- cosas son falsas desde el 2026-08-27: el backfill se aplicó (versión
-- 20260827164425) y hoy quedan **0 filas de `workouts` con `source IS NULL`**.
-- OJO: el `comment on column` de más abajo —que YA ESTÁ ESCRITO EN LA BASE— sigue
-- diciendo «pendiente del backfill». Se deja tal cual a propósito: este fichero
-- documenta lo que se ejecutó, y cambiar el literal sin correr nada dejaría el
-- repo afirmando algo que la base no dice.
--
-- ---------------------------------------------------------------------------
-- EL PROBLEMA, medido
-- ---------------------------------------------------------------------------
-- La convención era «`source` con valor = generado; NULL = del entrenador».
-- Es falsa. Contando el 2026-08-13: 3.064 de 3.416 filas tienen `source` NULL,
-- y de esas 90 las escribieron dos migraciones de siembra de este mismo repo
-- (20260625170000_seed_z1_z2_aerobic_base.sql, a las 14:47:22, y
-- 20260625180000_families_z1_z2_aerobic_base.sql, a las 17:01:38). Son
-- marcadores de volumen («1500m continuo Z1») interpolados linealmente de N1 a
-- N10, con `structure_status='manual'` y nombre de bloque de plantilla
-- («Natación suave (recuperación) N1»). Cuatro firmas independientes: ráfaga de
-- inserción de un segundo, descripción de generador, estado 'manual' y nombre
-- de plantilla. NULL no quería decir «suyo»; quería decir «nadie lo apuntó».
--
-- Y al revés: de las 37 filas con `source='coach'`, 14 no son prescripciones
-- sino marcadores de volumen, y 10 de esas 14 (975/1350/1650/1750/1900 m
-- continuos en Z4) VIOLAN la restricción dura de su propio documento de
-- doctrina — `docs/metodologias/umbral-natacion-z4.md` §«Máximo CONTINUO en
-- umbral»: un tramo continuo de Z4 en un main repetible ≤ ~800 m, y por encima
-- de ~600 m hay que fraccionar. El sistema afirma hoy que el entrenador
-- prescribió 1.900 m continuos de umbral. No lo hizo.
--
-- ---------------------------------------------------------------------------
-- POR QUÉ SIETE VALORES Y NO TRES
-- ---------------------------------------------------------------------------
-- Dos distinciones que el vocabulario viejo no sabía expresar, cada una con un
-- caso real del 2026-08-13 detrás:
--
--   ESCRIBIRLO ≠ APROBARLO. La cuadrícula autocompletada y la importación de
--   TrainingPeaks proponen y el entrenador acepta. Con un solo valor 'coach',
--   dentro de un mes «lo aprobé con prisa» se lee igual que «lo escribí yo».
--
--   INVENTAR ≠ COMPONER. Los 5 calentamientos de
--   20260812210000_compose_swim_warmups_from_his_series.sql no se inventaron:
--   pegan series REALES suyas, copiadas literales. Hoy esa diferencia existe
--   solo como PROSA dentro del campo `notes` («COMPUESTO — él NO escribió este
--   calentamiento»). Prosa no se consulta, no se pinta y no se puede exigir.
-- ---------------------------------------------------------------------------

do $$
begin
  alter table public.workouts drop constraint if exists workouts_source_check;

  alter table public.workouts
    add constraint workouts_source_check
    check (
      source is null
      or source in (
        -- vocabulario nuevo
        'coach_authored',
        'coach_dictated',
        'coach_imported',
        'coach_approved',
        'machine_generated',
        'machine_composed',
        'unknown',
        -- vocabulario heredado: sigue vivo hasta que el entrenador decida
        -- aplicar el backfill. Ninguna ruta de escritura del repo produce ya
        -- estos tres valores.
        'coach',
        'llm_variation',
        'voice'
      )
    );
end $$;

comment on column public.workouts.source is
  'DE DÓNDE VIENE esta fila. Espejo de lib/library/version-lineage.ts. '
  'coach_authored = lo tecleó el entrenador en la app. '
  'coach_dictated = lo dictó por voz. '
  'coach_imported = transcrito literal de su material (Excel, fotos): lo escribió él, fuera de la app. '
  'coach_approved = lo propuso la máquina y él lo aceptó — REVISADO por él, NO escrito por él; la distinción con coach_authored es el motivo de existir de este vocabulario. '
  'machine_generated = lo generó la máquina, nadie lo ha revisado. '
  'machine_composed = lo montó la máquina pegando series REALES suyas, copiadas literales: la combinación es de la máquina, el contenido es de él. '
  'unknown = no se pudo determinar. Es un DATO, y es lo contrario de NULL: NULL era una convención que afirmaba en falso que la fila era del entrenador. '
  'coach/llm_variation/voice = vocabulario heredado, pendiente del backfill (PROPUESTA_NO_APLICADA_workouts_source_backfill.sql).';

create index if not exists workouts_source_idx on public.workouts (source);

-- ---------------------------------------------------------------------------
-- El ÚLTIMO camino de escritura que quedaba sin declarar procedencia
-- ---------------------------------------------------------------------------
-- `create_workout_and_assign` es la RPC que corre cuando el entrenador ACEPTA
-- una propuesta de entreno del copiloto en el chat
-- (app/(app)/chat/proposals-actions.ts → acceptNewWorkoutProposal). Insertaba
-- sin `source`, así que una sugerencia de IA aceptada quedaba indistinguible
-- de un entreno suyo. Es `coach_approved`: contenido de máquina que él ha
-- mirado y ha dicho que sí.
--
-- Los demás caminos se cierran en TypeScript (ver
-- lib/library/catalog-cell-core.ts); este vive en SQL y solo se puede cerrar
-- aquí. Se reemplaza SOLO el INSERT de `workouts`; el resto del cuerpo queda
-- igual, por eso abajo va el CREATE OR REPLACE completo tal y como está en
-- 20260606065418 salvo esa lista de columnas.
-- ---------------------------------------------------------------------------

-- Cuerpo COPIADO LITERAL de 20260606065418_rpc_create_workout_and_assign.sql.
-- La ÚNICA diferencia son las dos líneas marcadas con «[procedencia]» en el
-- paso 4. Si algún día cambia aquella RPC, hay que volver a copiarla aquí.

CREATE OR REPLACE FUNCTION public.create_workout_and_assign(p_proposal_id uuid)
 RETURNS TABLE(workout_id integer, assignment_id uuid)
 LANGUAGE plpgsql
AS $function$
declare
  v_proposal record;
  v_workout_id integer;
  v_assignment_id uuid;
  v_meta jsonb;
  v_structure jsonb;
  v_discipline_id smallint;
  v_zone_id smallint;
  v_objective_id smallint;
  v_level_id smallint;
  v_block_id integer;
  v_tag_id smallint;
  v_tag_code text;
begin
  -- 1. Lee la propuesta (verifica pertenencia via user_id = auth.uid())
  select * into v_proposal
  from public.ai_workout_proposals
  where id = p_proposal_id and user_id = auth.uid();

  if not found then
    raise exception 'Proposal not found or access denied';
  end if;

  v_meta := v_proposal.proposed_workout_meta;
  v_structure := v_proposal.proposed_workout_structure;

  if v_meta is null or v_structure is null then
    raise exception 'Proposal has no proposed workout structure';
  end if;

  -- 2. Resuelve IDs de catalogos
  select id into v_discipline_id
    from public.disciplines where code = (v_meta->>'discipline_code');

  select id into v_zone_id
    from public.zones
    where code = (v_meta->>'primary_zone')
      and discipline_id = v_discipline_id
    limit 1;

  select id into v_objective_id
    from public.objectives
    where code = coalesce(v_meta->>'objective_code', 'mantenimiento');

  select id into v_level_id
    from public.athlete_levels
    where n = coalesce((v_meta->>'level_n')::integer, 5);

  if v_discipline_id is null then
    raise exception 'Invalid discipline code: %', (v_meta->>'discipline_code');
  end if;
  if v_zone_id is null then
    raise exception 'Invalid zone code: % for discipline: %', (v_meta->>'primary_zone'), (v_meta->>'discipline_code');
  end if;
  if v_objective_id is null then
    select id into v_objective_id from public.objectives limit 1;
  end if;
  if v_level_id is null then
    select id into v_level_id from public.athlete_levels order by n limit 1;
  end if;

  -- 3. Crea el workout_block (la "plantilla" canonica)
  insert into public.workout_blocks (
    discipline_id,
    zone_id,
    objective_id,
    level_id,
    target_duration_seconds,
    notes
  )
  values (
    v_discipline_id,
    v_zone_id,
    v_objective_id,
    v_level_id,
    coalesce((v_meta->>'total_duration_s')::integer, 3600),
    coalesce(v_structure->>'description', 'Workout generado por IA')
  )
  returning id into v_block_id;

  -- 4. Crea el workout (variacion 0 del bloque recien creado)
  insert into public.workouts (
    block_id,
    variation_index,
    description,
    structure,
    structure_status,
    source                                    -- [procedencia] columna nueva
  )
  values (
    v_block_id,
    0,
    coalesce(v_structure->>'description', v_structure->>'name', 'Workout sugerido por IA'),
    v_structure,
    'parsed',
    'coach_approved'                          -- [procedencia] la IA propuso, el entrenador aceptó
  )
  returning id into v_workout_id;

  -- 5. Tags propuestos (si vienen en meta.tags)
  if v_meta ? 'tags' then
    for v_tag_code in select jsonb_array_elements_text(v_meta->'tags')
    loop
      select id into v_tag_id from public.workout_tags where code = v_tag_code;
      if v_tag_id is not null then
        insert into public.workout_tag_assignments (block_id, tag_id, source)
        values (v_block_id, v_tag_id, 'ai_suggested')
        on conflict do nothing;
      end if;
    end loop;
  end if;

  -- 6. Crea la workout_assignment
  insert into public.workout_assignments (
    microcycle_id,
    workout_id,
    scheduled_date,
    scheduled_time,
    status
  )
  values (
    v_proposal.microcycle_id,
    v_workout_id,
    v_proposal.scheduled_date,
    v_proposal.scheduled_time,
    'planned'
  )
  returning id into v_assignment_id;

  -- 7. Marca propuesta como accepted
  update public.ai_workout_proposals
  set status = 'accepted',
      assignment_id = v_assignment_id,
      workout_id = v_workout_id,
      decided_at = now()
  where id = p_proposal_id;

  return query select v_workout_id, v_assignment_id;
end;
$function$;

grant execute on function public.create_workout_and_assign(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- ROLLBACK
-- ---------------------------------------------------------------------------
-- No hay datos que revertir: esta migración no escribe filas. Para volver al
-- CHECK anterior (solo si NINGUNA fila lleva ya un valor nuevo — compruébalo
-- con el select de abajo, tiene que dar 0):
--
--   select count(*) from public.workouts
--    where source in ('coach_authored','coach_dictated','coach_imported',
--                     'coach_approved','machine_generated','machine_composed',
--                     'unknown');
--
--   drop index if exists public.workouts_source_idx;
--   alter table public.workouts drop constraint if exists workouts_source_check;
--   alter table public.workouts
--     add constraint workouts_source_check
--     check (source is null or source in ('coach','llm_variation','voice'));
-- ---------------------------------------------------------------------------
