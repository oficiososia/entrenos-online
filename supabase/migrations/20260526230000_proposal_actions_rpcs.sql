-- RPCs atómicas para aceptar/rechazar/deshacer propuestas de IA.
-- Garantizan que INSERT(workout_assignment) + UPDATE(ai_workout_proposals) ocurren
-- en la misma transacción. SECURITY INVOKER => RLS del coach aplica como siempre.
--
-- Las server actions de Next no pueden envolver INSERT + UPDATE en una transacción
-- a través del cliente Supabase, así que delegamos la atomicidad a estas funciones.

-- 1. accept_proposal_atomic ---------------------------------------------------
create or replace function public.accept_proposal_atomic(p_proposal_id uuid)
returns uuid
language plpgsql
security invoker
as $$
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

  insert into public.workout_assignments (
    microcycle_id, scheduled_date, scheduled_time, workout_id, status
  ) values (
    v_proposal.microcycle_id,
    v_proposal.scheduled_date,
    v_proposal.scheduled_time,
    v_proposal.workout_id,
    'planned'
  )
  returning id into v_assignment_id;

  update public.ai_workout_proposals
     set status = 'accepted',
         assignment_id = v_assignment_id,
         decided_at = now()
   where id = p_proposal_id;

  return v_assignment_id;
end;
$$;

grant execute on function public.accept_proposal_atomic(uuid) to authenticated;

-- 2. accept_batch_atomic ------------------------------------------------------
create or replace function public.accept_batch_atomic(p_batch_id uuid)
returns table(proposal_id uuid, assignment_id uuid)
language plpgsql
security invoker
as $$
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
    insert into public.workout_assignments (
      microcycle_id, scheduled_date, scheduled_time, workout_id, status
    ) values (
      v_proposal.microcycle_id,
      v_proposal.scheduled_date,
      v_proposal.scheduled_time,
      v_proposal.workout_id,
      'planned'
    )
    returning id into v_assignment_id;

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
$$;

grant execute on function public.accept_batch_atomic(uuid) to authenticated;

-- 3. undo_accept_proposal -----------------------------------------------------
-- Ventana de 60 segundos desde decided_at.
create or replace function public.undo_accept_proposal(p_proposal_id uuid)
returns boolean
language plpgsql
security invoker
as $$
declare
  v_proposal public.ai_workout_proposals%rowtype;
begin
  select * into v_proposal
  from public.ai_workout_proposals
  where id = p_proposal_id
    and user_id = auth.uid()
    and status = 'accepted'
  for update;

  if v_proposal.id is null then
    raise exception 'proposal_not_accepted_or_not_found'
      using errcode = 'P0002';
  end if;

  if v_proposal.decided_at is null
     or v_proposal.decided_at < (now() - interval '60 seconds') then
    raise exception 'undo_window_expired'
      using errcode = 'P0003';
  end if;

  if v_proposal.assignment_id is not null then
    delete from public.workout_assignments
     where id = v_proposal.assignment_id;
  end if;

  update public.ai_workout_proposals
     set status = 'pending',
         assignment_id = null,
         decided_at = null
   where id = p_proposal_id;

  return true;
end;
$$;

grant execute on function public.undo_accept_proposal(uuid) to authenticated;

comment on function public.accept_proposal_atomic(uuid) is
  'Acepta una propuesta de IA: crea workout_assignment y actualiza proposal status=accepted en una transacción. Devuelve assignment_id.';
comment on function public.accept_batch_atomic(uuid) is
  'Acepta todas las propuestas pending de un batch_id en una transacción. Devuelve pares (proposal_id, assignment_id).';
comment on function public.undo_accept_proposal(uuid) is
  'Deshace la aceptación de una propuesta si decided_at < 60s. Borra el assignment y devuelve la proposal a pending.';
