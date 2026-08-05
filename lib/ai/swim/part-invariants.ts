/**
 * INVARIANTES DE LA EDICIÓN POR PARTES (Swim Pro, fase 1).
 *
 *   "cámbiame solo la serie principal" · "regenera la técnica pero deja lo demás"
 *
 * "Deja lo demás" NO es una promesa del prompt: es el invariante I1, y se
 * verifica AQUÍ, en código, comparando los pasos ensamblados antes y después.
 * Ese es todo el punto de "por partes": sin esta verificación, editar una parte
 * es regenerar la sesión y cruzar los dedos.
 *
 * Módulo PURO (sin red, sin LLM, sin Supabase) salvo por el ensamblador del
 * generador, que ya es puro. Diseñado para que los tests ataquen los cinco
 * invariantes sin mocks.
 *
 * LOS CINCO (del diseño en `docs/specs/autoria-directa-entrenador/swim-pro-por-partes.md`):
 *  · I1 · Verbatim del resto — las partes no seleccionadas salen byte a byte.
 *  · I2 · Metros de la parte — la parte nueva conserva los metros de la vieja
 *    ± tolerancia, salvo que el coach pida otra cosa.
 *  · I3 · Volumen de sesión — si el cambio saca la sesión del rango del nivel
 *    se AVISA; NO se reescala. **Decisión del coach (2026-08-05): manda su
 *    palabra.** Reescalar tocaría otras partes y violaría I1.
 *  · I4 · Coherencia entre partes — si cambia la zona del main, las partes que
 *    dependían de ella se devuelven en `stale_parts`. **Decisión del coach
 *    (2026-08-05): AVISAR y proponer el arreglo AL LADO. Nunca cascada:** no se
 *    pisa trabajo que él ya había aprobado.
 *  · I5 · Guardas heredadas — las aplica el ensamblador, parte a parte.
 */

import {
  assembleSwimStructure,
  isHighIntensityZone,
  type SwimSegmentMeta,
  type SwimSegmentRole,
} from "@/lib/ai/swim-generator";
import { sessionVolumeRangeForLevel } from "@/lib/ai/swim/session-validity";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { Step, SwimMode, WorkoutStructure } from "@/lib/workouts/structure";

/**
 * `SwimSegmentMeta.mode` es `string` (histórico) y el ensamblador pide el union
 * `SwimMode`. Este es el único sitio donde se cruza la frontera; se estrecha
 * aquí una vez en lugar de sembrar casts por los dos módulos.
 */
export function toAssembleSegment(segment: SwimSegmentMeta) {
  return {
    role: segment.role,
    text: segment.text,
    stroke: segment.stroke,
    mode: (segment.mode ?? null) as SwimMode | null,
    equipment: segment.equipment,
    note: segment.note,
  };
}

/* ========================================================================== */
/* Rebanado: una sesión es N partes, cada una con SUS pasos                    */
/* ========================================================================== */

/**
 * Una parte de la sesión con sus pasos ya ensamblados. Es la unidad sobre la
 * que opera el splicer: al tener los pasos POR PARTE, sustituir una es cambiar
 * un elemento del array y volver a concatenar — el resto no se re-parsea nunca,
 * que es literalmente lo que garantiza I1.
 */
export interface PartSlice {
  /** Posición dentro de la sesión (0-based). */
  position: number;
  segment: SwimSegmentMeta;
  steps: Step[];
  volumeM: number;
  /** Zona dominante de la parte (la de más metros). */
  zone: string | null;
}

export interface SliceResult {
  slices: PartSlice[];
  warnings: string[];
}

/** Zona dominante de una lista de pasos (la que acumula más metros). */
export function zoneOfSteps(steps: Step[]): string | null {
  const byZone = new Map<string, number>();
  const visit = (list: Step[], mult: number) => {
    for (const step of list) {
      if (step.type === "repeat" && step.children) {
        visit(step.children, mult * (step.reps ?? 1));
      } else if (step.type === "interval" && step.distance_m && step.target?.zone) {
        byZone.set(
          step.target.zone,
          (byZone.get(step.target.zone) ?? 0) + step.distance_m * mult,
        );
      }
    }
  };
  visit(steps, 1);
  let best: string | null = null;
  let bestVol = 0;
  for (const [z, v] of byZone) {
    if (v > bestVol) {
      bestVol = v;
      best = z;
    }
  }
  return best;
}

/**
 * Parte la sesión en rebanadas ensamblando CADA segmento por separado. Usar el
 * ensamblador del generador segmento a segmento (en vez de un parser propio)
 * hereda las guardas de I5 —parseo duro, repair de la notación, redondeo a
 * piscina, anti-degenerado— sin reimplementar ni una.
 */
export function sliceSegments(
  segments: readonly SwimSegmentMeta[],
  poolLengthM: number,
): SliceResult {
  const slices: PartSlice[] = [];
  const warnings: string[] = [];

  segments.forEach((segment, position) => {
    const assembled = assembleSwimStructure({
      pool_length_m: poolLengthM,
      segments: [toAssembleSegment(segment)],
    });
    warnings.push(...assembled.warnings);
    if (assembled.structure.steps.length === 0) {
      warnings.push(
        `La parte ${position + 1} ("${segment.role}") no se pudo leer y queda fuera de la sesión: "${segment.text}".`,
      );
      return;
    }
    slices.push({
      position,
      segment: assembled.accepted[0] ?? segment,
      steps: assembled.structure.steps,
      volumeM: summarizeWorkload(assembled.structure).total_distance_m,
      zone: zoneOfSteps(assembled.structure.steps),
    });
  });

  return { slices, warnings };
}

/** Recompone la estructura completa concatenando los pasos de cada rebanada. */
export function structureFromSlices(
  slices: readonly PartSlice[],
  poolLengthM: number,
): WorkoutStructure {
  return {
    version: 1,
    pool_length_m: poolLengthM,
    steps: slices.flatMap((s) => s.steps),
  };
}

/* ========================================================================== */
/* Selección de la parte                                                       */
/* ========================================================================== */

export interface PartSelector {
  role?: SwimSegmentRole;
  /** Posición 0-based. Manda sobre `role` si viene. */
  position?: number;
}

export interface PartSelection {
  index: number | null;
  /** Por qué no se pudo elegir, o qué se eligió (para el aviso al coach). */
  detail: string;
  /** Si el rol aparece varias veces, todas las posiciones candidatas. */
  ambiguous: number[];
}

/**
 * Localiza la parte sobre la que se va a operar. Si un rol aparece dos veces
 * (dos tandas de técnica, por ejemplo) NO se elige a ciegas: se devuelven las
 * candidatas y el agente pregunta. Elegir la primera en silencio es exactamente
 * la clase de decisión que el coach no ha tomado.
 */
export function selectPart(
  slices: readonly PartSlice[],
  selector: PartSelector,
): PartSelection {
  if (selector.position != null) {
    const idx = slices.findIndex((s) => s.position === selector.position);
    if (idx < 0) {
      return {
        index: null,
        detail: `No hay ninguna parte en la posición ${selector.position + 1} (la sesión tiene ${slices.length}).`,
        ambiguous: [],
      };
    }
    return { index: idx, detail: `Parte ${selector.position + 1} (${slices[idx].segment.role}).`, ambiguous: [] };
  }

  if (!selector.role) {
    return { index: null, detail: "No me has dicho qué parte quieres cambiar.", ambiguous: [] };
  }

  const hits = slices
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.segment.role === selector.role);

  if (hits.length === 0) {
    return {
      index: null,
      detail: `Esta sesión no tiene ninguna parte con el rol "${selector.role}".`,
      ambiguous: [],
    };
  }
  if (hits.length > 1) {
    return {
      index: null,
      detail: `Hay ${hits.length} partes con el rol "${selector.role}" (posiciones ${hits
        .map(({ s }) => s.position + 1)
        .join(", ")}): dime cuál.`,
      ambiguous: hits.map(({ s }) => s.position),
    };
  }
  return {
    index: hits[0].i,
    detail: `Parte ${hits[0].s.position + 1} (${selector.role}).`,
    ambiguous: [],
  };
}

/* ========================================================================== */
/* Invariantes                                                                 */
/* ========================================================================== */

export type PartInvariantId =
  | "I1_verbatim"
  | "I2_metros_parte"
  | "I3_volumen_sesion"
  | "I4_coherencia_zonas";

export interface PartInvariantCheck {
  id: PartInvariantId;
  ok: boolean;
  /** `true` si el coach pidió explícitamente cambiar esto (invariante relajado). */
  relaxed: boolean;
  detail: string;
}

/** Huella comparable de una parte: sus pasos Y su metadato visible. */
export function partFingerprint(slice: PartSlice): string {
  return JSON.stringify({
    role: slice.segment.role,
    text: slice.segment.text,
    stroke: slice.segment.stroke ?? null,
    mode: slice.segment.mode ?? null,
    equipment: [...(slice.segment.equipment ?? [])].sort(),
    note: slice.segment.note ?? null,
    steps: slice.steps,
  });
}

export interface VerbatimResult {
  ok: boolean;
  /** Posiciones (1-based, como las ve el coach) que cambiaron sin permiso. */
  brokenAt: number[];
  detail: string;
}

/**
 * I1 · VERBATIM DEL RESTO. Todas las partes salvo la editada tienen que salir
 * IDÉNTICAS: mismos pasos y mismos metadatos.
 *
 * Por construcción el splicer no las toca, así que este check no debería fallar
 * nunca — y justamente por eso vale la pena: si falla, es que hay un bug en el
 * splicer, y el coach se entera antes de guardar una sesión que creía intacta.
 */
export function checkVerbatim(
  before: readonly PartSlice[],
  after: readonly PartSlice[],
  /** Índices de `before` que SÍ podían cambiar (la parte editada o quitada). */
  editedPositions: readonly number[],
): VerbatimResult {
  const edited = new Set(editedPositions);
  const survivorsBefore = before.filter((s) => !edited.has(s.position));

  if (survivorsBefore.length !== after.length) {
    return {
      ok: false,
      brokenAt: [],
      detail: `La sesión debía quedarse con ${survivorsBefore.length} parte(s) intacta(s) y tiene ${after.length}.`,
    };
  }

  const brokenAt: number[] = [];
  for (let i = 0; i < survivorsBefore.length; i++) {
    if (partFingerprint(survivorsBefore[i]) !== partFingerprint(after[i])) {
      brokenAt.push(survivorsBefore[i].position + 1);
    }
  }

  return {
    ok: brokenAt.length === 0,
    brokenAt,
    detail:
      brokenAt.length === 0
        ? `Las ${survivorsBefore.length} parte(s) que no tocabas salen idénticas.`
        : `Han cambiado partes que no tocabas: ${brokenAt.join(", ")}.`,
  };
}

/** Tolerancia de metros de una parte (misma regla que el resto de natación). */
export function partMetersToleranceM(metersM: number, poolLengthM: number): number {
  const pool = poolLengthM === 50 ? 50 : 25;
  return Math.max(pool, Math.round(metersM * 0.05));
}

/**
 * I2 · METROS DE LA PARTE. La parte nueva conserva los metros de la vieja,
 * salvo que el coach haya pedido otros (`requestedMetersM`).
 */
export function checkPartMeters(args: {
  beforeM: number;
  afterM: number;
  requestedMetersM?: number | null;
  poolLengthM: number;
}): PartInvariantCheck {
  const target = args.requestedMetersM && args.requestedMetersM > 0 ? args.requestedMetersM : args.beforeM;
  const relaxed = !!(args.requestedMetersM && args.requestedMetersM > 0);
  const tol = partMetersToleranceM(target, args.poolLengthM);
  const ok = Math.abs(args.afterM - target) <= tol;
  return {
    id: "I2_metros_parte",
    ok,
    relaxed,
    detail: ok
      ? `La parte pasa de ${args.beforeM} m a ${args.afterM} m${relaxed ? ` (pediste ${target} m)` : ""}.`
      : `La parte nueva son ${args.afterM} m y tenía que rondar los ${target} m (±${tol} m).`,
  };
}

/**
 * I3 · VOLUMEN DE SESIÓN. **Decisión del coach: manda su palabra.** Si el
 * cambio saca la sesión del rango del nivel, se avisa y se deja. Reescalar
 * otras partes las tocaría, y eso violaría I1 — la tensión se resuelve a favor
 * de I1 y EN VOZ ALTA. Por eso este check nunca es "violación": es aviso.
 */
export function checkSessionVolume(args: {
  totalM: number;
  levelN: number;
}): { check: PartInvariantCheck; warning: string | null } {
  const range = sessionVolumeRangeForLevel(args.levelN);
  const inRange = args.totalM >= range.min && args.totalM <= range.max;
  const side = args.totalM < range.min ? "por debajo" : "por encima";
  return {
    check: {
      id: "I3_volumen_sesion",
      ok: true, // nunca bloquea: es informativo por decisión del coach
      relaxed: !inRange,
      detail: inRange
        ? `La sesión suma ${args.totalM} m, dentro del rango de N${args.levelN} (${range.min}-${range.max} m).`
        : `La sesión suma ${args.totalM} m, ${side} del rango típico de N${args.levelN} (${range.min}-${range.max} m).`,
    },
    warning: inRange
      ? null
      : `AVISO DE VOLUMEN: con este cambio la sesión suma ${args.totalM} m, ${side} del rango típico de N${args.levelN} (${range.min}-${range.max} m). Lo dejo como lo has pedido y NO reescalo nada: tocar otras partes rompería el "deja lo demás". Si quieres que cuadre, dime qué parte ajusto.`,
  };
}

/* -------------------------------------------------------------------------- */
/* I4 · Partes que se quedan obsoletas al cambiar el main                      */
/* -------------------------------------------------------------------------- */

export interface StalePart {
  position: number;
  role: SwimSegmentRole;
  /** Qué ha dejado de encajar. */
  reason: string;
  /** Qué se propone hacer — AL LADO, sin aplicarlo. */
  suggestion: string;
}

/** Volumen mínimo de vuelta a la calma que pide una zona pico (m). */
function cooldownFloorForZone(zone: string | null): number {
  return isHighIntensityZone(zone) ? 300 : 150;
}

/** ¿Esta parte hace de puente hacia la zona del main (priming)? */
function primesToZone(slice: PartSlice, mainZone: string | null): boolean {
  if (!mainZone) return false;
  const target = /(\d+)/.exec(mainZone)?.[1];
  if (!target) return false;
  const zones = new Set<string>();
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      if (s.target?.zone) zones.add(s.target.zone);
    }
  };
  visit(slice.steps);
  // Prima si toca la zona del main o se queda a un escalón (Z3 antes de un Z4).
  const n = Number(target);
  return [...zones].some((z) => {
    const m = /(\d+)/.exec(z);
    return m ? Number(m[1]) >= n - 1 : false;
  });
}

/**
 * I4 · COHERENCIA ENTRE PARTES. Cuando cambia la zona del main, el
 * calentamiento sin priming y el cooldown corto se quedan OBSOLETOS.
 *
 * **Decisión del coach (2026-08-05): se AVISA y se propone el arreglo AL LADO.
 * Nunca cascada.** Regenerar automáticamente las partes dependientes pisaría
 * trabajo que él ya había aprobado, y eso es peor que una incoherencia que se
 * ve. Por eso esto devuelve descripciones, no cambios.
 */
export function detectStaleParts(args: {
  slices: readonly PartSlice[];
  /** Índice (en `slices`) de la parte que se acaba de cambiar. */
  editedIndex: number;
  previousZone: string | null;
  nextZone: string | null;
}): StalePart[] {
  const edited = args.slices[args.editedIndex];
  if (!edited) return [];
  // Solo el MAIN arrastra a las demás. Cambiar la técnica no invalida nada.
  if (edited.segment.role !== "main") return [];
  if (!args.nextZone || args.previousZone === args.nextZone) return [];

  const stale: StalePart[] = [];
  const nowHard = isHighIntensityZone(args.nextZone);

  for (let i = 0; i < args.slices.length; i++) {
    if (i === args.editedIndex) continue;
    const slice = args.slices[i];
    const role = slice.segment.role;

    if ((role === "warmup" || role === "preset") && nowHard && !primesToZone(slice, args.nextZone)) {
      stale.push({
        position: slice.position,
        role,
        reason: `El main pasa de ${args.previousZone ?? "sin zona"} a ${args.nextZone} y esta parte no tiene ningún puente hacia esa intensidad: se entraría en frío.`,
        suggestion: `Rematar el calentamiento con un puente breve a ${args.nextZone} (p.ej. 4x25 progresivos), como mucho un 15% de su metraje.`,
      });
    }

    if (role === "cooldown") {
      const floor = cooldownFloorForZone(args.nextZone);
      if (slice.volumeM < floor) {
        stale.push({
          position: slice.position,
          role,
          reason: `La vuelta a la calma son ${slice.volumeM} m y un main en ${args.nextZone} pide ≥${floor} m muy suaves para aclarar lactato.`,
          suggestion: `Alargar la vuelta a la calma hasta ${floor} m en Z1.`,
        });
      }
    }
  }

  return stale;
}

/** El aviso legible que se le devuelve al coach por cada parte obsoleta. */
export function staleWarning(stale: StalePart): string {
  return `PARTE AFECTADA (${stale.role}, posición ${stale.position + 1}): ${stale.reason} No la he tocado —tu trabajo no se pisa—. Propuesta: ${stale.suggestion} Dime y la cambio.`;
}
