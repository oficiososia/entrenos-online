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
// Date helpers (UTC-noon, no imports needed — kept local for purity)
// ---------------------------------------------------------------------------

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

function formatIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysLocal(date: Date, n: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + n);
  return next;
}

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

/** Full weeks (rounded up) between two dates inclusive. */
function totalWeeks(start: Date, end: Date): number {
  const MS_PER_DAY = 86_400_000;
  const days = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1;
  return Math.max(1, Math.ceil(days / 7));
}

// ---------------------------------------------------------------------------
// Block Issurin special logic
// ---------------------------------------------------------------------------

interface RawBlock {
  meta: MetaPhase;
  blockLabel?: "accumulation" | "transmutation" | "realization";
  weeks: number;
}

function buildIssurínBlocks(totalW: number): RawBlock[] {
  // race is always 1 week
  const raceWeeks = Math.max(1, Math.round(totalW * 0.10));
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
// Core: distribute weeks by ratios into phases
// ---------------------------------------------------------------------------

function distributeWeeks(
  totalW: number,
  ratios: MethodologyRatios,
): { base: number; build: number; peak: number; race: number } {
  // race is min 1
  const race = Math.max(1, Math.round(totalW * ratios.race));

  // remaining after race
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
  const { start_date, end_date, methodology_code, event_date, available_phases } = input;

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
    rawBlocks = buildIssurínBlocks(totalW);
  } else {
    const ratios = RATIOS[methodology_code] ?? RATIOS.pyramidal;

    if (totalW < 4) {
      // Ultra-short: base + race only
      const raceW = Math.min(1, totalW);
      const baseW = Math.max(1, totalW - raceW);
      rawBlocks = [
        { meta: "base", weeks: baseW },
        { meta: "race", weeks: raceW },
      ];
    } else if (totalW < 8) {
      // Short: base + build + race
      const raceW = Math.max(1, Math.round(totalW * ratios.race));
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
      const dist = distributeWeeks(totalW, ratios);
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
  notes: string;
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
    });
    if (proposed.length > 0) {
      // `notes: ""` A PROPÓSITO (fusión "Objetivo del bloque"): antes se
      // reenviaba `p.notes`/`tail.notes` (el texto de NOTES/BLOCK_NOTES de
      // arriba, o el de NOTE_BY_PHASE vía buildPostEventTail) y ESO es lo que
      // terminaba en `mesocycles.notes` al crear el plan (ambos diálogos de
      // alta — new-periodization-dialog.tsx / conversational-periodization.tsx
      // — hacen `notes: m.notes.trim() ? m.notes.trim() : null` sin mostrarlo
      // nunca en pantalla) como si fuera contenido real del coach. Ya no: el
      // texto por fase pasó a ser una SUGERENCIA de interfaz
      // (NOTE_BY_PHASE, lib/periodization/build-default-macro.ts, ahora
      // exportado) que se calcula en el momento de pintar, no un dato que se
      // guarda al crear. `"".trim() ? … : null` en ambos diálogos convierte
      // esto en `null` de forma natural, sin tocar esos ficheros.
      const drafts: MesocycleDraft[] = proposed.map((p) => ({
        phase_code: p.phase_code,
        start_date: p.start_date,
        end_date: p.end_date,
        notes: "",
      }));
      // `proposeMesocycleStructure` cierra en el evento; si el plan sigue
      // después, el hueco es la transición de fin de temporada (+ vuelta a
      // base si sobra), no un segundo ciclo.
      const last = drafts[drafts.length - 1];
      for (const tail of buildPostEventTail(last.end_date, end_date)) {
        drafts.push({
          phase_code: resolvePhaseCode(tail.phase_code, trainingPhases),
          start_date: tail.start_date,
          end_date: tail.end_date,
          notes: "",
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
  // `notes: ""` — mismo motivo que arriba: `buildAnchoredDefaultMacro` sigue
  // computando internamente el texto de NOTE_BY_PHASE (build-default-macro.ts
  // lo sigue testeando/usando tal cual, es un detalle interno suyo), pero esta
  // frontera hacia los diálogos de alta ya no lo reenvía.
  const { mesocycles } = buildAnchoredDefaultMacro({
    start_date,
    end_date,
    event_date,
    distance: input.event_distance ?? null,
    tier: input.event_tier ?? "A",
  });
  return mesocycles.map((m) => ({
    phase_code: resolvePhaseCode(m.phase_code, trainingPhases),
    start_date: m.start_date,
    end_date: m.end_date,
    notes: "",
  }));
}
