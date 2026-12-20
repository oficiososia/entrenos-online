-- Deshace 20261220100000_clubes.sql (20-dic-2026). NO APLICADA.
-- Devuelve políticas y funciones a su texto de antes (copiado de sus migraciones
-- originales) y quita clubes. Los datos de clubs/club_miembros se pierden.

begin;

-- Super admin (sección 3b y 9 de la migración): primero sus políticas, luego sus funciones y su tabla.
do $$
declare r record;
begin
  for r in select schemaname, tablename from pg_policies where policyname = 'super_admin_todo' loop
    execute format('drop policy %I on %I.%I', 'super_admin_todo', r.schemaname, r.tablename);
  end loop;
end $$;
drop function if exists public.fn_club_crear(text, text, text);
drop function if exists public.fn_club_editar(uuid, text, text, text);
drop function if exists public.fn_club_poner_miembro(uuid, uuid, text);
drop function if exists public.fn_club_quitar_miembro(uuid);
drop function if exists public.fn_establecer_super_admin(uuid, boolean, text);
drop table if exists public.super_admins;
drop function if exists private.fn_super_admins_al_menos_uno();
drop function if exists public.fn_es_super_admin();


-- Funciones centrales: su texto de antes.

create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from athletes a
    where a.id = p_athlete_id and a.coach_id = (select auth.uid())
  );
$$;

create or replace function public.fn_mis_atletas_gestionados_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
    from athletes a
   where a.coach_id = (select auth.uid());
$$;

create or replace function public.fn_mis_grupos_gestionados_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(g.id), '{}'::uuid[])
    from athlete_groups g
   where g.coach_id = (select auth.uid());
$$;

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

create or replace function public.fn_periodization_managed_by_coach(p_periodization_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from periodizations p
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where p.id = p_periodization_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

create or replace function public.fn_mesocycle_managed_by_coach(p_meso_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from mesocycles meso
      join periodizations p on p.id = meso.periodization_id
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where meso.id = p_meso_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

create or replace function public.fn_microcycle_managed_by_coach(p_mc_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where mc.id = p_mc_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

create or replace function public.fn_assignment_managed_by_coach(p_assignment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.id = p_assignment_id and a.coach_id = (select auth.uid())
  );
$$;

-- Políticas: su texto de antes.

drop policy if exists athletes_responsable on public.athletes;
drop policy if exists athlete_groups_responsable on public.athlete_groups;

drop policy if exists "adl_owner" on public.athlete_discipline_levels;
create policy "adl_owner" on public.athlete_discipline_levels
  for all
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.coach_id = auth.uid()
  ));

drop policy if exists "afp_coach_select" on public.athlete_family_progress;
create policy "afp_coach_select"
  on public.athlete_family_progress
  for select
  using (
    exists (
      select 1 from public.athletes a
      where a.id = athlete_id
        and a.coach_id = auth.uid()
    )
  );

drop policy if exists "goal_events_coach_modify" on public.athlete_goal_events;
create policy goal_events_coach_modify on public.athlete_goal_events
  for all to authenticated using (
    athlete_id in (select id from public.athletes where coach_id = auth.uid())
  ) with check (
    athlete_id in (select id from public.athletes where coach_id = auth.uid())
  );

drop policy if exists "athlete_group_members_coach" on public.athlete_group_members;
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

drop policy if exists "athlete_physiology_coach_rw" on public.athlete_physiology;
create policy athlete_physiology_coach_rw on public.athlete_physiology
  for all to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.coach_id = auth.uid()
  ));

drop policy if exists "athlete_physiology_history_coach_read" on public.athlete_physiology_history;
create policy athlete_physiology_history_coach_read
  on public.athlete_physiology_history
  for select
  to authenticated
  using (exists (
    select 1 from public.athletes a
     where a.id = athlete_physiology_history.athlete_id
       and a.coach_id = (select auth.uid())
  ));

drop policy if exists "athlete_thresholds_coach_rw" on public.athlete_thresholds;
create policy "athlete_thresholds_coach_rw" on public.athlete_thresholds
  for all to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_thresholds.athlete_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.athletes a
    where a.id = athlete_thresholds.athlete_id and a.coach_id = auth.uid()
  ));

drop policy if exists "athlete_zone_overrides_coach_rw" on public.athlete_zone_overrides;
create policy "athlete_zone_overrides_coach_rw" on public.athlete_zone_overrides
  for all to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_zone_overrides.athlete_id and a.coach_id = auth.uid()))
  with check (exists (select 1 from public.athletes a where a.id = athlete_zone_overrides.athlete_id and a.coach_id = auth.uid()));

drop policy if exists "coach_dial_overrides_owner" on public.coach_dial_overrides;
create policy coach_dial_overrides_owner on public.coach_dial_overrides
  for all
  using (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = coach_dial_overrides.plan_id and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = coach_dial_overrides.plan_id and a.coach_id = (select auth.uid())
    )
  );

drop policy if exists "intervals_activities_coach_all" on public.intervals_activities;
create policy intervals_activities_coach_all
  on public.intervals_activities
  for all
  to authenticated
  using (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.coach_id = (select auth.uid())
    )
    and (
      intervals_activities.matched_assignment_id is null
      or public.fn_assignment_managed_by_coach(intervals_activities.matched_assignment_id)
    )
  );

drop policy if exists "intervals_activity_details_coach_insert" on public.intervals_activity_details;
create policy intervals_activity_details_coach_insert on public.intervals_activity_details
  for insert to authenticated
  with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                       where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())));

drop policy if exists "intervals_activity_details_coach_update" on public.intervals_activity_details;
create policy intervals_activity_details_coach_update on public.intervals_activity_details
  for update to authenticated
  using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                  where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())))
  with check (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                       where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())));

drop policy if exists "intervals_activity_details_coach_delete" on public.intervals_activity_details;
create policy intervals_activity_details_coach_delete on public.intervals_activity_details
  for delete to authenticated
  using (exists (select 1 from intervals_activities ia join athletes a on a.id = ia.athlete_id
                  where ia.id = intervals_activity_details.activity_id and a.coach_id = (select auth.uid())));

drop policy if exists "lotes_automaticos_owner" on public.lotes_automaticos;
create policy lotes_automaticos_owner on public.lotes_automaticos
  for all
  using (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = lotes_automaticos.periodization_id
        and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = lotes_automaticos.periodization_id
        and a.coach_id = (select auth.uid())
    )
  );

drop policy if exists "period_objectives_owner" on public.period_objectives;
create policy period_objectives_owner on public.period_objectives
  for all
  using (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = period_objectives.plan_id and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = period_objectives.plan_id and a.coach_id = (select auth.uid())
    )
  );

drop policy if exists "plan_warnings_owner" on public.plan_warnings;
create policy plan_warnings_owner on public.plan_warnings
  for all
  using (exists (
    select 1
    from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ))
  with check (exists (
    select 1
    from public.periodizations p
    join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_id and a.coach_id = auth.uid()
  ));

drop policy if exists "sugerencias_decisiones_owner" on public.sugerencias_decisiones;
create policy sugerencias_decisiones_owner on public.sugerencias_decisiones
  for all
  using (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = sugerencias_decisiones.periodization_id
        and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
      where p.id = sugerencias_decisiones.periodization_id
        and a.coach_id = (select auth.uid())
    )
  );

drop policy if exists "cam_coach_read" on public.coach_athlete_messages;
create policy cam_coach_read on public.coach_athlete_messages
  for select to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists "cam_coach_insert" on public.coach_athlete_messages;
create policy cam_coach_insert on public.coach_athlete_messages
  for insert to authenticated
  with check (
    sender_role = 'coach'
    and sender_user_id = (select auth.uid())
    and public.fn_athlete_managed_by_coach(athlete_id)
  );

drop policy if exists "cam_coach_mark_read" on public.coach_athlete_messages;
create policy cam_coach_mark_read on public.coach_athlete_messages
  for update to authenticated
  using (
    sender_role = 'athlete'
    and public.fn_athlete_managed_by_coach(athlete_id)
  )
  with check (
    sender_role = 'athlete'
    and public.fn_athlete_managed_by_coach(athlete_id)
  );

drop policy if exists "chat_carrera_mensajes_entrenador_select" on public.chat_carrera_mensajes;
create policy chat_carrera_mensajes_entrenador_select on public.chat_carrera_mensajes
      for select to authenticated
      using (
        athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])
        and exists (
          select 1 from public.consentimientos c
           where c.athlete_id = chat_carrera_mensajes.athlete_id
             and c.tipo = 'terminos'
             and c.otorgado
             and c.bloqueada_en is null
             and c.version >= 'terminos-2026-11-29.1'
             and c.en <= chat_carrera_mensajes.created_at
        )
      );

drop policy if exists "grupo_chat_mensajes_leer" on public.grupo_chat_mensajes;
create policy grupo_chat_mensajes_leer on public.grupo_chat_mensajes
  for select to authenticated
  using (
    group_id = any ((select public.fn_mis_grupos_gestionados_ids())::uuid[])
    or (
      group_id = any ((select public.fn_mis_grupos_ids())::uuid[])
      and (solo_para_athlete_id is null or solo_para_athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]))
    )
  );

drop policy if exists "chat_adjuntos_select" on storage.objects;
create policy "chat_adjuntos_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-adjuntos'
    and (
      public.fn_athlete_is_self(public.fn_chat_path_athlete(name))
      or public.fn_athlete_managed_by_coach(public.fn_chat_path_athlete(name))
    )
  );

drop policy if exists "chat_adjuntos_insert" on storage.objects;
create policy "chat_adjuntos_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-adjuntos'
    and (
      public.fn_athlete_is_self(public.fn_chat_path_athlete(name))
      or public.fn_athlete_managed_by_coach(public.fn_chat_path_athlete(name))
    )
  );

drop policy if exists "chat_adjuntos_delete" on storage.objects;
create policy "chat_adjuntos_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-adjuntos'
    and owner_id = (select auth.uid())::text
    and (
      public.fn_athlete_is_self(public.fn_chat_path_athlete(name))
      or public.fn_athlete_managed_by_coach(public.fn_chat_path_athlete(name))
    )
  );

drop trigger if exists athletes_club_id_derivado on public.athletes;
drop trigger if exists athlete_groups_club_id_derivado on public.athlete_groups;
alter table public.athletes drop column if exists club_id;
alter table public.athlete_groups drop column if exists club_id;
-- Con las tablas se van sus políticas y el disparador de club_miembros.
drop table if exists public.club_miembros;
drop table if exists public.clubs;
drop function if exists private.fn_club_id_derivado();
drop function if exists private.fn_club_miembros_sincronizar();
drop function if exists private.fn_club_de_entrenador(uuid, boolean);
drop function if exists public.fn_atleta_propio(uuid);
drop function if exists public.fn_mis_grupos_propios_ids();
drop function if exists public.fn_mis_atletas_propios_ids();
drop function if exists public.fn_mis_clubes_ids();
drop function if exists public.fn_mis_clubes_responsable_ids();

commit;
