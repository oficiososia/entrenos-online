/**
 * Puente PURO entre un `AssignmentRow` del dominio de periodización y la fuente
 * única `lib/workouts/effective-segments.ts`.
 *
 * Todo el que quiera saber "¿qué va a hacer REALMENTE el atleta en esta
 * asignación?" tiene que pasar por aquí en vez de leer `assignment.session
 * .segments` en crudo: si el coach sustituyó el calentamiento y/o la vuelta a
 * la calma (`override_warmup_session_id` / `override_cooldown_session_id`), los
 * segmentos de la sesión de catálogo YA NO son el plan. El override SUSTITUYE,
 * nunca añade (ver el contrato en `effective-segments.ts`).
 *
 * RAMPA GARANTIZADA (fase 0 del arco de calentamientos): este es el punto de
 * RENDER/ANÁLISIS del plan del coach (tarjeta, calendario, sheet de detalle,
 * cumplimiento, TID). Aquí SÍ tenemos la estructura de cada segmento
 * (`workout.structure`) y la zona declarada del main (`workout.block.zone_code`),
 * así que activamos la rampa: `effectiveSegments` recibe `ramp` y AÑADE —de
 * forma determinista, aditiva e idempotente— el puente hacia la zona del main
 * (Z4+), el piso Z1 y la bajada del cooldown (Z5+) que falten. El EXPORT
 * (TP/.zwo, `lib/export/export-queries.ts`) NO pasa por aquí y NO activa la
 * rampa: sus segmentos van "pelados" (sin structure) por el camino rápido, sin
 * regresión.
 *
 * La rampa es DETERMINISTA: el mismo bloque (misma estructura, misma zona del
 * main) produce EXACTAMENTE el mismo puente cada semana. No introduce variación
 * ni aleatoriedad → la consistencia semanal de la doctrina del coach se
 * respeta.
 *
 * Cuidado (mismo gotcha que `zwo-assignment.ts`): este módulo NO lleva
 * `"use client"` / `"use server"`. De `@/lib/periodization/queries` (que es
 * `server-only`) toma SOLO tipos con `import type`, que el compilador borra —
 * así lo pueden usar por igual las páginas de servidor y los componentes de
 * cliente (tarjeta del calendario, sheet de detalle) sin arrastrar nada de
 * servidor al bundle.
 *
 * Los datos ya llegan: `fetchPeriodizationById` resuelve
 * `override_warmup_session` / `override_cooldown_session` con sus
 * `session_segments`; no hace falta tocar ninguna consulta.
 */

import { effectiveSegments } from "@/lib/workouts/effective-segments";
import { AUTO_RAMP_SOURCE } from "@/lib/workouts/warmup-ramp";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { sessionZoneSplit } from "@/lib/workouts/session-zone-split";
import type {
  AssignmentRow,
  SessionSegmentSummary,
  SessionSummary,
} from "@/lib/periodization/queries";

/**
 * Lo mínimo que necesitamos de una asignación para resolver sus segmentos: la
 * sesión y las dos piezas de override. Un `Pick` (y no `AssignmentRow` entero)
 * para que valga igual con la fila completa que con una vista parcial.
 */
export type AssignmentWithSegments = Pick<
  AssignmentRow,
  "session" | "override_warmup_session" | "override_cooldown_session"
>;

/**
 * Proyecta al nivel superior del segmento la `structure` que la rampa lee
 * (`RampSegmentLike.structure`), para que pueda razonar zonas:
 *
 *  1. Si `workout.structure` valida contra el schema (jsonb crudo `unknown` →
 *     `WorkoutStructure`), esa es la verdad paso-a-paso: se expone tal cual.
 *  2. Si NO hay estructura parseada pero el bloque declara una zona
 *     (`workout.block.zone_code`), sintetizamos una estructura mono-zona con esa
 *     zona. CLAVE para el render del plan de catálogo: la inmensa mayoría de los
 *     segmentos del catálogo NO están parseados a `structure`, pero SÍ traen su
 *     zona declarada. Sin este fallback la rampa sería ciega a esas piezas y
 *     metería un piso Z1 sobre un calentamiento que YA es Z1, o un puente sobre
 *     una activación que YA llega a Z3 — falsos positivos. Con la zona declarada
 *     el detector acierta: un warmup declarado Z1 cuenta como "suave" (no piso),
 *     uno declarado Z3 cuenta como "toca el puente" (no puente duplicado).
 *  3. Si no hay ni estructura ni zona declarable → `structure: null` (opaco a la
 *     rampa: se respeta intacto; no bloquea la inserción de puente/piso/bajada,
 *     que se emiten como segmentos nuevos si la zona del main lo pide).
 */
function withStructure(seg: SessionSegmentSummary): SessionSegmentSummary {
  // Evita re-crear el objeto si ya trae la structure resuelta (idempotencia de
  // una segunda pasada, p. ej. si el llamante re-inyecta segmentos efectivos).
  if (seg.structure !== undefined) return seg;

  const raw = seg.workout?.structure ?? null;
  if (isValidStructure(raw)) return { ...seg, structure: raw };

  // Fallback: estructura mono-zona desde la zona declarada del bloque.
  const zone = seg.workout?.block?.zone_code ?? null;
  const structure: WorkoutStructure | null = zone
    ? { version: 1, steps: [{ type: "interval", target: { zone } }] }
    : null;
  return { ...seg, structure };
}

/**
 * Zona del main a efectos de la rampa: la DECLARADA del bloque del main
 * (`workout.block.zone_code`), prioritaria por doctrina sobre la leída de la
 * estructura. Si hay varios `main` (sesión compuesta), gana el de zona más
 * alta — la rampa debe puentear hacia lo más duro que viene. `null` si no hay
 * ningún main con zona declarada (la rampa caerá entonces a la zona leída de la
 * estructura, o no hará nada).
 */
function declaredMainZone(segments: readonly SessionSegmentSummary[]): string | null {
  let best: string | null = null;
  let bestN = -1;
  for (const seg of segments) {
    if (seg.segment_kind !== "main") continue;
    const zone = seg.workout?.block?.zone_code ?? null;
    if (!zone) continue;
    const nums = zone.match(/\d+/g);
    const n = nums ? Math.max(...nums.map(Number)) : -1;
    if (n > bestN) {
      bestN = n;
      best = zone;
    }
  }
  return best;
}

let syntheticCounter = 0;

/**
 * Normaliza un segmento SINTÉTICO de la rampa (`source === AUTO_RAMP_SOURCE`) a
 * un `SessionSegmentSummary` limpio para el render/análisis. El clonado de la
 * rampa (`makeSynthetic`) copia la plantilla vecina entera, así que arrastraría
 * el `workout`/`id`/`custom_description` de OTRO segmento — engañoso al pintar y
 * al contabilizar carga por bloque. Aquí lo dejamos honesto:
 *  - `workout: null` (es un tramo auto, no un workout de catálogo),
 *  - `id` propio y único (para keys de React sin colisión),
 *  - `custom_description` que rotula el tramo,
 *  - `duration_seconds`/`volume_meters` derivados de la DOSIS de su estructura,
 *    para que la carga semanal y el TID lo cuenten (su zona vive en `structure`,
 *    que `zoneDurationsOf` ya sabe leer cuando no hay `workout`).
 */
function normalizeSynthetic(seg: SessionSegmentSummary): SessionSegmentSummary {
  const structure = seg.structure ?? null;
  const { durationSeconds, volumeMeters } = doseOfStructure(structure);
  return {
    id: `auto-ramp-${seg.segment_kind}-${syntheticCounter++}`,
    position: seg.position,
    segment_kind: seg.segment_kind,
    workout: null,
    custom_description: labelForSynthetic(seg.segment_kind, structure),
    duration_seconds: durationSeconds,
    volume_meters: volumeMeters,
    notes: null,
    structure,
    source: AUTO_RAMP_SOURCE,
  };
}

/** Zonas (en orden) que toca una estructura de rampa, como texto "Z3 → Z4". */
function zonesLabel(structure: WorkoutStructure | null): string | null {
  if (!structure) return null;
  const zones: string[] = [];
  for (const step of structure.steps) {
    const z = step.type === "interval" ? step.target?.zone : null;
    if (z && !zones.includes(z)) zones.push(z);
  }
  return zones.length > 0 ? zones.join(" → ") : null;
}

/**
 * Rótulo humano del tramo sintético según el rol, con la zona destino cuando se
 * puede leer (el segmento sintético no tiene bloque, así que el badge de zona no
 * aparece: el rótulo lleva la zona para que el coach VEA el puente a su zona).
 */
function labelForSynthetic(kind: string, structure: WorkoutStructure | null): string {
  const zones = zonesLabel(structure);
  if (kind === "cooldown") {
    return zones ? `Bajada progresiva ${zones} (automática)` : "Bajada progresiva (automática)";
  }
  // warmup: distinguir piso (solo Z1) de puente (llega a Z3+).
  const isFloor = structure?.steps.every(
    (s) => s.type === "interval" && s.target?.zone === "Z1",
  );
  if (isFloor) return "Piso de calentamiento Z1 (automático)";
  return zones ? `Puente de activación ${zones} (automático)` : "Puente de activación (automático)";
}

/**
 * Dosis total de una estructura de rampa, separada por unidad: la natación va en
 * metros (`distance_m`), bici/carrera en segundos (`duration_s`). `sessionZoneSplit`
 * detecta la unidad dominante de la propia estructura, así que basta con mirar la
 * `unit` que devuelve.
 */
function doseOfStructure(structure: WorkoutStructure | null): {
  durationSeconds: number | null;
  volumeMeters: number | null;
} {
  if (!structure) return { durationSeconds: null, volumeMeters: null };
  const split = sessionZoneSplit(structure);
  if (split.total <= 0) return { durationSeconds: null, volumeMeters: null };
  if (split.unit === "distance_m") {
    return { durationSeconds: null, volumeMeters: split.total };
  }
  return { durationSeconds: split.total, volumeMeters: null };
}

/**
 * Segmentos EFECTIVOS de la asignación, en orden y con `position` renumerada.
 *
 * - Sin sesión (workout suelto o entrenamiento libre) → `[]`, para que el
 *   llamante pueda iterar sin ramificar.
 * - Sin overrides ni rampa aplicable → los segmentos de la sesión ordenados por
 *   `position`.
 * - Con override → el calentamiento / la vuelta a la calma del coach en lugar
 *   de los de catálogo.
 * - RAMPA: si el main es Z4+ (o Z5+ para la bajada) y falta el puente/piso/
 *   bajada, se AÑADEN segmentos sintéticos `auto-ramp` (determinista, aditivo,
 *   idempotente). Un main Z2 sale IDÉNTICO a antes.
 */
export function assignmentEffectiveSegments(
  assignment: AssignmentWithSegments,
): SessionSegmentSummary[] {
  const session = assignment.session;
  if (!session) return [];

  // Proyecta la structure parseada a cada segmento base (lo que la rampa lee).
  const base = session.segments.map(withStructure);
  const overrideWarmup =
    assignment.override_warmup_session?.segments.map(withStructure) ?? null;
  const overrideCooldown =
    assignment.override_cooldown_session?.segments.map(withStructure) ?? null;

  const mainZone = declaredMainZone(base);
  const discipline = session.discipline.code || null;

  const eff = effectiveSegments({
    base,
    overrideWarmup,
    overrideCooldown,
    ramp: { mainZone, discipline },
  });

  // Deja honestos los segmentos sintéticos de la rampa (los reales pasan tal
  // cual); los reales conservan su `structure` proyectada, inofensiva.
  return eff.map((seg) =>
    seg.source === AUTO_RAMP_SOURCE ? normalizeSynthetic(seg) : seg,
  );
}

/* Re-export para tests/consumidores que quieran ordenar por sesión. */
export type { SessionSummary };
