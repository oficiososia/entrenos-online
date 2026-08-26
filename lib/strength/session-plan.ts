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
 * Puro (sin BD, sin LLM, determinista) — sin aleatoriedad, para que la misma
 * semana genere siempre la misma sesion y `assignStrengthSessions` siga siendo
 * idempotente.
 */

import type { MotorPhase } from "../periodization/phase-map";
import { STRENGTH_LADDER, formatStrengthRest } from "../periodization/strength-volume";
import {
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
 * Cuantos ejercicios y de que patrones lleva una sesion de cada fase.
 * Decision del entrenador (2026-08-07): la forma la dicta la FASE, no un numero
 * fijo — su propia tabla ya lo implica (AA es circuito 2-3 x 12-20; MxS es
 * 3-6 x 3-6, que no admite 8 ejercicios).
 *
 * `patterns` es el orden de relleno: se coge UN ejercicio por patron, en este
 * orden, hasta agotar la lista. Un patron sin ejercicio disponible (por
 * material) se salta sin romper la sesion.
 */
interface PhaseShape {
  /** Patrones a rellenar, en orden de aparicion en la sesion. */
  patterns: readonly StrengthPattern[];
  /** Banda de %1RM de la fase para los ACCESORIOS de regimen `carga`. */
  accessoryPct: { min: number; max: number } | null;
  /** Dosis por defecto de los accesorios de regimen `carga`. */
  accessorySets: number;
  accessoryReps: number;
  accessoryRestS: number;
  /** ¿El principal toma la escalera medida, o la dosis de circuito de la fase? */
  principalUsesLadder: boolean;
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
   * 2-3 sesiones/sem". Objetivo: tendones, tecnica, tolerancia. Es la fase mas
   * larga en ejercicios y la mas ligera en carga.
   */
  aa: {
    patterns: [
      "rodilla_dominante",
      "cadera_dominante",
      "empuje",
      "traccion",
      "tobillo",
      "core",
      "pliometria",
    ],
    accessoryPct: { min: 40, max: 60 },
    accessorySets: 3,
    accessoryReps: 15,
    accessoryRestS: 60,
    principalUsesLadder: false,
    circuitSets: 3,
    circuitReps: 15,
    circuitRestS: 60,
    label: "Adaptacion anatomica",
  },

  /**
   * MxS — el bloque pesado. Doctrina: 3-6 x 3-6 a >=80-85% 1RM, "reclutamiento
   * neural, fuerza maxima sin hipertrofia". Sesion corta: principal pesado +
   * 1-2 accesorios + core.
   */
  mxs: {
    patterns: ["rodilla_dominante", "cadera_dominante", "tobillo", "core"],
    accessoryPct: { min: 80, max: 85 },
    accessorySets: 3,
    accessoryReps: 6,
    accessoryRestS: 120,
    principalUsesLadder: true,
    label: "Fuerza maxima",
  },

  /**
   * Conversion — transferir fuerza a potencia. Doctrina: "3-5 x 3-8 intencion
   * explosiva, 30-80% 1RM o pliometria". La pliometria va PRIMERA: es trabajo
   * de sistema nervioso y quiere el musculo fresco.
   */
  conversion: {
    patterns: ["pliometria", "rodilla_dominante", "cadera_dominante", "core"],
    accessoryPct: { min: 30, max: 80 },
    accessorySets: 4,
    accessoryReps: 6,
    accessoryRestS: 120,
    principalUsesLadder: true,
    label: "Conversion a potencia",
  },

  /**
   * Mantenimiento — "retener fuerza con minima fatiga": 1-3 x 3-6, carga alta
   * >=80% 1RM, volumen bajo. REGLA CRITICA del taper: no se baja la carga, se
   * baja el volumen (Spiering 2021). Por eso sigue usando la escalera (pesada)
   * y solo recorta a 2 ejercicios.
   */
  mantenimiento: {
    patterns: ["rodilla_dominante", "core"],
    accessoryPct: { min: 80, max: 85 },
    accessorySets: 2,
    accessoryReps: 5,
    accessoryRestS: 150,
    principalUsesLadder: true,
    label: "Mantenimiento",
  },
};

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
 * Biblioteca > Gimnasio tiene que hacer visible (conversion pide 4 patrones y
 * solo puede llenar 3). Ejecutar `buildStrengthSession` y mirar lo que sale
 * borra esa diferencia.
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
    patterns: s.patterns,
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

export interface BuildStrengthSessionOpts {
  /** Peldano de la escalera medida (= semana dentro del mesociclo, 0-based). */
  stepIndex?: number;
  /**
   * Sesion dentro de la semana (0-based). Rota el movimiento PRINCIPAL entre
   * rodilla y cadera dominante: el entrenador no hace sentadilla pesada dos
   * dias seguidos. Con 2 sesiones/semana sale sentadilla + peso muerto, que es
   * la semana tipo de la doctrina ("Mar: fuerza maxima. Vie: fuerza/conversion").
   */
  sessionIndexInWeek?: number;
  /** Material del atleta. Ausente = sin restriccion (hoy es siempre el caso). */
  availableEquipment?: readonly StrengthEquipment[];
  /** Prioridad maxima a prescribir. Por defecto 2: los P3 no se auto-prescriben. */
  maxPriority?: StrengthPriority;
}

/**
 * Construye la sesion de fuerza de una fase.
 *
 * @example
 * buildStrengthSession("mxs", { stepIndex: 2 })
 * // 1. Sentadilla trasera   4 x 5 @ 80% 1RM  R 2m30   (principal, escalera medida)
 * // 2. Peso muerto rumano   3 x 6 @ 80-85%   R 2m
 * // 3. Elevacion de talones 3 x 6 @ 80-85%   R 2m
 * // 4. Plancha frontal      3 x 45s          R 1m
 */
export function buildStrengthSession(
  phase: StrengthPhase,
  opts?: BuildStrengthSessionOpts,
): StrengthSessionItem[] {
  const shape = PHASE_SHAPES[phase];
  const maxPriority = opts?.maxPriority ?? 2;
  const availableEquipment = opts?.availableEquipment;

  // La escalera se acota igual que en `strengthDoseForStep`: fuera de rango se
  // queda en el extremo, nunca cicla.
  const rawStep = opts?.stepIndex ?? 0;
  const step = Number.isFinite(rawStep)
    ? Math.min(STRENGTH_LADDER.length - 1, Math.max(0, Math.floor(rawStep)))
    : 0;
  const rung = STRENGTH_LADDER[step]!;

  // Rotacion del principal: par -> rodilla dominante, impar -> cadera.
  const sessionIdx = Math.max(0, Math.floor(opts?.sessionIndexInWeek ?? 0));
  const rotateToHip = sessionIdx % 2 === 1;

  // El patron PRINCIPAL es el primero de la forma que sea de carga pesada. En
  // conversion la pliometria va primera en la sesion pero el principal (el que
  // toma la escalera) sigue siendo el multiarticular con carga.
  const loadedPatterns = shape.patterns.filter(
    (p) => p === "rodilla_dominante" || p === "cadera_dominante",
  );
  let principalPattern: StrengthPattern | undefined = loadedPatterns[0];
  if (rotateToHip && loadedPatterns.includes("cadera_dominante")) {
    principalPattern = "cadera_dominante";
  }

  const used = new Set<string>();
  const items: StrengthSessionItem[] = [];

  for (const pattern of shape.patterns) {
    const exercise = pickForPattern(phase, pattern, availableEquipment, maxPriority, used);
    if (!exercise) continue;
    used.add(exercise.code);

    const isPrincipal = pattern === principalPattern && exercise.regimen === "carga";

    let sets: number;
    let reps: number | null = null;
    let durationS: number | null = null;
    let pct1rm: number | null = null;
    let restS: number;

    switch (exercise.regimen) {
      case "carga": {
        if (isPrincipal && shape.principalUsesLadder) {
          // ESCALERA MEDIDA — el dato del entrenador, intacto.
          sets = rung.sets;
          reps = rung.reps;
          pct1rm = rung.pct1rm;
          restS = rung.restS;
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
        sets = BODYWEIGHT_REPS.sets;
        reps = BODYWEIGHT_REPS.reps;
        restS = BODYWEIGHT_REPS.restS;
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
    });
  }

  return items;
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
