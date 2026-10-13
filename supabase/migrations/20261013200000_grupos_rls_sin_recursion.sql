-- =============================================================================
-- GRUPOS DE ATLETAS · ARREGLO DE RLS: RECURSIÓN INFINITA (SIN APLICAR)
-- =============================================================================
--
-- EL FALLO (medido el 13-oct-2026 en producción, con la sesión del entrenador)
--   Cualquier lectura que toque `athlete_group_members` o `athlete_goal_events`
--   responde `42P17 infinite recursion detected in policy for relation
--   "athlete_group_members"`. Lo vieron en el registro del servidor:
--   `fetchGruposDelEntrenador`, `fetchGrupoConDetalle`,
--   `fetchGoalEventsByAthlete` y `fetchPeriodizationFoto` (las carreras de la
--   Foto) — es decir, las carreras A/B/C de TODOS los atletas, no solo los
--   grupos.
--
-- POR QUÉ (migración 20261012400000)
--   athlete_group_members_coach  → mira athlete_groups (group_id IN …)
--   athlete_groups_member_read   → mira athlete_group_members
--   ⇒ leer una lleva a la otra y vuelta, sin fin. Y las dos políticas de grupo
--   de athlete_goal_events (`goal_events_coach_group`,
--   `goal_events_group_member_read`) entran en el mismo círculo, por eso se
--   rompen también las carreras propias del atleta (las políticas permisivas
--   se evalúan juntas).
--
-- EL ARREGLO
--   Dos funciones SECURITY DEFINER (mismo patrón que las
--   `fn_*_managed_by_coach` que ya usa todo el plan): leen las tablas de grupos
--   SIN pasar por su RLS, así que ninguna política vuelve a llamar a otra.
--     · fn_grupo_del_entrenador(grupo) — ¿este grupo es del entrenador?
--     · fn_grupos_del_atleta_usuario() — los grupos del atleta que ha entrado.
--   Las cuatro políticas que cerraban el círculo se reescriben con ellas. Lo
--   que cada una deja ver NO cambia (mismas condiciones, otra forma de
--   evaluarlas).
--
-- La migración del plan del grupo (20261013200100) usa
-- `fn_grupo_del_entrenador`: esta va antes.
--
-- Reversible: volver a crear las cuatro políticas como en 20261012400000 y
--   drop function public.fn_grupo_del_entrenador(uuid);
--   drop function public.fn_grupos_del_atleta_usuario();
-- (no se recomienda: vuelve la recursión).
-- =============================================================================

create or replace function public.fn_grupo_del_entrenador(p_group_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from athlete_groups g
    where g.id = p_group_id and g.coach_id = (select auth.uid())
  );
$function$;

create or replace function public.fn_grupos_del_atleta_usuario()
returns setof uuid
language sql
stable security definer
set search_path to 'public'
as $function$
  select m.group_id
  from athlete_group_members m
    join athletes a on a.id = m.athlete_id
  where a.user_id = (select auth.uid());
$function$;

revoke all on function public.fn_grupo_del_entrenador(uuid) from public;
revoke all on function public.fn_grupos_del_atleta_usuario() from public;
grant execute on function public.fn_grupo_del_entrenador(uuid) to authenticated;
grant execute on function public.fn_grupos_del_atleta_usuario() to authenticated;

-- La pertenencia: atleta Y grupo del entrenador (igual que antes).
drop policy if exists athlete_group_members_coach on public.athlete_group_members;
create policy athlete_group_members_coach on public.athlete_group_members
  for all
  using (public.fn_athlete_managed_by_coach(athlete_id) and public.fn_grupo_del_entrenador(group_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id) and public.fn_grupo_del_entrenador(group_id));

-- El atleta lee su grupo (igual que antes).
drop policy if exists athlete_groups_member_read on public.athlete_groups;
create policy athlete_groups_member_read on public.athlete_groups
  for select
  using (id in (select public.fn_grupos_del_atleta_usuario()));

-- Las carreras del grupo: el entrenador las escribe; el atleta las lee.
drop policy if exists goal_events_coach_group on public.athlete_goal_events;
create policy goal_events_coach_group on public.athlete_goal_events
  for all
  using (group_id is not null and public.fn_grupo_del_entrenador(group_id))
  with check (group_id is not null and public.fn_grupo_del_entrenador(group_id));

drop policy if exists goal_events_group_member_read on public.athlete_goal_events;
create policy goal_events_group_member_read on public.athlete_goal_events
  for select
  using (group_id in (select public.fn_grupos_del_atleta_usuario()));
