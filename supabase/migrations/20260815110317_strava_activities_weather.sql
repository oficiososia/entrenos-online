-- Clima de cada actividad, capturado EN EL MOMENTO de emparejarla.
--
-- POR QUE AL EMPAREJAR Y NO BAJO DEMANDA — dos motivos, y los dos pesan igual:
--
--   1) El archivo de reanalisis meteorologico (ERA5/ECMWF, lo que sirve
--      Open-Meteo) SE RECALCULA con el tiempo segun llegan mas observaciones.
--      Si se consulta "la temperatura de esta actividad" dentro de seis meses,
--      el numero que devuelva el modelo ya no sera el mismo que hoy. Un dato
--      historico que cambia bajo los pies no sirve para comparar entrenos.
--
--   2) La API HISTORICA de Open-Meteo no esta en el plan gratuito; la de
--      PRONOSTICO si, y cubre unos dias hacia atras. Capturar justo cuando la
--      actividad se empareja (o se sincroniza por primera vez) esquiva las dos
--      cosas a la vez: el numero queda fijado para siempre y no hace falta
--      pagar por historico.
--
-- De ahi que esto sea una columna que se rellena UNA VEZ y no se vuelve a
-- tocar — ver la comprobacion de idempotencia en
-- `lib/strava/weather-geo.ts::debeCapturar`. No es un cache que expira: es un
-- hecho pasado.
--
--
-- QUE GUARDA (ver el contrato completo en `lib/strava/weather-capture.ts`)
--
-- Un jsonb con la condicion meteorologica completa (temperatura, humedad,
-- viento, radiacion, presion...), el WBGT calculado y la coordenada
-- REDONDEADA que se consulto. Guarda mas de lo que hoy se usa en pantalla a
-- proposito: con temperatura + humedad + fecha de cada entreno se puede medir
-- mas adelante la ACLIMATACION real del atleta al calor (que 25 C en marzo no
-- es lo mismo que 25 C en agosto si nadie esta aclimatado en marzo). Ese
-- calculo no se construye aqui — solo se deja el dato guardado para poder
-- construirlo.
--
--
-- POR QUE NO SE APLICA ESTA MIGRACION TODAVIA
--
-- Esta migracion se entrega junto con el modulo que la consume
-- (`lib/strava/weather-capture.ts`), que a su vez depende de un contrato que
-- otro agente esta construyendo en paralelo en `lib/meteo/`. Hasta que ese
-- modulo exista y el conjunto se pruebe de punta a punta, esta migracion NO
-- debe aplicarse a ningun entorno.

alter table public.strava_activities
  add column if not exists weather jsonb;

comment on column public.strava_activities.weather is
  'Condicion meteorologica en el instante y lugar de inicio de la actividad, '
  'capturada UNA VEZ al emparejar (nunca bajo demanda: el reanalisis se '
  'recalcula con el tiempo, y la API historica de Open-Meteo no es gratuita). '
  'jsonb con forma RegistroClimaActividad (ver lib/strava/weather-capture.ts): '
  'condicion (temperatura, humedad, viento, radiacion, presion...), wbgt '
  '(estres termico calculado), la coordenada REDONDEADA a 2 decimales que se '
  'consulto (privacidad: el modelo resuelve en rejilla de ~7 km, mas '
  'decimales no ganan precision) y el instante ISO consultado. NULL cuando la '
  'actividad no tiene polilinea (rodillo, piscina) o la captura fallo — '
  'ausencia de dato, nunca un cero disfrazado. No se recalcula una vez '
  'escrito: es un hecho pasado, no una cache.';

-- Autoservicio del atleta: la ruta de sincronizacion manual
-- (app/api/strava/sync/route.ts) corre con la sesion `authenticated` del
-- propio atleta, igual que el backfill de TSS. Sin este grant, el UPDATE
-- casaria con 0 filas y PostgREST responderia 204 sin error — exactamente el
-- fallo mudo que documenta 20260802140000_strava_activities_athlete_writes.sql
-- para tss/if_factor. Aditivo: no toca los grants de columna que ya existen.
grant update (weather) on public.strava_activities to authenticated;

-- GAP CONOCIDO, sin cerrar en esta migracion: el emparejamiento AUTOMATICO
-- que llega por el webhook de Strava corre sin sesion, con el rol `anon` y
-- las RPC security-definer de 20260731120000_strava_webhook_rpcs.sql. Ese
-- camino NO tiene hoy forma de escribir esta columna (anon no tiene ningun
-- grant sobre strava_activities). Si se decide capturar clima tambien ahi,
-- hace falta una RPC nueva `strava_webhook_update_weather(p_secret, ...)` con
-- el mismo guardado de secreto que las demas — no se crea aqui porque el
-- webhook (`lib/strava/webhook.ts`) es de otro agente y wirearla sin
-- coordinar con el seria arriesgado.
