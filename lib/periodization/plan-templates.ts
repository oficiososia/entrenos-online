/**
 * plan-templates.ts — lógica PURA de PLANTILLAS de periodización (L1 de
 * docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md): el
 * "esqueleto" del entrenador SIN atleta y con tiempo RELATIVO (bloques en
 * semanas + semana tipo), persistido en las tablas paralelas
 * `plan_templates` / `template_blocks` / `template_week_pattern`
 * (migración 20260803120000 — el porqué de tablas paralelas está en
 * auditoria-plantillas-ui.md §0: `periodizations.athlete_id` NOT NULL y RLS
 * encadenada a `athletes.coach_id` impiden una periodización sin atleta).
 *
 * Mismo patrón que lib/periodization/clone-periodization.ts y
 * duplicate-week.ts: módulo PLANO (sin "use client" ni "server-only"),
 * importable desde el test (vitest, sin Supabase) y desde las server actions
 * que sí tocan BD. Aquí NO hay IDs de BD ni efectos: entra estructura, sale
 * estructura.
 *
 * DOS CONVERSIONES (inversas entre sí):
 *
 *  - `planToTemplate` (absoluto → relativo): de un plan real (mesociclos con
 *    fase/fechas/patrón/modo + patrón semanal) a la representación RELATIVA
 *    de plantilla. Las `weeks` de cada bloque se DERIVAN de las fechas
 *    (redondeo al múltiplo de semana más cercano, mínimo 1): los planes
 *    generados son múltiplos exactos de 7 días salvo el primer bloque (que
 *    absorbe los días sueltos de la rejilla, ver buildAnchoredDefaultMacro) y
 *    la rejilla manual de creación produce frontera compartida (+1 día) — el
 *    redondeo idealiza ambos casos a semanas completas, que es lo que una
 *    plantilla significa.
 *
 *  - `templateToPlanDraft` (relativo → absoluto): ventanas de fecha CONTIGUAS
 *    (`next.start = prev.end + 1`, exactamente como emite
 *    buildAnchoredDefaultMacro y asume mesocycle-structure.ts invariante 5)
 *    de `weeks·7` días cada una, con DOS anclajes:
 *      · `{ kind: "start" }`     — el plan EMPIEZA en la fecha dada (el
 *        primer bloque arranca ahí), como el `startMonday` de
 *        buildDefaultMacro.
 *      · `{ kind: "event_end" }` — el ÚLTIMO bloque TERMINA exactamente en la
 *        fecha dada (el taper acaba el día del evento A): la regla de oro de
 *        buildAnchoredDefaultMacro ("la preparación TERMINA en el taper el
 *        día de la carrera"), aquí alineando la rejilla HACIA ATRÁS desde el
 *        ancla. Igual que allí, NO se ajusta el inicio a lunes: los
 *        microciclos ya se alinean solos a lunes ISO aguas abajo
 *        (enumerateWeekStarts), y mover el ancla rompería la fecha real del
 *        evento.
 *
 * ---------------------------------------------------------------------------
 * CONTRATO PARA EL AGENTE DE ACTIONS/UI (deliberadamente NO implementado aquí):
 *
 *  GUARDAR PLAN COMO PLANTILLA
 *   1. Lee el plan: `fetchPeriodizationById` da los mesos con `phase.code`,
 *      pero su proyección NO incluye loading_pattern/objective/limiter —
 *      pídelos como hace clone-periodization-actions.ts (select explícito de
 *      "phase_id, start_date, end_date, order_index, loading_pattern,
 *      coach_block_mode, coach_block_objective, coach_limiter_discipline") y
 *      mapea phase_id→code con el catálogo `training_phases`. El patrón
 *      semanal sale de `periodization_day_preferences` (select crudo
 *      discipline_id/slot_kind/day_of_week).
 *   2. `planToTemplate(...)` → `PlanTemplateSpec` (relativo) o error tipado.
 *   3. Valida con `planTemplateCreateSchema` (lib/schemas/plan-templates.ts)
 *      y persiste en TRES inserts: `plan_templates` (owner_user_id =
 *      auth.uid()) → `template_blocks` (phase_code→phase_id con el MISMO mapa
 *      code→id que ya construye createPeriodization) → `template_week_pattern`.
 *
 *  INSTANCIAR PLANTILLA → PLAN
 *   `templateToPlanDraft(template, { athleteId, anchor })` → borrador ABSOLUTO.
 *   · Camino A (recomendado): `createPeriodization({ athlete_id, name,
 *     start_date, end_date, notes, methodology_id, mesocycles:
 *     draft.mesocycles, event_distance: draft.event_distance, event_sport:
 *     null })` — el zod descarta las claves extra de `DraftMesocycle` y el
 *     seed de zonas/objetivos corre solo; DESPUÉS, un UPDATE por
 *     `order_index` aplica los extras (loading_pattern, coach_block_mode,
 *     coach_block_objective, coach_limiter_discipline), que
 *     mesocyclePlanSchema no transporta. Acepta las 6 fases del catálogo,
 *     `mantenimiento` incluida (el enum `phaseCode` de lib/schemas.ts se
 *     amplió; ya no hay bloque que obligue al camino B).
 *   · Camino B: INSERT directo de periodizations + mesocycles + microcycles
 *     al estilo clone-periodization-actions.ts (habla phase_id, sin límite de
 *     enum; los microciclos son uno por semana ISO que interseca cada meso,
 *     enumerateWeekStarts).
 *   · En AMBOS caminos: siembra `draft.day_preferences` en
 *     `periodization_day_preferences` (añadiendo el periodization_id nuevo) y
 *     deja que el reseed de horas/zona corra para el atleta DESTINO
 *     (seedPlanVolumeCore / seedMicrocycleZoneTargets). Los targets numéricos
 *     (weekly_hours_target, target_tss) NUNCA viajan en la plantilla — mismo
 *     criterio documentado en clone-periodization.ts ("QUÉ NO SE CLONA").
 * ---------------------------------------------------------------------------
 */

// TYPE-ONLY (se borra al compilar; mismo truco documentado en lib/schemas.ts):
// solo alimenta el guard de deriva de TEMPLATE_EVENT_TYPES respecto al
// vocabulario canónico de distancia (athlete_goal_events.distance).
import type { GoalDistance } from "./goal-events-queries";

import {
  MAX_QUALITY_PINS_PER_DISCIPLINE,
  SLOT_KINDS,
  type DayPreferenceRow,
  type SlotKind,
} from "./day-preferences";
import { shiftIso } from "./mesocycle-structure";
import { daysBetween, formatDate, parseDate } from "./utils";

/* -------------------------------------------------------------------------- */
/* Dominios y topes (fuente única — los consume lib/schemas/plan-templates.ts) */
/* -------------------------------------------------------------------------- */

/**
 * `training_phases.code` completos del catálogo (20260524190000 sembró
 * base/especifico/pico/descarga/transicion; 20260617155322 añadió
 * mantenimiento). Un plan real puede llevar un bloque de mantenimiento
 * (offseason del motor D4.3) y "guardar como plantilla" no debe rechazarlo.
 *
 * MISMO DOMINIO que el `phaseCode` de lib/schemas.ts (los 6 del catálogo): el
 * enum del alta se amplió con `mantenimiento`, así que plantilla e
 * instanciación por el camino A hablan ya el mismo idioma. Lo que NO cubre las
 * 6 es `PHASE_CODES` (lib/periodization/utils.ts, 5): ése es el menú curado
 * del desplegable de autoría manual, no un contrato.
 */
export const TEMPLATE_PHASE_CODES = [
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
  "mantenimiento",
] as const;
export type TemplatePhaseCode = (typeof TEMPLATE_PHASE_CODES)[number];

/** Mismo dominio que el CHECK de `mesocycles.loading_pattern` (4+1|3+1|2+1|1+1|custom). */
export const TEMPLATE_LOADING_PATTERNS = ["4+1", "3+1", "2+1", "1+1", "custom"] as const;
export type TemplateLoadingPattern = (typeof TEMPLATE_LOADING_PATTERNS)[number];

/** Copia local de los modos de bloque para tuplas as-const (fuente: block-modes.ts) — mismo criterio que mesocycle-structure.ts. */
export const TEMPLATE_BLOCK_MODES = ["base", "calidad", "descarga", "afinamiento"] as const;
export type TemplateBlockMode = (typeof TEMPLATE_BLOCK_MODES)[number];

/** Mismo dominio que el CHECK de `mesocycles.coach_limiter_discipline`. */
export const TEMPLATE_LIMITER_DISCIPLINES = ["natacion", "ciclismo", "carrera"] as const;
export type TemplateLimiterDiscipline = (typeof TEMPLATE_LIMITER_DISCIPLINES)[number];

/**
 * Vocabulario de distancia de `plan_templates.target_event_type` = el de
 * `athlete_goal_events.distance` (GoalDistance) — el que consumen
 * distanceToBand/taperWeeksForEvent — NO el legado `periodizations.event_type`.
 * El `satisfies` impide que esta lista se desvíe del tipo canónico.
 */
export const TEMPLATE_EVENT_TYPES = [
  "sprint",
  "olympic",
  "70.3",
  "ironman",
  "half_marathon",
  "marathon",
  "5k",
  "10k",
  "ultra",
  "custom",
] as const satisfies readonly GoalDistance[];
export type TemplateEventType = (typeof TEMPLATE_EVENT_TYPES)[number];

/** Techo de bloques por plantilla (un plan real ronda 3-6; 12 deja holgura sin abrir la puerta a basura). */
export const MAX_TEMPLATE_BLOCKS = 12;

/** Techo de semanas por bloque — hermano de MAX_INSERT_WEEKS (mesocycle-structure.ts): medio año; más es otro plan. */
export const MAX_TEMPLATE_BLOCK_WEEKS = 26;

/** Tope del nombre de plantilla (CHECK de BD `char_length(name) between 1 and 80`). */
export const TEMPLATE_NAME_MAX = 80;

/** Tope del objetivo de bloque — espejo del CHECK de `mesocycles.coach_block_objective` (<=500). */
export const TEMPLATE_OBJECTIVE_MAX = 500;

/* -------------------------------------------------------------------------- */
/* Tipos de la representación RELATIVA                                        */
/* -------------------------------------------------------------------------- */

/** Bloque relativo de la plantilla (fila de `template_blocks` sin IDs). */
export interface TemplateBlockSpec {
  /** Posición canónica 0-based (espejo de mesocycles.order_index). */
  position: number;
  phase_code: TemplatePhaseCode;
  /** Duración RELATIVA en semanas (1..MAX_TEMPLATE_BLOCK_WEEKS). */
  weeks: number;
  loading_pattern: TemplateLoadingPattern | null;
  coach_block_mode: TemplateBlockMode | null;
  coach_block_objective: string | null;
  coach_limiter_discipline: TemplateLimiterDiscipline | null;
}

/** Pin de la semana tipo (fila de `template_week_pattern` sin IDs). */
export interface TemplateWeekPatternSpec {
  discipline_id: number;
  slot_kind: SlotKind;
  /** 1=lunes..7=domingo (mismo convenio que athletes.available_days). */
  day_of_week: number;
}

/** Plantilla completa en forma relativa (lo que se persiste / se instancia). */
export interface PlanTemplateSpec {
  /** Recortado a TEMPLATE_NAME_MAX; el mínimo (1 char) lo impone el zod al guardar. */
  name: string;
  notes: string | null;
  methodology_id: string | null;
  target_event_type: TemplateEventType | null;
  blocks: TemplateBlockSpec[];
  week_pattern: TemplateWeekPatternSpec[];
}

/* -------------------------------------------------------------------------- */
/* Errores tipados (mismo patrón que StructureFailure en mesocycle-structure) */
/* -------------------------------------------------------------------------- */

export type PlanTemplateFailureReason =
  | "empty_plan"
  | "invalid_window"
  | "unknown_phase"
  | "weeks_out_of_range"
  | "too_many_blocks"
  | "empty_template"
  | "invalid_weeks"
  | "invalid_anchor"
  | "invalid_athlete";

export interface PlanTemplateFailure {
  ok: false;
  reason: PlanTemplateFailureReason;
  /** Mensaje honesto en castellano, listo para el toast. */
  message: string;
}

const FAILURE_MESSAGES: Record<PlanTemplateFailureReason, string> = {
  empty_plan: "El plan no tiene mesociclos: no hay estructura que guardar como plantilla.",
  invalid_window: "Un mesociclo tiene fechas incoherentes (fin anterior al inicio).",
  unknown_phase: "Fase desconocida.",
  weeks_out_of_range: `Un bloque supera el máximo de ${MAX_TEMPLATE_BLOCK_WEEKS} semanas por bloque.`,
  too_many_blocks: `Una plantilla admite como máximo ${MAX_TEMPLATE_BLOCKS} bloques.`,
  empty_template: "La plantilla no tiene bloques: no hay nada que instanciar.",
  invalid_weeks: `Las semanas de cada bloque deben ser un entero entre 1 y ${MAX_TEMPLATE_BLOCK_WEEKS}.`,
  invalid_anchor: "Fecha de anclaje no válida (formato YYYY-MM-DD).",
  invalid_athlete: "Selecciona un atleta de destino.",
};

function failure(reason: PlanTemplateFailureReason, detail?: string): PlanTemplateFailure {
  const base = FAILURE_MESSAGES[reason];
  return { ok: false, reason, message: detail ? `${base} ${detail}` : base };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;

/** Fecha ISO real: formato correcto Y sin rollover (rechaza 2026-02-30). */
function isValidIsoDate(iso: string): boolean {
  return ISO_DATE_RE.test(iso) && formatDate(parseDate(iso)) === iso;
}

/** Valor dentro del dominio → tal cual; fuera (dato legado/corrupto) → null.
 * Defensivo, mismo criterio que toPinnedDays (day-preferences.ts): los CHECKs
 * de BD ya garantizan el dominio; un escalar de intención inesperado degrada a
 * "sin declarar" en vez de tumbar la conversión entera. */
function coerceDomain<T extends string>(
  value: string | null | undefined,
  domain: readonly T[],
): T | null {
  return value != null && (domain as readonly string[]).includes(value) ? (value as T) : null;
}

/** Recorta el objetivo libre al tope del CHECK de BD (defensivo). */
function coerceObjective(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  return trimmed.length > TEMPLATE_OBJECTIVE_MAX ? trimmed.slice(0, TEMPLATE_OBJECTIVE_MAX) : trimmed;
}

/**
 * Sanea el patrón semanal (modelo MULTI-CALIDAD, el de day-preferences.ts):
 * filas con disciplina/slot/día fuera de dominio se DESCARTAN (defensivo, no
 * debería pasar con los CHECKs de la tabla — mismo criterio y misma
 * justificación que toPinnedDays). La LARGA es única por disciplina (la
 * primera fila gana); la CALIDAD admite varios días por disciplina — se
 * deduplica el MISMO día repetido y se recorta a
 * MAX_QUALITY_PINS_PER_DISCIPLINE conservando el orden de aparición (los
 * UNIQUEs de BD ya impiden los duplicados; esto solo defiende de inputs en
 * memoria). Orden final determinista (disciplina, slot, día) para que ningún
 * consumidor dependa del orden de llegada de PostgREST.
 */
function sanitizeWeekPattern(
  rows: readonly DayPreferenceRow[] | undefined,
): TemplateWeekPatternSpec[] {
  const seenLarga = new Set<number>();
  const seenQualityDay = new Set<string>();
  const qualityCount = new Map<number, number>();
  const out: TemplateWeekPatternSpec[] = [];
  for (const r of rows ?? []) {
    if (!Number.isInteger(r.discipline_id) || r.discipline_id <= 0) continue;
    if (!(SLOT_KINDS as readonly string[]).includes(r.slot_kind)) continue;
    if (!Number.isInteger(r.day_of_week) || r.day_of_week < 1 || r.day_of_week > 7) continue;
    if (r.slot_kind === "larga") {
      if (seenLarga.has(r.discipline_id)) continue;
      seenLarga.add(r.discipline_id);
    } else {
      const dayKey = `${r.discipline_id}|${r.day_of_week}`;
      if (seenQualityDay.has(dayKey)) continue;
      const count = qualityCount.get(r.discipline_id) ?? 0;
      if (count >= MAX_QUALITY_PINS_PER_DISCIPLINE) continue;
      seenQualityDay.add(dayKey);
      qualityCount.set(r.discipline_id, count + 1);
    }
    out.push({
      discipline_id: r.discipline_id,
      slot_kind: r.slot_kind as SlotKind,
      day_of_week: r.day_of_week,
    });
  }
  out.sort(
    (a, b) =>
      a.discipline_id - b.discipline_id ||
      a.slot_kind.localeCompare(b.slot_kind) ||
      a.day_of_week - b.day_of_week,
  );
  return out;
}

/** Total de semanas de una plantilla (para listados: "IM base — 24 semanas"). */
export function templateTotalWeeks(blocks: readonly { weeks: number }[]): number {
  return blocks.reduce((sum, b) => sum + (Number.isFinite(b.weeks) ? b.weeks : 0), 0);
}

/* -------------------------------------------------------------------------- */
/* planToTemplate — plan real (absoluto) → plantilla (relativa)               */
/* -------------------------------------------------------------------------- */

/**
 * Proyección mínima de un mesociclo del plan ORIGEN. `phase_code` es el
 * código del catálogo (`MesocycleRow.phase.code` de queries.ts, o el mapeo
 * phase_id→code que la action haga con `training_phases` — el mismo mapa que
 * createPeriodization construye en sentido contrario). Los escalares de
 * intención son opcionales porque `fetchPeriodizationById` no los proyecta
 * todos (ver contrato en el docblock del módulo).
 */
export interface SourceMesoForTemplate {
  phase_code: string;
  /** `YYYY-MM-DD` */
  start_date: string;
  /** `YYYY-MM-DD` */
  end_date: string;
  order_index: number;
  loading_pattern?: string | null;
  coach_block_mode?: string | null;
  coach_block_objective?: string | null;
  coach_limiter_discipline?: string | null;
}

/** Plan real listo para convertirse en plantilla. */
export interface PlanForTemplate {
  name: string;
  notes?: string | null;
  methodology_id?: string | null;
  /**
   * Distancia del evento A del plan (`CoachGoalEvent.distance`, vocabulario
   * GoalDistance) si el caller la conoce — se convierte en
   * `target_event_type` de la plantilla. Fuera de vocabulario → null.
   */
  target_event_distance?: string | null;
  mesocycles: readonly SourceMesoForTemplate[];
  day_preferences?: readonly DayPreferenceRow[];
}

export type PlanToTemplateResult =
  | { ok: true; template: PlanTemplateSpec }
  | PlanTemplateFailure;

/**
 * Convierte un plan real en su representación de PLANTILLA relativa.
 *
 * - Orden canónico de bloques = el VISUAL del plan (por start_date, con
 *   order_index de desempate) — mismo criterio que sortByVisualOrder en
 *   mesocycle-structure.ts (order_index no es único ni fiable en BD).
 * - `weeks` = round(días_inclusivos / 7), mínimo 1: idealiza a semanas
 *   completas tanto el primer bloque con días absorbidos
 *   (buildAnchoredDefaultMacro) como la frontera compartida de la rejilla
 *   manual (+1 día).
 * - Errores tipados y honestos: plan vacío, fechas incoherentes, fase fuera
 *   de catálogo, bloque de más de MAX_TEMPLATE_BLOCK_WEEKS semanas, más de
 *   MAX_TEMPLATE_BLOCKS bloques.
 */
export function planToTemplate(plan: PlanForTemplate): PlanToTemplateResult {
  if (plan.mesocycles.length === 0) return failure("empty_plan");
  if (plan.mesocycles.length > MAX_TEMPLATE_BLOCKS) {
    return failure("too_many_blocks", `(el plan tiene ${plan.mesocycles.length} mesociclos)`);
  }

  const sorted = [...plan.mesocycles].sort(
    (a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index,
  );

  const blocks: TemplateBlockSpec[] = [];
  for (const [idx, m] of sorted.entries()) {
    if (
      !isValidIsoDate(m.start_date) ||
      !isValidIsoDate(m.end_date) ||
      m.end_date < m.start_date
    ) {
      return failure("invalid_window", `(bloque ${idx + 1}: ${m.start_date} → ${m.end_date})`);
    }
    const phase = coerceDomain(m.phase_code, TEMPLATE_PHASE_CODES);
    if (phase === null) {
      return failure("unknown_phase", `(«${m.phase_code}», bloque ${idx + 1})`);
    }
    const durationDays = daysBetween(parseDate(m.start_date), parseDate(m.end_date));
    const weeks = Math.max(1, Math.round(durationDays / 7));
    if (weeks > MAX_TEMPLATE_BLOCK_WEEKS) {
      return failure("weeks_out_of_range", `(bloque ${idx + 1}: ${weeks} semanas)`);
    }
    blocks.push({
      position: idx,
      phase_code: phase,
      weeks,
      loading_pattern: coerceDomain(m.loading_pattern, TEMPLATE_LOADING_PATTERNS),
      coach_block_mode: coerceDomain(m.coach_block_mode, TEMPLATE_BLOCK_MODES),
      coach_block_objective: coerceObjective(m.coach_block_objective),
      coach_limiter_discipline: coerceDomain(
        m.coach_limiter_discipline,
        TEMPLATE_LIMITER_DISCIPLINES,
      ),
    });
  }

  return {
    ok: true,
    template: {
      // El mínimo de 1 char lo impone planTemplateCreateSchema al guardar; aquí
      // solo se garantiza el TOPE (contrato documentado en PlanTemplateSpec).
      name: plan.name.trim().slice(0, TEMPLATE_NAME_MAX),
      notes: plan.notes?.trim() ? plan.notes.trim() : null,
      methodology_id: plan.methodology_id ?? null,
      target_event_type: coerceDomain(plan.target_event_distance, TEMPLATE_EVENT_TYPES),
      blocks,
      week_pattern: sanitizeWeekPattern(plan.day_preferences),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* templateToPlanDraft — plantilla (relativa) → borrador de plan (absoluto)   */
/* -------------------------------------------------------------------------- */

/**
 * Anclaje del borrador:
 *  - `start`: el primer bloque ARRANCA en `date` (el plan empieza cuando dice
 *    el entrenador).
 *  - `event_end`: el último bloque TERMINA exactamente en `date` (día del
 *    evento A) — el taper acaba en el evento, y el inicio se deriva hacia
 *    atrás (total_semanas·7 − 1 días antes).
 */
export type TemplateAnchor =
  | { kind: "start"; date: string }
  | { kind: "event_end"; date: string };

/**
 * Bloque de plantilla aceptado como entrada del borrador. `position` es
 * opcional: las filas de BD la traen; un array recién validado por
 * `templateBlockListSchema` no (ahí el orden del array ES la posición, mismo
 * convenio que los mesociclos de createPeriodization).
 */
export interface TemplateBlockLike {
  position?: number;
  phase_code: string;
  weeks: number;
  loading_pattern?: string | null;
  coach_block_mode?: string | null;
  coach_block_objective?: string | null;
  coach_limiter_discipline?: string | null;
}

/** Plantilla aceptada como entrada del borrador (filas de BD o spec en memoria). */
export interface TemplateForDraft {
  name: string;
  notes?: string | null;
  methodology_id?: string | null;
  target_event_type?: string | null;
  blocks: readonly TemplateBlockLike[];
  week_pattern?: readonly DayPreferenceRow[];
}

/**
 * Mesociclo del borrador. El NÚCLEO {phase_code, start_date, end_date, notes,
 * weekly_hours_target} es 1:1 el `mesocycles[]` de periodizationCreateSchema
 * (las claves extra las descarta su zod). Los EXTRAS (loading_pattern y los
 * tres coach_*) se aplican tras el insert con un UPDATE por `order_index` —
 * ver contrato en el docblock del módulo.
 */
export interface DraftMesocycle {
  phase_code: TemplatePhaseCode;
  start_date: string;
  end_date: string;
  /** Siempre null: el objetivo del coach viaja en coach_block_objective, no se inventa una nota. */
  notes: null;
  /** Siempre null: los targets numéricos se resiembran para el atleta DESTINO (criterio clone-periodization.ts). */
  weekly_hours_target: null;
  order_index: number;
  loading_pattern: TemplateLoadingPattern | null;
  coach_block_mode: TemplateBlockMode | null;
  coach_block_objective: string | null;
  coach_limiter_discipline: TemplateLimiterDiscipline | null;
}

/** Borrador ABSOLUTO listo para materializar (ver contrato del módulo). */
export interface PlanDraftFromTemplate {
  athlete_id: string;
  name: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  methodology_id: string | null;
  /** Alimenta `event_distance` de createPeriodization (banda de zonas/taper). */
  event_distance: TemplateEventType | null;
  mesocycles: DraftMesocycle[];
  /** Filas para `periodization_day_preferences` (la action añade periodization_id). */
  day_preferences: TemplateWeekPatternSpec[];
  /** Eco de la decisión de anclaje, para que la UI lo cuente (patrón anchored_on_plan_end de buildAnchoredDefaultMacro). */
  anchor_date: string;
  anchored_on: TemplateAnchor["kind"];
  total_weeks: number;
}

export type TemplateToPlanDraftResult =
  | { ok: true; draft: PlanDraftFromTemplate }
  | PlanTemplateFailure;

/**
 * Instancia una plantilla en un borrador ABSOLUTO de plan: ventanas contiguas
 * de `weeks·7` días por bloque (rejilla de semanas exacta ⇒ los microciclos
 * que se generen después caen limpios, y `planToTemplate` del resultado
 * devuelve EXACTAMENTE las mismas semanas — inversa verdadera, testeado).
 *
 * Validaciones honestas: plantilla vacía, semanas fuera de tope o no enteras,
 * fase desconocida, demasiados bloques, ancla mal formada, atleta vacío.
 */
export function templateToPlanDraft(
  template: TemplateForDraft,
  opts: { athleteId: string; anchor: TemplateAnchor },
): TemplateToPlanDraftResult {
  const athleteId = opts.athleteId.trim();
  if (athleteId === "") return failure("invalid_athlete");
  if (!isValidIsoDate(opts.anchor.date)) {
    return failure("invalid_anchor", `(«${opts.anchor.date}»)`);
  }
  if (template.blocks.length === 0) return failure("empty_template");
  if (template.blocks.length > MAX_TEMPLATE_BLOCKS) {
    return failure("too_many_blocks", `(la plantilla tiene ${template.blocks.length} bloques)`);
  }

  // Orden canónico: por position (las filas de BD la traen; sin ella, el orden
  // del array), con el índice original como desempate ESTABLE — mismo saneo de
  // posiciones duplicadas/con huecos que mesocycle-structure hace con
  // order_index.
  const ordered = template.blocks
    .map((block, inputIndex) => ({ block, inputIndex }))
    .sort(
      (a, b) =>
        (a.block.position ?? a.inputIndex) - (b.block.position ?? b.inputIndex) ||
        a.inputIndex - b.inputIndex,
    )
    .map((x) => x.block);

  const resolved: Array<{
    phase_code: TemplatePhaseCode;
    weeks: number;
    loading_pattern: TemplateLoadingPattern | null;
    coach_block_mode: TemplateBlockMode | null;
    coach_block_objective: string | null;
    coach_limiter_discipline: TemplateLimiterDiscipline | null;
  }> = [];
  for (const [idx, b] of ordered.entries()) {
    if (!Number.isInteger(b.weeks) || b.weeks < 1 || b.weeks > MAX_TEMPLATE_BLOCK_WEEKS) {
      return failure("invalid_weeks", `(bloque ${idx + 1}: ${b.weeks})`);
    }
    const phase = coerceDomain(b.phase_code, TEMPLATE_PHASE_CODES);
    if (phase === null) {
      return failure("unknown_phase", `(«${b.phase_code}», bloque ${idx + 1})`);
    }
    resolved.push({
      phase_code: phase,
      weeks: b.weeks,
      loading_pattern: coerceDomain(b.loading_pattern, TEMPLATE_LOADING_PATTERNS),
      coach_block_mode: coerceDomain(b.coach_block_mode, TEMPLATE_BLOCK_MODES),
      coach_block_objective: coerceObjective(b.coach_block_objective),
      coach_limiter_discipline: coerceDomain(
        b.coach_limiter_discipline,
        TEMPLATE_LIMITER_DISCIPLINES,
      ),
    });
  }

  const totalWeeks = resolved.reduce((sum, b) => sum + b.weeks, 0);
  const totalDays = totalWeeks * 7;

  // start: el plan arranca en el ancla. event_end: el ÚLTIMO día del último
  // bloque ES el ancla, así que el inicio queda totalDays − 1 antes.
  const planStart =
    opts.anchor.kind === "start" ? opts.anchor.date : shiftIso(opts.anchor.date, -(totalDays - 1));

  const mesocycles: DraftMesocycle[] = [];
  let cursorWeeks = 0;
  for (const [idx, b] of resolved.entries()) {
    const start = shiftIso(planStart, cursorWeeks * 7);
    const end = shiftIso(planStart, (cursorWeeks + b.weeks) * 7 - 1);
    mesocycles.push({
      phase_code: b.phase_code,
      start_date: start,
      end_date: end,
      notes: null,
      weekly_hours_target: null,
      order_index: idx,
      loading_pattern: b.loading_pattern,
      coach_block_mode: b.coach_block_mode,
      coach_block_objective: b.coach_block_objective,
      coach_limiter_discipline: b.coach_limiter_discipline,
    });
    cursorWeeks += b.weeks;
  }

  const last = mesocycles[mesocycles.length - 1]!;

  return {
    ok: true,
    draft: {
      athlete_id: athleteId,
      name: template.name.trim().slice(0, TEMPLATE_NAME_MAX),
      start_date: planStart,
      end_date: last.end_date,
      notes: template.notes?.trim() ? template.notes.trim() : null,
      methodology_id: template.methodology_id ?? null,
      event_distance: coerceDomain(template.target_event_type, TEMPLATE_EVENT_TYPES),
      mesocycles,
      day_preferences: sanitizeWeekPattern(template.week_pattern),
      anchor_date: opts.anchor.date,
      anchored_on: opts.anchor.kind,
      total_weeks: totalWeeks,
    },
  };
}
