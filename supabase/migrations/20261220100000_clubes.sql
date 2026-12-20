-- Clubes con varios entrenadores — fase 1 (20-dic-2026).
--
-- Plan: docs/specs/clubes/PLAN.md. Deshacer: REVERTIR_NO_APLICADA_clubes.sql.
-- Tests: tests/seguridad/clubes.test.ts (PGlite).
--
-- Qué hace:
--   1. Tablas `clubs` y `club_miembros` (rol responsable | entrenador; un
--      entrenador, un club).
--   2. `athletes.club_id` y `athlete_groups.club_id`, DERIVADOS del club de su
--      `coach_id` (disparadores). Nullable: un atleta sin entrenador tiene
--      `coach_id` = él mismo y no es de ningún club.
--   3. Relleno (20-dic): UN club, «Tritones Rioja» (slug y marca `tritones-rioja`),
--      con todos los perfiles coach/admin/prueba; responsable 9388b85d…, el
--      resto `entrenador`. Un entrenador nuevo entra en el club que ya existe al
--      dar de alta su primer atleta o grupo (solo si no hay ninguno se le crea uno).
--   4. Acceso: el entrenador sigue viendo LO SUYO (coach_id); el responsable de
--      un club ve y escribe además todo lo de los atletas y grupos del club.
--      Se ensanchan las funciones centrales y las 18 políticas que comparaban
--      `a.coach_id = auth.uid()` a mano.
--   5. Chats (entrenador↔atleta, carrera, grupo y adjuntos del chat): se quedan
--      SOLO del entrenador del atleta. El responsable no los lee.
--   6. Super admin (añadido el 20-dic, mismo modelo que admin-casatomas): tabla
--      `super_admins`, alta y baja solo desde el servidor (service_role) y
--      siempre al menos uno. Ve y escribe TODO, chats incluidos: una política
--      `super_admin_todo` en cada tabla de public con RLS y en storage.objects,
--      y las funciones centrales le dicen que sí. Crea clubes y nombra
--      responsables con fn_club_crear / fn_club_editar / fn_club_poner_miembro /
--      fn_club_quitar_miembro. El primero es 9388b85d… (se nombra aquí mismo).
--      OJO: una tabla nueva NO la hereda: su migración debe crear su
--      `super_admin_todo` (o repetir el bucle de la sección 9).
--
-- Decisiones (19/20-dic): el responsable también escribe; un entrenador solo
-- está en un club; la biblioteca sigue global; las altas, el formulario
-- público, los encargos, carreras, corpus e importaciones siguen siendo del
-- entrenador (no cambian).
--
-- Las escrituras en `clubs` y `club_miembros` son solo de service_role en esta
-- fase (las pantallas e invitaciones son la fase 2).

begin;

-- 1 · Tablas ------------------------------------------------------------------

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    constraint clubs_slug_forma check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  -- id del kit de marca de la app del atleta (entrenos-atleta/marcas).
  marca text not null default 'nexo'
    constraint clubs_marca_forma check (marca ~ '^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$'),
  created_at timestamptz not null default now()
);

create table public.club_miembros (
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rol text not null check (rol in ('responsable', 'entrenador')),
  created_at timestamptz not null default now(),
  primary key (club_id, user_id),
  constraint club_miembros_un_club unique (user_id)
);

comment on table public.clubs is
  'Club: varios entrenadores y sus atletas. marca = id del kit de la app del atleta.';
comment on table public.club_miembros is
  'Entrenadores de cada club. responsable = ve y escribe todo lo del club. Un entrenador, un club.';

alter table public.athletes
  add column club_id uuid references public.clubs(id) on delete set null;
alter table public.athlete_groups
  add column club_id uuid references public.clubs(id) on delete set null;

create index athletes_club_idx on public.athletes (club_id) where club_id is not null;
create index athlete_groups_club_idx on public.athlete_groups (club_id) where club_id is not null;

-- 2 · Relleno -----------------------------------------------------------------
-- UN solo club (decisión del 20-dic): «Tritones Rioja», marca del kit
-- `tritones-rioja` de entrenos-atleta/marcas. Todo lo que hay entra en él.
-- Responsable: la cuenta del dueño (9388b85d…, también super admin, sección 3b);
-- el resto de perfiles de entrenador entran como `entrenador`. Nombre, slug y
-- marca se cambian luego desde el super admin (fn_club_editar).

insert into public.clubs (slug, nombre, marca)
values ('tritones-rioja', 'Tritones Rioja', 'tritones-rioja')
on conflict (slug) do nothing;

insert into public.club_miembros (club_id, user_id, rol)
select c.id, p.id,
       case when p.id = '9388b85d-83e4-49c9-8627-af64c789cb37'::uuid then 'responsable' else 'entrenador' end
  from public.profiles p
  cross join public.clubs c
 where c.slug = 'tritones-rioja'
   and p.role in ('coach', 'admin', 'prueba')
   and not exists (select 1 from public.club_miembros m where m.user_id = p.id);

update public.athletes a
   set club_id = m.club_id
  from public.club_miembros m
 where m.user_id = a.coach_id;

update public.athlete_groups g
   set club_id = m.club_id
  from public.club_miembros m
 where m.user_id = g.coach_id;

-- 3 · El club de un entrenador (y los disparadores que lo mantienen) ----------

-- El club de `p_coach`. Si no tiene, su perfil es de entrenador y se pide, lo
-- mete como `entrenador` en el club que ya existe (el más antiguo: hoy, el único).
-- Solo si aún no hay ningún club le crea uno propio con él de responsable.
create or replace function private.fn_club_de_entrenador(p_coach uuid, p_crear boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club uuid;
  v_nombre text;
begin
  select m.club_id into v_club from public.club_miembros m where m.user_id = p_coach;
  if v_club is not null or not p_crear then
    return v_club;
  end if;

  select coalesce(nullif(btrim(p.display_name), ''), 'Club') into v_nombre
    from public.profiles p
   where p.id = p_coach and p.role in ('coach', 'admin', 'prueba');
  if not found then
    return null;
  end if;

  select c.id into v_club from public.clubs c order by c.created_at, c.id limit 1;
  if v_club is not null then
    insert into public.club_miembros (club_id, user_id, rol)
    values (v_club, p_coach, 'entrenador')
    on conflict do nothing;
    select m.club_id into v_club from public.club_miembros m where m.user_id = p_coach;
    return v_club;
  end if;

  insert into public.clubs (slug, nombre)
  values ('club-' || replace(p_coach::text, '-', ''), left(v_nombre, 80))
  on conflict (slug) do nothing
  returning id into v_club;

  if v_club is null then
    -- Otro alta simultánea lo creó: usar ese.
    select c.id into v_club from public.clubs c
     where c.slug = 'club-' || replace(p_coach::text, '-', '');
  end if;

  insert into public.club_miembros (club_id, user_id, rol)
  values (v_club, p_coach, 'responsable')
  on conflict do nothing;

  select m.club_id into v_club from public.club_miembros m where m.user_id = p_coach;
  return v_club;
end $$;

revoke all on function private.fn_club_de_entrenador(uuid, boolean) from public, anon, authenticated;

-- `club_id` no se elige: es el del entrenador. Al insertar se calcula; al
-- cambiar de entrenador se recalcula; a mano solo se puede poner el correcto
-- o null (lo que hace on delete set null y la sincronización de abajo).
create or replace function private.fn_club_id_derivado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.club_id := private.fn_club_de_entrenador(new.coach_id, true);
  elsif new.coach_id is distinct from old.coach_id then
    new.club_id := private.fn_club_de_entrenador(new.coach_id, true);
  elsif new.club_id is distinct from old.club_id
        and new.club_id is not null
        and new.club_id is distinct from private.fn_club_de_entrenador(new.coach_id, false) then
    raise exception 'club_id es el del club de su entrenador' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function private.fn_club_id_derivado() from public, anon, authenticated;

create trigger athletes_club_id_derivado
  before insert or update of coach_id, club_id on public.athletes
  for each row execute function private.fn_club_id_derivado();

create trigger athlete_groups_club_id_derivado
  before insert or update of coach_id, club_id on public.athlete_groups
  for each row execute function private.fn_club_id_derivado();

-- Cuando un entrenador entra, sale o cambia de club, sus atletas y grupos le siguen.
create or replace function private.fn_club_miembros_sincronizar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.athletes set club_id = null
     where coach_id = old.user_id and club_id = old.club_id;
    update public.athlete_groups set club_id = null
     where coach_id = old.user_id and club_id = old.club_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.athletes set club_id = new.club_id
     where coach_id = new.user_id and club_id is distinct from new.club_id;
    update public.athlete_groups set club_id = new.club_id
     where coach_id = new.user_id and club_id is distinct from new.club_id;
  end if;
  return null;
end $$;

revoke all on function private.fn_club_miembros_sincronizar() from public, anon, authenticated;

create trigger club_miembros_sincronizar
  after insert or update or delete on public.club_miembros
  for each row execute function private.fn_club_miembros_sincronizar();

-- 3b · Super admin ----------------------------------------------------------
-- Como en admin-casatomas: quién es super admin lo dice esta tabla, que solo
-- se escribe desde el servidor. Desde la app nadie se nombra a sí mismo.

create table public.super_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  nota text,
  created_at timestamptz not null default now()
);

alter table public.super_admins enable row level security;
revoke all on public.super_admins from anon;
revoke insert, update, delete, truncate on public.super_admins from authenticated;
grant select on public.super_admins to authenticated;
grant all on public.super_admins to service_role;

-- El primero (decisión del 20-dic): la cuenta del dueño. Solo si su perfil existe
-- (en una base vacía o de pruebas no hay nadie a quien nombrar).
insert into public.super_admins (user_id, nota)
select p.id, 'Dueño (20-dic-2026)'
  from public.profiles p
 where p.id = '9388b85d-83e4-49c9-8627-af64c789cb37'::uuid
on conflict (user_id) do nothing;

create or replace function public.fn_es_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.super_admins s where s.user_id = (select auth.uid()));
$$;
revoke all on function public.fn_es_super_admin() from public, anon;
grant execute on function public.fn_es_super_admin() to authenticated, service_role;

-- Cada uno ve si él lo es; el super admin ve la lista entera.
create policy super_admins_select on public.super_admins
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.fn_es_super_admin()));

-- Siempre queda al menos uno (como superadmin_minimo_uno de Casa Tomas).
create or replace function private.fn_super_admins_al_menos_uno()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' or not exists (select 1 from public.super_admins) then
    raise exception 'Debe quedar al menos un super admin' using errcode = '23514',
      hint = 'Nombra a otro super admin antes de quitar el último.';
  end if;
  return null;
end;
$$;
revoke all on function private.fn_super_admins_al_menos_uno() from public, anon, authenticated;

create trigger super_admins_al_menos_uno
  after delete or update of user_id on public.super_admins
  for each statement execute function private.fn_super_admins_al_menos_uno();
create trigger super_admins_sin_truncate
  before truncate on public.super_admins
  for each statement execute function private.fn_super_admins_al_menos_uno();

-- Alta y baja: SOLO service_role (SQL Editor o servidor), nunca la app.
create or replace function public.fn_establecer_super_admin(p_user_id uuid, p_si boolean, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_si is null then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  if p_si then
    insert into public.super_admins (user_id, nota) values (p_user_id, p_nota)
    on conflict (user_id) do update set nota = coalesce(excluded.nota, public.super_admins.nota);
  else
    delete from public.super_admins where user_id = p_user_id;
  end if;
end;
$$;
revoke all on function public.fn_establecer_super_admin(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.fn_establecer_super_admin(uuid, boolean, text) to service_role;

-- 4 · Funciones de acceso -----------------------------------------------------

-- Los clubes de los que soy miembro (cualquier rol) y los que llevo.
create or replace function public.fn_mis_clubes_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.club_id), '{}'::uuid[])
    from public.club_miembros m
   where m.user_id = (select auth.uid());
$$;

create or replace function public.fn_mis_clubes_responsable_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.club_id), '{}'::uuid[])
    from public.club_miembros m
   where m.user_id = (select auth.uid()) and m.rol = 'responsable';
$$;

revoke all on function public.fn_mis_clubes_ids() from public, anon;
revoke all on function public.fn_mis_clubes_responsable_ids() from public, anon;
grant execute on function public.fn_mis_clubes_ids() to authenticated, service_role;
grant execute on function public.fn_mis_clubes_responsable_ids() to authenticated, service_role;

-- Las de SIEMPRE (solo lo mío por coach_id), con nombre nuevo: para los chats.
create or replace function public.fn_atleta_propio(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from athletes a
     where a.id = p_athlete_id and a.coach_id = (select auth.uid())
  );
$$;

create or replace function public.fn_mis_grupos_propios_ids()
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

create or replace function public.fn_mis_atletas_propios_ids()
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

revoke all on function public.fn_atleta_propio(uuid) from public, anon;
revoke all on function public.fn_mis_grupos_propios_ids() from public, anon;
revoke all on function public.fn_mis_atletas_propios_ids() from public, anon;
grant execute on function public.fn_atleta_propio(uuid) to authenticated, service_role;
grant execute on function public.fn_mis_grupos_propios_ids() to authenticated, service_role;
grant execute on function public.fn_mis_atletas_propios_ids() to authenticated, service_role;

-- Las centrales, ensanchadas: lo mío O lo del club que llevo (o todo, si soy super admin). Mismas firmas,
-- mismos permisos (create or replace los conserva).
create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from athletes a
    where a.id = p_athlete_id
      and (
        (select public.fn_es_super_admin())
        or a.coach_id = (select auth.uid())
        or exists (select 1 from club_miembros m
                    where m.club_id = a.club_id and m.user_id = (select auth.uid())
                      and m.rol = 'responsable')
      )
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
   where (select public.fn_es_super_admin())
      or a.coach_id = (select auth.uid())
      or a.club_id in (select m.club_id from club_miembros m
                        where m.user_id = (select auth.uid()) and m.rol = 'responsable');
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
   where (select public.fn_es_super_admin())
      or g.coach_id = (select auth.uid())
      or g.club_id in (select m.club_id from club_miembros m
                        where m.user_id = (select auth.uid()) and m.rol = 'responsable');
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
     where g.id = p_group_id
       and (
         (select public.fn_es_super_admin())
         or g.coach_id = auth.uid()
         or exists (select 1 from public.club_miembros m
                     where m.club_id = g.club_id and m.user_id = auth.uid()
                       and m.rol = 'responsable')
       )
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
      and (
        (select public.fn_es_super_admin())
        or a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid())
        or exists (select 1 from club_miembros m
                    where m.club_id in (a.club_id, g.club_id)
                      and m.user_id = (select auth.uid()) and m.rol = 'responsable')
      )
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
      and (
        (select public.fn_es_super_admin())
        or a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid())
        or exists (select 1 from club_miembros m
                    where m.club_id in (a.club_id, g.club_id)
                      and m.user_id = (select auth.uid()) and m.rol = 'responsable')
      )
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
      and (
        (select public.fn_es_super_admin())
        or a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid())
        or exists (select 1 from club_miembros m
                    where m.club_id in (a.club_id, g.club_id)
                      and m.user_id = (select auth.uid()) and m.rol = 'responsable')
      )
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
    where wa.id = p_assignment_id
      and (
        (select public.fn_es_super_admin())
        or a.coach_id = (select auth.uid())
        or exists (select 1 from club_miembros m
                    where m.club_id = a.club_id and m.user_id = (select auth.uid())
                      and m.rol = 'responsable')
      )
  );
$$;

-- 5 · Políticas: clubes ---------------------------------------------------------

alter table public.clubs enable row level security;
alter table public.club_miembros enable row level security;

revoke insert, update, delete, truncate on public.clubs from anon, authenticated;
revoke insert, update, delete, truncate on public.club_miembros from anon, authenticated;
revoke all on public.clubs from anon;
revoke all on public.club_miembros from anon;
grant select on public.clubs to authenticated;
grant select on public.club_miembros to authenticated;

create policy clubs_miembro_select on public.clubs
  for select to authenticated
  using (id = any ((select public.fn_mis_clubes_ids())::uuid[]));

create policy club_miembros_miembro_select on public.club_miembros
  for select to authenticated
  using (club_id = any ((select public.fn_mis_clubes_ids())::uuid[]));

-- 6 · Políticas: el responsable en atletas y grupos ----------------------------

create policy athletes_responsable on public.athletes
  for all to authenticated
  using (club_id = any ((select public.fn_mis_clubes_responsable_ids())::uuid[]))
  with check (club_id = any ((select public.fn_mis_clubes_responsable_ids())::uuid[]));

create policy athlete_groups_responsable on public.athlete_groups
  for all to authenticated
  using (club_id = any ((select public.fn_mis_clubes_responsable_ids())::uuid[]))
  with check (club_id = any ((select public.fn_mis_clubes_responsable_ids())::uuid[]));

-- 7 · Políticas que comparaban coach_id a mano → funciones centrales -----------
-- Misma operación, mismo rol y misma forma; solo cambia «a.coach_id = uid» por
-- «el atleta está entre los que gestiono».

drop policy if exists "adl_owner" on public.athlete_discipline_levels;
create policy "adl_owner" on public.athlete_discipline_levels
  for all
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]))
  with check (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

drop policy if exists "afp_coach_select" on public.athlete_family_progress;
create policy "afp_coach_select" on public.athlete_family_progress
  for select
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

drop policy if exists goal_events_coach_modify on public.athlete_goal_events;
create policy goal_events_coach_modify on public.athlete_goal_events
  for all to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]))
  with check (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

drop policy if exists athlete_group_members_coach on public.athlete_group_members;
create policy athlete_group_members_coach on public.athlete_group_members
  for all to authenticated
  using (
    athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])
    and public.fn_grupo_del_entrenador(group_id)
  )
  with check (
    athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])
    and public.fn_grupo_del_entrenador(group_id)
  );

drop policy if exists athlete_physiology_coach_rw on public.athlete_physiology;
create policy athlete_physiology_coach_rw on public.athlete_physiology
  for all to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]))
  with check (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

drop policy if exists athlete_physiology_history_coach_read on public.athlete_physiology_history;
create policy athlete_physiology_history_coach_read on public.athlete_physiology_history
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

drop policy if exists "athlete_thresholds_coach_rw" on public.athlete_thresholds;
create policy "athlete_thresholds_coach_rw" on public.athlete_thresholds
  for all to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]))
  with check (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

drop policy if exists "athlete_zone_overrides_coach_rw" on public.athlete_zone_overrides;
create policy "athlete_zone_overrides_coach_rw" on public.athlete_zone_overrides
  for all to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]))
  with check (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

drop policy if exists coach_dial_overrides_owner on public.coach_dial_overrides;
create policy coach_dial_overrides_owner on public.coach_dial_overrides
  for all
  using (exists (
    select 1 from public.periodizations p
     where p.id = coach_dial_overrides.plan_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])))
  with check (exists (
    select 1 from public.periodizations p
     where p.id = coach_dial_overrides.plan_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

drop policy if exists intervals_activities_coach_all on public.intervals_activities;
create policy intervals_activities_coach_all on public.intervals_activities
  for all to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]))
  with check (
    athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])
    and (
      intervals_activities.matched_assignment_id is null
      or public.fn_assignment_managed_by_coach(intervals_activities.matched_assignment_id)
    )
  );

drop policy if exists intervals_activity_details_coach_insert on public.intervals_activity_details;
create policy intervals_activity_details_coach_insert on public.intervals_activity_details
  for insert to authenticated
  with check (exists (
    select 1 from public.intervals_activities ia
     where ia.id = intervals_activity_details.activity_id
       and ia.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

drop policy if exists intervals_activity_details_coach_update on public.intervals_activity_details;
create policy intervals_activity_details_coach_update on public.intervals_activity_details
  for update to authenticated
  using (exists (
    select 1 from public.intervals_activities ia
     where ia.id = intervals_activity_details.activity_id
       and ia.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])))
  with check (exists (
    select 1 from public.intervals_activities ia
     where ia.id = intervals_activity_details.activity_id
       and ia.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

drop policy if exists intervals_activity_details_coach_delete on public.intervals_activity_details;
create policy intervals_activity_details_coach_delete on public.intervals_activity_details
  for delete to authenticated
  using (exists (
    select 1 from public.intervals_activities ia
     where ia.id = intervals_activity_details.activity_id
       and ia.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

drop policy if exists lotes_automaticos_owner on public.lotes_automaticos;
create policy lotes_automaticos_owner on public.lotes_automaticos
  for all
  using (exists (
    select 1 from public.periodizations p
     where p.id = lotes_automaticos.periodization_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])))
  with check (exists (
    select 1 from public.periodizations p
     where p.id = lotes_automaticos.periodization_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

drop policy if exists period_objectives_owner on public.period_objectives;
create policy period_objectives_owner on public.period_objectives
  for all
  using (exists (
    select 1 from public.periodizations p
     where p.id = period_objectives.plan_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])))
  with check (exists (
    select 1 from public.periodizations p
     where p.id = period_objectives.plan_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

drop policy if exists plan_warnings_owner on public.plan_warnings;
create policy plan_warnings_owner on public.plan_warnings
  for all
  using (exists (
    select 1 from public.periodizations p
     where p.id = plan_warnings.periodization_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])))
  with check (exists (
    select 1 from public.periodizations p
     where p.id = plan_warnings.periodization_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

drop policy if exists sugerencias_decisiones_owner on public.sugerencias_decisiones;
create policy sugerencias_decisiones_owner on public.sugerencias_decisiones
  for all
  using (exists (
    select 1 from public.periodizations p
     where p.id = sugerencias_decisiones.periodization_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])))
  with check (exists (
    select 1 from public.periodizations p
     where p.id = sugerencias_decisiones.periodization_id
       and p.athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])));

-- 8 · Los chats se quedan del entrenador del atleta -----------------------------

drop policy if exists cam_coach_read on public.coach_athlete_messages;
create policy cam_coach_read on public.coach_athlete_messages
  for select to authenticated
  using (public.fn_atleta_propio(athlete_id));

drop policy if exists cam_coach_insert on public.coach_athlete_messages;
create policy cam_coach_insert on public.coach_athlete_messages
  for insert to authenticated
  with check (
    sender_role = 'coach'
    and sender_user_id = (select auth.uid())
    and public.fn_atleta_propio(athlete_id)
  );

drop policy if exists cam_coach_mark_read on public.coach_athlete_messages;
create policy cam_coach_mark_read on public.coach_athlete_messages
  for update to authenticated
  using (sender_role = 'athlete' and public.fn_atleta_propio(athlete_id))
  with check (sender_role = 'athlete' and public.fn_atleta_propio(athlete_id));

drop policy if exists chat_carrera_mensajes_entrenador_select on public.chat_carrera_mensajes;
create policy chat_carrera_mensajes_entrenador_select on public.chat_carrera_mensajes
  for select to authenticated
  using (
    athlete_id = any ((select public.fn_mis_atletas_propios_ids())::uuid[])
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

drop policy if exists grupo_chat_mensajes_leer on public.grupo_chat_mensajes;
create policy grupo_chat_mensajes_leer on public.grupo_chat_mensajes
  for select to authenticated
  using (
    group_id = any ((select public.fn_mis_grupos_propios_ids())::uuid[])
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
      or public.fn_atleta_propio(public.fn_chat_path_athlete(name))
    )
  );

drop policy if exists "chat_adjuntos_insert" on storage.objects;
create policy "chat_adjuntos_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-adjuntos'
    and (
      public.fn_athlete_is_self(public.fn_chat_path_athlete(name))
      or public.fn_atleta_propio(public.fn_chat_path_athlete(name))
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
      or public.fn_atleta_propio(public.fn_chat_path_athlete(name))
    )
  );

-- 9 · Super admin: todo, chats incluidos --------------------------------------
-- Una política permisiva más en cada tabla de public con RLS (se suma con OR a
-- las que ya hay) y en storage.objects. super_admins queda fuera: se escribe
-- solo con fn_establecer_super_admin. Donde el rol authenticated no tiene
-- permiso de escritura (clubs, club_miembros) la política no lo da: para eso
-- están las funciones de abajo.
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
       and c.relname <> 'super_admins'
  loop
    execute format(
      'create policy super_admin_todo on public.%I for all to authenticated using ((select public.fn_es_super_admin())) with check ((select public.fn_es_super_admin()))',
      t);
  end loop;
end $$;

create policy super_admin_todo on storage.objects
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));

-- Gestión de clubes desde la app, solo para el super admin.
create or replace function public.fn_club_crear(p_slug text, p_nombre text, p_marca text default 'nexo')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.fn_es_super_admin() then
    raise exception 'Solo el super admin crea clubes' using errcode = '42501';
  end if;
  insert into public.clubs (slug, nombre, marca) values (p_slug, p_nombre, coalesce(p_marca, 'nexo'))
  returning id into v_id;
  return v_id;
end;
$$;

-- Cambia nombre, slug o marca de un club (null = lo deja como está). Las
-- escrituras directas en `clubs` no están permitidas a la app: para eso está esta.
create or replace function public.fn_club_editar(p_club_id uuid, p_slug text default null, p_nombre text default null, p_marca text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.fn_es_super_admin() then
    raise exception 'Solo el super admin edita clubes' using errcode = '42501';
  end if;
  update public.clubs
     set slug = coalesce(p_slug, slug),
         nombre = coalesce(p_nombre, nombre),
         marca = coalesce(p_marca, marca)
   where id = p_club_id;
  if not found then
    raise exception 'No existe ese club' using errcode = 'P0002';
  end if;
end;
$$;

-- Pone a un entrenador en un club con un rol (si ya estaba en otro, lo mueve:
-- un entrenador, un club). Sus atletas y grupos le siguen por el disparador.
create or replace function public.fn_club_poner_miembro(p_club_id uuid, p_user_id uuid, p_rol text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.fn_es_super_admin() then
    raise exception 'Solo el super admin gestiona miembros' using errcode = '42501';
  end if;
  insert into public.club_miembros (club_id, user_id, rol) values (p_club_id, p_user_id, p_rol)
  on conflict (user_id) do update set club_id = excluded.club_id, rol = excluded.rol;
end;
$$;

create or replace function public.fn_club_quitar_miembro(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.fn_es_super_admin() then
    raise exception 'Solo el super admin gestiona miembros' using errcode = '42501';
  end if;
  delete from public.club_miembros where user_id = p_user_id;
end;
$$;

revoke all on function public.fn_club_crear(text, text, text) from public, anon;
revoke all on function public.fn_club_editar(uuid, text, text, text) from public, anon;
grant execute on function public.fn_club_editar(uuid, text, text, text) to authenticated, service_role;
revoke all on function public.fn_club_poner_miembro(uuid, uuid, text) from public, anon;
revoke all on function public.fn_club_quitar_miembro(uuid) from public, anon;
grant execute on function public.fn_club_crear(text, text, text) to authenticated, service_role;
grant execute on function public.fn_club_poner_miembro(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.fn_club_quitar_miembro(uuid) to authenticated, service_role;

commit;
