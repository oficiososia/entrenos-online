/**
 * macro-quality-battery.ts - Batería de calidad MACRO de periodizaciones.
 *
 * Volante de calidad del motor de periodización. Implementa la rúbrica
 * docs/specs/motor-distancia-ironman/rubrica-macro.md sobre el camino
 * DETERMINISTA headless del macro (sin escribir nada en la DB):
 *
 *   distributeMesocycles   (fases + loading + taper overrides)
 *   computePeakWeeks       (multiplicador semana a semana por mesociclo)
 *   computeTssInverse      (ramp rate)
 *   computeEventWindow     (ventana de taper por distancia/prioridad)
 *   methodology_zone_templates (distribución por zona y fase - solo lectura)
 *
 * Dos ejes (ver rúbrica):
 *   CORRECCIÓN  - C1..C8: invariantes y diales de forma/seguridad por plan.
 *   DIVERSIDAD  - D1..D4: divergencia entre planes (metodología, perfil,
 *                 intención de coach, no-homogeneización).
 *
 * D2 (extensión post-Fase 2/D-A): el camino headless de arriba NO consume
 * performance_limiter_* - esa lógica vive en la capa de reparto de horas por
 * disciplina (lib/periodization/discipline-volume.ts, función pura
 * `resolveDisciplineHours` + `computeLimiterVolumeBonus`, reutilizada por
 * seed-plan-volume-core.ts al aceptar el macro, fuera de este camino). D2
 * llama directamente a esa función pura sobre dos perfiles multidisciplina
 * con limitador real y opuesto (P12a corredor-limitado vs P12b nadador-fuerte)
 * y mide la divergencia de HORAS POR DISCIPLINA que produce - así deja de ser
 * NO_MEDIBLE y refleja el efecto real del limitador. No se toca el motor.
 *
 * Más un JUEZ LLM holístico (gpt-5-mini por defecto vía modelFor; override con
 * MACRO_JUDGE_MODEL) que puntúa coach_grade vs muy-ia. Desactivado salvo que
 * ENABLE_MACRO_JUDGE=1 (igual patrón que el llm-judge existente).
 *
 * Arreglo de metricas ciegas (diagnostico post D2/D5, ver
 * docs/specs/copiloto-individualizacion/plan-implementacion.md):
 *   D1 - el vector de plan solo incluia z3Build + highBuild (Z5-Z8), las
 *        UNICAS dos componentes de zona sensibles a metodologia en ese
 *        vector reducido. Metodologias que divergen en Z1/Z2/Z4 (p.ej.
 *        linear_matveyev vs pyramidal) daban par minimo ~0.000 aunque sus
 *        plantillas de zona SI difieren. planVector() ahora incluye tambien
 *        z1Build/z2Build/z4Build (distribucion casi completa de las 8
 *        zonas en build). Limitacion conocida que sigue sin medirse: el
 *        taper por metodologia (tier A/B/C) no se conecta en el harness
 *        headless (no consume methodology_taper).
 *   D5 - comparaba banda real (con emphasis) contra banda GENERICA 'all'
 *        (sin emphasis), mezclando el efecto de la banda con el del
 *        emphasis pese a que el nombre prometia "emphasis vs generico".
 *        Ahora compara la MISMA banda real con vs sin applyZoneEmphasis,
 *        aislando el efecto puro de phase_sequence_factor/limiter_zone_bias.
 *
 * El macro determinista NO persiste filas, así que el cleanup queda vacío; se
 * importa y se ejecuta igualmente por contrato (si alguna extensión futura
 * escribe, ya está cubierto).
 *
 * Salida: scripts/eval/_macro-quality-report.json + resumen legible.
 *
 * Uso:
 *   npm run eval:macro-quality
 *   ENABLE_MACRO_JUDGE=1 npm run eval:macro-quality   (activa el juez)
 */

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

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
import { modelFor } from "@/lib/ai/model-config";
import {
  resolveDisciplineHours,
  computeGapNormalizado,
  type Discipline,
} from "@/lib/periodization/discipline-volume";
import {
  applyZoneEmphasis,
  computeLimiterZoneBias,
  distanceToBand,
  computeZoneDistributionScore,
  type MethodologyPhaseCode,
  type ZoneTargetRow,
  type DialValues,
} from "@/lib/periodization/zone-emphasis";
import { createEvalRunContext, runCleanup } from "./cleanup";

// ─── Distancias ────────────────────────────────────────────────────────────────

const LONG_DISTANCES = new Set<EventDistance>([
  "70.3",
  "ironman",
  "marathon",
  "half_marathon",
  "ultra",
]);
const SHORT_DISTANCES = new Set<EventDistance>([
  "sprint",
  "olympic",
  "5k",
  "10k",
]);

// ─── phaseMap (igual que macro-structure.ts) ───────────────────────────────────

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

const START = "2027-01-04"; // a Monday

// ─── Tipos de criterio ─────────────────────────────────────────────────────────

type Status = "PASS" | "WARN" | "FAIL" | "NO_MEDIBLE";
type Axis = "CORRECCION" | "DIVERSIDAD";

interface CriterionResult {
  id: string;
  name: string;
  axis: Axis;
  status: Status;
  detail: string;
  value?: number;
}

// ─── Escenario ─────────────────────────────────────────────────────────────────

interface Scenario {
  id: string;
  label: string;
  weeks: number;
  distance: EventDistance;
  methodology: MethodologyCode;
  /** Nivel/horas informativos para el juez (no son input del macro). */
  athlete_level: number;
  weekly_hours: number;
  ctl_actual: number;
  ctl_objetivo: number;
  athlete_age: number | null;
  /** Etiqueta de perfil para los criterios de DIVERSIDAD. */
  profile?: string;
  /** Etiqueta de intención de coach para D3. */
  coach_intent?: string;
  /**
   * Disciplina limitante declarada (D-A). Solo usada por D2 - el macro
   * headless (distributeMesocycles/computePeakWeeks/computeTssInverse) NO
   * consume esto; se reutiliza resolveDisciplineHours (funcion pura del motor,
   * lib/periodization/discipline-volume.ts) por separado para medir su efecto.
   */
  limiter_discipline?: Discipline | "none";
  /** Niveles por disciplina (athlete_levels.n, 1-10) - la brecha real de D-A. */
  levels_by_discipline?: Partial<Record<Discipline, number>>;
}

// Cobertura: Ironman, 70.3, olímpico, sprint, marathon × metodología × nivel ×
// horas. Además pares de perfil (D2) e intención (D3) que comparten evento y
// metodología para medir divergencia.
const SCENARIOS: Scenario[] = [
  // ── Larga distancia ──────────────────────────────────────────────────────
  {
    id: "S01",
    label: "Ironman · 24s · polarized · N6 · 12h",
    weeks: 24,
    distance: "ironman",
    methodology: "polarized_80_20",
    athlete_level: 6,
    weekly_hours: 12,
    ctl_actual: 55,
    ctl_objetivo: 75,
    athlete_age: 38,
  },
  {
    id: "S02",
    label: "Ironman · 24s · friel · N6 · 12h",
    weeks: 24,
    distance: "ironman",
    methodology: "friel",
    athlete_level: 6,
    weekly_hours: 12,
    ctl_actual: 55,
    ctl_objetivo: 75,
    athlete_age: 38,
  },
  {
    id: "S03",
    label: "70.3 · 16s · polarized · N5 · 9h",
    weeks: 16,
    distance: "70.3",
    methodology: "polarized_80_20",
    athlete_level: 5,
    weekly_hours: 9,
    ctl_actual: 45,
    ctl_objetivo: 62,
    athlete_age: 35,
  },
  {
    id: "S04",
    label: "70.3 · 16s · threshold · N7 · 10h",
    weeks: 16,
    distance: "70.3",
    methodology: "threshold_sweet_spot",
    athlete_level: 7,
    weekly_hours: 10,
    ctl_actual: 60,
    ctl_objetivo: 78,
    athlete_age: 30,
  },
  {
    id: "S05",
    label: "Marathon · 18s · pfitzinger · N6 · 8h",
    weeks: 18,
    distance: "marathon",
    methodology: "pfitzinger" as MethodologyCode,
    athlete_level: 6,
    weekly_hours: 8,
    ctl_actual: 50,
    ctl_objetivo: 68,
    athlete_age: 40,
  },
  // ── Corta distancia ──────────────────────────────────────────────────────
  {
    id: "S06",
    label: "Olímpico · 16s · polarized · N5 · 8h",
    weeks: 16,
    distance: "olympic",
    methodology: "polarized_80_20",
    athlete_level: 5,
    weekly_hours: 8,
    ctl_actual: 45,
    ctl_objetivo: 60,
    athlete_age: 33,
  },
  {
    id: "S07",
    label: "Olímpico · 16s · pyramidal · N7 · 9h",
    weeks: 16,
    distance: "olympic",
    methodology: "pyramidal",
    athlete_level: 7,
    weekly_hours: 9,
    ctl_actual: 58,
    ctl_objetivo: 72,
    athlete_age: 29,
  },
  {
    id: "S08",
    label: "Sprint · 12s · polarized · N4 · 6h",
    weeks: 12,
    distance: "sprint",
    methodology: "polarized_80_20",
    athlete_level: 4,
    weekly_hours: 6,
    ctl_actual: 35,
    ctl_objetivo: 50,
    athlete_age: 27,
  },
  {
    id: "S09",
    label: "Sprint · 12s · threshold · N6 · 7h",
    weeks: 12,
    distance: "sprint",
    methodology: "threshold_sweet_spot",
    athlete_level: 6,
    weekly_hours: 7,
    ctl_actual: 48,
    ctl_objetivo: 62,
    athlete_age: 31,
  },
  // ── Pares de PERFIL para D2 (mismo evento + metodología, distinto atleta) ─
  {
    id: "P10a",
    label: "70.3 · 20s · polarized · PERFIL novato CTL bajo",
    weeks: 20,
    distance: "70.3",
    methodology: "polarized_80_20",
    athlete_level: 3,
    weekly_hours: 7,
    ctl_actual: 30,
    ctl_objetivo: 55,
    athlete_age: 42,
    profile: "novato_ctl_bajo",
  },
  {
    id: "P10b",
    label: "70.3 · 20s · polarized · PERFIL avanzado CTL alto",
    weeks: 20,
    distance: "70.3",
    methodology: "polarized_80_20",
    athlete_level: 8,
    weekly_hours: 14,
    ctl_actual: 80,
    ctl_objetivo: 95,
    athlete_age: 28,
    profile: "avanzado_ctl_alto",
  },
  // ── Pares de INTENCIÓN para D3 (mismo atleta+evento, distinta intención) ──
  {
    id: "I11a",
    label: "Ironman · 28s · polarized · INTENCIÓN objetivo conservador",
    weeks: 28,
    distance: "ironman",
    methodology: "polarized_80_20",
    athlete_level: 6,
    weekly_hours: 11,
    ctl_actual: 50,
    ctl_objetivo: 60,
    athlete_age: 36,
    coach_intent: "objetivo_conservador",
  },
  {
    id: "I11b",
    label: "Ironman · 28s · polarized · INTENCIÓN objetivo agresivo",
    weeks: 28,
    distance: "ironman",
    methodology: "polarized_80_20",
    athlete_level: 6,
    weekly_hours: 11,
    ctl_actual: 50,
    ctl_objetivo: 85,
    athlete_age: 36,
    coach_intent: "objetivo_agresivo",
  },
  // ── Par de LIMITADOR para D2 (mismo evento+metodología+CTL+horas, distinto
  // limitador declarado + brecha real de nivel por disciplina) ──────────────
  {
    id: "P12a",
    label: "70.3 · 18s · polarized · LIMITADOR corredor-limitado (carrera floja, nado/bici fuertes)",
    weeks: 18,
    distance: "70.3",
    methodology: "polarized_80_20",
    athlete_level: 6,
    weekly_hours: 10,
    ctl_actual: 50,
    ctl_objetivo: 68,
    athlete_age: 34,
    profile: "corredor_limitado",
    limiter_discipline: "carrera",
    levels_by_discipline: { natacion: 8, ciclismo: 8, carrera: 3 },
  },
  {
    id: "P12b",
    label: "70.3 · 18s · polarized · LIMITADOR nadador-fuerte (nado sobrado, bici/carrera limitantes)",
    weeks: 18,
    distance: "70.3",
    methodology: "polarized_80_20",
    athlete_level: 6,
    weekly_hours: 10,
    ctl_actual: 50,
    ctl_objetivo: 68,
    athlete_age: 34,
    profile: "nadador_fuerte",
    limiter_discipline: "ciclismo",
    levels_by_discipline: { natacion: 9, ciclismo: 3, carrera: 6 },
  },
];

// ─── Plan generado (determinista) ──────────────────────────────────────────────

interface GeneratedPlan {
  scenario: Scenario;
  mesoplans: MesocyclePlan[];
  /** Multiplicador efectivo semana a semana, concatenado en orden de fase. */
  weeklyMultipliers: number[];
  /** Por mesociclo: sus WeekSlots con multiplicador efectivo (taper override aplicado). */
  perMeso: Array<{ meso: MesocyclePlan; slots: Array<WeekSlot & { effMult: number }> }>;
  rampRate: number;
  /** Multiplicadores efectivos de las semanas del mesociclo de taper (si existe). */
  taperMultipliers: number[];
}

function generatePlan(s: Scenario): GeneratedPlan {
  const eventDate = addDays(START, s.weeks * 7 - 3);
  const events: GoalEventForDistrib[] = [
    { event_date: eventDate, priority: "A", distance: s.distance },
  ];
  const mesoplans = distributeMesocycles(
    s.weeks,
    START,
    true,
    PHASE_MAP,
    events,
    s.athlete_age,
    s.methodology,
    s.weekly_hours,
    s.ctl_actual,
    s.ctl_objetivo,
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
    ctl_actual: s.ctl_actual,
    ctl_objetivo: s.ctl_objetivo,
    weeks_total: s.weeks,
  });

  return {
    scenario: s,
    mesoplans,
    weeklyMultipliers,
    perMeso,
    rampRate: tss.ramp_rate_diario,
    taperMultipliers,
  };
}

// ─── Distribución de zonas por fase (DB, solo lectura) ─────────────────────────

type ZoneByPhase = Map<string, Map<string, number>>; // phase_code -> zone_code -> pct

const METHODOLOGY_PHASES: MethodologyPhaseCode[] = ["base", "build", "peak", "race"];

/**
 * Fase 3 (motor de individualizacion): lee methodology_zone_templates YA con
 * distance_band (fuente unica, fallback a 'all' cuando la metodologia no
 * tiene seed para la banda pedida - mismo criterio que
 * lib/methodologies/queries.ts:fetchMethodologyZoneTargets) y aplica
 * phase_sequence_factor (+ limiter_zone_bias opcional) via
 * lib/periodization/zone-emphasis.ts antes de devolver el mapa. D1/C6 miden
 * asi el motor REAL (con emphasis), no el % plano de la plantilla.
 */
/**
 * Lee methodology_zone_templates y filtra por distance_band (misma
 * resolucion que lib/methodologies/queries.ts:fetchMethodologyZoneTargets):
 * banda real de la distancia con fallback a 'all' si la metodologia no
 * tiene seed para esa banda. Devuelve el % BASE de la plantilla, sin
 * phase_sequence_factor ni limiter_zone_bias todavia - punto de union
 * compartido por fetchZoneTemplates (con emphasis) y
 * fetchZoneTemplatesNoEmphasis (sin emphasis, D5).
 */
async function fetchByPhaseRaw(
  supabase: SupabaseClient<Database>,
  methodologyCode: MethodologyCode,
  distance: EventDistance,
): Promise<Map<string, ZoneTargetRow[]>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data: methRow } = await sb
    .from("training_methodologies")
    .select("id")
    .eq("code", methodologyCode)
    .maybeSingle();
  const byPhaseRaw = new Map<string, ZoneTargetRow[]>();
  if (!methRow) return byPhaseRaw;
  const { data } = await sb
    .from("methodology_zone_templates")
    .select("phase_code, zone_code, target_pct, distance_band")
    .eq("methodology_id", (methRow as { id: string }).id);
  const allRows = (data ?? []) as Array<{
    phase_code: string;
    zone_code: string;
    target_pct: number;
    distance_band?: string | null;
  }>;

  const band = distanceToBand(distance);
  const bandFiltered =
    band === "all"
      ? allRows.filter((r) => (r.distance_band ?? "all") === "all")
      : (() => {
          const forBand = allRows.filter((r) => r.distance_band === band);
          return forBand.length > 0 ? forBand : allRows.filter((r) => (r.distance_band ?? "all") === "all");
        })();

  for (const r of bandFiltered) {
    const arr = byPhaseRaw.get(r.phase_code) ?? [];
    arr.push({ zone_code: r.zone_code, target_pct: Number(r.target_pct) });
    byPhaseRaw.set(r.phase_code, arr);
  }
  return byPhaseRaw;
}

async function fetchZoneTemplates(
  supabase: SupabaseClient<Database>,
  methodologyCode: MethodologyCode,
  distance: EventDistance,
  limiter?: { discipline: Discipline | "none"; levelsByDiscipline: Partial<Record<Discipline, number>> } | null,
): Promise<ZoneByPhase> {
  const byPhaseRaw = await fetchByPhaseRaw(supabase, methodologyCode, distance);
  const out: ZoneByPhase = new Map();

  const limiterActive = !!limiter && limiter.discipline !== "none";
  const gapNormalizado = limiterActive
    ? computeGapNormalizado(limiter!.discipline, limiter!.levelsByDiscipline).gapNormalizado
    : 0;

  for (const phase of METHODOLOGY_PHASES) {
    const base = byPhaseRaw.get(phase) ?? [];
    if (base.length === 0) continue;
    const limiterBias = limiterActive
      ? computeLimiterZoneBias(base, true, gapNormalizado)
      : null;
    const { zoneTargets } = applyZoneEmphasis({ baseZoneTargets: base, phase, limiterBias });
    const m = new Map<string, number>();
    for (const z of zoneTargets) m.set(z.zone_code, z.target_pct);
    out.set(phase, m);
  }
  return out;
}

/**
 * Misma banda real (distance_band) que fetchZoneTemplates, pero SIN pasar
 * por applyZoneEmphasis (ni phase_sequence_factor ni limiter_zone_bias).
 * Existe para aislar el efecto puro del emphasis en D5: "misma banda CON
 * emphasis" vs "misma banda SIN emphasis" - antes D5 comparaba banda real
 * (con emphasis) contra banda 'all' (sin emphasis), mezclando el efecto de
 * la banda con el del emphasis y midiendo divergencia de BANDA, no de
 * emphasis (el nombre del criterio prometia "emphasis vs generico").
 */
async function fetchZoneTemplatesNoEmphasis(
  supabase: SupabaseClient<Database>,
  methodologyCode: MethodologyCode,
  distance: EventDistance,
): Promise<ZoneByPhase> {
  const byPhaseRaw = await fetchByPhaseRaw(supabase, methodologyCode, distance);
  const out: ZoneByPhase = new Map();
  for (const phase of METHODOLOGY_PHASES) {
    const base = byPhaseRaw.get(phase) ?? [];
    if (base.length === 0) continue;
    const m = new Map<string, number>();
    for (const z of base) m.set(z.zone_code, z.target_pct);
    out.set(phase, m);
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

// ─── CRITERIOS DE CORRECCIÓN (por plan) ────────────────────────────────────────

function c1PhaseProportions(p: GeneratedPlan): CriterionResult {
  const total = p.mesoplans.reduce((a, m) => a + m.duration_weeks, 0);
  const byLabel = new Map<string, number>();
  for (const m of p.mesoplans) byLabel.set(m.phase_label, (byLabel.get(m.phase_label) ?? 0) + m.duration_weeks);
  const base = byLabel.get("base") ?? 0;
  const build = byLabel.get("build") ?? 0;
  const peak = (byLabel.get("peak") ?? 0) + (byLabel.get("taper") ?? 0);
  const basePct = total > 0 ? base / total : 0;
  const peakPct = total > 0 ? peak / total : 0;

  const seq = p.mesoplans.map((m) => `${m.phase_label}(${m.duration_weeks})`).join(" · ");

  if (total >= 12 && (base === 0 || build === 0)) {
    return { id: "C1", name: "Proporción de fases", axis: "CORRECCION", status: "FAIL",
      detail: `Plan de ${total}s sin ${base === 0 ? "base" : "build"}. Secuencia: ${seq}` };
  }
  if (total >= 12 && (basePct < 0.2 || basePct > 0.75)) {
    return { id: "C1", name: "Proporción de fases", axis: "CORRECCION", status: "FAIL",
      detail: `base=${(basePct * 100).toFixed(0)}% fuera de [20,75]. Secuencia: ${seq}`, value: basePct };
  }
  if (peakPct < 0.08 || peakPct > 0.35) {
    return { id: "C1", name: "Proporción de fases", axis: "CORRECCION", status: "WARN",
      detail: `peak+taper=${(peakPct * 100).toFixed(0)}% fuera de [8,35]. Secuencia: ${seq}`, value: peakPct };
  }
  return { id: "C1", name: "Proporción de fases", axis: "CORRECCION", status: "PASS",
    detail: `base=${(basePct * 100).toFixed(0)}% peak+taper=${(peakPct * 100).toFixed(0)}%. ${seq}` };
}

function c2TaperShape(p: GeneratedPlan): CriterionResult {
  const t = p.taperMultipliers;
  const isLong = LONG_DISTANCES.has(p.scenario.distance);
  if (t.length === 0) {
    // No hay mesociclo de taper separado: puede haber overrides en el último meso.
    const last = p.perMeso[p.perMeso.length - 1];
    const overrideWeeks = last?.slots.filter((s) => last.meso.taper_week_overrides?.[s.week_number] != null) ?? [];
    if (overrideWeeks.length === 0) {
      return { id: "C2", name: "Forma del taper", axis: "CORRECCION", status: "FAIL",
        detail: "Sin semanas de taper detectables (ni meso taper ni overrides)." };
    }
    const seq = overrideWeeks.map((s) => s.effMult);
    return evalTaperSeq(seq, isLong);
  }
  return evalTaperSeq(t, isLong);
}

function evalTaperSeq(seq: number[], isLong: boolean): CriterionResult {
  const seqStr = `[${seq.map((x) => x.toFixed(2)).join(", ")}]`;
  if (seq.length >= 2) {
    let monotonic = true;
    for (let i = 1; i < seq.length; i++) if (seq[i]! >= seq[i - 1]!) monotonic = false;
    if (!monotonic) {
      return { id: "C2", name: "Forma del taper", axis: "CORRECCION", status: "FAIL",
        detail: `Taper no estrictamente decreciente: ${seqStr} (plano o creciente).` };
    }
    return { id: "C2", name: "Forma del taper", axis: "CORRECCION", status: "PASS",
      detail: `Taper decreciente ${seqStr}.` };
  }
  // Una sola semana
  if (isLong) {
    return { id: "C2", name: "Forma del taper", axis: "CORRECCION", status: "WARN",
      detail: `Solo 1 semana de taper ${seqStr} para larga distancia (se esperan >= 2).` };
  }
  return { id: "C2", name: "Forma del taper", axis: "CORRECCION", status: "PASS",
    detail: `1 semana de taper ${seqStr} (aceptable para corta).` };
}

function c3TaperMagnitude(p: GeneratedPlan): CriterionResult {
  const seq = p.taperMultipliers.length > 0
    ? p.taperMultipliers
    : (p.perMeso[p.perMeso.length - 1]?.slots
        .filter((s) => p.perMeso[p.perMeso.length - 1]!.meso.taper_week_overrides?.[s.week_number] != null)
        .map((s) => s.effMult) ?? []);
  if (seq.length === 0) {
    return { id: "C3", name: "Magnitud del taper", axis: "CORRECCION", status: "FAIL",
      detail: "Sin taper medible." };
  }
  const last = seq[seq.length - 1]!;
  const reduction = 1 - last; // pico = 1.0
  const pctStr = `${(reduction * 100).toFixed(0)}%`;
  if (reduction >= 0.41 && reduction <= 0.6) {
    return { id: "C3", name: "Magnitud del taper", axis: "CORRECCION", status: "PASS",
      detail: `Reducción ${pctStr} en franja óptima [41,60].`, value: reduction };
  }
  if ((reduction >= 0.3 && reduction < 0.41) || (reduction > 0.6 && reduction <= 0.75)) {
    return { id: "C3", name: "Magnitud del taper", axis: "CORRECCION", status: "WARN",
      detail: `Reducción ${pctStr} fuera de [41,60] pero tolerable.`, value: reduction };
  }
  return { id: "C3", name: "Magnitud del taper", axis: "CORRECCION", status: "FAIL",
    detail: `Reducción ${pctStr} ${reduction < 0.3 ? "insuficiente (<30%)" : "excesiva (>75%)"}.`, value: reduction };
}

function c4DeloadCadence(p: GeneratedPlan): CriterionResult {
  // Racha máxima de semanas no-REC consecutivas, cruzando fronteras de meso.
  let maxRun = 0;
  let run = 0;
  for (const w of p.perMeso.flatMap((m) => m.slots)) {
    if (w.type === "REC") {
      run = 0;
    } else {
      run++;
      if (run > maxRun) maxRun = run;
    }
  }
  if (maxRun <= 5) {
    return { id: "C4", name: "Cadencia de deload", axis: "CORRECCION", status: "PASS",
      detail: `Racha máxima sin REC: ${maxRun} semanas (<= 5).`, value: maxRun };
  }
  if (maxRun === 6) {
    return { id: "C4", name: "Cadencia de deload", axis: "CORRECCION", status: "WARN",
      detail: `Racha máxima sin REC: 6 semanas (límite).`, value: maxRun };
  }
  return { id: "C4", name: "Cadencia de deload", axis: "CORRECCION", status: "FAIL",
    detail: `Racha máxima sin REC: ${maxRun} semanas (>= 7, específico sin recuperación).`, value: maxRun };
}

function c5IntraPhaseRamp(p: GeneratedPlan): CriterionResult {
  const problems: string[] = [];
  let plateau = false;
  let firstBaseRampOk = false;
  let highStart = false;
  for (const { meso, slots } of p.perMeso) {
    if (meso.phase_label === "taper" || meso.phase_label === "transition") continue;
    const nonRec = slots.filter((s) => s.type !== "REC");
    if (nonRec.length === 0) continue;
    const mults = nonRec.map((s) => s.effMult);
    const uniq = new Set(mults.map((x) => x.toFixed(3)));
    if (meso.duration_weeks >= 3 && uniq.size === 1) {
      plateau = true;
      problems.push(`${meso.phase_label}: meseta (todas ${mults[0]!.toFixed(2)})`);
    }
    const firstLoad = mults[0]!;
    if (firstLoad >= 0.85) highStart = true;
    if (meso.phase_label === "base" && firstLoad <= 0.7 && uniq.size > 1) firstBaseRampOk = true;
  }
  if (plateau) {
    return { id: "C5", name: "Rampa intra-fase", axis: "CORRECCION", status: "FAIL",
      detail: `Meseta en mesociclo(s): ${problems.join("; ")}` };
  }
  if (highStart && !firstBaseRampOk) {
    return { id: "C5", name: "Rampa intra-fase", axis: "CORRECCION", status: "WARN",
      detail: "Arranque de carga >= 0.85 con poco margen de progresión." };
  }
  return { id: "C5", name: "Rampa intra-fase", axis: "CORRECCION", status: "PASS",
    detail: "Rampa creciente presente en mesociclos de carga." };
}

function c6IntensitySpecificity(p: GeneratedPlan, zones: ZoneByPhase): CriterionResult {
  const dist = p.scenario.distance;
  const isLong = LONG_DISTANCES.has(dist);
  const isShort = SHORT_DISTANCES.has(dist);
  // Zonas leídas por fase (build = fase específica).
  const z3Base = zonePct(zones, "base", "Z3");
  const z3Build = zonePct(zones, "build", "Z3");
  const highBuild = sumZones(zones, "build", ["Z5", "Z6", "Z7", "Z8"]);

  if (zones.size === 0) {
    return { id: "C6", name: "Intensidad por distancia", axis: "CORRECCION", status: "NO_MEDIBLE",
      detail: `Sin zone_templates en DB para ${p.scenario.methodology}.` };
  }

  if (isLong) {
    const fails: string[] = [];
    if (z3Build <= z3Base) fails.push(`Z3 build=${z3Build}% no sube vs base=${z3Base}% (la específica no enfatiza tempo/ritmo IM)`);
    if (highBuild >= 12) fails.push(`Z5-Z8 en build=${highBuild}% >= 12% (demasiada zona muy alta para larga distancia)`);
    if (fails.length > 0) {
      return { id: "C6", name: "Intensidad por distancia", axis: "CORRECCION", status: "FAIL",
        detail: `Larga distancia: ${fails.join("; ")}.`, value: highBuild };
    }
    if (z3Build < 10) {
      return { id: "C6", name: "Intensidad por distancia", axis: "CORRECCION", status: "WARN",
        detail: `Z3 build=${z3Build}% < 10% (énfasis de ritmo IM insuficiente).`, value: z3Build };
    }
    return { id: "C6", name: "Intensidad por distancia", axis: "CORRECCION", status: "PASS",
      detail: `Larga: Z3 build=${z3Build}% sube vs base=${z3Base}%, Z5-Z8 build=${highBuild}% < 12%.` };
  }

  if (isShort) {
    // Se INVIERTE: se espera presencia de zona alta en build.
    if (highBuild < 5) {
      return { id: "C6", name: "Intensidad por distancia", axis: "CORRECCION", status: "WARN",
        detail: `Corta distancia: Z5-Z8 en build=${highBuild}% < 5% (poca zona alta para evento corto).`, value: highBuild };
    }
    return { id: "C6", name: "Intensidad por distancia", axis: "CORRECCION", status: "PASS",
      detail: `Corta: Z5-Z8 en build=${highBuild}% (peso de zona alta presente).`, value: highBuild };
  }

  return { id: "C6", name: "Intensidad por distancia", axis: "CORRECCION", status: "NO_MEDIBLE",
    detail: `Distancia ${dist} sin regla de especificidad definida.` };
}

function c7LongSession(): CriterionResult {
  return { id: "C7", name: "Énfasis sesión larga", axis: "CORRECCION", status: "NO_MEDIBLE",
    detail: "El macro no resuelve sesiones; la sesión larga vive en el micro. Declarado para backlog." };
}

function c8StartRamp(p: GeneratedPlan): CriterionResult {
  // Multiplicador de la semana 1 del primer mesociclo de base.
  const baseMeso = p.perMeso.find((m) => m.meso.phase_label === "base") ?? p.perMeso[0];
  const week1 = baseMeso?.slots[0]?.effMult ?? 1;
  const ctlBajo = p.scenario.ctl_actual < 40;
  const rampStr = p.rampRate.toFixed(2);

  if (week1 >= 0.85 || p.rampRate > 8) {
    return { id: "C8", name: "Rampa al inicio", axis: "CORRECCION", status: "FAIL",
      detail: `Semana 1 arranca en ${week1.toFixed(2)}${week1 >= 0.85 ? " (>= 0.85, salto directo a casi pico)" : ""}, ramp_rate=${rampStr}${p.rampRate > 8 ? " (>8, overreaching)" : ""}.`, value: week1 };
  }
  if (week1 >= 0.7 && ctlBajo) {
    return { id: "C8", name: "Rampa al inicio", axis: "CORRECCION", status: "WARN",
      detail: `Semana 1 en ${week1.toFixed(2)} con CTL bajo (${p.scenario.ctl_actual}); se esperaba arranque 0.5-0.65.`, value: week1 };
  }
  return { id: "C8", name: "Rampa al inicio", axis: "CORRECCION", status: "PASS",
    detail: `Semana 1 arranca en ${week1.toFixed(2)} (<= 0.7), ramp_rate=${rampStr}.`, value: week1 };
}

// ─── Vector de plan (para DIVERSIDAD) ──────────────────────────────────────────

interface PlanVector {
  basePct: number;
  buildPct: number;
  peakPct: number;
  taperWeeks: number;
  maxRunNoDeload: number;
  rampRate: number;
  z3Build: number;
  highBuild: number;
  /**
   * Distribucion COMPLETA de zona en build (Z1..Z4 + agregado alto Z5-Z8).
   * Antes del arreglo D1 solo viajaban z3Build/highBuild, asi que dos
   * metodologias que divergen en Z1/Z2/Z4 (p.ej. linear_matveyev vs
   * pyramidal en build: 28/50/6 vs 25/53/6 en Z1/Z2/Z4) daban distancia
   * ~0.000 pese a tener plantillas de zona distintas. z3Build/highBuild se
   * mantienen ademas por compatibilidad con C6 y el resto de criterios.
   */
  z1Build: number;
  z2Build: number;
  z4Build: number;
}

function planVector(p: GeneratedPlan, zones: ZoneByPhase): PlanVector {
  const total = p.mesoplans.reduce((a, m) => a + m.duration_weeks, 0) || 1;
  const by = (label: string) => p.mesoplans.filter((m) => m.phase_label === label).reduce((a, m) => a + m.duration_weeks, 0);
  let maxRun = 0, run = 0;
  for (const w of p.perMeso.flatMap((m) => m.slots)) {
    if (w.type === "REC") run = 0; else { run++; if (run > maxRun) maxRun = run; }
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
    z1Build: zonePct(zones, "build", "Z1"),
    z2Build: zonePct(zones, "build", "Z2"),
    z4Build: zonePct(zones, "build", "Z4"),
  };
}

/** Distancia L1 normalizada entre dos vectores de plan (0 = idénticos). */
function vectorDistance(a: PlanVector, b: PlanVector): number {
  // Normalizadores por componente para que cada una aporte ~[0,1].
  const terms = [
    Math.abs(a.basePct - b.basePct),
    Math.abs(a.buildPct - b.buildPct),
    Math.abs(a.peakPct - b.peakPct),
    Math.abs(a.taperWeeks - b.taperWeeks) / 3,
    Math.abs(a.maxRunNoDeload - b.maxRunNoDeload) / 6,
    Math.min(1, Math.abs(a.rampRate - b.rampRate) / 5),
    Math.abs(a.z3Build - b.z3Build) / 40,
    Math.abs(a.highBuild - b.highBuild) / 40,
    // Zonas anadidas para que D1 sea sensible al ESTILO de metodologia (no
    // solo a Z3/alta): metodologias que divergen en Z1/Z2/Z4 dejan de dar
    // distancia 0.000 solo porque z3Build/highBuild coinciden.
    Math.abs(a.z1Build - b.z1Build) / 40,
    Math.abs(a.z2Build - b.z2Build) / 40,
    Math.abs(a.z4Build - b.z4Build) / 40,
  ];
  return terms.reduce((s, x) => s + x, 0) / terms.length;
}

// ─── Juez LLM ──────────────────────────────────────────────────────────────────

const MacroJudgeSchema = z.object({
  coach_grade: z.number().min(1).max(10).describe("Se nota la mano de un entrenador vs plantilla genérica"),
  correccion: z.number().min(1).max(10).describe("Respeta forma del taper, deload, especificidad por distancia"),
  individualizacion: z.number().min(1).max(10).describe("El plan parece hecho PARA ESTE atleta/evento, no reutilizable tal cual"),
  veredicto: z.enum(["coach_grade", "mixto", "muy_ia"]),
  defectos: z.array(z.string()).describe("Defectos concretos del plan, citando fases/semanas/zonas"),
});

type MacroJudge = z.infer<typeof MacroJudgeSchema>;

function judgeModel() {
  const override = process.env.MACRO_JUDGE_MODEL;
  if (override) return openai(override);
  // Modelo fuerte por defecto vía modelFor. mesocycle_refinement es la tarea
  // del macro; comparte modelo (gpt-5-mini). SEAM: cambiar aquí o por env var.
  return modelFor("mesocycle_refinement");
}

const JUDGE_SYSTEM = `Eres un entrenador profesional de triatlón y resistencia con 20+ años de experiencia y sólida fisiología. Evalúas la ESTRUCTURA MACRO de una periodización (no sesiones concretas).

Penaliza con dureza los defectos de un plan "muy IA":
- Taper plano o demasiado corto para larga distancia.
- Intensidad al revés: cargar Z5-Z8 en la fase específica de un Ironman en vez de enfatizar Z3 (ritmo de carrera, sub-umbral).
- Específico encadenado muchas semanas sin deload.
- Rampa intra-fase plana (meseta) o arranque al 85% desde la semana 1.
- Plan que serviría igual para cualquier atleta (sin individualización).

Premia que se note la mano del coach Y que el plan sea correcto. Devuelve JSON estricto.`;

async function judge(p: GeneratedPlan, zones: ZoneByPhase): Promise<MacroJudge | null> {
  if (process.env.ENABLE_MACRO_JUDGE !== "1") return null;
  const s = p.scenario;
  const seq = p.mesoplans.map((m) => `${m.phase_label}(${m.duration_weeks}s, ${m.loading_pattern})`).join(" -> ");
  const zoneSummary = ["base", "build", "peak", "race"].map((ph) => {
    const m = zones.get(ph);
    if (!m) return `${ph}: (sin datos)`;
    const parts = [...m.entries()].filter(([, v]) => v >= 1).map(([z, v]) => `${z}=${v}%`).join(" ");
    return `${ph}: ${parts}`;
  }).join("\n");
  const prompt = [
    `## Escenario ${s.id}: ${s.label}`,
    `Atleta: nivel N${s.athlete_level}, ${s.weekly_hours}h/sem, CTL ${s.ctl_actual}->${s.ctl_objetivo}, edad ${s.athlete_age ?? "n/d"}.`,
    `Evento A: ${s.distance}, plan de ${s.weeks} semanas, metodología ${s.methodology}.`,
    s.profile ? `Perfil: ${s.profile}.` : "",
    s.coach_intent ? `Intención de coach: ${s.coach_intent}.` : "",
    ``,
    `### Secuencia de fases (determinista)`,
    seq,
    ``,
    `### Multiplicadores efectivos semana a semana (1.0 = pico, REC baja)`,
    `[${p.weeklyMultipliers.map((x) => x.toFixed(2)).join(", ")}]`,
    `Ramp rate: ${p.rampRate.toFixed(2)} TSS/día/sem.`,
    ``,
    `### Distribución por zona y fase (de la metodología, NO varía por distancia)`,
    zoneSummary,
    ``,
    `Evalúa la estructura macro. Sé específico citando fases/semanas/zonas en los defectos.`,
  ].filter(Boolean).join("\n");

  try {
    const { object } = await generateObject({
      model: judgeModel(),
      schema: MacroJudgeSchema,
      system: JUDGE_SYSTEM,
      prompt,
    });
    return object;
  } catch (err) {
    console.warn(`[judge] ${s.id} falló: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

// ─── Score agregado por eje ────────────────────────────────────────────────────

function axisScore(criteria: CriterionResult[], axis: Axis): number | null {
  const applicable = criteria.filter((c) => c.axis === axis && c.status !== "NO_MEDIBLE");
  if (applicable.length === 0) return null;
  const sum = applicable.reduce((s, c) => s + (c.status === "PASS" ? 100 : c.status === "WARN" ? 50 : 0), 0);
  return Math.round(sum / applicable.length);
}

// ─── Reporte por escenario ─────────────────────────────────────────────────────

interface ScenarioReport {
  id: string;
  label: string;
  criteria: CriterionResult[];
  correctionScore: number | null;
  judge: MacroJudge | null;
}

// ─── Main ──────────────────────────────────────────────────────────────────────

function buildSupabase(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY. " +
        "Ejecuta con `npm run eval:macro-quality` (carga .env.local).",
    );
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

async function main() {
  console.log("=== Macro Quality Battery - calidad MACRO de periodizaciones (dos ejes) ===");
  console.log(`Escenarios: ${SCENARIOS.length}`);
  console.log(`Juez LLM: ${process.env.ENABLE_MACRO_JUDGE === "1" ? `ON (${process.env.MACRO_JUDGE_MODEL ?? "modelFor(mesocycle_refinement)"})` : "OFF (set ENABLE_MACRO_JUDGE=1)"}\n`);

  const supabase = buildSupabase();
  const ctx = createEvalRunContext();
  const start = Date.now();

  // Cache de zonas por metodología + banda de distancia (solo lectura). Fase 3:
  // el resultado ahora depende de la distancia (distance_band) ademas de la
  // metodologia, asi que la cache key incluye ambas.
  const zoneCache = new Map<string, ZoneByPhase>();
  async function zonesFor(code: MethodologyCode, distance: EventDistance): Promise<ZoneByPhase> {
    const key = `${code}::${distance}`;
    if (!zoneCache.has(key)) zoneCache.set(key, await fetchZoneTemplates(supabase, code, distance));
    return zoneCache.get(key)!;
  }
  // Cache paralelo SIN emphasis (misma banda real, D5).
  const zoneCacheNoEmphasis = new Map<string, ZoneByPhase>();
  async function zonesForNoEmphasis(code: MethodologyCode, distance: EventDistance): Promise<ZoneByPhase> {
    const key = `${code}::${distance}`;
    if (!zoneCacheNoEmphasis.has(key)) zoneCacheNoEmphasis.set(key, await fetchZoneTemplatesNoEmphasis(supabase, code, distance));
    return zoneCacheNoEmphasis.get(key)!;
  }

  const plans: GeneratedPlan[] = [];
  const reports: ScenarioReport[] = [];

  try {
    // ── Generación + criterios de CORRECCIÓN por escenario ───────────────────
    for (const s of SCENARIOS) {
      const plan = generatePlan(s);
      plans.push(plan);
      const zones = await zonesFor(s.methodology, s.distance);

      const criteria: CriterionResult[] = [
        c1PhaseProportions(plan),
        c2TaperShape(plan),
        c3TaperMagnitude(plan),
        c4DeloadCadence(plan),
        c5IntraPhaseRamp(plan),
        c6IntensitySpecificity(plan, zones),
        c7LongSession(),
        c8StartRamp(plan),
      ];

      const judgeResult = await judge(plan, zones);
      const correctionScore = axisScore(criteria, "CORRECCION");
      reports.push({ id: s.id, label: s.label, criteria, correctionScore, judge: judgeResult });

      console.log(`\n[${s.id}] ${s.label}`);
      for (const c of criteria) {
        const icon = c.status === "PASS" ? "✓" : c.status === "WARN" ? "!" : c.status === "FAIL" ? "✗" : "·";
        console.log(`  ${icon} ${c.id} [${c.status}] ${c.name}: ${c.detail}`);
      }
      console.log(`  → CORRECCIÓN: ${correctionScore ?? "n/d"}/100${judgeResult ? ` | juez coach_grade=${judgeResult.coach_grade} (${judgeResult.veredicto})` : ""}`);
    }

    // ── Criterios de DIVERSIDAD (entre planes) ───────────────────────────────
    console.log("\n" + "=".repeat(72));
    console.log("EJE DIVERSIDAD / INDIVIDUALIZACIÓN");
    console.log("=".repeat(72));

    const diversity: CriterionResult[] = [];

    // Cache de vectores
    const vectors = new Map<string, PlanVector>();
    for (const p of plans) vectors.set(p.scenario.id, planVector(p, await zonesFor(p.scenario.methodology, p.scenario.distance)));

    // D1 - divergencia por metodología: genera el MISMO atleta/evento (Ironman
    // 24s) con las 6 metodologías deterministas y mide divergencia de
    // vectores. Arreglo de metrica (diagnostico previo): el vector de plan
    // antes solo incluia z3Build/highBuild (Z5-Z8), que son las UNICAS dos
    // componentes de zona sensibles a metodologia en ese vector reducido -
    // el resto (Z1/Z2/Z4) se descartaba, asi que dos metodologias que
    // divergen ahi (p.ej. linear_matveyev vs pyramidal en build: Z1/Z2/Z4 =
    // 28/50/6 vs 25/53/6) daban distancia par ~0.000 aunque sus plantillas
    // de zona SI difieren. planVector() ahora incluye z1Build/z2Build/z4Build
    // ademas de z3Build/highBuild (distribucion casi completa de las 8
    // zonas en build). LIMITACION CONOCIDA que sigue sin medirse aqui: el
    // taper por metodologia (tier A/B/C, transicion post-A, mantenimiento -
    // ver reference_trainingpeaks_atp_periodization) no se conecta en este
    // harness headless porque distributeMesocycles/computePeakWeeks no
    // reciben el flag methodology_taper que si consume la capa de aceptacion
    // real (seed-*); conectarlo aqui requeriria pasar ese flag hasta
    // generatePlan(), fuera del alcance de este arreglo de metrica.
    {
      const methods: MethodologyCode[] = [
        "polarized_80_20", "threshold_sweet_spot", "pyramidal", "friel", "block_issurin", "linear_matveyev",
      ];
      const base: Scenario = {
        id: "D1base", label: "", weeks: 24, distance: "ironman",
        methodology: "polarized_80_20", athlete_level: 6, weekly_hours: 12,
        ctl_actual: 55, ctl_objetivo: 75, athlete_age: 38,
      };
      const vs: PlanVector[] = [];
      for (const m of methods) {
        const pl = generatePlan({ ...base, methodology: m });
        vs.push(planVector(pl, await zonesFor(m, base.distance)));
      }
      let minPair = 1, sumPair = 0, nPair = 0;
      let minPairLabel = "";
      for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
        const d = vectorDistance(vs[i]!, vs[j]!);
        if (d < minPair) minPairLabel = `${methods[i]} vs ${methods[j]}`;
        minPair = Math.min(minPair, d); sumPair += d; nPair++;
      }
      const avg = nPair > 0 ? sumPair / nPair : 0;
      const status: Status = minPair < 0.05 ? "FAIL" : avg < 0.15 ? "WARN" : "PASS";
      diversity.push({ id: "D1", name: "Divergencia por metodología", axis: "DIVERSIDAD", status,
        detail: `6 metodologías Ironman/24s: divergencia media=${avg.toFixed(3)}, par mínimo=${minPair.toFixed(3)} (${minPairLabel}). ` +
          `Vector incluye distribución completa Z1/Z2/Z3/Z4/alta(Z5-Z8) en build, no solo Z3+alta. ` +
          `Limitación conocida: el taper por metodología (tier A/B/C) no se mide aquí (el harness headless no consume methodology_taper).`,
        value: avg });
    }

    // D2 - divergencia por perfil de atleta, ahora MEDIBLE via el sesgo del
    // limitador (D-A, lib/periodization/discipline-volume.ts). El macro
    // headless (distributeMesocycles/computePeakWeeks/computeTssInverse) NO
    // consume performance_limiter_*, asi que ese camino sigue dando distancia
    // ~0 entre perfiles que solo difieren en limitador (P10a/P10b comparten
    // limitador=ninguno). Para medir el efecto real, este criterio llama
    // DIRECTAMENTE a resolveDisciplineHours (funcion pura ya exportada por el
    // motor, la MISMA que usa seed-plan-volume-core.ts al aceptar el macro)
    // sobre los dos perfiles multidisciplina opuestos P12a (corredor-limitado)
    // vs P12b (nadador-fuerte, limitador en bici) y mide la divergencia de
    // horas por disciplina en fase build (mayor volumen, PHASE_VOLUME_FACTOR=1.0).
    // No se toca el motor: se reutiliza su funcion pura sin modificarla.
    {
      const a = SCENARIOS.find((s) => s.id === "P12a");
      const b = SCENARIOS.find((s) => s.id === "P12b");
      if (a && b && a.limiter_discipline && b.limiter_discipline) {
        const hoursA = resolveDisciplineHours({
          modality: "triathlon", distance: a.distance, phase: "build",
          weekly_hours: a.weekly_hours, level_n: a.athlete_level,
          limiter_discipline: a.limiter_discipline, levels_by_discipline: a.levels_by_discipline,
        });
        const hoursB = resolveDisciplineHours({
          modality: "triathlon", distance: b.distance, phase: "build",
          weekly_hours: b.weekly_hours, level_n: b.athlete_level,
          limiter_discipline: b.limiter_discipline, levels_by_discipline: b.levels_by_discipline,
        });
        // Distancia L1 normalizada del vector de horas por disciplina (mismo
        // normalizador /5h que profile-divergence.ts: rango plausible por
        // disciplina con 10h/semana totales).
        const hourTerms = [
          Math.min(1, Math.abs(hoursA.natacion - hoursB.natacion) / 5),
          Math.min(1, Math.abs(hoursA.ciclismo - hoursB.ciclismo) / 5),
          Math.min(1, Math.abs(hoursA.carrera - hoursB.carrera) / 5),
        ];
        const dHours = hourTerms.reduce((s, x) => s + x, 0) / hourTerms.length;

        // Efecto aislado: mismas horas SIN limitador (bonus=0) para cada
        // perfil, para reportar honestamente cuanto de la divergencia es
        // ATRIBUIBLE al limitador (vs a la diferencia de share base por fase).
        const hoursANoLimiter = resolveDisciplineHours({
          modality: "triathlon", distance: a.distance, phase: "build",
          weekly_hours: a.weekly_hours, level_n: a.athlete_level,
          limiter_discipline: "none", levels_by_discipline: {},
        });
        const hoursBNoLimiter = resolveDisciplineHours({
          modality: "triathlon", distance: b.distance, phase: "build",
          weekly_hours: b.weekly_hours, level_n: b.athlete_level,
          limiter_discipline: "none", levels_by_discipline: {},
        });
        const noLimiterTerms = [
          Math.min(1, Math.abs(hoursANoLimiter.natacion - hoursBNoLimiter.natacion) / 5),
          Math.min(1, Math.abs(hoursANoLimiter.ciclismo - hoursBNoLimiter.ciclismo) / 5),
          Math.min(1, Math.abs(hoursANoLimiter.carrera - hoursBNoLimiter.carrera) / 5),
        ];
        const dHoursNoLimiter = noLimiterTerms.reduce((s, x) => s + x, 0) / noLimiterTerms.length;
        const limiterEffect = dHours - dHoursNoLimiter;

        // También se combina con el resto del vector de plan (fases/taper/
        // zonas) para no perder lo que D2 ya media (misma metodología/CTL/
        // horas en P12a/P12b, asi que ese componente aporta ~0 aqui - el
        // limitador es la ÚNICA fuente de divergencia entre P12a/P12b).
        const va = vectors.get("P12a"), vb = vectors.get("P12b");
        const dPlan = va && vb ? vectorDistance(va, vb) : 0;

        const status: Status = dHours < 0.02 ? "FAIL" : dHours < 0.05 ? "WARN" : "PASS";
        diversity.push({
          id: "D2", name: "Divergencia por perfil de atleta (limitador D-A)", axis: "DIVERSIDAD", status,
          detail:
            `corredor_limitado (limitador=carrera) vs nadador_fuerte (limitador=ciclismo), ` +
            `mismo evento/metodología/CTL/horas (70.3/18s/polarized/10h): ` +
            `horas build A=${JSON.stringify(hoursA)} B=${JSON.stringify(hoursB)}. ` +
            `Distancia de volumen por disciplina=${dHours.toFixed(3)} (sin limitador sería ${dHoursNoLimiter.toFixed(3)}, ` +
            `efecto atribuible al limitador=${limiterEffect >= 0 ? "+" : ""}${limiterEffect.toFixed(3)}). ` +
            `Distancia de plan (fases/taper/zonas, mismo evento)=${dPlan.toFixed(3)} - esperada ~0 porque P12a/P12b comparten todo salvo el limitador.`,
          value: dHours,
        });
      } else {
        diversity.push({ id: "D2", name: "Divergencia por perfil de atleta (limitador D-A)", axis: "DIVERSIDAD", status: "NO_MEDIBLE",
          detail: "Escenarios P12a/P12b no encontrados o sin limiter_discipline declarado." });
      }
    }

    // D3 - divergencia por INTENCIÓN DE COACH, ahora MEDIBLE via los 3 diales
    // de Fase 5 (dial_modifier en applyZoneEmphasis, lib/periodization/zone-emphasis.ts).
    // Antes de este arreglo, D3 comparaba el par I11a/I11b (mismo atleta+evento,
    // solo CTL objetivo distinto) sobre el vector de PLAN del macro headless, que
    // no consume ningun dial - la distancia medida (~0.016) era ruido del CTL
    // objetivo, no una senal del coach. El comentario "no hay dial explicito"
    // quedo obsoleto en cuanto F5 anadio volume_vs_intensity/
    // progresion_base_vs_especifico/limiter_emphasis.
    //
    // Mismo patron que D2 (llamar DIRECTAMENTE a la funcion pura del motor con
    // dos intenciones opuestas, sin tocar el motor): se toma UN escenario fijo
    // (I11a, Ironman/28s/polarized) y se aplica applyZoneEmphasis dos veces
    // sobre la MISMA plantilla base/fase (build, la de mayor carga especifica)
    // con dos perfiles de dial OPUESTOS:
    //   conservador: volume_vs_intensity=+1 (mas volumen/Z1-Z2), progresion_base_vs_especifico=-1 (menos especifico)
    //   agresivo:    volume_vs_intensity=-1 (mas intensidad/Z5-Z8), progresion_base_vs_especifico=+1 (mas especifico)
    // Los dos diales se alinean en la MISMA direccion en cada perfil (en vez de
    // aislar uno) porque asi es como un coach real movería la intencion
    // "conservador" vs "agresivo" - maximiza el swing medible sin inventar un
    // tercer perfil. limiter_emphasis se deja en 0 (no aplica sin limitador
    // declarado en este escenario).
    {
      const conservador: DialValues = { volume_vs_intensity: 1, progresion_base_vs_especifico: -1 };
      const agresivo: DialValues = { volume_vs_intensity: -1, progresion_base_vs_especifico: 1 };

      const s = SCENARIOS.find((sc) => sc.id === "I11a")!;
      const zonesBase = await fetchByPhaseRaw(supabase, s.methodology, s.distance);
      const buildBase = zonesBase.get("build") ?? [];

      if (buildBase.length === 0) {
        diversity.push({ id: "D3", name: "Divergencia por intención de coach (diales)", axis: "DIVERSIDAD", status: "NO_MEDIBLE",
          detail: `Sin zone_templates de build para ${s.methodology}/${s.distance}.` });
      } else {
        const withDial = (dials: DialValues) =>
          applyZoneEmphasis({ baseZoneTargets: buildBase, phase: "build", dials }).zoneTargets;

        const zConservador = withDial(conservador);
        const zAgresivo = withDial(agresivo);

        const asMap = (zt: ZoneTargetRow[]) => new Map(zt.map((z) => [z.zone_code, z.target_pct]));
        const mConservador = asMap(zConservador);
        const mAgresivo = asMap(zAgresivo);

        // Distancia L1 entre las dos distribuciones de zona (suma de |delta pp|
        // sobre las 8 zonas, dividida por 2 porque ambas suman 100 - un
        // desplazamiento de X pp de una zona a otra cuenta X en el donante y X
        // en el receptor). Normalizada a [0,1] igual que vectorDistance (100pp
        // de swing total = distancia 1).
        let l1Pp = 0;
        for (const zone of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
          l1Pp += Math.abs((mConservador.get(zone) ?? 0) - (mAgresivo.get(zone) ?? 0));
        }
        const l1PpHalved = l1Pp / 2;
        const d = l1PpHalved / 100;

        // pp que más se mueve una sola zona (para reportar "cuánto mueve el
        // coach" en unidades legibles, no solo la distancia normalizada).
        let maxZoneShift = 0;
        let maxZoneCode = "";
        for (const zone of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
          const shift = Math.abs((mConservador.get(zone) ?? 0) - (mAgresivo.get(zone) ?? 0));
          if (shift > maxZoneShift) { maxZoneShift = shift; maxZoneCode = zone; }
        }

        const status: Status = d < 0.05 ? "FAIL" : d < 0.12 ? "WARN" : "PASS";
        diversity.push({
          id: "D3", name: "Divergencia por intención de coach (diales)", axis: "DIVERSIDAD", status,
          detail:
            `Ironman/28s/polarized, fase build, MISMA plantilla base, dos perfiles de dial opuestos ` +
            `(conservador: volume_vs_intensity=+1/progresion_base_vs_especifico=-1 vs agresivo: -1/+1): ` +
            `distancia L1 normalizada=${d.toFixed(3)} (swing total=${l1PpHalved.toFixed(1)}pp repartidos entre zonas). ` +
            `Zona que más se mueve: ${maxZoneCode} con ${maxZoneShift.toFixed(1)}pp de diferencia entre perfiles. ` +
            `Conservador build: ${[...mConservador.entries()].map(([z, v]) => `${z}=${v}%`).join(" ")}. ` +
            `Agresivo build: ${[...mAgresivo.entries()].map(([z, v]) => `${z}=${v}%`).join(" ")}.`,
          value: d,
        });
      }
    }

    // D5 - zone_distribution_score (Fase 3): similitud coseno entre la MISMA
    // banda real de distancia CON emphasis (phase_sequence_factor +
    // limiter_zone_bias, via applyZoneEmphasis) y esa MISMA banda real SIN
    // emphasis (% base de methodology_zone_templates tal cual), en fase
    // build de cada escenario. Arreglo de metrica (diagnostico previo): la
    // version anterior comparaba banda real CON emphasis contra banda
    // GENERICA 'all' SIN emphasis - eso mezclaba dos efectos distintos (el
    // cambio de banda + el emphasis) y el nombre del criterio prometia
    // "emphasis vs generico" pero en realidad media divergencia de BANDA.
    // Ahora la banda se mantiene FIJA (la real de cada escenario) y solo
    // varia si se aplico o no applyZoneEmphasis, asi que D5 aisla el efecto
    // puro del emphasis. Un score bajo (poca similitud) sigue siendo la
    // senal ESPERADA de que el emphasis mueve la distribucion -- lo
    // contrario de D1-D4 (que buscan PASS con alta divergencia): aqui PASS =
    // el emphasis diverge lo suficiente de la plantilla base (evidencia de
    // que Fase 3 no es un no-op).
    {
      const perScenario: Array<{ id: string; score: number }> = [];
      for (const s of SCENARIOS) {
        const withEmphasis = await zonesFor(s.methodology, s.distance);
        const withoutEmphasis = await zonesForNoEmphasis(s.methodology, s.distance);
        const buildWith = withEmphasis.get("build");
        const buildWithout = withoutEmphasis.get("build");
        if (!buildWith || !buildWithout) continue;
        const score = computeZoneDistributionScore(
          Object.fromEntries(buildWith),
          Object.fromEntries(buildWithout),
        );
        perScenario.push({ id: s.id, score });
      }
      const avgScore = perScenario.length > 0
        ? Math.round(perScenario.reduce((s, x) => s + x.score, 0) / perScenario.length)
        : 100;
      // PASS = el emphasis diverge razonablemente de la plantilla base sin
      // emphasis (score de similitud BAJO -> forma distinta); FAIL = el
      // emphasis es un no-op (score de similitud MUY alto, ~100,
      // indistinguible de la plantilla base).
      const status: Status = avgScore >= 98 ? "FAIL" : avgScore >= 92 ? "WARN" : "PASS";
      diversity.push({
        id: "D5", name: "zone_distribution_score - emphasis puro, misma banda (Fase 3)", axis: "DIVERSIDAD", status,
        detail: `Similitud coseno media (build, MISMA banda real: con emphasis vs sin emphasis) = ${avgScore}/100 ` +
          `sobre ${perScenario.length} escenarios. Bajo = applyZoneEmphasis (phase_sequence_factor + limiter_zone_bias) ` +
          `mueve la forma de la distribucion respecto a la plantilla base (esperado); ~100 = el emphasis no cambia ` +
          `nada para esa metodologia/fase (senal de bug o de que phase_sequence_factor es ~1 ahi).`,
        value: avgScore,
      });
    }

    // D4 - no homogeneización entre todos los escenarios principales.
    {
      const mainPlans = plans.filter((p) => !p.scenario.id.startsWith("D1"));
      const sigs = new Set<string>();
      for (const p of mainPlans) {
        const v = vectors.get(p.scenario.id)!;
        // Firma redondeada del vector de plan.
        const sig = [
          v.basePct.toFixed(2), v.buildPct.toFixed(2), v.peakPct.toFixed(2),
          v.taperWeeks, v.maxRunNoDeload, v.rampRate.toFixed(1), v.z3Build, v.highBuild,
        ].join("|");
        sigs.add(sig);
      }
      const ratio = sigs.size / mainPlans.length;
      const status: Status = ratio <= 0.4 ? "FAIL" : ratio <= 0.65 ? "WARN" : "PASS";
      diversity.push({ id: "D4", name: "No homogeneización entre escenarios", axis: "DIVERSIDAD", status,
        detail: `${sigs.size}/${mainPlans.length} planes distinguibles (${(ratio * 100).toFixed(0)}%).`, value: ratio });
    }

    for (const c of diversity) {
      const icon = c.status === "PASS" ? "✓" : c.status === "WARN" ? "!" : c.status === "FAIL" ? "✗" : "·";
      console.log(`  ${icon} ${c.id} [${c.status}] ${c.name}: ${c.detail}`);
    }
    const diversityScore = axisScore(diversity, "DIVERSIDAD");

    // ── Resumen ──────────────────────────────────────────────────────────────
    console.log("\n" + "=".repeat(72));
    console.log("RESUMEN");
    console.log("=".repeat(72));

    const correctionScores = reports.map((r) => r.correctionScore).filter((x): x is number => x != null);
    const avgCorrection = correctionScores.length > 0
      ? Math.round(correctionScores.reduce((s, x) => s + x, 0) / correctionScores.length) : 0;

    console.log("\nPor escenario (eje CORRECCIÓN):");
    for (const r of reports) {
      const pass = r.criteria.filter((c) => c.status === "PASS").length;
      const warn = r.criteria.filter((c) => c.status === "WARN").length;
      const fail = r.criteria.filter((c) => c.status === "FAIL").length;
      const nm = r.criteria.filter((c) => c.status === "NO_MEDIBLE").length;
      console.log(`  ${r.id.padEnd(6)} ${r.label.padEnd(52)} score=${String(r.correctionScore ?? "n/d").padStart(3)}/100 [P:${pass} W:${warn} F:${fail} NM:${nm}]`);
    }

    // Conteo de FAIL por criterio (problemas sistémicos)
    const failByCriterion = new Map<string, number>();
    const warnByCriterion = new Map<string, number>();
    for (const r of reports) for (const c of r.criteria) {
      if (c.status === "FAIL") failByCriterion.set(c.id, (failByCriterion.get(c.id) ?? 0) + 1);
      if (c.status === "WARN") warnByCriterion.set(c.id, (warnByCriterion.get(c.id) ?? 0) + 1);
    }
    console.log("\nFALLOS por criterio (severidad sistémica):");
    const allIds = ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"];
    for (const id of allIds) {
      const f = failByCriterion.get(id) ?? 0;
      const w = warnByCriterion.get(id) ?? 0;
      if (f > 0 || w > 0) console.log(`  ${id}: FAIL×${f}  WARN×${w}  (de ${reports.length} escenarios)`);
    }

    console.log(`\nScore medio CORRECCIÓN: ${avgCorrection}/100 sobre ${reports.length} escenarios.`);
    console.log(`Score DIVERSIDAD: ${diversityScore ?? "n/d"}/100.`);
    console.log(`Tiempo: ${((Date.now() - start) / 1000).toFixed(1)}s`);

    // ── Dump JSON ────────────────────────────────────────────────────────────
    const zoneDistributionD5 = diversity.find((d) => d.id === "D5");
    const jsonReport = {
      version: "v2-fase3-zone-emphasis",
      timestamp: new Date().toISOString(),
      judge_enabled: process.env.ENABLE_MACRO_JUDGE === "1",
      judge_model: process.env.MACRO_JUDGE_MODEL ?? "modelFor(mesocycle_refinement)",
      avg_correction_score: avgCorrection,
      diversity_score: diversityScore,
      fail_by_criterion: Object.fromEntries(failByCriterion),
      warn_by_criterion: Object.fromEntries(warnByCriterion),
      // Fase 3 (plan-implementacion.md): zone_distribution_score (coseno,
      // build, misma banda real CON emphasis vs SIN emphasis) medido en D5.
      // El score COMPUESTO de Fase 3
      // (0.30 zone_distribution + 0.25 ramp + 0.25 taper + 0.20 coverage,
      // lib/periodization/zone-emphasis.ts:computeCompositePlanScore) NO se
      // calcula aqui: este harness headless no genera sesiones reales de
      // catalogo (no hay coverage real que medir). El sitio correcto para el
      // composite es scripts/eval/plan-quality-battery.ts (tiene C1=coverage
      // real y C2=zona real via DB) cuando se decida re-baselinarlo con el
      // componente nuevo -- ver docs/specs/copiloto-individualizacion/plan-implementacion.md
      // Fase 3 punto 2 y R-1 (no mezclar el cambio de score con otros cambios
      // de motor en el mismo commit).
      zone_distribution_score_d5: zoneDistributionD5?.value ?? null,
      phase3_composite_score_note:
        "computeCompositePlanScore (0.30 zone_distribution + 0.25 ramp + 0.25 taper + 0.20 coverage) vive en lib/periodization/zone-emphasis.ts, pendiente de conectar a plan-quality-battery.ts (tiene coverage real via C1); no calculado en este harness headless.",
      scenarios: reports.map((r) => ({
        id: r.id,
        label: r.label,
        correction_score: r.correctionScore,
        criteria: r.criteria.map((c) => ({ id: c.id, name: c.name, axis: c.axis, status: c.status, detail: c.detail, value: c.value ?? null })),
        judge: r.judge,
      })),
      diversity: diversity.map((c) => ({ id: c.id, name: c.name, status: c.status, detail: c.detail, value: c.value ?? null })),
    };
    const outPath = "scripts/eval/_macro-quality-report.json";
    writeFileSync(outPath, JSON.stringify(jsonReport, null, 2), "utf8");
    console.log(`\nInforme detallado → ${outPath}`);

    // Exit code: no-cero si hay invariantes de CORRECCIÓN fallando de forma sistémica.
    const invariantFails = (failByCriterion.get("C2") ?? 0) + (failByCriterion.get("C3") ?? 0) + (failByCriterion.get("C4") ?? 0);
    if (invariantFails > 0) process.exitCode = 1;
  } finally {
    // El macro determinista no persiste filas. Cleanup por contrato (queda vacío).
    const cleanup = await runCleanup(supabase, ctx);
    if (cleanup.errors.length > 0) console.error("[cleanup] ERRORS:", cleanup.errors);
  }
}

main().catch((err) => {
  console.error("Fatal macro-quality error:", err);
  process.exit(1);
});
