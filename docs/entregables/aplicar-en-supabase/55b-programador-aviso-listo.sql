-- =============================================================================
-- 55b · EL PROGRAMADOR DEL AVISO «YA ESTÁ LISTO» (pg_cron + pg_net, gratis).
-- OPCIONAL: solo hace falta para MANDAR el correo a su hora. La ENTREGA no lo
-- necesita (la 55 la hace perezosa: el enlace personal, la bandeja y el cron
-- diario de Vercel la hacen en cuanto alguien mira).
--
-- PÉGALO SOLO AL ACTIVAR EL CORREO (docs/legal/preparar-carrera/VALIDACION-DATOS.md
-- §16.4), DESPUÉS DE LA 55, en el SQL Editor (no por el MCP: crea extensiones y
-- lee Vault). ANTES, a mano y UNA vez, los dos secretos en Vault (sustituye lo
-- de los ángulos; no los pegues en ningún otro sitio):
--
--   select vault.create_secret('<el MISMO valor que PREPARAR_CARRERA_DB_SECRET en Vercel>', 'preparar_carrera_firma');
--   select vault.create_secret('https://<la app del entrenador>.vercel.app', 'preparar_carrera_url');
--
-- QUÉ HACE: cada 5 minutos, si hay algo programado ya vencido o algún aviso
-- pendiente, llama a `POST <app>/api/preparar-carrera/vencidas` con la cabecera
-- `x-preparar-firma` (`private.preparar_firma_vencidas`, la 55: la MISMA cuenta
-- que la app, con el secreto de Vault, que nunca viaja). La ruta entrega lo
-- vencido y manda los avisos (Resend). Sin nada que hacer, no llama: 0
-- invocaciones de Vercel.
--
-- CÓMO QUITARLO: `select cron.unschedule('preparar-carrera-vencidas');`
-- =============================================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

create or replace function private.preparar_llamar_vencidas()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secreto text;
  v_url text;
  v_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  select s.decrypted_secret into v_secreto from vault.decrypted_secrets s where s.name = 'preparar_carrera_firma';
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'preparar_carrera_url';
  if v_secreto is null or v_url is null or v_url !~ '^https://' then
    return null;
  end if;
  -- Solo si hay algo que hacer (una programada vencida o un aviso esperando).
  if not exists (select 1 from public.informes_carrera_versiones x where x.entregar_a is not null and x.entregar_a <= now())
     and not exists (select 1 from private.informes_avisos_listo a
                       join public.informes_carrera i on i.peticion_id = a.peticion_id
                      where i.estado = 'listo' and (a.tomado_at is null or a.tomado_at < now() - interval '10 minutes')) then
    return null;
  end if;
  return net.http_post(
    url := regexp_replace(v_url, '/+$', '') || '/api/preparar-carrera/vencidas',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-preparar-firma', private.preparar_firma_vencidas(v_secreto, v_ms)),
    timeout_milliseconds := 15000);
end $$;
comment on function private.preparar_llamar_vencidas() is
  '(55b) pg_cron, cada 5 min: si hay algo vencido o un aviso esperando, POST firmado a /api/preparar-carrera/vencidas (la app entrega y manda el correo). El secreto y la URL, de Vault.';
revoke all on function private.preparar_llamar_vencidas() from public, anon, authenticated;

select cron.schedule('preparar-carrera-vencidas', '*/5 * * * *', $$select private.preparar_llamar_vencidas()$$);
