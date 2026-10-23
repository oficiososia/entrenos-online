/**
 * compose-mesocycle.ts — NÚCLEO PURO del "copiloto compone un mesociclo entero
 * desde el objetivo" (Fase 1 del plan editable por copiloto).
 *
 * QUÉ HACE: dado un BRIEF de alto nivel {nº de semanas, carácter/modo, banda de
 * distancia}, PROPONE la rejilla ENTERA de un mesociclo — la ondulación de carga
 * semana a semana (CARGA/IMPACTO/REC/AJUSTE con su factor de volumen) MÁS la
 * distribución de zonas por semana — en vez de que el coach edite celda a celda.
 *
 * NO REINVENTA EL MOTOR: orquesta las piezas deterministas que YA existen:
 *   - `mesocycleWeekPlan` (mesocycle-progression.ts) → la ONDULACIÓN de carga
 *     intra-bloque (rampa → IMPACTO → REC; taper descendente; recuperación plana),
 *     re-anclada a media(trabajo)=1.0 para preservar el presupuesto de horas.
 *   - `applyBlockMode` (block-modes.ts) → las ZONAS del bloque según el MODO y la
 *     banda de distancia (base→Z1/Z2; calidad→Z3-Z4 en larga / Z5+ en corta;
 *     descarga→fácil; afinamiento→mantiene calidad), reusando applyZoneEmphasis
 *     (phase_sequence_factor + floor aeróbico + renormalización a 100).
 *   - `blockModeToEngineParams` → el `hoursMultiplier` del bloque (±12% base,
 *     -12% afinamiento, -30% descarga).
 *
 * PURA (sin BD, sin LLM, sin server-only): testeable directamente y reutilizable
 * por la tool `compose_mesocycle` (lib/ai/tools.ts), que sólo interpreta el texto
 * libre del coach → modo y envuelve esta salida en una propuesta Modo-B (el coach
 * acepta; nada se persiste aquí).
 *
 * [heuristica] Las MAGNITUDES heredan las de block-modes/mesocycle-progression
 * (multiplicadores de horas, rampa de rampa-del-ciclo.ts, taper 1.0→0.6, easing de
 * recuperación 0.25); la DIRECCIÓN está anclada a la doctrina de especificidad por
 * distancia (Cejuela/Esteve-Lanao; Muñoz 2014; Selles-Perez 2019) y a la teoría del
 * taper (Bosquet/Mujika). Ningún rationale marca estas magnitudes como [evidencia].
 */

import {
  applyBlockMode,
  type BlockMode,
  type BlockModeEngineParams,
} from "./block-modes";
import { mesocycleWeekPlan, type WeekPlan } from "./mesocycle-progression";
import {
  planPhaseFromTrainingPhaseCode,
  type PlanPhase,
} from "./discipline-volume";
import { isDeloadMicrocycleType } from "./microcycle-type-factors";
import { addDays, formatDate, parseDate } from "./utils";
import { renormalizeTo100, type ZoneTargets } from "./foto-copilot-helpers";
import type { MicrocycleType } from "../planning/peak-weeks";
import type {
  DistanceBand,
  MethodologyPhaseCode,
  ZoneTargetRow,
} from "./zone-emphasis";

export type { BlockMode } from "./block-modes";

// ---------------------------------------------------------------------------
// Plantilla base por defecto (fallback cuando el llamador no inyecta la real)
// ---------------------------------------------------------------------------

/**
 * Plantilla de zonas base GENÉRICA (pirámide aeróbica) que el motor modula con el
 * modo/fase/distancia. Se usa SÓLO cuando el llamador no pasa `baseZoneTargets`
 * (el brief no trae metodología/atleta). Al materializar el mesociclo, la
 * plantilla real de la metodología/disciplina del atleta
 * (`methodology_zone_templates`) SUSTITUYE esta base genérica.
 *
 * [heuristica] Un reparto plausible con las 3 bandas pobladas por encima del suelo
 * para que el modo pueda mover cada banda de forma visible. Suma 100.
 */
export const DEFAULT_BASE_ZONE_TARGETS: ZoneTargetRow[] = [
  { zone_code: "Z1", target_pct: 22 },
  { zone_code: "Z2", target_pct: 38 },
  { zone_code: "Z3", target_pct: 15 },
  { zone_code: "Z4", target_pct: 12 },
  { zone_code: "Z5", target_pct: 8 },
  { zone_code: "Z6", target_pct: 5 },
];

// ---------------------------------------------------------------------------
// Objetivo (texto libre del coach) → modo
// ---------------------------------------------------------------------------

/** Normaliza a minúsculas y sin diacríticos para el matching de palabras clave. */
function normalizeObjective(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

/**
 * Palabras clave por modo, EN ORDEN DE PRECEDENCIA (la primera que casa gana):
 *   afinamiento > descarga > calidad > base
 * El orden resuelve solapes reales: "afinar" gana a un "ritmo" incidental;
 * "descarga" gana a un "base" incidental; "calidad" gana a un "base" incidental.
 * Los patrones usan RAÍCES (aerob, recuper, especific, acumulac…) porque el texto
 * ya viene sin acentos; así "aeróbico"→"aerobico", "recuperación"→"recuperacion".
 */
const MODE_KEYWORDS: ReadonlyArray<{ mode: BlockMode; pattern: RegExp }> = [
  {
    mode: "afinamiento",
    pattern: /\b(afin|afinamiento|afinar|taper|tapering|puesta a punto|puesta punto|poner a punto|pulir|puntas?)\b/,
  },
  {
    mode: "descarga",
    pattern: /\b(descarga|descargar|descargas|deload|recuper|regenera|semana ligera|semana suave|bajar carga|bajar volumen|aliviar|asimilar)\b/,
  },
  {
    mode: "calidad",
    pattern: /\b(calidad|intensidad|intenso|especific|umbral|threshold|vo2|velocidad|series|tempo|ritmo|meter gas|sweet spot|sweetspot|potencia)\b/,
  },
  {
    mode: "base",
    pattern: /\b(base|aerob|volumen|fondo|acumulac|rodaje|kilometros|resistencia|construir)\b/,
  },
];

/**
 * Infiere el modo a partir del texto libre del coach. Determinista, pura.
 * Devuelve `null` si ninguna palabra clave casa (el llamador decide el fallback).
 */
export function inferBlockModeFromObjective(objective: string): BlockMode | null {
  const text = normalizeObjective(objective);
  if (!text.trim()) return null;
  for (const { mode, pattern } of MODE_KEYWORDS) {
    if (pattern.test(text)) return mode;
  }
  return null;
}

export type BlockModeSource = "objective_text" | "explicit" | "default";

/**
 * Resuelve el modo definitivo con la precedencia del task:
 *   1) si el `objective` de texto sugiere un modo → ese (source `objective_text`);
 *   2) si no, el `mode` explícito si se dio (source `explicit`);
 *   3) si tampoco, `base` como default sensato (source `default`).
 * El texto va primero porque es la señal PRIMARIA del coach; el `mode` explícito
 * es un override/pista secundaria.
 */
export function resolveBlockMode(
  objective: string,
  explicitMode?: BlockMode | null,
): { mode: BlockMode; source: BlockModeSource } {
  const inferred = inferBlockModeFromObjective(objective);
  if (inferred) return { mode: inferred, source: "objective_text" };
  if (explicitMode) return { mode: explicitMode, source: "explicit" };
  return { mode: "base", source: "default" };
}

// ---------------------------------------------------------------------------
// Modo → fases del motor (zonas y ondulación son vocabularios de fase distintos)
// ---------------------------------------------------------------------------

/**
 * Fase para el `phase_sequence_factor` de las ZONAS (applyBlockMode espera
 * MethodologyPhaseCode = base|build|peak|race). El modo es el carácter; esta fase
 * fija la tabla de secuencia (pirámide en base → polarización/ritmo en race):
 *   base→base, calidad→build, descarga→base (recuperación aeróbica),
 *   afinamiento→race (el taper vive junto a la competición, igual que la foto).
 */
export function modeToZonesPhase(mode: BlockMode): MethodologyPhaseCode {
  switch (mode) {
    case "base":
      return "base";
    case "calidad":
      return "build";
    case "descarga":
      return "base";
    case "afinamiento":
      return "race";
  }
}

/**
 * Fase para la ONDULACIÓN de carga (mesocycleWeekPlan espera PlanPhase). Selecciona
 * la FORMA del bloque semana a semana:
 *   base→base (4+1, acumulación larga), calidad→build (3+1),
 *   descarga→transition (recuperación plana: todas REC), afinamiento→taper
 *   (descendente hacia la competición). En bloques ≤5 semanas base/calidad
 *   comparten la rampa de pico único (rampa→IMPACTO→REC).
 */
export function modeToUndulationPhase(mode: BlockMode): PlanPhase {
  switch (mode) {
    case "base":
      return "base";
    case "calidad":
      return "build";
    case "descarga":
      return "transition";
    case "afinamiento":
      return "taper";
  }
}

// ---------------------------------------------------------------------------
// Easing aeróbico de las semanas de RECUPERACIÓN
// ---------------------------------------------------------------------------

/**
 * En una semana de RECUPERACIÓN (REC/RECU) no sólo baja el volumen: también se
 * suaviza la INTENSIDAD hacia el sustrato aeróbico. `RECOVERY_EASE_K` es la
 * fracción del peso de las bandas media+alta que se mueve a Z1/Z2 esa semana.
 * Las semanas de AJUSTE (taper de afinamiento) NO se suavizan: el afinamiento
 * MANTIENE la calidad (recorta volumen, sostiene intensidad). [heuristica].
 */
export const RECOVERY_EASE_K = 0.25;

function isLowZone(zone: string): boolean {
  return zone === "Z1" || zone === "Z2";
}

/** Semanas cuyas zonas se suavizan hacia lo aeróbico (deload real, no taper). */
function isRecoveryEaseType(t: MicrocycleType): boolean {
  return t === "REC" || t === "RECU";
}

/**
 * Mueve `k` (fracción, 0..1) del peso de las bandas media+alta hacia Z1/Z2,
 * repartido proporcionalmente al peso aeróbico existente. PRESERVA la suma (es un
 * trasvase, no un escalado) y es MONÓTONA (low sólo sube; mid/high sólo bajan), así
 * que nunca vulnera el suelo aeróbico. Pura; no muta la entrada. Si no hay zonas
 * aeróbicas a las que trasvasar, devuelve el reparto intacto (no puede "aerobizar"
 * lo que no tiene base).
 */
export function easeTowardAerobic(rows: ZoneTargetRow[], k: number): ZoneTargetRow[] {
  const clampK = Math.max(0, Math.min(1, Number.isFinite(k) ? k : 0));
  if (clampK === 0) return rows.map((r) => ({ ...r }));
  if (!rows.some((r) => isLowZone(r.zone_code))) return rows.map((r) => ({ ...r }));

  let moved = 0;
  const shifted = rows.map((r) => {
    if (isLowZone(r.zone_code)) return { ...r };
    const keep = r.target_pct * (1 - clampK);
    moved += r.target_pct - keep;
    return { zone_code: r.zone_code, target_pct: keep };
  });

  const lowRows = shifted.filter((r) => isLowZone(r.zone_code));
  const lowSum = lowRows.reduce((s, r) => s + r.target_pct, 0);
  return shifted.map((r) => {
    if (!isLowZone(r.zone_code)) return r;
    const share = lowSum > 0 ? r.target_pct / lowSum : 1 / lowRows.length;
    return {
      zone_code: r.zone_code,
      target_pct: Math.round((r.target_pct + moved * share) * 100) / 100,
    };
  });
}

// ---------------------------------------------------------------------------
// composeMesocycle — la rejilla ENTERA de un mesociclo
// ---------------------------------------------------------------------------

export interface ComposeMesocycleInput {
  /** Nº de microciclos (semanas) del mesociclo. */
  weeks: number;
  /** Carácter del bloque (ya resuelto por resolveBlockMode en la tool). */
  mode: BlockMode;
  /** Banda de distancia del objetivo. Default 'all' (genérico). */
  distanceBand?: DistanceBand;
  /** Disciplina del bloque (metadato del brief; no altera la base genérica). */
  discipline?: string | null;
  /**
   * Plantilla de zonas base a modular. Default DEFAULT_BASE_ZONE_TARGETS. Un
   * llamador con la metodología/disciplina del atleta puede inyectar la real.
   */
  baseZoneTargets?: ZoneTargetRow[];
}

export interface MesocycleWeek {
  /** 1-based, en orden. */
  weekIndex: number;
  /** Tipo de microciclo (CARGA/IMPACTO/REC/RECU/AJUSTE). */
  type: MicrocycleType;
  /** true si es semana de volumen reducido (REC/RECU/AJUSTE). */
  isDeload: boolean;
  /** Factor de volumen intra-bloque (media de semanas de trabajo = 1.0). */
  loadFactor: number;
  /** Volumen relativo de la semana = hoursMultiplier del modo × loadFactor. */
  relativeVolume: number;
  /** Distribución de zonas de ESTA semana (working = carácter del bloque; recuperación = suavizada). Suma ~100. */
  zoneTargets: ZoneTargetRow[];
}

export interface MesocycleComposition {
  weeks: number;
  mode: BlockMode;
  distanceBand: DistanceBand;
  discipline: string | null;
  /** Fase usada para el phase_sequence_factor de las zonas. */
  zonesPhase: MethodologyPhaseCode;
  /** Fase usada para la ondulación de carga. */
  undulationPhase: PlanPhase;
  /** Knob de horas del bloque (del modo): ±12% base, -12% afinamiento, -30% descarga. */
  hoursMultiplier: number;
  /** Knobs a los que se tradujo el modo (telemetría/rationale). */
  params: BlockModeEngineParams;
  /** Distribución de zonas de una semana de TRABAJO (el carácter del bloque). Suma ~100. */
  blockZoneTargets: ZoneTargetRow[];
  /** La rejilla: una entrada por semana, en orden. */
  microcycles: MesocycleWeek[];
}

/**
 * Compone la rejilla entera de UN mesociclo desde el brief. Determinista, pura.
 *
 * 1) ZONAS del bloque (carácter): applyBlockMode(modo, fase-de-zonas, distancia)
 *    sobre la plantilla base → `blockZoneTargets` + `hoursMultiplier`.
 * 2) ONDULACIÓN: mesocycleWeekPlan(weeks, fase-de-ondulación) → tipo + factor de
 *    volumen por semana.
 * 3) ZONAS por semana: las de trabajo llevan el carácter del bloque; las de
 *    RECUPERACIÓN (REC/RECU) se suavizan hacia lo aeróbico (las de AJUSTE del taper
 *    NO — el afinamiento mantiene la calidad).
 */
export function composeMesocycle(input: ComposeMesocycleInput): MesocycleComposition {
  const weeks = Math.max(0, Math.floor(input.weeks));
  const { mode } = input;
  const distanceBand: DistanceBand = input.distanceBand ?? "all";
  const discipline = input.discipline ?? null;
  const base = input.baseZoneTargets ?? DEFAULT_BASE_ZONE_TARGETS;

  const zonesPhase = modeToZonesPhase(mode);
  const undulationPhase = modeToUndulationPhase(mode);

  const block = applyBlockMode({ baseZoneTargets: base, phase: zonesPhase, mode, distanceBand });
  const blockZoneTargets = block.zoneTargets;
  const hoursMultiplier = block.hoursMultiplier;

  const weekPlans: WeekPlan[] = mesocycleWeekPlan(weeks, undulationPhase);

  const microcycles: MesocycleWeek[] = weekPlans.map((wp, i) => {
    const zoneTargets = isRecoveryEaseType(wp.type)
      ? easeTowardAerobic(blockZoneTargets, RECOVERY_EASE_K)
      : blockZoneTargets.map((r) => ({ ...r }));
    // isDeloadMicrocycleType (microcycle-type-factors.ts, FUENTE ÚNICA desde
    // el audit motores-duplicados 2026-08-11) en vez del inline REC/RECU/
    // AJUSTE que vivía aquí como una de las 4 copias del mismo criterio.
    const isDeload = isDeloadMicrocycleType(wp.type);
    return {
      weekIndex: i + 1,
      type: wp.type,
      isDeload,
      loadFactor: wp.hoursFactor,
      relativeVolume: Math.round(hoursMultiplier * wp.hoursFactor * 1000) / 1000,
      zoneTargets,
    };
  });

  return {
    weeks,
    mode,
    distanceBand,
    discipline,
    zonesPhase,
    undulationPhase,
    hoursMultiplier,
    params: block.params,
    blockZoneTargets,
    microcycles,
  };
}

// ---------------------------------------------------------------------------
// Adaptador `main` → contrato de MATERIALIZACIÓN (Fase 2, opción B2)
// ---------------------------------------------------------------------------

/*
 * `composeMesocycle` (arriba) es un tipo de ZONAS/CARÁCTER: describe la
 * ondulación de carga y las zonas por semana, pero NO conoce los datos VIVOS
 * que sólo se saben al ACEPTAR la propuesta (periodización, fase real, fecha de
 * inicio). El materializador (`materialize-composed-mesocycle.ts`) necesita un
 * contrato PERSISTIBLE con esos datos + `week_start` (lunes ISO) por semana.
 *
 * Este adaptador PURO combina la `MesocycleComposition` de `main` con los tres
 * datos vivos ({periodizationId, phaseCode, startDate}) y produce el
 * `ComposeMesocycleResult` que el materializador consume, sin tocar la
 * composición ni el tool que ya la usan. Es el "pegamento" de la opción B2 del
 * diseño (docs/specs/intencion-mesociclo/fase2-materializar-compose.md §3.2):
 * el materializador se porta casi sin cambios y todo el mapeo vive aquí.
 *
 * MAPA DE TIPOS (main `MesocycleWeek` → `ComposedWeekProposal`):
 *   weekIndex            → week_index
 *   (derivado)           → week_start = addDays(parseDate(startDate), i*7)
 *   type                 → type              (mismo MicrocycleType)
 *   isDeload             → is_deload
 *   loadFactor           → load_factor
 *   zoneTargets: Row[]   → targets: ZoneTargets (Record) vía zoneRowsToRecord + renormalizeTo100
 *   phaseCode (vivo)     → phase_code; plan_phase = planPhaseFromTrainingPhaseCode(phaseCode)
 *   startDate (vivo)     → start_date; end_date = último week_start + 6 días (domingo ISO)
 */

/** Convierte ZoneTargetRow[] → { Z1: n, ... }. Espejo de `zoneRowsToRecord` de tools.ts. */
export function zoneRowsToRecord(rows: ZoneTargetRow[]): ZoneTargets {
  const t: ZoneTargets = {};
  for (const r of rows) t[r.zone_code] = Math.round(r.target_pct * 10) / 10;
  return t;
}

/** Modo de forma del bloque (pico único vs tileado): mismo corte que mesocycleWeekPlan (n<=5). */
export type MesocycleComposeMode = "single_peak" | "tiled";

/** Una semana de la propuesta persistible (contrato que consume el materializador). */
export interface ComposedWeekProposal {
  /** 1-indexado dentro del mesociclo. */
  week_index: number;
  /** Lunes ISO (YYYY-MM-DD) de esa semana, derivado de startDate + i*7. */
  week_start: string;
  type: MicrocycleType;
  is_deload: boolean;
  /** Factor de horas/TSS re-anclado (media de semanas de trabajo = 1.0). */
  load_factor: number;
  /** % por zona de esta semana, o `null` si no había zonas que persistir (dispara el fallback). */
  targets: ZoneTargets | null;
}

/** Propuesta PERSISTIBLE de un mesociclo compuesto (datos vivos + rejilla). */
export interface ComposeMesocycleResult {
  periodization_id: string;
  phase_code: string;
  /** Meta-fase del motor derivada de phase_code. */
  plan_phase: PlanPhase;
  start_date: string;
  /** Domingo ISO de la última semana propuesta (start_date si weeks=0). */
  end_date: string;
  weeks: number;
  mode: MesocycleComposeMode;
  proposed: ComposedWeekProposal[];
  rationale: string | null;
}

export interface CompositionToProposalContext {
  /** UUID de la periodización a la que se añadiría el mesociclo. */
  periodizationId: string;
  /** Código real de fase (training_phases.code, español). */
  phaseCode: string;
  /** Lunes ISO (YYYY-MM-DD) de la primera semana del bloque. */
  startDate: string;
  /** Motivo para mostrar al coach en la card de propuesta. */
  rationale?: string | null;
}

/**
 * Adaptador PURO: `MesocycleComposition` (main) + datos vivos →
 * `ComposeMesocycleResult` (contrato de materialización). Determinista, sin BD.
 */
export function compositionToProposal(
  composition: MesocycleComposition,
  ctx: CompositionToProposalContext,
): ComposeMesocycleResult {
  const startDateObj = parseDate(ctx.startDate);

  const proposed: ComposedWeekProposal[] = composition.microcycles.map(
    (w, i) => {
      const record = zoneRowsToRecord(w.zoneTargets);
      const targets: ZoneTargets | null =
        Object.keys(record).length > 0 ? renormalizeTo100(record) : null;
      return {
        week_index: w.weekIndex,
        week_start: formatDate(addDays(startDateObj, i * 7)),
        type: w.type,
        is_deload: w.isDeload,
        load_factor: w.loadFactor,
        targets,
      };
    },
  );

  const endDate =
    proposed.length > 0
      ? formatDate(addDays(parseDate(proposed[proposed.length - 1]!.week_start), 6))
      : ctx.startDate;

  return {
    periodization_id: ctx.periodizationId,
    phase_code: ctx.phaseCode,
    plan_phase: planPhaseFromTrainingPhaseCode(ctx.phaseCode),
    start_date: ctx.startDate,
    end_date: endDate,
    weeks: proposed.length,
    mode: composition.weeks <= 5 ? "single_peak" : "tiled",
    proposed,
    rationale: ctx.rationale ?? null,
  };
}
