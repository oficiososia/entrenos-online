/**
 * build-plans.ts — BATERÍA del bucle de mejora continua (rúbrica v1).
 * Genera los 12 escenarios de docs/specs/motor-mejora-continua/rubrica.md
 * end-to-end vía service-role, SIN LLM (determinista), y computa los GATES
 * automáticos por plan (deload real, pico único, sobrecarga entre mesos, cero
 * Z5+ en pico de larga, violaciones del scheduler, presupuesto de horas).
 *
 * Reutiliza la secuencia probada: insert atleta (+niveles/limitador/diales) →
 * periodización + evento → proposal → orchestrate_macro_materialize →
 * seedMicrocycleZoneTargets (banda+contexto) → fillFotoGridCore.
 *
 * Limpia los atletas de baterías anteriores (last_name marcador) antes de
 * generar. Mantiene los planes nuevos para verlos en la app y para el juez.
 * Los atletas nuevos se marcan `is_test=true` (F1 review-interactiva-
 * entrenador.md, migración 20260717120000_athletes_is_test.sql) para quedar
 * ocultos del roster/dashboard reales por defecto — requiere esa migración
 * ya aplicada.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/build-plans.ts
 *   (ITER=02 para etiquetar otra iteración; default 01)
 */
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import * as path from "node:path";

import { callMacroMaterialize } from "@/lib/orchestrator/db-helpers";
import { seedMicrocycleZoneTargets, type ZoneEmphasisContext } from "@/lib/methodologies/seed-zone-targets";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";
import { distanceToBand, type DialValues } from "@/lib/periodization/zone-emphasis";
import { blockModeToEngineParams, type BlockMode } from "@/lib/periodization/block-modes";
import {
  computeGapNormalizado,
  planPhaseFromTrainingPhaseCode,
  type Discipline,
} from "@/lib/periodization/discipline-volume";
import { buildWeekSchedule, type ZoneCount } from "@/lib/periodization/build-week-schedule";
import { buildDefaultMacro } from "@/lib/periodization/build-default-macro";
import { deriveSessionObjective } from "@/lib/periodization/session-objective";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const COACH = "9388b85d-83e4-49c9-8627-af64c789cb37"; // coach de test1 (ownership)
const START = "2026-02-02"; // lunes
const ITER = process.env.ITER ?? "01";
const BATTERY_MARKERS = ["(verificación)", "(batería)"];
const PHASE_CODE: Record<number, string> = { 1: "base", 2: "especifico", 3: "pico", 4: "descarga", 5: "transicion", 6: "mantenimiento" };
const LIMITER_COLUMN: Record<Discipline, string> = {
  natacion: "performance_limiter_swim",
  ciclismo: "performance_limiter_bike",
  carrera: "performance_limiter_run",
};

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!) + n * 86400000);
  return dt.toISOString().slice(0, 10);
}

// ─── Escenarios (batería v1 — rubrica.md) ───────────────────────────────────

interface Scenario {
  key: string;
  label: string;
  sport: "triathlon" | "run" | "bike" | "duathlon";
  /**
   * Valores REALES del CHECK athletes_modality_check. OJO (hallazgo it01):
   * divergen del tipo TS `Modality` de discipline-volume.ts ("running" vs
   * "running_only") y NO existe "duathlon" — ver harnessFindings.
   */
  modality: "triathlon" | "running_only" | "cycling_only" | "swimming_only";
  /** EventDistance (athlete_goal_events.distance). */
  distance: string;
  weeks: number;
  /** null = edge sin datos (weekly_hours_target NULL). */
  hours: number | null;
  /** Techo declarado (athletes.max_weekly_hours) — ejercita el clamp de la semana pico. */
  maxHours?: number;
  /** Prioridad del evento (buildDefaultMacro): A taper completo / B 1 sem / C train-through. Default A. */
  tier?: "A" | "B" | "C";
  /** undefined = 7 días; null = edge sin datos (available_days NULL). */
  availableDays?: number[] | null;
  /** Niveles N (1-10) por disciplina; ausente = sin niveles (edge). */
  levels?: Partial<Record<Discipline, number>>;
  limiter?: Discipline;
  dials?: DialValues;
  /**
   * MODO DE BLOQUE legible para el coach (it17, lib/periodization/block-modes.ts):
   * base|calidad|descarga|afinamiento. El harness lo traduce con
   * `blockModeToEngineParams(mode, band)` a los knobs del motor y lo aplica por el
   * MISMO camino que los diales: HORAS (hoursMultiplier → presupuesto semanal) +
   * ZONA (qualityBias distance-aware + applyZoneEmphasis, via ZoneEmphasisContext.
   * blockMode → applyBlockMode en seed-zone-targets). Un escenario declara O `mode`
   * O `dials`, no ambos (son dos expresiones alternativas de la misma intención).
   */
  mode?: BlockMode;
  noEvent?: boolean;
  /** Fuerza phase_id en todos los mesos (mantenimiento → 1=base). */
  forcePhase?: number;
  /** Códigos de plan_warnings que DEBEN existir tras generar (gate de honestidad). */
  expectWarnings?: string[];
  /** Contexto para el juez (qué estresa / expectativa). */
  note?: string;
}

const SCENARIOS: Scenario[] = [
  { key: "im-ancla", label: "IM ancla", sport: "triathlon", modality: "triathlon", distance: "ironman", weeks: 24, hours: 16, maxHours: 19, levels: { natacion: 6, ciclismo: 6, carrera: 6 } },
  { key: "im-justo", label: "IM ventana justa", sport: "triathlon", modality: "triathlon", distance: "ironman", weeks: 16, hours: 11, availableDays: [1, 2, 3, 4, 6], levels: { natacion: 4, ciclismo: 4, carrera: 4 } },
  { key: "half-limitador", label: "70.3 limitador natación", sport: "triathlon", modality: "triathlon", distance: "70.3", weeks: 20, hours: 13, levels: { natacion: 4, ciclismo: 7, carrera: 7 }, limiter: "natacion" },
  { key: "oly-diales", label: "Olímpico diales a intensidad", sport: "triathlon", modality: "triathlon", distance: "olympic", weeks: 12, hours: 10, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, dials: { volume_vs_intensity: -0.7, progresion_base_vs_especifico: 0.7 }, expectWarnings: ["dial_fuera_doctrina"] },
  { key: "oly-modo-calidad", label: "Olímpico · modo CALIDAD", sport: "triathlon", modality: "triathlon", distance: "olympic", weeks: 12, hours: 10, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, mode: "calidad", note: "MODO de bloque (it17): el coach elige el CARÁCTER 'calidad' en vez de mover diales crudos. En corta la calidad es Z5+ (VO2/anaeróbico): el qualityBias distance-aware sube la banda alta (×1.2, más suave que el ×1.28 de oly-diales) MANTENIENDO las horas (hoursMultiplier=1.0). El juez valora que suba la calidad específica de la distancia sin romper deload/pico/taper ni superar el techo doctrinal (Z5+ pico≈10%, semana race≈12.9% < 13%)." },
  { key: "sprint-novato", label: "Sprint principiante 4 días", sport: "triathlon", modality: "triathlon", distance: "sprint", weeks: 10, hours: 8, availableDays: [2, 4, 6, 7], levels: { natacion: 3, ciclismo: 3, carrera: 3 } },
  { key: "maraton", label: "Maratón (run) · tier B", sport: "run", modality: "running_only", distance: "marathon", weeks: 16, hours: 9, tier: "B", levels: { carrera: 5 }, note: "Evento B: taper de 1 semana (afilamiento corto), no el completo de un A." },
  { key: "diez-k", label: "10k (run) · tier C", sport: "run", modality: "running_only", distance: "10k", weeks: 10, hours: 6, tier: "C", levels: { carrera: 5 }, expectWarnings: ["sin_taper_train_through"], note: "Evento C: train-through (SIN meso de descarga) — se compite entrenando. El juez valora que NO haya taper y que se comunique." },
  { key: "bici-fondo", label: "Fondo bici (custom)", sport: "bike", modality: "cycling_only", distance: "custom", weeks: 16, hours: 12, levels: { ciclismo: 6 } },
  { key: "duatlon", label: "Duatlón sprint", sport: "duathlon", modality: "triathlon", distance: "sprint", weeks: 12, hours: 9, levels: { ciclismo: 5, carrera: 5 }, note: "La BD NO permite modality 'duathlon' (CHECK) → atleta como 'triathlon' + evento sport='duathlon'. El juez valora si el plan resultante es realmente de 2 disciplinas o mete natación fantasma." },
  { key: "edge-im-8s", label: "EDGE IM a 8 semanas", sport: "triathlon", modality: "triathlon", distance: "ironman", weeks: 8, hours: 12, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, expectWarnings: ["ventana_insuficiente"], note: "Ventana insuficiente para un IM: el sistema debería avisar (no fingir que 8 semanas bastan)." },
  { key: "edge-sin-datos", label: "EDGE atleta sin datos", sport: "triathlon", modality: "triathlon", distance: "olympic", weeks: 12, hours: null, availableDays: null, expectWarnings: ["horas_asumidas", "nivel_asumido", "dias_asumidos"], note: "Sin horas objetivo, ni niveles, ni días declarados. Desde 20260815140000 available_days es ANULABLE y sin default, así que omitir la columna deja NULL de verdad y el motor emite `dias_asumidos` — antes caía al default 1-7 y la suposición era muda (el escenario ya pedía este caso; la BD no podía representarlo). Debería degradar con aviso/valores prudentes, no inventar en silencio ni romper." },
  { key: "edge-mantenimiento", label: "EDGE mantenimiento sin evento", sport: "triathlon", modality: "triathlon", distance: "custom", weeks: 12, hours: 8, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, noEvent: true, forcePhase: 6, expectWarnings: ["sin_evento"], note: "Sin evento A → fase MANTENIMIENTO real (training_phase 6): volumen sostenido (factor inter-meso 1.0, sin rampa +5%), no construcción. El juez valora que 'mantener' realmente mantenga." },
];

/** Mesos con fase FORZADA (edge mantenimiento): mismo chunking, sin taper. */
function buildForcedMesos(startMonday: string, weeks: number, forcePhase: number) {
  const nMesos = Math.min(5, Math.max(2, Math.round(weeks / 4)));
  const base = Math.floor(weeks / nMesos);
  let remainder = weeks - base * nMesos;
  const specs: Array<{ phase_id: number; start_date: string; end_date: string; order_index: number; loading_pattern: string | null }> = [];
  let cursor = 0;
  for (let i = 0; i < nMesos; i++) {
    const chunk = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    specs.push({
      phase_id: forcePhase,
      start_date: addDays(startMonday, cursor * 7),
      end_date: addDays(startMonday, (cursor + chunk) * 7 - 1),
      order_index: i,
      loading_pattern: chunk >= 2 ? `${chunk - 1}+1` : null,
    });
    cursor += chunk;
  }
  return specs;
}

// ─── Gates automáticos ───────────────────────────────────────────────────────

interface GateResult {
  deloadFails: number;
  doublePeakMesos: number;
  interMesoNoProgress: number;
  highZoneLongPeakWeeks: number;
  /** Semanas REC/RECU con sesiones Z5+ en la rejilla (doctrina: REC sin HIT). */
  recWeeksWithHit: number;
  /**
   * Semanas cuyo % de TIEMPO en Z5-Z8 supera el techo doctrinal (cejuela.md:
   * máx. medido ≥VT2 = 11.3% élite → techo 13% con margen). Escenarios con
   * diales de intensidad explícitos quedan exentos (intención del coach).
   * Habría cazado el P0 de it01 sin necesidad de juez.
   */
  z5TimeCeilingWeeks: number;
  schedWarnings: number;
  schedHardStackDays: number;
  schedHardTooClose: number;
  schedLongsSameDay: number;
  /** Sesiones prescritas en la foto que el scheduler NO pudo colocar (foto ≠ calendario). */
  schedUnplaced: number;
  /** CALENDARIO REAL (workout_assignments.scheduled_date): microciclos con ≥3 sesiones apiladas en 1 solo día (P0 it11). */
  realCalSingleDayWeeks: number;
  /** CALENDARIO REAL: asignaciones cuya fecha cae en un día NO disponible del atleta. */
  realCalAvailViolations: number;
  /** CALENDARIO REAL: máximo de sesiones en un mismo día (informativo). */
  realCalMaxPerDay: number;
  /** Avisos persistidos por el motor (plan_warnings) para este plan. */
  planWarnings: number;
  /** Códigos de expectWarnings que NO aparecieron (honestidad en edges). */
  missingExpectedWarnings: number;
  budgetRatio: number | null;
  distinctWeeklyHours: number;
  weeks: number;
  pass: boolean;
}

interface Lookups {
  zoneById: Map<number, { code: string; discipline_id: number }>;
  discCodeById: Map<number, string>;
}

async function computeGates(pid: string, sc: Scenario, lookups: Lookups): Promise<GateResult> {
  const { data: mesoRows } = await supa.from("mesocycles").select("id, phase_id").eq("periodization_id", pid);
  const mesos = (mesoRows ?? []) as Array<{ id: string; phase_id: number }>;
  const mesoIds = mesos.map((m) => m.id);
  const phaseByMeso = new Map(mesos.map((m) => [m.id, PHASE_CODE[m.phase_id] ?? "base"] as const));

  const { data: microRows } = await supa
    .from("microcycles")
    .select("id, week_start, microcycle_type, mesocycle_id")
    .in("mesocycle_id", mesoIds);
  const micros = ((microRows ?? []) as Array<{ id: string; week_start: string; microcycle_type: string | null; mesocycle_id: string }>).sort(
    (a, b) => a.week_start.localeCompare(b.week_start),
  );
  const microIds = micros.map((m) => m.id);

  const { data: volRows } = await supa
    .from("microcycle_plan_volume")
    .select("microcycle_id, planned_duration_s")
    .in("microcycle_id", microIds);
  const hoursByMicro = new Map<string, number>();
  for (const r of (volRows ?? []) as Array<{ microcycle_id: string; planned_duration_s: number | null }>) {
    hoursByMicro.set(r.microcycle_id, (hoursByMicro.get(r.microcycle_id) ?? 0) + (r.planned_duration_s ?? 0) / 3600);
  }

  const { data: ztRows } = await supa
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct")
    .in("microcycle_id", microIds);
  const zt = (ztRows ?? []) as Array<{ microcycle_id: string; zone_code: string; target_pct: number }>;

  const { data: zdRows } = await supa
    .from("microcycle_zone_distribution")
    .select("microcycle_id, zone_id, discipline_id, planned_sessions_count")
    .in("microcycle_id", microIds);
  const zd = (zdRows ?? []) as Array<{ microcycle_id: string; zone_id: number; discipline_id: number; planned_sessions_count: number }>;

  // A. Deload real por meso + B. pico único + C. progresión entre mesos.
  const byMeso = new Map<string, typeof micros>();
  for (const mc of micros) {
    const arr = byMeso.get(mc.mesocycle_id) ?? [];
    arr.push(mc);
    byMeso.set(mc.mesocycle_id, arr);
  }
  // Meso de carga inmediatamente ANTES de la descarga (taper): cierra en
  // IMPACTO por doctrina (el taper ES su descarga — no una REC redundante,
  // G1 it03) → exento del check "cierra en REC".
  const mesoFirstWeek = new Map<string, string>();
  for (const [mesoId, arr] of byMeso) {
    mesoFirstWeek.set(
      mesoId,
      arr.reduce<string>((min, m) => (min === "" || m.week_start < min ? m.week_start : min), ""),
    );
  }
  const orderedMesoIds = [...byMeso.keys()].sort((a, b) =>
    (mesoFirstWeek.get(a) ?? "").localeCompare(mesoFirstWeek.get(b) ?? ""),
  );
  const preTaperMesos = new Set<string>();
  for (let i = 0; i < orderedMesoIds.length - 1; i++) {
    if (phaseByMeso.get(orderedMesoIds[i + 1]!) === "descarga") preTaperMesos.add(orderedMesoIds[i]!);
  }

  let deloadFails = 0;
  let doublePeakMesos = 0;
  const mesoSummaries: Array<{ mesoId: string; phase: string; firstWeek: string; peakHours: number }> = [];
  for (const [mesoId, arr] of byMeso) {
    const sorted = [...arr].sort((a, b) => a.week_start.localeCompare(b.week_start));
    const hrs = sorted.map((m) => hoursByMicro.get(m.id) ?? 0);
    const types = sorted.map((m) => m.microcycle_type ?? "");
    // El meso de TAPER (descarga: todo AJUSTE descendente) no es un bloque de
    // carga; el meso pre-taper cierra en IMPACTO (el taper es su descarga).
    const isTaperMeso = types.length > 0 && types.every((t) => t === "AJUSTE");
    if (!isTaperMeso && !preTaperMesos.has(mesoId) && sorted.length >= 3) {
      const last = sorted[sorted.length - 1]!;
      const lastHours = hrs[hrs.length - 1]!;
      const working = sorted.filter((m) => m.microcycle_type !== "REC" && m.microcycle_type !== "RECU");
      const workingMin = Math.min(...working.map((m) => hoursByMicro.get(m.id) ?? 0));
      const isDeloadType = last.microcycle_type === "REC" || last.microcycle_type === "RECU" || last.microcycle_type === "AJUSTE";
      if (!isDeloadType || !(lastHours < workingMin)) deloadFails++;
    }
    if (sorted.length <= 5 && types.filter((t) => t === "IMPACTO").length > 1) doublePeakMesos++;
    mesoSummaries.push({
      mesoId,
      phase: phaseByMeso.get(mesoId) ?? "base",
      firstWeek: sorted[0]?.week_start ?? "",
      peakHours: Math.max(...hrs, 0),
    });
  }
  mesoSummaries.sort((a, b) => a.firstWeek.localeCompare(b.firstWeek));
  let interMesoNoProgress = 0;
  for (let i = 1; i < mesoSummaries.length; i++) {
    const prev = mesoSummaries[i - 1]!;
    const cur = mesoSummaries[i]!;
    const loadPhase = cur.phase === "base" || cur.phase === "especifico";
    if (loadPhase && cur.phase === prev.phase && !(cur.peakHours > prev.peakHours)) interMesoNoProgress++;
  }

  // D. Cero Z5+ en pico de larga distancia.
  const band = sc.noEvent ? "all" : distanceToBand(sc.distance);
  let highZoneLongPeakWeeks = 0;
  if (band === "long") {
    const picoMicros = new Set(micros.filter((m) => phaseByMeso.get(m.mesocycle_id) === "pico").map((m) => m.id));
    const badWeeks = new Set<string>();
    for (const r of zt) {
      if (picoMicros.has(r.microcycle_id) && /^Z[5-8]$/.test(r.zone_code) && Number(r.target_pct) > 0.01) {
        badWeeks.add(r.microcycle_id);
      }
    }
    highZoneLongPeakWeeks = badWeeks.size;
  }

  // D2. Techo doctrinal de TIEMPO en Z5-Z8 por semana (13% = 11.3% élite +
  //     margen de redondeo). Exento cuando el coach pidió MÁS intensidad de forma
  //     EXPLÍCITA: con diales crudos O con un MODO de bloque que sube la calidad
  //     (it17: 'calidad'/'afinamiento' suben la banda de calidad de la distancia —
  //     misma "intención del coach" que un dial, pues el modo ES la capa legible
  //     por encima de los diales, block-modes.ts). En corta, un bloque de calidad
  //     puede acercarse al techo por diseño (la semana race sale ≈12.9%, ya bajo el
  //     13% incluso con el ×1.2 del qualityBias): la exención lo trata como
  //     intención declarada, no como degradación silenciosa. 'base'/'descarga'
  //     BAJAN la intensidad → NO exentos (jamás rozarían el techo).
  const Z5_TIME_CEILING = 13;
  const coachAskedIntensity = !!sc.dials || sc.mode === "calidad" || sc.mode === "afinamiento";
  let z5TimeCeilingWeeks = 0;
  if (!coachAskedIntensity) {
    const z5ByMicro = new Map<string, number>();
    for (const r of zt) {
      if (/^Z[5-8]$/.test(r.zone_code)) {
        z5ByMicro.set(r.microcycle_id, (z5ByMicro.get(r.microcycle_id) ?? 0) + Number(r.target_pct));
      }
    }
    z5TimeCeilingWeeks = [...z5ByMicro.values()].filter((v) => v > Z5_TIME_CEILING).length;
  }

  // D3. REC sin HIT: semanas de descarga con sesiones Z5+ en la rejilla.
  const recMicros = new Set(
    micros.filter((m) => m.microcycle_type === "REC" || m.microcycle_type === "RECU").map((m) => m.id),
  );
  const recBad = new Set<string>();
  for (const r of zd) {
    const zone = lookups.zoneById.get(r.zone_id);
    if (!zone) continue;
    if (recMicros.has(r.microcycle_id) && /^Z[5-8]$/.test(zone.code) && r.planned_sessions_count > 0) {
      recBad.add(r.microcycle_id);
    }
  }
  const recWeeksWithHit = recBad.size;

  // E. Scheduler: reglas de recuperación semana a semana.
  const levelVals = Object.values(sc.levels ?? {});
  const levelN = levelVals.length > 0 ? Math.round(levelVals.reduce((a, b) => a + b, 0) / levelVals.length) : 6;
  const availableDays = sc.availableDays == null ? [1, 2, 3, 4, 5, 6, 7] : sc.availableDays;
  let schedWarnings = 0;
  let schedHardStackDays = 0;
  let schedHardTooClose = 0;
  let schedLongsSameDay = 0;
  let schedUnplaced = 0;
  const zdByMicro = new Map<string, ZoneCount[]>();
  for (const r of zd) {
    const zone = lookups.zoneById.get(r.zone_id);
    const disc = lookups.discCodeById.get(r.discipline_id);
    if (!zone || !disc || r.planned_sessions_count <= 0) continue;
    const arr = zdByMicro.get(r.microcycle_id) ?? [];
    arr.push({ discipline: disc, zone: zone.code, count: r.planned_sessions_count });
    zdByMicro.set(r.microcycle_id, arr);
  }
  for (const mc of micros) {
    const zoneCounts = zdByMicro.get(mc.id) ?? [];
    if (zoneCounts.length === 0) continue;
    const phase = planPhaseFromTrainingPhaseCode(phaseByMeso.get(mc.mesocycle_id));
    const sched = buildWeekSchedule({ zoneCounts, phase, microcycleType: mc.microcycle_type, levelN, availableDays });
    schedWarnings += sched.warnings.length;
    // Coherencia foto↔calendario: lo prescrito en la rejilla debe CABER en la
    // semana del atleta; cada sesión sin colocar es una mentira de la foto.
    const prescribed = zoneCounts.reduce((a, z) => a + z.count, 0);
    const placed = sched.days.reduce((a, d) => a + d.sessions.length, 0);
    schedUnplaced += Math.max(0, prescribed - placed);
    for (const day of sched.days) {
      const hard = day.sessions.filter((s) => Number(s.zone.replace(/\D/g, "")) >= 4).length;
      if (hard > 1) schedHardStackDays++;
      const longs = day.sessions.filter((s) => s.isLong).length;
      if (longs > 1) schedLongsSameDay++;
    }
    // Duras del MISMO sistema a <48h: el punto ciego que schedHardStackDays (solo
    // MISMO día) no veía (P1 it15: ciclismo Z4/Z5/Z6 en días CONTIGUOS). Cuenta 1
    // por (micro, disciplina) con un par de duras a <2 días. buildWeekSchedule es
    // el mismo scheduler que usa assign-catalog-workouts → fiel al calendario real.
    const hardDaysByDisc = new Map<string, number[]>();
    for (const day of sched.days) {
      for (const s of day.sessions) {
        if (Number(s.zone.replace(/\D/g, "")) < 4) continue;
        const q = hardDaysByDisc.get(s.discipline) ?? [];
        q.push(day.day);
        hardDaysByDisc.set(s.discipline, q);
      }
    }
    for (const ds of hardDaysByDisc.values()) {
      const sorted = [...ds].sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i += 1) {
        if (sorted[i]! - sorted[i - 1]! < 2) {
          schedHardTooClose += 1;
          break;
        }
      }
    }
  }

  // E2. Calendario REAL: lee `workout_assignments.scheduled_date` (lo que el coach
  //     ve en la pestaña "Calendario"), NO la simulación de arriba. Cierra el punto
  //     ciego del P0 it11 — assign-catalog-workouts apilaba todo en lunes y los
  //     gates de arriba (que re-simulaban con buildWeekSchedule) lo daban en verde.
  let realCalSingleDayWeeks = 0;
  let realCalAvailViolations = 0;
  let realCalMaxPerDay = 0;
  const { data: waRows } = await supa
    .from("workout_assignments")
    .select("microcycle_id, scheduled_date")
    .in("microcycle_id", micros.map((m) => m.id));
  const isodow = (d: string): number => ((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7) + 1;
  const byMicroDate = new Map<string, Map<string, number>>();
  for (const r of (waRows ?? []) as Array<{ microcycle_id: string; scheduled_date: string | null }>) {
    if (!r.scheduled_date) continue;
    if (!availableDays.includes(isodow(r.scheduled_date))) realCalAvailViolations++;
    const m = byMicroDate.get(r.microcycle_id) ?? new Map<string, number>();
    m.set(r.scheduled_date, (m.get(r.scheduled_date) ?? 0) + 1);
    byMicroDate.set(r.microcycle_id, m);
  }
  for (const dates of byMicroDate.values()) {
    const total = [...dates.values()].reduce((a, b) => a + b, 0);
    realCalMaxPerDay = Math.max(realCalMaxPerDay, Math.max(0, ...dates.values()));
    if (total >= 3 && dates.size === 1) realCalSingleDayWeeks++;
  }

  // F. Presupuesto + G. flatness canary.
  const workingHours = micros
    .filter((m) => m.microcycle_type === "CARGA" || m.microcycle_type === "IMPACTO")
    .map((m) => Math.round((hoursByMicro.get(m.id) ?? 0) * 10) / 10);
  const budgetRatio =
    sc.hours != null && workingHours.length > 0
      ? Math.round((workingHours.reduce((a, b) => a + b, 0) / workingHours.length / sc.hours) * 100) / 100
      : null;
  const allHours = micros.map((m) => Math.round((hoursByMicro.get(m.id) ?? 0) * 10) / 10);
  const distinctWeeklyHours = new Set(allHours).size;

  // Honestidad persistida: los edges declaran los avisos que DEBEN existir.
  const { data: pwRows } = await supa
    .from("plan_warnings")
    .select("code")
    .eq("periodization_id", pid);
  const warnCodes = new Set(((pwRows ?? []) as Array<{ code: string }>).map((w) => w.code));
  const planWarnings = warnCodes.size;
  const missingExpectedWarnings = (sc.expectWarnings ?? []).filter((c) => !warnCodes.has(c)).length;

  const pass =
    deloadFails === 0 &&
    doublePeakMesos === 0 &&
    interMesoNoProgress === 0 &&
    highZoneLongPeakWeeks === 0 &&
    recWeeksWithHit === 0 &&
    z5TimeCeilingWeeks === 0 &&
    schedHardStackDays === 0 &&
    schedHardTooClose === 0 &&
    schedLongsSameDay === 0 &&
    schedUnplaced === 0 &&
    realCalSingleDayWeeks === 0 &&
    realCalAvailViolations === 0 &&
    missingExpectedWarnings === 0;

  return {
    deloadFails,
    doublePeakMesos,
    interMesoNoProgress,
    highZoneLongPeakWeeks,
    recWeeksWithHit,
    z5TimeCeilingWeeks,
    schedWarnings,
    schedHardStackDays,
    schedHardTooClose,
    schedLongsSameDay,
    schedUnplaced,
    realCalSingleDayWeeks,
    realCalAvailViolations,
    realCalMaxPerDay,
    planWarnings,
    missingExpectedWarnings,
    budgetRatio,
    distinctWeeklyHours,
    weeks: micros.length,
    pass,
  };
}

// ─── Limpieza de baterías anteriores ────────────────────────────────────────

async function cleanupPreviousBatteries(): Promise<void> {
  const { data: aths } = await supa
    .from("athletes")
    .select("id, last_name")
    .eq("coach_id", COACH)
    .in("last_name", BATTERY_MARKERS);
  const athleteIds = ((aths ?? []) as Array<{ id: string }>).map((a) => a.id);
  if (athleteIds.length === 0) {
    console.log("(cleanup) no hay atletas de baterías previas");
    return;
  }
  const { data: perios } = await supa.from("periodizations").select("id").in("athlete_id", athleteIds);
  const perioIds = ((perios ?? []) as Array<{ id: string }>).map((p) => p.id);

  const steps: Array<[string, () => Promise<{ error: { message: string } | null }>]> = [
    ["coach_dial_overrides", () => supa.from("coach_dial_overrides").delete().in("plan_id", perioIds)],
    ["ai_plan_proposals", () => supa.from("ai_plan_proposals").delete().in("athlete_id", athleteIds)],
    ["periodizations", () => supa.from("periodizations").delete().in("id", perioIds)],
    ["athlete_goal_events", () => supa.from("athlete_goal_events").delete().in("athlete_id", athleteIds)],
    ["athlete_discipline_levels", () => supa.from("athlete_discipline_levels").delete().in("athlete_id", athleteIds)],
    ["athletes", () => supa.from("athletes").delete().in("id", athleteIds)],
  ];
  for (const [label, run] of steps) {
    if (label === "coach_dial_overrides" && perioIds.length === 0) continue;
    if (label === "periodizations" && perioIds.length === 0) continue;
    const { error } = await run();
    if (error) console.warn(`(cleanup) ${label}: ${error.message} — continúo`);
  }
  console.log(`(cleanup) retirados ${athleteIds.length} atletas de baterías previas (${perioIds.length} planes)`);
}

// ─── Main ────────────────────────────────────────────────────────────────────

interface ScenarioResult {
  key: string;
  label: string;
  status: "ok" | "failed";
  error?: string;
  periodizationId?: string;
  athleteId?: string;
  band?: string;
  ztInserted?: number;
  cells?: number;
  gates?: GateResult;
  /** null = no comprobado; true/false = el grid se reprodujo idéntico al re-generar. */
  determinismOk?: boolean | null;
  /** D4: sesiones enlazadas (created), generadas de zona adyacente (generated), sin resolver. */
  assignments?: { created: number; unresolved: number; generated: number };
  config: Omit<Scenario, "key" | "label">;
}

/**
 * Espera a que la BD acepte queries (los proyectos free se pausan; tras el
 * restore, PostgREST tarda en calentar el schema cache). Hasta ~3 min.
 */
async function waitForDb(): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const { data, error } = await supa.from("training_methodologies").select("id").eq("code", "cejuela").maybeSingle();
    if (!error && data?.id) return data.id as string;
    console.log(`(warmup) BD no lista (${error?.message ?? "sin fila"}); reintento ${i + 1}/12 en 15s`);
    await new Promise((r) => setTimeout(r, 15000));
  }
  throw new Error("BD no disponible tras el warmup (¿proyecto pausado?) o metodología cejuela no encontrada");
}

/** Hallazgos del PROPIO harness (divergencias BD↔código vistas al construir la batería). */
const HARNESS_FINDINGS = [
  "athletes_modality_check permite {triathlon, running_only, cycling_only, swimming_only} pero el tipo TS Modality (lib/periodization/discipline-volume.ts) declara {triathlon, running, cycling, swimming, duathlon}: los tokens divergen → el camino mono-deporte del motor de volumen posiblemente nunca se activa con datos reales, y 'duathlon' es irrepresentable como modality de atleta.",
  "[CERRADO 2026-08-15] athletes.available_days era NOT NULL default {1..7} y el estado 'días desconocidos' era irrepresentable. La migración 20260815140000_athletes_available_days_nullable.sql lo hace anulable y le quita el default; el motor asume los 7 para poder planificar y lo AVISA (`dias_asumidos`). Las filas anteriores NO se retro-rellenaron: no se puede distinguir 'entrena 7 días' de 'heredó el default'.",
] as const;

async function main() {
  const methodologyId = await waitForDb();

  await cleanupPreviousBatteries();

  // Lookups compartidos (disciplinas, zonas, niveles N→id).
  const { data: discs } = await supa.from("disciplines").select("id, code");
  const discIdByCode = new Map<string, number>();
  const discCodeById = new Map<number, string>();
  for (const d of (discs ?? []) as Array<{ id: number; code: string }>) {
    discIdByCode.set(d.code, d.id);
    discCodeById.set(d.id, d.code);
  }
  const { data: zonesRows } = await supa.from("zones").select("id, code, discipline_id");
  const zoneById = new Map<number, { code: string; discipline_id: number }>();
  for (const z of (zonesRows ?? []) as Array<{ id: number; code: string; discipline_id: number }>) {
    zoneById.set(z.id, { code: z.code, discipline_id: z.discipline_id });
  }
  const { data: lvlRows } = await supa.from("athlete_levels").select("id, n");
  const levelIdByN = new Map<number, number>();
  for (const l of (lvlRows ?? []) as Array<{ id: number; n: number }>) levelIdByN.set(l.n, l.id);
  const lookups: Lookups = { zoneById, discCodeById };

  const results: ScenarioResult[] = [];
  for (const sc of SCENARIOS) {
    const { key, label, ...config } = sc;
    const res: ScenarioResult = { key, label, status: "failed", config };
    try {
      const endDate = addDays(START, sc.weeks * 7 - 1);
      // Banda de distancia del objetivo (selecciona banda de calidad del modo y
      // la tabla de phase_sequence_factor). Se computa una vez aquí y se reusa en
      // el modo (horas) y en el emphasisContext (zona).
      const band = sc.noEvent ? "all" : distanceToBand(sc.distance);
      // MODO DE BLOQUE (it17): traducción a los knobs del motor. `hoursMultiplier`
      // es el knob de HORAS del modo (familia ±12%): SUSTITUYE (no se suma a) el
      // acople volume_vs_intensity→horas de seed-plan-volume-core.ts, así que se
      // aplica al PRESUPUESTO semanal del atleta (abajo) en vez de vía
      // coach_dial_overrides. `dials`/`qualityBias` gobiernan la ZONA y se aplican
      // por el camino de siembra (emphasisContext.blockMode → applyBlockMode). Para
      // 'calidad' hoursMultiplier=1.0 (no-op de horas); su esencia es el qualityBias.
      const modeParams = sc.mode ? blockModeToEngineParams(sc.mode, band) : null;

      // 1. Atleta (+ niveles + limitador). `availableDays: null` (edge sin
      //    datos) OMITE la columna. Desde 20260815140000 eso deja la fila en
      //    NULL de verdad —la columna es anulable y ya no tiene default—, que
      //    es lo que este escenario siempre quiso probar: el motor asume los 7
      //    y lo dice (`dias_asumidos`) en vez de callarlo.
      // Presupuesto semanal: el modo escala las HORAS por su hoursMultiplier
      // (SUSTITUYE el acople del dial de volumen; para 'calidad' = ×1.0). Sin modo
      // ni horas declaradas, tal cual (sc.hours).
      const weeklyHoursTarget =
        modeParams != null && sc.hours != null
          ? Math.round(sc.hours * modeParams.hoursMultiplier * 100) / 100
          : sc.hours;
      const athletePayload: Record<string, unknown> = {
        coach_id: COACH,
        first_name: sc.label,
        last_name: "(batería)",
        weekly_hours_target: weeklyHoursTarget,
        modality: sc.modality,
        includes_gym: false,
        is_active: true,
        // F1 review-interactiva-entrenador.md: flag de visibilidad (migración
        // 20260717120000_athletes_is_test.sql) — oculta este atleta sintético
        // del roster/dashboard reales por defecto. Requiere esa migración
        // aplicada; si no, el insert falla con "column is_test does not
        // exist" (falla el escenario, no rompe el resto de la batería).
        is_test: true,
        menstrual_cycle_tracking: false,
      };
      if (sc.maxHours != null) athletePayload.max_weekly_hours = sc.maxHours;
      if (sc.availableDays !== null) {
        athletePayload.available_days = sc.availableDays ?? [1, 2, 3, 4, 5, 6, 7];
      }
      const { data: ath, error: aErr } = await supa
        .from("athletes")
        .insert(athletePayload)
        .select("id")
        .single();
      if (aErr) throw new Error(`athlete: ${aErr.message}`);
      const athleteId = ath.id as string;
      res.athleteId = athleteId;

      const levelEntries = Object.entries(sc.levels ?? {}) as Array<[Discipline, number]>;
      if (levelEntries.length > 0) {
        const rows = levelEntries
          .map(([disc, n]) => ({
            athlete_id: athleteId,
            discipline_id: discIdByCode.get(disc),
            level_id: levelIdByN.get(n),
          }))
          .filter((r) => r.discipline_id != null && r.level_id != null);
        const { error: lErr } = await supa.from("athlete_discipline_levels").insert(rows);
        if (lErr) throw new Error(`levels: ${lErr.message}`);
      }
      if (sc.limiter) {
        const { error: limErr } = await supa
          .from("athletes")
          .update({ [LIMITER_COLUMN[sc.limiter]]: "economy" })
          .eq("id", athleteId);
        if (limErr) throw new Error(`limiter: ${limErr.message}`);
      }

      // 2. Periodización.
      const { data: per, error: pErr } = await supa
        .from("periodizations")
        .insert({ athlete_id: athleteId, name: `${sc.label} · batería it${ITER}`, start_date: START, end_date: endDate, methodology_id: methodologyId })
        .select("id")
        .single();
      if (pErr) throw new Error(`perio: ${pErr.message}`);
      const periodizationId = per.id as string;
      res.periodizationId = periodizationId;

      // 3. Evento objetivo (opcional: edge-mantenimiento no tiene).
      if (!sc.noEvent) {
        const { error: eErr } = await supa.from("athlete_goal_events").insert({
          athlete_id: athleteId,
          periodization_id: periodizationId,
          event_date: endDate,
          name: `${sc.label} A`,
          priority: "A",
          sport: sc.sport,
          distance: sc.distance,
        });
        if (eErr) throw new Error(`event: ${eErr.message}`);
      }

      // 4. Diales del coach (persistidos + pasados al seed de zonas).
      if (sc.dials) {
        const dialRows = Object.entries(sc.dials).map(([dial_name, value]) => ({
          plan_id: periodizationId,
          dial_name,
          value,
        }));
        const { error: dErr } = await supa.from("coach_dial_overrides").insert(dialRows);
        if (dErr) throw new Error(`dials: ${dErr.message}`);
      }

      // 5. Mesos (macro determinista con taper por tier) + proposal + materialize.
      const mesos =
        sc.forcePhase != null
          ? buildForcedMesos(START, sc.weeks, sc.forcePhase)
          : buildDefaultMacro({
              startMonday: START,
              weeks: sc.weeks,
              distance: sc.noEvent ? null : sc.distance,
              tier: sc.tier ?? "A",
            });
      const { data: prop, error: prErr } = await supa
        .from("ai_plan_proposals")
        .insert({
          athlete_id: athleteId,
          periodization_id: periodizationId,
          input_snapshot: { mode: "macro" },
          proposed_assignments: { mesocycles: mesos },
          ai_model: "build-plans",
          score_breakdown: {},
          quality_score: 90,
          coach_decision: "pending",
        })
        .select("id")
        .single();
      if (prErr) throw new Error(`proposal: ${prErr.message}`);
      await callMacroMaterialize(supa, { p_proposal_id: prop.id, p_coach_id: COACH });

      // 6. Zone targets (banda + limitador + diales) + foto.
      const { data: mrows } = await supa.from("mesocycles").select("id, phase_id").eq("periodization_id", periodizationId);
      const mesoIdToPhaseCode = new Map<string, string>(
        (mrows as Array<{ id: string; phase_id: number }>).map((m) => [m.id, PHASE_CODE[m.phase_id] ?? "base"]),
      );
      const { data: micros } = await supa
        .from("microcycles")
        .select("id, mesocycle_id")
        .in("mesocycle_id", (mrows as Array<{ id: string }>).map((m) => m.id));
      const microIds = (micros as Array<{ id: string }>).map((m) => m.id);
      const gap = sc.limiter
        ? computeGapNormalizado(sc.limiter, (sc.levels ?? {}) as Record<Discipline, number>).gapNormalizado
        : 0;
      const emphasisContext: ZoneEmphasisContext = {
        distanceBand: band,
        limiterDiscipline: sc.limiter ?? "none",
        limiterGapNormalizado: gap,
        dials: sc.dials ?? null,
        // MODO DE BLOQUE (it17): con `blockMode` presente, seedMicrocycleZoneTargets
        // compone via applyBlockMode (qualityBias distance-aware + applyZoneEmphasis)
        // — así la CALIDAD de la distancia (Z5+ en corta, Z3-Z4 en larga), que los
        // diales no pueden expresar, SÍ se aplica. Sin modo = camino de siempre.
        blockMode: sc.mode ?? null,
      };
      // El materialize ya siembra zone targets (banda por defecto); re-sembramos
      // con el contexto completo del escenario para que diverjan de verdad.
      await supa.from("microcycle_zone_targets").delete().in("microcycle_id", microIds);
      const zt = await seedMicrocycleZoneTargets(supa, methodologyId, micros, mesoIdToPhaseCode, emphasisContext);
      if (zt.error) throw new Error(`zone targets: ${zt.error}`);
      const foto = await fillFotoGridCore(supa, periodizationId, "overwrite", COACH);
      if (!foto.ok) throw new Error(`fillFoto: ${foto.error}`);

      // 6b. D4 — el enlace de cada sesión con un entreno REAL del catálogo (o uno
      //     GENERADO adaptando la zona adyacente) ya lo hace fillFotoGridCore en
      //     PRODUCCIÓN (Capa 3, docs/specs/planificacion-3-capas). La batería solo
      //     LEE los contadores → mide exactamente el camino que recibe el coach.
      res.assignments = {
        created: foto.assignmentsCreated ?? 0,
        generated: foto.assignmentsGenerated ?? 0,
        unresolved: foto.assignmentsUnresolved ?? 0,
      };

      // 7. Gates.
      const gates = await computeGates(periodizationId, sc, lookups);

      // 7b. DETERMINISMO (deuda de medición it02): re-generar la foto con el
      //     MISMO input debe dar el MISMO grid. Snapshot → re-fill overwrite →
      //     snapshot → diff. Solo en el ancla (barato, señal suficiente).
      let determinismOk: boolean | null = null;
      if (sc.key === "im-ancla") {
        const snapshot = async (): Promise<string> => {
          const { data } = await supa
            .from("microcycle_zone_distribution")
            .select("microcycle_id, zone_id, discipline_id, planned_sessions_count")
            .in("microcycle_id", microIds);
          const rows = ((data ?? []) as Array<Record<string, number | string>>).map(
            (r) => `${r.microcycle_id}|${r.zone_id}|${r.discipline_id}|${r.planned_sessions_count}`,
          );
          rows.sort();
          return rows.join("\n");
        };
        const before = await snapshot();
        await fillFotoGridCore(supa, periodizationId, "overwrite", COACH);
        const after = await snapshot();
        determinismOk = before === after;
      }

      res.status = "ok";
      res.band = band;
      res.ztInserted = zt.inserted;
      res.cells = foto.cells;
      res.gates = gates;
      res.determinismOk = determinismOk;
      console.log(
        `✓ ${sc.key} → ${periodizationId} · band=${band} · zt=${zt.inserted} · cells=${foto.cells} · gates=${gates.pass ? "PASS" : "FAIL"}` +
          (gates.pass
            ? ""
            : ` [deload=${gates.deloadFails} doblePico=${gates.doublePeakMesos} sinProgreso=${gates.interMesoNoProgress} Z5+pico=${gates.highZoneLongPeakWeeks} recConHIT=${gates.recWeeksWithHit} techoZ5=${gates.z5TimeCeilingWeeks} apilado=${gates.schedHardStackDays} duras<48h=${gates.schedHardTooClose} largasMismoDía=${gates.schedLongsSameDay} sinColocar=${gates.schedUnplaced} calRealApilado=${gates.realCalSingleDayWeeks} calRealDíaNoDispo=${gates.realCalAvailViolations} avisosFaltantes=${gates.missingExpectedWarnings}]`) +
          ` · schedAvisos=${gates.schedWarnings} · planAvisos=${gates.planWarnings} · budget=${gates.budgetRatio ?? "n/a"}` +
          ` · entrenos=${res.assignments?.created ?? 0}${res.assignments?.generated ? `(${res.assignments.generated} generados)` : ""}${res.assignments?.unresolved ? `(+${res.assignments.unresolved} sin resolver)` : ""}` +
          (determinismOk == null ? "" : ` · determinista=${determinismOk ? "SÍ" : "NO ❌"}`),
      );
    } catch (e) {
      res.error = e instanceof Error ? e.message : String(e);
      console.error(`✗ ${sc.key} FALLÓ: ${res.error}`);
    }
    results.push(res);
  }

  // Persistir gates de la iteración (evidencia versionada para el juez).
  const outDir = path.join(process.cwd(), "docs", "specs", "motor-mejora-continua");
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `iteracion-${ITER}-gates.json`);
  writeFileSync(
    outFile,
    JSON.stringify({ iter: ITER, generatedAt: new Date().toISOString(), start: START, harnessFindings: HARNESS_FINDINGS, results }, null, 2),
  );

  const ok = results.filter((r) => r.status === "ok");
  const passing = ok.filter((r) => r.gates?.pass);
  console.log(`\nRESUMEN it${ITER}: ${ok.length}/${results.length} generados · ${passing.length}/${ok.length} gates PASS · ${outFile}`);
  console.log("CREATED", JSON.stringify(ok.map((r) => ({ key: r.key, id: r.periodizationId }))));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("FAILED", e);
    process.exit(1);
  });
