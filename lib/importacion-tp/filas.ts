/**
 * LAS FILAS DEL `workouts.csv` DE TRAININGPEAKS — de las 45 columnas a filas
 * tipadas con lo HECHO y lo PLANIFICADO separados.
 *
 * Lo llaman `pasada-en-seco.ts` (que cuenta) y, en las fases siguientes, el
 * que escribe lo hecho como actividades (F2) y el resumen de temporada (F4).
 * Recibe el TEXTO del CSV (ya sacado del ZIP por `lib/workouts/tp-zip.ts` y
 * troceado por `lib/workouts/tp-csv.ts`); no toca red ni BD.
 *
 * ## La cabecera va POR NOMBRE
 *
 * No por posición: TrainingPeaks ha cambiado el orden y el número de columnas
 * entre versiones del export, y una posición fija leería «pulso medio» donde
 * ahora hay «cadencia» sin un solo error. Se tolera cualquier orden y las
 * columnas que no conoce (se ignoran SIN guardarlas: ver abajo). Si falta una
 * de las imprescindibles se para y se dice cuáles; nunca se rellena con nada.
 *
 * ## Qué columnas se leen, y por qué solo esas
 *
 * Las 45 de un export real medido el 14-oct (`COLUMNAS_TP`): las 23 del
 * entreno (título, tipo, descripción, lo planificado, lo ejecutado, comentarios,
 * RPE, sensación…) y los minutos por zona de pulso y de potencia. Van enteras
 * en `crudo` (es lo que se guardará como `datos` en F2) porque el
 * consentimiento que el entrenador declara cubre «pulso, RPE, sensaciones y
 * comentarios». Una columna que TP añada mañana NO entra: se ignora y se
 * devuelve su nombre en `ignoradas`, porque lo que no está en la lista
 * firmada no se guarda. (Misma disciplina que `TP_ALLOWED_COLUMNS` en el
 * importador de la biblioteca, que es otro importador con otra lista.)
 *
 * ## Qué es «hecho» y qué es «planificado» — calibrado contra §0 de la spec
 *
 *   · **hecho** = la fila trae `TimeTotalInHours` con un número > 0. Es lo
 *     que distingue una sesión que el atleta ejecutó de una que solo estaba
 *     en el calendario. Medido: 342 y 292 en los dos exports reales, exacto
 *     con §0. (Un comentario del atleta sobre una sesión que no hizo
 *     —«no pude nadar»— NO es hecho: hay 2 así en 1.112 filas.)
 *   · **planificado** = la fila trae `PlannedDuration` > 0, `PlannedDistanceInMeters`
 *     > 0 o `WorkoutDescription` no vacía. Medido: 543 y 469 (§0 dice 542 y 469:
 *     la diferencia es UNA fila de bici, ya hecha, que solo lleva distancia
 *     planificada; §0 contaba duración o descripción. Se deja la definición
 *     más ancha porque una prescripción de distancia SÍ es planificar).
 *   · Una fila puede ser las dos cosas (lo planificado y luego ejecutado: 294
 *     y 244), una sola, o ninguna (3 filas con solo un título): esas quedan en
 *     `filas` con `hecho` y `planificado` a `null` y se cuentan en `vacias`.
 *   · **Day Off** no es una sesión: fuera, contado en `dayOff`.
 *
 * Unidades tal como las trae TP, sin convertir: duraciones en HORAS decimales,
 * distancia en METROS, velocidad en m/s, energía en kJ. La conversión es cosa
 * de quien las guarde.
 */

import { parseCsv } from "@/lib/workouts/tp-csv";

/** Las 45 columnas de `workouts.csv` que se leen (y se guardan en `crudo`). */
export const COLUMNAS_TP = [
  "Title",
  "WorkoutType",
  "WorkoutDescription",
  "PlannedDuration",
  "PlannedDistanceInMeters",
  "WorkoutDay",
  "CoachComments",
  "DistanceInMeters",
  "PowerAverage",
  "PowerMax",
  "Energy",
  "AthleteComments",
  "TimeTotalInHours",
  "VelocityAverage",
  "VelocityMax",
  "CadenceAverage",
  "CadenceMax",
  "HeartRateAverage",
  "HeartRateMax",
  "TorqueAverage",
  "TorqueMax",
  "IF",
  "TSS",
  ...Array.from({ length: 10 }, (_, i) => `HRZone${i + 1}Minutes`),
  ...Array.from({ length: 10 }, (_, i) => `PWRZone${i + 1}Minutes`),
  "Rpe",
  "Feeling",
] as const;

/** Sin estas el fichero no se puede interpretar: se para y se dice cuáles faltan. */
export const COLUMNAS_IMPRESCINDIBLES = [
  "WorkoutDay",
  "WorkoutType",
  "Title",
  "WorkoutDescription",
  "PlannedDuration",
  "TimeTotalInHours",
] as const;

export interface Planificado {
  /** Horas decimales. `null` si la fila no la trae. */
  duracionH: number | null;
  /** Metros. */
  distanciaM: number | null;
}

export interface Hecho {
  /** Horas decimales (siempre > 0: es lo que define «hecho»). */
  duracionH: number;
  distanciaM: number | null;
  fcMedia: number | null;
  fcMax: number | null;
  potenciaMedia: number | null;
  potenciaMax: number | null;
  /** kJ. */
  energiaKj: number | null;
  /** m/s. */
  velocidadMedia: number | null;
  velocidadMax: number | null;
  cadenciaMedia: number | null;
  cadenciaMax: number | null;
  rpe: number | null;
  sensacion: number | null;
  comentarioAtleta: string;
  comentarioEntrenador: string;
  /** IF y TSS que calculó TrainingPeaks: solo referencia, nunca carga (decisión 1). */
  ifTp: number | null;
  tssTp: number | null;
}

export interface FilaTp {
  /** `AAAA-MM-DD`. */
  dia: string;
  /** `WorkoutType` tal cual (`Bike`, `Run`, `Swim`, `Strength`, `Brick`, `Custom`…). */
  tipo: string;
  titulo: string;
  /** Su texto, sin tocar (puede traer saltos de línea). */
  descripcion: string;
  planificado: Planificado | null;
  hecho: Hecho | null;
  /** Las columnas conocidas de la fila, por nombre, tal como vinieron. */
  crudo: Record<string, string>;
}

export type LecturaFilas =
  | {
      ok: true;
      filas: FilaTp[];
      /** Filas de datos del CSV (sin la cabecera): `filas.length + dayOff + sinDia`. */
      total: number;
      dayOff: number;
      /** Filas cuyo `WorkoutDay` no es una fecha `AAAA-MM-DD` real: se descartan. */
      sinDia: number;
      /** Filas que se conservan pero no son ni hecho ni planificado (solo un título). */
      vacias: number;
      /** Columnas del fichero que no están en `COLUMNAS_TP`: ignoradas sin guardar. */
      ignoradas: string[];
    }
  | { ok: false; error: string };

const clave = (s: string) => s.trim().toLowerCase();

const CONOCIDAS = new Map<string, string>(COLUMNAS_TP.map((c) => [clave(c), c]));

function numero(s: string | undefined): number | null {
  if (s == null) return null;
  const t = s.trim();
  if (t === "") return null;
  // TP usa punto decimal. Una coma sola (export con configuración regional) se
  // acepta; con punto Y coma ("1,234.5") no se adivina y sale null.
  const n = Number(t.includes(".") ? t : t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** ¿`AAAA-MM-DD` es un día del calendario? */
function esDiaReal(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [a, m, d] = iso.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** ¿Es un «Day Off»? Lo usan aquí (para no contarlo) y `deporte.ts` (que no le da deporte). */
export const esDayOff = (tipo: string) => tipo.replace(/\s+/g, "").toLowerCase() === "dayoff";

/** Lee el texto de un `workouts.csv`. */
export function leerFilasDeTp(texto: string): LecturaFilas {
  const tabla = parseCsv(texto, { separadores: "," });
  const cabecera = tabla[0];
  if (!cabecera) return { ok: false, error: "El fichero está vacío: no trae ni la fila de cabecera." };

  // Posición de cada columna por NOMBRE (sin distinguir mayúsculas ni espacios
  // de más). Si un nombre está repetido, gana la primera.
  const posicion = new Map<string, number>();
  const ignoradas: string[] = [];
  cabecera.forEach((nombre, i) => {
    const k = clave(nombre);
    if (k === "") return;
    if (CONOCIDAS.has(k)) {
      if (!posicion.has(k)) posicion.set(k, i);
    } else ignoradas.push(nombre.trim());
  });

  const faltan = COLUMNAS_IMPRESCINDIBLES.filter((c) => !posicion.has(clave(c)));
  if (faltan.length > 0) {
    return {
      ok: false,
      error:
        `Este CSV no parece el resumen de entrenos de TrainingPeaks: le faltan las columnas ${faltan.join(", ")}. ` +
        "Vuelve a exportar desde «Export Data» eligiendo solo el resumen de entrenos (workouts.csv).",
    };
  }

  const celda = (fila: string[], nombre: string): string => {
    const i = posicion.get(clave(nombre));
    return i == null ? "" : (fila[i] ?? "");
  };

  const filas: FilaTp[] = [];
  let total = 0;
  let dayOff = 0;
  let sinDia = 0;
  let vacias = 0;

  for (const fila of tabla.slice(1)) {
    total++;
    const tipo = celda(fila, "WorkoutType").trim();
    if (esDayOff(tipo)) {
      dayOff++;
      continue;
    }
    const dia = celda(fila, "WorkoutDay").trim();
    if (!esDiaReal(dia)) {
      sinDia++;
      continue;
    }

    const crudo: Record<string, string> = {};
    for (const [k, i] of posicion) crudo[CONOCIDAS.get(k)!] = fila[i] ?? "";

    const titulo = celda(fila, "Title").trim();
    const descripcion = celda(fila, "WorkoutDescription");

    const durHecha = numero(celda(fila, "TimeTotalInHours"));
    const hecho: Hecho | null =
      durHecha != null && durHecha > 0
        ? {
            duracionH: durHecha,
            distanciaM: numero(celda(fila, "DistanceInMeters")),
            fcMedia: numero(celda(fila, "HeartRateAverage")),
            fcMax: numero(celda(fila, "HeartRateMax")),
            potenciaMedia: numero(celda(fila, "PowerAverage")),
            potenciaMax: numero(celda(fila, "PowerMax")),
            energiaKj: numero(celda(fila, "Energy")),
            velocidadMedia: numero(celda(fila, "VelocityAverage")),
            velocidadMax: numero(celda(fila, "VelocityMax")),
            cadenciaMedia: numero(celda(fila, "CadenceAverage")),
            cadenciaMax: numero(celda(fila, "CadenceMax")),
            rpe: numero(celda(fila, "Rpe")),
            sensacion: numero(celda(fila, "Feeling")),
            comentarioAtleta: celda(fila, "AthleteComments"),
            comentarioEntrenador: celda(fila, "CoachComments"),
            ifTp: numero(celda(fila, "IF")),
            tssTp: numero(celda(fila, "TSS")),
          }
        : null;

    const durPlan = numero(celda(fila, "PlannedDuration"));
    const distPlan = numero(celda(fila, "PlannedDistanceInMeters"));
    const planificado: Planificado | null =
      (durPlan != null && durPlan > 0) || (distPlan != null && distPlan > 0) || descripcion.trim() !== ""
        ? {
            duracionH: durPlan != null && durPlan > 0 ? durPlan : null,
            distanciaM: distPlan != null && distPlan > 0 ? distPlan : null,
          }
        : null;

    if (!hecho && !planificado) vacias++;
    filas.push({ dia, tipo, titulo, descripcion, planificado, hecho, crudo });
  }

  // Todas las filas con datos sin una fecha legible: no es un fallo de unas
  // pocas filas, es otro formato de fecha. Se dice, no se devuelve «0 sesiones».
  if (filas.length === 0 && sinDia > 0) {
    return {
      ok: false,
      error:
        "No he podido leer las fechas (columna WorkoutDay): esperaba AAAA-MM-DD en todas las filas. " +
        "Vuelve a exportar el fichero de TrainingPeaks sin abrirlo por el camino.",
    };
  }

  return { ok: true, filas, total, dayOff, sinDia, vacias, ignoradas };
}
