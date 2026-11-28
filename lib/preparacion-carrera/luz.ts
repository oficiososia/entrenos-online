/**
 * NACE AQUÍ y se copia idéntico a Nexo (`entrenos-atleta/lib/preparacion-carrera/luz.ts`,
 * `npm run espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * LA LUZ DEL DÍA DE LA CARRERA (bloque H del informe, DISENO-chatbot-y-entorno.md
 * §3): amanecer y puesta de sol en la salida, la hora local y la DIFERENCIA con
 * la España peninsular (Lanzarote, −1 h), y si la salida es antes del amanecer
 * o la llegada prevista cae después de la puesta (IRONMAN: ¿se acaba de noche?).
 *
 * Todo se CALCULA, sin API ni datos guardados:
 *   · el Sol, con las ecuaciones de la «General Solar Position Calculations» de
 *     la NOAA (Global Monitoring Laboratory; las de su hoja de cálculo): con
 *     cenit 90,833° (refracción y radio del disco), ±1 min en latitudes
 *     medias. La prueba lo compara con las tablas publicadas de Sevilla,
 *     Arrecife y Barcelona;
 *   · la zona horaria, por el país y las coordenadas (España: Canarias o
 *     península; los demás países del catálogo con una sola zona), y la hora
 *     local con `Intl` (los datos de zonas del motor de JavaScript, sin red).
 *     País sin zona conocida → sin luz (mejor nada que una hora mal).
 *
 * Puro: la fecha y las coordenadas entran como datos. Lo llama `informe.ts`
 * (`cifrasDelInforme`) y lo guarda en `cifras.luz`.
 *
 * NO es la luz de la previsión de Nexo (`lib/meteo/luz-del-dia.ts`: amanecer y
 * atardecer que DA Open-Meteo para las franjas de hoy): esto es el día de UNA
 * carrera, meses antes, sin API, con la diferencia horaria y la llegada.
 */

export interface LuzDeLaCarrera {
  /** IANA («Europe/Madrid», «Atlantic/Canary»). */
  zona: string;
  /** HH:MM locales; `null` si ese día el Sol no sale o no se pone (latitudes polares). */
  amanecer: string | null;
  puesta: string | null;
  /** Minutos de la zona menos los de la península ese día (Canarias: −60). `null` si es la misma zona. */
  diferencia_peninsula_min: number | null;
  /** ¿Sale antes del amanecer? `null` sin hora de salida. */
  salida_antes_del_amanecer: boolean | null;
  /** La llegada prevista (salida + duración del plan), HH:MM; `null` sin hora, sin duración o pasada la medianoche. */
  llegada_desde: string | null;
  llegada_hasta: string | null;
  /** ¿La llegada prevista (la más lenta) cae después de la puesta de sol? */
  llegada_despues_de_la_puesta: boolean | null;
  /** De dónde se midió: la salida oficial (logística) o la sede del catálogo. */
  punto: "salida" | "sede";
}

export const FUENTE_DE_LA_LUZ = "NOAA, General Solar Position Calculations (cálculo propio)";

/* ── El Sol (NOAA) ───────────────────────────────────────────────────────── */

const rad = (g: number) => (g * Math.PI) / 180;
const grad = (r: number) => (r * 180) / Math.PI;

/** Día juliano de las 0:00 UTC de AAAA-MM-DD. */
function juliano(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d) / 86_400_000 + 2_440_587.5;
}

/** Declinación (grados) y ecuación del tiempo (minutos) en un día juliano. */
function solEn(jd: number): { declinacion: number; ecuacion_min: number } {
  const T = (jd - 2_451_545) / 36_525;
  const L0 = (((280.46646 + T * (36_000.76983 + 0.0003032 * T)) % 360) + 360) % 360;
  const M = 357.52911 + T * (35_999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) + Math.sin(rad(3 * M)) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const declinacion = grad(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const ecuacion =
    y * Math.sin(2 * rad(L0)) -
    2 * e * Math.sin(rad(M)) +
    4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0)) -
    0.5 * y * y * Math.sin(4 * rad(L0)) -
    1.25 * e * e * Math.sin(2 * rad(M));
  return { declinacion, ecuacion_min: 4 * grad(ecuacion) };
}

const CENIT = 90.833;

/**
 * Minutos UTC desde las 0:00 UTC de la fecha en que sale (`sube`) o se pone el
 * Sol; `null` si ese día no ocurre. Dos vueltas: la primera con el Sol del
 * mediodía, la segunda con el del propio momento.
 */
function momentoUtc(jd0: number, lat: number, lon: number, sube: boolean): number | null {
  let t = 720 - 4 * lon;
  for (let i = 0; i < 2; i++) {
    const { declinacion, ecuacion_min } = solEn(jd0 + t / 1440);
    const x = Math.cos(rad(CENIT)) / (Math.cos(rad(lat)) * Math.cos(rad(declinacion))) - Math.tan(rad(lat)) * Math.tan(rad(declinacion));
    if (x < -1 || x > 1) return null;
    const ha = grad(Math.acos(x));
    const mediodia = 720 - 4 * lon - ecuacion_min;
    t = mediodia + (sube ? -4 : 4) * ha;
  }
  return t;
}

/** Amanecer y puesta (instantes UTC, ms) de un día en un punto. */
export function amanecerYPuesta(fecha: string, lat: number, lon: number): { amanecer: number | null; puesta: number | null } {
  const [y, m, d] = fecha.split("-").map(Number) as [number, number, number];
  const jd0 = juliano(y, m, d);
  const base = Date.UTC(y, m - 1, d);
  const a = momentoUtc(jd0, lat, lon, true);
  const p = momentoUtc(jd0, lat, lon, false);
  return { amanecer: a === null ? null : base + a * 60_000, puesta: p === null ? null : base + p * 60_000 };
}

/* ── La hora local ───────────────────────────────────────────────────────── */

/** Minutos que la zona va por delante de UTC en ese instante (verano incluido). */
export function desfaseMin(zona: string, instante: number): number {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: zona,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(instante));
  const v = (t: string) => Number(partes.find((x) => x.type === t)?.value);
  const local = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"));
  return Math.round((local - Math.floor(instante / 60_000) * 60_000) / 60_000);
}

/** El instante como HH:MM en la zona (redondeado al minuto). */
export function horaLocal(zona: string, instante: number): string {
  const t = Math.round(instante / 60_000) * 60_000;
  const local = new Date(t + desfaseMin(zona, t) * 60_000);
  return `${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")}`;
}

/** Países del catálogo con una sola zona horaria (los de varias van aparte). */
const ZONA_DEL_PAIS: Record<string, string> = {
  francia: "Europe/Paris",
  italia: "Europe/Rome",
  andorra: "Europe/Andorra",
  austria: "Europe/Vienna",
  alemania: "Europe/Berlin",
  suiza: "Europe/Zurich",
  belgica: "Europe/Brussels",
  "paises bajos": "Europe/Amsterdam",
  luxemburgo: "Europe/Luxembourg",
  dinamarca: "Europe/Copenhagen",
  suecia: "Europe/Stockholm",
  finlandia: "Europe/Helsinki",
  estonia: "Europe/Tallinn",
  polonia: "Europe/Warsaw",
  chequia: "Europe/Prague",
  eslovaquia: "Europe/Bratislava",
  croacia: "Europe/Zagreb",
  serbia: "Europe/Belgrade",
  grecia: "Europe/Athens",
  rumania: "Europe/Bucharest",
  turquia: "Europe/Istanbul",
  "reino unido": "Europe/London",
  irlanda: "Europe/Dublin",
};

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** La zona IANA de un punto del catálogo; `null` si no se sabe con seguridad. */
export function zonaHoraria(pais: string | null, lat: number, lon: number): string | null {
  const p = sinTildes(pais ?? "");
  if (p === "espana" || p === "spain") {
    // Canarias: al suroeste de la península, en el Atlántico.
    return lat < 30 && lon < -12 ? "Atlantic/Canary" : "Europe/Madrid";
  }
  if (p === "portugal") {
    if (lon < -20) return "Atlantic/Azores";
    if (lat < 34) return "Atlantic/Madeira";
    return "Europe/Lisbon";
  }
  return ZONA_DEL_PAIS[p] ?? null;
}

export const ZONA_PENINSULAR = "Europe/Madrid";

/* ── La luz del informe ──────────────────────────────────────────────────── */

const MIN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const aMin = (h: string) => {
  const m = MIN.exec(h);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const deMin = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;

export interface DatosDeLaLuz {
  fecha: string | null;
  pais: string | null;
  /** El punto de la salida oficial, si la logística lo tiene; si no, la sede. */
  salida: { lat: number | null; lon: number | null } | null;
  sede: { lat: number | null; lon: number | null };
  hora_salida: string | null;
  /** Duración prevista en minutos (rango: la rápida y la lenta). */
  duracion_min: { min: number; max: number } | null;
}

export function luzDeLaCarrera(d: DatosDeLaLuz): LuzDeLaCarrera | null {
  if (!d.fecha || !/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) return null;
  const desdeSalida = d.salida && d.salida.lat !== null && d.salida.lon !== null;
  const lat = desdeSalida ? d.salida!.lat! : d.sede.lat;
  const lon = desdeSalida ? d.salida!.lon! : d.sede.lon;
  if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const zona = zonaHoraria(d.pais, lat, lon);
  if (!zona) return null;

  const { amanecer, puesta } = amanecerYPuesta(d.fecha, lat, lon);
  const amanecerL = amanecer === null ? null : horaLocal(zona, amanecer);
  const puestaL = puesta === null ? null : horaLocal(zona, puesta);
  const [y, m, dd] = d.fecha.split("-").map(Number) as [number, number, number];
  const mediodia = Date.UTC(y, m - 1, dd, 12);
  const dif = desfaseMin(zona, mediodia) - desfaseMin(ZONA_PENINSULAR, mediodia);

  const salida = d.hora_salida ? aMin(d.hora_salida) : null;
  const llegada =
    salida !== null && d.duracion_min
      ? { desde: salida + Math.round(d.duracion_min.min), hasta: salida + Math.round(d.duracion_min.max) }
      : null;
  // Pasada la medianoche no se dice esa hora (no es «las 01:10» del mismo día), pero sí que se llega
  // de noche: un IRONMAN cuya llegada más lenta pasa de las 24:00 conserva la primera hora.
  const DIA_MIN = 24 * 60;
  const llegadaDesde = llegada && llegada.desde < DIA_MIN ? llegada.desde : null;
  const llegadaHasta = llegada && llegada.hasta < DIA_MIN ? llegada.hasta : null;
  const puestaMin = puestaL ? aMin(puestaL) : null;
  const amanecerMin = amanecerL ? aMin(amanecerL) : null;
  return {
    zona,
    amanecer: amanecerL,
    puesta: puestaL,
    diferencia_peninsula_min: dif === 0 ? null : dif,
    salida_antes_del_amanecer: salida !== null && amanecerMin !== null ? salida < amanecerMin : null,
    llegada_desde: llegadaDesde !== null ? deMin(llegadaDesde) : null,
    llegada_hasta: llegadaHasta !== null ? deMin(llegadaHasta) : null,
    llegada_despues_de_la_puesta: !llegada ? null : llegada.hasta >= DIA_MIN ? true : puestaMin !== null ? llegada.hasta > puestaMin : null,
    punto: desdeSalida ? "salida" : "sede",
  };
}

/** «−1 h», «+1 h», «−30 min» (la diferencia con la península). */
export function fmtDiferencia(min: number): string {
  const signo = min < 0 ? "−" : "+";
  const a = Math.abs(min);
  return a % 60 === 0 ? `${signo}${a / 60} h` : `${signo}${a} min`;
}

