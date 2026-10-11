/**
 * NO es `scripts/eval/swim-quality-battery.ts`: aquel es el arnés EN VIVO (LLM y
 * Supabase reales) que lanza el agente `entrenador-juez` con `npm run
 * eval:natacion`; este es el instrumento PURO de la rúbrica, sin consumidor en
 * producción a 2026-10-11 (lo usan sus tests y `swim-generator.test.ts`). Hasta
 * el 2026-10-11 los dos se llamaban igual; se renombró este para que no se
 * confundan. El arnés no lo usa a propósito: cambiaría lo que lee el juez.
 *
 * Batería de calidad de sesiones de natación — RÚBRICA DE DOS EJES (F1b,
 * `docs/metodologias/estructura-sesion-validez.md` §7). PURA: sin LLM, sin
 * I/O — envuelve `expert-checks.ts` y añade un descriptor NUEVO, y produce un
 * informe estructurado POR SESIÓN listo para que Claude (el orquestador) lo
 * lea y dé el veredicto CUALITATIVO.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * PRINCIPIO CRÍTICO — este módulo NO es el veredicto, es el instrumento.
 * ══════════════════════════════════════════════════════════════════════════
 * Los checks de aquí (vía `runExpertChecks`) y el descriptor de riqueza
 * confirman que la sesión no revienta ni deriva de la doctrina — NUNCA
 * calculan una nota agregada, un score único ni un pasa/no-pasa. Por eso
 * `SessionQualityReport` NO tiene un campo `passed`/`score`: tiene DOS
 * secciones que hay que leer, no sumar.
 *
 * Los DOS EJES (brief §7.1, "peso MUY distinto"):
 * - `validez`   — Eje A: certeza alta-moderada, PUEDE penalizar/bloquear.
 *                 Son los `ExpertCheckIssue` de `expert-checks.ts` (P0/P1/P2),
 *                 MENOS los que el brief reclasifica como Eje B (ver
 *                 `RIQUEZA_ISSUE_IDS` — hoy solo `poca_variedad`, B4 §7.3).
 * - `riqueza`   — Eje B: certeza baja/muy baja o hueco de evidencia
 *                 confirmado (§2.2-§2.5). Es un DESCRIPTOR, no una lista de
 *                 issues: nunca lleva severidad P0/P1/P2, nunca bloquea.
 *                 **PROHIBIDO penalizar un main recto por nivel** (§7.6,
 *                 corrección explícita del brief a `openswim-inspiracion.md`
 *                 §4.5) — no hay evidencia que lo respalde (3 fuentes
 *                 independientes, §2.2). El propio `note` de la riqueza lo
 *                 recuerda en la salida para que ningún lector (humano o LLM)
 *                 lo confunda con un fallo.
 *
 * Vocabulario de forma del main (recto/roto/compuesto/pirámide/progresivo)
 * REUSADO de `main-patterns.ts` (`MainPatternKind`) — "ya establecido, no se
 * reinventa" (brief §2.1). `detectMainShape` lo infiere de la ESTRUCTURA ya
 * ensamblada (no de metadatos de generación, que no se persisten) con el
 * mismo criterio estructural que verifican los tests de `main-patterns.ts`
 * contra el parser real: roto/compuesto SIEMPRE aparecen como un `repeat`
 * (con 2+ intervals hijos o un repeat anidado, respectivamente); pirámide
 * SIEMPRE como 2+ `interval` sueltos (sin repeat) con distancias distintas.
 * "progresivo" es estructuralmente INDISTINGUIBLE de "recto" (main-patterns.ts
 * lo documenta: es una nota de coaching sobre la misma notación, no una forma
 * distinta) — se reporta por separado como `progressionHinted` (pista de
 * texto), no como parte de `mainShape`.
 */

import {
  runExpertChecks,
  collectFromStructure,
  type ExpertCheckContext,
  type ExpertCheckIssue,
  type ExpertCheckSeverity,
} from "@/lib/ai/swim/expert-checks";
import { dominantZone, type SwimSessionProposal } from "@/lib/ai/swim-generator";
import type { MainPatternKind } from "@/lib/ai/swim/main-patterns";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* ========================================================================== */
/* Sesión de entrada (mismo shape laxo que `runExpertChecks`)                  */
/* ========================================================================== */

export type QualityBatterySession = Pick<SwimSessionProposal, "structure" | "warnings"> &
  Partial<Pick<SwimSessionProposal, "rationale" | "segments">>;

/* ========================================================================== */
/* Partición Eje A / Eje B sobre la salida de `runExpertChecks`                */
/* ========================================================================== */

/**
 * Ids de `ExpertCheckIssue` que el brief clasifica como Eje B (riqueza) pese
 * a vivir hoy en `runExpertChecks` (no se ha movido el check en sí — sigue
 * siendo útil para `expert-review.ts` en vivo — solo se RECLASIFICA aquí para
 * el informe de dos ejes). `poca_variedad` = B4 (`estructura-sesion-validez.md`
 * §7.3): "Ya cubierto por la dimensión variedad existente... certeza Moderada
 * SOLO para adherencia general (SDT), extrapolada de población no-atleta" —
 * nunca debe pesar como si fuera un P0/P1 de validez real.
 */
export const RIQUEZA_ISSUE_IDS: ReadonlySet<string> = new Set(["poca_variedad"]);

/* ========================================================================== */
/* Eje B — detección de forma del MAIN (descriptiva, NUNCA penaliza)           */
/* ========================================================================== */

function stepTouchesZone(step: Step, zone: string): boolean {
  if (step.type === "interval") return step.target?.zone === zone;
  if (step.type === "repeat" && step.children) return step.children.some((c) => stepTouchesZone(c, zone));
  return false;
}

/** Steps de PRIMER NIVEL relevantes para `zone` (repeats que la contienen en algún descendiente, o intervals sueltos en esa zona). */
function collectMainZoneTopLevelSteps(structure: WorkoutStructure, zone: string): Step[] {
  return structure.steps.filter((s) => stepTouchesZone(s, zone));
}

/**
 * Infiere la forma estructural del main en `mainZone` (vocabulario de
 * `main-patterns.ts`). Devuelve `"otro"` cuando la forma no encaja limpio en
 * ninguna de las 4 formas canónicas detectables por estructura (p.ej. varios
 * bloques de main separados, o sesión sin la zona) — es un fallback HONESTO,
 * no un error: "otro" es información válida, no una degradación.
 *
 * Contrastado contra los tests de `main-patterns.test.ts` (shape real que
 * produce el parser para cada builder):
 * - RECTO:      1 `repeat` con exactamente 1 `interval` hijo.
 * - ROTO:       1 `repeat` con 2+ `interval` hijos (micro-pausa intra-bloque).
 * - COMPUESTO:  1 `repeat` cuyo hijo (algún hijo) es OTRO `repeat` (anidado).
 * - PIRÁMIDE:   2+ `interval` SUELTOS (sin repeat) con distancias distintas.
 */
export function detectMainShape(
  structure: WorkoutStructure,
  mainZone: string | null | undefined,
): MainPatternKind | "otro" {
  if (!mainZone) return "otro";
  const relevant = collectMainZoneTopLevelSteps(structure, mainZone);
  if (relevant.length === 0) return "otro";

  const looseIntervals = relevant.filter((s) => s.type === "interval");
  const repeats = relevant.filter((s) => s.type === "repeat");

  // Pirámide: 2+ intervals sueltos (sin repeat) con 2+ distancias distintas.
  if (repeats.length === 0 && looseIntervals.length >= 2) {
    const distinct = new Set(looseIntervals.map((s) => s.distance_m ?? 0));
    if (distinct.size >= 2) return "piramide";
  }

  // Recto / roto / compuesto: UN único repeat que contiene toda la zona.
  if (repeats.length === 1 && looseIntervals.length === 0) {
    const children = repeats[0].children ?? [];
    if (children.some((c) => c.type === "repeat")) return "compuesto";
    const intervalChildren = children.filter((c) => c.type === "interval");
    if (intervalChildren.length >= 2) return "roto";
    if (intervalChildren.length === 1) return "recto";
  }

  // Un único interval suelto sin repeat (p.ej. "1x1600Z4" ya aplanado).
  if (repeats.length === 0 && looseIntervals.length === 1) return "recto";

  return "otro";
}

const PROGRESSION_HINT_RE = /progresiv|negative.?split|ritmo (ascendente|creciente)/i;

/** ¿El texto de la sesión (rationale o nota del segmento "main") menciona progresión/negative-split? Puramente informativo — NUNCA cambia `mainShape` (estructuralmente indistinguible, ver cabecera). */
function detectProgressionHint(session: QualityBatterySession): boolean {
  const texts: string[] = [];
  if (session.rationale) texts.push(session.rationale);
  for (const seg of session.segments ?? []) {
    if (seg.role === "main" && seg.note) texts.push(seg.note);
  }
  return texts.some((t) => PROGRESSION_HINT_RE.test(t));
}

/* ========================================================================== */
/* Informe de dos ejes                                                        */
/* ========================================================================== */

export interface ValidityReport {
  /** Issues de Eje A (pueden penalizar/bloquear), YA sin los reclasificados a riqueza. */
  issues: ExpertCheckIssue[];
  /** true si hay algún P0 (estructura inválida/no parseable) — bloquea, ver `expert-review.ts`. */
  blocked: boolean;
  counts: Record<ExpertCheckSeverity, number>;
}

export interface RichnessDescriptor {
  /** Zona usada para resolver la forma (declaredZone > baseMainZone > dominantZone). */
  mainZone: string | null;
  /** Forma estructural del main — vocabulario `main-patterns.ts`. NUNCA es una penalización. */
  mainShape: MainPatternKind | "otro";
  /** Pista textual de progresión/negative-split (rationale o nota del main). Informativo. */
  progressionHinted: boolean;
  /** Nº de estilos/modos distintos en TODA la sesión (B4 — variedad, certeza moderada solo para adherencia general). */
  styleVariety: { strokes: number; modes: number };
  /** Nota en prosa para el lector (humano o LLM) — SIEMPRE neutra respecto a `mainShape`. */
  note: string;
}

export interface SessionQualityReport {
  validez: ValidityReport;
  riqueza: RichnessDescriptor;
}

function buildRiquezaNote(args: {
  mainShape: MainPatternKind | "otro";
  mainZone: string | null;
  progressionHinted: boolean;
  lowVarietyFlagged: boolean;
  recentMainShapes?: ReadonlyArray<MainPatternKind | "otro">;
}): string {
  const parts: string[] = [];
  parts.push(
    `Forma del main: ${args.mainShape}${args.mainZone ? ` (zona ${args.mainZone})` : " (zona no determinada)"}.`,
  );
  if (args.mainShape === "recto" || args.mainShape === "otro") {
    parts.push(
      "Descriptivo, no penaliza: no hay evidencia de que roto/pirámide/compuesto sean superiores a un main recto (estructura-sesion-validez.md §2.2-§2.4, 3 fuentes independientes) — un main recto en cualquier nivel es válido por sí mismo.",
    );
  }
  if (args.progressionHinted) {
    parts.push("Se detecta indicio textual de progresión/negative-split (rationale o nota del main).");
  }
  if (args.lowVarietyFlagged) {
    parts.push(
      "Poca variedad de estilo/modo en esta sesión — bonus perdido, NO penaliza per se (B4: certeza moderada solo para adherencia general/SDT, extrapolada de población no-atleta).",
    );
  }
  if (args.recentMainShapes && args.recentMainShapes.length > 0) {
    const distinct = new Set([...args.recentMainShapes, args.mainShape]);
    parts.push(
      distinct.size <= 1
        ? "Misma forma de main que las sesiones recientes de este hueco: variedad ENTRE sesiones baja (bonus perdido, nunca bloqueante — B1)."
        : `Variedad de forma respecto a sesiones recientes: ${distinct.size} formas distintas vistas (bonus informativo — B1).`,
    );
  }
  return parts.join(" ");
}

export interface SessionQualityReportOptions {
  /** Formas de main de sesiones recientes del MISMO hueco (nivel/zona) — para el desempate B1 (variedad ENTRE sesiones, nunca intra-sesión). Opcional/informativo. */
  recentMainShapes?: ReadonlyArray<MainPatternKind | "otro">;
}

/**
 * Construye el informe de DOS EJES para UNA sesión. Puro: no llama al LLM.
 * `ctx` es el mismo `ExpertCheckContext` de `expert-checks.ts` (zona
 * declarada, nivel, material disponible, contexto de variación).
 */
export function buildSessionQualityReport(
  session: QualityBatterySession,
  ctx: ExpertCheckContext = {},
  opts: SessionQualityReportOptions = {},
): SessionQualityReport {
  const allIssues = runExpertChecks(session, ctx);
  const validezIssues = allIssues.filter((i) => !RIQUEZA_ISSUE_IDS.has(i.id));

  const counts: Record<ExpertCheckSeverity, number> = { P0: 0, P1: 0, P2: 0 };
  for (const issue of validezIssues) counts[issue.severity]++;

  const { structure } = session;
  const mainZone = ctx.declaredZone ?? ctx.baseMainZone ?? dominantZone(structure) ?? null;
  const mainShape = detectMainShape(structure, mainZone);
  const styleVariety = collectFromStructure(structure);
  const lowVarietyFlagged = allIssues.some((i) => i.id === "poca_variedad");
  const progressionHinted = detectProgressionHint(session);

  const riqueza: RichnessDescriptor = {
    mainZone,
    mainShape,
    progressionHinted,
    styleVariety: { strokes: styleVariety.strokes.size, modes: styleVariety.modes.size },
    note: buildRiquezaNote({
      mainShape,
      mainZone,
      progressionHinted,
      lowVarietyFlagged,
      recentMainShapes: opts.recentMainShapes,
    }),
  };

  return {
    validez: {
      issues: validezIssues,
      blocked: validezIssues.some((i) => i.severity === "P0"),
      counts,
    },
    riqueza,
  };
}

/* ========================================================================== */
/* Batería: N sesiones de ejemplo (fixtures) → N informes                      */
/* ========================================================================== */

export interface QualityBatteryCase {
  /** Etiqueta legible del caso (para el informe/harness, no afecta el cálculo). */
  label: string;
  session: QualityBatterySession;
  ctx?: ExpertCheckContext;
  opts?: SessionQualityReportOptions;
}

export interface QualityBatteryCaseResult {
  label: string;
  report: SessionQualityReport;
}

/**
 * Corre `buildSessionQualityReport` sobre una lista de casos fijos
 * (fixtures — NUNCA generación en vivo: este módulo es puro, sin LLM/I-O).
 * Pensado para un harness/test que quiera un informe por sesión sobre un
 * lote pequeño, y para que Claude lea varios informes juntos sin tener que
 * invocar el generador real.
 */
export function runSwimQualityBattery(cases: readonly QualityBatteryCase[]): QualityBatteryCaseResult[] {
  return cases.map((c) => ({
    label: c.label,
    report: buildSessionQualityReport(c.session, c.ctx ?? {}, c.opts ?? {}),
  }));
}

/**
 * Tally puramente descriptivo (NUNCA una nota/score) de cuántos informes de
 * la batería tienen al menos un issue de cada severidad — un vistazo rápido
 * para el harness, no un veredicto: sigue haciendo falta leer `riqueza` y el
 * detalle de `validez.issues` para juzgar cada sesión.
 */
export interface QualityBatteryTally {
  total: number;
  withP0: number;
  withP1: number;
  withP2: number;
  clean: number; // sin ningún issue de validez (Eje A)
}

export function tallySwimQualityBattery(results: readonly QualityBatteryCaseResult[]): QualityBatteryTally {
  const tally: QualityBatteryTally = { total: results.length, withP0: 0, withP1: 0, withP2: 0, clean: 0 };
  for (const { report } of results) {
    const sevs = new Set(report.validez.issues.map((i) => i.severity));
    if (sevs.has("P0")) tally.withP0++;
    if (sevs.has("P1")) tally.withP1++;
    if (sevs.has("P2")) tally.withP2++;
    if (report.validez.issues.length === 0) tally.clean++;
  }
  return tally;
}
