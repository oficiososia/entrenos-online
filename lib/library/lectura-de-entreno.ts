/**
 * LA LECTURA DE UN ENTRENO ESCRITO, DICTADO O PEGADO — al instante y sin IA.
 *
 * Es lo que pinta el panel «Escribir un entreno» (`components/library/
 * escribir-entreno-panel.tsx`) debajo de la caja de texto, a cada tecla. No es
 * un lector nuevo: es `parseTrainingPeaksPaste` (el troceador de entreno
 * completo que mejor lee su material — papel por POSICIÓN y notación, calibrado
 * contra sus dos años) puesto en la forma que el panel necesita. La gramática
 * debajo es la de siempre, `parseWorkoutDescription`.
 *
 * ── LO QUE DICE ─────────────────────────────────────────────────────────────
 *   · las partes, cada una con su papel (calentamiento / principal / vuelta) y
 *     SU texto al lado — ninguna se descarta;
 *   · la principal: lo que va a la casilla [su «celda»], con su zona y volumen;
 *   · lo que no ha entendido, con el trozo literal: eso es el ÁMBAR, y es lo
 *     único que hace aparecer el botón «Que lo lea la IA»;
 *   · el calentamiento y la vuelta a la calma, listos para guardarse como
 *     PIEZAS del nivel (`piezasAccesorias`);
 *   · si en lo pegado hay VARIOS entrenos — entonces el panel no los guarda:
 *     los manda al importador por lotes, que es quien sabe hacerlo.
 *
 * PURO y apto para el navegador: ni base de datos, ni modelo, ni `server-only`.
 * Lo llama el panel; su test está al lado.
 */

import {
  parseTrainingPeaksPaste,
  piezasAccesorias,
  type ImportedWorkout,
  type PiezaAccesoria,
} from "@/lib/workouts/import-trainingpeaks";
import type { TpTitleCoordinate } from "@/lib/workouts/tp-title-coordinate";
import { ETIQUETA_ROL, type RolSegmento } from "@/lib/workouts/segmentar-sesion";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import { notacionDeVolumen } from "@/lib/workouts/grano";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/**
 * Clave de `sessionStorage` con la que el panel le pasa al importador por lotes
 * (`components/library/import-tp-grid.tsx`) un pegado con VARIOS entrenos.
 */
export const CLAVE_PEGADO_PARA_IMPORTAR = "escribir-entreno:para-importar";

/** Qué tal se ha entendido una parte. Tres estados, los mismos del lector. */
export type Entendida = "entera" | "a_medias" | "no";

export interface ParteLeida {
  /** El papel, o `null` si no se ha podido decir. */
  papel: RolSegmento | null;
  /** Cómo se llama en pantalla. Nunca el código. */
  etiqueta: string;
  /** SU texto de esa parte, sin la etiqueta de papel si la escribió. */
  texto: string;
  /** Es la que va a la casilla. */
  esPrincipal: boolean;
  entendida: Entendida;
  /**
   * El trozo LITERAL que el lector no ha entendido, o `null`. Es lo que se
   * pinta en ámbar: «no lo entiendo» sin decir qué es inútil para corregirlo.
   */
  atascoEn: string | null;
  /**
   * Si es una serie de varios bloques que el lector ha unido (con el suave
   * entre ellos), el texto de cada bloque. La ventana los pinta y deja
   * separarlos. Ausente si es una parte simple.
   */
  bloques?: string[];
}

export type LecturaDeEntreno =
  | { estado: "vacio" }
  | {
      /** Hay más de un entreno en lo pegado: van al importador por lotes. */
      estado: "varios";
      cuantos: number;
      notas: string[];
    }
  | {
      estado: "uno";
      partes: ParteLeida[];
      /** El texto que se guarda en la casilla: la parte principal. */
      principal: string;
      /** La estructura que el lector ha sacado de la principal (o `null`). */
      estructura: WorkoutStructure | null;
      /** Zona dominante de la principal, o `null`. */
      zona: string | null;
      /** Volumen en zona de la principal, en su notación (`1400 m`, `48'`). */
      volumen: string | null;
      /** ¿Hay algo que el lector no ha entendido? Enciende el botón de la IA. */
      ambar: boolean;
      /** Calentamiento / activación / vuelta a la calma, para guardarlas como piezas. */
      accesorias: PiezaAccesoria[];
      /** La coordenada que traía el título (solo en un CSV de TP con título). */
      coordenadaDelTitulo: TpTitleCoordinate | null;
      /** Lo que el lector quiere que se sepa sobre cómo ha leído. */
      notas: string[];
    };

function entendidaDe(status: "parsed" | "partial" | "unparsed"): Entendida {
  return status === "parsed" ? "entera" : status === "partial" ? "a_medias" : "no";
}

/** El volumen en zona de la principal, en la unidad que dicte la propia estructura. */
function volumenDe(structure: WorkoutStructure | null, zona: string | null): string | null {
  if (!structure) return null;
  try {
    const m = measureLevelVolume(structure, zona ? { cellZone: zona } : {});
    if (!m.measurable || !m.unit || m.workAmount <= 0) return null;
    return notacionDeVolumen(Math.round(m.workAmount), m.unit);
  } catch {
    return null;
  }
}

function deUnEntreno(w: ImportedWorkout, notas: string[]): LecturaDeEntreno {
  const partes: ParteLeida[] = w.lines.map((l) => ({
    papel: l.role,
    etiqueta: l.role ? ETIQUETA_ROL[l.role] : "Sin papel",
    texto: l.notation || l.raw.trim(),
    esPrincipal: l.isMain,
    entendida: entendidaDe(l.parse.status),
    atascoEn: l.stuckOn,
    ...(l.bloques ? { bloques: l.bloques } : {}),
  }));
  const main = w.lines.find((l) => l.isMain) ?? null;
  const estructura = main?.parse.structure ?? null;
  // ÁMBAR = alguna parte que no se entiende entera. Una parte «a medias» SIN
  // trozo señalado también cuenta: el lector midió algo y dejó otra cosa fuera.
  const ambar = partes.some((p) => p.entendida !== "entera");
  return {
    estado: "uno",
    partes,
    principal: w.notation,
    estructura,
    zona: w.zone,
    volumen: volumenDe(estructura, w.zone),
    ambar,
    accesorias: piezasAccesorias(w),
    coordenadaDelTitulo: w.coordinate,
    notas: [...notas, ...w.warnings.filter((x) => !x.startsWith("Hay ") && !/no se entiende/.test(x))],
  };
}

/**
 * Lee lo que hay en la caja. `disciplina` es la de la celda cuando se sabe:
 * decide si un `200` desnudo son metros o segundos.
 */
export function leerEntreno(texto: string, disciplina: DisciplineCode | null): LecturaDeEntreno {
  if (!texto.trim()) return { estado: "vacio" };
  const r = parseTrainingPeaksPaste(texto, disciplina ? { discipline: disciplina } : {});
  if (r.workouts.length > 1) return { estado: "varios", cuantos: r.workouts.length, notas: r.notes };
  const w = r.workouts[0];
  if (!w) {
    // Nada legible ni siquiera como texto: se dice con el motivo del lector.
    return {
      estado: "uno",
      partes: [
        {
          papel: null,
          etiqueta: "Sin papel",
          texto: texto.trim(),
          esPrincipal: true,
          entendida: "no",
          atascoEn: texto.trim(),
        },
      ],
      principal: texto.trim(),
      estructura: null,
      zona: null,
      volumen: null,
      ambar: true,
      accesorias: [],
      coordenadaDelTitulo: null,
      notas: r.skipped.map((s) => s.reason),
    };
  }
  return deUnEntreno(w, r.notes);
}

/**
 * Las partes que van a ser PIEZAS, agrupadas como se cuelgan del bloque: el
 * calentamiento (preparación + activación, en su orden) y la vuelta a la calma.
 * Cada bloque tiene UN hueco de cada (`default_warmup_session_id` /
 * `default_cooldown_session_id`), así que dos partes de calentamiento son dos
 * series de la MISMA pieza, no dos piezas.
 */
export function piezasParaColgar(accesorias: readonly PiezaAccesoria[]): {
  calentamiento: string[];
  vuelta: string[];
} {
  return {
    calentamiento: accesorias.filter((a) => a.role !== "cooldown").map((a) => a.text),
    vuelta: accesorias.filter((a) => a.role === "cooldown").map((a) => a.text),
  };
}
