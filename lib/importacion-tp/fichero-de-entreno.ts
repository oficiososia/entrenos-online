/**
 * UN FICHERO DE ENTRENO (.FIT) → LO QUE SE GUARDA DE ÉL — en el navegador del
 * entrenador. De cada fichero del reloj que trae el ZIP de «Export Data» de
 * TrainingPeaks (los «ficheros de actividad») se saca:
 *
 *   · el DÍA local de su comienzo, el deporte y la duración: lo que casa el
 *     fichero con su sesión ya importada (`casar-entrenos.ts`), y
 *   · su MMP (potencia máxima por duración) si trae vatios: lo ÚNICO que se
 *     guarda (`lib/strava/mmp-guardada.ts`). La serie entera no sale del
 *     navegador: 12 meses de ficheros son cientos de MB.
 *
 * Lo llama `leer-fichero.ts`, una vez por fichero de dentro del ZIP. Sin red,
 * sin BD, sin React.
 *
 * ## El lector: el SDK oficial de Garmin, y solo cuando hace falta
 *
 * `@garmin/fitsdk` (el SDK de FIT de Garmin, sin dependencias) decodifica el
 * fichero entero y comprueba su CRC. Pesa ~430 KB minificado (~62 KB en gzip):
 * se carga con `import()` la primera vez que aparece un fichero de entreno, y
 * la pantalla no lo paga si solo se le dan los CSV de resumen.
 *
 * ## La MMP, con la MISMA cuenta que la curva
 *
 * La serie de vatios pasa por `compactarStreams` (cubos de 1 s, lo que se hace
 * con los streams de Strava e intervals.icu) y por `computeMmp` (`mmpDeVatios`).
 * Las pausas no cuentan (no hay muestra: igual que en Strava); una muestra sin
 * vatios cuenta como 0 W (igual que un hueco del stream).
 *
 * ## El día: el LOCAL, como TrainingPeaks
 *
 * El FIT guarda los instantes en UTC; el mensaje `activity` lleva además la
 * hora local del reloj (`localTimestamp`), y su diferencia es el desfase. Sin
 * ese mensaje se usa la zona del navegador (la del entrenador; sus atletas
 * entrenan en la misma, casi siempre).
 *
 * ## Lo que no se lee, se dice
 *
 * Cada fichero que no se puede usar vuelve con su MOTIVO (`MotivoSinLeer`), y
 * la pantalla los cuenta: un TCX/PWX/GPX (no hay lector: solo .FIT), un FIT
 * dañado (su CRC no cuadra), uno sin datos de actividad (un entreno planificado
 * o un curso también son .FIT), un ZIP dentro del ZIP. Nunca «0 sesiones».
 */

import type { ActivityMesg, FileIdMesg, RecordMesg, SessionMesg } from "@garmin/fitsdk";

import { compactarStreams } from "@/lib/actividades/streams";
import { mmpDeVatios, type MmpGuardada } from "@/lib/strava/mmp-guardada";
import { descomprimirGzip, esGzip, pareceZip } from "@/lib/workouts/tp-zip";

/** Lo que se saca de un fichero de entreno. */
export interface EntrenoLeido {
  /** Su nombre dentro del ZIP. */
  nombre: string;
  /** Comienzo, en ms desde 1970 (UTC). Con la duración, distingue el mismo fichero en dos ZIP. */
  inicioMs: number;
  /** Día LOCAL de su comienzo, `AAAA-MM-DD`: el de TrainingPeaks. */
  dia: string;
  /** Deporte en el vocabulario de Strava (`Ride`, `Run`…), como `trainingpeaks_activities.sport_type`. */
  deporte: string | null;
  /** Tiempo con el cronómetro en marcha, en segundos (el de TrainingPeaks). */
  duracionS: number | null;
  /** Su MMP; `null` = el fichero no trae vatios. */
  mmp: MmpGuardada | null;
}

/** Por qué un fichero del ZIP no se ha podido usar. */
export type MotivoSinLeer = "sin_lector" | "danado" | "sin_actividad" | "zip_dentro" | "no_es_entreno";

export type LecturaDeEntreno =
  | { ok: true; entreno: EntrenoLeido }
  | { ok: false; nombre: string; motivo: MotivoSinLeer };

/** El motivo en palabras del entrenador (en plural: se cuentan). */
export const TEXTO_DEL_MOTIVO: Readonly<Record<MotivoSinLeer, string>> = {
  sin_lector: "TCX, PWX o GPX (solo se leen los .FIT)",
  danado: "dañados",
  sin_actividad: "sin datos de una actividad",
  zip_dentro: "ZIP dentro del ZIP",
  no_es_entreno: "no son ficheros de entreno",
};

/** Segundos entre 1970-01-01 y 1989-12-31 (el «cero» de los instantes de un FIT). */
const EPOCA_FIT_S = 631_065_600;

/** Un desfase horario mayor que este no es una zona horaria: es un reloj mal puesto. */
const DESFASE_MAXIMO_S = 15 * 3600;

/** ¿Este nombre es de algo que no hay que mirar (carpetas, basura de macOS)? */
export function esRuido(nombre: string): boolean {
  return nombre.endsWith("/") || nombre.startsWith("__MACOSX/") || /(^|\/)\.DS_Store$/.test(nombre) || /(^|\/)\._/.test(nombre);
}

/** ¿Los bytes son de un fichero FIT? (cabecera de 12 o 14 bytes con «.FIT» en 8-11) */
export function pareceFit(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 14 &&
    (bytes[0] === 12 || bytes[0] === 14) &&
    bytes[8] === 0x2e && // .
    bytes[9] === 0x46 && // F
    bytes[10] === 0x49 && // I
    bytes[11] === 0x54 // T
  );
}

/** ¿Parecen texto XML (TCX, PWX, GPX)? */
function pareceXml(bytes: Uint8Array, nombre: string): boolean {
  if (/\.(tcx|pwx|gpx)(\.gz)?$/i.test(nombre)) return true;
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3; // BOM
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)) i++;
  return bytes[i] === 0x3c; // <
}

/**
 * El deporte del FIT en el vocabulario de Strava, que es el que guarda
 * `trainingpeaks_activities` (`lib/importacion-tp/deporte.ts`) y el que
 * entiende `familiaDeporte`. Lo que no se reconoce va con su nombre del FIT
 * (una familia propia: no casa con una sesión de otro deporte); un fichero
 * multideporte o genérico va SIN deporte (no descarta: casa por día y duración).
 */
export function deporteDeFit(sport: unknown, subSport: unknown): string | null {
  const s = typeof sport === "string" ? sport : null;
  const sub = typeof subSport === "string" ? subSport : null;
  switch (s) {
    case "cycling":
      return sub === "mountain" ? "MountainBikeRide" : "Ride";
    case "e_biking":
      return "EBikeRide";
    case "running":
      return "Run";
    case "swimming":
      return "Swim";
    case "walking":
      return "Walk";
    case "hiking":
      return "Hike";
    case "rowing":
      return "Rowing";
    case "cross_country_skiing":
      return "NordicSki";
    case "training":
      return sub === "strength_training" ? "WeightTraining" : "Workout";
    case null:
    case "generic":
    case "multisport":
    case "transition":
    case "all":
      return null;
    default:
      return s;
  }
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** La zona horaria de quien lee (el navegador del entrenador). */
function zonaDelNavegador(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** `AAAA-MM-DD` de un instante en una zona horaria. */
function diaEnZona(ms: number, zona: string): string {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(ms));
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? "";
  return `${p("year")}-${p("month")}-${p("day")}`;
}

/**
 * Lee UN fichero del ZIP. `zona` es la zona horaria para cuando el fichero no
 * trae su hora local (por defecto, la del navegador).
 */
export async function leerEntreno(nombre: string, crudos: Uint8Array, zona: string = zonaDelNavegador()): Promise<LecturaDeEntreno> {
  const fallo = (motivo: MotivoSinLeer): LecturaDeEntreno => ({ ok: false, nombre, motivo });

  let bytes = crudos;
  if (esGzip(bytes)) {
    try {
      bytes = await descomprimirGzip(bytes);
    } catch {
      return fallo("danado");
    }
  }
  if (pareceZip(bytes)) return fallo("zip_dentro");
  if (!pareceFit(bytes)) return fallo(pareceXml(bytes, nombre) ? "sin_lector" : "no_es_entreno");

  const { Decoder, Stream } = await import("@garmin/fitsdk");
  const decoder = new Decoder(Stream.fromByteArray(bytes));
  if (!decoder.checkIntegrity()) return fallo("danado");
  const { messages, errors } = decoder.read({
    convertDateTimesToDates: false,
    mergeHeartRates: false,
    expandComponents: false,
    expandSubFields: false,
  });
  if (errors.length > 0) return fallo("danado");

  const sesiones = (messages.sessionMesgs ?? []) as SessionMesg[];
  const registros = (messages.recordMesgs ?? []) as RecordMesg[];
  const actividad = ((messages.activityMesgs ?? []) as ActivityMesg[])[0];
  const fileId = ((messages.fileIdMesgs ?? []) as FileIdMesg[])[0];
  if (fileId && typeof fileId.type === "string" && fileId.type !== "activity") return fallo("sin_actividad");

  // Los instantes, en segundos desde la época del FIT.
  const conTiempo = registros.filter((r) => num(r.timestamp) != null);
  const inicio = num(sesiones[0]?.startTime) ?? num(conTiempo[0]?.timestamp) ?? null;
  if (inicio == null || (sesiones.length === 0 && conTiempo.length === 0)) return fallo("sin_actividad");

  // Duración: la del cronómetro de sus sesiones; sin sesiones, de la primera a la última muestra.
  const conCrono = sesiones.map((s) => num(s.totalTimerTime)).filter((t): t is number => t != null);
  const duracion =
    conCrono.length > 0
      ? conCrono.reduce((a, b) => a + b, 0)
      : conTiempo.length > 1
        ? num(conTiempo[conTiempo.length - 1].timestamp)! - num(conTiempo[0].timestamp)!
        : null;

  // Deporte: el de la sesión si es una; si son varias de deportes distintos, ninguno.
  const deportes = new Set(sesiones.map((s) => deporteDeFit(s.sport, s.subSport)));
  const deporte =
    sesiones.length > 0
      ? deportes.size === 1
        ? [...deportes][0]
        : null
      : deporteDeFit(((messages.sportMesgs ?? [])[0] as { sport?: unknown } | undefined)?.sport, null);

  // El día local: con el desfase del propio reloj si lo trae; si no, en la zona del navegador.
  const local = num(actividad?.localTimestamp);
  const marca = num(actividad?.timestamp);
  const desfase = local != null && marca != null && Math.abs(local - marca) <= DESFASE_MAXIMO_S ? local - marca : null;
  const inicioMs = (inicio + EPOCA_FIT_S) * 1000;
  const dia = desfase != null ? new Date(inicioMs + desfase * 1000).toISOString().slice(0, 10) : diaEnZona(inicioMs, zona);

  // Los vatios, a cubos de 1 s y con la MISMA cuenta que la curva.
  let mmp: MmpGuardada | null = null;
  if (conTiempo.some((r) => num(r.power) != null)) {
    const t0 = num(conTiempo[0].timestamp)!;
    const series = compactarStreams({
      time: conTiempo.map((r) => num(r.timestamp)! - t0),
      watts: conTiempo.map((r) => num(r.power)),
    });
    if (series?.watts) mmp = mmpDeVatios(series.watts, series.bucket_s);
  }

  return {
    ok: true,
    entreno: {
      nombre,
      inicioMs,
      dia,
      deporte,
      duracionS: duracion != null && duracion > 0 ? Math.round(duracion) : null,
      mmp,
    },
  };
}
