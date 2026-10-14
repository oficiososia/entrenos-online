/**
 * Pure function that proposes a mesocycle structure for a new periodization
 * based on the chosen methodology, date range, and optional event date.
 *
 * No I/O — fully testable.
 */

import type { MethodologyCode, MethodologyListItem } from "@/lib/methodologies/queries";
import {
  buildAnchoredDefaultMacro,
  buildPostEventTail,
  type EventTier,
  type MacroPhaseCode,
} from "@/lib/periodization/build-default-macro";
import { esCicloUsable } from "@/lib/periodization/ciclo-de-recuperacion";
import { taperWeeksForEvent } from "@/lib/planning/event-windows";
import { parseDate, formatDate, addDays, weeksBetween } from "@/lib/periodization/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ProposedMesocycle {
  phase_code: string; // real training_phases.code (e.g. "preparatorio_general")
  meta_phase: "base" | "build" | "peak" | "race";
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  weeks: number;
  notes: string; // one-liner in Spanish
  weekly_hours_target?: number | null;
}

export interface ProposeInput {
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  methodology_code: MethodologyCode;
  event_date?: string | null; // optional — anchors peak/race
  available_phases: { id: number | string; code: string; name: string }[];
  /**
   * Distancia del evento objetivo (EventDistance de lib/planning/event-windows).
   * Cuando se conoce (junto con `event_date`), MANDA sobre `RATIOS[...].race`
   * para dimensionar el bloque de taper/descarga — ver `resolveRaceWeeks`.
   */
  event_distance?: string | null;
  /** Prioridad del evento (A/B/C, default "A") — ver `resolveRaceWeeks`. */
  event_tier?: EventTier;
  /**
   * Ciclo de recuperación del atleta (N semanas de CARGA por descarga; cascada
   * plan→atleta de `lib/periodization/ciclo-de-recuperacion.ts`). Con él, el
   * reparto de fases se EMPUJA ±1 semana hacia múltiplos del ciclo N+1
   * (`nudgeWeeksTowardCycle`): con 3+1, un base de 8 mejor que uno de 7.
   * null/ausente = reparto de hoy, bit a bit.
   */
  recovery_cycle_weeks?: number | null;
  /** Días de afinamiento fijados para la carrera (null = por distancia/ratio). Ver `resolveRaceWeeks`. */
  event_taper_days?: number | null;
}

type MetaPhase = "base" | "build" | "peak" | "race";

// ---------------------------------------------------------------------------
// Methodology proportions (fractions of total weeks, order: base, build, peak, race)
// ---------------------------------------------------------------------------

interface MethodologyRatios {
  base: number;
  build: number;
  peak: number;
  race: number;
}

// Indexado por string (no por MethodologyCode) a propósito: el catálogo de la
// DB tiene metodologías que aún no tienen proporciones propias modeladas. Se
// mapean a la modelada más cercana para no romper la generación; refinar con
// proporciones reales es trabajo de metodologías.
//
// `race` (el bloque de taper/descarga) es ahora un FALLBACK, no la fuente de
// verdad: solo se usa cuando no hay evento o no se conoce su distancia — ver
// `resolveRaceWeeks` más abajo. Con evento+distancia conocidos manda
// `taperWeeksForEvent` (lib/planning/event-windows.ts). `base`/`build`/`peak`
// SÍ siguen siendo la fuente de verdad siempre: reparten lo que deja libre el
// taper, sea cual sea su origen.
const RATIOS: Record<string, MethodologyRatios> = {
  polarized_80_20: { base: 0.50, build: 0.33, peak: 0.09, race: 0.08 },
  threshold_sweet_spot: { base: 0.30, build: 0.45, peak: 0.17, race: 0.08 },
  pyramidal: { base: 0.42, build: 0.35, peak: 0.15, race: 0.08 },
  friel: { base: 0.60, build: 0.25, peak: 0.08, race: 0.07 },
  block_issurin: { base: 0.35, build: 0.30, peak: 0.25, race: 0.10 },
  linear_matveyev: { base: 0.55, build: 0.30, peak: 0.08, race: 0.07 },
  // Aún sin proporciones propias (mapeo provisional a la más cercana):
  cejuela: { base: 0.42, build: 0.35, peak: 0.15, race: 0.08 }, // ~piramidal (ECO piramidal->polarizada)
  daniels_vdot: { base: 0.30, build: 0.45, peak: 0.17, race: 0.08 }, // ~umbral/calidad
  pfitzinger: { base: 0.55, build: 0.30, peak: 0.08, race: 0.07 }, // ~alto volumen + LT
};

// ---------------------------------------------------------------------------
// Notes per meta-phase
// ---------------------------------------------------------------------------

const NOTES: Record<MetaPhase, string> = {
  base: "Base aeróbica con volumen progresivo",
  build: "Construcción de capacidad específica",
  peak: "Afinamiento y especificidad",
  race: "Tapering y competición",
};

const BLOCK_NOTES: Record<"accumulation" | "transmutation" | "realization", string> = {
  accumulation: "Acumulación (volumen máximo)",
  transmutation: "Transmutación (intensidad)",
  realization: "Realización (especificidad)",
};

// ---------------------------------------------------------------------------
// fromMetaPhase: inverse of toMethodologyPhaseCode
// ---------------------------------------------------------------------------

/**
 * Given a meta-phase ('base' | 'build' | 'peak' | 'race') and the list of
 * real training_phases rows, returns the best-matching phase_code.
 *
 * Matching rules (substring, case-insensitive):
 *   base  → preparatorio_general | base | prep (but NOT especial/build/specific/pico/competi)
 *   build → preparatorio_especial | build | specific | especif | especifico
 *   peak  → pre_competi | pico | afilamiento | peak
 *   race  → competi (not pre_competi) | race | descarga | transicion
 *
 * Falls back to the first available phase if no match is found.
 *
 * This function is designed to work with both the project-specific DB codes
 * (base, especifico, pico, descarga, transicion) and generic codes like
 * preparatorio_general, competicion, etc.
 */
export function fromMetaPhase(
  metaPhase: MetaPhase,
  availablePhases: { id: number | string; code: string; name: string }[],
): string {
  if (availablePhases.length === 0) return metaPhase; // fallback to meta name

  const find = (predicate: (code: string) => boolean): string | undefined =>
    availablePhases.find((p) => predicate(p.code.toLowerCase()))?.code;

  switch (metaPhase) {
    case "base": {
      const match =
        find((c) => c === "base") ??
        find((c) => c.includes("preparatorio_general")) ??
        find(
          (c) =>
            (c.includes("base") || c.includes("prep")) &&
            !c.includes("especial") &&
            !c.includes("build") &&
            !c.includes("specific") &&
            !c.includes("pico") &&
            !c.includes("competi"),
        );
      return match ?? availablePhases[0].code;
    }
    case "build": {
      const match =
        find((c) => c === "especifico") ??
        find((c) => c.includes("preparatorio_especial")) ??
        find((c) => c.includes("build")) ??
        find((c) => c.includes("specific")) ??
        find((c) => c.includes("especif"));
      return match ?? availablePhases[0].code;
    }
    case "peak": {
      const match =
        find((c) => c === "pico") ??
        find((c) => c.includes("pre_competi")) ??
        find((c) => c.includes("pico")) ??
        find((c) => c.includes("afilamiento")) ??
        find((c) => c.includes("peak"));
      return match ?? availablePhases[0].code;
    }
    case "race": {
      // First look for explicit race/competition codes, then fall back to
      // descarga (taper) or transicion — the closest semantic match when
      // the DB only has training-load phases.
      const match =
        find((c) => c.includes("competi") && !c.includes("pre_competi")) ??
        find((c) => c.includes("race")) ??
        find((c) => c === "descarga") ??
        find((c) => c.includes("descarg")) ??
        find((c) => c === "transicion") ??
        find((c) => c.includes("transic"));
      return match ?? availablePhases[0].code;
    }
  }
}

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

/**
 * `parseIso`/`formatIso`/`addDaysLocal`/`totalWeeks` delegan en
 * `lib/periodization/utils.ts` (audit/motores-duplicados, 2026-08-11). Este
 * fichero tenía su PROPIA copia de la misma aritmética (parsear ISO a un Date
 * en UTC-mediodía, formatear de vuelta, sumar días, semanas completas
 * redondeando hacia arriba de forma inclusiva) — verificada fórmula-a-fórmula
 * IDÉNTICA a `parseDate`/`formatDate`/`addDays`/`weeksBetween` antes de
 * unificar (mismo `Date.UTC(y, m-1, d, 12)`, mismo `+1` inclusivo, mismo
 * `Math.max(1, Math.ceil(...))`): cero cambio de comportamiento, un solo sitio
 * donde vive esta cuenta. `lib/periodization/utils.ts` no tiene imports (es
 * pura), así que importarla no rompe el "No I/O" de este módulo.
 *
 * OJO — `lib/orchestrator/macro-pipeline.ts` tiene TAMBIÉN su propia copia de
 * "días entre fechas", pero NO es la misma cuenta: cuenta EXCLUSIVO (sin el
 * `+1`), así que da un resultado distinto (uno menos) para el mismo par de
 * fechas. Esa NO se unifica aquí — son dos convenios distintos, no una
 * duplicación segura de fusionar (ver mapa `arquitectura/motores-duplicados`
 * en engram).
 *
 * `nextMonday`/`previousSunday` no tienen equivalente en utils.ts (son
 * específicas de este módulo, para el anclaje a lunes ISO) y se quedan aquí.
 */
const parseIso = parseDate;
const formatIso = formatDate;
const addDaysLocal = addDays;
const totalWeeks = weeksBetween;

/** Returns the next Monday >= date (returns same day if it already is Monday). */
function nextMonday(date: Date): Date {
  const day = date.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  if (day === 1) return date;
  const diff = day === 0 ? 1 : 8 - day; // days until next Monday
  return addDaysLocal(date, diff);
}

/** Previous Sunday (end-of-week for a given start). */
function previousSunday(date: Date): Date {
  const day = date.getUTCDay();
  if (day === 0) return date; // already Sunday
  return addDaysLocal(date, -(day)); // go back to Sunday
}

// ---------------------------------------------------------------------------
// Block Issurin special logic
// ---------------------------------------------------------------------------

interface RawBlock {
  meta: MetaPhase;
  blockLabel?: "accumulation" | "transmutation" | "realization";
  weeks: number;
}

function buildIssurínBlocks(totalW: number, raceWeeksResolved: number): RawBlock[] {
  // `raceWeeksResolved` ya viene decidido por `resolveRaceWeeks` (distancia si
  // se conoce, si no el 10% de siempre) — ver esa función para el porqué.
  const raceWeeks = Math.max(1, raceWeeksResolved);
  const remaining = totalW - raceWeeks;

  if (remaining < 3) {
    // Too short for cycles — just base + race
    return [
      { meta: "base", weeks: Math.max(1, remaining) },
      { meta: "race", weeks: raceWeeks },
    ];
  }

  // Cycle ratios: acc=35%, trans=30%, real=25% of non-race
  // If >= 12 weeks remaining: two full cycles (Acc→Trans→Real×2) + Race
  const fullCycleWeeks = remaining;
  const cycles = fullCycleWeeks >= 9 ? 2 : 1; // 2 cycles if >=9 non-race weeks

  const accW = Math.max(1, Math.round((0.35 / (0.35 + 0.30 + 0.25)) * (fullCycleWeeks / cycles)));
  const transW = Math.max(1, Math.round((0.30 / (0.35 + 0.30 + 0.25)) * (fullCycleWeeks / cycles)));
  const realW = Math.max(1, Math.round((0.25 / (0.35 + 0.30 + 0.25)) * (fullCycleWeeks / cycles)));

  const blocks: RawBlock[] = [];
  let assigned = 0;

  for (let c = 0; c < cycles; c++) {
    const isLast = c === cycles - 1;
    const remainingForCycle = fullCycleWeeks - assigned - (isLast ? 0 : (cycles - c - 1) * (accW + transW + realW));

    if (isLast) {
      // Last cycle: distribute remaining weeks across Acc/Trans/Real proportionally
      const totalCycleW = remainingForCycle;
      const a = Math.max(1, Math.round(totalCycleW * 0.35 / 0.90));
      const t = Math.max(1, Math.round(totalCycleW * 0.30 / 0.90));
      const r = Math.max(1, totalCycleW - a - t);
      blocks.push({ meta: "base", blockLabel: "accumulation", weeks: a });
      blocks.push({ meta: "build", blockLabel: "transmutation", weeks: t });
      blocks.push({ meta: "peak", blockLabel: "realization", weeks: Math.max(1, r) });
      assigned += a + t + Math.max(1, r);
    } else {
      blocks.push({ meta: "base", blockLabel: "accumulation", weeks: accW });
      blocks.push({ meta: "build", blockLabel: "transmutation", weeks: transW });
      blocks.push({ meta: "peak", blockLabel: "realization", weeks: realW });
      assigned += accW + transW + realW;
    }
  }

  blocks.push({ meta: "race", weeks: raceWeeks });
  return blocks;
}

// ---------------------------------------------------------------------------
// Taper/descarga: MANDA LA DISTANCIA sobre el ratio — decisión del coach
// ---------------------------------------------------------------------------

/**
 * Decide cuántas semanas dura el bloque "race" (taper/descarga) que reparten
 * `distributeWeeks` / el camino corto / `buildIssurínBlocks`.
 *
 * Hasta ahora ese bloque salía SIEMPRE de `ratios.race` (~7-10% de las
 * semanas totales del plan): un Ironman y un Olímpico con la MISMA duración
 * de plan sacaban el MISMO taper por pura aritmética de ratio, aunque
 * `taperWeeksForEvent` (lib/planning/event-windows.ts) — fuente única de esta
 * cifra para el resto del proyecto: el formulario sin metodología (vía
 * `buildAnchoredDefaultMacro`/`taperWeeksFor`), el wizard «Plan IA — fases»
 * (`macro-pipeline.ts`) y el juez de calidad — ya sabe distinguir 7 días de
 * taper para olímpico y 14 para Ironman (`A_TAPER_DAYS`). Caso real que lo
 * destapó: un plan olímpico de 38 semanas con metodología seleccionada
 * heredaba ~3 semanas de descarga — el taper de un Ironman — porque el ratio
 * no mira la distancia (auditoría en memoria del proyecto, topic_key
 * `audit/plan-olimpico-revision`).
 *
 * DECISIÓN DEL COACH (2026-08-10): manda la distancia. Si se conocen fecha Y
 * distancia del evento, el tamaño del taper sale de `taperWeeksForEvent` — NO
 * del ratio de la metodología. El ratio sigue mandando en el REPARTO del
 * resto de fases (base/build/peak, o accumulation/transmutation/realization
 * en Block Issurin): se reparten proporcionalmente a como los pide la
 * metodología sobre las semanas que deja libres el taper ya fijado por
 * distancia — así ninguna fase se queda a cero ni la suma deja de cuadrar con
 * la duración del plan (ver `distributeWeeks`, que hace esa redistribución
 * tanto si `race` vino de aquí como si vino del ratio).
 *
 * Sin evento o sin distancia conocida se conserva el ratio de siempre — no
 * hay dato con el que calibrar nada, y este no es el sitio para inventarle
 * una distancia por defecto a un plan que no la tiene.
 *
 * NO "arreglar" esto en sentido contrario (volver a que el ratio decida el
 * taper) sin releer esa auditoría: la tabla por distancia es la fuente de
 * verdad correcta para esta cifra en TODO el proyecto; el ratio siempre fue
 * el sustituto para cuando falta dato, nunca al revés.
 */
function resolveRaceWeeks(input: {
  totalW: number;
  raceRatio: number;
  event_date: string | null | undefined;
  event_distance: string | null | undefined;
  event_tier: EventTier | undefined;
  event_taper_days?: number | null;
}): number {
  const { totalW, raceRatio, event_date, event_distance, event_tier } = input;

  // Lo que el entrenador decidió para ESTA carrera manda (14-oct-2026).
  if (event_date && input.event_taper_days != null) {
    return Math.max(
      1,
      taperWeeksForEvent({ priority: event_tier ?? "A", distance: event_distance, plan_weeks: totalW, taper_days: input.event_taper_days }),
    );
  }

  const knownDistance =
    typeof event_distance === "string" && event_distance.trim().length > 0;

  if (event_date && knownDistance) {
    const weeksFromDistance = taperWeeksForEvent({
      priority: event_tier ?? "A",
      distance: event_distance,
      plan_weeks: totalW,
    });
    // Mínimo 1 semana: invariante de todo este fichero (el bloque "race"
    // siempre existe), aunque `taperWeeksForEvent` pueda devolver 0 en tier C
    // (train-through) o por el suelo de carga en ventanas muy cortas.
    return Math.max(1, weeksFromDistance);
  }

  // Sin evento o sin distancia conocida: comportamiento previo, intacto.
  return Math.max(1, Math.round(totalW * raceRatio));
}

// ---------------------------------------------------------------------------
// Core: distribute weeks by ratios into phases
// ---------------------------------------------------------------------------

/**
 * Empuja el reparto de fases hacia bloques COMPATIBLES con el ciclo de
 * recuperación del atleta (N cargas + 1 descarga ⇒ ciclos de N+1 semanas).
 *
 * Regla, deliberadamente tímida (±1 semana como máximo por fase): si a `base`
 * o `build` les falta UNA semana para completar un ciclo, se la damos; si les
 * sobra UNA sobre ciclos completos, se la quitamos. El ajuste lo absorbe
 * `peak` — el mismo papel de "resto" que ya tiene en `distributeWeeks` — y
 * NUNCA baja de 1 semana ni el total cambia. `race` no se toca: su tamaño lo
 * manda la distancia (`resolveRaceWeeks`), no el ciclo.
 *
 * Por qué solo ±1: el reparto por RATIOS es doctrina de la metodología; el
 * ciclo solo debe REDONDEAR hacia lo compatible («con 3+1, un base de 8 mejor
 * que 7»), no rediseñar las proporciones. Lo que siga sin cuadrar lo resuelve
 * la ondulación dentro del bloque (`cicloBlockSlots`, donde cede el ciclo).
 * Sin ciclo usable devuelve el reparto INTACTO (comportamiento de hoy).
 */
function nudgeWeeksTowardCycle(
  dist: { base: number; build: number; peak: number; race: number },
  totalW: number,
  recoveryCycleWeeks: number | null | undefined,
): { base: number; build: number; peak: number; race: number } {
  if (!esCicloUsable(recoveryCycleWeeks)) return dist;
  const cycleLen = recoveryCycleWeeks + 1;
  if (cycleLen < 2) return dist;

  const next = { ...dist };
  for (const phase of ["base", "build"] as const) {
    const w = next[phase];
    const mod = w % cycleLen;
    let candidate = w;
    if (mod === cycleLen - 1) candidate = w + 1; // a UNA de completar el ciclo
    else if (mod === 1 && w > cycleLen) candidate = w - 1; // UNA suelta sobre ciclos completos
    if (candidate === w || candidate < 1) continue;
    const peakAfter = totalW - (phase === "base" ? candidate : next.base) -
      (phase === "build" ? candidate : next.build) - next.race;
    if (peakAfter < 1) continue; // el pico nunca desaparece
    next[phase] = candidate;
    next.peak = peakAfter;
  }
  return next;
}

function distributeWeeks(
  totalW: number,
  ratios: MethodologyRatios,
  raceWeeks: number,
): { base: number; build: number; peak: number; race: number } {
  // race: resuelto por el caller vía `resolveRaceWeeks` (distancia si se
  // conoce, si no el ratio de la metodología). Min 1 como siempre.
  const race = Math.max(1, raceWeeks);

  // remaining after race — SIEMPRE se reparte proporcional al ratio de la
  // metodología entre base/build/peak, tanto si `race` vino del ratio como si
  // vino de la distancia: así absorbe el sobrante o el déficit que deja un
  // taper de otro tamaño sin descuadrar la duración total ni las proporciones
  // relativas entre las demás fases.
  const rest = totalW - race;
  const sumRestRatios = ratios.base + ratios.build + ratios.peak;

  const base = Math.max(1, Math.round((ratios.base / sumRestRatios) * rest));
  const build = Math.max(1, Math.round((ratios.build / sumRestRatios) * rest));
  // peak gets remainder so total adds up
  const peak = Math.max(1, totalW - base - build - race);

  return { base, build, peak, race };
}

// ---------------------------------------------------------------------------
// Main: proposeMesocycleStructure
// ---------------------------------------------------------------------------

export function proposeMesocycleStructure(
  input: ProposeInput,
): ProposedMesocycle[] {
  const {
    start_date,
    end_date,
    methodology_code,
    event_date,
    available_phases,
    event_distance,
    event_tier,
    recovery_cycle_weeks,
  } = input;

  // Compute effective start (next Monday)
  const rawStart = parseIso(start_date);
  const effectiveStart = nextMonday(rawStart);
  const effectiveEnd = parseIso(end_date);

  // Guard: end must be after start
  if (effectiveEnd < effectiveStart) {
    console.error(
      "[propose-structure] effectiveEnd < effectiveStart — returning []",
      { start_date, end_date, effectiveStart: formatIso(effectiveStart), effectiveEnd: formatIso(effectiveEnd) },
    );
    return [];
  }

  const totalW = totalWeeks(effectiveStart, effectiveEnd);

  // ---------------------------------------------------------------------------
  // Determine which phases to use (depends on total weeks)
  // ---------------------------------------------------------------------------

  let rawBlocks: RawBlock[];

  if (methodology_code === "block_issurin") {
    const raceWeeks = resolveRaceWeeks({
      totalW,
      raceRatio: 0.10,
      event_date,
      event_distance,
      event_tier,
      event_taper_days: input.event_taper_days ?? null,
    });
    rawBlocks = buildIssurínBlocks(totalW, raceWeeks);
  } else {
    const ratios = RATIOS[methodology_code] ?? RATIOS.pyramidal;

    if (totalW < 4) {
      // Ultra-short: base + race only. Ventana demasiado corta para que la
      // distancia aporte nada (con o sin evento el taper aquí siempre es de
      // 1 semana, todo lo que cabe) — no se enruta por resolveRaceWeeks.
      const raceW = Math.min(1, totalW);
      const baseW = Math.max(1, totalW - raceW);
      rawBlocks = [
        { meta: "base", weeks: baseW },
        { meta: "race", weeks: raceW },
      ];
    } else if (totalW < 8) {
      // Short: base + build + race
      const raceW = resolveRaceWeeks({
        totalW,
        raceRatio: ratios.race,
        event_date,
        event_distance,
        event_tier,
        event_taper_days: input.event_taper_days ?? null,
      });
      const remaining = totalW - raceW;
      const buildW = Math.max(1, Math.round(remaining * (ratios.build / (ratios.base + ratios.build))));
      const baseW = Math.max(1, remaining - buildW);
      rawBlocks = [
        { meta: "base", weeks: baseW },
        { meta: "build", weeks: buildW },
        { meta: "race", weeks: raceW },
      ];
    } else {
      // Full structure
      const raceWeeks = resolveRaceWeeks({
        totalW,
        raceRatio: ratios.race,
        event_date,
        event_distance,
        event_tier,
        event_taper_days: input.event_taper_days ?? null,
      });
      // Con ciclo de recuperación del atleta: empuja base/build ±1 hacia
      // múltiplos del ciclo (el pico absorbe). Sin él, reparto intacto.
      const dist = nudgeWeeksTowardCycle(
        distributeWeeks(totalW, ratios, raceWeeks),
        totalW,
        recovery_cycle_weeks,
      );
      rawBlocks = [
        { meta: "base", weeks: dist.base },
        { meta: "build", weeks: dist.build },
        { meta: "peak", weeks: dist.peak },
        { meta: "race", weeks: dist.race },
      ];
    }
  }

  // Ensure total weeks in blocks == totalW (absorb rounding into the largest block)
  const sumBlocks = rawBlocks.reduce((acc, b) => acc + b.weeks, 0);
  if (sumBlocks !== totalW && rawBlocks.length > 0) {
    const diff = totalW - sumBlocks;
    // Add/subtract from the first non-race block (or first block)
    const adjustIdx = rawBlocks.findIndex((b) => b.meta !== "race");
    const idx = adjustIdx >= 0 ? adjustIdx : 0;
    rawBlocks[idx] = { ...rawBlocks[idx], weeks: Math.max(1, rawBlocks[idx].weeks + diff) };
  }

  // ---------------------------------------------------------------------------
  // If event_date is set, anchor the Race block to end on that day
  // ---------------------------------------------------------------------------
  let anchorEnd: Date | null = null;
  if (event_date) {
    const evDate = parseIso(event_date);
    // Race ends on the event day (or the Sunday of that week, whichever is first)
    const sun = previousSunday(evDate);
    anchorEnd = sun <= effectiveEnd ? sun : effectiveEnd;
    // If event_date is a Sunday already, use it; otherwise use the Sunday before it
    // Actually we want the race to end on event_date itself if specified
    anchorEnd = evDate <= effectiveEnd ? evDate : effectiveEnd;
  }

  // ---------------------------------------------------------------------------
  // Convert rawBlocks → ProposedMesocycle[] with actual dates
  // ---------------------------------------------------------------------------
  const result: ProposedMesocycle[] = [];

  if (anchorEnd !== null) {
    // Work backwards from the end: place race last, then peak, etc.
    // race block end = anchorEnd, race start = anchorEnd - (raceWeeks*7 - 1) days
    const raceIdx = rawBlocks.length - 1; // race is always last
    const raceBlock = rawBlocks[raceIdx];

    // Compute race start (going back raceWeeks*7 - 1 days from anchorEnd, aligned to Monday)
    const raceStart = addDaysLocal(anchorEnd, -(raceBlock.weeks * 7 - 1));
    const raceStartMonday = nextMonday(raceStart);

    // Place non-race blocks before raceStartMonday
    const nonRaceEnd = addDaysLocal(raceStartMonday, -1);
    const nonRaceBlocks = rawBlocks.slice(0, raceIdx);
    const nonRaceWeeks = nonRaceBlocks.reduce((a, b) => a + b.weeks, 0);

    // Redistribute non-race blocks proportionally within [effectiveStart, nonRaceEnd]
    const availableWeeks = totalWeeks(effectiveStart, nonRaceEnd);
    if (availableWeeks > 0 && nonRaceWeeks > 0) {
      const scale = availableWeeks / nonRaceWeeks;
      let cursor = effectiveStart;
      for (let i = 0; i < nonRaceBlocks.length; i++) {
        const b = nonRaceBlocks[i];
        const scaledWeeks = Math.max(1, Math.round(b.weeks * scale));
        const isLast = i === nonRaceBlocks.length - 1;
        const blockEnd = isLast ? nonRaceEnd : addDaysLocal(cursor, scaledWeeks * 7 - 1);
        const actualWeeks = totalWeeks(cursor, blockEnd);
        const phaseCode = fromMetaPhase(b.meta, available_phases);
        result.push({
          phase_code: phaseCode,
          meta_phase: b.meta,
          start_date: formatIso(cursor),
          end_date: formatIso(blockEnd),
          weeks: Math.max(1, actualWeeks),
          notes: b.blockLabel ? BLOCK_NOTES[b.blockLabel] : NOTES[b.meta],
          weekly_hours_target: null,
        });
        cursor = addDaysLocal(blockEnd, 1);
      }
    }

    // Add race block
    const racePhaseCode = fromMetaPhase("race", available_phases);
    result.push({
      phase_code: racePhaseCode,
      meta_phase: "race",
      start_date: formatIso(raceStartMonday),
      end_date: formatIso(anchorEnd),
      weeks: Math.max(1, totalWeeks(raceStartMonday, anchorEnd)),
      notes: NOTES.race,
      weekly_hours_target: null,
    });
  } else {
    // No event_date: linear placement from effectiveStart
    let cursor = effectiveStart;
    for (let i = 0; i < rawBlocks.length; i++) {
      const b = rawBlocks[i];
      const isLast = i === rawBlocks.length - 1;
      const blockEnd = isLast
        ? effectiveEnd
        : addDaysLocal(cursor, b.weeks * 7 - 1);
      const actualWeeks = totalWeeks(cursor, blockEnd);
      const phaseCode = fromMetaPhase(b.meta, available_phases);
      result.push({
        phase_code: phaseCode,
        meta_phase: b.meta,
        start_date: formatIso(cursor),
        end_date: formatIso(blockEnd),
        weeks: Math.max(1, actualWeeks),
        notes: b.blockLabel ? BLOCK_NOTES[b.blockLabel] : NOTES[b.meta],
        weekly_hours_target: null,
      });
      cursor = addDaysLocal(blockEnd, 1);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// buildMesocycleStructure: shared draft builder (UI-agnostic)
// ---------------------------------------------------------------------------

/** Mesocycle draft as consumed by both periodization entry surfaces. */
export interface MesocycleDraft {
  /** Real training_phases.code value (e.g. 'base', 'especifico', 'pico'). */
  phase_code: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
}

export interface BuildMesocycleStructureInput {
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  event_date: string | null;
  /** Selected methodology id (or null/empty when none chosen). */
  methodology_id: string | null;
  methodologies: Pick<MethodologyListItem, "id" | "code">[];
  trainingPhases: { id: number | string; code: string; name: string }[];
  /** Distancia del evento objetivo (EventDistance) — calibra el taper. */
  event_distance?: string | null;
  /** Prioridad del evento (A/B/C) — decide cuántas semanas de taper. */
  event_tier?: EventTier;
  /**
   * Ciclo de recuperación del ATLETA del plan (`athletes.recovery_cycle_weeks`,
   * N cargas por descarga). Empuja el troceado hacia bloques compatibles con
   * el ciclo — en los DOS generadores (metodología y macro por defecto).
   * null/ausente = troceado de hoy, bit a bit.
   */
  recovery_cycle_weeks?: number | null;
  /**
   * Días de afinamiento / transición que el entrenador fijó para la carrera
   * objetivo (lib/carreras/ventana-de-carrera.ts). null/ausente = por
   * prioridad y distancia, como siempre.
   */
  event_taper_days?: number | null;
  event_transition_days?: number | null;
}

/** Meta-fase equivalente de cada código canónico (para catálogos de fases raros). */
const META_BY_CANONICAL: Record<MacroPhaseCode, MetaPhase> = {
  base: "base",
  especifico: "build",
  pico: "peak",
  descarga: "race",
  transicion: "race",
};

/**
 * Traduce un código canónico del proyecto al código real disponible en la BD.
 * Coincidencia exacta primero (el caso normal: base/especifico/pico/descarga/
 * transicion); si el catálogo usa otra nomenclatura, cae en `fromMetaPhase`.
 */
function resolvePhaseCode(
  canonical: MacroPhaseCode,
  phases: { id: number | string; code: string; name: string }[],
): string {
  if (phases.length === 0) return canonical;
  const exact = phases.find((p) => p.code.toLowerCase() === canonical);
  if (exact) return exact.code;
  return fromMetaPhase(META_BY_CANONICAL[canonical], phases);
}

/**
 * Builds the mesocycle draft list shared by the classic dialog
 * (NewPeriodizationDialog) and the conversational surface
 * (ConversationalPeriodizationSurface).
 *
 * Reglas (las tres las rompía el fallback legacy de bloques de 4 semanas, que
 * ciclaba base→base→específico→pico→descarga→transición y volvía a empezar:
 * generaba un SEGUNDO PICO inventado, ocho semanas de descarga+transición en
 * mitad de la preparación y terminaba el plan en "pico" el día de la carrera):
 *
 *   1. La estructura ANCLA EN EL EVENTO y termina en el taper ese día.
 *   2. Un solo pico. Sin transición en mitad de la preparación — la única
 *      transición legítima va DESPUÉS de competir.
 *   3. Sin fecha de evento no se inventa un ciclo doble: se ancla en el fin
 *      del plan y se dice (nota del taper + `anchored_on_plan_end` en el
 *      constructor, que la UI usa para avisar).
 *
 * Decisión de generador:
 *   - Con metodología seleccionada y fases reales → `proposeMesocycleStructure`
 *     (reparto de fases propio de la metodología; ya ancla y cierra en taper).
 *   - Sin metodología (o si eso devuelve []) → `buildAnchoredDefaultMacro`, el
 *     macro por defecto del proyecto (`buildDefaultMacro`: base amplia por
 *     distancia, pico único y taper por tier), anclado al evento.
 *
 * Pure function, no I/O. Always returns at least one mesocycle when the
 * date range is valid.
 */
export function buildMesocycleStructure(
  input: BuildMesocycleStructureInput,
): MesocycleDraft[] {
  const {
    start_date,
    end_date,
    event_date,
    methodology_id,
    methodologies,
    trainingPhases,
    event_distance,
    event_tier,
    recovery_cycle_weeks,
  } = input;

  const selectedMethodology = methodology_id
    ? methodologies.find((m) => m.id === methodology_id)
    : undefined;

  if (selectedMethodology && trainingPhases.length > 0) {
    const proposed = proposeMesocycleStructure({
      start_date,
      end_date,
      methodology_code: selectedMethodology.code as MethodologyCode,
      event_date: event_date || null,
      available_phases: trainingPhases,
      // FIX (audit/plan-olimpico-revision): antes NO se reenviaban — el taper
      // con metodología seleccionada salía SIEMPRE del ratio (~8-10% de las
      // semanas), nunca de la distancia real del evento. Ver resolveRaceWeeks
      // en propose-structure.ts para el porqué de la prioridad.
      event_distance: event_distance ?? null,
      event_tier: event_tier ?? "A",
      recovery_cycle_weeks: recovery_cycle_weeks ?? null,
      event_taper_days: input.event_taper_days ?? null,
    });
    if (proposed.length > 0) {
      // Sin texto por bloque A PROPÓSITO: el objetivo del bloque vive en UN
      // sitio, `mesocycles.coach_block_objective`, y lo escribe el entrenador.
      // El texto por fase (NOTES/BLOCK_NOTES de arriba, o NOTE_BY_PHASE vía
      // buildPostEventTail) es una SUGERENCIA de interfaz que se calcula al
      // pintar. Hasta el 12-oct viajaba como `notes` hacia `mesocycles.notes`
      // —la columna vieja del objetivo, retirada (20261012500300)—.
      const drafts: MesocycleDraft[] = proposed.map((p) => ({
        phase_code: p.phase_code,
        start_date: p.start_date,
        end_date: p.end_date,
      }));
      // `proposeMesocycleStructure` cierra en el evento; si el plan sigue
      // después, el hueco es la transición de fin de temporada (+ vuelta a
      // base si sobra), no un segundo ciclo.
      const last = drafts[drafts.length - 1];
      for (const tail of buildPostEventTail(last.end_date, end_date, input.event_transition_days ?? null)) {
        drafts.push({
          phase_code: resolvePhaseCode(tail.phase_code, trainingPhases),
          start_date: tail.start_date,
          end_date: tail.end_date,
        });
      }
      return drafts;
    }
    console.error(
      "[buildMesocycleStructure] proposeMesocycleStructure returned [] — usando el macro por defecto",
      {
        start_date,
        end_date,
        methodology_code: selectedMethodology.code,
        trainingPhases,
      },
    );
  }

  // Sin metodología: macro por defecto del proyecto, anclado al evento.
  // Mismo motivo que arriba: `buildAnchoredDefaultMacro` sigue computando
  // internamente el texto de NOTE_BY_PHASE (es un detalle interno suyo), pero
  // esta frontera hacia los diálogos de alta no lo reenvía.
  const { mesocycles } = buildAnchoredDefaultMacro({
    start_date,
    end_date,
    event_date,
    distance: input.event_distance ?? null,
    tier: input.event_tier ?? "A",
    recovery_cycle_weeks: recovery_cycle_weeks ?? null,
    taper_days: input.event_taper_days ?? null,
    transition_days: input.event_transition_days ?? null,
  });
  return mesocycles.map((m) => ({
    phase_code: resolvePhaseCode(m.phase_code, trainingPhases),
    start_date: m.start_date,
    end_date: m.end_date,
  }));
}
