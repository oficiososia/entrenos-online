/**
 * Compliance calculation helpers for methodology zone targets.
 *
 * Pure functions — no I/O, no Next.js/React imports, fully testable.
 * (De `@/lib/periodization/queries`, que es `server-only`, solo se importan
 * TIPOS: `import type` lo borra el compilador.)
 */

import { formatNumber } from "@/lib/format";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { duracionQueManda } from "@/lib/workouts/assignment-duration";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** Friel 8-zone system */
export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

export interface ZoneCompliance {
  zone_code: ZoneCode;
  target_pct: number;
  /**
   * % del tiempo PLANIFICADO de la semana que cae en esta zona. Es el PLAN
   * hablando de sí mismo, NO lo ejecutado: sale de `workout_assignments`, que
   * es prescripción. Se llamaba `actual_pct` y la pantalla lo etiquetaba
   * «real» — con cero actividades sincronizadas en toda la base. El nombre
   * mentía en el sitio más caro: junto a la fila `ECO REAL` de la Foto, que sí
   * se deja vacía cuando no hay nada medido.
   */
  plan_pct: number;
  /** plan_pct - target_pct */
  delta: number;
  status: "ok" | "warning" | "error";
}

export interface MicrocycleCompliance {
  microcycle_id: string;
  /**
   * Suma de los segundos de las sesiones del calendario que SE PUEDEN medir en
   * tiempo. No es —ni pretende ser— el presupuesto semanal de horas que pinta
   * la Foto (`microcycle_plan_volume.planned_duration_s`, la fila «Horas
   * planeadas»): eso es lo que el plan RESERVA por disciplina, esto es lo que
   * suman las sesiones ya colocadas. Las dos cifras difieren por construcción
   * y el panel lo dice con todas las letras.
   */
  total_planned_seconds: number;
  /** Sesiones que aportan tiempo y, por tanto, entran en los porcentajes. */
  counted_sessions: number;
  /**
   * Sesiones que NO se pueden medir en tiempo y quedan FUERA de los
   * porcentajes: su bloque se prescribe en METROS (`target_volume_meters`) y
   * no tiene `target_duration_seconds` ni duración propia en la asignación.
   * Medido sobre la base entera: 1.087 de 2.716 asignaciones (40 %), y no al
   * azar — el 100 % de la natación y el 100 % del ciclismo Z4/Z5. Callarlo
   * hacía que el panel dijera «Z4 0 %» en una semana con una sesión de umbral.
   */
  uncounted_sessions: number;
  /** Zonas de esas sesiones no contadas, en orden canónico y sin repetir. */
  uncounted_zones: ZoneCode[];
  zones: ZoneCompliance[];
  overall: "meets" | "minor_deviation" | "major_deviation" | "no_targets";
}

// ---------------------------------------------------------------------------
// DIVERGENCIA frente a la metodología — el segundo eje, y por qué hace falta
// ---------------------------------------------------------------------------

/**
 * `computeMicrocycleCompliance` responde **"¿el plan cumplió lo que el plan
 * dijo?"**, no "¿el plan siguió la metodología?". Mientras el reparto lo ponía
 * siempre la metodología, las dos preguntas eran la misma. **En cuanto el
 * entrenador sobreescribe el reparto de un bloque, dejan de serlo** — y el panel
 * seguiría diciendo "cumple al 100 %" contra los números que puso él, haciendo la
 * divergencia INVISIBLE POR CONSTRUCCIÓN (spec §4.1).
 *
 * Este es el segundo eje, y es el que permite el nivel (2) de §4: **se aplica lo
 * que él diga, siempre, y se avisa CON EL NÚMERO**. No "esto se desvía de
 * Polarizado", sino "Polarizado pide 20/70 de Z1/Z2 en base; este bloque va
 * 35/45". Nunca se rechaza.
 *
 * LA REGLA QUE HACE QUE EL AVISO NO MIENTA: solo se emite cuando el reparto lo
 * puso ÉL (`source` = `coach_block` / `coach_manual`). Si lo puso la metodología,
 * no hay nada que avisar; si es un ANDAMIO (`scaffold`, plan sin metodología) no
 * hay juez y no se emite nada — no hay contra qué cumplir. Un aviso que miente es
 * peor que ninguno.
 */
export type ZoneTargetSource = "methodology" | "coach_block" | "coach_manual" | "scaffold";

export interface ZoneTargetWithSource {
  zone_code: string;
  target_pct: number;
  /** Procedencia (microcycle_zone_targets.source). Ausente → se trata como `methodology`. */
  source?: ZoneTargetSource | null;
}

export interface ZoneDivergence {
  zone_code: ZoneCode;
  /** % que declara el reparto vigente de este microciclo/bloque. */
  plan_pct: number;
  /** % que pide la PLANTILLA de la metodología para esta fase. */
  methodology_pct: number;
  /** plan_pct − methodology_pct */
  delta: number;
}

export interface MethodologyDivergence {
  /** Zonas cuya desviación supera el umbral, de mayor a menor. */
  zones: ZoneDivergence[];
  /** Distancia total en puntos porcentuales (Σ|delta| / 2): "cuánto" se aparta, en UN número. */
  total_delta_pct: number;
  /** Frase con los NÚMEROS, lista para pintar. */
  message: string;
}

/**
 * Umbral (pp) a partir del cual una zona se nombra en el aviso. [heuristica]
 * Mismo orden de magnitud que el `ok` de `computeMicrocycleCompliance` (±5 pp),
 * para que las dos vistas no se contradigan. Recalibrable por el entrenador.
 */
const DIVERGENCE_ZONE_THRESHOLD_PCT = 5;

/**
 * Compara el reparto VIGENTE de un microciclo contra la PLANTILLA de la
 * metodología para su fase. Devuelve `null` —es decir, NO se avisa— cuando:
 *   - el reparto no lo puso el entrenador (nada que avisar), o
 *   - no hay plantilla con la que comparar (plan sin metodología → sin juez), o
 *   - la desviación no llega al umbral en ninguna zona.
 *
 * La referencia es la plantilla CRUDA de la fase, que es lo que el aviso debe
 * nombrar ("Polarizado pide…"). El reparto declarado por el coach tampoco se
 * modula por fase/distancia/limitador/modo, así que las dos caras de la
 * comparación son homogéneas.
 */
export function computeMethodologyDivergence(
  planTargets: readonly ZoneTargetWithSource[],
  methodologyTargets: readonly { zone_code: string; target_pct: number }[],
  labels: { methodologyName: string; phaseLabel: string },
  thresholdPct: number = DIVERGENCE_ZONE_THRESHOLD_PCT,
): MethodologyDivergence | null {
  const coachDeclared = planTargets.some(
    (t) => t.source === "coach_block" || t.source === "coach_manual",
  );
  if (!coachDeclared) return null;
  if (planTargets.length === 0 || methodologyTargets.length === 0) return null;

  const planMap = new Map(planTargets.map((t) => [t.zone_code, Number(t.target_pct) || 0]));
  const methMap = new Map(methodologyTargets.map((t) => [t.zone_code, Number(t.target_pct) || 0]));

  let sumAbs = 0;
  const zones: ZoneDivergence[] = [];
  for (const z of ZONE_CODES) {
    const plan_pct = planMap.get(z) ?? 0;
    const methodology_pct = methMap.get(z) ?? 0;
    const delta = Math.round((plan_pct - methodology_pct) * 10) / 10;
    sumAbs += Math.abs(delta);
    if (Math.abs(delta) >= thresholdPct) zones.push({ zone_code: z, plan_pct, methodology_pct, delta });
  }
  if (zones.length === 0) return null;
  zones.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  // `message` es prosa PARA PANTALLA, así que sus números van en castellano:
  // la coma la pone `formatNumber`, fuente única del repo. Hoy nadie pinta este
  // aviso todavía —`computeMethodologyDivergence` sólo lo llama su test—, y
  // justo por eso se localiza ahora: quien lo cablee no tiene por qué acordarse.
  const detail = zones
    .map(
      (z) =>
        `${z.zone_code} ${formatNumber(z.methodology_pct, "auto")}% → ` +
        `${formatNumber(z.plan_pct, "auto")}%`,
    )
    .join(" · ");
  return {
    zones,
    total_delta_pct: Math.round((sumAbs / 2) * 10) / 10,
    // El aviso NOMBRA y CUANTIFICA, y no pide permiso: el reparto ya se aplicó.
    message: `${labels.methodologyName} pide otro reparto en ${labels.phaseLabel}: ${detail}. Manda tu reparto — esto es solo el número de la diferencia.`,
  };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** All zone codes in canonical order (Friel 8-zone system). */
const ZONE_CODES: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

/** Workout-block shape that can appear directly or inside a session segment. */
interface BlockLike {
  target_duration_seconds: number | null;
  zones: { code: string } | null;
}

/** A single workout that may appear directly on an assignment or inside a
 *  session segment. */
interface WorkoutLike {
  workout_blocks?: BlockLike | null;
}

/** Session-like shape (workout_sessions). */
interface SessionLike {
  session_segments?: Array<{
    workouts?: WorkoutLike | null;
  }> | null;
}

/** Assignment shape — mirrors AssignmentRow from lib/periodization/queries. */
export interface AssignmentLike {
  /**
   * `workout_assignments.planned_duration_s` — la duración que el PLAN fija
   * para ESTA sesión. MANDA sobre la del catálogo: el motor la escribe cuando
   * recorta o alarga la pieza compartida (el largo que escala con la distancia
   * del objetivo, el tope de la víspera blindada), y el propio motor lo
   * documenta así — «planned_duration_s null → target_duration_seconds manda»
   * (assign-catalog-workouts.ts). Este módulo la ignoraba: en 630 de las 2.716
   * asignaciones de la base contaba una duración que el plan ya había
   * sustituido, siempre distinta.
   *
   * Solo se aplica a la asignación de UN entreno directo: en una sesión
   * compuesta cubre la sesión entera y no se puede repartir por zona sin
   * inventar, así que ahí mandan las duraciones de cada segmento.
   */
  planned_duration_s?: number | null;
  workout?: WorkoutLike | null;
  session?: SessionLike | null;
}

// ---------------------------------------------------------------------------
// Adaptador desde el dominio de periodización
// ---------------------------------------------------------------------------

/** `workout_blocks` tal y como lo espera `computeMicrocycleCompliance`. */
function toBlockLike(
  block: { target_duration_seconds: number | null; zone_code: string } | null,
): BlockLike | null {
  if (!block) return null;
  return {
    target_duration_seconds: block.target_duration_seconds,
    zones: block.zone_code ? { code: block.zone_code } : null,
  };
}

/**
 * Traduce las asignaciones de un microciclo (`AssignmentRow`, tal y como las
 * devuelve `fetchPeriodizationById`) a la entrada de
 * `computeMicrocycleCompliance`.
 *
 * Vive aquí, y no inline en la página (`app/(app)/periodization/[id]`), por dos
 * razones: `app/` es solo routing, y sobre todo porque este mapeo es donde se
 * aplica el override de calentamiento / vuelta a la calma del coach — hay que
 * poder probarlo. El panel "Cumplimiento de zonas por metodología" mide lo que
 * el atleta VA A HACER, así que los segmentos que cuentan son los EFECTIVOS
 * (`assignmentEffectiveSegments`): si el coach cambió un calentamiento de 20'
 * en Z1 por otro de 10' en Z2, el reparto tiene que reflejar el nuevo y el
 * viejo debe desaparecer del todo. Leyendo `a.session.segments` en crudo el
 * coach veía el cumplimiento de la pieza vieja.
 */
export function assignmentsToComplianceInput(
  assignments: readonly AssignmentRow[],
): AssignmentLike[] {
  return assignments.map((a) => ({
    planned_duration_s: a.planned_duration_s ?? null,
    workout: a.workout
      ? { workout_blocks: toBlockLike(a.workout.block) }
      : null,
    session: a.session
      ? {
          session_segments: assignmentEffectiveSegments(a).map((seg) => ({
            workouts: seg.workout
              ? { workout_blocks: toBlockLike(seg.workout.block) }
              : null,
          })),
        }
      : null,
  }));
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Computes zone compliance for a single microcycle.
 *
 * @param microcycleId  ID of the microcycle (echoed in result).
 * @param targets       Zone targets from microcycle_zone_targets (may be empty
 *                      — triggers `no_targets` overall).
 * @param assignments   All workout_assignments for this microcycle.
 */
export function computeMicrocycleCompliance(
  microcycleId: string,
  targets: { zone_code: string; target_pct: number }[],
  assignments: AssignmentLike[],
): MicrocycleCompliance {
  // Accumulate seconds per zone
  const secondsByZone = new Map<string, number>();
  let totalSeconds = 0;
  // Lo que NO se puede medir en tiempo, contado en vez de tirado en silencio.
  let countedSessions = 0;
  let uncountedSessions = 0;
  const uncountedZoneSet = new Set<string>();

  for (const a of assignments) {
    let secondsThisAssignment = 0;
    const zonesWithoutDuration: string[] = [];
    let hasBlock = false;

    // Case A: direct workout assignment. La duración del PLAN (si la hay)
    // sustituye a la del catálogo, que es solo el valor por defecto de una
    // pieza compartida entre atletas.
    if (a.workout?.workout_blocks) {
      hasBlock = true;
      const b = a.workout.workout_blocks;
      // La regla («la del plan manda») vive en `lib/workouts/assignment-duration.ts`
      // desde 2026-08-30: la escribía SOLO este módulo y las otras catorce
      // superficies que miden una asignación sumaban la del catálogo.
      const dur = duracionQueManda(a.planned_duration_s, b.target_duration_seconds);
      const code = b.zones?.code ?? null;
      if (code && dur > 0) {
        secondsByZone.set(code, (secondsByZone.get(code) ?? 0) + dur);
        secondsThisAssignment += dur;
      } else if (code) {
        zonesWithoutDuration.push(code);
      }
    }

    // Case B: session with segments
    if (a.session?.session_segments) {
      for (const seg of a.session.session_segments) {
        const b = seg.workouts?.workout_blocks;
        if (!b) continue;
        hasBlock = true;
        const dur = b.target_duration_seconds ?? 0;
        const code = b.zones?.code ?? null;
        if (code && dur > 0) {
          secondsByZone.set(code, (secondsByZone.get(code) ?? 0) + dur);
          secondsThisAssignment += dur;
        } else if (code) {
          zonesWithoutDuration.push(code);
        }
      }
    }

    totalSeconds += secondsThisAssignment;
    if (secondsThisAssignment > 0) {
      countedSessions += 1;
    } else if (hasBlock) {
      // Aporta CERO segundos: queda entera fuera de los porcentajes. Se cuenta
      // y se nombra su zona, que es justo la información que faltaba (las que
      // se caen son las de intensidad y las de nado, no una muestra al azar).
      uncountedSessions += 1;
      for (const code of zonesWithoutDuration) uncountedZoneSet.add(code);
    }
  }

  const uncountedZones = ZONE_CODES.filter((z) => uncountedZoneSet.has(z));

  // No targets → early return
  if (targets.length === 0) {
    return {
      microcycle_id: microcycleId,
      total_planned_seconds: totalSeconds,
      counted_sessions: countedSessions,
      uncounted_sessions: uncountedSessions,
      uncounted_zones: uncountedZones,
      zones: ZONE_CODES.map((z) => ({
        zone_code: z,
        target_pct: 0,
        plan_pct: totalSeconds > 0
          ? Math.round(((secondsByZone.get(z) ?? 0) / totalSeconds) * 1000) / 10
          : 0,
        delta: 0,
        status: "ok" as const,
      })),
      overall: "no_targets",
    };
  }

  // Build target map (keyed by zone code)
  const targetMap = new Map<string, number>(
    targets.map((t) => [t.zone_code, t.target_pct]),
  );

  // Compute per-zone compliance
  const zones: ZoneCompliance[] = ZONE_CODES.map((z) => {
    const target_pct = targetMap.get(z) ?? 0;
    const plan_pct =
      totalSeconds > 0
        ? Math.round(((secondsByZone.get(z) ?? 0) / totalSeconds) * 1000) / 10
        : 0;
    const delta = Math.round((plan_pct - target_pct) * 10) / 10;
    const absDelta = Math.abs(delta);
    const status: ZoneCompliance["status"] =
      absDelta <= 5 ? "ok" : absDelta <= 10 ? "warning" : "error";
    return { zone_code: z, target_pct, plan_pct, delta, status };
  });

  // Compute overall
  const errorCount = zones.filter((z) => z.status === "error").length;
  const warningCount = zones.filter((z) => z.status === "warning").length;

  let overall: MicrocycleCompliance["overall"];
  if (errorCount > 0 || warningCount > 2) {
    overall = "major_deviation";
  } else if (warningCount > 0) {
    overall = "minor_deviation";
  } else {
    overall = "meets";
  }

  return {
    microcycle_id: microcycleId,
    total_planned_seconds: totalSeconds,
    counted_sessions: countedSessions,
    uncounted_sessions: uncountedSessions,
    uncounted_zones: uncountedZones,
    zones,
    overall,
  };
}
