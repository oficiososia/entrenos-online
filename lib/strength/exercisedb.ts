/**
 * exercisedb.ts — Enlace de los ejercicios de gimnasio a su ficha de ExerciseDB.
 *
 * QUÉ HACE. Dado un ejercicio del catálogo (`lib/strength/catalog.ts`), devuelve
 * a qué ficha de ExerciseDB (AscendAPI) apunta (`externalRef`), la URL de su GIF,
 * la URL de la ficha y los músculos de esa ficha. Es PURO: no hace ninguna
 * petición ni importa nada de servidor.
 *
 * QUÉ NO HACE. No sustituye a nada: el ejercicio, su nombre y su aviso son los
 * del entrenador (catálogo). ExerciseDB solo aporta una referencia visual y los
 * músculos. No se copian las ~1.500 fichas: solo se enlazan los 35 ejercicios
 * con equivalente fiel; el resto queda SIN enlace a propósito (sin equivalente
 * fiel o ambiguo, p. ej. `press_mancuernas`).
 *
 * LOS MÚSCULOS ESTÁN COPIADOS UNA VEZ (consulta del 2026-10-19 a la ficha real
 * de cada id, traducidos con `MUSCULO_ES`), para no depender de la API en
 * tiempo de ejecución. Son los de la ficha, no los del entrenador: p. ej. la API
 * marca «glúteos» como principal de la sentadilla. Dos ejercicios del catálogo
 * pueden compartir ficha (`press_banca` y `press_banca_velocidad`).
 *
 * QUIÉN LO LLAMA. `components/library/gym-exercisedb.tsx` (ficha del ejercicio en
 * Biblioteca > Gimnasio).
 *
 * LICENCIA. Uso personal: la app es, de momento, solo del entrenador. Si algún
 * día se comercializa, hay que QUITAR este módulo y los GIF enlazados (o pasar
 * a un plan con licencia comercial de AscendAPI). Mientras tanto la pantalla
 * debe mostrar la mención `MENCION_EXERCISEDB`.
 */

import { STRENGTH_CATALOG, strengthExerciseByCode } from "@/lib/strength/catalog";

/** La atribución que pide la licencia. Una sola vez en la pantalla. */
export const MENCION_EXERCISEDB = "ExerciseDB · AscendAPI";

const BASE_FICHA = "https://oss.exercisedb.dev/api/v1/exercises";
const BASE_GIF = "https://static.exercisedb.dev/media";

/** Forma de un id de ExerciseDB (7 caracteres alfanuméricos). */
export const ID_EXERCISEDB_RE = /^[A-Za-z0-9]{7}$/;

export type MusculoExerciseDb =
  | "abdominals"
  | "ankle stabilizers"
  | "ankles"
  | "biceps"
  | "calves"
  | "cardiovascular system"
  | "core"
  | "deltoids"
  | "erector spinae"
  | "forearms"
  | "glutes"
  | "hamstrings"
  | "hip flexors"
  | "latissimus dorsi"
  | "obliques"
  | "pectorals"
  | "quadriceps"
  | "rear deltoids"
  | "rhomboids"
  | "rotator cuff"
  | "soleus"
  | "trapezius"
  | "triceps"
  | "upper back";

export const MUSCULO_ES: Record<MusculoExerciseDb, string> = {
  abdominals: "Abdominales",
  "ankle stabilizers": "Estabilizadores del tobillo",
  ankles: "Tobillos",
  biceps: "Bíceps",
  calves: "Gemelos",
  "cardiovascular system": "Sistema cardiovascular",
  core: "Core",
  deltoids: "Deltoides",
  "erector spinae": "Erectores de la columna",
  forearms: "Antebrazos",
  glutes: "Glúteos",
  hamstrings: "Isquiotibiales",
  "hip flexors": "Flexores de cadera",
  "latissimus dorsi": "Dorsal ancho",
  obliques: "Oblicuos",
  pectorals: "Pectorales",
  quadriceps: "Cuádriceps",
  "rear deltoids": "Deltoides posterior",
  rhomboids: "Romboides",
  "rotator cuff": "Manguito rotador",
  soleus: "Sóleo",
  trapezius: "Trapecio",
  triceps: "Tríceps",
  "upper back": "Espalda alta",
};

export interface MusculosDeLaFicha {
  principales: readonly MusculoExerciseDb[];
  secundarios: readonly MusculoExerciseDb[];
}

/** Músculos de cada ficha, por id de ExerciseDB. Copiados una vez (ver cabecera). */
export const MUSCULOS_POR_ID: Record<string, MusculosDeLaFicha> = {
  qXTaZnJ: { principales: ["glutes"], secundarios: ["quadriceps", "hamstrings", "calves", "core"] },
  "2Qh2J1e": { principales: ["glutes"], secundarios: ["quadriceps", "hamstrings", "calves"] },
  yn8yg1r: { principales: ["quadriceps"], secundarios: ["glutes", "hamstrings", "calves"] },
  zG0zs85: { principales: ["glutes"], secundarios: ["quadriceps", "hamstrings", "calves", "core"] },
  qx4fgX7: { principales: ["quadriceps"], secundarios: ["glutes", "hamstrings", "calves"] },
  IZVHb27: { principales: ["glutes"], secundarios: ["quadriceps", "hamstrings", "calves"] },
  "6YUfHPL": { principales: ["quadriceps"], secundarios: ["hamstrings", "glutes"] },
  aXtJhlg: { principales: ["glutes"], secundarios: ["quadriceps", "hamstrings", "calves"] },
  ila4NZS: { principales: ["glutes"], secundarios: ["hamstrings", "erector spinae"] },
  o6LqKKP: { principales: ["glutes"], secundarios: ["hamstrings", "erector spinae"] },
  qg2PGl6: { principales: ["glutes"], secundarios: ["hamstrings", "core"] },
  SiWCcTN: { principales: ["hamstrings"], secundarios: ["glutes", "quadriceps", "calves"] },
  gKozT8X: { principales: ["glutes"], secundarios: ["hamstrings", "erector spinae"] },
  u0cNiij: { principales: ["glutes"], secundarios: ["hamstrings", "core"] },
  "8ozhUIZ": { principales: ["calves"], secundarios: ["hamstrings", "glutes"] },
  bOOdeyc: { principales: ["calves"], secundarios: ["soleus", "ankle stabilizers"] },
  "1kB3Wmk": { principales: ["calves"], secundarios: ["ankles"] },
  e1e76I2: {
    principales: ["cardiovascular system"],
    secundarios: ["calves", "quadriceps", "hamstrings", "glutes"],
  },
  uZKq7lo: { principales: ["quadriceps"], secundarios: ["calves", "hamstrings", "glutes"] },
  EIeI8Vf: { principales: ["pectorals"], secundarios: ["triceps", "deltoids"] },
  kTbSH9h: { principales: ["deltoids"], secundarios: ["triceps", "upper back"] },
  I4hDWkc: { principales: ["pectorals"], secundarios: ["triceps", "deltoids", "core"] },
  Qqi7bko: { principales: ["latissimus dorsi"], secundarios: ["biceps", "forearms"] },
  eZyBC3j: { principales: ["upper back"], secundarios: ["biceps", "forearms"] },
  "5ipN0iE": { principales: ["latissimus dorsi"], secundarios: ["biceps", "forearms"] },
  C0MA9bC: { principales: ["upper back"], secundarios: ["biceps", "forearms"] },
  "1YUWDNZ": { principales: ["upper back"], secundarios: ["biceps", "forearms"] },
  eYnzaCm: {
    principales: ["latissimus dorsi"],
    secundarios: ["biceps", "rhomboids", "rear deltoids"],
  },
  RKjH6Lt: { principales: ["abdominals"], secundarios: ["obliques", "glutes"] },
  "9pa4H5m": { principales: ["abdominals"], secundarios: ["obliques", "glutes"] },
  iny3m5y: { principales: ["abdominals"], secundarios: ["hip flexors", "erector spinae"] },
  NAgVB3t: { principales: ["abdominals"], secundarios: ["erector spinae"] },
  "9XjtHvS": { principales: ["pectorals"], secundarios: ["latissimus dorsi", "triceps"] },
  FWdVhcW: { principales: ["deltoids"], secundarios: ["rotator cuff", "trapezius"] },
};

export function urlDelGif(id: string): string {
  return `${BASE_GIF}/${id}.gif`;
}

export function urlDeLaFicha(id: string): string {
  return `${BASE_FICHA}/${id}`;
}

export interface EnlaceExerciseDb {
  id: string;
  gif: string;
  ficha: string;
  /** Etiquetas ya en castellano. */
  principales: string[];
  secundarios: string[];
}

/** El enlace de un ejercicio del catálogo por su `code`, o `null` si no lo tiene. */
export function enlaceExerciseDb(code: string): EnlaceExerciseDb | null {
  const id = strengthExerciseByCode(code)?.externalRef;
  if (!id) return null;
  const m = MUSCULOS_POR_ID[id];
  return {
    id,
    gif: urlDelGif(id),
    ficha: urlDeLaFicha(id),
    principales: (m?.principales ?? []).map((x) => MUSCULO_ES[x]),
    secundarios: (m?.secundarios ?? []).map((x) => MUSCULO_ES[x]),
  };
}

/** Todos los ids enlazados desde el catálogo (sin repetir). */
export function idsEnlazados(): string[] {
  return [...new Set(STRENGTH_CATALOG.flatMap((e) => (e.externalRef ? [e.externalRef] : [])))];
}
