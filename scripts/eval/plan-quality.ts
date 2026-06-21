/**
 * plan-quality.ts — Offline QUALITY eval of the deterministic distribution engine.
 *
 * Runs the pure resolvers (sessions/discipline + hours/discipline) across a
 * scenario matrix (distance × level × phase) and prints a readable report so an
 * expert (LLM judge / coach) can rate whether the produced weekly distribution
 * is SPORTIVELY SOUND — distinct from scripts/eval/integration.ts (which only
 * checks structural validity). No DB, no AI: pure functions, deterministic.
 *
 * Run: npx tsx scripts/eval/plan-quality.ts
 */
import {
  resolveWeeklySessionsByDiscipline,
  resolveDisciplineHours,
  type EventDistance,
  type Modality,
  type PlanPhase,
} from "../../lib/periodization/discipline-volume";

const PHASES: PlanPhase[] = ["base", "build", "peak", "taper", "maintenance", "transition"];

/** Hours (decimal) → "H:MM". */
function hhmm(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}:${m.toString().padStart(2, "0")}`;
}

interface Scenario {
  label: string;
  modality: Modality;
  distance: EventDistance;
  level_n: number;
  /** athletes.weekly_hours_target; null → resolver falls back by tier. */
  weekly_hours: number | null;
}

const SCENARIOS: Scenario[] = [
  { label: "Sprint · competitivo (N5) · 6 h", modality: "triathlon", distance: "sprint", level_n: 5, weekly_hours: 6 },
  { label: "Olímpico · competitivo (N5) · 10 h", modality: "triathlon", distance: "olympic", level_n: 5, weekly_hours: 10 },
  { label: "Olímpico · principiante (N2) · sin dato (fallback)", modality: "triathlon", distance: "olympic", level_n: 2, weekly_hours: null },
  { label: "70.3 · competitivo (N5) · 12 h", modality: "triathlon", distance: "70.3", level_n: 5, weekly_hours: 12 },
  { label: "Ironman · competitivo (N5) · 14 h", modality: "triathlon", distance: "ironman", level_n: 5, weekly_hours: 14 },
  { label: "Ironman · élite (N9) · 22 h", modality: "triathlon", distance: "ironman", level_n: 9, weekly_hours: 22 },
  { label: "Maratón (running) · competitivo (N5) · 7 h", modality: "running", distance: "marathon", level_n: 5, weekly_hours: 7 },
  // S12: multi-event B — same as 70.3 competitivo but covering offseason phases
  { label: "S12 · 70.3 · competitivo (N5) · 12h · offseason phases", modality: "triathlon", distance: "70.3", level_n: 5, weekly_hours: 12 },
  // S13: offseason (maintenance + transition) — should show lower volume, fewer sessions
  { label: "S13 · Ironman · competitivo · 14h · offseason", modality: "triathlon", distance: "ironman", level_n: 5, weekly_hours: 14 },
];

function row(s: Scenario, phase: PlanPhase): string {
  const sess = resolveWeeklySessionsByDiscipline({
    modality: s.modality,
    distance: s.distance,
    phase,
    level_n: s.level_n,
  });
  const hrs = resolveDisciplineHours({
    modality: s.modality,
    distance: s.distance,
    phase,
    weekly_hours: s.weekly_hours,
    level_n: s.level_n,
    micro_type_factor: 1, // CARGA week (reference); REC/RECU scale down
  });
  const total = hrs.natacion + hrs.ciclismo + hrs.carrera;
  const pct = (h: number) => (total > 0 ? `${Math.round((h / total) * 100)}%` : "—");
  return [
    phase.toUpperCase().padEnd(6),
    `Nat ${sess.natacion}×${hhmm(hrs.natacion)} (${pct(hrs.natacion)})`.padEnd(22),
    `Bici ${sess.ciclismo}×${hhmm(hrs.ciclismo)} (${pct(hrs.ciclismo)})`.padEnd(23),
    `Car ${sess.carrera}×${hhmm(hrs.carrera)} (${pct(hrs.carrera)})`.padEnd(22),
    `Σ ${hhmm(total)} · ${sess.natacion + sess.ciclismo + sess.carrera} ses`,
  ].join(" | ");
}

console.log("# Plan-quality eval — distribución determinista (Nº sesiones × horas por disciplina/fase)\n");
console.log("Semana de CARGA (factor 1.0). Formato: disciplina  Nº×duración (% del tiempo).\n");
for (const s of SCENARIOS) {
  console.log(`## ${s.label}`);
  for (const phase of PHASES) console.log("  " + row(s, phase));
  console.log("");
}
