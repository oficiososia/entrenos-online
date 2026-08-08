/**
 * plan-quality-battery.ts — Batería de calidad de planes semanales generados por
 * selectWorkoutsForMicrocycle contra el catálogo real de la DB.
 *
 * Evalúa 5 escenarios (metodología × fase × nivel × horas) con 6 criterios
 * deterministas (PASS / WARN / FAIL). Sin LLM — todo es verificable en la DB.
 *
 * Criterios:
 *   C1 — Completitud (% de slots con workoutId != null)
 *   C2 — Distribución de zonas vs. zone_targets de la metodología
 *   C3 — Horas totales dentro de ±15% del weekly_hours objetivo
 *   C4 — Separación de sesiones de alta intensidad (Z4+) ≥ 48 h, sin 3 días duros consecutivos
 *   C5 — Todos los slots caen en días disponibles
 *   C6 — Coherencia de peldaño (sin saltos de nivel dentro del mismo plan)
 *
 * Cleanup: finally garantizado por ID (no name-pattern matching).
 *
 * Uso:
 *   npm run eval:plan-quality-battery
 */

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { EVAL_FIXTURES } from "./fixtures";
import { createEvalRunContext, runCleanup, type EvalRunContext } from "./cleanup";
import {
  selectWorkoutsForMicrocycle,
  type WorkoutSelectorInput,
  type SelectedSlot,
} from "@/lib/planning/workout-selector";
import { seedMicrocycleZoneTargets } from "@/lib/methodologies/seed-zone-targets";
import { motorPhaseFromTrainingPhaseCode } from "@/lib/periodization/phase-map";
import {
  zoneDistributionFromStructure,
  mergeZoneDistributions,
  zoneTimePercents,
  zoneSecondsScaled,
} from "@/lib/planning/zone-distribution";

// ─── Fixtures ──────────────────────────────────────────────────────────────────

const ATHLETE_ID = EVAL_FIXTURES.athletes.advanced.athlete_id;

const RUN_NONCE = Date.now().toString(36);

// ─── Tipos de reporte ─────────────────────────────────────────────────────────

type CriterionStatus = "PASS" | "WARN" | "FAIL";

interface CriterionResult {
  id: string;
  name: string;
  status: CriterionStatus;
  detail: string;
  /** Valor numérico calculado (e.g., porcentaje de completitud, desviación de zonas). */
  value?: number;
}

interface ScenarioReport {
  id: string;
  label: string;
  criteria: CriterionResult[];
  aggregateScore: number; // 0-100: PASS=100, WARN=50, FAIL=0
  error?: string;
}

// ─── Definición de escenarios ─────────────────────────────────────────────────

interface BatteryScenario {
  id: string;
  label: string;
  methodologyCode: string;
  /** Código canónico de training_phases.code */
  phaseCode: string;
  /** training_phases.id según PHASE_ID_BY_CODE */
  phaseId: number;
  athleteLevelN: number;
  weeklyHours: number;
  availableDays: number[];
}

/** IDs de training_phases (según migrations y integration-planner.ts) */
const PHASE_ID_BY_CODE: Record<string, number> = {
  base: 1,
  especifico: 2,
  pico: 3,
  descarga: 4,
  transicion: 5,
};

const SCENARIOS: BatteryScenario[] = [
  {
    id: "SC1",
    label: "polarized_80_20 / base / N5 / 8h",
    methodologyCode: "polarized_80_20",
    phaseCode: "base",
    phaseId: PHASE_ID_BY_CODE["base"]!,
    athleteLevelN: 5,
    weeklyHours: 8,
    availableDays: [1, 3, 5, 7], // Lun, Mié, Vie, Dom
  },
  {
    id: "SC2",
    label: "polarized_80_20 / especifico(build) / N7 / 10h",
    methodologyCode: "polarized_80_20",
    phaseCode: "especifico",
    phaseId: PHASE_ID_BY_CODE["especifico"]!,
    athleteLevelN: 7,
    weeklyHours: 10,
    availableDays: [1, 2, 4, 6, 7], // Lun-Mar-Jue-Sáb-Dom
  },
  {
    id: "SC3",
    label: "threshold_sweet_spot / build / N6 / 6h",
    methodologyCode: "threshold_sweet_spot",
    phaseCode: "especifico",
    phaseId: PHASE_ID_BY_CODE["especifico"]!,
    athleteLevelN: 6,
    weeklyHours: 6,
    availableDays: [2, 4, 6], // Mar, Jue, Sáb
  },
  {
    id: "SC4",
    label: "pyramidal / peak / N8 / 12h",
    methodologyCode: "pyramidal",
    phaseCode: "pico",
    phaseId: PHASE_ID_BY_CODE["pico"]!,
    athleteLevelN: 8,
    weeklyHours: 12,
    availableDays: [1, 2, 3, 4, 5, 6, 7], // todos los días
  },
  {
    id: "SC5",
    label: "friel / base / N3 / 5h",
    methodologyCode: "friel",
    phaseCode: "base",
    phaseId: PHASE_ID_BY_CODE["base"]!,
    athleteLevelN: 3,
    weeklyHours: 5,
    availableDays: [1, 3, 5], // Lun, Mié, Vie
  },
];

/**
 * Matriz completa: 6 metodologías deterministas × 5 fases + escenarios de fallo.
 * Se activa con BATTERY_FULL=1. Sirve para ver el comportamiento del planner en
 * TODAS las fases y su tolerancia a entradas adversas.
 */
function buildMatrixScenarios(): BatteryScenario[] {
  const methodologies = [
    "polarized_80_20",
    "threshold_sweet_spot",
    "pyramidal",
    "friel",
    "block_issurin",
    "linear_matveyev",
    "daniels_vdot",
    "pfitzinger",
  ];
  const phases = ["base", "especifico", "pico", "descarga", "transicion"];
  const hoursByPhase: Record<string, number> = {
    base: 10,
    especifico: 10,
    pico: 8,
    descarga: 6,
    transicion: 5,
  };

  const out: BatteryScenario[] = [];
  let i = 1;
  for (const m of methodologies) {
    for (const p of phases) {
      out.push({
        id: `M${String(i++).padStart(2, "0")}`,
        label: `${m} / ${p} / N5 / ${hoursByPhase[p]}h`,
        methodologyCode: m,
        phaseCode: p,
        phaseId: PHASE_ID_BY_CODE[p]!,
        athleteLevelN: 5,
        weeklyHours: hoursByPhase[p]!,
        availableDays: [1, 2, 3, 4, 5, 6, 7],
      });
    }
  }

  // Escenarios de tolerancia a fallos (volumen extremo y edges)
  const faults: BatteryScenario[] = [
    { id: "F1", label: "polarized / base / 3h / 2 días (volumen mínimo)", methodologyCode: "polarized_80_20", phaseCode: "base", phaseId: 1, athleteLevelN: 2, weeklyHours: 3, availableDays: [2, 6] },
    { id: "F2", label: "polarized / base / 20h / 7 días (volumen alto)", methodologyCode: "polarized_80_20", phaseCode: "base", phaseId: 1, athleteLevelN: 9, weeklyHours: 20, availableDays: [1, 2, 3, 4, 5, 6, 7] },
    { id: "F3", label: "daniels_vdot / descarga / N3 / 4h / 3 días (running deload)", methodologyCode: "daniels_vdot", phaseCode: "descarga", phaseId: 4, athleteLevelN: 3, weeklyHours: 4, availableDays: [2, 4, 6] },
    { id: "F4", label: "pfitzinger / pico / N7 / 11h (running peak)", methodologyCode: "pfitzinger", phaseCode: "pico", phaseId: 3, athleteLevelN: 7, weeklyHours: 11, availableDays: [1, 2, 3, 4, 5, 6, 7] },
  ];

  return [...out, ...faults];
}

const ACTIVE_SCENARIOS: BatteryScenario[] = process.env.BATTERY_FULL
  ? buildMatrixScenarios()
  : SCENARIOS;

// ─── Helpers de fecha ─────────────────────────────────────────────────────────

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseIso(iso: string): Date {
  return new Date(iso + "T00:00:00.000Z");
}

function addDays(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
}

function isoMonday(iso: string): string {
  const d = parseIso(iso);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  d.setUTCDate(d.getUTCDate() - dow);
  return ymd(d);
}

// Ancla en el futuro para no interferir con datos reales
const ANCHOR_MONDAY = isoMonday("2028-01-10");

// ─── Setup de Supabase ────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySB = any;

function buildSupabaseClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY. " +
        "Run via `npm run eval:plan-quality-battery` (loads .env.local).",
    );
  }
  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false },
  });
}

// ─── Lookup de methodologyId por code ────────────────────────────────────────

async function fetchMethodologyId(
  supabase: SupabaseClient<Database>,
  code: string,
): Promise<string | null> {
  const sb = supabase as AnySB;
  const { data, error } = await sb
    .from("training_methodologies")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  if (error || !data) return null;
  return (data as { id: string }).id;
}

// ─── DB helpers (identicos a integration-planner.ts) ─────────────────────────

async function insertPeriodization(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  methodologyId: string,
  name: string,
  startDate: string,
  endDate: string,
): Promise<string> {
  const sb = supabase as AnySB;
  const { data, error } = await sb
    .from("periodizations")
    .insert({
      athlete_id: ATHLETE_ID,
      name,
      start_date: startDate,
      end_date: endDate,
      methodology_id: methodologyId,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`periodization insert: ${error?.message ?? "no row"}`);
  ctx.periodization_ids.add(data.id as string);
  return data.id as string;
}

async function insertMesocycle(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  periodizationId: string,
  phaseId: number,
  startDate: string,
  endDate: string,
): Promise<string> {
  const sb = supabase as AnySB;
  const { data, error } = await sb
    .from("mesocycles")
    .insert({
      periodization_id: periodizationId,
      phase_id: phaseId,
      start_date: startDate,
      end_date: endDate,
      order_index: 0,
      loading_pattern: "3+1",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`mesocycle insert: ${error?.message ?? "no row"}`);
  ctx.mesocycle_ids.add(data.id as string);
  return data.id as string;
}

async function insertMicrocycle(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  mesocycleId: string,
  weekStart: string,
): Promise<string> {
  const sb = supabase as AnySB;
  const { data, error } = await sb
    .from("microcycles")
    .insert({ mesocycle_id: mesocycleId, week_start: weekStart, intensity_target: null })
    .select("id")
    .single();
  if (error || !data) throw new Error(`microcycle insert: ${error?.message ?? "no row"}`);
  ctx.microcycle_ids.add(data.id as string);
  return data.id as string;
}

// ─── Monta el micro + zone_targets en la DB ───────────────────────────────────

interface MicroSetup {
  microcycleId: string;
  weekStart: string;
  zoneTargets: Array<{ zone_code: string; target_pct: number; is_manual_override: boolean }>;
}

async function buildMicro(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  scenario: BatteryScenario,
  methodologyId: string,
  scenarioOffset: number,
): Promise<MicroSetup> {
  const sb = supabase as AnySB;

  // Offsets únicos por escenario para no solapar periodos
  const weekStart = addDays(ANCHOR_MONDAY, scenarioOffset * 28);
  const mesoEnd = addDays(weekStart, 27);

  const periodizationId = await insertPeriodization(
    supabase,
    ctx,
    methodologyId,
    `EVAL-PQ-BAT-${scenario.id}-${RUN_NONCE}`,
    weekStart,
    mesoEnd,
  );

  const mesocycleId = await insertMesocycle(
    supabase,
    ctx,
    periodizationId,
    scenario.phaseId,
    weekStart,
    mesoEnd,
  );

  const microcycleId = await insertMicrocycle(supabase, ctx, mesocycleId, weekStart);

  // Sembrar zone_targets
  const mesoIdToPhaseCode = new Map([[mesocycleId, scenario.phaseCode]]);
  const seedResult = await seedMicrocycleZoneTargets(
    supabase,
    methodologyId,
    [{ id: microcycleId, mesocycle_id: mesocycleId }],
    mesoIdToPhaseCode,
  );

  if (seedResult.error) {
    console.warn(`  [${scenario.id}] seedMicrocycleZoneTargets warn: ${seedResult.error}`);
  }

  // Leer los zone_targets que quedaron en DB
  const { data: ztRows, error: ztErr } = await sb
    .from("microcycle_zone_targets")
    .select("zone_code, target_pct, is_manual_override")
    .eq("microcycle_id", microcycleId);
  if (ztErr) throw new Error(`zone_targets select: ${ztErr.message}`);

  const zoneTargets = (ztRows ?? []) as Array<{
    zone_code: string;
    target_pct: number;
    is_manual_override: boolean;
  }>;

  return { microcycleId, weekStart, zoneTargets };
}

// ─── Mapeo de phaseCode a WorkoutSelectorInput.phase ─────────────────────────

// Mapeo DB-code (espanol) -> meta-fase del motor. Reusa la funcion canonica
// para no divergir del path real (lib/ai/tools.ts).
const toSelectorPhase = motorPhaseFromTrainingPhaseCode;

// ─── CRITERIO C1 — Completitud ────────────────────────────────────────────────

/**
 * ¿Qué % de slots tienen workoutId != null?
 * FAIL si <50%, WARN si <80%, PASS si >=80%.
 * Superficie problemas de cobertura del catálogo.
 */
function evaluateC1(slots: SelectedSlot[]): CriterionResult {
  if (slots.length === 0) {
    return {
      id: "C1",
      name: "Completitud",
      status: "FAIL",
      detail: "El selector no generó ningún slot.",
      value: 0,
    };
  }
  const filled = slots.filter((s) => s.workoutId !== null).length;
  const pct = Math.round((filled / slots.length) * 100);
  const status: CriterionStatus = pct >= 80 ? "PASS" : pct >= 50 ? "WARN" : "FAIL";
  return {
    id: "C1",
    name: "Completitud",
    status,
    detail: `${filled}/${slots.length} slots con workoutId (${pct}%)`,
    value: pct,
  };
}

// ─── CRITERIO C2 — Distribución de zonas por TIEMPO-EN-ZONA ─────────────────

/**
 * ¿La distribución de TIEMPO-EN-ZONA real coincide con los zone_targets?
 *
 * Para cada slot con workoutId, obtiene la `structure` del workout de la DB,
 * calcula la distribución por segundos con `zoneDistributionFromStructure`
 * (usando slot.zoneCode como fallback), agrega todas las semanas con
 * `mergeZoneDistributions` y convierte a porcentajes con `zoneTimePercents`.
 *
 * Los zone_targets se interpretan como % de TIEMPO (no por nº sesiones).
 * Umbrales: PASS ≤15pp, WARN ≤30pp, FAIL >30pp.
 * Guard: <4 sesiones con estructura → muestra insuficiente, PASS.
 */
async function evaluateC2(
  supabase: SupabaseClient<Database>,
  slots: SelectedSlot[],
  zoneTargets: Array<{ zone_code: string; target_pct: number }>,
): Promise<CriterionResult> {
  if (zoneTargets.length === 0) {
    return {
      id: "C2",
      name: "Distribución de zonas (tiempo)",
      status: "WARN",
      detail: "Sin zone_targets en DB para esta metodología/fase — no evaluable.",
    };
  }

  const filledSlots = slots.filter((s) => s.workoutId !== null);
  if (filledSlots.length === 0) {
    return {
      id: "C2",
      name: "Distribución de zonas (tiempo)",
      status: "FAIL",
      detail: "Sin slots con workoutId; imposible evaluar distribución.",
    };
  }

  // Batch-fetch de structures por workoutId
  const sb = supabase as AnySB;
  const workoutIds = [...new Set(filledSlots.map((s) => s.workoutId as number))];
  const { data: workoutRows, error: wErr } = await sb
    .from("workouts")
    .select("id, structure")
    .in("id", workoutIds);

  if (wErr) {
    return {
      id: "C2",
      name: "Distribución de zonas (tiempo)",
      status: "WARN",
      detail: `Error fetching workout structures: ${wErr.message}`,
    };
  }

  const structureById = new Map<number, unknown>(
    (workoutRows ?? []).map((r: { id: number; structure: unknown }) => [r.id, r.structure]),
  );

  // Reparte la duración REAL de cada slot por sus proporciones de zona y suma en
  // SEGUNDOS. Así natación (modelada por metros) y carrera/ciclismo (por segundos)
  // cuentan por igual — evita el sesgo de que las series de natación, sin
  // duration_s, aporten 0s y desaparezcan del % (hallazgo de la integración).
  const zoneSeconds: Record<string, number> = {};
  let totalSeconds = 0;
  let usableSlots = 0;
  for (const s of filledSlots) {
    const raw = structureById.get(s.workoutId as number);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dist = zoneDistributionFromStructure(raw as any, s.zoneCode);
    if (dist.totalSeconds <= 0 && dist.totalMeters <= 0) continue; // sin estructura
    usableSlots++;
    const secs = zoneSecondsScaled(dist, s.plannedDurationSeconds);
    for (const [z, v] of Object.entries(secs)) {
      zoneSeconds[z] = (zoneSeconds[z] ?? 0) + v;
      totalSeconds += v;
    }
  }

  if (usableSlots < 4) {
    return {
      id: "C2",
      name: "Distribución de zonas (tiempo)",
      status: "PASS",
      detail: `Solo ${usableSlots} sesión(es) con estructura; muestra insuficiente para evaluar TID por tiempo (se omite).`,
    };
  }

  const realPercents: Record<string, number> = {};
  if (totalSeconds > 0) {
    for (const [z, v] of Object.entries(zoneSeconds)) realPercents[z] = (v / totalSeconds) * 100;
  }

  // Normalizar targets (target_pct ya es 0-100)
  const targetSum = zoneTargets.reduce((s, t) => s + t.target_pct, 0);
  const targetByZone: Record<string, number> = {};
  for (const t of zoneTargets) {
    targetByZone[t.zone_code] = targetSum > 0 ? (t.target_pct / targetSum) * 100 : 0;
  }

  // Desvíos por zona presente en target (ignorar zonas <1%)
  const deviations: number[] = [];
  const deviationDetails: string[] = [];
  for (const [zone, targetPct] of Object.entries(targetByZone)) {
    if (targetPct < 1) continue;
    const realPct = realPercents[zone] ?? 0;
    const devPp = Math.abs(realPct - targetPct);
    deviations.push(devPp);
    if (devPp > 10) {
      deviationDetails.push(
        `${zone}: real=${realPct.toFixed(0)}% vs target=${targetPct.toFixed(0)}% (Δ${devPp.toFixed(0)}pp)`,
      );
    }
  }

  const avgDev =
    deviations.length > 0 ? deviations.reduce((s, x) => s + x, 0) / deviations.length : 0;

  // El GATE compara por BANDAS fisiológicas (LIT/MIT/HIT), que es la unidad en la
  // que la doctrina define polarizado/piramidal/umbral (Seiler/Cejuela hablan de
  // fácil/media/alta, no de Z1 vs Z2). El eje Z1-vs-Z2 NO es discriminante: los
  // calentamientos, enfriamientos y descansos entre intervalos miden como Z1, así
  // que un "80% fácil" real sale Z1-dominante aunque el template lo idealice en Z2.
  // Comparar zona-a-zona daba FALSOS FAIL en planes correctos (polarizado/piramidal).
  const BANDS: Array<[string, string[]]> = [
    ["fácil (Z1-Z2)", ["Z1", "Z2"]],
    ["media (Z3-Z5)", ["Z3", "Z4", "Z5"]],
    ["alta (Z6-Z8)", ["Z6", "Z7", "Z8"]],
  ];
  const bandDetails: string[] = [];
  let bandMaxDev = 0;
  for (const [label, zones] of BANDS) {
    const realBand = zones.reduce((s, z) => s + (realPercents[z] ?? 0), 0);
    const targetBand = zones.reduce((s, z) => s + (targetByZone[z] ?? 0), 0);
    if (targetBand < 1 && realBand < 1) continue;
    const dev = Math.abs(realBand - targetBand);
    bandMaxDev = Math.max(bandMaxDev, dev);
    if (dev > 8) {
      bandDetails.push(
        `${label}: real=${realBand.toFixed(0)}% vs target=${targetBand.toFixed(0)}% (Δ${dev.toFixed(0)}pp)`,
      );
    }
  }
  // Gate de doctrina POR BANDA: FAIL si una banda se desvía >20pp; WARN >12pp.
  // Un reparto Z1/Z2 distinto dentro de "fácil" ya no penaliza; sí penaliza que
  // falte intensidad (media/alta a 0) o que sobre HIT.
  const status: CriterionStatus = bandMaxDev > 20 ? "FAIL" : bandMaxDev > 12 ? "WARN" : "PASS";
  const maxDev = deviations.length > 0 ? Math.max(...deviations) : 0;

  // Resumen de distribución real por zona (informativo)
  const realSummary = Object.entries(realPercents)
    .filter(([, v]) => v >= 1)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([z, v]) => `${z}=${v.toFixed(0)}%`)
    .join(" ");

  const detail =
    `TID tiempo real: ${realSummary || "sin datos"}. Gate por banda LIT/MIT/HIT: Δmáx=${bandMaxDev.toFixed(0)}pp` +
    (bandDetails.length > 0 ? ` (${bandDetails.join(", ")})` : "") +
    ` · desvío medio por zona=${avgDev.toFixed(1)}pp (Δmáx zona=${maxDev.toFixed(0)}pp)` +
    (deviationDetails.length > 0 ? `. Zonas con mayor desvío: ${deviationDetails.join(", ")}` : "");

  // value = desviación de BANDA máxima (lo que decide el gate).
  return { id: "C2", name: "Distribución de zonas (tiempo)", status, detail, value: bandMaxDev };
}

// ─── CRITERIO C3 — Horas totales ─────────────────────────────────────────────

/**
 * ¿La suma de duraciones de slots está dentro de ±15% del weekly_hours objetivo?
 * Si hay slots sin workoutId, reporta cobertura insuficiente como WARN.
 */
function evaluateC3(slots: SelectedSlot[], weeklyHours: number): CriterionResult {
  const filledSlots = slots.filter((s) => s.workoutId !== null);
  const totalSeconds = filledSlots.reduce((s, sl) => s + sl.plannedDurationSeconds, 0);
  const totalHours = totalSeconds / 3600;
  const targetHours = weeklyHours;
  const deviation = Math.abs(totalHours - targetHours) / Math.max(targetHours, 0.1);
  const deviationPct = Math.round(deviation * 100);

  const nullSlots = slots.length - filledSlots.length;
  const hasNullSlots = nullSlots > 0;

  if (hasNullSlots && filledSlots.length === 0) {
    return {
      id: "C3",
      name: "Horas totales",
      status: "FAIL",
      detail: `0h generadas vs ${targetHours}h objetivo. Cobertura insuficiente (${nullSlots} slots sin match).`,
      value: 0,
    };
  }

  let status: CriterionStatus;
  let detail: string;

  if (hasNullSlots) {
    status = "WARN";
    detail = `${totalHours.toFixed(1)}h generadas (${deviationPct}% desvío vs ${targetHours}h), pero ${nullSlots} slot(s) sin workoutId — cobertura parcial.`;
  } else if (deviationPct <= 15) {
    status = "PASS";
    detail = `${totalHours.toFixed(1)}h generadas vs ${targetHours}h objetivo (desvío ${deviationPct}%).`;
  } else {
    status = "WARN";
    detail = `${totalHours.toFixed(1)}h generadas vs ${targetHours}h objetivo (desvío ${deviationPct}% > 15%).`;
  }

  return { id: "C3", name: "Horas totales", status, detail, value: deviationPct };
}

// ─── CRITERIO C4 — Separación sesiones de alta intensidad ────────────────────

/**
 * ¿Las sesiones Z4+ están separadas por ≥48h?
 * ¿No hay 3 días duros (Z4+) consecutivos?
 * FAIL si alguna violación. PASS si ninguna.
 *
 * dayOfWeek es 1-7 (Lun=1, Dom=7). La distancia en días entre dos slots es
 * el valor absoluto de la diferencia de dayOfWeek.
 */
function evaluateC4(slots: SelectedSlot[], weekStart: string): CriterionResult {
  const HIGH_INTENSITY_ZONES = new Set(["Z4", "Z5", "Z6", "Z7", "Z8"]);

  const hardSlots = slots
    .filter((s) => s.workoutId !== null && HIGH_INTENSITY_ZONES.has(s.zoneCode))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek);

  if (hardSlots.length === 0) {
    return {
      id: "C4",
      name: "Separación sesiones intensas (Z4+)",
      status: "PASS",
      detail: "Sin sesiones Z4+ en el plan — no aplica la verificación de separación.",
    };
  }

  const violations: string[] = [];

  // Verificar ≥48h entre sesiones duras consecutivas (2 días en semana de 7)
  for (let i = 1; i < hardSlots.length; i++) {
    const prev = hardSlots[i - 1]!;
    const curr = hardSlots[i]!;
    const gapDays = curr.dayOfWeek - prev.dayOfWeek;
    if (gapDays < 2) {
      violations.push(
        `Z4+ el día ${prev.dayOfWeek} y el día ${curr.dayOfWeek} (gap=${gapDays} día(s) < 2 requeridos)`,
      );
    }
  }

  // Verificar que no haya 3 días duros consecutivos
  if (hardSlots.length >= 3) {
    for (let i = 2; i < hardSlots.length; i++) {
      const a = hardSlots[i - 2]!;
      const b = hardSlots[i - 1]!;
      const c = hardSlots[i]!;
      const gapAB = b.dayOfWeek - a.dayOfWeek;
      const gapBC = c.dayOfWeek - b.dayOfWeek;
      if (gapAB === 1 && gapBC === 1) {
        violations.push(
          `3 días Z4+ consecutivos: días ${a.dayOfWeek}, ${b.dayOfWeek}, ${c.dayOfWeek}`,
        );
      }
    }
  }

  const hardDays = hardSlots.map((s) => `día ${s.dayOfWeek} (${s.zoneCode})`).join(", ");

  if (violations.length > 0) {
    return {
      id: "C4",
      name: "Separación sesiones intensas (Z4+)",
      status: "FAIL",
      detail: `Violaciones: ${violations.join("; ")}. Sesiones duras: ${hardDays}`,
    };
  }

  return {
    id: "C4",
    name: "Separación sesiones intensas (Z4+)",
    status: "PASS",
    detail: `${hardSlots.length} sesión(es) Z4+ correctamente separadas: ${hardDays}`,
  };
}

// ─── CRITERIO C5 — Días disponibles ──────────────────────────────────────────

/**
 * ¿Todos los slots caen en días disponibles (availableDays)?
 */
function evaluateC5(slots: SelectedSlot[], availableDays: number[]): CriterionResult {
  const availableSet = new Set(availableDays);
  const violations = slots.filter((s) => !availableSet.has(s.dayOfWeek));

  if (violations.length === 0) {
    return {
      id: "C5",
      name: "Días disponibles",
      status: "PASS",
      detail: `${slots.length} slots, todos en días disponibles [${availableDays.join(",")}].`,
    };
  }

  return {
    id: "C5",
    name: "Días disponibles",
    status: "FAIL",
    detail: `${violations.length} slot(s) fuera de días disponibles: ${violations
      .map((s) => `día ${s.dayOfWeek} (${s.zoneCode})`)
      .join(", ")}`,
  };
}

// ─── CRITERIO C6 — Coherencia de peldaño ─────────────────────────────────────

/**
 * Para slots con familyId != null: ¿hay saltos de peldaño (|diff| > 2) entre
 * slots de la misma familia dentro del mismo plan?
 * PASS si coherente. WARN si hay saltos pero menores a 3. FAIL si hay saltos >=3.
 *
 * Si no hay familias asignadas: WARN (sin datos para verificar).
 */
function evaluateC6(slots: SelectedSlot[]): CriterionResult {
  const slotsWithFamily = slots.filter(
    (s) => s.familyId !== null && s.peldanoLevel !== null && s.workoutId !== null,
  );

  if (slotsWithFamily.length === 0) {
    return {
      id: "C6",
      name: "Coherencia de peldaño",
      status: "WARN",
      detail: "Sin slots con familia asignada — no se puede verificar la progresión de peldaño.",
    };
  }

  // Agrupar por familia
  const byFamily = new Map<string, SelectedSlot[]>();
  for (const s of slotsWithFamily) {
    const fid = s.familyId!;
    const group = byFamily.get(fid) ?? [];
    group.push(s);
    byFamily.set(fid, group);
  }

  const hardJumps: string[] = [];
  const softJumps: string[] = [];

  for (const [familyId, familySlots] of byFamily) {
    if (familySlots.length < 2) continue;
    const levels = familySlots.map((s) => s.peldanoLevel!).sort((a, b) => a - b);
    const maxLevel = levels[levels.length - 1]!;
    const minLevel = levels[0]!;
    const jump = maxLevel - minLevel;

    if (jump >= 3) {
      hardJumps.push(`familia ${familyId.slice(0, 8)}: salto de ${jump} peldaños (N${minLevel}→N${maxLevel})`);
    } else if (jump === 2) {
      softJumps.push(`familia ${familyId.slice(0, 8)}: salto de ${jump} peldaños (N${minLevel}→N${maxLevel})`);
    }
  }

  if (hardJumps.length > 0) {
    return {
      id: "C6",
      name: "Coherencia de peldaño",
      status: "FAIL",
      detail: `Saltos de peldaño excesivos: ${hardJumps.join("; ")}`,
    };
  }

  if (softJumps.length > 0) {
    return {
      id: "C6",
      name: "Coherencia de peldaño",
      status: "WARN",
      detail: `Saltos de peldaño moderados (${softJumps.join("; ")}). Familias con familia: ${slotsWithFamily.length} slots.`,
    };
  }

  return {
    id: "C6",
    name: "Coherencia de peldaño",
    status: "PASS",
    detail: `${slotsWithFamily.length} slot(s) con familia dentro de rango de peldaño coherente.`,
  };
}

// ─── Puntuación agregada ──────────────────────────────────────────────────────

function aggregateScore(criteria: CriterionResult[]): number {
  if (criteria.length === 0) return 0;
  const scores: number[] = criteria.map((c) =>
    c.status === "PASS" ? 100 : c.status === "WARN" ? 50 : 0,
  );
  return Math.round(scores.reduce((s, x) => s + x, 0) / scores.length);
}

// ─── Ejecutar un escenario ────────────────────────────────────────────────────

async function runScenario(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  scenario: BatteryScenario,
  methodologyId: string,
  scenarioOffset: number,
): Promise<ScenarioReport> {
  console.log(`\n[${scenario.id}] ${scenario.label}`);

  let micro: MicroSetup;
  let slots: SelectedSlot[];
  let warnings: string[];

  try {
    micro = await buildMicro(supabase, ctx, scenario, methodologyId, scenarioOffset);
    console.log(
      `  micro=${micro.microcycleId.slice(0, 8)}… zoneTargets=${micro.zoneTargets.length} weekStart=${micro.weekStart}`,
    );

    // WorkoutSelectorInput completo
    const selectorInput: WorkoutSelectorInput = {
      athleteId: ATHLETE_ID,
      microcycleId: micro.microcycleId,
      phase: toSelectorPhase(scenario.phaseCode),
      methodologyId,
      methodologyCode: scenario.methodologyCode,
      availableDays: scenario.availableDays,
      weeklyHours: scenario.weeklyHours,
      zoneTargets: micro.zoneTargets,
      recentWorkoutIds: new Set<number>(),
      athleteLevelN: scenario.athleteLevelN,
      isDeloadWeek: false,
    };

    const output = await selectWorkoutsForMicrocycle(selectorInput, supabase);
    slots = output.slots;
    warnings = output.warnings;

    console.log(`  slots=${slots.length} warnings=${warnings.length}`);
    if (warnings.length > 0) {
      console.log(`  Warnings del selector: ${warnings.join(", ")}`);
    }
    // Carga ECO (Cejuela) de la semana — moneda de carga multidisciplina.
    const ecoByDisc = Object.entries(output.eco.byDiscipline)
      .filter(([, v]) => v > 0)
      .map(([d, v]) => `${d}:${v}`)
      .join(" ");
    console.log(`  ECO=${output.eco.totalEco}${ecoByDisc ? ` (${ecoByDisc})` : ""}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  [ERROR] ${msg}`);
    return {
      id: scenario.id,
      label: scenario.label,
      criteria: [],
      aggregateScore: 0,
      error: msg,
    };
  }

  // Evaluar los 6 criterios (C2 es async — requiere fetch de structures)
  const criteria: CriterionResult[] = [
    evaluateC1(slots),
    await evaluateC2(supabase, slots, micro.zoneTargets),
    evaluateC3(slots, scenario.weeklyHours),
    evaluateC4(slots, micro.weekStart),
    evaluateC5(slots, scenario.availableDays),
    evaluateC6(slots),
  ];

  // Imprimir tabla de criterios
  for (const c of criteria) {
    const icon = c.status === "PASS" ? "✓" : c.status === "WARN" ? "!" : "✗";
    console.log(`  ${icon} ${c.id} [${c.status}] ${c.name}: ${c.detail}`);
  }

  const score = aggregateScore(criteria);
  console.log(`  → Score agregado: ${score}/100`);

  return {
    id: scenario.id,
    label: scenario.label,
    criteria,
    aggregateScore: score,
  };
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=== Plan Quality Battery — selectWorkoutsForMicrocycle vs catálogo real ===");
  console.log(`Run nonce: ${RUN_NONCE}\n`);

  const supabase = buildSupabaseClient();
  const ctx = createEvalRunContext();
  const reports: ScenarioReport[] = [];
  const start = Date.now();

  try {
    // ── Lookup de IDs de metodologías ──────────────────────────────────────────
    // Agrupamos por code para no hacer redundantes queries
    const uniqueCodes = [...new Set(ACTIVE_SCENARIOS.map((s) => s.methodologyCode))];
    const methodologyIdByCode = new Map<string, string>();

    for (const code of uniqueCodes) {
      const id = await fetchMethodologyId(supabase, code);
      if (!id) {
        console.warn(`[setup] WARN: metodología '${code}' no encontrada en la DB. Los escenarios que la usan serán marcados como error.`);
      } else {
        methodologyIdByCode.set(code, id);
        console.log(`[setup] metodología '${code}' → ${id.slice(0, 8)}…`);
      }
    }

    // ── Ejecutar escenarios ────────────────────────────────────────────────────
    for (let i = 0; i < ACTIVE_SCENARIOS.length; i++) {
      const scenario = ACTIVE_SCENARIOS[i]!;
      const methodologyId = methodologyIdByCode.get(scenario.methodologyCode);

      if (!methodologyId) {
        reports.push({
          id: scenario.id,
          label: scenario.label,
          criteria: [],
          aggregateScore: 0,
          error: `metodología '${scenario.methodologyCode}' no encontrada en la DB`,
        });
        continue;
      }

      try {
        const report = await runScenario(supabase, ctx, scenario, methodologyId, i);
        reports.push(report);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[${scenario.id}] Error inesperado: ${msg}`);
        reports.push({
          id: scenario.id,
          label: scenario.label,
          criteria: [],
          aggregateScore: 0,
          error: msg,
        });
      }
    }
  } finally {
    // ── Cleanup garantizado por ID ─────────────────────────────────────────────
    console.log("\n[cleanup] Eliminando artefactos del run...");
    const cleanup = await runCleanup(supabase, ctx);
    console.log(
      `[cleanup] periodizations=${cleanup.periodizations_deleted} mesocycles=${cleanup.mesocycles_deleted} ` +
        `microcycles=${cleanup.microcycles_deleted} assignments=${cleanup.assignments_deleted} ` +
        `proposals=${cleanup.proposals_deleted}`,
    );
    if (cleanup.errors.length > 0) console.error("[cleanup] ERRORS:", cleanup.errors);
    if (cleanup.skipped_unknown_ids.length > 0)
      console.warn("[cleanup] skipped untracked ids:", cleanup.skipped_unknown_ids);
  }

  // ─── Resumen ──────────────────────────────────────────────────────────────────

  console.log("\n" + "=".repeat(72));
  console.log("RESUMEN DE BATERÍA");
  console.log("=".repeat(72));

  // Conteos por criterio
  const criterionCounts: Record<string, { pass: number; warn: number; fail: number }> = {};
  for (const r of reports) {
    for (const c of r.criteria) {
      if (!criterionCounts[c.id]) criterionCounts[c.id] = { pass: 0, warn: 0, fail: 0 };
      if (c.status === "PASS") criterionCounts[c.id]!.pass++;
      else if (c.status === "WARN") criterionCounts[c.id]!.warn++;
      else criterionCounts[c.id]!.fail++;
    }
  }

  console.log("\nPor escenario:");
  for (const r of reports) {
    const passCount = r.criteria.filter((c) => c.status === "PASS").length;
    const warnCount = r.criteria.filter((c) => c.status === "WARN").length;
    const failCount = r.criteria.filter((c) => c.status === "FAIL").length;
    const errorStr = r.error ? ` ERROR: ${r.error}` : "";
    console.log(
      `  ${r.id.padEnd(4)} ${r.label.padEnd(45)} ` +
        `score=${r.aggregateScore.toString().padStart(3)}/100 ` +
        `[PASS:${passCount} WARN:${warnCount} FAIL:${failCount}]${errorStr}`,
    );
  }

  if (Object.keys(criterionCounts).length > 0) {
    console.log("\nPor criterio (agrupado):");
    for (const [id, counts] of Object.entries(criterionCounts)) {
      const total = counts.pass + counts.warn + counts.fail;
      const label = id === "C1"
        ? "Completitud"
        : id === "C2"
          ? "Distribución de zonas"
          : id === "C3"
            ? "Horas totales"
            : id === "C4"
              ? "Separación Z4+"
              : id === "C5"
                ? "Días disponibles"
                : "Coherencia de peldaño";
      console.log(
        `  ${id} ${label.padEnd(26)} PASS:${counts.pass}/${total} WARN:${counts.warn}/${total} FAIL:${counts.fail}/${total}`,
      );
    }
  }

  // Problemas sistémicos (criterios con FAIL en >1 escenario)
  const systemicProblems: string[] = [];
  for (const [id, counts] of Object.entries(criterionCounts)) {
    if (counts.fail >= 2) {
      systemicProblems.push(`${id} falla en ${counts.fail} escenarios`);
    }
    if (counts.fail === 0 && counts.warn >= 3) {
      systemicProblems.push(`${id} genera WARN en ${counts.warn} escenarios (revisar)`);
    }
  }
  if (systemicProblems.length > 0) {
    console.log("\nPROBLEMAS SISTÉMICOS:");
    for (const p of systemicProblems) console.log(`  ⚠ ${p}`);
  } else {
    console.log("\nSin problemas sistémicos identificados.");
  }

  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  const avgScore =
    reports.length > 0
      ? Math.round(reports.reduce((s, r) => s + r.aggregateScore, 0) / reports.length)
      : 0;
  console.log(`\nScore promedio: ${avgScore}/100 — ${reports.length} escenarios — ${elapsed}s`);

  // ─── Dump JSON ────────────────────────────────────────────────────────────────

  const outPath = "scripts/eval/_plan-quality-report.json";
  const jsonReport = {
    run_nonce: RUN_NONCE,
    timestamp: new Date().toISOString(),
    elapsed_s: Number(elapsed),
    avg_score: avgScore,
    systemic_problems: systemicProblems,
    scenarios: reports.map((r) => ({
      id: r.id,
      label: r.label,
      aggregate_score: r.aggregateScore,
      error: r.error ?? null,
      criteria: r.criteria.map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status,
        detail: c.detail,
        value: c.value ?? null,
      })),
    })),
  };

  writeFileSync(outPath, JSON.stringify(jsonReport, null, 2), "utf8");
  console.log(`\nInforme detallado → ${outPath}`);

  // Exit code no-cero si hay FAILs sistémicos
  const hasSystemicFails = systemicProblems.some((p) => p.includes("falla en"));
  if (hasSystemicFails) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Fatal battery error:", err);
  process.exit(1);
});
