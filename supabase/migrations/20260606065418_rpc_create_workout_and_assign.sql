-- Backfill de la RPC create_workout_and_assign, que vivia solo en la BD remota
-- (aplicada en su dia via MCP, sin fichero local). Este versiona la definicion
-- EXACTA desplegada en remoto (capturada con pg_get_functiondef) para que un
-- rebuild limpio la tenga. Idempotente: create or replace.
--
-- Persiste una propuesta de entreno (ai_workout_proposals) creando el
-- workout_block canonico + workout (variacion 0) + workout_assignment y marcando
-- la propuesta como accepted. Es el RPC que invoca el flujo propuesta->aceptacion
-- del copiloto (app/(app)/chat/proposals-actions.ts).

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

  -- zones table has (id, discipline_id, code): resolve by discipline + zone code
  select id into v_zone_id
    from public.zones
    where code = (v_meta->>'primary_zone')
      and discipline_id = v_discipline_id
    limit 1;

  select id into v_objective_id
    from public.objectives
    where code = coalesce(v_meta->>'objective_code', 'mantenimiento');

  -- athlete_levels uses column 'n' for the numeric level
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
    -- fallback to first available objective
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
    structure_status
  )
  values (
    v_block_id,
    0,
    coalesce(v_structure->>'description', v_structure->>'name', 'Workout sugerido por IA'),
    v_structure,
    'parsed'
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
  --    workout_assignments requires workout_id or custom_description (check constraint)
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
