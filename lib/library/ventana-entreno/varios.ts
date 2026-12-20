/**
 * VARIOS ENTRENOS PEGADOS A LA VEZ, en la ventana «Meter un entreno» (fase 5
 * del rediseño, 20-dic). Lo puro: trocear el pegado en entrenos (el lector de
 * TrainingPeaks), leer de cada uno su sitio (el título trae zona, objetivo,
 * nivel y peldaño) y sus piezas, y decir QUÉ HARÍA cada uno al guardarlo:
 *   · nuevo       — entra como #n al final del nivel;
 *   · sustituye   — el título dice un peldaño que ya existe: va en su sitio;
 *   · duplicado   — ese texto ya es un peldaño del nivel: no se guarda;
 *   · por_revisar — le falta algo (sitio, principal) o el nivel está lleno:
 *                   no se guarda hasta que él lo abra uno a uno.
 * No lee la base: los peldaños de cada nivel se los da quien lo llama
 * (`app/(app)/library/ventana-entreno-actions.ts`).
 */

import { parseTrainingPeaksPaste } from "@/lib/workouts/import-trainingpeaks";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { buscarDuplicado } from "@/lib/library/firma-exacta";
import { PELDANOS_POR_BLOQUE } from "@/lib/library/segundo-bloque";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";

import type { PeldanoDelNivel } from "./peldanos-del-nivel";
import { queSeGuarda, trozosDeLaLectura } from "./trozos";

export interface EntrenoDelLote {
  indice: number;
  titulo: string | null;
  /** El pegado de ESTE entreno, entero. */
  texto: string;
  disciplina: DisciplineCode | null;
  zona: string | null;
  objetivo: string | null;
  nivel: number | null;
  /** El peldaño que dice el título, si lo dice. */
  peldano: number | null;
  principal: string | null;
  calentamiento: string[];
  vuelta: string[];
  /** Lo que le falta para poder guardarse, en su idioma. */
  falta: string[];
}

export type QueHace = "nuevo" | "sustituye" | "duplicado" | "por_revisar";

export interface PlanDelEntreno {
  que: QueHace;
  /** Lo que se le enseña: «Añadir como #8», «Sustituye al #3», «Ya está como #2». */
  motivo: string;
  /** A dónde va, si se guarda. */
  destino: number | "nuevo" | null;
}

export const ETIQUETA_QUE_HACE: Record<QueHace, string> = {
  nuevo: "Nuevo",
  sustituye: "Sustituye",
  duplicado: "Duplicado",
  por_revisar: "Por revisar",
};

/** La clave de un nivel: para pedir sus peldaños una sola vez. */
export const claveDelNivel = (e: Pick<EntrenoDelLote, "disciplina" | "zona" | "objetivo" | "nivel">) =>
  `${e.disciplina}|${e.zona}|${e.objetivo}|${e.nivel}`;

/** Los entrenos del pegado, cada uno con su sitio y sus piezas. */
export function entrenosDelPegado(texto: string, disciplina: DisciplineCode | null): EntrenoDelLote[] {
  const r = parseTrainingPeaksPaste(texto, disciplina ? { discipline: disciplina } : {});
  return r.workouts.map((w, indice) => {
    const disc = w.discipline ?? disciplina;
    const lectura = leerEntreno(w.rawPaste, disc);
    const zona = w.coordinate?.zoneCode ?? w.zone ?? null;
    const objetivo = w.coordinate?.objectiveCode ?? null;
    const nivel = w.coordinate?.level ?? null;
    const g = queSeGuarda(trozosDeLaLectura(lectura), { zona, objetivo });
    const falta: string[] = [];
    if (!disc) falta.push("Falta el deporte.");
    if (nivel == null) falta.push("Falta el nivel.");
    falta.push(...g.motivos);
    return {
      indice,
      titulo: w.title,
      texto: w.rawPaste,
      disciplina: disc,
      zona,
      objetivo,
      nivel,
      peldano: w.coordinate?.peldano ?? null,
      principal: g.principal,
      calentamiento: g.calentamiento,
      vuelta: g.vuelta,
      falta,
    };
  });
}

/**
 * Qué haría guardarlo, con los peldaños de su nivel (`null` = aún no
 * leídos). `antes` son los del mismo lote que van delante al mismo nivel:
 * cuentan como ya puestos (dos iguales en el lote, el segundo es duplicado).
 */
export function queHace(
  e: EntrenoDelLote,
  peldanos: readonly PeldanoDelNivel[] | null,
  antes: readonly EntrenoDelLote[] = [],
): PlanDelEntreno {
  if (e.falta.length > 0 || !e.principal || !e.disciplina || !e.zona) {
    return { que: "por_revisar", motivo: e.falta[0] ?? "No se lee la serie principal.", destino: null };
  }
  if (!peldanos) return { que: "por_revisar", motivo: "Leyendo su nivel…", destino: null };
  const comparables = peldanos.map((p) => ({ workout_id: p.workout_id, variation_index: p.indice, texto: p.texto }));
  const dup = buscarDuplicado(e.principal, null, comparables, e.disciplina, e.zona);
  if (dup) return { que: "duplicado", motivo: `Ya está en N${e.nivel} como #${dup.variation_index}.`, destino: null };
  const delLote = antes.filter((a) => claveDelNivel(a) === claveDelNivel(e) && a.principal);
  const dupLote = delLote.find((a) =>
    buscarDuplicado(e.principal!, null, [{ workout_id: 0, variation_index: 0, texto: a.principal! }], e.disciplina!, e.zona!),
  );
  if (dupLote) return { que: "duplicado", motivo: `Repetido en lo pegado (el ${dupLote.indice + 1}.º).`, destino: null };

  if (e.peldano != null) {
    const ahi = peldanos.find((p) => p.indice === e.peldano);
    if (ahi?.candado) return { que: "por_revisar", motivo: `El #${e.peldano} tiene candado: ábrelo para elegir.`, destino: null };
    if (ahi) {
      return {
        que: "sustituye",
        motivo: `Sustituye al #${e.peldano}${ahi.en_uso ? " (en uso: sus atletas lo verán cambiar)" : ""}.`,
        destino: e.peldano,
      };
    }
  }
  const ocupados = peldanos.length + delLote.length;
  if (ocupados >= PELDANOS_POR_BLOQUE) {
    return { que: "por_revisar", motivo: `N${e.nivel} está lleno: ábrelo para elegir cuál sustituir.`, destino: null };
  }
  return { que: "nuevo", motivo: `Añadir como #${ocupados + 1}.`, destino: "nuevo" };
}
