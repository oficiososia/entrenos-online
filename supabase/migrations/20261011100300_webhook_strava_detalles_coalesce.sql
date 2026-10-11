-- =============================================================================
-- Lote 5 (BD) · 4/5 — Webhook de Strava: no pisar con NULL los detalles que ya hay
-- =============================================================================
--
-- QUÉ
--   Reescribe public.strava_webhook_upsert_activity_details(text, bigint, bigint,
--   jsonb×6) con la MISMA firma, el MISMO guard (secreto + propiedad de la
--   actividad) y los mismos permisos, cambiando solo el `on conflict do update`:
--   cada columna pasa a `coalesce(excluded.x, strava_activity_details.x)`, igual
--   que ya hace la RPC de la app (strava_upsert_activity_details, 12 args).
--
-- POR QUÉ (bug)
--   En un evento `update` de una actividad ya guardada, el webhook
--   (entrenos-atleta/lib/strava/webhook.ts, bloque «3) Zones + streams + clima»)
--   pide zonas y streams a Strava con `.catch()` que devuelve vacío si fallan
--   (429, 5xx, timeout). Vacío llega aquí como NULL y la versión actual hace
--   `hr_zone_buckets = excluded.hr_zone_buckets`, etc.: un fallo transitorio de
--   Strava BORRA las zonas, los streams, los splits y las vueltas que ya estaban.
--   El propio webhook.ts lo deja anotado: «`strava_webhook_upsert_activity_details`
--   NO hace `coalesce` (la de la app sí)».
--
-- EFECTO SECUNDARIO ACEPTADO
--   Si Strava quitara de verdad un dato (p. ej. el atleta borra los streams), el
--   NULL ya no lo borra aquí: se conserva el último valor bueno. Es el mismo
--   comportamiento que tiene la RPC de la app desde mayo.
--
-- PRUEBA
--   Firma y cuerpo actuales leídos con pg_get_functiondef el 2026-10-11. El
--   cuerpo nuevo solo difiere en las 6 líneas del `do update set`.
--   Único llamador: entrenos-atleta/lib/strava/webhook.ts:452 (clave anon +
--   STRAVA_WEBHOOK_DB_SECRET). `create or replace` conserva la ACL actual
--   (anon + service_role + postgres), que es la que necesita el webhook.
--
-- CÓMO REVERTIR
--   Volver a crear la función con el `do update set` sin coalesce:
--     hr_zone_buckets = excluded.hr_zone_buckets, power_zone_buckets = excluded.power_zone_buckets,
--     splits_metric = excluded.splits_metric, best_efforts = excluded.best_efforts,
--     streams = excluded.streams, laps = excluded.laps, updated_at = now()
--   (cuerpo íntegro en entrenos-atleta/supabase/migrations/20260731155608_strava_webhook_rpcs.sql
--    más la columna laps).
--
-- DESPUÉS DE APLICAR
--   Quitar en entrenos-atleta/lib/strava/webhook.ts el comentario «OJO: ... NO
--   hace `coalesce`» (y el «Mismo riesgo que `zones`» de streams), que dejan de
--   ser verdad.
-- =============================================================================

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
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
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
    -- coalesce: un NULL (dato que Strava no devolvió en ESTA llamada) no pisa
    -- el valor bueno que ya había. Mismo criterio que strava_upsert_activity_details.
    hr_zone_buckets    = coalesce(excluded.hr_zone_buckets,    strava_activity_details.hr_zone_buckets),
    power_zone_buckets = coalesce(excluded.power_zone_buckets, strava_activity_details.power_zone_buckets),
    splits_metric      = coalesce(excluded.splits_metric,      strava_activity_details.splits_metric),
    best_efforts       = coalesce(excluded.best_efforts,       strava_activity_details.best_efforts),
    streams            = coalesce(excluded.streams,            strava_activity_details.streams),
    laps               = coalesce(excluded.laps,               strava_activity_details.laps),
    updated_at         = now();
end;
$function$;
