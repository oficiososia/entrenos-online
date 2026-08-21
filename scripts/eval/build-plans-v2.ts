/**
 * build-plans-v2.ts — BATERÍA v2: mide EL CAMINO DE PRODUCCIÓN.
 *
 * La batería vieja (build-plans.ts) arranca en la Capa 2: siembra los mesos con
 * `buildDefaultMacro` (taper por TIER) + la RPC `orchestrate_macro_materialize`,
 * e inyecta el modo de bloque a mano. Tiene CERO apariciones de
 * `createPeriodization`, `buildMesocycleStructure`, `taperWeeksForEvent`,
 * `proposeBlockObjectives` y `mesocycle_discipline_intent`: el paso /objetivos
 * ENTERO nunca se ha evaluado (D4 §A.4).
 *
 * Esta batería ejecuta, para LOS MISMOS 12 escenarios, el camino que el coach
 * ejerce de verdad en la app:
 *
 *   1. atleta (+niveles/limitador)              ← igual que la vieja
 *   2. buildMesocycleStructure(...)             ← CAPA 1 REAL (taper por DISTANCIA)
 *   3. createPeriodization({...})               ← la server action de verdad, vía
 *        shims (tsconfig.v2.json): proposeBlockObjectives, INSERT mesos/micros/
 *        mesocycle_discipline_intent, seedDayPreferencesFromCoachPattern y
 *        seedMicrocycleZoneTargets con el modo propuesto por bloque
 *   4. upsertPeriodizationGoalEvent(...)        ← el evento se enlaza DESPUÉS,
 *        como en el diálogo real
 *   5. paso /objetivos: saveCoachDials (escenario de diales) o saveBlockIntents
 *        (escenario de modo). En el resto SE DEJA lo que propuso el paso 3 —
 *        que es el caso real.
 *   6. fillFotoGridCore(..., "overwrite")       ← Capas 2 y 3, sin cambios
 *   7. métricas + gates (los MISMOS que la vieja) + invariantes baratos del
 *        doc canónico (docs/NUCLEO-PERIODIZACION.md §2)
 *
 * Además LEE los planes que dejó la batería vieja (atletas "(batería)") y les
 * computa EXACTAMENTE las mismas métricas, para producir el DIFF como-por-como
 * que el entrenador tiene que leer antes de retirar nada.
 *
 * SEGURIDAD:
 *   - SOLO DETERMINISTA: cero llamadas a LLM en todo el camino.
 *   - Escribe SOLO sobre atletas "(batería v2)" (los crea y los limpia por
 *     marcador exacto). JAMÁS toca al atleta real ni los "(batería)" viejos.
 *   - Aborta si MOTOR_HORIZONTE_MATERIALIZACION o MOTOR_PATH_B_GENERAR están
 *     encendidos (la corrida debe medir el comportamiento de producción actual).
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.v2.json scripts/eval/build-plans-v2.ts
 *   (ITER=NN para etiquetar; OLD_ITER=NN apunta al JSON de la corrida vieja
 *    para el cross-check de contadores; default "v1diff")
 */
import { createClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";

import { createPeriodization } from "@/app/(app)/periodization/actions";
import { saveCoachDials } from "@/app/(app)/periodization/[id]/dial-actions";
import { saveBlockIntents } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { upsertPeriodizationGoalEvent } from "@/lib/periodization/goal-events-actions";
import { buildMesocycleStructure } from "@/lib/methodologies/propose-structure";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";
import { distanceToBand, type DialValues } from "@/lib/periodization/zone-emphasis";
import type { BlockMode } from "@/lib/periodization/block-modes";
import {
  planPhaseFromTrainingPhaseCode,
  type Discipline,
} from "@/lib/periodization/discipline-volume";
import { buildWeekSchedule, type ZoneCount } from "@/lib/periodization/build-week-schedule";
import { taperWeeksForEvent } from "@/lib/planning/event-windows";
import { HORIZONTE_ENV_FLAG } from "@/lib/periodization/doctrina-horizonte";
import { PATH_B_ENV_FLAG } from "@/lib/periodization/path-b-config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const COACH = "9388b85d-83e4-49c9-8627-af64c789cb37"; // mismo coach que la batería vieja
const START = "2026-02-02"; // lunes — mismo ancla que la vieja
const ITER = process.env.ITER ?? "01";
/** Etiqueta de la corrida vieja cuyos planes/JSON se comparan (build-plans.ts con ITER=...). */
const OLD_ITER = process.env.OLD_ITER ?? "v1diff";
/** Marcador de ESTA batería. La limpieza filtra por igualdad EXACTA: nunca toca "(batería)" ni "(verificación)". */
const V2_MARKER = "(batería v2)";
/** Marcador de la batería vieja: SOLO LECTURA aquí (localizar sus planes para el diff). */
const OLD_MARKER = "(batería)";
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

// ─── Escenarios ──────────────────────────────────────────────────────────────
// COPIA VERBATIM de scripts/eval/build-plans.ts (la vieja no los exporta y no
// se toca hasta que el coach lea el diff). Si algún día divergen, el diff deja
// de ser como-por-como: cambiarlos SOLO junto con la vieja.

interface Scenario {
  key: string;
  label: string;
  sport: "triathlon" | "run" | "bike" | "duathlon";
  modality: "triathlon" | "running_only" | "cycling_only" | "swimming_only";
  distance: string;
  weeks: number;
  hours: number | null;
  maxHours?: number;
  tier?: "A" | "B" | "C";
  availableDays?: number[] | null;
  levels?: Partial<Record<Discipline, number>>;
  limiter?: Discipline;
  dials?: DialValues;
  mode?: BlockMode;
  noEvent?: boolean;
  forcePhase?: number;
  expectWarnings?: string[];
  note?: string;
}

const SCENARIOS: Scenario[] = [
  { key: "im-ancla", label: "IM ancla", sport: "triathlon", modality: "triathlon", distance: "ironman", weeks: 24, hours: 16, maxHours: 19, levels: { natacion: 6, ciclismo: 6, carrera: 6 } },
  { key: "im-justo", label: "IM ventana justa", sport: "triathlon", modality: "triathlon", distance: "ironman", weeks: 16, hours: 11, availableDays: [1, 2, 3, 4, 6], levels: { natacion: 4, ciclismo: 4, carrera: 4 } },
  { key: "half-limitador", label: "70.3 limitador natación", sport: "triathlon", modality: "triathlon", distance: "70.3", weeks: 20, hours: 13, levels: { natacion: 4, ciclismo: 7, carrera: 7 }, limiter: "natacion" },
  { key: "oly-diales", label: "Olímpico diales a intensidad", sport: "triathlon", modality: "triathlon", distance: "olympic", weeks: 12, hours: 10, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, dials: { volume_vs_intensity: -0.7, progresion_base_vs_especifico: 0.7 }, expectWarnings: ["dial_fuera_doctrina"] },
  { key: "oly-modo-calidad", label: "Olímpico · modo CALIDAD", sport: "triathlon", modality: "triathlon", distance: "olympic", weeks: 12, hours: 10, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, mode: "calidad" },
  { key: "sprint-novato", label: "Sprint principiante 4 días", sport: "triathlon", modality: "triathlon", distance: "sprint", weeks: 10, hours: 8, availableDays: [2, 4, 6, 7], levels: { natacion: 3, ciclismo: 3, carrera: 3 } },
  { key: "maraton", label: "Maratón (run) · tier B", sport: "run", modality: "running_only", distance: "marathon", weeks: 16, hours: 9, tier: "B", levels: { carrera: 5 } },
  { key: "diez-k", label: "10k (run) · tier C", sport: "run", modality: "running_only", distance: "10k", weeks: 10, hours: 6, tier: "C", levels: { carrera: 5 }, expectWarnings: ["sin_taper_train_through"] },
  { key: "bici-fondo", label: "Fondo bici (custom)", sport: "bike", modality: "cycling_only", distance: "custom", weeks: 16, hours: 12, levels: { ciclismo: 6 } },
  { key: "duatlon", label: "Duatlón sprint", sport: "duathlon", modality: "triathlon", distance: "sprint", weeks: 12, hours: 9, levels: { ciclismo: 5, carrera: 5 } },
  { key: "edge-im-8s", label: "EDGE IM a 8 semanas", sport: "triathlon", modality: "triathlon", distance: "ironman", weeks: 8, hours: 12, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, expectWarnings: ["ventana_insuficiente"] },
  { key: "edge-sin-datos", label: "EDGE atleta sin datos", sport: "triathlon", modality: "triathlon", distance: "olympic", weeks: 12, hours: null, availableDays: null, expectWarnings: ["horas_asumidas", "nivel_asumido", "dias_asumidos"] },
  { key: "edge-mantenimiento", label: "EDGE mantenimiento sin evento", sport: "triathlon", modality: "triathlon", distance: "custom", weeks: 12, hours: 8, levels: { natacion: 5, ciclismo: 5, carrera: 5 }, noEvent: true, forcePhase: 6, expectWarnings: ["sin_evento"] },
];

/**
 * EDGE mantenimiento: mismo chunking que buildForcedMesos de la vieja, pero
 * expresado como lo haría el coach en el diálogo (editar la fase de cada meso
 * a "mantenimiento" en el paso 2) — createPeriodization resuelve el code.
 */
function buildForcedMesoDrafts(startMonday: string, weeks: number, phaseCode: string) {
  const nMesos = Math.min(5, Math.max(2, Math.round(weeks / 4)));
  const base = Math.floor(weeks / nMesos);
  let remainder = weeks - base * nMesos;
  const specs: Array<{ phase_code: string; start_date: string; end_date: string; notes: null; weekly_hours_target: null }> = [];
  let cursor = 0;
  for (let i = 0; i < nMesos; i++) {
    const chunk = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    specs.push({
      phase_code: phaseCode,
      start_date: addDays(startMonday, cursor * 7),
      end_date: addDays(startMonday, (cursor + chunk) * 7 - 1),
      notes: null,
      weekly_hours_target: null,
    });
    cursor += chunk;
  }
  return specs;
}

// ─── Gates automáticos ───────────────────────────────────────────────────────
// COPIA de computeGates de build-plans.ts (misma lógica, firma con supa). Las
// DOS baterías se juzgan con ESTA única implementación → el diff es honesto.

interface GateResult {
  deloadFails: number;
  doublePeakMesos: number;
  interMesoNoProgress: number;
  highZoneLongPeakWeeks: number;
  recWeeksWithHit: number;
  z5TimeCeilingWeeks: number;
  schedWarnings: number;
  schedHardStackDays: number;
  schedHardTooClose: number;
  schedLongsSameDay: number;
  schedUnplaced: number;
  realCalSingleDayWeeks: number;
  realCalAvailViolations: number;
  realCalMaxPerDay: number;
  planWarnings: number;
  missingExpectedWarnings: number;
  budgetRatio: number | null;
  distinctWeeklyHours: number;
  weeks: number;
  pass: boolean;
}

interface Lookups {
  zoneById: Map<number, { code: string; discipline_id: number }>;
  discCodeById: Map<number, string>;
  phaseCodeById: Map<number, string>;
}

async function computeGates(pid: string, sc: Scenario, lookups: Lookups): Promise<GateResult> {
  const { data: mesoRows } = await supa.from("mesocycles").select("id, phase_id").eq("periodization_id", pid);
  const mesos = (mesoRows ?? []) as Array<{ id: string; phase_id: number }>;
  const mesoIds = mesos.map((m) => m.id);
  const phaseByMeso = new Map(mesos.map((m) => [m.id, lookups.phaseCodeById.get(m.phase_id) ?? PHASE_CODE[m.phase_id] ?? "base"] as const));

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

  // D2. Techo doctrinal de TIEMPO en Z5-Z8 por semana (exento con intención
  //     explícita de intensidad del coach: diales o modo calidad/afinamiento).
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

  // D3. REC sin HIT.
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

  // E. Scheduler simulado (mismo buildWeekSchedule que producción).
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
    const prescribed = zoneCounts.reduce((a, z) => a + z.count, 0);
    const placed = sched.days.reduce((a, d) => a + d.sessions.length, 0);
    schedUnplaced += Math.max(0, prescribed - placed);
    for (const day of sched.days) {
      const hard = day.sessions.filter((s) => Number(s.zone.replace(/\D/g, "")) >= 4).length;
      if (hard > 1) schedHardStackDays++;
      const longs = day.sessions.filter((s) => s.isLong).length;
      if (longs > 1) schedLongsSameDay++;
    }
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

  // E2. Calendario REAL (workout_assignments.scheduled_date).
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

// ─── Métricas comparables (las MISMAS para las dos baterías) ────────────────

interface MesoMetric {
  order: number;
  phase: string;
  weeks: number;
  start: string;
  end: string;
  mode: string | null;
  limiter: string | null;
}

interface PlanMetrics {
  planId: string;
  athleteId: string;
  estructura: {
    mesos: MesoMetric[];
    /** "base(9)>especifico(7)>pico(5)>descarga(3)" — fase(semanas) en orden. */
    phaseSeq: string;
    totalWeeks: number;
    /** Semanas en mesos cuya fase mapea a taper (descarga). */
    taperWeeks: number;
    /** Semanas de taper que DICTA la doctrina por distancia+prioridad (taperWeeksForEvent). null sin evento. */
    expectedTaperWeeks: number | null;
    /** Conteo por tipo de microciclo (CARGA/IMPACTO/REC/AJUSTE/null). */
    microTypeCounts: Record<string, number>;
    /** Secuencia cronológica de tipos, abreviada (C/I/R/A/?). */
    microTypeSeq: string;
  };
  volumen: {
    weeklyHours: number[];
    avgWorkingHours: number | null;
    maxWeekHours: number;
    budgetRatio: number | null;
    sessionsPerWeekAvg: number;
    sessionsByDiscipline: Record<string, number>;
    hoursByDiscipline: Record<string, number>;
  };
  zonas: {
    /** fase → zona → % medio (1 decimal) de microcycle_zone_targets. */
    pctByPhase: Record<string, Record<string, number>>;
    /** C1: microciclos cuya suma de % se aleja de 100 en más de 0.5. */
    sumTo100Violations: number;
  };
  objetivos: {
    /** Filas en mesocycle_discipline_intent (la vieja siempre 0). */
    disciplineIntentRows: number;
    /** Filas en periodization_day_preferences (la vieja siempre 0). */
    dayPreferences: number;
    /** coach_block_mode por meso en orden (la vieja: todos null). */
    blockModes: Array<string | null>;
    /** coach_limiter_discipline por meso en orden. */
    blockLimiters: Array<string | null>;
    /** Filas en coach_dial_overrides. */
    dialOverrides: number;
  };
  asignaciones: {
    total: number;
    generated: number;
    distinctWorkouts: number;
    /** Sesiones prescritas en la rejilla (suma planned_sessions_count). */
    prescribedSessions: number;
  };
  avisos: string[];
  invariantes: {
    /** A3: huecos (días) entre mesos consecutivos. */
    mesoGapDays: number;
    /** A3: solapes (días) entre mesos consecutivos. */
    mesoOverlapDays: number;
    /** A3: order_index no contiguo (0..n-1). */
    orderIndexBroken: boolean;
    /** A4: |semanas(micros) − semanas(plan del escenario)|. */
    weeksSumMismatch: number;
    /** B2: semanas cuyo total supera max_weekly_hours declarado (+0.05 de margen). */
    maxHoursExceededWeeks: number | null;
  };
  gates: GateResult;
}

async function collectPlanMetrics(pid: string, sc: Scenario, lookups: Lookups, athleteId: string): Promise<PlanMetrics> {
  const { data: mesoRows } = await supa
    .from("mesocycles")
    .select("id, phase_id, order_index, start_date, end_date, coach_block_mode, coach_limiter_discipline")
    .eq("periodization_id", pid)
    .order("order_index", { ascending: true });
  const mesos = (mesoRows ?? []) as Array<{
    id: string;
    phase_id: number;
    order_index: number;
    start_date: string;
    end_date: string;
    coach_block_mode: string | null;
    coach_limiter_discipline: string | null;
  }>;
  const mesoIds = mesos.map((m) => m.id);
  const phaseOf = (phase_id: number) => lookups.phaseCodeById.get(phase_id) ?? PHASE_CODE[phase_id] ?? String(phase_id);

  const { data: microRows } = await supa
    .from("microcycles")
    .select("id, week_start, microcycle_type, mesocycle_id")
    .in("mesocycle_id", mesoIds);
  const micros = ((microRows ?? []) as Array<{ id: string; week_start: string; microcycle_type: string | null; mesocycle_id: string }>).sort(
    (a, b) => a.week_start.localeCompare(b.week_start),
  );
  const microIds = micros.map((m) => m.id);
  const microsByMeso = new Map<string, number>();
  for (const mc of micros) microsByMeso.set(mc.mesocycle_id, (microsByMeso.get(mc.mesocycle_id) ?? 0) + 1);

  const mesoMetrics: MesoMetric[] = mesos.map((m) => ({
    order: m.order_index,
    phase: phaseOf(m.phase_id),
    weeks: microsByMeso.get(m.id) ?? 0,
    start: m.start_date,
    end: m.end_date,
    mode: m.coach_block_mode ?? null,
    limiter: m.coach_limiter_discipline ?? null,
  }));
  const phaseSeq = mesoMetrics.map((m) => `${m.phase}(${m.weeks})`).join(">");
  const taperWeeks = mesoMetrics
    .filter((m) => planPhaseFromTrainingPhaseCode(m.phase) === "taper")
    .reduce((a, m) => a + m.weeks, 0);
  const expectedTaperWeeks = sc.noEvent
    ? null
    : taperWeeksForEvent({ priority: sc.tier ?? "A", distance: sc.distance, plan_weeks: sc.weeks });

  const microTypeCounts: Record<string, number> = {};
  const seqParts: string[] = [];
  for (const mc of micros) {
    const t = mc.microcycle_type ?? "null";
    microTypeCounts[t] = (microTypeCounts[t] ?? 0) + 1;
    seqParts.push(t === "null" ? "?" : t[0]!);
  }
  const microTypeSeq = seqParts.join("");

  // Volumen (horas + sesiones por disciplina) desde microcycle_plan_volume.
  const { data: volRows } = await supa
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_duration_s, planned_sessions_count")
    .in("microcycle_id", microIds);
  const vol = (volRows ?? []) as Array<{ microcycle_id: string; discipline_id: number; planned_duration_s: number | null; planned_sessions_count: number | null }>;
  const hoursByMicro = new Map<string, number>();
  const sessionsByDiscipline: Record<string, number> = {};
  const hoursByDiscipline: Record<string, number> = {};
  for (const r of vol) {
    const disc = lookups.discCodeById.get(r.discipline_id) ?? String(r.discipline_id);
    hoursByMicro.set(r.microcycle_id, (hoursByMicro.get(r.microcycle_id) ?? 0) + (r.planned_duration_s ?? 0) / 3600);
    sessionsByDiscipline[disc] = (sessionsByDiscipline[disc] ?? 0) + (r.planned_sessions_count ?? 0);
    hoursByDiscipline[disc] = Math.round((hoursByDiscipline[disc] ?? 0) * 100 + (r.planned_duration_s ?? 0) / 36) / 100;
  }
  const weeklyHours = micros.map((m) => Math.round((hoursByMicro.get(m.id) ?? 0) * 10) / 10);
  const working = micros
    .filter((m) => m.microcycle_type === "CARGA" || m.microcycle_type === "IMPACTO")
    .map((m) => hoursByMicro.get(m.id) ?? 0);
  const avgWorkingHours = working.length > 0 ? Math.round((working.reduce((a, b) => a + b, 0) / working.length) * 10) / 10 : null;
  const maxWeekHours = Math.round(Math.max(0, ...weeklyHours) * 10) / 10;
  const budgetRatio = sc.hours != null && avgWorkingHours != null ? Math.round((avgWorkingHours / sc.hours) * 100) / 100 : null;

  // Zonas: % medio por fase (targets) + violaciones de suma 100 (C1).
  const { data: ztRows } = await supa
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct")
    .in("microcycle_id", microIds);
  const zt = (ztRows ?? []) as Array<{ microcycle_id: string; zone_code: string; target_pct: number }>;
  const mesoOfMicro = new Map(micros.map((m) => [m.id, m.mesocycle_id] as const));
  const phaseOfMeso = new Map(mesos.map((m) => [m.id, phaseOf(m.phase_id)] as const));
  const zoneAcc: Record<string, Record<string, { sum: number; micros: Set<string> }>> = {};
  const sumByMicro = new Map<string, number>();
  for (const r of zt) {
    const phase = phaseOfMeso.get(mesoOfMicro.get(r.microcycle_id) ?? "") ?? "?";
    const perZone = (zoneAcc[phase] ??= {});
    const acc = (perZone[r.zone_code] ??= { sum: 0, micros: new Set() });
    acc.sum += Number(r.target_pct);
    acc.micros.add(r.microcycle_id);
    sumByMicro.set(r.microcycle_id, (sumByMicro.get(r.microcycle_id) ?? 0) + Number(r.target_pct));
  }
  const pctByPhase: Record<string, Record<string, number>> = {};
  for (const [phase, zones] of Object.entries(zoneAcc)) {
    const microsInPhase = new Set<string>();
    for (const z of Object.values(zones)) for (const id of z.micros) microsInPhase.add(id);
    const n = Math.max(1, microsInPhase.size);
    pctByPhase[phase] = Object.fromEntries(
      Object.entries(zones)
        .map(([code, acc]) => [code, Math.round((acc.sum / n) * 10) / 10] as const)
        .sort(([a], [b]) => a.localeCompare(b)),
    );
  }
  const sumTo100Violations = [...sumByMicro.values()].filter((s) => Math.abs(s - 100) > 0.5).length;

  // Objetivos (/objetivos): intención por disciplina, pins de día, modos, diales.
  const { count: intentCount } = await supa
    .from("mesocycle_discipline_intent")
    .select("mesocycle_id", { count: "exact", head: true })
    .in("mesocycle_id", mesoIds);
  const { count: dayPrefCount } = await supa
    .from("periodization_day_preferences")
    .select("id", { count: "exact", head: true })
    .eq("periodization_id", pid);
  const { count: dialCount } = await supa
    .from("coach_dial_overrides")
    .select("plan_id", { count: "exact", head: true })
    .eq("plan_id", pid);

  // Asignaciones (calendario real).
  const { data: waRows } = await supa
    .from("workout_assignments")
    .select("id, workout_id, generated_status")
    .in("microcycle_id", microIds);
  const wa = (waRows ?? []) as Array<{ id: string; workout_id: number | null; generated_status: string | null }>;
  const { data: zdRows } = await supa
    .from("microcycle_zone_distribution")
    .select("planned_sessions_count")
    .in("microcycle_id", microIds);
  const prescribedSessions = ((zdRows ?? []) as Array<{ planned_sessions_count: number }>).reduce(
    (a, r) => a + (r.planned_sessions_count ?? 0),
    0,
  );

  // Avisos persistidos.
  const { data: pwRows } = await supa.from("plan_warnings").select("code").eq("periodization_id", pid);
  const avisos = [...new Set(((pwRows ?? []) as Array<{ code: string }>).map((w) => w.code))].sort();

  // Invariantes baratos del doc canónico (§2.A, §2.B).
  let mesoGapDays = 0;
  let mesoOverlapDays = 0;
  for (let i = 1; i < mesos.length; i++) {
    const prevEnd = new Date(mesos[i - 1]!.end_date + "T00:00:00Z").getTime();
    const curStart = new Date(mesos[i]!.start_date + "T00:00:00Z").getTime();
    const deltaDays = Math.round((curStart - prevEnd) / 86400000);
    if (deltaDays > 1) mesoGapDays += deltaDays - 1;
    if (deltaDays < 1) mesoOverlapDays += 1 - deltaDays;
  }
  const orderIndexBroken = mesos.some((m, i) => m.order_index !== i);
  const weeksSumMismatch = Math.abs(micros.length - sc.weeks);
  const maxHoursExceededWeeks =
    sc.maxHours != null ? weeklyHours.filter((h) => h > sc.maxHours! + 0.05).length : null;

  const gates = await computeGates(pid, sc, lookups);

  return {
    planId: pid,
    athleteId,
    estructura: { mesos: mesoMetrics, phaseSeq, totalWeeks: micros.length, taperWeeks, expectedTaperWeeks, microTypeCounts, microTypeSeq },
    volumen: {
      weeklyHours,
      avgWorkingHours,
      maxWeekHours,
      budgetRatio,
      sessionsPerWeekAvg: micros.length > 0 ? Math.round((prescribedSessions / micros.length) * 10) / 10 : 0,
      sessionsByDiscipline,
      hoursByDiscipline,
    },
    zonas: { pctByPhase, sumTo100Violations },
    objetivos: {
      disciplineIntentRows: intentCount ?? 0,
      dayPreferences: dayPrefCount ?? 0,
      blockModes: mesoMetrics.map((m) => m.mode),
      blockLimiters: mesoMetrics.map((m) => m.limiter),
      dialOverrides: dialCount ?? 0,
    },
    asignaciones: {
      total: wa.length,
      generated: wa.filter((a) => a.generated_status != null && a.generated_status !== "").length,
      distinctWorkouts: new Set(wa.map((a) => a.workout_id).filter((id) => id != null)).size,
      prescribedSessions,
    },
    avisos,
    invariantes: { mesoGapDays, mesoOverlapDays, orderIndexBroken, weeksSumMismatch, maxHoursExceededWeeks },
    gates,
  };
}

// ─── Limpieza (SOLO atletas de esta batería v2) ─────────────────────────────

async function cleanupPreviousV2Batteries(): Promise<void> {
  const { data: aths } = await supa
    .from("athletes")
    .select("id, user_id")
    .eq("coach_id", COACH)
    .eq("last_name", V2_MARKER);
  const rows = (aths ?? []) as Array<{ id: string; user_id: string | null }>;
  // Cinturón de seguridad: un atleta con user_id JAMÁS es de batería.
  const athleteIds = rows.filter((a) => a.user_id == null).map((a) => a.id);
  if (athleteIds.length === 0) {
    console.log("(cleanup v2) no hay atletas de baterías v2 previas");
    return;
  }
  const { data: perios } = await supa.from("periodizations").select("id").in("athlete_id", athleteIds);
  const perioIds = ((perios ?? []) as Array<{ id: string }>).map((p) => p.id);

  const steps: Array<[string, () => Promise<{ error: { message: string } | null }>]> = [
    ["coach_dial_overrides", () => supa.from("coach_dial_overrides").delete().in("plan_id", perioIds)],
    ["periodizations", () => supa.from("periodizations").delete().in("id", perioIds)],
    ["athlete_goal_events", () => supa.from("athlete_goal_events").delete().in("athlete_id", athleteIds)],
    ["athlete_discipline_levels", () => supa.from("athlete_discipline_levels").delete().in("athlete_id", athleteIds)],
    ["athletes", () => supa.from("athletes").delete().in("id", athleteIds)],
  ];
  for (const [label, run] of steps) {
    if ((label === "coach_dial_overrides" || label === "periodizations") && perioIds.length === 0) continue;
    const { error } = await run();
    if (error) console.warn(`(cleanup v2) ${label}: ${error.message} — continúo`);
  }
  console.log(`(cleanup v2) retirados ${athleteIds.length} atletas v2 previos (${perioIds.length} planes)`);
}

// ─── Pipeline v2 por escenario ───────────────────────────────────────────────

interface ScenarioRun {
  key: string;
  label: string;
  status: "ok" | "failed";
  error?: string;
  periodizationId?: string;
  athleteId?: string;
  createWarning?: string;
  /** Contadores devueltos por fillFotoGridCore (solo v2 los tiene en vivo). */
  foto?: { created: number; generated: number; unresolved: number; cells: number };
  determinismOk?: boolean | null;
  metrics?: PlanMetrics;
}

async function runScenarioV2(
  sc: Scenario,
  methodologyId: string,
  methodologies: Array<{ id: string; code: string }>,
  trainingPhases: Array<{ id: number; code: string; name: string }>,
  discIdByCode: Map<string, number>,
  levelIdByN: Map<number, number>,
  lookups: Lookups,
): Promise<ScenarioRun> {
  const res: ScenarioRun = { key: sc.key, label: sc.label, status: "failed" };
  const endDate = addDays(START, sc.weeks * 7 - 1);

  // 1. Atleta (idéntico a la vieja, salvo el marcador y las horas SIN escalar:
  //    producción no reescribe el presupuesto declarado del atleta por un modo;
  //    para 'calidad' el multiplicador era 1.0, así que el fixture coincide).
  const athletePayload: Record<string, unknown> = {
    coach_id: COACH,
    first_name: sc.label,
    last_name: V2_MARKER,
    weekly_hours_target: sc.hours,
    modality: sc.modality,
    includes_gym: false,
    is_active: true,
    is_test: true,
    menstrual_cycle_tracking: false,
  };
  if (sc.maxHours != null) athletePayload.max_weekly_hours = sc.maxHours;
  if (sc.availableDays !== null) {
    athletePayload.available_days = sc.availableDays ?? [1, 2, 3, 4, 5, 6, 7];
  }
  const { data: ath, error: aErr } = await supa.from("athletes").insert(athletePayload).select("id").single();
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

  // 2. CAPA 1 REAL: los mesos del borrador, como los construye el diálogo.
  const mesoDrafts =
    sc.forcePhase != null
      ? buildForcedMesoDrafts(START, sc.weeks, PHASE_CODE[sc.forcePhase] ?? "mantenimiento")
      : buildMesocycleStructure({
          start_date: START,
          end_date: endDate,
          event_date: sc.noEvent ? null : endDate,
          methodology_id: methodologyId,
          methodologies,
          trainingPhases,
          event_distance: sc.noEvent ? null : sc.distance,
          event_tier: sc.tier ?? "A",
        }).map((d) => ({
          phase_code: d.phase_code,
          start_date: d.start_date,
          end_date: d.end_date,
          notes: d.notes.trim() ? d.notes.trim() : null,
          weekly_hours_target: null as number | null,
        }));

  // 3. La SERVER ACTION real (borrador del evento incluido, como el diálogo).
  const createRes = await createPeriodization({
    athlete_id: athleteId,
    name: `${sc.label} · batería v2 it${ITER}`,
    start_date: START,
    end_date: endDate,
    notes: null,
    methodology_id: methodologyId,
    event_sport: sc.noEvent ? null : sc.sport,
    event_distance: sc.noEvent ? null : sc.distance,
    mesocycles: mesoDrafts,
  });
  if (!createRes.ok) throw new Error(`createPeriodization: ${createRes.error}`);
  const periodizationId = createRes.data!.id;
  res.periodizationId = periodizationId;
  if ("warning" in createRes && createRes.warning) res.createWarning = createRes.warning;

  // 4. Evento objetivo DESPUÉS de crear (mismo orden que el diálogo).
  if (!sc.noEvent) {
    const evRes = await upsertPeriodizationGoalEvent(periodizationId, athleteId, {
      name: `${sc.label} A`,
      event_date: endDate,
      priority: sc.tier ?? "A",
      sport: sc.sport,
      distance: sc.distance,
      notes: null,
    });
    if (!evRes.ok) throw new Error(`goalEvent: ${evRes.error}`);
  }

  // 5. Paso /objetivos — SOLO si el escenario declara la intervención del coach.
  if (sc.dials) {
    const dialRes = await saveCoachDials({ periodizationId, dials: sc.dials });
    if (!dialRes.ok) throw new Error(`saveCoachDials: ${dialRes.error}`);
  }
  if (sc.mode) {
    const { data: mrows, error: mErr } = await supa
      .from("mesocycles")
      .select("id")
      .eq("periodization_id", periodizationId)
      .order("order_index", { ascending: true });
    if (mErr) throw new Error(`mesos for mode: ${mErr.message}`);
    const intents = ((mrows ?? []) as Array<{ id: string }>).map((m) => ({
      mesocycleId: m.id,
      mode: sc.mode as BlockMode,
    }));
    const modeRes = await saveBlockIntents(periodizationId, intents);
    if (!modeRes.ok) throw new Error(`saveBlockIntents: ${modeRes.error}`);
  }

  // 6. Foto (Capas 2 y 3). Para diales/modo ya corrió dentro de la action;
  //    esta pasada final es el "Regenerar" del coach y D4 garantiza idempotencia.
  const foto = await fillFotoGridCore(supa, periodizationId, "overwrite", COACH);
  if (!foto.ok) throw new Error(`fillFoto: ${foto.error}`);
  res.foto = {
    created: foto.assignmentsCreated ?? 0,
    generated: foto.assignmentsGenerated ?? 0,
    unresolved: foto.assignmentsUnresolved ?? 0,
    cells: foto.cells,
  };

  // 7. Determinismo (mismo canario que la vieja: solo el ancla).
  let determinismOk: boolean | null = null;
  if (sc.key === "im-ancla") {
    const { data: microRows } = await supa
      .from("microcycles")
      .select("id, mesocycle_id, mesocycles!inner(periodization_id)")
      .eq("mesocycles.periodization_id", periodizationId);
    const microIds = ((microRows ?? []) as Array<{ id: string }>).map((m) => m.id);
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
  res.determinismOk = determinismOk;

  res.metrics = await collectPlanMetrics(periodizationId, sc, lookups, athleteId);
  res.status = "ok";
  return res;
}

// ─── Lado viejo: localizar los planes de build-plans.ts y medirlos igual ────

interface OldSide {
  key: string;
  status: "ok" | "missing";
  periodizationId?: string;
  athleteId?: string;
  metrics?: PlanMetrics;
  /** Contadores del JSON que escribió la corrida vieja (cross-check). */
  fotoFromJson?: { created: number; generated: number; unresolved: number } | null;
  determinismFromJson?: boolean | null;
}

async function collectOldSide(
  sc: Scenario,
  lookups: Lookups,
  oldJson: OldGatesJson | null,
): Promise<OldSide> {
  const { data: aths } = await supa
    .from("athletes")
    .select("id, created_at")
    .eq("coach_id", COACH)
    .eq("last_name", OLD_MARKER)
    .eq("first_name", sc.label)
    .order("created_at", { ascending: false })
    .limit(1);
  const athlete = ((aths ?? []) as Array<{ id: string }>)[0];
  if (!athlete) return { key: sc.key, status: "missing" };

  const { data: perios } = await supa
    .from("periodizations")
    .select("id, created_at")
    .eq("athlete_id", athlete.id)
    .order("created_at", { ascending: false })
    .limit(1);
  const perio = ((perios ?? []) as Array<{ id: string }>)[0];
  if (!perio) return { key: sc.key, status: "missing", athleteId: athlete.id };

  const metrics = await collectPlanMetrics(perio.id, sc, lookups, athlete.id);
  const jsonRow = oldJson?.results.find((r) => r.key === sc.key);
  return {
    key: sc.key,
    status: "ok",
    periodizationId: perio.id,
    athleteId: athlete.id,
    metrics,
    fotoFromJson: jsonRow?.assignments
      ? { created: jsonRow.assignments.created, generated: jsonRow.assignments.generated, unresolved: jsonRow.assignments.unresolved }
      : null,
    determinismFromJson: jsonRow?.determinismOk ?? null,
  };
}

interface OldGatesJson {
  iter: string;
  results: Array<{
    key: string;
    status: string;
    periodizationId?: string;
    assignments?: { created: number; unresolved: number; generated: number };
    determinismOk?: boolean | null;
    gates?: Record<string, unknown>;
  }>;
}

// ─── Diff ────────────────────────────────────────────────────────────────────

interface DiffRow {
  campo: string;
  viejo: string;
  nuevo: string;
  veredicto: "idéntico" | "difiere" | "solo-v2" | "sin lado viejo";
  nota?: string;
}

function fmtTypes(counts: Record<string, number>): string {
  return Object.entries(counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([t, n]) => `${t}:${n}`)
    .join(" ");
}

function fmtNum(n: number | null | undefined): string {
  return n == null ? "n/a" : String(n);
}

function fmtDisc(rec: Record<string, number>): string {
  return Object.entries(rec)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, n]) => `${d}:${Math.round(n * 10) / 10}`)
    .join(" ");
}

function maxZoneDeltaByPhase(
  a: Record<string, Record<string, number>>,
  b: Record<string, Record<string, number>>,
): { phase: string; zone: string; delta: number } {
  let worst = { phase: "-", zone: "-", delta: 0 };
  const phases = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const phase of phases) {
    const za = a[phase] ?? {};
    const zb = b[phase] ?? {};
    const zones = new Set([...Object.keys(za), ...Object.keys(zb)]);
    for (const zone of zones) {
      const delta = Math.abs((za[zone] ?? 0) - (zb[zone] ?? 0));
      if (delta > worst.delta) worst = { phase, zone, delta: Math.round(delta * 10) / 10 };
    }
  }
  return worst;
}

function failedGateNames(g: GateResult): string[] {
  const checks: Array<[string, number]> = [
    ["deload", g.deloadFails],
    ["doblePico", g.doublePeakMesos],
    ["sinProgreso", g.interMesoNoProgress],
    ["Z5+pico", g.highZoneLongPeakWeeks],
    ["recConHIT", g.recWeeksWithHit],
    ["techoZ5", g.z5TimeCeilingWeeks],
    ["apilado", g.schedHardStackDays],
    ["duras<48h", g.schedHardTooClose],
    ["largasMismoDía", g.schedLongsSameDay],
    ["sinColocar", g.schedUnplaced],
    ["calRealApilado", g.realCalSingleDayWeeks],
    ["calRealDíaNoDispo", g.realCalAvailViolations],
    ["avisosFaltantes", g.missingExpectedWarnings],
  ];
  return checks.filter(([, n]) => n > 0).map(([name, n]) => `${name}=${n}`);
}

function buildDiffRows(sc: Scenario, oldM: PlanMetrics | undefined, newM: PlanMetrics): DiffRow[] {
  const rows: DiffRow[] = [];
  const push = (campo: string, viejo: string, nuevo: string, iguales: boolean, nota?: string) => {
    rows.push({
      campo,
      viejo,
      nuevo,
      veredicto: oldM == null ? "sin lado viejo" : iguales ? "idéntico" : "difiere",
      ...(nota ? { nota } : {}),
    });
  };
  const O = oldM;

  push("estructura (fases×semanas)", O?.estructura.phaseSeq ?? "-", newM.estructura.phaseSeq, O?.estructura.phaseSeq === newM.estructura.phaseSeq);
  push(
    "taper (semanas reales vs doctrina por distancia)",
    O ? `${O.estructura.taperWeeks} (esperado ${fmtNum(O.estructura.expectedTaperWeeks)})` : "-",
    `${newM.estructura.taperWeeks} (esperado ${fmtNum(newM.estructura.expectedTaperWeeks)})`,
    O?.estructura.taperWeeks === newM.estructura.taperWeeks,
    "esperado = taperWeeksForEvent(distancia, prioridad) — la vieja tapera por tier",
  );
  push("semanas totales", fmtNum(O?.estructura.totalWeeks), String(newM.estructura.totalWeeks), O?.estructura.totalWeeks === newM.estructura.totalWeeks);
  push(
    "tipos de semana",
    O ? fmtTypes(O.estructura.microTypeCounts) : "-",
    fmtTypes(newM.estructura.microTypeCounts),
    !!O && fmtTypes(O.estructura.microTypeCounts) === fmtTypes(newM.estructura.microTypeCounts),
  );
  const hoursClose =
    !!O &&
    O.volumen.avgWorkingHours != null &&
    newM.volumen.avgWorkingHours != null &&
    Math.abs(O.volumen.avgWorkingHours - newM.volumen.avgWorkingHours) <= 0.1 &&
    Math.abs(O.volumen.maxWeekHours - newM.volumen.maxWeekHours) <= 0.1;
  push(
    "horas (media trabajo / máx / ratio presupuesto)",
    O ? `${fmtNum(O.volumen.avgWorkingHours)} / ${O.volumen.maxWeekHours} / ${fmtNum(O.volumen.budgetRatio)}` : "-",
    `${fmtNum(newM.volumen.avgWorkingHours)} / ${newM.volumen.maxWeekHours} / ${fmtNum(newM.volumen.budgetRatio)}`,
    hoursClose,
  );
  push(
    "sesiones por disciplina (total plan)",
    O ? fmtDisc(O.volumen.sessionsByDiscipline) : "-",
    fmtDisc(newM.volumen.sessionsByDiscipline),
    !!O && fmtDisc(O.volumen.sessionsByDiscipline) === fmtDisc(newM.volumen.sessionsByDiscipline),
  );
  const zDelta = O ? maxZoneDeltaByPhase(O.zonas.pctByPhase, newM.zonas.pctByPhase) : null;
  push(
    "%zona por fase (mayor delta)",
    O ? "(base de comparación)" : "-",
    zDelta ? `Δmáx ${zDelta.delta} pt en ${zDelta.phase}/${zDelta.zone}` : "-",
    !!zDelta && zDelta.delta <= 1,
    "idéntico si ningún % de zona se mueve más de 1 punto",
  );
  const oldAv = O?.avisos ?? [];
  const soloViejo = oldAv.filter((c) => !newM.avisos.includes(c));
  const soloNuevo = newM.avisos.filter((c) => !oldAv.includes(c));
  push(
    "avisos (plan_warnings)",
    oldAv.join(", ") || "(ninguno)",
    newM.avisos.join(", ") || "(ninguno)",
    soloViejo.length === 0 && soloNuevo.length === 0,
    soloViejo.length + soloNuevo.length > 0
      ? `solo-viejo: [${soloViejo.join(", ") || "-"}] · solo-v2: [${soloNuevo.join(", ") || "-"}]`
      : undefined,
  );
  push(
    "gates",
    O ? (O.gates.pass ? "PASS" : `FAIL [${failedGateNames(O.gates).join(" ")}]`) : "-",
    newM.gates.pass ? "PASS" : `FAIL [${failedGateNames(newM.gates).join(" ")}]`,
    O?.gates.pass === newM.gates.pass && failedGateNames(O?.gates ?? newM.gates).join() === failedGateNames(newM.gates).join(),
  );
  push(
    "invariantes §2 (A3 huecos/solapes · A4 desvío semanas · C1 suma%≠100 · B2 techo horas)",
    O
      ? `${O.invariantes.mesoGapDays}/${O.invariantes.mesoOverlapDays} · ${O.invariantes.weeksSumMismatch} · ${O.zonas.sumTo100Violations} · ${fmtNum(O.invariantes.maxHoursExceededWeeks)}`
      : "-",
    `${newM.invariantes.mesoGapDays}/${newM.invariantes.mesoOverlapDays} · ${newM.invariantes.weeksSumMismatch} · ${newM.zonas.sumTo100Violations} · ${fmtNum(newM.invariantes.maxHoursExceededWeeks)}`,
    !!O &&
      O.invariantes.mesoGapDays === newM.invariantes.mesoGapDays &&
      O.invariantes.mesoOverlapDays === newM.invariantes.mesoOverlapDays &&
      O.invariantes.weeksSumMismatch === newM.invariantes.weeksSumMismatch &&
      O.zonas.sumTo100Violations === newM.zonas.sumTo100Violations &&
      (O.invariantes.maxHoursExceededWeeks ?? 0) === (newM.invariantes.maxHoursExceededWeeks ?? 0),
  );
  // Lo que SOLO la v2 puede medir (el paso /objetivos entero).
  rows.push({
    campo: "modo de bloque propuesto (proposeBlockObjectives)",
    viejo: O ? O.objetivos.blockModes.map((m) => m ?? "·").join(">") : "-",
    nuevo: newM.objetivos.blockModes.map((m) => m ?? "·").join(">"),
    veredicto: "solo-v2",
    nota: "la vieja inyectaba el modo a mano desde el escenario; la v2 mide la propuesta real",
  });
  rows.push({
    campo: "intención por disciplina (mesocycle_discipline_intent)",
    viejo: O ? String(O.objetivos.disciplineIntentRows) : "-",
    nuevo: String(newM.objetivos.disciplineIntentRows),
    veredicto: "solo-v2",
    nota: "0 en la vieja por construcción: la RPC no la escribe",
  });
  rows.push({
    campo: "pins de día (periodization_day_preferences)",
    viejo: O ? String(O.objetivos.dayPreferences) : "-",
    nuevo: String(newM.objetivos.dayPreferences),
    veredicto: "solo-v2",
    nota: "seedDayPreferencesFromCoachPattern solo corre en createPeriodization",
  });
  return rows;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function waitForDb(): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const { data, error } = await supa.from("training_methodologies").select("id").eq("code", "cejuela").maybeSingle();
    if (!error && data?.id) return data.id as string;
    console.log(`(warmup) BD no lista (${error?.message ?? "sin fila"}); reintento ${i + 1}/12 en 15s`);
    await new Promise((r) => setTimeout(r, 15000));
  }
  throw new Error("BD no disponible tras el warmup (¿proyecto pausado?) o metodología cejuela no encontrada");
}

async function main() {
  // Candado de producción: la corrida mide el comportamiento ACTUAL, con los
  // dos interruptores apagados. Si alguien los encendió en el entorno, parar.
  for (const flag of [HORIZONTE_ENV_FLAG, PATH_B_ENV_FLAG]) {
    const v = (process.env[flag] ?? "").trim().toLowerCase();
    if (v === "1" || v === "true" || v === "on") {
      throw new Error(`El flag ${flag} está ENCENDIDO (${v}). Esta batería mide producción actual: apágalo y reintenta.`);
    }
  }

  const methodologyId = await waitForDb();
  await cleanupPreviousV2Batteries();

  // Lookups compartidos.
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
  const { data: phaseRows } = await supa.from("training_phases").select("id, code, name");
  const trainingPhases = ((phaseRows ?? []) as Array<{ id: number; code: string; name: string }>);
  const phaseCodeById = new Map<number, string>(trainingPhases.map((p) => [p.id, p.code]));
  const lookups: Lookups = { zoneById, discCodeById, phaseCodeById };
  const methodologies = [{ id: methodologyId, code: "cejuela" }];

  // JSON de la corrida vieja (cross-check de contadores; opcional).
  const oldJsonPath = path.join(process.cwd(), "docs", "specs", "motor-mejora-continua", `iteracion-${OLD_ITER}-gates.json`);
  let oldJson: OldGatesJson | null = null;
  if (existsSync(oldJsonPath)) {
    try {
      oldJson = JSON.parse(readFileSync(oldJsonPath, "utf8")) as OldGatesJson;
      console.log(`(old) leído ${oldJsonPath} (iter=${oldJson.iter})`);
    } catch (e) {
      console.warn(`(old) no se pudo parsear ${oldJsonPath}: ${e instanceof Error ? e.message : e}`);
    }
  } else {
    console.warn(`(old) no existe ${oldJsonPath} — el cross-check de contadores irá sin JSON viejo`);
  }

  // 1. Corrida v2 (los 12 escenarios por el camino de producción).
  const runs: ScenarioRun[] = [];
  for (const sc of SCENARIOS) {
    try {
      const run = await runScenarioV2(sc, methodologyId, methodologies, trainingPhases, discIdByCode, levelIdByN, lookups);
      runs.push(run);
      const g = run.metrics!.gates;
      console.log(
        `✓ v2 ${sc.key} → ${run.periodizationId} · ${run.metrics!.estructura.phaseSeq} · gates=${g.pass ? "PASS" : `FAIL [${failedGateNames(g).join(" ")}]`}` +
          ` · avisos=${run.metrics!.avisos.length} · entrenos=${run.foto?.created ?? 0}` +
          (run.determinismOk == null ? "" : ` · determinista=${run.determinismOk ? "SÍ" : "NO"}`),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      runs.push({ key: sc.key, label: sc.label, status: "failed", error: msg });
      console.error(`✗ v2 ${sc.key} FALLÓ: ${msg}`);
    }
  }

  // 2. Lado viejo: medir los planes que dejó build-plans.ts con LAS MISMAS métricas.
  const olds: OldSide[] = [];
  for (const sc of SCENARIOS) {
    try {
      olds.push(await collectOldSide(sc, lookups, oldJson));
    } catch (e) {
      console.error(`✗ old ${sc.key} métricas FALLARON: ${e instanceof Error ? e.message : e}`);
      olds.push({ key: sc.key, status: "missing" });
    }
  }
  const oldOk = olds.filter((o) => o.status === "ok").length;
  console.log(`(old) planes viejos localizados y medidos: ${oldOk}/${SCENARIOS.length}`);

  // 3. Diff por escenario.
  const diff = SCENARIOS.map((sc) => {
    const run = runs.find((r) => r.key === sc.key);
    const old = olds.find((o) => o.key === sc.key);
    const rows =
      run?.metrics != null ? buildDiffRows(sc, old?.metrics, run.metrics) : [];
    const differing = rows.filter((r) => r.veredicto === "difiere").length;
    return {
      key: sc.key,
      label: sc.label,
      v2Status: run?.status ?? "failed",
      v2Error: run?.error,
      oldStatus: old?.status ?? "missing",
      oldPlanId: old?.periodizationId,
      v2PlanId: run?.periodizationId,
      differingRows: differing,
      rows,
    };
  });

  const out = {
    generatedAt: new Date().toISOString(),
    iter: ITER,
    oldIter: OLD_ITER,
    start: START,
    flags: { [HORIZONTE_ENV_FLAG]: process.env[HORIZONTE_ENV_FLAG] ?? null, [PATH_B_ENV_FLAG]: process.env[PATH_B_ENV_FLAG] ?? null },
    v2Runs: runs,
    oldSides: olds,
    diff,
  };
  const outDir = path.join(process.cwd(), "docs", "specs", "nucleo-rediseno");
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, "diff-baterias-datos.json");
  writeFileSync(outFile, JSON.stringify(out, null, 2));

  const v2Ok = runs.filter((r) => r.status === "ok").length;
  const scenariosDiffering = diff.filter((d) => d.differingRows > 0).length;
  console.log(`\nRESUMEN v2 it${ITER}: v2 ${v2Ok}/${SCENARIOS.length} generados · viejo medido ${oldOk}/${SCENARIOS.length} · escenarios con diferencias: ${scenariosDiffering} · ${outFile}`);
  console.log("V2 CREATED", JSON.stringify(runs.filter((r) => r.status === "ok").map((r) => ({ key: r.key, id: r.periodizationId }))));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("FAILED", e);
    process.exit(1);
  });
