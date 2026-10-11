-- =============================================================================
-- Webhook de Strava sin SERVICE ROLE
-- =============================================================================
-- El webhook de Strava llega SIN sesión (Strava llama directo al servidor), así
-- que hasta ahora escribía en BD con `SUPABASE_SERVICE_ROLE_KEY`. Esa clave
-- bypasea RLS de TODAS las tablas de un proyecto que además comparten dos apps
-- (atleta y entrenador): un radio de explosión desproporcionado para un solo
-- endpoint.
--
-- Aquí acotamos ese poder a OCHO operaciones concretas, expuestas como RPCs
-- `security definer`. El webhook pasa a usar la clave `anon` pública.
--
-- ---------------------------------------------------------------------------
-- POR QUÉ CADA FUNCIÓN LLEVA UN SECRETO (y no basta con "no dar GRANT a anon")
-- ---------------------------------------------------------------------------
-- En este proyecto (default de Supabase) existe:
--
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
--     GRANT ALL ON FUNCTIONS TO postgres, anon, authenticated, service_role;
--
-- Comprobado en pg_default_acl: TODA función nueva en `public` nace con
-- `anon=X`. El `revoke ... from public` que usan las migraciones anteriores NO
-- quita ese grant explícito a `anon` — es cosmético. Es decir: cualquier RPC que
-- creemos en `public` es, por defecto, llamable desde internet con la anon key
-- (que es pública: viaja en el bundle del navegador).
--
-- Las RPCs existentes (`strava_get_tokens`, `strava_upsert_activity`, ...) son
-- seguras a pesar de eso porque filtran por `auth.uid()`, que es NULL para anon
-- → 0 filas. El webhook NO puede hacer eso: no tiene sesión, sólo el `owner_id`
-- de Strava, que es PÚBLICO (sale en la URL del perfil de cualquier atleta).
--
-- Sin un secreto, estas funciones serían, literalmente:
--   * `..._get_connection(owner_id)`  → exfiltración de los tokens OAuth de
--     Strava de todos los atletas conectados, para cualquiera. Catastrófico.
--   * `..._upsert_activity(owner_id, …)` → cualquiera inyecta entrenos falsos
--     en el diario de cualquier atleta (contamina PMC/CTL/analítica).
--   * `..._delete_activity(owner_id, id)` → borrado de datos ajenos.
--
-- Por eso cada función exige `p_secret`, un secreto de servidor que sólo conoce
-- el webhook. Comparado con el service role:
--   * fuga del service role  → toda la BD de las dos apps.
--   * fuga de este secreto   → sólo estas 8 operaciones sobre datos de Strava.
-- Es una credencial acotada a una capacidad, no una llave maestra.
--
-- ---------------------------------------------------------------------------
-- ORDEN DE DESPLIEGUE (la migración es puramente aditiva: no rompe nada)
-- ---------------------------------------------------------------------------
--   1. Aplicar esta migración.
--   2. Sembrar el secreto (una vez, desde el SQL editor como `postgres`):
--
--        select private.set_webhook_secret(
--          'strava_webhook',
--          '<pega aquí 32+ bytes aleatorios: openssl rand -base64 48>'
--        );
--
--   3. Poner ese mismo valor en Vercel como `STRAVA_WEBHOOK_DB_SECRET`.
--   4. Desplegar el código nuevo (`lib/strava/webhook.ts` ya usa anon + rpc).
--   5. Verificar un evento real y sólo entonces borrar
--      `SUPABASE_SERVICE_ROLE_KEY` de Vercel.
--
-- Si el secreto no está sembrado, las funciones fallan CERRADAS (excepción
-- 'strava webhook: secret not configured'), nunca abiertas.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- 1) Almacén del secreto: schema `private`, fuera del alcance de PostgREST
-- ---------------------------------------------------------------------------
-- PostgREST sólo expone `public` y `graphql_public`. Un schema propio sin
-- USAGE para anon/authenticated es inalcanzable desde la API, en cualquier
-- versión y con cualquier ACL por defecto.

create schema if not exists private;

revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

create table if not exists private.webhook_secrets (
  name          text primary key,
  -- Sólo el hash: un dump de la tabla no revela el secreto en claro.
  secret_sha256 bytea not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Cinturón y tirantes: aunque el schema ya bloquea el acceso, si algún día
-- alguien expusiera `private` a PostgREST, RLS sin policies lo deja a cero.
-- OJO: `enable`, NUNCA `force`. `force` aplicaría RLS también al dueño de la
-- tabla, que es justo el rol bajo el que corren las funciones security definer
-- → sin policies se quedarían sin leer el secreto y todo fallaría cerrado.
alter table private.webhook_secrets enable row level security;

revoke all on table private.webhook_secrets from public;
revoke all on table private.webhook_secrets from anon, authenticated;

-- Sembrar/rotar el secreto. Vive en `private`, así que sólo se puede invocar
-- desde una conexión SQL con privilegios (SQL editor / psql como postgres),
-- nunca vía API.
create or replace function private.set_webhook_secret(
  p_name   text,
  p_secret text
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if p_secret is null or length(p_secret) < 24 then
    raise exception 'el secreto debe tener al menos 24 caracteres';
  end if;

  insert into private.webhook_secrets(name, secret_sha256)
  values (p_name, extensions.digest(p_secret, 'sha256'))
  on conflict (name) do update set
    secret_sha256 = excluded.secret_sha256,
    updated_at    = now();
end;
$$;

revoke all on function private.set_webhook_secret(text, text) from public;
revoke all on function private.set_webhook_secret(text, text) from anon, authenticated;

-- Guarda de autorización que comparten TODAS las RPCs de abajo.
-- Fail-closed por construcción: si no hay secreto sembrado, si el argumento
-- viene vacío o si no coincide, lanza excepción y la transacción no escribe.
create or replace function private.assert_webhook_secret(
  p_name   text,
  p_secret text
) returns void
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_expected bytea;
begin
  select secret_sha256 into v_expected
  from private.webhook_secrets
  where name = p_name;

  if v_expected is null then
    raise exception 'strava webhook: secret not configured'
      using errcode = '28000';
  end if;

  if p_secret is null or length(p_secret) = 0 then
    raise exception 'strava webhook: unauthorized'
      using errcode = '28000';
  end if;

  -- Comparamos digests, no el secreto: aunque `=` sobre bytea no sea de tiempo
  -- constante, un atacante no puede ir adivinando el secreto byte a byte porque
  -- necesitaría una preimagen de SHA-256.
  if extensions.digest(p_secret, 'sha256') <> v_expected then
    raise exception 'strava webhook: unauthorized'
      using errcode = '28000';
  end if;
end;
$$;

revoke all on function private.assert_webhook_secret(text, text) from public;
revoke all on function private.assert_webhook_secret(text, text) from anon, authenticated;


-- ---------------------------------------------------------------------------
-- 2) RPCs del webhook
-- ---------------------------------------------------------------------------
-- Invariantes que cumplen TODAS:
--   a) `set search_path = public, pg_catalog` explícito — mitigación estándar
--      de search-path hijacking en funciones security definer.
--   b) Primera instrucción: la guarda del secreto.
--   c) El `athlete_id` interno NUNCA es un parámetro: se DERIVA del `p_owner_id`
--      dentro de la misma llamada leyendo `strava_connections`. Así es
--      imposible, por construcción, escribir o borrar datos de un atleta que no
--      sea el dueño de esa conexión de Strava.
--   d) Ninguna devuelve tokens ni ids internos salvo donde el llamador los
--      necesita para su propio trabajo (revalidar caché, llamar a la API de
--      Strava), y siempre tras pasar la guarda.

------------------------------------------------------------------------------
-- 2.1) owner_id de Strava → athlete_id interno
--      Sustituye: resolveConnectionAthleteId() (lectura directa de
--      strava_connections con service role, webhook.ts ~405 y ~433).
--      NULL si no hay conexión — el webhook ya sabe ignorar ese caso.
------------------------------------------------------------------------------
create or replace function public.strava_webhook_resolve_athlete(
  p_secret   text,
  p_owner_id bigint
) returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  select sc.athlete_id into v_athlete
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;

  return v_athlete;
end;
$$;

------------------------------------------------------------------------------
-- 2.2) Conexión completa (incluye tokens) del owner
--      Sustituye: loadConnection() (webhook.ts ~164-177).
--      Es la función más sensible del lote: sin la guarda del secreto sería una
--      fuga de tokens OAuth de todos los atletas conectados.
------------------------------------------------------------------------------
create or replace function public.strava_webhook_get_connection(
  p_secret   text,
  p_owner_id bigint
) returns table(
  athlete_id        uuid,
  strava_athlete_id bigint,
  access_token      text,
  refresh_token     text,
  expires_at        timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  return query
  select sc.athlete_id, sc.strava_athlete_id, sc.access_token,
         sc.refresh_token, sc.expires_at
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;
end;
$$;

------------------------------------------------------------------------------
-- 2.3) Persistir tokens tras un refresh OAuth
--      Sustituye: el .update() de ensureFreshToken() (webhook.ts ~190-198).
--      Acotado a la fila de ESE owner_id.
------------------------------------------------------------------------------
create or replace function public.strava_webhook_update_tokens(
  p_secret        text,
  p_owner_id      bigint,
  p_access_token  text,
  p_refresh_token text,
  p_expires_at    timestamptz
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  if p_access_token is null or p_refresh_token is null or p_expires_at is null then
    raise exception 'strava webhook: tokens incompletos';
  end if;

  update public.strava_connections sc
  set access_token  = p_access_token,
      refresh_token = p_refresh_token,
      expires_at    = p_expires_at,
      updated_at    = now()
  where sc.strava_athlete_id = p_owner_id;

  if not found then
    raise exception 'strava webhook: sin conexion para owner %', p_owner_id;
  end if;
end;
$$;

------------------------------------------------------------------------------
-- 2.4) `fetched_at` de una actividad DEL OWNER (ventana de idempotencia)
--      Sustituye: la lectura de wasSyncedRecently() (webhook.ts ~283-288).
--      El athlete_id se deriva del owner: no se puede sondear la actividad de
--      otro atleta. NULL si no existe o no es suya → el llamador re-sincroniza
--      (fail-open, que es lo correcto: el dedup es un ahorro, no una barrera).
------------------------------------------------------------------------------
create or replace function public.strava_webhook_activity_fetched_at(
  p_secret      text,
  p_owner_id    bigint,
  p_activity_id bigint
) returns timestamptz
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete    uuid;
  v_fetched_at timestamptz;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  select sc.athlete_id into v_athlete
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;

  if v_athlete is null then
    return null;
  end if;

  select sa.fetched_at into v_fetched_at
  from public.strava_activities sa
  where sa.id = p_activity_id and sa.athlete_id = v_athlete;

  return v_fetched_at;
end;
$$;

------------------------------------------------------------------------------
-- 2.5) Upsert del resumen de actividad
--      Sustituye: .from("strava_activities").upsert(...) (webhook.ts ~321-355).
--
--      Diferencias deliberadas frente a `strava_upsert_activity` (el RPC del
--      sync manual):
--        * El atleta NO sale de auth.uid() (no hay sesión) sino de la conexión
--          del owner_id.
--        * Los campos opcionales se sobrescriben tal cual, sin coalesce. El
--          sync manual usa coalesce porque se alimenta del endpoint de LISTA,
--          donde faltan campos legítimamente; el webhook usa el endpoint de
--          DETALLE, que es autoritativo: si Strava dice NULL, es NULL (p. ej.
--          el atleta quitó los datos de pulso). Es exactamente lo que hacía el
--          upsert directo que sustituye.
--        * NO se tocan `matched_assignment_id`, `manual_pair`, `tss` ni
--          `if_factor`: no están en la lista de columnas, así que el
--          emparejamiento y las métricas derivadas sobreviven al re-sync.
--          (El trigger `strava_activities_auto_match` sigue disparándose.)
--
--      El `where ... athlete_id = v_athlete` del ON CONFLICT es un endurecimiento
--      nuevo: impide que un id de actividad ya existente cambie de dueño.
------------------------------------------------------------------------------
create or replace function public.strava_webhook_upsert_activity(
  p_secret                 text,
  p_owner_id               bigint,
  p_id                     bigint,
  p_start_date             timestamptz,
  p_start_date_local       timestamptz,
  p_name                   text,
  p_sport_type             text,
  p_distance_m             numeric,
  p_moving_time_s          integer,
  p_elapsed_time_s         integer,
  p_total_elevation_gain   numeric,
  p_average_speed_ms       numeric,
  p_max_speed              numeric,
  p_average_cadence        numeric,
  p_average_heartrate      numeric,
  p_max_heartrate          numeric,
  p_average_watts          numeric,
  p_weighted_average_watts numeric,
  p_max_watts              numeric,
  p_kilojoules             numeric,
  p_calories               numeric,
  p_has_heartrate          boolean,
  p_trainer                boolean,
  p_commute                boolean,
  p_device_watts           boolean,
  p_pool_length            numeric,
  p_average_swim_cadence   numeric,
  p_description            text,
  p_suffer_score           integer,
  p_device_name            text,
  p_gear_id                text,
  p_map_polyline           text
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  select sc.athlete_id into v_athlete
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;

  if v_athlete is null then
    raise exception 'strava webhook: sin conexion para owner %', p_owner_id;
  end if;

  insert into public.strava_activities(
    id, athlete_id, start_date, start_date_local, name, sport_type,
    distance_m, moving_time_s, elapsed_time_s, total_elevation_gain,
    average_speed_ms, max_speed, average_cadence,
    average_heartrate, max_heartrate,
    average_watts, weighted_average_watts, max_watts,
    kilojoules, calories, has_heartrate, trainer, commute, device_watts,
    pool_length, average_swim_cadence,
    description, suffer_score, device_name, gear_id, map_polyline,
    fetched_at
  ) values (
    p_id, v_athlete, p_start_date, p_start_date_local, p_name, p_sport_type,
    p_distance_m, p_moving_time_s, p_elapsed_time_s, p_total_elevation_gain,
    p_average_speed_ms, p_max_speed, p_average_cadence,
    p_average_heartrate, p_max_heartrate,
    p_average_watts, p_weighted_average_watts, p_max_watts,
    p_kilojoules, p_calories,
    coalesce(p_has_heartrate, false), coalesce(p_trainer, false),
    coalesce(p_commute, false), p_device_watts,
    p_pool_length, p_average_swim_cadence,
    p_description, p_suffer_score, p_device_name, p_gear_id, p_map_polyline,
    now()
  )
  on conflict (id) do update set
    start_date             = excluded.start_date,
    start_date_local       = excluded.start_date_local,
    name                   = excluded.name,
    sport_type             = excluded.sport_type,
    distance_m             = excluded.distance_m,
    moving_time_s          = excluded.moving_time_s,
    elapsed_time_s         = excluded.elapsed_time_s,
    total_elevation_gain   = excluded.total_elevation_gain,
    average_speed_ms       = excluded.average_speed_ms,
    max_speed              = excluded.max_speed,
    average_cadence        = excluded.average_cadence,
    average_heartrate      = excluded.average_heartrate,
    max_heartrate          = excluded.max_heartrate,
    average_watts          = excluded.average_watts,
    weighted_average_watts = excluded.weighted_average_watts,
    max_watts              = excluded.max_watts,
    kilojoules             = excluded.kilojoules,
    calories               = excluded.calories,
    has_heartrate          = excluded.has_heartrate,
    trainer                = excluded.trainer,
    commute                = excluded.commute,
    device_watts           = excluded.device_watts,
    pool_length            = excluded.pool_length,
    average_swim_cadence   = excluded.average_swim_cadence,
    description            = excluded.description,
    suffer_score           = excluded.suffer_score,
    device_name            = excluded.device_name,
    gear_id                = excluded.gear_id,
    map_polyline           = excluded.map_polyline,
    fetched_at             = now()
  where strava_activities.athlete_id = v_athlete;
end;
$$;

------------------------------------------------------------------------------
-- 2.6) Upsert del detalle pesado (zonas, splits, streams, laps)
--      Sustituye: .from("strava_activity_details").upsert(...) (webhook.ts ~375-386).
--
--      Endurecimiento nuevo: el código actual escribe el detalle usando SÓLO el
--      `activity_id`, sin comprobar de quién es la actividad. Aquí se exige que
--      la actividad pertenezca al atleta del owner del evento (igual que hace
--      `strava_upsert_activity_details` con auth.uid()).
------------------------------------------------------------------------------
create or replace function public.strava_webhook_upsert_activity_details(
  p_secret             text,
  p_owner_id           bigint,
  p_activity_id        bigint,
  p_hr_zone_buckets    jsonb,
  p_power_zone_buckets jsonb,
  p_splits_metric      jsonb,
  p_best_efforts       jsonb,
  p_streams            jsonb,
  p_laps               jsonb
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  select sc.athlete_id into v_athlete
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;

  if v_athlete is null then
    raise exception 'strava webhook: sin conexion para owner %', p_owner_id;
  end if;

  if not exists (
    select 1 from public.strava_activities sa
    where sa.id = p_activity_id and sa.athlete_id = v_athlete
  ) then
    raise exception 'strava webhook: actividad % no pertenece al owner %',
      p_activity_id, p_owner_id;
  end if;

  insert into public.strava_activity_details(
    activity_id, hr_zone_buckets, power_zone_buckets,
    splits_metric, best_efforts, streams, laps, updated_at
  ) values (
    p_activity_id, p_hr_zone_buckets, p_power_zone_buckets,
    p_splits_metric, p_best_efforts, p_streams, p_laps, now()
  )
  on conflict (activity_id) do update set
    hr_zone_buckets    = excluded.hr_zone_buckets,
    power_zone_buckets = excluded.power_zone_buckets,
    splits_metric      = excluded.splits_metric,
    best_efforts       = excluded.best_efforts,
    streams            = excluded.streams,
    laps               = excluded.laps,
    updated_at         = now();
end;
$$;

------------------------------------------------------------------------------
-- 2.7) Borrado de actividad (evento `delete`)
--      Sustituye: .from("strava_activities").delete() (webhook.ts ~443-447).
--      La validación de propiedad que hoy vive en TypeScript (dos .eq) pasa a
--      SQL: el athlete_id se deriva del owner, nunca llega de fuera.
--      Devuelve el nº de filas borradas (0 = evento sin efecto), que es lo que
--      el llamador usa para decidir si revalida caché.
------------------------------------------------------------------------------
create or replace function public.strava_webhook_delete_activity(
  p_secret      text,
  p_owner_id    bigint,
  p_activity_id bigint
) returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
  v_deleted integer;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  select sc.athlete_id into v_athlete
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;

  if v_athlete is null then
    return 0;
  end if;

  delete from public.strava_activities sa
  where sa.id = p_activity_id and sa.athlete_id = v_athlete;

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

------------------------------------------------------------------------------
-- 2.8) Borrado de conexión (evento de desautorización)
--      Sustituye: .from("strava_connections").delete() (webhook.ts ~413-416).
--      Devuelve el athlete_id cuya conexión se borró (NULL si no había ninguna),
--      que el llamador necesita para revalidar su caché.
------------------------------------------------------------------------------
create or replace function public.strava_webhook_delete_connection(
  p_secret   text,
  p_owner_id bigint
) returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  delete from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id
  returning sc.athlete_id into v_athlete;

  return v_athlete;
end;
$$;


-- ---------------------------------------------------------------------------
-- 3) Permisos
-- ---------------------------------------------------------------------------
-- El webhook llega sin sesión → el rol efectivo en PostgREST es `anon`, así que
-- es el único que necesita EXECUTE. A `authenticated` se le revoca: ninguna
-- pantalla de la app llama a estas funciones (el atleta con sesión usa las RPCs
-- atadas a auth.uid()).
--
-- Recordatorio: el GRANT a `anon` es en la práctica redundante (lo pone el
-- default ACL del proyecto), por eso la seguridad real está DENTRO de cada
-- función, no en esta sección.

revoke all on function public.strava_webhook_resolve_athlete(text, bigint) from public, authenticated;
revoke all on function public.strava_webhook_get_connection(text, bigint) from public, authenticated;
revoke all on function public.strava_webhook_update_tokens(text, bigint, text, text, timestamptz) from public, authenticated;
revoke all on function public.strava_webhook_activity_fetched_at(text, bigint, bigint) from public, authenticated;
revoke all on function public.strava_webhook_upsert_activity(
  text, bigint, bigint, timestamptz, timestamptz, text, text, numeric, integer,
  integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, numeric, numeric, numeric, boolean, boolean, boolean, boolean,
  numeric, numeric, text, integer, text, text, text
) from public, authenticated;
revoke all on function public.strava_webhook_upsert_activity_details(
  text, bigint, bigint, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb
) from public, authenticated;
revoke all on function public.strava_webhook_delete_activity(text, bigint, bigint) from public, authenticated;
revoke all on function public.strava_webhook_delete_connection(text, bigint) from public, authenticated;

grant execute on function public.strava_webhook_resolve_athlete(text, bigint) to anon;
grant execute on function public.strava_webhook_get_connection(text, bigint) to anon;
grant execute on function public.strava_webhook_update_tokens(text, bigint, text, text, timestamptz) to anon;
grant execute on function public.strava_webhook_activity_fetched_at(text, bigint, bigint) to anon;
grant execute on function public.strava_webhook_upsert_activity(
  text, bigint, bigint, timestamptz, timestamptz, text, text, numeric, integer,
  integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric,
  numeric, numeric, numeric, numeric, boolean, boolean, boolean, boolean,
  numeric, numeric, text, integer, text, text, text
) to anon;
grant execute on function public.strava_webhook_upsert_activity_details(
  text, bigint, bigint, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb
) to anon;
grant execute on function public.strava_webhook_delete_activity(text, bigint, bigint) to anon;
grant execute on function public.strava_webhook_delete_connection(text, bigint) to anon;
