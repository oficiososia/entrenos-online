-- Linaje de variaciones de workout + persistencia de propuestas "nuevo workout".
--
-- Motivación: las propuestas de tipo `new_workout_suggestion` (copiloto de chat
-- y, en el futuro, dictado por voz) NO tenían forma de materializarse como un
-- `workouts` real en catálogo. `proposals-actions.ts` ya llamaba a la RPC
-- `create_workout_and_assign(p_proposal_id)` pero esa función NO existía en
-- ninguna migración (hueco confirmado). Tampoco había linaje que ligara una
-- variación generada por LLM/voz con su workout base ni con la propuesta origen.
--
-- Esta migración:
--   1. Añade linaje a `workouts`: parent_workout_id (workout base) + source
--      ('coach' | 'llm_variation' | 'voice').
--   2. Crea la función `create_workout_and_assign` que, en una transacción:
--      - resuelve discipline/zone/objective/level desde proposed_workout_meta,
--      - reutiliza o crea el `workout_blocks` (clave natural disc/zone/obj/level),
--      - inserta el `workouts` con el siguiente variation_index del bloque,
--        fijando parent_workout_id + source + structure + structure_status +
--        description,
--      - crea el `workout_assignment` (workout recién creado),
--      - marca la propuesta accepted y le fija workout_id + assignment_id.
--
-- Convención: SECURITY INVOKER => la RLS del coach aplica como en el resto de
-- RPCs de propuestas (accept_proposal_atomic, accept_batch_atomic). El insert de
-- workout_assignments NO fija user_id: la columna tiene default auth.uid() (ver
-- accept_proposal_atomic, que tampoco lo fija).

/* -------------------------------------------------------------------------- */
/* 1. Linaje en workouts                                                      */
/* -------------------------------------------------------------------------- */

alter table public.workouts
  add column if not exists parent_workout_id int
    references public.workouts(id) on delete set null;

alter table public.workouts
  add column if not exists source text;

-- Check suave (forgiving): permite NULL (catálogo histórico) y los 3 orígenes
-- conocidos. No rompe inserts existentes que no fijan source.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workouts_source_check'
  ) then
    alter table public.workouts
      add constraint workouts_source_check
      check (source is null or source in ('coach', 'llm_variation', 'voice'));
  end if;
end $$;

create index if not exists workouts_parent_workout_id_idx
  on public.workouts (parent_workout_id);

comment on column public.workouts.parent_workout_id is
  'Workout base del que deriva esta variación (LLM/voz). NULL = workout original de catálogo.';
comment on column public.workouts.source is
  'Origen del workout: coach | llm_variation | voice. NULL = histórico/catálogo.';

/* -------------------------------------------------------------------------- */
/* 2. create_workout_and_assign                                               */
/* -------------------------------------------------------------------------- */

-- Firma EXACTA que ya usa proposals-actions.ts:
--   supabase.rpc('create_workout_and_assign', { p_proposal_id })
-- Devuelve un objeto JSON { workout_id, assignment_id } (la action lee
-- result.workout_id y result.assignment_id).
create or replace function public.create_workout_and_assign(
  p_proposal_id uuid,
  p_source text default 'llm_variation',
  p_parent_workout_id int default null
)
returns json
language plpgsql
security invoker
as $function$
declare
  v_proposal      public.ai_workout_proposals%rowtype;
  v_meta          jsonb;
  v_structure     jsonb;
  v_discipline_id int;
  v_zone_id       int;
  v_objective_id  int;
  v_level_id      int;
  v_family_id     uuid;
  v_block_id      int;
  v_variation_idx int;
  v_description   text;
  v_name          text;
  v_workout_id    int;
  v_assignment_id uuid;
begin
  -- 1. Cargar la propuesta (RLS owner) y bloquearla.
  select * into v_proposal
  from public.ai_workout_proposals
  where id = p_proposal_id
    and user_id = auth.uid()
    and status = 'pending'
  for update;

  if v_proposal.id is null then
    raise exception 'proposal_not_found_or_not_pending'
      using errcode = 'P0002';
  end if;

  v_meta      := coalesce(v_proposal.proposed_workout_meta, '{}'::jsonb);
  v_structure := v_proposal.proposed_workout_structure;

  -- Solo propuestas de "nuevo workout" traen estructura propuesta. Si no hay
  -- estructura, esta no es una propuesta materializable a catálogo.
  if v_structure is null then
    raise exception 'not_a_new_workout_proposal'
      using errcode = 'P0004';
  end if;

  -- 2. Resolver FKs desde los códigos del meta.
  --    meta = { discipline_code, primary_zone, level_n, objective_code, name }
  select id into v_discipline_id
  from public.disciplines
  where code = (v_meta->>'discipline_code');

  if v_discipline_id is null then
    raise exception 'discipline_not_resolved: %', (v_meta->>'discipline_code')
      using errcode = 'P0005';
  end if;

  select id into v_zone_id
  from public.zones
  where code = (v_meta->>'primary_zone')
    and discipline_id = v_discipline_id;

  select id into v_objective_id
  from public.objectives
  where code = (v_meta->>'objective_code');

  -- level_n -> athlete_levels.id (default N1 si no viene).
  select id into v_level_id
  from public.athlete_levels
  where n = coalesce((v_meta->>'level_n')::int, 1);

  if v_zone_id is null or v_objective_id is null or v_level_id is null then
    raise exception 'block_dimensions_not_resolved (zone=%, objective=%, level=%)',
      (v_meta->>'primary_zone'), (v_meta->>'objective_code'), (v_meta->>'level_n')
      using errcode = 'P0006';
  end if;

  v_name := coalesce(
    v_meta->>'name',
    v_structure->>'name',
    'Workout IA'
  );

  -- 3. Reutilizar o crear el workout_block (clave natural disc/zone/obj/level).
  select id, family_id into v_block_id, v_family_id
  from public.workout_blocks
  where discipline_id = v_discipline_id
    and zone_id       = v_zone_id
    and objective_id  = v_objective_id
    and level_id      = v_level_id
  limit 1;

  if v_block_id is null then
    insert into public.workout_blocks (
      discipline_id, zone_id, objective_id, level_id,
      name, notes, owner_user_id
    ) values (
      v_discipline_id, v_zone_id, v_objective_id, v_level_id,
      v_name,
      'Bloque creado al materializar una propuesta de IA.',
      auth.uid()
    )
    returning id, family_id into v_block_id, v_family_id;
  end if;

  -- 4. Descripción legible (la columna workouts.description es NOT NULL).
  v_description := coalesce(
    nullif(v_structure->>'description', ''),
    nullif(v_name, ''),
    'Workout generado por IA'
  );

  -- 5. Siguiente variation_index para ese bloque (forgiving: evita colisión con
  --    la unique (block_id, variation_index) sin asumir nada del peldaño).
  select coalesce(max(variation_index), 0) + 1 into v_variation_idx
  from public.workouts
  where block_id = v_block_id;

  -- 6. Insertar el workout con linaje + estructura.
  insert into public.workouts (
    block_id, variation_index, description,
    structure, structure_status,
    parent_workout_id, source
  ) values (
    v_block_id, v_variation_idx, v_description,
    v_structure, 'manual',
    p_parent_workout_id, coalesce(p_source, 'llm_variation')
  )
  returning id into v_workout_id;

  -- 7. Crear la asignación (workout recién creado). NO fijamos user_id: la
  --    columna tiene default auth.uid() (igual que accept_proposal_atomic).
  if v_proposal.session_id is not null then
    insert into public.workout_assignments (
      microcycle_id, scheduled_date, scheduled_time,
      workout_id, session_id, status
    ) values (
      v_proposal.microcycle_id,
      v_proposal.scheduled_date,
      v_proposal.scheduled_time,
      v_workout_id,
      v_proposal.session_id,
      'planned'
    )
    returning id into v_assignment_id;
  else
    insert into public.workout_assignments (
      microcycle_id, scheduled_date, scheduled_time,
      workout_id, status
    ) values (
      v_proposal.microcycle_id,
      v_proposal.scheduled_date,
      v_proposal.scheduled_time,
      v_workout_id,
      'planned'
    )
    returning id into v_assignment_id;
  end if;

  -- 8. Marcar la propuesta accepted y enlazar workout + assignment.
  update public.ai_workout_proposals
     set status        = 'accepted',
         workout_id    = v_workout_id,
         assignment_id = v_assignment_id,
         decided_at    = now()
   where id = p_proposal_id;

  return json_build_object(
    'workout_id', v_workout_id,
    'assignment_id', v_assignment_id
  );
end;
$function$;

grant execute on function
  public.create_workout_and_assign(uuid, text, int) to authenticated;

comment on function public.create_workout_and_assign(uuid, text, int) is
  'Materializa una propuesta new_workout_suggestion: reutiliza/crea el workout_block, inserta un workouts con linaje (parent_workout_id + source) y siguiente variation_index, crea el workout_assignment y marca la propuesta accepted. Devuelve { workout_id, assignment_id }.';
