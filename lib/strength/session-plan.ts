/**
 * session-plan.ts — De la FASE a los EJERCICIOS concretos de una sesion.
 *
 * v1 (`gym-fuerza/spec.md`) puso CUANTAS sesiones y QUE DIA. v2 pone QUE SE
 * HACE DENTRO. Este modulo es la bisagra: fase de fuerza + peldano + material
 * disponible -> lista ordenada de ejercicios con su dosis.
 *
 * ---------------------------------------------------------------------------
 * LAS DOS FUENTES DE %1RM (leer antes de tocar nada)
 * ---------------------------------------------------------------------------
 * El proyecto tiene DOS origenes distintos de intensidad relativa y NO
 * coinciden. `strength-volume.ts:24-32` ya avisa por escrito de la discrepancia
 * y dice que recalibrar es una decision de doctrina aparte. Aqui no se mezclan:
 *
 *   MEDIDA (P12, destilada de 2 anos del entrenador — `STRENGTH_LADDER`):
 *     3x8 ~65% -> 4x6 ~75% -> 4x5 ~80%, indexada por SEMANA del mesociclo.
 *     Es la que esta en produccion: de las 149 asignaciones de fuerza en BD,
 *     124 son exactamente `4 x 5 (10) ~80% 1RM` (el peldano alto). Su
 *     prescripcion real es trabajo PESADO.
 *
 *   DOCTRINAL (`docs/metodologias/fuerza-resistencia.md`, Bompa/Friel + lit.):
 *     AA 40-60%, MxS 80-85%, Conversion 30-80%, Mantenimiento >=80%,
 *     indexada por FASE.
 *
 * REGLA APLICADA (decision del entrenador, 2026-08-07):
 *   · El ejercicio PRINCIPAL de mxs/conversion/mantenimiento toma la ESCALERA
 *     MEDIDA. Es su dato y esta en produccion — no se sobrescribe.
 *   · Los ACCESORIOS toman la BANDA DE FASE (rango ancho, sin estrechar por
 *     ejercicio). Ahi no hay medicion ninguna, asi que la doctrina es la unica
 *     fuente.
 *   · La ADAPTACION ANATOMICA es circuito por doctrina explicita (2-3 x 12-20),
 *     tambien para el principal: la escalera medida arranca en 65%, por encima
 *     de la banda AA, y el historico del entrenador no tiene trabajo de AA que
 *     la respalde.
 *
 * ---------------------------------------------------------------------------
 * LA ESTRUCTURA DEL ENTRENADOR (2026-10-18, corpus de su TrainingPeaks)
 * ---------------------------------------------------------------------------
 * Al importar un ano suyo (83 sesiones Strength) salio que sus sesiones NO
 * son «un principal pesado + accesorios»: son 4-5 ejercicios de cuerpo
 * entero, TODOS a la dosis del titulo —
 *
 *   tiron olimpico / bisagra   Cargada · Peso muerto · Hip thrust
 *   empuje horizontal          Press de banca
 *   rodilla dominante          Sentadilla · Pasos profundos
 *   empuje vertical            Press de hombro
 *   traccion                   Dominadas · Remo dorsal
 *
 * — mandados en CIRCUITO (`R:25"/3m00`) o en trabajo ACUMULADO (`R:1m30`,
 * series seguidas o por pares 1º/2º/3º). Es lo que hace ahora
 * `buildStrengthSessionPlan` en adaptacion anatomica, fuerza maxima y
 * conversion (`COACH_SLOTS`), rotando las variantes de forma determinista por
 * semana del mesociclo y sesion de la semana. Mantenimiento conserva su forma
 * de doctrina (minimo volumen). El detalle y la tabla del corpus, en
 * `docs/metodologias/fuerza-resistencia.md` § «Cómo la manda el entrenador».
 *
 * Puro (sin BD, sin LLM, determinista) — sin aleatoriedad, para que la misma
 * semana genere siempre la misma sesion y `assignStrengthSessions` siga siendo
 * idempotente.
 */

import type { MotorPhase } from "../periodization/phase-map";
import {
  STRENGTH_LADDER,
  formatStrengthRest,
  strengthDoseForStep,
} from "../periodization/strength-volume";
import {
  strengthExerciseByCode,
  strengthExercisesForPhase,
  type StrengthEquipment,
  type StrengthExercise,
  type StrengthPattern,
  type StrengthPhase,
  type StrengthPriority,
  type StrengthRegimen,
} from "./catalog";

// ---------------------------------------------------------------------------
// Fase del plan -> fase de fuerza
// ---------------------------------------------------------------------------

/**
 * Mapeo de la meta-fase del motor a la fase de FUERZA
 * (`fuerza-resistencia.md`, tabla "Fases de la fuerza y su mapeo").
 *
 * La doctrina distingue "base (inicio)" de "base tardia" y "construccion" de
 * "construccion tardia", que no son meta-fases distintas en nuestro modelo. Se
 * resuelve con `mesocycleIndexInPhase`: el PRIMER mesociclo de la fase es la
 * version temprana, los siguientes la tardia. Ausente = version temprana
 * (conservador: nunca sube a pesado antes de tiempo).
 *
 *   base    #0 -> aa           base    #1+ -> mxs
 *   build   #0 -> mxs          build   #1+ -> conversion
 *   peak       -> conversion
 *   race       -> mantenimiento
 *   taper      -> mantenimiento
 *   recovery   -> aa           (transicion / regeneracion)
 */
export function strengthPhaseForMotorPhase(
  motorPhase: MotorPhase,
  mesocycleIndexInPhase?: number,
): StrengthPhase {
  const late = (mesocycleIndexInPhase ?? 0) >= 1;
  switch (motorPhase) {
    case "base":
      return late ? "mxs" : "aa";
    case "build":
      return late ? "conversion" : "mxs";
    case "peak":
      return "conversion";
    case "race":
    case "taper":
      return "mantenimiento";
    case "recovery":
      return "aa";
  }
}

// ---------------------------------------------------------------------------
// La FORMA de la sesion por fase
// ---------------------------------------------------------------------------

/**
 * Los dos FORMATOS del entrenador (corpus 2024-26), con la variante por pares:
 *
 *   circuito         — una pasada por todos los ejercicios, 20-25" entre
 *                      ejercicios y 3' entre vueltas (`R:25"/3m00`).
 *   acumulado        — todas las series de un ejercicio antes de pasar al
 *                      siguiente, 1'30-2' entre series (`R:1m30`).
 *   acumulado_pares  — acumulado alternando dos ejercicios: «1º cargada +
 *                      press banca · 2º sentadillas + press hombro · 3º pasos
 *                      profundos + remo dorsal».
 */
export const STRENGTH_SESSION_FORMATS = ["circuito", "acumulado", "acumulado_pares"] as const;

export type StrengthSessionFormat = (typeof STRENGTH_SESSION_FORMATS)[number];

/**
 * Los cinco HUECOS de su sesion tipo. Un hueco no es un patron: el empuje
 * horizontal y el vertical son el mismo patron (`empuje`) y el entrenador
 * pone los dos.
 */
export const STRENGTH_SLOTS = [
  "bisagra",
  "empuje_horizontal",
  "rodilla",
  "empuje_vertical",
  "traccion",
] as const;

export type StrengthSlot = (typeof STRENGTH_SLOTS)[number];

const SLOT_PATTERN: Record<StrengthSlot, StrengthPattern> = {
  bisagra: "cadera_dominante",
  empuje_horizontal: "empuje",
  rodilla: "rodilla_dominante",
  empuje_vertical: "empuje",
  traccion: "traccion",
};

/**
 * Las variantes que EL usa en cada hueco, por orden de frecuencia en el
 * corpus (cargada 32 sesiones, peso muerto 15, hip thrust 7…). La rotacion
 * recorre esta lista; un code que no sirve a la fase o al material se salta.
 */
export const STRENGTH_SLOT_VARIANTS: Record<StrengthSlot, readonly string[]> = {
  bisagra: ["cargada", "peso_muerto", "hip_thrust"],
  empuje_horizontal: ["press_banca"],
  rodilla: ["sentadilla_trasera", "zancada_caminando"],
  empuje_vertical: ["press_militar"],
  traccion: ["dominada", "remo_barra"],
};

/**
 * Cada cuantas sesiones cambia la variante de un hueco. Con divisores
 * distintos las combinaciones no se repiten en bloque: la bisagra cambia cada
 * sesion (3 variantes), la rodilla cada sesion (2) y la traccion cada dos.
 */
const SLOT_ROTATION_DIVISOR: Record<StrengthSlot, number> = {
  bisagra: 1,
  empuje_horizontal: 1,
  rodilla: 1,
  empuje_vertical: 1,
  traccion: 2,
};

/** Su sesion tipo de 5 ejercicios, en su orden. */
export const COACH_SLOTS: readonly StrengthSlot[] = STRENGTH_SLOTS;

/**
 * La sesion por PARES del corpus (3 sesiones): seis ejercicios en tres pares,
 * con DOS de rodilla (sentadilla en el 2º, pasos profundos en el 3º).
 */
const COACH_PAIR_SLOTS: readonly { slot: StrengthSlot; par: number }[] = [
  { slot: "bisagra", par: 1 },
  { slot: "empuje_horizontal", par: 1 },
  { slot: "rodilla", par: 2 },
  { slot: "empuje_vertical", par: 2 },
  { slot: "rodilla", par: 3 },
  { slot: "traccion", par: 3 },
];

/**
 * Cuantos ejercicios y de que patrones lleva una sesion de cada fase.
 * Decision del entrenador (2026-08-07): la forma la dicta la FASE, no un numero
 * fijo — su propia tabla ya lo implica (AA es circuito 2-3 x 12-20; MxS es
 * 3-6 x 3-6, que no admite 8 ejercicios).
 *
 * Desde 2026-10-18 la forma se escribe en tres tramos: `lead` (patrones
 * ANTES de su estructura), `slots` (su sesion tipo, `COACH_SLOTS`; vacio = la
 * fase no la usa) y `tail` (patrones DESPUES). Un patron sin ejercicio
 * disponible (por material) se salta sin romper la sesion.
 */
interface PhaseShape {
  lead: readonly StrengthPattern[];
  slots: readonly StrengthSlot[];
  tail: readonly StrengthPattern[];
  /** Banda de %1RM de la fase para los ACCESORIOS de regimen `carga`. */
  accessoryPct: { min: number; max: number } | null;
  /** Dosis por defecto de los accesorios de regimen `carga`. */
  accessorySets: number;
  accessoryReps: number;
  accessoryRestS: number;
  /** ¿El principal toma la escalera medida, o la dosis de circuito de la fase? */
  principalUsesLadder: boolean;
  /**
   * ¿TODA la estructura del entrenador toma el peldano? Es lo que hace el en su
   * historico: el titulo `4 x 6 (12) ~75% 1RM` vale para los cinco ejercicios.
   */
  slotsUseLadder: boolean;
  /** Formato fijo de la fase; `null` = el que toca por peldano y sesion. */
  format: StrengthSessionFormat | null;
  /** Dosis del principal cuando NO usa la escalera (solo AA). */
  circuitSets?: number;
  circuitReps?: number;
  circuitRestS?: number;
  /** Etiqueta legible de la fase, para el titulo de la sesion. */
  label: string;
}

const PHASE_SHAPES: Record<StrengthPhase, PhaseShape> = {
  /**
   * AA — circuito. Doctrina explicita: "2-3 x 12-20 (circuito), 40-60% 1RM,
   * 2-3 sesiones/sem". Objetivo: tendones, tecnica, tolerancia. Desde
   * 2026-10-18 con SUS cinco ejercicios en circuito + core; la DOSIS sigue
   * siendo la de doctrina (su historico no trae nada por debajo del 65 %).
   */
  aa: {
    lead: [],
    slots: COACH_SLOTS,
    tail: ["core"],
    accessoryPct: { min: 40, max: 60 },
    accessorySets: 3,
    accessoryReps: 15,
    accessoryRestS: 60,
    principalUsesLadder: false,
    slotsUseLadder: false,
    format: "circuito",
    circuitSets: 3,
    circuitReps: 15,
    circuitRestS: 60,
    label: "Adaptacion anatomica",
  },

  /**
   * MxS — el bloque pesado. Su sesion tipo entera al peldano de la escalera,
   * en acumulado (3x8, 4x8) o circuito (4x6, 4x5).
   */
  mxs: {
    lead: [],
    slots: COACH_SLOTS,
    tail: [],
    accessoryPct: { min: 80, max: 85 },
    accessorySets: 3,
    accessoryReps: 6,
    accessoryRestS: 120,
    principalUsesLadder: true,
    slotsUseLadder: true,
    format: null,
    label: "Fuerza maxima",
  },

  /**
   * Conversion — transferir fuerza a potencia. Doctrina: "3-5 x 3-8 intencion
   * explosiva, 30-80% 1RM o pliometria". La pliometria va PRIMERA (saltos de
   * longitud maxima, los de su sesion de potencia): es trabajo de sistema
   * nervioso y quiere el musculo fresco. Despues, su sesion tipo (el peso
   * muerto se salta: no entra en conversion).
   */
  conversion: {
    lead: ["pliometria"],
    slots: COACH_SLOTS,
    tail: [],
    accessoryPct: { min: 30, max: 80 },
    accessorySets: 4,
    accessoryReps: 6,
    accessoryRestS: 120,
    principalUsesLadder: true,
    slotsUseLadder: true,
    format: null,
    label: "Conversion a potencia",
  },

  /**
   * Mantenimiento — "retener fuerza con minima fatiga": 1-3 x 3-6, carga alta
   * >=80% 1RM, volumen bajo. REGLA CRITICA del taper: no se baja la carga, se
   * baja el volumen (Spiering 2021). Por eso sigue usando la escalera (pesada)
   * y solo recorta a 2 ejercicios. El corpus no trae sesiones de taper: no
   * se le aplica su estructura de 5.
   */
  mantenimiento: {
    lead: ["rodilla_dominante", "core"],
    slots: [],
    tail: [],
    accessoryPct: { min: 80, max: 85 },
    accessorySets: 2,
    accessoryReps: 5,
    accessoryRestS: 150,
    principalUsesLadder: true,
    slotsUseLadder: false,
    format: "acumulado",
    label: "Mantenimiento",
  },
};

/** Patrones de una forma, sin repetir, en orden de aparicion. */
function shapePatterns(shape: PhaseShape): StrengthPattern[] {
  const out: StrengthPattern[] = [];
  for (const p of [...shape.lead, ...shape.slots.map((sl) => SLOT_PATTERN[sl]), ...shape.tail]) {
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

/**
 * Formato de la sesion. AA siempre circuito y mantenimiento siempre acumulado
 * (fijos de fase). En fuerza maxima y conversion manda el PELDANO (3x8 y 4x8
 * acumulado; 4x6 y 4x5 circuito, como en su historico) y, dentro del
 * acumulado, una de cada dos sesiones va por PARES (por semana + sesion, para
 * que no caiga siempre en el mismo dia).
 */
export function strengthSessionFormat(
  phase: StrengthPhase,
  stepIndex = 0,
  sessionIndexInWeek = 0,
  /** Semana REAL del mesociclo para la rotacion; ausente = `stepIndex`. */
  rotationWeek?: number,
): StrengthSessionFormat {
  const shape = PHASE_SHAPES[phase];
  if (shape.format != null) return shape.format;
  const step = clampStep(stepIndex);
  const rung = STRENGTH_LADDER[step]!;
  if (rung.format === "circuito") return "circuito";
  const k = rotationKey(rotationWeek ?? stepIndex, sessionIndexInWeek);
  return k % 2 === 1 ? "acumulado_pares" : "acumulado";
}

function clampStep(rawStep: number): number {
  return Number.isFinite(rawStep)
    ? Math.min(STRENGTH_LADDER.length - 1, Math.max(0, Math.floor(rawStep)))
    : 0;
}

/** Clave de rotacion: semana del mesociclo (SIN acotar) + sesion de la semana. */
function rotationKey(stepIndex: number, sessionIndexInWeek: number): number {
  const w = Number.isFinite(stepIndex) ? Math.max(0, Math.floor(stepIndex)) : 0;
  const sIdx = Number.isFinite(sessionIndexInWeek) ? Math.max(0, Math.floor(sessionIndexInWeek)) : 0;
  return w + sIdx;
}

/** Etiqueta legible de una fase de fuerza (para titulos de sesion). */
export function strengthPhaseLabel(phase: StrengthPhase): string {
  return PHASE_SHAPES[phase].label;
}

/**
 * PROYECCION de solo lectura de `PHASE_SHAPES`, para que una pantalla pueda
 * ensenar lo que la fase PIDE — no solo lo que consigue llenar.
 *
 * No es una copia: se deriva del mismo objeto, asi que no puede desincronizarse.
 * Existe porque la diferencia entre «esta fase no quiere core» y «esta fase
 * quiere core y no encuentra ninguno» es justo el hallazgo que la pantalla de
 * Biblioteca > Gimnasio tiene que hacer visible (hasta 2026-10-18 conversion
 * pedia 4 patrones y solo podia llenar 3). Ejecutar `buildStrengthSession` y
 * mirar lo que sale borra esa diferencia.
 *
 * NO anade capacidad al motor: nada de aqui cambia lo que se prescribe.
 */
export interface StrengthPhaseShapeView {
  /** Patrones que la fase quiere, en orden de aparicion en la sesion. */
  readonly patterns: readonly StrengthPattern[];
  /** Banda de %1RM de la fase para los ACCESORIOS de regimen `carga`. */
  readonly accessoryPct: { readonly min: number; readonly max: number } | null;
  /** `true` si el principal toma la escalera medida; `false` = circuito de fase. */
  readonly principalUsesLadder: boolean;
  /** Etiqueta interna de la fase. Para pantalla usa `STRENGTH_PHASE_LABELS`. */
  readonly label: string;
}

export function strengthPhaseShape(phase: StrengthPhase): StrengthPhaseShapeView {
  const s = PHASE_SHAPES[phase];
  return {
    patterns: shapePatterns(s),
    accessoryPct: s.accessoryPct,
    principalUsesLadder: s.principalUsesLadder,
    label: s.label,
  };
}

// ---------------------------------------------------------------------------
// El item prescrito
// ---------------------------------------------------------------------------

/**
 * Una linea de la sesion de fuerza. `pct1rm`, `reps` y `durationS` son
 * MUTUAMENTE dependientes del regimen — ver `catalog.ts`, STRENGTH_REGIMENS.
 */
export interface StrengthSessionItem {
  /** Orden dentro de la sesion, 1-based. */
  ord: number;
  exerciseCode: string;
  /** Nombre listo para pintar, sin volver a mirar el catalogo. */
  name: string;
  regimen: StrengthRegimen;
  sets: number;
  /** `carga` | `reps` | `contactos`. `null` en `tiempo`. */
  reps: number | null;
  /** Solo `tiempo`. `null` en el resto. */
  durationS: number | null;
  /** SOLO regimen `carga`. `null` en el resto — "sin %" y "0%" no son lo mismo. */
  pct1rm: number | null;
  restS: number;
  /** `true` si es el movimiento principal de la sesion. */
  principal: boolean;
  note?: string;
  /** Solo en `acumulado_pares`: numero de par (1º, 2º, 3º). */
  par?: number;
  /**
   * Solo en las fases con su estructura: el ejercicio va ANTES (pliometria de
   * conversion) o DESPUES (core de AA) del bloque de cinco.
   */
  tramo?: "antes" | "despues";
}

/** Dosis por defecto de los regimenes que no llevan carga. */
const BODYWEIGHT_REPS = { sets: 3, reps: 12, restS: 60 };
const ISOMETRIC = { sets: 3, durationS: 45, restS: 60 };
const PLYOMETRIC = { sets: 4, reps: 6, restS: 90 };

/**
 * Elige UN ejercicio por patron. Determinista: el catalogo esta ordenado por
 * prioridad dentro de cada patron, asi que el primero que sirve es el mejor
 * disponible. Sin aleatoriedad — la misma semana debe generar siempre la misma
 * sesion o `assignStrengthSessions` deja de ser idempotente.
 */
function pickForPattern(
  phase: StrengthPhase,
  pattern: StrengthPattern,
  availableEquipment: readonly StrengthEquipment[] | undefined,
  maxPriority: StrengthPriority,
  used: Set<string>,
  preferredCode?: string,
): StrengthExercise | undefined {
  const candidates = strengthExercisesForPhase(phase, {
    availableEquipment,
    maxPriority,
    pattern,
  }).filter((e) => !used.has(e.code));
  if (candidates.length === 0) return undefined;
  if (preferredCode != null) {
    const preferred = candidates.find((e) => e.code === preferredCode);
    if (preferred) return preferred;
  }
  return [...candidates].sort((a, b) => a.priority - b.priority)[0];
}

/** ¿El ejercicio sirve a la fase y al material? (mismo filtro que el catalogo) */
function servesPhase(
  e: StrengthExercise,
  phase: StrengthPhase,
  availableEquipment: readonly StrengthEquipment[] | undefined,
): boolean {
  if (!e.phases.includes(phase)) return false;
  if (availableEquipment != null && e.equipment !== "ninguno" && !availableEquipment.includes(e.equipment)) {
    return false;
  }
  return true;
}

/**
 * Elige el ejercicio de un HUECO de su sesion tipo. Recorre sus variantes
 * empezando por la que toca en esta rotacion; si ninguna sirve (fase o
 * material), cae al mejor del patron por prioridad, como cualquier otro.
 * Las variantes son SUYAS: no se filtran por prioridad.
 */
function pickForSlot(
  phase: StrengthPhase,
  slot: StrengthSlot,
  rotation: number,
  availableEquipment: readonly StrengthEquipment[] | undefined,
  maxPriority: StrengthPriority,
  used: Set<string>,
): StrengthExercise | undefined {
  const variants = STRENGTH_SLOT_VARIANTS[slot];
  const start = Math.floor(rotation / SLOT_ROTATION_DIVISOR[slot]);
  for (let i = 0; i < variants.length; i++) {
    const code = variants[(start + i) % variants.length]!;
    if (used.has(code)) continue;
    const e = strengthExerciseByCode(code);
    if (e && servesPhase(e, phase, availableEquipment)) return e;
  }
  return pickForPattern(phase, SLOT_PATTERN[slot], availableEquipment, maxPriority, used);
}

export interface BuildStrengthSessionOpts {
  /** Peldano de la escalera medida (= semana dentro del mesociclo, 0-based). */
  stepIndex?: number;
  /**
   * Sesion dentro de la semana (0-based). Rota el movimiento PRINCIPAL entre
   * rodilla y cadera dominante: el entrenador no hace sentadilla pesada dos
   * dias seguidos. Tambien entra en la ROTACION de variantes de su sesion tipo
   * (semana + sesion): las dos sesiones de una semana no salen iguales.
   */
  sessionIndexInWeek?: number;
  /**
   * Semana REAL del mesociclo (0-based, sin acotar) para la ROTACION de
   * variantes y de formato. Ausente = `stepIndex`. Hace falta cuando el peldano
   * NO es la posicion de la semana: en la DESCARGA el peldano vuelve a 0
   * (`strengthStepForWeek`), pero la rotacion sigue la semana real para que la
   * sesion no repita las variantes de la semana 1.
   */
  rotationWeek?: number;
  /** Material del atleta. Ausente = sin restriccion (hoy es siempre el caso). */
  availableEquipment?: readonly StrengthEquipment[];
  /** Prioridad maxima a prescribir. Por defecto 2: los P3 no se auto-prescriben. */
  maxPriority?: StrengthPriority;
}

/** La sesion entera: ejercicios + formato + titulo y descripcion a SU manera. */
export interface StrengthSessionPlan {
  phase: StrengthPhase;
  format: StrengthSessionFormat;
  /** Peldano aplicado (ya acotado). */
  stepIndex: number;
  /** `4 x 6 (12) ~75% 1RM. R:25"/3m00` — lo que va en `custom_description`. */
  title: string;
  /** `Trabajo en circuito: Cargada, Press de banca, …` */
  description: string;
  items: StrengthSessionItem[];
}

/**
 * Construye la sesion de fuerza de una fase.
 *
 * @example
 * buildStrengthSession("mxs", { stepIndex: 3 })
 * // 1. Peso muerto       4 x 5 @ 80% 1RM  R 25s
 * // 2. Press de banca    4 x 5 @ 80% 1RM  R 25s
 * // 3. Pasos profundos   4 x 5 @ 80% 1RM  R 25s   (principal)
 * // 4. Press de hombro   4 x 5 @ 80% 1RM  R 25s
 * // 5. Remo dorsal       4 x 5 @ 80% 1RM  R 25s
 * // → «4 x 5 (10) ~80% 1RM. R:25"/3m00» · «Trabajo en circuito: …»
 */
export function buildStrengthSession(
  phase: StrengthPhase,
  opts?: BuildStrengthSessionOpts,
): StrengthSessionItem[] {
  return buildStrengthSessionPlan(phase, opts).items;
}

export function buildStrengthSessionPlan(
  phase: StrengthPhase,
  opts?: BuildStrengthSessionOpts,
): StrengthSessionPlan {
  const shape = PHASE_SHAPES[phase];
  const maxPriority = opts?.maxPriority ?? 2;
  const availableEquipment = opts?.availableEquipment;

  // La escalera se acota igual que en `strengthDoseForStep`: fuera de rango se
  // queda en el extremo, nunca cicla. La ROTACION de variantes usa la semana
  // sin acotar: la semana 6 de un bloque largo no repite la 4.
  const rawStep = opts?.stepIndex ?? 0;
  const step = clampStep(rawStep);
  const rung = STRENGTH_LADDER[step]!;

  // Rotacion del principal: par -> rodilla dominante, impar -> cadera.
  const sessionIdx = Math.max(0, Math.floor(opts?.sessionIndexInWeek ?? 0));
  const rotateToHip = sessionIdx % 2 === 1;
  const rotationWeek = opts?.rotationWeek ?? rawStep;
  const rotation = rotationKey(rotationWeek, sessionIdx);
  const format = strengthSessionFormat(phase, rawStep, sessionIdx, rotationWeek);

  // Plan de relleno: cada entrada es un patron suelto o un hueco de su
  // estructura. En `acumulado_pares` la estructura son sus seis en tres pares.
  type Entry =
    | { kind: "pattern"; pattern: StrengthPattern; tramo?: "antes" | "despues" }
    | { kind: "slot"; slot: StrengthSlot; par?: number };
  const hasSlots = shape.slots.length > 0;
  const entries: Entry[] = [
    ...shape.lead.map((pattern): Entry => ({ kind: "pattern", pattern, ...(hasSlots ? { tramo: "antes" as const } : {}) })),
    ...(format === "acumulado_pares" && hasSlots
      ? COACH_PAIR_SLOTS.map((x): Entry => ({ kind: "slot", slot: x.slot, par: x.par }))
      : shape.slots.map((slot): Entry => ({ kind: "slot", slot }))),
    ...shape.tail.map((pattern): Entry => ({ kind: "pattern", pattern, ...(hasSlots ? { tramo: "despues" as const } : {}) })),
  ];

  // El PRINCIPAL (el que toma la escalera en la re-dosificacion de semanas y
  // el que la pantalla senala). Con su estructura: el hueco de rodilla en las
  // sesiones pares y la bisagra en las impares. Sin ella (mantenimiento): el
  // primer patron de carga pesada, como siempre.
  const principalSlot: StrengthSlot = rotateToHip ? "bisagra" : "rodilla";
  const loadedPatterns = shapePatterns(shape).filter(
    (p) => p === "rodilla_dominante" || p === "cadera_dominante",
  );
  let principalPattern: StrengthPattern | undefined = loadedPatterns[0];
  if (rotateToHip && loadedPatterns.includes("cadera_dominante")) {
    principalPattern = "cadera_dominante";
  }

  const used = new Set<string>();
  const items: StrengthSessionItem[] = [];
  let principalTaken = false;

  for (const entry of entries) {
    let exercise: StrengthExercise | undefined;
    let wantsPrincipal: boolean;
    let inSlots: boolean;
    if (entry.kind === "slot") {
      // En pares la rodilla arranca SIEMPRE en sentadilla (2º par) y el 3º
      // par se lleva la otra variante, como en su historico.
      const rot = entry.par != null && entry.slot === "rodilla" ? 0 : rotation;
      exercise = pickForSlot(phase, entry.slot, rot, availableEquipment, maxPriority, used);
      wantsPrincipal = entry.slot === principalSlot;
      inSlots = true;
    } else {
      // Preferencia de conversion: los saltos de longitud de su sesion de
      // potencia, si estan disponibles.
      const preferred = entry.pattern === "pliometria" && hasSlots ? "saltos_longitud_max" : undefined;
      exercise = pickForPattern(phase, entry.pattern, availableEquipment, maxPriority, used, preferred);
      wantsPrincipal = !hasSlots && entry.pattern === principalPattern;
      inSlots = false;
    }
    if (!exercise) continue;
    used.add(exercise.code);

    const isPrincipal = !principalTaken && wantsPrincipal && exercise.regimen === "carga";
    if (isPrincipal) principalTaken = true;

    let sets: number;
    let reps: number | null = null;
    let durationS: number | null = null;
    let pct1rm: number | null = null;
    let restS: number;

    // Descanso del PELDANO segun formato: en circuito, entre ejercicios.
    const ladderRestS = format === "circuito" ? rung.circuitRestS : rung.restS;
    const takesLadder = inSlots && shape.slotsUseLadder;

    switch (exercise.regimen) {
      case "carga": {
        if (takesLadder || (isPrincipal && shape.principalUsesLadder)) {
          // ESCALERA MEDIDA — el dato del entrenador, intacto. Con su
          // estructura vale para los cinco: el titulo es de la sesion.
          sets = rung.sets;
          reps = rung.reps;
          pct1rm = rung.pct1rm;
          restS = takesLadder ? ladderRestS : rung.restS;
        } else if (shape.principalUsesLadder) {
          // Accesorio con carga: banda de fase, tope superior (es trabajo
          // pesado por doctrina en mxs/mantenimiento).
          sets = shape.accessorySets;
          reps = shape.accessoryReps;
          pct1rm = shape.accessoryPct?.max ?? null;
          restS = shape.accessoryRestS;
        } else {
          // AA: circuito, tambien para el principal.
          sets = shape.circuitSets ?? shape.accessorySets;
          reps = shape.circuitReps ?? shape.accessoryReps;
          pct1rm = shape.accessoryPct?.min ?? null;
          restS = shape.circuitRestS ?? shape.accessoryRestS;
        }
        break;
      }
      case "reps":
        if (takesLadder) {
          // Dominadas dentro de su sesion: mismas series x repeticiones que
          // el resto (lastradas si hace falta), sin %.
          sets = rung.sets;
          reps = rung.reps;
          restS = ladderRestS;
        } else {
          sets = BODYWEIGHT_REPS.sets;
          reps = BODYWEIGHT_REPS.reps;
          restS = BODYWEIGHT_REPS.restS;
        }
        break;
      case "tiempo":
        sets = ISOMETRIC.sets;
        durationS = ISOMETRIC.durationS;
        restS = ISOMETRIC.restS;
        break;
      case "contactos":
        sets = PLYOMETRIC.sets;
        reps = PLYOMETRIC.reps;
        restS = PLYOMETRIC.restS;
        break;
    }

    items.push({
      ord: items.length + 1,
      exerciseCode: exercise.code,
      name: exercise.name,
      regimen: exercise.regimen,
      sets,
      reps,
      durationS,
      pct1rm,
      restS,
      principal: isPrincipal,
      ...(exercise.note != null ? { note: exercise.note } : {}),
      ...(entry.kind === "slot" && entry.par != null ? { par: entry.par } : {}),
      ...(entry.kind === "pattern" && entry.tramo != null ? { tramo: entry.tramo } : {}),
    });
  }

  return {
    phase,
    format,
    stepIndex: step,
    title: strengthDoseForStep(step, format === "circuito" ? "circuito" : "acumulado").title,
    description: describeStrengthSession(items, format),
    items,
  };
}

/**
 * La DESCRIPCION a su manera — en su TrainingPeaks el titulo es la dosis y la
 * descripcion la lista de ejercicios:
 *
 *   «Trabajo en circuito: Cargada, Press de banca, Pasos profundos, Press de hombro, Dominadas»
 *   «Trabajo acumulado: Peso muerto, Press de banca, Sentadilla, Dominadas»
 *   «Trabajo acumulado por pares: 1º Cargada + Press de banca · 2º Sentadilla + Press de hombro · 3º …»
 *
 * Lo que va antes o despues del bloque (pliometria de conversion, core de AA)
 * se dice aparte para que no parezca parte del circuito.
 */
export function describeStrengthSession(
  items: readonly StrengthSessionItem[],
  format: StrengthSessionFormat,
): string {
  const antes = items.filter((i) => i.tramo === "antes").map((i) => i.name);
  const despues = items.filter((i) => i.tramo === "despues").map((i) => i.name);
  const bloque = items.filter((i) => i.tramo == null);

  let cuerpo: string;
  if (format === "acumulado_pares" && bloque.some((i) => i.par != null)) {
    const pares = new Map<number, string[]>();
    const sueltos: string[] = [];
    for (const i of bloque) {
      if (i.par == null) {
        sueltos.push(i.name);
        continue;
      }
      const arr = pares.get(i.par);
      if (arr) arr.push(i.name);
      else pares.set(i.par, [i.name]);
    }
    const partes = [...pares.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, names], idx) => `${idx + 1}º ${names.join(" + ")}`);
    cuerpo = `Trabajo acumulado por pares: ${[...partes, ...sueltos].join(" · ")}`;
  } else {
    const etiqueta = format === "circuito" ? "Trabajo en circuito" : "Trabajo acumulado";
    cuerpo = `${etiqueta}: ${bloque.map((i) => i.name).join(", ")}`;
  }

  const out: string[] = [];
  if (antes.length > 0) out.push(`Antes: ${antes.join(", ")}.`);
  out.push(despues.length > 0 ? `${cuerpo}. Al final: ${despues.join(", ")}.` : cuerpo);
  return out.join(" ");
}

/**
 * Una linea en el formato del entrenador — la dosis va en el texto, como en su
 * historico (`4 x 5 (10) ~80% 1RM. R:2m30`).
 *
 * @example
 * "Sentadilla trasera — 4 x 5 ~80% 1RM. R:2m30"
 * "Plancha frontal — 3 x 45s. R:1m"
 * "Salto al cajon — 4 x 6. R:1m30"
 */
export function formatStrengthItem(item: StrengthSessionItem): string {
  const rest = `R:${formatStrengthRest(item.restS)}`;
  if (item.regimen === "tiempo" && item.durationS != null) {
    return `${item.name} — ${item.sets} x ${item.durationS}s. ${rest}`;
  }
  const pct = item.pct1rm != null ? ` ~${item.pct1rm}% 1RM.` : ".";
  return `${item.name} — ${item.sets} x ${item.reps}${pct} ${rest}`;
}
