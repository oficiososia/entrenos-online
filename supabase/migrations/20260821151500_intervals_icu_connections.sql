-- Conexión del atleta con intervals.icu: el permiso que nos da y la foto de
-- qué plataformas tiene enchufadas allí.
--
-- POR QUÉ HACE FALTA UNA TABLA Y NO BASTA `athletes.intervals_icu_athlete_id`:
-- hasta hoy la app escribía en el calendario del atleta con la CLAVE PERSONAL
-- del entrenador, y el id del atleta se pegaba a mano en su ficha. Eso obliga a
-- que el atleta acepte al entrenador dentro de intervals.icu (un paso fuera de
-- nuestra app, que falla en silencio con un 403), y no escala más allá de un
-- entrenador. La vía nativa es su OAuth: el atleta autoriza a NUESTRA app y nos
-- deja un token. Un token es un secreto y no puede vivir en `athletes`, que el
-- coach y el propio atleta leen entero.
--
-- EL ID SIGUE VIVIENDO EN `athletes.intervals_icu_athlete_id` — a propósito. Es
-- público (sale de su perfil), ya está en la ficha y en la interfaz, y tener el
-- mismo dato en dos sitios es tener dos verdades. Aquí solo va lo que allí no
-- puede estar: el secreto y la foto de sus conexiones.
--
-- SEGURIDAD, copiando lo que ya hace `strava_connections`: RLS activado y CERO
-- policies. Nadie llega por PostgREST, ni el coach ni el atleta ni un agente.
-- Se entra por las RPCs de abajo, que comprueban una a una quién pregunta.

create table if not exists public.intervals_icu_connections (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  -- Nulo = enlace "manual": no hay permiso del atleta y se publica con la clave
  -- del entrenador. Es el modo con el que nació esta integración y sigue valiendo.
  access_token text,
  scope text not null default '',
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Última lectura de `GET /api/v1/athlete/{id}/connections`: un booleano por
  -- plataforma (garmin_training, coros, wahoo…). Se cachea porque su API tiene
  -- límite por usuario y día, y esto se pinta en cada visita a la ficha.
  platforms jsonb,
  platforms_checked_at timestamptz
);

comment on table public.intervals_icu_connections is
  'Permiso OAuth del atleta en intervals.icu (SENSIBLE: no exponer a agentes) y foto cacheada de sus plataformas conectadas. Sin policies: solo por RPC.';
comment on column public.intervals_icu_connections.access_token is
  'Token OAuth del atleta. Su OAuth NO emite refresh token: un 401 significa reconectar, no renovar. Nulo = enlace manual con la clave del entrenador.';
comment on column public.intervals_icu_connections.platforms is
  'Foto de GET /athlete/{id}/connections (modelo AthleteConnections de su OpenAPI), ya normalizada SIN el sufijo _connected: {"garmin_training": true, "coros": false, …}.';
comment on column public.intervals_icu_connections.platforms_checked_at is
  'Cuándo se leyó esa foto. La interfaz enseña la antigüedad en vez de fingir que es de ahora.';

alter table public.intervals_icu_connections enable row level security;

revoke all on table public.intervals_icu_connections from anon, authenticated;

-- ¿Quién puede tocar la conexión de este atleta? Su entrenador, o él mismo.
-- `(select auth.uid())` envuelto a propósito: sin el subselect Postgres lo
-- reevalúa por fila (el mismo initplan que ya se corrigió en las policies).
create or replace function public.icu_can_manage_athlete(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_catalog'
as $$
  select exists (
    select 1
    from public.athletes a
    where a.id = p_athlete_id
      and (a.coach_id = (select auth.uid()) or a.user_id = (select auth.uid()))
  );
$$;

comment on function public.icu_can_manage_athlete(uuid) is
  'Verdadero si quien llama es el entrenador de ese atleta o el propio atleta. Uso interno de las RPCs de intervals.icu — NO usar en predicados de RLS.';

-- Guarda el permiso recién concedido y deja el id donde vive: en la ficha.
create or replace function public.icu_save_connection(
  p_athlete_id uuid,
  p_icu_athlete_id text,
  p_access_token text,
  p_scope text
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $$
begin
  if not public.icu_can_manage_athlete(p_athlete_id) then
    raise exception 'no autorizado para este atleta';
  end if;

  insert into public.intervals_icu_connections(athlete_id, access_token, scope)
  values (p_athlete_id, p_access_token, coalesce(p_scope, ''))
  on conflict (athlete_id) do update set
    access_token = excluded.access_token,
    scope = excluded.scope,
    updated_at = now();

  -- El id es público y la ficha es su sitio. Si el atleta autoriza con una
  -- cuenta distinta a la que había apuntada, manda la que acaba de autorizar.
  if p_icu_athlete_id is not null and length(trim(p_icu_athlete_id)) > 0 then
    update public.athletes
       set intervals_icu_athlete_id = trim(p_icu_athlete_id)
     where id = p_athlete_id;
  end if;
end;
$$;

-- El token, solo para quien manda sobre el atleta. Devuelve nulo si no hay.
create or replace function public.icu_get_token(p_athlete_id uuid)
returns text
language plpgsql
stable
security definer
set search_path to 'public', 'pg_catalog'
as $$
declare v_token text;
begin
  if not public.icu_can_manage_athlete(p_athlete_id) then
    raise exception 'no autorizado para este atleta';
  end if;

  select c.access_token into v_token
  from public.intervals_icu_connections c
  where c.athlete_id = p_athlete_id;

  return v_token;
end;
$$;

-- Cachea la foto de plataformas. Crea la fila si el enlace era manual: así el
-- estado de conexiones se ve igual haya OAuth o no.
create or replace function public.icu_save_platforms(
  p_athlete_id uuid,
  p_platforms jsonb
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $$
begin
  if not public.icu_can_manage_athlete(p_athlete_id) then
    raise exception 'no autorizado para este atleta';
  end if;

  insert into public.intervals_icu_connections(athlete_id, platforms, platforms_checked_at)
  values (p_athlete_id, p_platforms, now())
  on conflict (athlete_id) do update set
    platforms = excluded.platforms,
    platforms_checked_at = excluded.platforms_checked_at,
    updated_at = now();
end;
$$;

-- Estado para pintar la ficha. NUNCA devuelve el token: solo si lo hay.
create or replace function public.icu_status(p_athlete_id uuid)
returns table(
  has_token boolean,
  scope text,
  connected_at timestamptz,
  platforms jsonb,
  platforms_checked_at timestamptz
)
language plpgsql
stable
security definer
set search_path to 'public', 'pg_catalog'
as $$
begin
  if not public.icu_can_manage_athlete(p_athlete_id) then
    raise exception 'no autorizado para este atleta';
  end if;

  return query
    select
      c.access_token is not null,
      c.scope,
      c.connected_at,
      c.platforms,
      c.platforms_checked_at
    from public.intervals_icu_connections c
    where c.athlete_id = p_athlete_id;
end;
$$;

-- Revoca el permiso por nuestro lado. NO borra el id de la ficha: seguir
-- publicando con la clave del entrenador es un modo válido, no un residuo.
create or replace function public.icu_disconnect(p_athlete_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $$
begin
  if not public.icu_can_manage_athlete(p_athlete_id) then
    raise exception 'no autorizado para este atleta';
  end if;

  delete from public.intervals_icu_connections
  where athlete_id = p_athlete_id;
end;
$$;

-- El ayudante de propiedad es INTERNO: lo llaman las RPCs de abajo, que al ser
-- `security definer` lo ejecutan como su dueño. Nadie tiene por qué poder
-- llamarlo desde /rest/v1/rpc, así que se le quita el permiso también a
-- `authenticated` (Supabase se lo concede por defecto a todo lo del esquema).
revoke all on function public.icu_can_manage_athlete(uuid) from public, anon, authenticated;
revoke all on function public.icu_save_connection(uuid, text, text, text) from public, anon;
revoke all on function public.icu_get_token(uuid) from public, anon;
revoke all on function public.icu_save_platforms(uuid, jsonb) from public, anon;
revoke all on function public.icu_status(uuid) from public, anon;
revoke all on function public.icu_disconnect(uuid) from public, anon;

grant execute on function public.icu_save_connection(uuid, text, text, text) to authenticated;
grant execute on function public.icu_get_token(uuid) to authenticated;
grant execute on function public.icu_save_platforms(uuid, jsonb) to authenticated;
grant execute on function public.icu_status(uuid) to authenticated;
grant execute on function public.icu_disconnect(uuid) to authenticated;
