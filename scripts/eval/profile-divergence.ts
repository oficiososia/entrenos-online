/**
 * profile-divergence.ts — Baseline de homogeneizacion entre perfiles opuestos.
 *
 * Fase 1 de docs/specs/copiloto-individualizacion/plan-implementacion.md:
 * "Crear scripts/eval/profile-divergence.ts (§2.6 de diseno.md) con los dos
 * perfiles opuestos; registrar baseline (esperado ~0,013) ANTES de tocar el
 * motor."
 *
 * Que mide: genera dos planes headless (mismo camino DETERMINISTA que
 * macro-quality-battery.ts: distributeMesocycles + computePeakWeeks +
 * computeTssInverse + methodology_zone_templates de solo lectura) para dos
 * perfiles de atleta DELIBERADAMENTE opuestos, con las MISMAS horas semanales,
 * y mide la distancia L1 normalizada entre sus PlanVector (misma metrica que
 * D1-D4 de macro-quality-battery: vectorDistance).
 *
 * Perfil A -- "polarizado, limitador bici, CTL alto, avanzado":
 *   metodologia polarized_80_20, performance_limiter_bike (informativo, el
 *   motor de Fase 2 aun no lo consume), CTL actual/objetivo altos, nivel
 *   avanzado (N8).
 * Perfil B -- "threshold, limitador nado, CTL bajo, novato":
 *   metodologia threshold_sweet_spot, performance_limiter_swim (informativo),
 *   CTL actual/objetivo bajos, nivel novato (N3).
 * Mismas horas semanales (9h) para aislar el efecto de metodologia/nivel/CTL
 * del efecto de volumen.
 *
 * IMPORTANTE (honestidad del baseline): a fecha de Fase 1, el motor NO
 * consume todavia performance_limiter_* ni aplica el sesgo proporcional D-A
 * (eso es Fase 2). Este script mide la divergencia que el motor YA produce
 * hoy (por metodologia + CTL/rampa + nivel via edad/ninguna otra señal), que
 * es precisamente la homogeneizacion que Fase 2-3 deben romper. El baseline
 * ~0,013 es la foto ANTES de esas fases; no se espera que suba solo por
 * escribir este script.
 *
 * Umbral: la meta de V1 (Fase 3) es superar 0,15 (parametros-y-variables.md
 * #8, plan-implementacion.md Fase 3). Se expone como constante configurable
 * pero el assert queda comentado: NO debe fallar en Fase 1, es un test de
 * MEDICION, no de gate todavia.
 *
 * Uso:
 *   npm run eval:profile-divergence
 *   ENABLE_MACRO_JUDGE=0 npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/profile-divergence.ts
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  distributeMesocycles,
  type MesocyclePlan,
  type GoalEventForDistrib,
} from "@/lib/orchestrator/macro-pipeline";
import { computePeakWeeks, type WeekSlot } from "@/lib/planning/peak-weeks";
import { computeTssInverse } from "@/lib/planning/tss-inverse";
import type { EventDistance } from "@/lib/planning/event-windows";
import type { MethodologyCode } from "@/lib/methodologies/queries";
import { createEvalRunContext, runCleanup } from "./cleanup";

// ─── Umbral objetivo de V1 (NO gate todavia, ver cabecera) ─────────────────────

/** Objetivo de divergencia declarado para el cierre de Fase 3 (V1). No se usa como assert aqui. */
const V1_TARGET_DIVERGENCE = 0.15;

/** Baseline esperado en Fase 1, antes de tocar el motor (Fases 2-3). */
const EXPECTED_BASELINE = 0.013;

// ─── phaseMap (igual que macro-quality-battery.ts / macro-structure.ts) ────────

const PHASE_MAP = new Map<string, number>([
  ["base", 1],
  ["build", 2],
  ["peak", 3],
  ["race", 4],
  ["transition", 5],
  ["maintenance", 6],
  ["taper", 3],
]);

const MS = 86_400_000;
function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const ms = Date.UTC(y!, m! - 1, d!) + n * MS;
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

const START = "2027-01-04"; // un lunes

// ─── Perfil de atleta (vector rico informativo, no todo lo consume el motor aun) ─

interface AthleteProfile {
  id: string;
  label: string;
  weeks: number;
  distance: EventDistance;
  methodology: MethodologyCode;
  weekly_hours: number;
  ctl_actual: number;
  ctl_objetivo: number;
  athlete_age: number | null;
  athlete_level: number;
  /** Informativo (Fase 2 lo consumira via D-A); no es input de distributeMesocycles hoy. */
  performance_limiter: "vo2max" | "economy" | "strength" | "none";
  performance_limiter_discipline: "swim" | "bike" | "run";
}

// Perfil A: polarizado + limitador bici + CTL alto + avanzado
const PROFILE_A: AthleteProfile = {
  id: "PA",
  label: "Polarizado · limitador BICI · CTL alto (78->92) · avanzado N8",
  weeks: 20,
  distance: "70.3",
  methodology: "polarized_80_20",
  weekly_hours: 9,
  ctl_actual: 78,
  ctl_objetivo: 92,
  athlete_age: 29,
  athlete_level: 8,
  performance_limiter: "economy",
  performance_limiter_discipline: "bike",
};

// Perfil B: threshold + limitador nado + CTL bajo + novato (mismas horas que A)
const PROFILE_B: AthleteProfile = {
  id: "PB",
  label: "Threshold · limitador NADO · CTL bajo (28->42) · novato N2",
  weeks: 20,
  distance: "70.3",
  methodology: "threshold_sweet_spot",
  weekly_hours: 9,
  ctl_actual: 28,
  ctl_objetivo: 42,
  athlete_age: 45,
  athlete_level: 2,
  performance_limiter: "vo2max",
  performance_limiter_discipline: "swim",
};

// ─── Plan generado (mismo camino determinista que macro-quality-battery.ts) ────

interface GeneratedPlan {
  profile: AthleteProfile;
  mesoplans: MesocyclePlan[];
  weeklyMultipliers: number[];
  perMeso: Array<{ meso: MesocyclePlan; slots: Array<WeekSlot & { effMult: number }> }>;
  rampRate: number;
  taperMultipliers: number[];
}

function generatePlan(profile: AthleteProfile): GeneratedPlan {
  const eventDate = addDays(START, profile.weeks * 7 - 3);
  const events: GoalEventForDistrib[] = [
    { event_date: eventDate, priority: "A", distance: profile.distance },
  ];
  const mesoplans = distributeMesocycles(
    profile.weeks,
    START,
    true,
    PHASE_MAP,
    events,
    profile.athlete_age,
    profile.methodology,
    profile.weekly_hours,
    profile.ctl_actual,
    profile.ctl_objetivo,
  );

  const perMeso: GeneratedPlan["perMeso"] = [];
  const weeklyMultipliers: number[] = [];
  let taperMultipliers: number[] = [];

  for (const meso of mesoplans) {
    const slots = computePeakWeeks({
      duration_weeks: meso.duration_weeks,
      loading_pattern: meso.loading_pattern === "custom" ? "3+1" : meso.loading_pattern,
    });
    const withEff = slots.map((slot) => {
      const override = meso.taper_week_overrides?.[slot.week_number];
      const effMult = override ?? slot.intensity_multiplier;
      return { ...slot, effMult };
    });
    perMeso.push({ meso, slots: withEff });
    for (const w of withEff) weeklyMultipliers.push(w.effMult);
    if (meso.phase_label === "taper") {
      taperMultipliers = withEff.map((w) => w.effMult);
    }
  }

  const tss = computeTssInverse({
    ctl_actual: profile.ctl_actual,
    ctl_objetivo: profile.ctl_objetivo,
    weeks_total: profile.weeks,
  });

  return {
    profile,
    mesoplans,
    weeklyMultipliers,
    perMeso,
    rampRate: tss.ramp_rate_diario,
    taperMultipliers,
  };
}

// ─── Distribucion de zonas por fase (DB, solo lectura) — igual que macro-quality-battery ─

type ZoneByPhase = Map<string, Map<string, number>>; // phase_code -> zone_code -> pct

async function fetchZoneTemplates(
  supabase: SupabaseClient<Database>,
  methodologyCode: MethodologyCode,
): Promise<ZoneByPhase> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data: methRow } = await sb
    .from("training_methodologies")
    .select("id")
    .eq("code", methodologyCode)
    .maybeSingle();
  const out: ZoneByPhase = new Map();
  if (!methRow) return out;
  const { data } = await sb
    .from("methodology_zone_templates")
    .select("phase_code, zone_code, target_pct")
    .eq("methodology_id", (methRow as { id: string }).id);
  for (const r of (data ?? []) as Array<{ phase_code: string; zone_code: string; target_pct: number }>) {
    if (!out.has(r.phase_code)) out.set(r.phase_code, new Map());
    out.get(r.phase_code)!.set(r.zone_code, Number(r.target_pct));
  }
  return out;
}

function zonePct(zones: ZoneByPhase, phase: string, zone: string): number {
  return zones.get(phase)?.get(zone) ?? 0;
}
function sumZones(zones: ZoneByPhase, phase: string, codes: string[]): number {
  const m = zones.get(phase);
  if (!m) return 0;
  return codes.reduce((acc, z) => acc + (m.get(z) ?? 0), 0);
}

// ─── Vector de plan (identico en forma al de macro-quality-battery.ts) ─────────

interface PlanVector {
  basePct: number;
  buildPct: number;
  peakPct: number;
  taperWeeks: number;
  maxRunNoDeload: number;
  rampRate: number;
  z3Build: number;
  highBuild: number;
}

function planVector(p: GeneratedPlan, zones: ZoneByPhase): PlanVector {
  const total = p.mesoplans.reduce((a, m) => a + m.duration_weeks, 0) || 1;
  const by = (label: string) =>
    p.mesoplans.filter((m) => m.phase_label === label).reduce((a, m) => a + m.duration_weeks, 0);
  let maxRun = 0;
  let run = 0;
  for (const w of p.perMeso.flatMap((m) => m.slots)) {
    if (w.type === "REC") run = 0;
    else {
      run++;
      if (run > maxRun) maxRun = run;
    }
  }
  return {
    basePct: by("base") / total,
    buildPct: by("build") / total,
    peakPct: (by("peak") + by("taper")) / total,
    taperWeeks: p.taperMultipliers.length,
    maxRunNoDeload: maxRun,
    rampRate: p.rampRate,
    z3Build: zonePct(zones, "build", "Z3"),
    highBuild: sumZones(zones, "build", ["Z5", "Z6", "Z7", "Z8"]),
  };
}

/** Distancia L1 normalizada entre dos vectores de plan (0 = identicos). Misma formula que macro-quality-battery.ts. */
function vectorDistance(a: PlanVector, b: PlanVector): number {
  const terms = [
    Math.abs(a.basePct - b.basePct),
    Math.abs(a.buildPct - b.buildPct),
    Math.abs(a.peakPct - b.peakPct),
    Math.abs(a.taperWeeks - b.taperWeeks) / 3,
    Math.abs(a.maxRunNoDeload - b.maxRunNoDeload) / 6,
    Math.min(1, Math.abs(a.rampRate - b.rampRate) / 5),
    Math.abs(a.z3Build - b.z3Build) / 40,
    Math.abs(a.highBuild - b.highBuild) / 40,
  ];
  return terms.reduce((s, x) => s + x, 0) / terms.length;
}

// ─── Main ──────────────────────────────────────────────────────────────────────

function buildSupabase(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY. " +
        "Ejecuta con `npm run eval:profile-divergence` (carga .env.local).",
    );
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

async function main() {
  console.log("=== Profile Divergence — baseline de homogeneizacion (Fase 1) ===\n");
  console.log(`Perfil A: ${PROFILE_A.label}`);
  console.log(`Perfil B: ${PROFILE_B.label}`);
  console.log(`Horas semanales identicas: ${PROFILE_A.weekly_hours}h = ${PROFILE_B.weekly_hours}h\n`);

  const supabase = buildSupabase();
  const ctx = createEvalRunContext();

  try {
    const planA = generatePlan(PROFILE_A);
    const planB = generatePlan(PROFILE_B);

    const zonesA = await fetchZoneTemplates(supabase, PROFILE_A.methodology);
    const zonesB = await fetchZoneTemplates(supabase, PROFILE_B.methodology);

    const vecA = planVector(planA, zonesA);
    const vecB = planVector(planB, zonesB);

    console.log("Vector Perfil A:", JSON.stringify(vecA, null, 2));
    console.log("Vector Perfil B:", JSON.stringify(vecB, null, 2));

    const distance = vectorDistance(vecA, vecB);

    console.log("\n" + "=".repeat(72));
    console.log("RESULTADO");
    console.log("=".repeat(72));
    console.log(`Distancia L1 normalizada (0=identicos, 1=maximamente distintos): ${distance.toFixed(4)}`);
    console.log(`Baseline esperado (Fase 1, pre-motor): ~${EXPECTED_BASELINE}`);
    console.log(`Umbral objetivo V1 (Fase 3, NO gate todavia): >= ${V1_TARGET_DIVERGENCE}`);

    const delta = distance - EXPECTED_BASELINE;
    console.log(
      `Delta vs baseline esperado: ${delta >= 0 ? "+" : ""}${delta.toFixed(4)} ` +
        `(${Math.abs(delta) < 0.01 ? "consistente con el baseline" : "revisar si el motor ya cambio"})`,
    );

    // ── NO ASSERT TODAVIA ─────────────────────────────────────────────────────
    // Objetivo de Fase 3 (V1): distance >= V1_TARGET_DIVERGENCE.
    // Comentado a proposito: Fase 1 solo MIDE el baseline, no bloquea CI.
    // Cuando Fase 2-3 esten implementadas, descomentar:
    //
    //   if (distance < V1_TARGET_DIVERGENCE) {
    //     console.error(`FAIL: divergencia ${distance.toFixed(4)} < umbral V1 ${V1_TARGET_DIVERGENCE}`);
    //     process.exitCode = 1;
    //   }

    const jsonReport = {
      version: "v1-fase1-baseline",
      timestamp: new Date().toISOString(),
      profile_a: { id: PROFILE_A.id, label: PROFILE_A.label, vector: vecA },
      profile_b: { id: PROFILE_B.id, label: PROFILE_B.label, vector: vecB },
      distance,
      expected_baseline: EXPECTED_BASELINE,
      v1_target_divergence: V1_TARGET_DIVERGENCE,
      gate_active: false,
    };
    const { writeFileSync } = await import("node:fs");
    const outPath = "scripts/eval/_profile-divergence-report.json";
    writeFileSync(outPath, JSON.stringify(jsonReport, null, 2), "utf8");
    console.log(`\nInforme detallado -> ${outPath}`);
  } finally {
    // El macro determinista no persiste filas (igual que macro-quality-battery.ts).
    const cleanup = await runCleanup(supabase, ctx);
    if (cleanup.errors.length > 0) console.error("[cleanup] ERRORS:", cleanup.errors);
  }
}

main().catch((err) => {
  console.error("Fatal profile-divergence error:", err);
  process.exit(1);
});
