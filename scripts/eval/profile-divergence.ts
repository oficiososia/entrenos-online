/**
 * profile-divergence.ts - Baseline de homogeneizacion entre perfiles opuestos.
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
 * consumia todavia performance_limiter_* ni aplicaba el sesgo proporcional
 * D-A (eso llego en Fase 2, ver lib/periodization/discipline-volume.ts
 * `computeLimiterVolumeBonus` + `resolveDisciplineHours`). Este script media
 * (Fase 1) la divergencia que el motor YA producia por metodologia + CTL/
 * rampa + nivel via edad - sin limitador. El baseline ~0,013 es la foto
 * ANTES de Fase 2; no se esperaba que subiera solo por escribir el script.
 *
 * EXTENSION Fase 2 (post-D-A): el macro headless (distributeMesocycles +
 * computePeakWeeks + computeTssInverse) sigue sin consumir el limitador (esa
 * logica vive en la capa de reparto de horas por disciplina, seed-plan-
 * volume-core.ts, que se dispara al aceptar el macro - fuera de este camino
 * headless). Para que el EVAL mida el efecto real del limitador sin invocar
 * DB/seeder, este script llama directamente a la funcion PURA que exporta el
 * motor (`resolveDisciplineHours`, con el mismo `limiter_discipline` +
 * `levels_by_discipline` que usa seed-plan-volume-core.ts) y añade el VECTOR
 * DE HORAS POR DISCIPLINA (fase build) al PlanVector que entra en la
 * distancia L1. No se toca el motor: solo se reutiliza su funcion pura ya
 * exportada.
 *
 * HONESTIDAD SOBRE LA MAGNITUD (medido, no maquillado): con la escala default
 * `DEFAULT_LIMITER_K = 0.10`, el bonus_pct maximo teorico es k*gap_normalizado
 * (gap en [0,1]) = 10% del share BASE de la disciplina limitante. Sobre un
 * share tipico de ~15% (natacion en 70.3/build) y 9h/semana, el TECHO absoluto
 * del mecanismo - incluso con la brecha de nivel MAS extrema posible (N1 vs
 * N10) - es ~0.14h/semana (~8 min). Este script reporta el "efecto aislado
 * del limitador" (horas CON vs SIN bonus, mismo perfil) por separado del
 * vector de 11 componentes, precisamente para que ese techo pequeño no quede
 * escondido/diluido en un promedio de 11 terminos donde perderia visibilidad.
 * Si el numero no sube gran cosa, es la escala k=0.10 (deliberadamente
 * conservadora, ver discipline-volume.ts), NO un bug de esta extension del eval.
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
import {
  resolveDisciplineHours,
  type Discipline,
} from "@/lib/periodization/discipline-volume";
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

// ─── Perfil de atleta (vector rico; ahora incluye niveles por disciplina para ─
// ─── que el sesgo del limitador (D-A) sea calculable de verdad) ──────────────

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
  /** Informativo (motivo declarado del limitador); no es input directo de resolveDisciplineHours. */
  performance_limiter: "vo2max" | "economy" | "strength" | "none";
  performance_limiter_discipline: "swim" | "bike" | "run";
  /** Disciplina limitante mapeada al codigo del catalogo - input real de computeLimiterVolumeBonus. */
  limiter_discipline: Discipline;
  /** Niveles por disciplina (athlete_levels.n, escala 1-10) - la brecha real que mueve el bonus. */
  levels_by_discipline: Record<Discipline, number>;
}

// Perfil A: polarizado + limitador bici + CTL alto + avanzado. Brecha real:
// ciclismo (N5) claramente por debajo de natacion/carrera (N8) del mismo atleta.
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
  limiter_discipline: "ciclismo",
  levels_by_discipline: { natacion: 8, ciclismo: 5, carrera: 8 },
};

// Perfil B: threshold + limitador nado + CTL bajo + novato (mismas horas que A).
// Brecha real: natacion (N1) muy por debajo de ciclismo/carrera (N3) del mismo atleta.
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
  limiter_discipline: "natacion",
  levels_by_discipline: { natacion: 1, ciclismo: 3, carrera: 3 },
};

// ─── Plan generado (mismo camino determinista que macro-quality-battery.ts) ────

interface GeneratedPlan {
  profile: AthleteProfile;
  mesoplans: MesocyclePlan[];
  weeklyMultipliers: number[];
  perMeso: Array<{ meso: MesocyclePlan; slots: Array<WeekSlot & { effMult: number }> }>;
  rampRate: number;
  taperMultipliers: number[];
  /**
   * Horas semanales por disciplina en fase build, con el sesgo real del
   * limitador (D-A) aplicado via resolveDisciplineHours - la MISMA funcion
   * pura que usa seed-plan-volume-core.ts al aceptar el macro. Build es la
   * fase de mayor volumen (PHASE_VOLUME_FACTOR=1.0) y donde el bonus del
   * limitador es mas visible en horas absolutas.
   */
  disciplineHoursBuild: { natacion: number; ciclismo: number; carrera: number };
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

  // Vector de volumen por disciplina con el sesgo real del limitador (D-A),
  // reutilizando la misma funcion pura que consume seed-plan-volume-core.ts
  // al aceptar el macro (misma forma de invocacion: modality/distance/phase/
  // weekly_hours/level_n/limiter_discipline/levels_by_discipline).
  const disciplineHoursBuild = resolveDisciplineHours({
    modality: "triathlon",
    distance: profile.distance,
    phase: "build",
    weekly_hours: profile.weekly_hours,
    level_n: profile.athlete_level,
    limiter_discipline: profile.limiter_discipline,
    levels_by_discipline: profile.levels_by_discipline,
  });

  return {
    profile,
    mesoplans,
    weeklyMultipliers,
    perMeso,
    rampRate: tss.ramp_rate_diario,
    taperMultipliers,
    disciplineHoursBuild,
  };
}

// ─── Distribucion de zonas por fase (DB, solo lectura) - igual que macro-quality-battery ─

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

// ─── Vector de plan (mismas 8 componentes que macro-quality-battery.ts, mas ────
// ─── el vector de volumen por disciplina que aporta el sesgo del limitador) ───

interface PlanVector {
  basePct: number;
  buildPct: number;
  peakPct: number;
  taperWeeks: number;
  maxRunNoDeload: number;
  rampRate: number;
  z3Build: number;
  highBuild: number;
  /** Horas semanales de natacion en build (con sesgo del limitador aplicado). */
  natacionHoras: number;
  /** Horas semanales de ciclismo en build (con sesgo del limitador aplicado). */
  ciclismoHoras: number;
  /** Horas semanales de carrera en build (con sesgo del limitador aplicado). */
  carreraHoras: number;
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
    natacionHoras: p.disciplineHoursBuild.natacion,
    ciclismoHoras: p.disciplineHoursBuild.ciclismo,
    carreraHoras: p.disciplineHoursBuild.carrera,
  };
}

/**
 * Distancia L1 normalizada entre dos vectores de plan (0 = identicos). Mismas
 * 8 componentes que macro-quality-battery.ts, mas 3 componentes nuevas de
 * volumen por disciplina (natacion/ciclismo/carrera en horas, fase build) que
 * capturan el sesgo del limitador (D-A). Normalizador /5h: con 9h/semana
 * totales el rango plausible por disciplina tras el reparto es ~0-5h, mismo
 * criterio de escala que los normalizadores existentes (/40, /6, /3).
 */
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
    Math.min(1, Math.abs(a.natacionHoras - b.natacionHoras) / 5),
    Math.min(1, Math.abs(a.ciclismoHoras - b.ciclismoHoras) / 5),
    Math.min(1, Math.abs(a.carreraHoras - b.carreraHoras) / 5),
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
  console.log("=== Profile Divergence - homogeneizacion + sesgo del limitador (D-A) ===\n");
  console.log(`Perfil A: ${PROFILE_A.label}`);
  console.log(`  limitador=${PROFILE_A.limiter_discipline} niveles=${JSON.stringify(PROFILE_A.levels_by_discipline)}`);
  console.log(`Perfil B: ${PROFILE_B.label}`);
  console.log(`  limitador=${PROFILE_B.limiter_discipline} niveles=${JSON.stringify(PROFILE_B.levels_by_discipline)}`);
  console.log(`Horas semanales identicas: ${PROFILE_A.weekly_hours}h = ${PROFILE_B.weekly_hours}h\n`);

  const supabase = buildSupabase();
  const ctx = createEvalRunContext();

  try {
    const planA = generatePlan(PROFILE_A);
    const planB = generatePlan(PROFILE_B);

    console.log(`Horas por disciplina (build, con sesgo del limitador) A:`, JSON.stringify(planA.disciplineHoursBuild));
    console.log(`Horas por disciplina (build, con sesgo del limitador) B:`, JSON.stringify(planB.disciplineHoursBuild));

    // ── Efecto AISLADO del limitador (honestidad, ver cabecera): horas CON vs
    // SIN bonus para el MISMO perfil (misma metodologia/distancia/horas), para
    // que la magnitud real del mecanismo D-A no quede diluida en el promedio
    // de 11 componentes del vector completo.
    const noLimiterHoursA = resolveDisciplineHours({
      modality: "triathlon", distance: PROFILE_A.distance, phase: "build",
      weekly_hours: PROFILE_A.weekly_hours, level_n: PROFILE_A.athlete_level,
      limiter_discipline: "none", levels_by_discipline: {},
    });
    const noLimiterHoursB = resolveDisciplineHours({
      modality: "triathlon", distance: PROFILE_B.distance, phase: "build",
      weekly_hours: PROFILE_B.weekly_hours, level_n: PROFILE_B.athlete_level,
      limiter_discipline: "none", levels_by_discipline: {},
    });
    const limiterEffectA = planA.disciplineHoursBuild[PROFILE_A.limiter_discipline] - noLimiterHoursA[PROFILE_A.limiter_discipline];
    const limiterEffectB = planB.disciplineHoursBuild[PROFILE_B.limiter_discipline] - noLimiterHoursB[PROFILE_B.limiter_discipline];
    console.log("\n" + "-".repeat(72));
    console.log("EFECTO AISLADO DEL LIMITADOR (mismo perfil, con vs sin bonus)");
    console.log("-".repeat(72));
    console.log(`Perfil A (limitador=${PROFILE_A.limiter_discipline}): sin bonus=${noLimiterHoursA[PROFILE_A.limiter_discipline]}h, con bonus=${planA.disciplineHoursBuild[PROFILE_A.limiter_discipline]}h, delta=+${limiterEffectA.toFixed(3)}h/sem`);
    console.log(`Perfil B (limitador=${PROFILE_B.limiter_discipline}): sin bonus=${noLimiterHoursB[PROFILE_B.limiter_discipline]}h, con bonus=${planB.disciplineHoursBuild[PROFILE_B.limiter_discipline]}h, delta=+${limiterEffectB.toFixed(3)}h/sem`);

    const zonesA = await fetchZoneTemplates(supabase, PROFILE_A.methodology);
    const zonesB = await fetchZoneTemplates(supabase, PROFILE_B.methodology);

    const vecA = planVector(planA, zonesA);
    const vecB = planVector(planB, zonesB);

    console.log("Vector Perfil A:", JSON.stringify(vecA, null, 2));
    console.log("Vector Perfil B:", JSON.stringify(vecB, null, 2));

    const distance = vectorDistance(vecA, vecB);

    // ── Distancia SIN el bonus del limitador (mismos perfiles, mismo vector,
    // solo sustituyendo las 3 componentes de horas por disciplina por las que
    // saldrian con limiter_discipline="none"). Permite comparar honestamente
    // CON vs SIN el mecanismo D-A activo, aislado del resto del vector.
    const vecANoLimiter: PlanVector = { ...vecA, natacionHoras: noLimiterHoursA.natacion, ciclismoHoras: noLimiterHoursA.ciclismo, carreraHoras: noLimiterHoursA.carrera };
    const vecBNoLimiter: PlanVector = { ...vecB, natacionHoras: noLimiterHoursB.natacion, ciclismoHoras: noLimiterHoursB.ciclismo, carreraHoras: noLimiterHoursB.carrera };
    const distanceNoLimiter = vectorDistance(vecANoLimiter, vecBNoLimiter);

    console.log("\n" + "=".repeat(72));
    console.log("RESULTADO");
    console.log("=".repeat(72));
    console.log(`Distancia L1 normalizada CON limitador (0=identicos, 1=maximamente distintos): ${distance.toFixed(4)}`);
    console.log(`Distancia L1 normalizada SIN limitador (mismo vector, bonus=0): ${distanceNoLimiter.toFixed(4)}`);
    console.log(`Delta atribuible al limitador sobre la distancia total: ${(distance - distanceNoLimiter >= 0 ? "+" : "")}${(distance - distanceNoLimiter).toFixed(4)}`);
    console.log(`Baseline esperado (Fase 1, pre-motor, sin vector de horas): ~${EXPECTED_BASELINE}`);
    console.log(`Umbral objetivo V1 (Fase 3, NO gate todavia): >= ${V1_TARGET_DIVERGENCE}`);

    const delta = distance - EXPECTED_BASELINE;
    console.log(
      `Delta vs baseline esperado (incluye el vector de horas, no es comparable 1:1): ${delta >= 0 ? "+" : ""}${delta.toFixed(4)}`,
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
      version: "v2-fase2-limitador",
      timestamp: new Date().toISOString(),
      profile_a: {
        id: PROFILE_A.id, label: PROFILE_A.label,
        limiter_discipline: PROFILE_A.limiter_discipline,
        levels_by_discipline: PROFILE_A.levels_by_discipline,
        discipline_hours_build: planA.disciplineHoursBuild,
        discipline_hours_build_no_limiter: noLimiterHoursA,
        limiter_effect_hours: Number(limiterEffectA.toFixed(3)),
        vector: vecA,
      },
      profile_b: {
        id: PROFILE_B.id, label: PROFILE_B.label,
        limiter_discipline: PROFILE_B.limiter_discipline,
        levels_by_discipline: PROFILE_B.levels_by_discipline,
        discipline_hours_build: planB.disciplineHoursBuild,
        discipline_hours_build_no_limiter: noLimiterHoursB,
        limiter_effect_hours: Number(limiterEffectB.toFixed(3)),
        vector: vecB,
      },
      distance,
      distance_no_limiter: distanceNoLimiter,
      limiter_effect_on_distance: Number((distance - distanceNoLimiter).toFixed(4)),
      expected_baseline: EXPECTED_BASELINE,
      v1_target_divergence: V1_TARGET_DIVERGENCE,
      gate_active: false,
      honestidad: "El bonus del limitador (k=0.10 default) tiene un techo teorico de ~0.14h/semana incluso con brecha de nivel extrema (N1 vs N10). Si limiter_effect_on_distance es pequeno, es la escala k conservadora del motor, no un defecto de esta medicion.",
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
