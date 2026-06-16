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
  type GoalEventForDistrib,
} from "../../lib/orchestrator/macro-pipeline";
import type { EventDistance } from "../../lib/planning/event-windows";

const phaseMap = new Map<string, number>([
  ["base", 1],
  ["build", 2],
  ["peak", 3],
  ["race", 4],
  ["transition", 5],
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
}
const SCENARIOS: Sc[] = [
  { label: "Ironman · 24s", weeks: 24, distance: "ironman" },
  { label: "70.3 · 12s", weeks: 12, distance: "70.3" },
  { label: "Olímpico · 16s", weeks: 16, distance: "olympic" },
  { label: "10k · 8s", weeks: 8, distance: "10k" },
  { label: "Sprint · 10s", weeks: 10, distance: "sprint" },
  { label: "Maratón · 16s", weeks: 16, distance: "marathon" },
];

const START = "2027-01-04"; // a Monday

console.log("# Estructura de fases del macro (determinista) — post-fix\n");
for (const s of SCENARIOS) {
  const eventDate = addDays(START, s.weeks * 7 - 3);
  const events: GoalEventForDistrib[] = [
    { event_date: eventDate, priority: "A", distance: s.distance },
  ];
  const plans = distributeMesocycles(
    s.weeks,
    START,
    true,
    phaseMap,
    events,
    35,
    "polarized_80_20",
    10,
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
    console.log(
      `  ${p.phase_label.padEnd(7)} ${String(p.duration_weeks).padStart(2)}s  ${p.start_date}→${p.end_date}  ${p.loading_pattern}`,
    );
  }
  console.log(`  → ${seq.join(" · ")}  | Σ ${sum} sem | fechas ${badDate ? "❌ INVÁLIDAS" : "✓ ok"}\n`);
}
