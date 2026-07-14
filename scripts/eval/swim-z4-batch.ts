/**
 * swim-z4-batch.ts — GENERA (SIN GUARDAR) un LOTE de sesiones de UMBRAL (Z4) de
 * natación con el generador REAL (swim-generator) y lo VUELCA a fichero para que
 * el coach lo revise ANTES de sembrar el catálogo. NO inserta NADA en BD.
 *
 * Es la evolución de `swim-z4-preview.ts`. Diferencias (todas motivadas por la
 * auto-crítica del preview, ver docs/metodologias/umbral-natacion-z4.md):
 *   (a) Pide MÁS volumen EN Z4 vía `total_volume_m` + `notes` con la doctrina de
 *       umbral inline (el RAG del catálogo NO tiene doctrina Z4 de nado todavía —
 *       0 bloques Z4, 1 Z3 —, así que la doctrina viaja en las notas del coach).
 *   (b) REINTENTA 2–3 veces ante abort/timeout (el preview perdía una coordenada).
 *   (c) Cubre las coordenadas REALES: objetivos desarrollo_progresion /
 *       desarrollo_habilidad × niveles N3/N5/N7 × piscina 25 m (+ 2 en 50 m),
 *       metodología 'cejuela'.
 *
 * Vuelca DOS ficheros (legible + máquina), NO a BD:
 *   docs/specs/eje2-contenido/lote-z4-natacion.md
 *   docs/specs/eje2-contenido/lote-z4-natacion.json
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/swim-z4-batch.ts
 *
 * Env opcional:
 *   Z4_LABELS   filtro por subcadena de label (coma-separado) para regenerar solo
 *               algunas coordenadas durante la iteración (ahorra llamadas al LLM).
 *   Z4_TIMEOUT  timeout por llamada en ms (def 150000).
 *   Z4_RETRIES  reintentos por coordenada (def 3).
 */
import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  generateSwimSession,
  type SwimGenParams,
  type SwimSessionProposal,
} from "@/lib/ai/swim-generator";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* ── Cliente Supabase service-role (igual que el preview) ──────────────────── */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
}
const supa = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });

const TIMEOUT_MS = process.env.Z4_TIMEOUT ? Number(process.env.Z4_TIMEOUT) : 150_000;
const RETRIES = process.env.Z4_RETRIES ? Number(process.env.Z4_RETRIES) : 3;
const LABEL_FILTER = (process.env.Z4_LABELS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/* ── Doctrina de umbral por nivel (docs/metodologias/umbral-natacion-z4.md §4) ─ */
/** Volumen objetivo EN Z4 (solo el main), punto medio del rango por nivel. */
const Z4_TARGET_BY_LEVEL: Record<number, number> = { 3: 900, 5: 1350, 7: 1800 };
/** Volumen total de sesión objetivo por nivel (Z4 + cal + pre + vuelta calma). */
const TOTAL_BY_LEVEL: Record<number, number> = { 3: 2000, 5: 2700, 7: 3400 };

/**
 * Notas del coach que inyectan la doctrina de umbral en el prompt (el RAG aún no
 * la tiene). Son el lever principal para que el main acumule volumen REAL en Z4
 * y no derive a Z3/Z5.
 */
function z4Notes(levelN: number, objectiveCode: string): string {
  const z4 = Z4_TARGET_BY_LEVEL[levelN];
  const shape =
    objectiveCode === "desarrollo_progresion"
      ? "Serie que CONSTRUYE: repes/volumen crecientes o ritmo negativo (p.ej. 6x200 progresivo, o escalera 400/300/200/100 bajando el ritmo), terminando al ritmo de umbral estricto."
      : "Sostén el ritmo de umbral con técnica y variedad (parte la serie, alterna algo de pull), sin que el ritmo se caiga bajo fatiga.";
  return [
    `SERIE DE UMBRAL (Z4 = umbral, ritmo CSS/T-pace, 94-105% del umbral).`,
    `El MAIN debe acumular ~${z4} m EN Z4 (nivel N${levelN}).`,
    `Formas válidas de umbral: 3-5x400 r=20-30", 6-8x200 r=15-20", 8-12x100 r=10-15", o 20-30x50 r=5-10" (descanso mínimo).`,
    `DESCANSO CORTO y fijo (10-25" en 100-400; 5-10" en 50s): es lo que mantiene el estímulo en umbral.`,
    `TODO el main en Z4: NO metas repes Z3 (tempo, más suave) ni Z5 (más rápido, más descanso) dentro del main. Solo se permite Z1 como recuperación entre bloques (R=100Z1).`,
    `Pre-serie de activación con reps EXPLÍCITAS que TOQUEN Z4 (p.ej. 4x(25Z3+25Z4) r=20", o 6x(25Z3+25Z4)) — NO escribas "Nx50 progresivo" en una sola zona: la estructura no codifica el progresivo, escribe las zonas reales.`,
    `Vuelta a la calma >=300-400 m suave (Z1).`,
    shape,
  ].join(" ");
}

/* ── Coordenadas del lote (reales) ─────────────────────────────────────────── */
interface Coord extends SwimGenParams {
  label: string;
}

function coordFor(objective: string, levelN: number, pool: number): Coord {
  const objShort = objective === "desarrollo_progresion" ? "progresión" : "habilidad";
  return {
    label: `Umbral · ${objShort} · N${levelN} · ${pool}m`,
    zone_code: "Z4",
    objective_code: objective,
    level_n: levelN,
    pool_length_m: pool,
    total_volume_m: TOTAL_BY_LEVEL[levelN],
    methodologyCode: "cejuela",
    notes: z4Notes(levelN, objective),
  };
}

const COORDS: Coord[] = [
  // desarrollo_progresion × N3/N5/N7 en 25 m
  coordFor("desarrollo_progresion", 3, 25),
  coordFor("desarrollo_progresion", 5, 25),
  coordFor("desarrollo_progresion", 7, 25),
  // desarrollo_habilidad × N3/N5/N7 en 25 m
  coordFor("desarrollo_habilidad", 3, 25),
  coordFor("desarrollo_habilidad", 5, 25),
  coordFor("desarrollo_habilidad", 7, 25),
  // 2 en piscina de 50 m
  coordFor("desarrollo_progresion", 5, 50),
  coordFor("desarrollo_habilidad", 7, 50),
];

/* ── Métricas de auto-crítica (deterministas, sobre la estructura real) ──────── */

/** Histograma de metros por zona sobre la estructura ensamblada (cuenta reps anidadas). */
function zoneHistogram(structure: WorkoutStructure): Record<string, number> {
  const hist: Record<string, number> = {};
  const visit = (steps: Step[], mult: number) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) {
        visit(step.children, mult * (step.reps ?? 1));
      } else if (step.type === "interval" && step.distance_m) {
        const z = step.target?.zone ?? "—";
        hist[z] = (hist[z] ?? 0) + step.distance_m * mult;
      }
    }
  };
  visit(structure.steps, 1);
  return hist;
}

/** Metros de UN segmento (reparsea su notación best-effort; NaN si no parsea). */
function segMeters(text: string): number {
  const r = parseWorkoutDescription(text, "natacion");
  if (r.status !== "parsed" || !r.structure) return NaN;
  return summarizeWorkload(r.structure).total_distance_m;
}

/** ¿Algún segmento MAIN mete Z3 o Z5 (deriva del umbral)? */
function mainDrift(p: SwimSessionProposal): string[] {
  const drift: string[] = [];
  for (const s of p.segments) {
    if (s.role !== "main") continue;
    if (/z3\b/i.test(s.text)) drift.push(`main con Z3: "${s.text}"`);
    if (/z5\b/i.test(s.text)) drift.push(`main con Z5: "${s.text}"`);
  }
  return drift;
}

interface Checks {
  z4Vol: number;
  z4Target: number;
  z4VolOk: boolean;
  totalVol: number;
  warmupM: number;
  cooldownM: number;
  warmupOk: boolean;
  cooldownOk: boolean;
  noDrift: boolean;
  drift: string[];
  hist: Record<string, number>;
}

function coachChecks(c: Coord, p: SwimSessionProposal): Checks {
  const hist = zoneHistogram(p.structure);
  const z4Target = Z4_TARGET_BY_LEVEL[c.level_n] ?? 0;
  const warmupM = p.segments
    .filter((s) => s.role === "warmup")
    .reduce((a, s) => a + (Number.isFinite(segMeters(s.text)) ? segMeters(s.text) : 0), 0);
  const cooldownM = p.segments
    .filter((s) => s.role === "cooldown")
    .reduce((a, s) => a + (Number.isFinite(segMeters(s.text)) ? segMeters(s.text) : 0), 0);
  const drift = mainDrift(p);
  return {
    z4Vol: p.main_zone_volume_m,
    z4Target,
    z4VolOk: p.main_zone_volume_m >= z4Target * 0.85,
    totalVol: p.total_volume_m,
    warmupM,
    cooldownM,
    warmupOk: p.segments.some((s) => s.role === "warmup"),
    cooldownOk: cooldownM >= 250,
    noDrift: drift.length === 0,
    drift,
    hist,
  };
}

/* ── Reintentos ante abort/timeout ─────────────────────────────────────────── */
function isAbort(e: unknown): boolean {
  const msg = (e as Error)?.message?.toLowerCase() ?? "";
  const name = (e as Error)?.name?.toLowerCase() ?? "";
  return name.includes("abort") || msg.includes("abort") || msg.includes("timeout") || msg.includes("timed out");
}

async function generateWithRetries(
  c: Coord,
  avoid: string[],
): Promise<{ proposal?: SwimSessionProposal; error?: string; attempts: number }> {
  let lastErr = "";
  let best: SwimSessionProposal | undefined;
  let bestZ4 = -1;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const proposal = await generateSwimSession(
        supa,
        { ...c, avoid_signatures: avoid },
        { timeoutMs: TIMEOUT_MS },
      );
      // Reintenta también por CALIDAD, no solo por excepción: si el modelo emitió
      // notación mal formada, el parser deja el main sin volumen en Z4 (avisos +
      // Z4=0). Nos quedamos con el MEJOR intento (más metros reales en Z4) y solo
      // devolvemos temprano si la sesión es aceptable (Z4 en objetivo y sin deriva).
      const checks = coachChecks(c, proposal);
      if (checks.z4Vol > bestZ4) {
        best = proposal;
        bestZ4 = checks.z4Vol;
      }
      if (checks.z4VolOk && checks.noDrift) {
        return { proposal, attempts: attempt };
      }
      console.log(
        `    · intento ${attempt}/${RETRIES}: Z4 ${Math.round(checks.z4Vol)}m/${checks.z4Target} (ok=${checks.z4VolOk}, deriva=${!checks.noDrift}) → reintenta`,
      );
    } catch (e) {
      lastErr = (e as Error).message;
      console.log(`    · intento ${attempt}/${RETRIES} falló${isAbort(e) ? " (abort/timeout)" : ""}: ${lastErr}`);
    }
    await new Promise((r) => setTimeout(r, 1200 * attempt));
  }
  // Sin intento perfecto: devuelve el MEJOR que haya salido; si ninguno, el error.
  if (best) return { proposal: best, attempts: RETRIES };
  return { error: lastErr, attempts: RETRIES };
}

/* ── Volcado a ficheros ────────────────────────────────────────────────────── */
interface Row {
  label: string;
  coord: Coord;
  proposal?: SwimSessionProposal;
  checks?: Checks;
  error?: string;
  attempts: number;
}

function fmtHist(hist: Record<string, number>): string {
  return Object.keys(hist)
    .sort()
    .map((z) => `${z}:${hist[z]}`)
    .join(" · ");
}

function segLines(p: SwimSessionProposal): string {
  return p.segments
    .map((s) => {
      const tags = [s.stroke, s.mode, (s.equipment ?? []).join("+")].filter(Boolean).join(" · ");
      const m = segMeters(s.text);
      const mStr = Number.isFinite(m) ? ` _(${m} m)_` : "";
      const note = s.note ? `\n      · ${s.note}` : "";
      return `  - **[${s.role}]**${tags ? ` _(${tags})_` : ""}${mStr}\n      \`${s.text}\`${note}`;
    })
    .join("\n");
}

function buildMarkdown(rows: Row[]): string {
  const ok = rows.filter((r) => r.proposal);
  const lines: string[] = [];
  lines.push(`# Lote de sesiones de UMBRAL (Z4) — natación · PARA REVISIÓN DEL COACH`);
  lines.push("");
  lines.push(`> Generado por \`scripts/eval/swim-z4-batch.ts\` con el generador REAL`);
  lines.push(`> (\`generateSwimSession\`), metodología **cejuela**. **NADA sembrado en BD.**`);
  lines.push(`> Doctrina de referencia: \`docs/metodologias/umbral-natacion-z4.md\`.`);
  lines.push(`> Fecha: ${new Date().toISOString().slice(0, 16).replace("T", " ")} · modelo: gpt-5-mini (swim_session).`);
  lines.push("");
  lines.push(`## Resumen (${ok.length}/${rows.length} generadas)`);
  lines.push("");
  lines.push(`| Coordenada | Total m | Z4 m | objetivo Z4 | Z4 ok | sin deriva | cal m | v.calma m | avisos |`);
  lines.push(`|---|---|---|---|---|---|---|---|---|`);
  for (const r of rows) {
    if (!r.proposal || !r.checks) {
      lines.push(`| ${r.label} | — | — | — | ✗ | — | — | — | ERROR: ${r.error ?? "?"} |`);
      continue;
    }
    const ch = r.checks;
    lines.push(
      `| ${r.label} | ${ch.totalVol} | **${ch.z4Vol}** | ${ch.z4Target} | ${ch.z4VolOk ? "✓" : "✗"} | ${ch.noDrift ? "✓" : "✗"} | ${ch.warmupM || "?"} | ${ch.cooldownM || "?"} | ${r.proposal.warnings.length} |`,
    );
  }
  lines.push("");
  lines.push(`Leyenda: **Z4 m** = metros en la banda Z4 (el estímulo de umbral); "objetivo Z4"`);
  lines.push(`es el volumen de la doctrina por nivel; "sin deriva" = el main no mete Z3/Z5.`);
  lines.push("");
  lines.push(`---`);
  lines.push("");

  for (const r of rows) {
    lines.push(`## ${r.label}`);
    lines.push("");
    if (!r.proposal || !r.checks) {
      lines.push(`**ERROR tras ${r.attempts} intento(s):** ${r.error ?? "desconocido"}`);
      lines.push("");
      continue;
    }
    const p = r.proposal;
    const ch = r.checks;
    lines.push(
      `- Total **${ch.totalVol} m** · en Z4 **${ch.z4Vol} m** (objetivo ${ch.z4Target}) · ` +
        `histograma por zona: ${fmtHist(ch.hist)}`,
    );
    lines.push(
      `- Checks: Z4≥85% ${ch.z4VolOk ? "✓" : "✗"} · sin deriva Z3/Z5 ${ch.noDrift ? "✓" : "✗"} · ` +
        `calentamiento ${ch.warmupOk ? "✓" : "✗"} (${ch.warmupM} m) · vuelta a la calma ${ch.cooldownOk ? "✓" : "✗"} (${ch.cooldownM} m) · ` +
        `intentos ${r.attempts}`,
    );
    if (ch.drift.length) lines.push(`- ⚠ DERIVA: ${ch.drift.join(" | ")}`);
    if (p.warnings.length) lines.push(`- ⚠ Avisos del motor: ${p.warnings.join(" | ")}`);
    lines.push("");
    lines.push(`**Sesión:**`);
    lines.push(segLines(p));
    lines.push("");
    lines.push(`**Rationale:** ${p.rationale}`);
    if (p.citations.length) {
      const cites = p.citations
        .map((c) => {
          const rec = c as unknown as Record<string, unknown>;
          return (rec.title ?? rec.source ?? rec.documentTitle ?? rec.url ?? JSON.stringify(rec)) as string;
        })
        .join("; ");
      lines.push(`**Fuentes RAG (informativo):** ${cites}`);
    }
    lines.push("");
    lines.push(`---`);
    lines.push("");
  }
  return lines.join("\n");
}

/* ── Main ──────────────────────────────────────────────────────────────────── */
async function main() {
  const coords = LABEL_FILTER.length
    ? COORDS.filter((c) => LABEL_FILTER.some((f) => c.label.includes(f)))
    : COORDS;

  console.log(`Generando ${coords.length} sesiones de umbral Z4 (timeout ${TIMEOUT_MS}ms, ${RETRIES} reintentos)…`);
  const rows: Row[] = [];
  const seen: string[] = [];

  for (const c of coords) {
    console.log("\n" + "=".repeat(74));
    console.log(`▶ ${c.label}`);
    const { proposal, error, attempts } = await generateWithRetries(c, seen);
    if (proposal) {
      seen.push(proposal.main_signature);
      const checks = coachChecks(c, proposal);
      rows.push({ label: c.label, coord: c, proposal, checks, attempts });
      console.log(
        `  ✓ total ${checks.totalVol}m · Z4 ${checks.z4Vol}m (obj ${checks.z4Target}) · ` +
          `Z4ok ${checks.z4VolOk} · sinDeriva ${checks.noDrift} · vCalma ${checks.cooldownM}m · avisos ${proposal.warnings.length}`,
      );
      if (checks.drift.length) console.log(`  ⚠ DERIVA: ${checks.drift.join(" | ")}`);
      if (proposal.warnings.length) console.log(`  ⚠ ${proposal.warnings.join(" | ")}`);
    } else {
      rows.push({ label: c.label, coord: c, error, attempts });
      console.log(`  ✗ ERROR tras ${attempts} intentos: ${error}`);
    }
  }

  const outDir = resolve(process.cwd(), "docs/specs/eje2-contenido");
  mkdirSync(outDir, { recursive: true });
  const mdPath = resolve(outDir, "lote-z4-natacion.md");
  const jsonPath = resolve(outDir, "lote-z4-natacion.json");
  writeFileSync(mdPath, buildMarkdown(rows), "utf8");
  writeFileSync(
    jsonPath,
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        model: "gpt-5-mini",
        methodology: "cejuela",
        doctrine: "docs/metodologias/umbral-natacion-z4.md",
        note: "NADA sembrado en BD — previsualización para revisión del coach.",
        sessions: rows.map((r) => ({
          label: r.label,
          coord: r.coord,
          error: r.error,
          attempts: r.attempts,
          checks: r.checks,
          proposal: r.proposal
            ? {
                total_volume_m: r.proposal.total_volume_m,
                main_zone_volume_m: r.proposal.main_zone_volume_m,
                main_signature: r.proposal.main_signature,
                rationale: r.proposal.rationale,
                warnings: r.proposal.warnings,
                segments: r.proposal.segments,
                structure: r.proposal.structure,
                citations: r.proposal.citations,
              }
            : undefined,
        })),
      },
      null,
      2,
    ),
    "utf8",
  );

  const ok = rows.filter((r) => r.proposal).length;
  const z4ok = rows.filter((r) => r.checks?.z4VolOk).length;
  const noDrift = rows.filter((r) => r.checks?.noDrift).length;
  console.log("\n" + "=".repeat(74));
  console.log(`LOTE: ${ok}/${rows.length} generadas · Z4≥85% en ${z4ok} · sin deriva en ${noDrift}`);
  console.log(`Volcado:\n  ${mdPath}\n  ${jsonPath}`);
  console.log(`(NO se ha guardado NADA en BD.)`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
