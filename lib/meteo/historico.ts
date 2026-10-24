// ESPEJO de entrenos-atleta/lib/meteo/historico.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import "server-only";

/**
 * EL CLIMA DE UNA ACTIVIDAD PASADA — la hora de su salida, en su sitio, de
 * Open-Meteo: temperatura, humedad, viento y, sobre todo, el WBGT (el índice
 * de estrés térmico; la temperatura a secas miente en el clima seco español,
 * ver `wbgt.ts`).
 *
 *   · Hasta `DIAS_EN_LA_PREVISION` días atrás, la API de previsión
 *     (`/v1/forecast` con `start_date`/`end_date`): la del plan normal.
 *   · Más atrás, la de archivo (`archive-api`, `/v1/archive`), que pide el
 *     plan Professional; si la suscripción no la incluye, responde un error y
 *     esa actividad se queda sin clima (nunca un clima inventado).
 *
 * Las coordenadas viajan redondeadas a 2 decimales (`redondearCoordenada`: la
 * rejilla del modelo es de ~7 km, más precisión solo regala la posición del
 * atleta). Lo pide el detalle de la actividad, que lo GUARDA
 * (`actividad_clima`): el reanálisis se recalcula y dentro de seis meses no
 * daría el mismo número.
 *
 * ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { claveOpenMeteo, hostOpenMeteo, mapearRespuesta, redondearCoordenada } from "./open-meteo";
import { calcularWbgt } from "./wbgt";

export const DIAS_EN_LA_PREVISION = 90;

const VARIABLES = [
  "temperature_2m",
  "relative_humidity_2m",
  "dew_point_2m",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "shortwave_radiation",
  "direct_radiation",
  "diffuse_radiation",
  "surface_pressure",
  "cloud_cover",
] as const;

const TIMEOUT_MS = 15_000;

/** El clima de la hora de la salida, tal como se guarda y se pinta. */
export interface ClimaDeActividad {
  v: 1;
  /** La hora (UTC, en punto) que describe. */
  hora: string;
  /** La posición consultada, ya redondeada a 2 decimales. */
  lat: number;
  lng: number;
  temperaturaC: number;
  humedadPct: number;
  puntoRocioC: number;
  vientoKmh: number;
  /** De dónde VIENE (0° = norte). */
  vientoDirGrados: number;
  rachaKmh: number | null;
  nubosidadPct: number | null;
  wbgtC: number;
  wbgtConfianza: "alta" | "baja";
  api: "forecast" | "archive";
  capturadoEn: string;
}

/** La hora en punto (UTC) de un instante, como la escribe Open-Meteo: `2026-08-15T10:00`. */
export function horaEnPunto(instanteIso: string): string | null {
  const ms = Date.parse(instanteIso);
  if (Number.isNaN(ms)) return null;
  // Al punto más cercano: una salida a las 9:50 es el clima de las 10.
  const h = new Date(Math.round(ms / 3_600_000) * 3_600_000);
  return h.toISOString().slice(0, 13) + ":00";
}

/** La URL que hay que pedir para el clima de `instanteIso` en `lat`,`lng`; o por qué no se puede. */
export function consultaHistorica(
  lat: number,
  lng: number,
  instanteIso: string,
  ahoraIso: string,
  clave: string | null,
): { ok: true; url: string; api: "forecast" | "archive"; hora: string } | { ok: false; motivo: string } {
  const hora = horaEnPunto(instanteIso);
  const ahora = Date.parse(ahoraIso);
  if (!hora || Number.isNaN(ahora)) return { ok: false, motivo: "Fecha ilegible." };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { ok: false, motivo: "Posición ilegible." };
  }
  const edadDias = (ahora - Date.parse(`${hora}:00Z`)) / 86_400_000;
  if (edadDias < 0) return { ok: false, motivo: "La actividad aún no ha pasado." };
  const api = edadDias <= DIAS_EN_LA_PREVISION ? "forecast" : "archive";
  const dia = hora.slice(0, 10);
  const params = new URLSearchParams({
    latitude: redondearCoordenada(lat).toFixed(2),
    longitude: redondearCoordenada(lng).toFixed(2),
    hourly: VARIABLES.join(","),
    timezone: "UTC",
    start_date: dia,
    end_date: dia,
  });
  if (clave) params.set("apikey", clave);
  const ruta = api === "forecast" ? "/v1/forecast" : "/v1/archive";
  return { ok: true, url: `${hostOpenMeteo(api === "forecast" ? "api" : "archive-api", clave)}${ruta}?${params}`, api, hora };
}

/** La respuesta de Open-Meteo → el clima de `hora` (con su WBGT), o `null` si esa hora no viene. */
export function climaDeRespuesta(
  json: unknown,
  hora: string,
  lat: number,
  lng: number,
  api: "forecast" | "archive",
  capturadoEn: string,
): ClimaDeActividad | null {
  const m = mapearRespuesta(json, capturadoEn);
  if (!m) return null;
  const i = m.horas.indexOf(hora);
  if (i < 0) return null;
  const c = m.condiciones[i];
  const la = redondearCoordenada(lat);
  const ln = redondearCoordenada(lng);
  const w = calcularWbgt(c, la, ln, `${hora}:00Z`);
  return {
    v: 1,
    hora,
    lat: la,
    lng: ln,
    temperaturaC: c.temperaturaC,
    humedadPct: c.humedadPct,
    puntoRocioC: c.puntoRocioC,
    vientoKmh: c.vientoKmh,
    vientoDirGrados: c.vientoDirGrados,
    rachaKmh: c.rachaKmh,
    nubosidadPct: c.nubosidadPct,
    wbgtC: w.wbgtC,
    wbgtConfianza: w.confianza,
    api,
    capturadoEn,
  };
}

/** Lo que vuelve de la base → el clima, o `null` si no tiene la forma. */
export function leerClimaDeActividad(v: unknown): ClimaDeActividad | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? (o[k] as number) : null);
  const req = ["lat", "lng", "temperaturaC", "humedadPct", "puntoRocioC", "vientoKmh", "vientoDirGrados", "wbgtC"].map(n);
  if (o.v !== 1 || typeof o.hora !== "string" || req.some((x) => x == null)) return null;
  const [lat, lng, temperaturaC, humedadPct, puntoRocioC, vientoKmh, vientoDirGrados, wbgtC] = req as number[];
  return {
    v: 1,
    hora: o.hora,
    lat,
    lng,
    temperaturaC,
    humedadPct,
    puntoRocioC,
    vientoKmh,
    vientoDirGrados,
    rachaKmh: n("rachaKmh"),
    nubosidadPct: n("nubosidadPct"),
    wbgtC,
    wbgtConfianza: o.wbgtConfianza === "alta" ? "alta" : "baja",
    api: o.api === "archive" ? "archive" : "forecast",
    capturadoEn: typeof o.capturadoEn === "string" ? o.capturadoEn : "",
  };
}

/** Pide el clima de la salida a Open-Meteo. `ok: false` = la petición falló (no «hizo bueno»). */
export async function obtenerClimaHistorico(
  lat: number,
  lng: number,
  instanteIso: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; clima: ClimaDeActividad | null } | { ok: false; error: string }> {
  const ahora = new Date().toISOString();
  const q = consultaHistorica(lat, lng, instanteIso, ahora, claveOpenMeteo());
  if (!q.ok) return { ok: false, error: q.motivo };
  let r: Response;
  try {
    r = await fetchImpl(q.url, {
      headers: { "User-Agent": "entrenos/0.1 (app de entrenamiento; contacto vía github)" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: "No se ha podido contactar con el servicio meteorológico." };
  }
  if (!r.ok) return { ok: false, error: `El servicio meteorológico ha respondido ${r.status}.` };
  let json: unknown;
  try {
    json = await r.json();
  } catch {
    return { ok: false, error: "El servicio meteorológico ha devuelto algo ilegible." };
  }
  return { ok: true, clima: climaDeRespuesta(json, q.hora, lat, lng, q.api, ahora) };
}
