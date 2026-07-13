/**
 * session-objective.ts — El OBJETIVO EXACTO de cada sesión: la pieza que ata la
 * foto (slots de zona) con la biblioteca (entreno real) y afina el scheduler.
 *
 * Un slot "Z2" es ambiguo. El objetivo exacto lo convierte en una COORDENADA del
 * scaffold del catálogo — (disciplina, zona, objetivo, nivel) — que tiene un
 * UNIQUE en `workout_blocks`: UNA coordenada = UN entreno. Así el slot trae el
 * contenido real (o ≈ si la celda está vacía), y el scheduler conoce el propósito
 * exacto (recuperar vs base vs larga vs calidad).
 *
 * Taxonomía (doc docs/metodologias/z1-base-clasificacion.md §6):
 *   - BASE (Z1/Z2) → por FUNCIÓN: recuperación / base aeróbica / SALIDA LARGA /
 *     técnica. La "larga" es ortogonal a la zona: una salida/rodaje largo puede
 *     ser Z1 (muy suave, típico Ironman) o Z2 — prioriza sobre recup/base.
 *   - CALIDAD (Z3-Z8) → los 5 objetivos del scaffold (Activar / Habilidad /
 *     Progresión / Desarrollo / Mantenimiento), elegidos por FASE (pirámide→
 *     polarizado). [heuristica] el mapeo fase→objetivo; el coach lo calibra.
 *
 * Pura (sin DB, sin IA): fuente única, testeable, reusable.
 */

/** Funciones de la base (Z1/Z2). */
export type BaseFunction = "recuperacion" | "base_aerobica" | "salida_larga" | "tecnica";
/** Objetivos de calidad (Z3-Z8) — códigos del scaffold (objectives.code). */
export type QualityObjective =
  | "desarrollo_activar"
  | "desarrollo_habilidad"
  | "desarrollo_progresion"
  | "desarrollo_generico"
  | "mantenimiento";
export type ObjectiveCode = BaseFunction | QualityObjective;

export interface SessionObjective {
  zone: string;
  objectiveCode: ObjectiveCode;
  levelN: number;
  isLong: boolean;
  /** Etiqueta legible, adaptada a la disciplina. */
  label: string;
}

export interface DeriveObjectiveInput {
  discipline: string; // natacion | ciclismo | carrera | ...
  zone: string; // "Z1".."Z8"
  phase?: string | null; // PlanPhase
  microcycleType?: string | null;
  levelN: number;
  isLong?: boolean;
}

/** Z1/Z2 son la base aeróbica (macro-Z1 de Cejuela); Z3+ es calidad. */
function isAerobicBaseZone(zone: string): boolean {
  return zone === "Z1" || zone === "Z2";
}

/**
 * Objetivo de calidad por fase (Cejuela pirámide→polarizado). En base se
 * construye capacidad (Progresión); en build se desarrolla VO2/umbral; en pico
 * se sostiene el ritmo de carrera (Habilidad); en taper se afina (Activar).
 * [heuristica] — calibrable por el entrenador.
 */
const QUALITY_OBJECTIVE_BY_PHASE: Record<string, QualityObjective> = {
  base: "desarrollo_progresion",
  build: "desarrollo_generico",
  peak: "desarrollo_habilidad",
  taper: "desarrollo_activar",
  maintenance: "mantenimiento",
  transition: "mantenimiento",
};

const LONG_LABEL_BY_DISCIPLINE: Record<string, string> = {
  natacion: "Nado largo continuo",
  ciclismo: "Salida larga",
  carrera: "Rodaje largo",
};

const QUALITY_LABEL: Record<QualityObjective, string> = {
  desarrollo_activar: "Activar",
  desarrollo_habilidad: "Habilidad de mantener",
  desarrollo_progresion: "Progresión",
  desarrollo_generico: "Desarrollo",
  mantenimiento: "Mantenimiento",
};

/**
 * Deriva el objetivo EXACTO de una sesión desde su contexto (zona × fase × tipo
 * de semana × nivel). Devuelve la coordenada del scaffold + etiqueta legible.
 */
export function deriveSessionObjective(input: DeriveObjectiveInput): SessionObjective {
  const { discipline, zone, phase, microcycleType, levelN } = input;
  const isLong = !!input.isLong;

  // BASE (Z1/Z2) — por función. La LARGA prioriza (puede ser Z1 o Z2).
  if (isAerobicBaseZone(zone)) {
    if (isLong) {
      return {
        zone,
        objectiveCode: "salida_larga",
        levelN,
        isLong: true,
        label: LONG_LABEL_BY_DISCIPLINE[discipline] ?? "Sesión larga",
      };
    }
    if (zone === "Z1") {
      return { zone, objectiveCode: "recuperacion", levelN, isLong: false, label: "Recuperación" };
    }
    return { zone, objectiveCode: "base_aerobica", levelN, isLong: false, label: "Base aeróbica" };
  }

  // CALIDAD (Z3-Z8) — objetivo por fase. En semana REC/RECU se aligera a Activar
  // aunque toque calidad (mantener intensidad pero corto, sin cargar).
  const byPhase = (phase && QUALITY_OBJECTIVE_BY_PHASE[phase]) || "desarrollo_generico";
  const objectiveCode: QualityObjective =
    microcycleType === "REC" || microcycleType === "RECU" ? "desarrollo_activar" : byPhase;

  return { zone, objectiveCode, levelN, isLong: false, label: QUALITY_LABEL[objectiveCode] };
}
