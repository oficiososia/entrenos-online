/**
 * plantillas-complementarias.ts — Las sesiones de fuerza «que no son la del
 * titulo» que el entrenador manda de verdad.
 *
 * Salen del corpus de su TrainingPeaks (oct-2024 → jun-2026, 83 sesiones
 * Strength; tabla en `docs/metodologias/fuerza-resistencia.md` § «Cómo la
 * manda el entrenador»). Ademas de su sesion tipo de 5 ejercicios
 * (`buildStrengthSessionPlan`, session-plan.ts) manda cuatro complementos:
 *
 *   gomas_hombro  8 veces  «gomas» (0,17 h) — 10' de prevencion de hombro con
 *                          gomas ANTES de nadar.
 *   core          3 veces  «circuito CORE» (0,33 h).
 *   autocargas    3 veces  «Autocargas» (0,5 h) — 3 bloques de 30"/15" sin
 *                          material.
 *   potencia     12 veces  sin titulo — zancada con kettlebell sobre la cabeza,
 *                          aperturas, dominadas lastradas, saltos de longitud
 *                          maxima y press banca a maxima velocidad.
 *
 * Son PLANTILLAS: el titulo, la descripcion y los ejercicios con su dosis, en
 * su vocabulario. NINGUN MOTOR LAS SIEMBRA COMO SESION (`assignStrengthSessions`
 * solo siembra la sesion del titulo) y su titulo no casa con
 * `isStrengthDoseTitle`, que es la idempotencia del sembrado.
 *
 * DECISION DEL ENTRENADOR (19-oct-2026):
 *  - GOMAS: ya NO estan «sin colocar». Van en TODO dia de natacion como una
 *    LINEA dentro de la sesion de nado (la primera del dia), derivada al leer:
 *    nada se guarda y no es una sesion de gimnasio. El texto sale de aqui
 *    (`description` de `gomas_hombro`) y lo pone `lib/publish/linea-de-gomas.ts`
 *    en lo que copia el entrenador, en intervals.icu (y .zwo) y en la
 *    exportacion a TrainingPeaks. La app del atleta, de momento no.
 *  - CORE, AUTOCARGAS y POTENCIA siguen A MANO: el entrenador las pone cuando
 *    quiere y ningun motor las coloca.
 * Quien las llama: `linea-de-gomas.ts` (gomas), los tests y quien quiera
 * ensenarlas en pantalla.
 *
 * Puro (sin BD, sin LLM, determinista).
 */

import { strengthExerciseByCode } from "./catalog";
import type { StrengthSessionItem } from "./session-plan";

export const STRENGTH_COMPLEMENTARY_KINDS = ["gomas_hombro", "core", "autocargas", "potencia"] as const;

export type StrengthComplementaryKind = (typeof STRENGTH_COMPLEMENTARY_KINDS)[number];

export interface StrengthComplementarySession {
  kind: StrengthComplementaryKind;
  /** Titulo como lo pone el (vacio en las suyas sin titulo → nombre corto). */
  title: string;
  /** Descripcion a su manera. */
  description: string;
  /** Duracion total en segundos, la de su TrainingPeaks; `null` si no la trae. */
  durationS: number | null;
  items: StrengthSessionItem[];
}

/** Linea de plantilla: el code del catalogo y su dosis; el resto sale de alli. */
type Linea = Pick<StrengthSessionItem, "exerciseCode" | "regimen" | "sets" | "reps" | "durationS" | "pct1rm" | "restS"> & {
  note?: string;
};

function aItems(lineas: readonly Linea[]): StrengthSessionItem[] {
  return lineas.map((l, idx) => {
    const ex = strengthExerciseByCode(l.exerciseCode);
    if (!ex) throw new Error(`plantilla con un code fuera del catalogo: ${l.exerciseCode}`);
    const note = l.note ?? ex.note;
    return {
      ord: idx + 1,
      exerciseCode: l.exerciseCode,
      name: ex.name,
      regimen: l.regimen,
      sets: l.sets,
      reps: l.reps,
      durationS: l.durationS,
      pct1rm: l.pct1rm,
      restS: l.restS,
      principal: false,
      ...(note != null ? { note } : {}),
    };
  });
}

const tiempo = (exerciseCode: string, sets: number, durationS: number, restS: number, note?: string): Linea => ({
  exerciseCode,
  regimen: "tiempo",
  sets,
  reps: null,
  durationS,
  pct1rm: null,
  restS,
  ...(note != null ? { note } : {}),
});

const reps = (
  exerciseCode: string,
  regimen: "reps" | "contactos" | "carga",
  sets: number,
  n: number,
  restS: number,
  note?: string,
): Linea => ({
  exerciseCode,
  regimen,
  sets,
  reps: n,
  durationS: null,
  pct1rm: null,
  restS,
  ...(note != null ? { note } : {}),
});

/** Las cuatro, en su forma literal. */
export function buildComplementarySession(kind: StrengthComplementaryKind): StrengthComplementarySession {
  switch (kind) {
    case "gomas_hombro":
      return {
        kind,
        title: "gomas",
        description: "10' de ejercicios de prevención de hombros con gomas antes de nadar",
        durationS: 600,
        items: aItems([tiempo("gomas_prevencion_hombro", 1, 600, 0)]),
      };
    case "core":
      return {
        kind,
        title: "Circuito de core",
        description: "Circuito CORE",
        durationS: 1200,
        items: aItems([tiempo("circuito_core", 1, 1200, 0)]),
      };
    case "autocargas": {
      // 3 bloques (3-4 pasadas por ejercicio) de 30" de trabajo / 15" de
      // descanso. `sets` = bloques; las pasadas van en la nota.
      const pasadas = "3-4 pasadas por bloque, 30\" de trabajo y 15\" de descanso.";
      const items = aItems([
        tiempo("flexiones", 3, 30, 15, `Pueden ser con rodillas. ${pasadas}`),
        tiempo("sentadilla_sin_carga", 3, 30, 15, pasadas),
        tiempo("remo_valla", 3, 30, 15, `Agarrado a una valla horizontal. ${pasadas}`),
        tiempo("zancada_caminando", 3, 30, 15, `Sin carga, caminando hacia delante. ${pasadas}`),
        tiempo("plancha_rodilla_codo", 3, 30, 15, `Rodillas a codos alternos. ${pasadas}`),
      ]);
      return {
        kind,
        title: "Autocargas",
        description: `3 bloques (3-4 reps por ejercicio) de 30" trabajo/15" descanso: ${items
          .map((i) => i.name)
          .join(", ")}`,
        durationS: 1800,
        items,
      };
    }
    case "potencia": {
      // Su orden literal. Los saltos, 4 series de 4×2 (= 8 contactos por
      // serie). El press banca va a carga FIJA (50 kg en su historico), no a
      // %1RM: por eso sin `pct1rm`, con la carga en la nota.
      const items = aItems([
        reps("zancada_trasera_kb_cabeza", "reps", 4, 8, 90),
        reps("aperturas_hombro", "reps", 4, 8, 60),
        reps("dominada", "reps", 4, 3, 120, "Lastradas con 5 kg."),
        reps("saltos_longitud_max", "contactos", 4, 8, 120, "4 × (4 × 2 saltos), máxima longitud y recuperación completa."),
        reps("press_banca_velocidad", "carga", 3, 8, 120, "50 kg en su histórico: máxima velocidad en la subida."),
      ]);
      return {
        kind,
        title: "Potencia",
        description: items
          .map((i) => `${i.sets}x${i.reps} ${i.name.charAt(0).toLowerCase()}${i.name.slice(1)}`)
          .join(" · "),
        durationS: null,
        items,
      };
    }
  }
}
