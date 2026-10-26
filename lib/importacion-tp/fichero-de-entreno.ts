/**
 * UN FICHERO DE ENTRENO (.FIT) → LO QUE SE GUARDA DE ÉL — en el navegador del
 * entrenador. De cada fichero del reloj que trae el ZIP de «Export Data» de
 * TrainingPeaks (los «ficheros de actividad») se saca:
 *
 *   · el DÍA local de su comienzo, el deporte y la duración: lo que casa el
 *     fichero con su sesión ya importada (`casar-entrenos.ts`), y
 *   · su MMP (potencia máxima por duración) y su potencia normalizada (NP)
 *     si trae vatios, y, si es una CARRERA, su mejor tiempo por distancia
 *     (`ritmo`, de la velocidad del reloj): lo ÚNICO que se guarda
 *     (`lib/actividades/mmp-guardada.ts`, `lib/carga/potencia-normalizada.ts`,
 *     `ritmoDeRegistrosFit` en `lib/carga/picos-de-carrera.ts`; la NP es la
 *     que pide el TSS de bici: el CSV de TrainingPeaks no la trae). La serie
 *     entera no sale del navegador: 12 meses de ficheros son cientos de MB.
 *
 * Lo llama `leer-fichero.ts`, una vez por fichero de dentro del ZIP. Sin red,
 * sin BD, sin React.
 *
 * ## El lector: `fit-file-parser` (MIT), y solo cuando hace falta
 *
 * `fit-file-parser` (licencia MIT; trae el polyfill `buffer`, también MIT)
 * decodifica el fichero entero. Se carga con `import()` la primera vez que
 * aparece un fichero de entreno, y la pantalla no lo paga si solo se le dan
 * los CSV de resumen. NO el SDK oficial de Garmin: su licencia («FIT Protocol
 * License») prohíbe poner la tecnología a disposición de terceros, y en una
 * app web su código llega al navegador del cliente (decisión del dueño,
 * 16-oct-2026; el porqué entero, en §F5 de
 * `docs/specs/importador-tp-atletas/propuesta.md`).
 *
 * Se le pide que COMPRUEBE (`force: false`; por defecto no lo hace): el CRC
 * de la cabecera y el del fichero, y que lo declarado quepa en lo que hay. Un
 * fichero que falla eso, o cuyo parseo se rompe, es «dañado». Sin `strict`:
 * lo que venga DETRÁS del CRC (otro FIT encadenado, basura) no se lee ni lo
 * descarta.
 *
 * ## La MMP, con la MISMA cuenta que la curva
 *
 * La serie de vatios pasa por `compactarStreams` (cubos de 1 s, lo que se hace
 * con los streams de intervals.icu) y por `computeMmp` (`mmpDeVatios`).
 * Las pausas no cuentan (no hay muestra: igual que en Strava); una muestra sin
 * vatios cuenta como 0 W (igual que un hueco del stream).
 *
 * ## El día: el LOCAL, como TrainingPeaks
 *
 * El FIT guarda los instantes en UTC; el mensaje `activity` lleva además la
 * hora local del reloj (`local_timestamp`), y su diferencia es el desfase (el
 * lector convierte las dos a `Date` con la misma cuenta: restarlas sigue
 * dando el desfase). Sin ese mensaje se usa la zona del navegador (la del
 * entrenador; sus atletas entrenan en la misma, casi siempre).
 *
 * ## Lo que no se lee, se dice
 *
 * Cada fichero que no se puede usar vuelve con su MOTIVO (`MotivoSinLeer`), y
 * la pantalla los cuenta: un TCX/PWX/GPX (no hay lector: solo .FIT), un FIT
 * dañado (su CRC no cuadra), uno sin datos de actividad (un entreno planificado
 * o un curso también son .FIT), un ZIP dentro del ZIP. Nunca «0 sesiones».
 */

import type { ParsedFit } from "fit-file-parser";

import { compactarStreams } from "@/lib/actividades/streams";
import { detalleConAlgo, reconstruirDetalle, type DetalleReconstruido } from "@/lib/actividades/detalle-reconstruido";
import { largosDeFit } from "@/lib/actividades/largos";
import { vueltasDeFit } from "@/lib/actividades/parciales";
import { serieDeRegistrosFit } from "@/lib/actividades/serie";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { mmpDeVatios, type MmpGuardada } from "@/lib/actividades/mmp-guardada";
import { ritmoDeRegistrosFit } from "@/lib/carga/picos-de-carrera";
import type { RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { potenciaNormalizada } from "@/lib/carga/potencia-normalizada";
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
  /** Su potencia normalizada (W), de la misma serie que la MMP; `null` sin vatios (ausente: un lector de antes de la NP). */
  np?: number | null;
  /**
   * Si es una carrera: su mejor tiempo por distancia (metros → segundos), de la
   * velocidad del fichero; `null` si no es carrera o no trae velocidad ni
   * distancia (ausente: un lector de antes del ritmo).
   */
  ritmo?: RitmoGuardado | null;
  /** Mapa, perfil, parciales, vueltas y largos; `null` si el fichero no da para nada de eso (ausente: un lector de antes). */
  detalle?: DetalleReconstruido | null;
}

/** Los `sub_sport` del FIT que son en interior: su «traza» no es un recorrido ni su clima el del atleta. */
const SUB_SPORTS_EN_INTERIOR = new Set(["indoor_cycling", "virtual_activity", "treadmill", "indoor_running", "indoor_rowing", "spin", "indoor_walking"]);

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

/** Un instante del lector (un `Date`) en ms desde 1970; `null` si no lo es. */
const ms = (v: unknown): number | null => (v instanceof Date ? num(v.getTime()) : null);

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

  let datos: ParsedFit;
  try {
    const { default: FitParser } = await import("fit-file-parser");
    // `force: false`: que compruebe los CRC (por defecto NO lo hace). Las
    // unidades por defecto son las que se usan: vatios, instantes (como
    // `Date`), duraciones (en s: el perfil ya aplica su escala 1000), el
    // deporte (como texto: «cycling», «strength_training») y, para el ritmo,
    // velocidad en m/s y distancia en m (`speedUnit`/`lengthUnit` por defecto).
    datos = await new FitParser({ force: false, mode: "list" }).parseAsync(bytes.slice().buffer);
  } catch {
    return fallo("danado");
  }

  const sesiones = datos.sessions ?? [];
  const registros = datos.records ?? [];
  const actividad = datos.messages?.activity?.[0];
  const fileId = datos.file_ids?.[0];
  if (fileId && typeof fileId.type === "string" && fileId.type !== "activity") return fallo("sin_actividad");

  // Los instantes, en ms desde 1970 (UTC).
  const conTiempo = registros.filter((r) => ms(r.timestamp) != null);
  const inicioMs = ms(sesiones[0]?.start_time) ?? ms(conTiempo[0]?.timestamp) ?? null;
  if (inicioMs == null || (sesiones.length === 0 && conTiempo.length === 0)) return fallo("sin_actividad");

  // Duración: la del cronómetro de sus sesiones; sin sesiones, de la primera a la última muestra.
  const conCrono = sesiones.map((s) => num(s.total_timer_time)).filter((t): t is number => t != null);
  const duracion =
    conCrono.length > 0
      ? conCrono.reduce((a, b) => a + b, 0)
      : conTiempo.length > 1
        ? (ms(conTiempo[conTiempo.length - 1].timestamp)! - ms(conTiempo[0].timestamp)!) / 1000
        : null;

  // Deporte: el de la sesión si es una; si son varias de deportes distintos, ninguno.
  const deportes = new Set(sesiones.map((s) => deporteDeFit(s.sport, s.sub_sport)));
  const deporte =
    sesiones.length > 0 ? (deportes.size === 1 ? [...deportes][0] : null) : deporteDeFit(datos.sports?.[0]?.sport, null);

  // El día local: con el desfase del propio reloj si lo trae; si no, en la zona del navegador.
  const local = ms(actividad?.local_timestamp);
  const marca = ms(actividad?.timestamp);
  const desfaseMs = local != null && marca != null && Math.abs(local - marca) <= DESFASE_MAXIMO_S * 1000 ? local - marca : null;
  const dia = desfaseMs != null ? new Date(inicioMs + desfaseMs).toISOString().slice(0, 10) : diaEnZona(inicioMs, zona);

  // Los vatios, a cubos de 1 s y con la MISMA cuenta que la curva.
  let mmp: MmpGuardada | null = null;
  let np: number | null = null;
  if (conTiempo.some((r) => num(r.power) != null)) {
    const t0 = ms(conTiempo[0].timestamp)!;
    const series = compactarStreams({
      time: conTiempo.map((r) => (ms(r.timestamp)! - t0) / 1000),
      watts: conTiempo.map((r) => num(r.power)),
    });
    if (series?.watts) {
      mmp = mmpDeVatios(series.watts, series.bucket_s, undefined, series.sampled_at_s);
      np = mmp ? potenciaNormalizada(series.watts, series.bucket_s, series.sampled_at_s) : null;
    }
  }

  // El ritmo, solo de las carreras (la «Peaks - Pace: Run»), con la MISMA cuenta que la curva.
  const ritmo = sportToDiscipline(deporte) === "carrera" ? ritmoDeRegistrosFit(conTiempo as unknown as ReadonlyArray<Record<string, unknown>>) : null;

  // El detalle (mapa, perfil, parciales, vueltas, largos), de la misma serie a cubos de 1 s.
  let detalle: DetalleReconstruido | null = null;
  try {
    const disciplina = sportToDiscipline(deporte);
    const s0 = sesiones[0] as Record<string, unknown> | undefined;
    const enInterior = sesiones.some((s) => typeof s.sub_sport === "string" && SUB_SPORTS_EN_INTERIOR.has(s.sub_sport));
    const piscina = disciplina === "natacion" && s0?.sub_sport !== "open_water" ? num(s0?.pool_length) : null;
    const d = reconstruirDetalle({
      serie: serieDeRegistrosFit(conTiempo as unknown as ReadonlyArray<Record<string, unknown>>),
      disciplina,
      inicioIso: new Date(inicioMs).toISOString(),
      enInterior,
      vueltas: piscina ? null : vueltasDeFit(datos.laps as unknown as ReadonlyArray<Record<string, unknown>>),
      largos: piscina ? largosDeFit(datos.lengths as unknown as ReadonlyArray<Record<string, unknown>>, piscina) : null,
      piscina_m: piscina,
    });
    detalle = detalleConAlgo(d) ? d : null;
  } catch {
    // Un fichero raro no tumba lo demás: la MMP y el ritmo ya están.
    detalle = null;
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
      np,
      ritmo,
      detalle,
    },
  };
}
