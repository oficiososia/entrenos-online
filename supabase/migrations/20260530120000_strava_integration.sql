-- Integración Strava: tokens del atleta + actividades sincronizadas.
-- Diseño de seguridad:
--   * strava_connections NO expone los tokens vía PostgREST: RLS bloquea SELECT
--     directa para usuarios autenticados. Solo se accede vía RPCs SECURITY DEFINER
--     atadas a auth.uid() = athletes.user_id. El webhook (sin auth) usa service role.
--   * strava_activities SÍ permite SELECT al atleta dueño (lectura desde la UI).
--   * Cumplimiento Strava API: NO se reservan campos crudos para alimentar IA.

------------------------------------------------------------------------------
-- 1) Tabla de tokens OAuth (una por atleta)
------------------------------------------------------------------------------
create table if not exists public.strava_connections (
  athlete_id        uuid primary key references public.athletes(id) on delete cascade,
  strava_athlete_id bigint not null,
  access_token      text not null,
  refresh_token     text not null,
  expires_at        timestamptz not null,
  scope             text not null default '',
  connected_at      timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index if not exists strava_conn_athlete_unique
  on public.strava_connections(strava_athlete_id);

alter table public.strava_connections enable row level security;
-- Intencionalmente sin policies → ningún rol autenticado puede leer/escribir
-- directamente. Todo va por RPCs security-definer o service role.

------------------------------------------------------------------------------
-- 2) Actividades de Strava sincronizadas
------------------------------------------------------------------------------
create table if not exists public.strava_activities (
  id                    bigint primary key,
  athlete_id            uuid not null references public.athletes(id) on delete cascade,
  start_date            timestamptz not null,
  start_date_local      timestamptz not null,
  name                  text,
  sport_type            text,
  distance_m            numeric,
  moving_time_s         integer,
  elapsed_time_s        integer,
  total_elevation_gain  numeric,
  average_speed_ms      numeric,
  matched_assignment_id uuid references public.workout_assignments(id) on delete set null,
  fetched_at            timestamptz not null default now()
);
create index if not exists strava_activities_athlete_date_idx
  on public.strava_activities(athlete_id, start_date_local desc);

alter table public.strava_activities enable row level security;
drop policy if exists "strava_activities_athlete_read" on public.strava_activities;
create policy "strava_activities_athlete_read" on public.strava_activities
  for select to authenticated
  using (exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.user_id = auth.uid()
  ));

------------------------------------------------------------------------------
-- 3) RPCs para que el server gestione tokens sin service role
------------------------------------------------------------------------------

-- Estado de conexion (sin exponer tokens)
create or replace function public.strava_status()
returns table(
  connected boolean,
  strava_athlete_id bigint,
  connected_at timestamptz,
  scope text
)
language sql security definer set search_path = public, pg_catalog stable
as $$
  select
    true,
    sc.strava_athlete_id,
    sc.connected_at,
    sc.scope
  from public.strava_connections sc
  join public.athletes a on a.id = sc.athlete_id
  where a.user_id = auth.uid()
  union all
  select false, null::bigint, null::timestamptz, null::text
  where not exists (
    select 1 from public.strava_connections sc
    join public.athletes a on a.id = sc.athlete_id
    where a.user_id = auth.uid()
  )
  limit 1;
$$;

-- Guardar conexion tras el OAuth callback
create or replace function public.strava_save_connection(
  p_strava_athlete_id bigint,
  p_access_token      text,
  p_refresh_token     text,
  p_expires_at        timestamptz,
  p_scope             text
) returns void
language plpgsql security definer set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
begin
  select id into v_athlete from public.athletes where user_id = auth.uid();
  if v_athlete is null then
    raise exception 'no athlete linked to current user';
  end if;

  insert into public.strava_connections(
    athlete_id, strava_athlete_id, access_token, refresh_token, expires_at, scope
  ) values (
    v_athlete, p_strava_athlete_id, p_access_token, p_refresh_token, p_expires_at, p_scope
  )
  on conflict (athlete_id) do update set
    strava_athlete_id = excluded.strava_athlete_id,
    access_token      = excluded.access_token,
    refresh_token     = excluded.refresh_token,
    expires_at        = excluded.expires_at,
    scope             = excluded.scope,
    updated_at        = now();
end;
$$;

-- Tokens vigentes del atleta autenticado (uso server-side antes de llamar Strava)
create or replace function public.strava_get_tokens()
returns table(access_token text, refresh_token text, expires_at timestamptz)
language sql security definer set search_path = public, pg_catalog stable
as $$
  select sc.access_token, sc.refresh_token, sc.expires_at
  from public.strava_connections sc
  join public.athletes a on a.id = sc.athlete_id
  where a.user_id = auth.uid();
$$;

-- Actualizar tras un refresh
create or replace function public.strava_update_tokens(
  p_access_token  text,
  p_refresh_token text,
  p_expires_at    timestamptz
) returns void
language plpgsql security definer set search_path = public, pg_catalog
as $$
begin
  update public.strava_connections sc
  set access_token  = p_access_token,
      refresh_token = p_refresh_token,
      expires_at    = p_expires_at,
      updated_at    = now()
  from public.athletes a
  where sc.athlete_id = a.id and a.user_id = auth.uid();

  if not found then
    raise exception 'no connection to update for current user';
  end if;
end;
$$;

-- Borrar conexion del atleta autenticado
create or replace function public.strava_disconnect()
returns void
language plpgsql security definer set search_path = public, pg_catalog
as $$
begin
  delete from public.strava_connections sc
  using public.athletes a
  where sc.athlete_id = a.id and a.user_id = auth.uid();
end;
$$;

revoke execute on function public.strava_status() from public;
revoke execute on function public.strava_save_connection(bigint, text, text, timestamptz, text) from public;
revoke execute on function public.strava_get_tokens() from public;
revoke execute on function public.strava_update_tokens(text, text, timestamptz) from public;
revoke execute on function public.strava_disconnect() from public;

grant execute on function public.strava_status() to authenticated;
grant execute on function public.strava_save_connection(bigint, text, text, timestamptz, text) to authenticated;
grant execute on function public.strava_get_tokens() to authenticated;
grant execute on function public.strava_update_tokens(text, text, timestamptz) to authenticated;
grant execute on function public.strava_disconnect() to authenticated;
