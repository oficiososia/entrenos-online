-- G5: Update accept_proposal_atomic and accept_batch_atomic so that proposals
-- carrying a session_id create a workout_assignments row with that session
-- (and workout_id NULL). Proposals with just a workout_id keep the legacy
-- behaviour.

create or replace function public.accept_proposal_atomic(p_proposal_id uuid)
returns uuid
language plpgsql
as $function$
declare
  v_proposal      public.ai_workout_proposals%rowtype;
  v_assignment_id uuid;
begin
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

  if v_proposal.session_id is not null then
    insert into public.workout_assignments (
      microcycle_id, scheduled_date, scheduled_time,
      workout_id, session_id, status
    ) values (
      v_proposal.microcycle_id,
      v_proposal.scheduled_date,
      v_proposal.scheduled_time,
      null,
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
      v_proposal.workout_id,
      'planned'
    )
    returning id into v_assignment_id;
  end if;

  update public.ai_workout_proposals
     set status = 'accepted',
         assignment_id = v_assignment_id,
         decided_at = now()
   where id = p_proposal_id;

  return v_assignment_id;
end;
$function$;

create or replace function public.accept_batch_atomic(p_batch_id uuid)
returns table(proposal_id uuid, assignment_id uuid)
language plpgsql
as $function$
declare
  v_proposal      public.ai_workout_proposals%rowtype;
  v_assignment_id uuid;
begin
  for v_proposal in
    select *
      from public.ai_workout_proposals
     where batch_id = p_batch_id
       and user_id = auth.uid()
       and status = 'pending'
     order by scheduled_date asc
     for update
  loop
    if v_proposal.session_id is not null then
      insert into public.workout_assignments (
        microcycle_id, scheduled_date, scheduled_time,
        workout_id, session_id, status
      ) values (
        v_proposal.microcycle_id,
        v_proposal.scheduled_date,
        v_proposal.scheduled_time,
        null,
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
        v_proposal.workout_id,
        'planned'
      )
      returning id into v_assignment_id;
    end if;

    update public.ai_workout_proposals
       set status = 'accepted',
           assignment_id = v_assignment_id,
           decided_at = now()
     where id = v_proposal.id;

    proposal_id := v_proposal.id;
    assignment_id := v_assignment_id;
    return next;
  end loop;
end;
$function$;
