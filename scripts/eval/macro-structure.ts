/**
 * macro-structure.ts — Dumps the DETERMINISTIC macro phase structure
 * (distributeMesocycles) across scenarios so an expert can judge the
 * periodization skeleton the AI flow produces. The phase sequence is computed
 * deterministically (the LLM only writes the rationale), so this needs no AI
 * call — same structure the orchestrator emits, instantly and for free.
 *
 * Run: npx tsx scripts/eval/macro-structure.ts
 */
import {
  distributeMesocycles,
  DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE,
  type GoalEventForDistrib,
} from "../../lib/orchestrator/macro-pipeline";
import type { EventDistance } from "../../lib/planning/event-windows";

const phaseMap = new Map<string, number>([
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

interface Sc {
  label: string;
  weeks: number;
  distance: EventDistance;
  events?: GoalEventForDistrib[];
  /** Override CTL values to test offseason/maintenance scenario. */
  ctl_actual?: number;
  ctl_objetivo?: number;
}
const SCENARIOS: Sc[] = [
  { label: "Ironman · 24s", weeks: 24, distance: "ironman" },
  { label: "70.3 · 12s", weeks: 12, distance: "70.3" },
  { label: "Olímpico · 16s", weeks: 16, distance: "olympic" },
  { label: "10k · 8s", weeks: 8, distance: "10k" },
  { label: "Sprint · 10s", weeks: 10, distance: "sprint" },
  { label: "Maratón · 16s", weeks: 16, distance: "marathon" },
  // S12: Multi-event B — one A event + one B event mid-plan
  {
    label: "S12 · 70.3 · 20s · evento-B semana 8",
    weeks: 20,
    distance: "70.3",
    events: [
      { event_date: addDays("2027-01-04", 7 * 7 + 3), priority: "B", distance: "olympic" },  // B event at wk 8
      { event_date: addDays("2027-01-04", 20 * 7 - 3), priority: "A", distance: "70.3" },    // A event at end
    ],
  },
  // S13: Detraining — CTL_obj < CTL_act → debe generar MANTENIMIENTO
  {
    label: "S13 · CTL_obj<CTL_act · offseason · 12s",
    weeks: 12,
    distance: "70.3",
    ctl_actual: 80,
    ctl_objetivo: 60,
  },
  // S13b: Offseason with A event (maintenance + taper)
  {
    label: "S13b · CTL_obj<CTL_act · con evento-A · 16s",
    weeks: 16,
    distance: "ironman",
    ctl_actual: 90,
    ctl_objetivo: 70,
  },
  // S14: Double-peak — sprint with 2nd A at 4 weeks (< 6w threshold) → NO transition, re-base
  {
    label: "S14 · Sprint · doble-pico · 2ª-A a 4s (< umbral 6s) → re-base sin transición",
    weeks: 26,
    distance: "sprint",
    events: [
      { event_date: addDays("2027-01-04", 13 * 7), priority: "A", distance: "sprint" as EventDistance },
      { event_date: addDays("2027-01-04", 17 * 7), priority: "A", distance: "sprint" as EventDistance },  // 4 weeks later
    ],
  },
  // S15: Double-peak — sprint with 2nd A at 10 weeks (> 6w threshold) → transition allowed
  {
    label: "S15 · Sprint · 2ª-A a 10s (> umbral 6s) → transición permitida",
    weeks: 30,
    distance: "sprint",
    events: [
      { event_date: addDays("2027-01-04", 10 * 7), priority: "A", distance: "sprint" as EventDistance },
      { event_date: addDays("2027-01-04", 20 * 7), priority: "A", distance: "sprint" as EventDistance },  // 10 weeks later
    ],
  },
  // S16: Double-peak — ironman with 2nd A at 18 weeks (< 22w threshold) → NO transition
  {
    label: "S16 · Ironman · doble-pico · 2ª-A a 18s (< umbral 22s) → re-base sin transición",
    weeks: 50,
    distance: "ironman",
    events: [
      { event_date: addDays("2027-01-04", 24 * 7), priority: "A", distance: "ironman" as EventDistance },
      { event_date: addDays("2027-01-04", 42 * 7), priority: "A", distance: "ironman" as EventDistance },  // 18 weeks later
    ],
  },
];

const START = "2027-01-04"; // a Monday

let hasFailures = false;

console.log("# Estructura de fases del macro (determinista) — detraining/offseason incluido\n");
for (const s of SCENARIOS) {
  const eventDate = addDays(START, s.weeks * 7 - 3);
  const events: GoalEventForDistrib[] = s.events ?? [
    { event_date: eventDate, priority: "A", distance: s.distance },
  ];
  const hasEventA = events.some((ev) => ev.priority === "A");
  const plans = distributeMesocycles(
    s.weeks,
    START,
    hasEventA,
    phaseMap,
    events,
    35,
    "polarized_80_20",
    10,
    s.ctl_actual,
    s.ctl_objetivo,
  );
  console.log(`## ${s.label}  (evento ${eventDate})`);
  let sum = 0;
  const seq: string[] = [];
  let badDate = false;
  let prevEnd: string | null = null;
  for (const p of plans) {
    sum += p.duration_weeks;
    seq.push(`${p.phase_label}(${p.duration_weeks})`);
    if (p.end_date < p.start_date) badDate = true;
    if (prevEnd && addDays(prevEnd, 1) !== p.start_date) badDate = true;
    prevEnd = p.end_date;
    // Show taper overrides — distinguish taper phase (intensity ramp) from B-event mini-discharge
    const overrideWeeks = p.taper_week_overrides ? Object.keys(p.taper_week_overrides) : [];
    const bDischarge = overrideWeeks.length > 0
      ? (p.phase_label === "taper" ? ` taper-overrides@w${overrideWeeks.join(",")}` : ` B-discharge@w${overrideWeeks.join(",")}`)
      : "";
    console.log(
      `  ${p.phase_label.padEnd(12)} ${String(p.duration_weeks).padStart(2)}s  ${p.start_date}→${p.end_date}  ${p.loading_pattern}${bDischarge}`,
    );
  }
  // Assertions: S13 must be maintenance-only
  if (s.label.startsWith("S13")) {
    const hasBuild = plans.some((p) => p.phase_label === "build");
    const hasMaintenance = plans.some((p) => p.phase_label === "maintenance");
    const passed = !hasBuild && hasMaintenance;
    if (!passed) hasFailures = true;
    const check = passed ? "✓ MANTENIMIENTO correcto" : "❌ ERROR: esperaba maintenance sin build";
    console.log(`  → ${seq.join(" · ")}  | Σ ${sum} sem | fechas ${badDate ? "❌ INVÁLIDAS" : "✓ ok"} | ${check}\n`);
  } else if (s.label.startsWith("S12")) {
    // B-discharge: non-taper phase that has intensity overrides
    const hasBDischarge = plans.some((p) => p.phase_label !== "taper" && p.taper_week_overrides && Object.keys(p.taper_week_overrides).length > 0);
    if (!hasBDischarge) hasFailures = true;
    const check = hasBDischarge ? "✓ mini-descarga B" : "❌ ERROR: sin mini-descarga B detectada";
    console.log(`  → ${seq.join(" · ")}  | Σ ${sum} sem | fechas ${badDate ? "❌ INVÁLIDAS" : "✓ ok"} | ${check}\n`);
  } else if (s.label.startsWith("S14") || s.label.startsWith("S16")) {
    // Double-peak: 2nd A within distance threshold → re-base, NO transition
    const hasTransition = plans.some((p) => p.phase_label === "transition");
    const passed = !hasTransition && !badDate;
    if (!passed) hasFailures = true;
    const check = passed
      ? `✓ doble-pico correcto (sin transición, umbral=${DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE[s.distance as import("../../lib/planning/event-windows").EventDistance] ?? 16}s)`
      : hasTransition
        ? "❌ ERROR: transición presente cuando se esperaba re-base (doble-pico)"
        : "❌ ERROR: fechas inválidas";
    console.log(`  → ${seq.join(" · ")}  | Σ ${sum} sem | fechas ${badDate ? "❌ INVÁLIDAS" : "✓ ok"} | ${check}\n`);
  } else if (s.label.startsWith("S15")) {
    // Single-peak after gap > threshold → transition IS present
    const hasTransition = plans.some((p) => p.phase_label === "transition");
    const passed = hasTransition && !badDate;
    if (!passed) hasFailures = true;
    const check = passed
      ? `✓ transición presente (gap > umbral ${DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE["sprint"]}s sprint)`
      : "❌ ERROR: sin transición, se esperaba gap > umbral sprint (6s)";
    console.log(`  → ${seq.join(" · ")}  | Σ ${sum} sem | fechas ${badDate ? "❌ INVÁLIDAS" : "✓ ok"} | ${check}\n`);
  } else {
    if (badDate) hasFailures = true;
    console.log(`  → ${seq.join(" · ")}  | Σ ${sum} sem | fechas ${badDate ? "❌ INVÁLIDAS" : "✓ ok"}\n`);
  }
}

// ---------------------------------------------------------------------------
// Divergencia por metodología — MISMO escenario, distinta metodología.
// Antes este eval solo probaba polarized_80_20; aquí verificamos que la
// estructura macro REALMENTE cambia según la metodología (ratios de fase).
// ---------------------------------------------------------------------------

const DIVERGENCE_METHODS = [
  "polarized_80_20",
  "threshold_sweet_spot",
  "pyramidal",
  "friel",
  "block_issurin",
  "linear_matveyev",
] as const;

console.log("\n# Divergencia por metodología (mismo atleta/fechas/evento-A · 24s)\n");
{
  const weeks = 24;
  const distance: EventDistance = "ironman";
  const eventDate = addDays(START, weeks * 7 - 3);
  const events: GoalEventForDistrib[] = [
    { event_date: eventDate, priority: "A", distance },
  ];
  const seqByMethod = new Map<string, string>();
  for (const m of DIVERGENCE_METHODS) {
    const plans = distributeMesocycles(
      weeks,
      START,
      true,
      phaseMap,
      events,
      35,
      m,
      10,
    );
    const seq = plans.map((p) => `${p.phase_label}(${p.duration_weeks})`).join(" · ");
    seqByMethod.set(m, seq);
    console.log(`  ${m.padEnd(22)} ${seq}`);
  }
  // Aserción: deben existir al menos 4 estructuras macro DISTINTAS entre las 6
  // metodologías. Si todas colapsan a la misma secuencia, la divergencia está rota.
  const distinct = new Set(seqByMethod.values());
  const passed = distinct.size >= 4;
  if (!passed) hasFailures = true;
  console.log(
    `  → ${distinct.size}/6 estructuras distintas | ${passed ? "✓ divergencia OK (≥4)" : "❌ ERROR: las metodologías no divergen"}\n`,
  );
}

if (hasFailures) {
  console.error("❌ Algunas aserciones fallaron — ver errores arriba.");
  process.exit(1);
} else {
  console.log("✓ Todas las aserciones correctas.");
}
