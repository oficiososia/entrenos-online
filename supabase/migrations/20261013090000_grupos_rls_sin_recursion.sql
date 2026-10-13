-- =============================================================================
-- Grupos · las políticas de RLS dejan de llamarse en bucle
-- =============================================================================
--
-- QUÉ
--   Dos funciones auxiliares SECURITY DEFINER (no pasan por la RLS) y cuatro
--   políticas reescritas para usarlas:
--     · public.fn_grupo_del_entrenador(uuid)  → ¿el grupo es de quien llama?
--     · public.fn_mis_grupos()                → grupos del atleta que llama
--   athlete_group_members_coach, athlete_groups_member_read,
--   goal_events_group_member_read y goal_events_coach_group.
--
-- POR QUÉ (bug en producción desde 20261012400000_grupos_de_atletas)
--   athlete_group_members_coach consultaba athlete_groups, y la política
--   athlete_groups_member_read de athlete_groups consultaba
--   athlete_group_members: Postgres evalúa una, que dispara la otra, que
--   vuelve a la primera → ERROR 42P17 «infinite recursion detected in policy
--   for relation athlete_group_members». Efecto: el entrenador no podía leer
--   las carreras (athlete_goal_events) de sus atletas. Reproducido el 13-oct
--   con el rol authenticated del entrenador del atleta f9c80290.
--   Las funciones SECURITY DEFINER rompen el ciclo: leen las tablas sin
--   volver a evaluar sus políticas (mismo patrón que los fn_* del proyecto).
--
-- CÓMO REVERTIR
--   Volver a crear las cuatro políticas con el texto de
--   20261012400000_grupos_de_atletas.sql y borrar las dos funciones.
-- =============================================================================

begin;

create or replace function public.fn_grupo_del_entrenador(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.athlete_groups g
     where g.id = p_group_id and g.coach_id = auth.uid()
  );
$$;

create or replace function public.fn_mis_grupos()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select m.group_id
    from public.athlete_group_members m
    join public.athletes a on a.id = m.athlete_id
   where a.user_id = auth.uid();
$$;

revoke all on function public.fn_grupo_del_entrenador(uuid) from public, anon;
revoke all on function public.fn_mis_grupos() from public, anon;
grant execute on function public.fn_grupo_del_entrenador(uuid) to authenticated, service_role;
grant execute on function public.fn_mis_grupos() to authenticated, service_role;

drop policy if exists athlete_group_members_coach on public.athlete_group_members;
create policy athlete_group_members_coach on public.athlete_group_members
  for all to authenticated
  using (
    athlete_id in (select a.id from public.athletes a where a.coach_id = (select auth.uid()))
    and public.fn_grupo_del_entrenador(group_id)
  )
  with check (
    athlete_id in (select a.id from public.athletes a where a.coach_id = (select auth.uid()))
    and public.fn_grupo_del_entrenador(group_id)
  );

drop policy if exists athlete_groups_member_read on public.athlete_groups;
create policy athlete_groups_member_read on public.athlete_groups
  for select to authenticated
  using (id in (select public.fn_mis_grupos()));

drop policy if exists goal_events_group_member_read on public.athlete_goal_events;
create policy goal_events_group_member_read on public.athlete_goal_events
  for select to authenticated
  using (group_id in (select public.fn_mis_grupos()));

drop policy if exists goal_events_coach_group on public.athlete_goal_events;
create policy goal_events_coach_group on public.athlete_goal_events
  for all to authenticated
  using (public.fn_grupo_del_entrenador(group_id))
  with check (public.fn_grupo_del_entrenador(group_id));

commit;
