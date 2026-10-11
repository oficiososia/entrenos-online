-- =============================================================================
-- RPC del webhook para persistir el clima de una actividad
-- =============================================================================
-- GAP que cierra esta migración (documentado como "GAP CONOCIDO" en la
-- cabecera de `20260815120000_strava_activities_weather.sql`):
--
--   La captura de clima (`lib/strava/weather-capture.ts`, columna
--   `strava_activities.weather`) YA funciona en el sync MANUAL
--   (`app/api/strava/sync/route.ts`), que corre con la sesión `authenticated`
--   del propio atleta y por eso puede hacer
--   `.from("strava_activities").update({ weather })` directamente (tiene el
--   grant `update (weather) ... to authenticated` de esa misma migración).
--
--   El emparejamiento AUTOMÁTICO llega por el webhook de Strava
--   (`lib/strava/webhook.ts`), que corre SIN sesión, con el rol `anon`, a
--   través de las RPCs `security definer` de
--   `20260731120000_strava_webhook_rpcs.sql`. `anon` no tiene NINGÚN grant
--   sobre `strava_activities` — así que ese camino no tiene hoy forma de
--   escribir `weather`. Y es el camino por el que entra la MAYORÍA de las
--   actividades en producción: sin esto, casi ninguna actividad tendría
--   clima nunca.
--
-- Sigue AL PIE DE LA LETRA el patrón de `20260731120000_strava_webhook_rpcs.sql`:
-- mismo guardado por secreto (`private.assert_webhook_secret`), mismo
-- `security definer`, mismo `set search_path = public, pg_catalog`, mismos
-- `revoke`/`grant` acotados a `anon`. El `athlete_id` interno NUNCA es un
-- parámetro: se deriva del `p_owner_id` leyendo `strava_connections` dentro
-- de la misma llamada — imposible, por construcción, escribir el clima de la
-- actividad de un atleta que no sea el dueño de esa conexión de Strava.
--
-- DOS funciones, no una, y las dos por el mismo motivo: la IDEMPOTENCIA
-- ("si la actividad ya tiene clima, no se vuelve a pedir") tiene que
-- resolverse ANTES de gastar una llamada a Open-Meteo, no solo al escribir.
-- El sync manual la resuelve sin BD porque ya trae la fila en memoria
-- (`capturarClimaDeActividad` recibe `weatherActual` como argumento, ver
-- `debeCapturar` en `lib/strava/weather-geo.ts`); el webhook no puede: el
-- `strava_webhook_upsert_activity` que lo precede es `security definer` y no
-- devuelve la fila (ver 2.5 en la migración base). Por eso hace falta una RPC
-- de LECTURA (`strava_webhook_activity_weather`), simétrica a la que ya
-- existe para el dedup de 60s (`strava_webhook_activity_fetched_at`), además
-- de la de ESCRITURA (`strava_webhook_update_weather`).
--
-- NO SE APLICA AQUÍ: se deja el fichero para que el dueño del proyecto la
-- revise y la aplique a mano (sembrar el secreto ya está hecho — comparte
-- `private.assert_webhook_secret('strava_webhook', ...)` con el resto de
-- RPCs del webhook, ninguna siembra nueva hace falta).
-- =============================================================================

------------------------------------------------------------------------------
-- 1) Lectura: ¿esta actividad YA tiene clima capturado?
--    Simétrica a `strava_webhook_activity_fetched_at` (misma migración base,
--    mismo propósito: evitar trabajo caro repetido sin tocar TypeScript).
--    NULL si no hay conexión para el owner, si la actividad no es suya, o si
--    sencillamente no tiene clima todavía — el llamador (TypeScript) trata
--    los tres casos igual: "captura pendiente, adelante".
------------------------------------------------------------------------------
create or replace function public.strava_webhook_activity_weather(
  p_secret      text,
  p_owner_id    bigint,
  p_activity_id bigint
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
  v_weather jsonb;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  select sc.athlete_id into v_athlete
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;

  if v_athlete is null then
    return null;
  end if;

  select sa.weather into v_weather
  from public.strava_activities sa
  where sa.id = p_activity_id and sa.athlete_id = v_athlete;

  return v_weather;
end;
$$;

------------------------------------------------------------------------------
-- 2) Escritura: persiste el clima ya calculado (condición + WBGT) por el
--    llamador — esta función no sabe nada de Open-Meteo ni de física, solo
--    guarda el jsonb que le pasan.
--
--    Guardado adicional al de la función (1), y deliberado: el
--    `where ... and weather is null` hace la escritura CONDICIONAL también en
--    SQL, no solo en TypeScript. Cierra la ventana de carrera entre la
--    lectura (1) y esta escritura sin necesitar una transacción explícita
--    desde el lado del webhook — dos eventos casi simultáneos para la misma
--    actividad (el mismo caso que ya cubre el dedup de 60s del resto del
--    sync, `wasSyncedRecently` en `lib/strava/webhook.ts`) no pueden pisarse.
--
--    Devuelve el nº de filas tocadas (0 o 1), igual que
--    `strava_webhook_delete_activity`: 0 significa "no se escribió" — o
--    porque ya tenía clima (carrera benigna con otro evento) o porque la
--    actividad no es de este owner. El llamador no necesita distinguir esos
--    dos casos: en cualquiera de los dos no hay nada que capturar, y el
--    error se registra igual (ver `weather-capture-webhook.ts`).
--
--    `p_weather` no admite NULL: esta función escribe un clima capturado, no
--    borra uno existente (para eso no hace falta ninguna RPC — nada llama a
--    poner `weather` a NULL una vez escrito, es un hecho pasado).
------------------------------------------------------------------------------
create or replace function public.strava_webhook_update_weather(
  p_secret      text,
  p_owner_id    bigint,
  p_activity_id bigint,
  p_weather     jsonb
) returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_athlete uuid;
  v_updated integer;
begin
  perform private.assert_webhook_secret('strava_webhook', p_secret);

  if p_weather is null then
    raise exception 'strava webhook: weather nulo';
  end if;

  select sc.athlete_id into v_athlete
  from public.strava_connections sc
  where sc.strava_athlete_id = p_owner_id;

  if v_athlete is null then
    return 0;
  end if;

  update public.strava_activities sa
  set weather = p_weather
  where sa.id = p_activity_id
    and sa.athlete_id = v_athlete
    and sa.weather is null;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;


-- ---------------------------------------------------------------------------
-- 3) Permisos — idéntico patrón que el resto de RPCs del webhook: solo
--    `anon` las necesita (el webhook llega sin sesión), `authenticated` no
--    las usa (el atleta con sesión, si algún día necesitara algo parecido,
--    seguiría usando `.from("strava_activities").update(...)` bajo RLS).
-- ---------------------------------------------------------------------------
revoke all on function public.strava_webhook_activity_weather(text, bigint, bigint) from public, authenticated;
revoke all on function public.strava_webhook_update_weather(text, bigint, bigint, jsonb) from public, authenticated;

grant execute on function public.strava_webhook_activity_weather(text, bigint, bigint) to anon;
grant execute on function public.strava_webhook_update_weather(text, bigint, bigint, jsonb) to anon;
