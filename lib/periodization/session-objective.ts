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
 * CON MINI SEMANA (F6, docs/specs/mini-semana-mesociclo/propuesta.md §5.1.5):
 * la sesión trae su `tipo` y su `caracter` y el objetivo los TOMA en vez de
 * inferirlos: `larga` → salida larga en CUALQUIER disciplina (natación
 * incluida, H1) y en la zona que él puso (H3); `tecnica` → función `tecnica`
 * (que hasta hoy nunca se producía, H12); `series` → el objetivo de calidad de
 * SU carácter (base/específico) en vez del de la fase del bloque (H9). Sin
 * tipo (bloques sin mini semana, decisión 17) todo sigue exactamente como
 * antes: por eso `QUALITY_OBJECTIVE_BY_PHASE` NO se retira.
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
  /**
   * LA FUNCIÓN DE LA BASE, como CAMPO PROPIO — `null` en las zonas de calidad.
   *
   * Decisión del entrenador (2026-08-29): «un regenerativo y una salida larga
   * no son el mismo entreno aunque los dos digan Z1». Las cuatro funciones ya
   * se calculaban aquí, pero viajaban SOLO dentro de `objectiveCode`, que es a
   * la vez la coordenada del catálogo — y como `recuperacion`/`base_aerobica`/
   * `salida_larga` no existen en la tabla `objectives`, el resolutor caía al
   * tier 2 («cualquier objetivo de disciplina+zona+nivel») y la función se
   * perdía EN SILENCIO (`resolve-catalog-workout.ts`).
   *
   * Separarla en su propio campo es lo que la salva: `objectiveCode` sigue
   * siendo la coordenada (y sigue pudiendo degradar), y la función sobrevive
   * intacta hasta quien la necesita. Hoy la consumen el tope de continuidad y
   * la elección de la sesión larga (`doctrina-z1.ts`).
   *
   * NO es una columna de la matriz, y no puede serlo: la columna es el OBJETIVO
   * y los cinco objetivos son cabeceras literales de su Excel. La función va al
   * lado, como parámetro del encargo.
   */
  baseFunction: BaseFunction | null;
}

export interface DeriveObjectiveInput {
  discipline: string; // natacion | ciclismo | carrera | ...
  zone: string; // "Z1".."Z8"
  phase?: string | null; // PlanPhase
  microcycleType?: string | null;
  levelN: number;
  isLong?: boolean;
  /**
   * F6 · MINI SEMANA: el tipo de la sesión tipo (`suave · larga · series ·
   * tecnica`). Ausente = se infiere como siempre (zona + `isLong`).
   */
  tipo?: "suave" | "larga" | "series" | "tecnica" | "gym" | null;
  /**
   * F6 · MINI SEMANA: el carácter de ESA sesión (`base · especifico`). Entra
   * por la misma puerta que la fase (`QUALITY_OBJECTIVE_BY_PHASE`), con la
   * fase de la sesión en vez de la del bloque (§4.2). `null`/ausente = la fase
   * del bloque.
   */
  caracter?: "base" | "especifico" | null;
}

/**
 * La fase con la que entra el CARÁCTER de una sesión en
 * `QUALITY_OBJECTIVE_BY_PHASE` (§4.2): base → la fase base, específico → la de
 * construcción. Es la misma traducción que `planPhaseFromTrainingPhaseCode`
 * (discipline-volume.ts) hace de los códigos `base`/`especifico`; aquí va
 * literal para no arrastrar ese módulo a esta función pura.
 */
const FASE_DEL_CARACTER: Record<"base" | "especifico", string> = {
  base: "base",
  especifico: "build",
};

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
  const { discipline, zone, microcycleType, levelN } = input;
  const tipo = input.tipo ?? null;
  // Con tipo, la larga la dice él (`larga`), no un marcador inferido.
  const isLong = tipo != null ? tipo === "larga" : !!input.isLong;
  // El carácter de la sesión, si lo puso, manda sobre la fase del bloque.
  const phase = input.caracter ? FASE_DEL_CARACTER[input.caracter] : input.phase;

  // BASE (Z1/Z2) — por función. La LARGA prioriza (puede ser Z1 o Z2).
  // `baseFunction` va SIEMPRE, además de en `objectiveCode`: es el campo que
  // sobrevive al degradado del catálogo (ver el docstring de SessionObjective).
  if (isAerobicBaseZone(zone)) {
    if (isLong) {
      return {
        zone,
        objectiveCode: "salida_larga",
        levelN,
        isLong: true,
        label: LONG_LABEL_BY_DISCIPLINE[discipline] ?? "Sesión larga",
        baseFunction: "salida_larga",
      };
    }
    if (tipo === "tecnica") {
      return {
        zone,
        objectiveCode: "tecnica",
        levelN,
        isLong: false,
        label: "Técnica",
        baseFunction: "tecnica",
      };
    }
    if (zone === "Z1") {
      return {
        zone,
        objectiveCode: "recuperacion",
        levelN,
        isLong: false,
        label: "Recuperación",
        baseFunction: "recuperacion",
      };
    }
    return {
      zone,
      objectiveCode: "base_aerobica",
      levelN,
      isLong: false,
      label: "Base aeróbica",
      baseFunction: "base_aerobica",
    };
  }

  // CALIDAD (Z3-Z8) — objetivo por fase. En semana REC/RECU se aligera a Activar
  // aunque toque calidad (mantener intensidad pero corto, sin cargar).
  const byPhase = (phase && QUALITY_OBJECTIVE_BY_PHASE[phase]) || "desarrollo_generico";
  const objectiveCode: QualityObjective =
    microcycleType === "REC" || microcycleType === "RECU" ? "desarrollo_activar" : byPhase;

  // Calidad: no hay función de base. `null` explícito, no un hueco. Una
  // `larga` que él puso por encima de Z2 sigue siendo SU larga (`isLong`, la
  // duración de la larga), con el objetivo de calidad de su carácter.
  return {
    zone,
    objectiveCode,
    levelN,
    isLong: tipo === "larga",
    label: QUALITY_LABEL[objectiveCode],
    baseFunction: null,
  };
}
