/**
 * Batería de eval de los GENERADORES IA del catálogo (columna #5 + escalera de
 * peldaños), midiendo la calidad CONTRA los datos reales del coach (ground truth).
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/library-generators.ts
 *
 * Para cada caso: genera a ciegas (solo se da el ancla), corre hard-checks
 * deterministas (parse/zona/volumen/monotonía) y un LLM-judge que compara lo
 * generado con la versión REAL del coach. Env: EVAL_N (casos por generador, def 20).
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import {
  generateColumnProposal,
  generateLadderProposal,
} from "@/lib/ai/catalog-generators";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { isValidStructure } from "@/lib/workouts/structure";

/* ─── Setup ──────────────────────────────────────────────────────────────── */

function buildClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}

const N_PER_GEN = process.env.EVAL_N ? Number(process.env.EVAL_N) : 20;

/* ─── Helpers de medida ──────────────────────────────────────────────────── */

/** Carga de un entreno: metros si los hay, si no segundos. null si no parsea. */
function loadOf(text: string, disc: DisciplineCode): number | null {
  const r = parseWorkoutDescription(text, disc);
  if (!r.structure || !isValidStructure(r.structure)) return null;
  const s = summarizeWorkload(r.structure);
  if (s.total_distance_m > 0) return s.total_distance_m;
  if (s.total_duration_s > 0) return s.total_duration_s;
  return null;
}

function parseStatus(text: string, disc: DisciplineCode): "parsed" | "partial" | "unparsed" {
  return parseWorkoutDescription(text, disc).status;
}

/** Nº de intervalos (proxy de fragmentación) de un entreno parseado. */
function fragmentationOf(text: string, disc: DisciplineCode): number | null {
  const r = parseWorkoutDescription(text, disc);
  if (!r.structure) return null;
  let count = 0;
  const walk = (steps: { type: string; reps?: number; children?: unknown[] }[]) => {
    for (const st of steps) {
      if (st.type === "interval") count += 1;
      if (st.type === "repeat" && Array.isArray(st.children)) {
        count += (st.reps ?? 1) * 0; // no expandimos; contamos intervalos distintos
        walk(st.children as never);
      }
    }
  };
  walk(r.structure.steps as never);
  return count;
}

function zoneOk(text: string, zone: string): boolean {
  const n = zone.replace(/\D/g, "");
  return new RegExp(`z\\s*${n}\\b`, "i").test(text);
}

const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/* ─── LLM judge ──────────────────────────────────────────────────────────── */

const JudgeDim = z.object({ score: z.number().min(1).max(10), comentario: z.string() });
const JudgeSchema = z.object({
  fidelidad_estilo: JudgeDim,
  volumen: JudgeDim,
  progresion: JudgeDim,
  usabilidad: JudgeDim,
  overall: z.number().min(1).max(10),
  que_pulir: z.string(),
});
type Judge = z.infer<typeof JudgeSchema>;

const JUDGE_SYSTEM = `Eres un entrenador de triatlón experto. Vas a comparar una versión GENERADA POR IA de una celda del catálogo con la versión REAL del coach (referencia de oro). Evalúa qué tan cerca está la IA del coach.

Dimensiones (1-10):
- fidelidad_estilo: ¿imita el estilo/notación/estructura del coach?
- volumen: ¿mantiene el volumen objetivo coherente (en columna: crece con el nivel; en escalera: ~constante entre peldaños)?
- progresion: ¿la progresión es correcta (columna: N1<...<N10; escalera: fraccionado→continuo)?
- usabilidad: ¿son entrenos ejecutables y razonables tal cual?
Sé estricto. En que_pulir, di exactamente qué cambiar en el prompt para acercarlo al coach. JSON estricto.`;

async function judge(kind: "columna" | "escalera", contextMd: string): Promise<Judge | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    const { object } = await generateObject({
      model: openai("gpt-5-mini"),
      schema: JudgeSchema,
      system: JUDGE_SYSTEM,
      prompt: `Tipo: ${kind}\n\n${contextMd}`,
      abortSignal: controller.signal,
    });
    return object;
  } catch (e) {
    console.warn("  [judge] fallo:", e instanceof Error ? e.message : String(e));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ─── Carga de datos (ground truth) ──────────────────────────────────────── */

interface BlockRow {
  disc: DisciplineCode;
  zone: string;
  obj: string;
  level: number;
  workouts: Array<{ idx: number; text: string }>;
}

async function loadBlocks(sb: SupabaseClient): Promise<BlockRow[]> {
  const out: BlockRow[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await sb
      .from("workout_blocks")
      .select(
        "disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n), workouts(description, variation_index)",
      )
      .range(from, from + page - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const r of data as any[]) {
      const disc = (Array.isArray(r.disciplines) ? r.disciplines[0] : r.disciplines)?.code;
      const zone = (Array.isArray(r.zones) ? r.zones[0] : r.zones)?.code;
      const obj = (Array.isArray(r.objectives) ? r.objectives[0] : r.objectives)?.code;
      const level = (Array.isArray(r.athlete_levels) ? r.athlete_levels[0] : r.athlete_levels)?.n;
      const workouts = (Array.isArray(r.workouts) ? r.workouts : [])
        .map((w: { description: string | null; variation_index: number }) => ({
          idx: w.variation_index,
          text: w.description?.trim() ?? "",
        }))
        .filter((w: { text: string }) => w.text.length >= 3)
        .sort((a: { idx: number }, b: { idx: number }) => a.idx - b.idx);
      if (disc && zone && obj && level) out.push({ disc, zone, obj, level, workouts });
    }
    if (data.length < page) break;
  }
  return out;
}

function spread<T>(items: T[], n: number, key: (t: T) => string): T[] {
  // Reparte n elementos lo más uniformemente posible por 'key' (disciplina).
  const byKey = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k)!.push(it);
  }
  const keys = [...byKey.keys()];
  const out: T[] = [];
  let i = 0;
  while (out.length < n && keys.some((k) => byKey.get(k)!.length > 0)) {
    const bucket = byKey.get(keys[i % keys.length])!;
    if (bucket.length) out.push(bucket.shift()!);
    i++;
  }
  return out;
}

/* ─── Eval COLUMNA (#5) ──────────────────────────────────────────────────── */

async function evalColumn(sb: SupabaseClient, blocks: BlockRow[], modelId: string) {
  // Agrupar por (disc,zone,obj) → mapa nivel → desc base (variation_index menor).
  const cols = new Map<string, { disc: DisciplineCode; zone: string; obj: string; byLevel: Map<number, string> }>();
  for (const b of blocks) {
    const base = b.workouts[0]?.text;
    if (!base) continue;
    const k = `${b.disc}|${b.zone}|${b.obj}`;
    if (!cols.has(k)) cols.set(k, { disc: b.disc, zone: b.zone, obj: b.obj, byLevel: new Map() });
    cols.get(k)!.byLevel.set(b.level, base);
  }
  // Columnas con N10 + al menos 6 niveles.
  const candidates = [...cols.values()].filter((c) => c.byLevel.has(10) && c.byLevel.size >= 6);
  const sample = spread(candidates, N_PER_GEN, (c) => c.disc);

  console.log(`\n══════ EVAL COLUMNA (#5) — ${sample.length} casos ══════`);
  const judges: Judge[] = [];
  const hard = { parse: [] as number[], zone: [] as number[], volErr: [] as number[], monot: [] as number[] };

  for (const c of sample) {
    const maxText = c.byLevel.get(10)!;
    let gen;
    try {
      gen = await generateColumnProposal(
        sb,
        {
          discipline_code: c.disc,
          zone_code: c.zone,
          objective_code: c.obj,
          max_text: maxText,
        },
        { modelId, timeoutMs: 150_000 },
      );
    } catch (e) {
      console.warn(`  ${c.disc} ${c.zone} ${c.obj}: generación falló`, e instanceof Error ? e.message : e);
      continue;
    }

    // Hard checks
    const genByLevel = new Map(gen.levels.map((l) => [l.level_n, l.text]));
    const realLoad10 = loadOf(maxText, c.disc);
    let parseOk = 0, zoneHits = 0, n = 0;
    const volErrs: number[] = [];
    const volsAsc: number[] = [];
    for (let lvl = 1; lvl <= 9; lvl++) {
      const g = genByLevel.get(lvl);
      if (!g) continue;
      n++;
      if (parseStatus(g, c.disc) !== "unparsed") parseOk++;
      if (zoneOk(g, c.zone)) zoneHits++;
      const gl = loadOf(g, c.disc);
      const rl = c.byLevel.has(lvl) ? loadOf(c.byLevel.get(lvl)!, c.disc) : null;
      if (gl != null) volsAsc.push(gl);
      if (gl != null && rl != null && rl > 0) volErrs.push(Math.abs(gl - rl) / rl);
    }
    if (realLoad10 != null) volsAsc.push(realLoad10);
    const monot = volsAsc.length > 1 ? (isNonDecreasing(volsAsc) ? 1 : 0) : 1;
    hard.parse.push(n ? parseOk / n : 0);
    hard.zone.push(n ? zoneHits / n : 0);
    if (volErrs.length) hard.volErr.push(mean(volErrs));
    hard.monot.push(monot);

    // Judge
    const ctx =
      `Disciplina ${c.disc}, Zona ${c.zone}, Objetivo ${c.obj}.\n` +
      `N10 (dado): ${maxText}\n\n` +
      `## REAL del coach (N1..N9)\n` +
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `N${l}: ${c.byLevel.get(l) ?? "(vacío)"}`).join("\n") +
      `\n\n## GENERADO por IA (N1..N9)\n` +
      gen.levels.map((l) => `N${l.level_n}: ${l.text}`).join("\n");
    const j = await judge("columna", ctx);
    if (j) {
      judges.push(j);
      console.log(`  ${c.disc} ${c.zone} ${c.obj}: overall ${j.overall} | parse ${round((n ? parseOk / n : 0) * 100, 0)}% zona ${round((n ? zoneHits / n : 0) * 100, 0)}%`);
    }
  }
  return { judges, hard };
}

/* ─── Eval ESCALERA (peldaños) ───────────────────────────────────────────── */

async function evalLadder(sb: SupabaseClient, blocks: BlockRow[], modelId: string) {
  const candidates = blocks.filter((b) => b.workouts.length >= 8);
  const sample = spread(candidates, N_PER_GEN, (b) => b.disc);

  console.log(`\n══════ EVAL ESCALERA (peldaños) — ${sample.length} casos ══════`);
  const judges: Judge[] = [];
  const hard = { parse: [] as number[], zone: [] as number[], volCv: [] as number[], frag: [] as number[] };

  for (const b of sample) {
    const targetText = b.workouts[0].text; // peldaño 1 (fraccionado) como referencia
    let gen;
    try {
      gen = await generateLadderProposal(
        sb,
        {
          discipline_code: b.disc,
          zone_code: b.zone,
          objective_code: b.obj,
          level_n: b.level,
          target_text: targetText,
        },
        { modelId, timeoutMs: 150_000 },
      );
    } catch (e) {
      console.warn(`  ${b.disc} ${b.zone} ${b.obj} N${b.level}: generación falló`, e instanceof Error ? e.message : e);
      continue;
    }

    let parseOk = 0, zoneHits = 0;
    const vols: number[] = [];
    const frags: number[] = [];
    for (const p of gen.peldanos) {
      if (parseStatus(p.text, b.disc) !== "unparsed") parseOk++;
      if (zoneOk(p.text, b.zone)) zoneHits++;
      const v = loadOf(p.text, b.disc);
      if (v != null) vols.push(v);
      const f = fragmentationOf(p.text, b.disc);
      if (f != null) frags.push(f);
    }
    const n = gen.peldanos.length || 1;
    hard.parse.push(parseOk / n);
    hard.zone.push(zoneHits / n);
    // CV del volumen (debe ser bajo: mismo volumen entre peldaños)
    if (vols.length > 1) {
      const m = mean(vols);
      const sd = Math.sqrt(mean(vols.map((v) => (v - m) ** 2)));
      hard.volCv.push(m > 0 ? sd / m : 0);
    }
    // Fragmentación: peldaño 1 debe estar más fraccionado que el último
    if (frags.length > 1) hard.frag.push(frags[0] >= frags[frags.length - 1] ? 1 : 0);

    const ctx =
      `Disciplina ${b.disc}, Zona ${b.zone}, Objetivo ${b.obj}, Nivel N${b.level}.\n` +
      `Referencia (peldaño 1): ${targetText}\n\n` +
      `## REAL del coach (peldaños)\n` +
      b.workouts.map((w) => `P${w.idx}: ${w.text}`).join("\n") +
      `\n\n## GENERADO por IA (peldaños)\n` +
      gen.peldanos.map((p) => `P${p.peldano}: ${p.text}`).join("\n");
    const j = await judge("escalera", ctx);
    if (j) {
      judges.push(j);
      console.log(`  ${b.disc} ${b.zone} ${b.obj} N${b.level}: overall ${j.overall} | parse ${round((parseOk / n) * 100, 0)}%`);
    }
  }
  return { judges, hard };
}

function isNonDecreasing(xs: number[]): boolean {
  for (let i = 1; i < xs.length; i++) if (xs[i] < xs[i - 1] * 0.9) return false; // 10% de tolerancia
  return true;
}

/* ─── Informe ────────────────────────────────────────────────────────────── */

function dimAvg(judges: Judge[], dim: "fidelidad_estilo" | "volumen" | "progresion" | "usabilidad") {
  return round(mean(judges.map((j) => j[dim].score)));
}

function report(name: string, r: { judges: Judge[]; hard: Record<string, number[]> }) {
  console.log(`\n──────── RESUMEN ${name} ────────`);
  const j = r.judges;
  if (j.length) {
    console.log(`LLM-judge (n=${j.length}):`);
    console.log(`  overall          ${round(mean(j.map((x) => x.overall)))}/10`);
    console.log(`  fidelidad_estilo ${dimAvg(j, "fidelidad_estilo")}/10`);
    console.log(`  volumen          ${dimAvg(j, "volumen")}/10`);
    console.log(`  progresion       ${dimAvg(j, "progresion")}/10`);
    console.log(`  usabilidad       ${dimAvg(j, "usabilidad")}/10`);
  } else {
    console.log("LLM-judge: sin resultados");
  }
  const pct = (xs: number[]) => (xs.length ? `${round(mean(xs) * 100, 0)}%` : "—");
  console.log("Hard-checks (deterministas):");
  console.log(`  parse_rate   ${pct(r.hard.parse)}`);
  console.log(`  zona_ok      ${pct(r.hard.zone)}`);
  if (r.hard.volErr) console.log(`  vol_error_medio ${r.hard.volErr.length ? round(mean(r.hard.volErr) * 100, 0) + "%" : "—"} (vs real)`);
  if (r.hard.monot) console.log(`  monotonia_vol ${pct(r.hard.monot)}`);
  if (r.hard.volCv) console.log(`  vol_CV_medio ${r.hard.volCv.length ? round(mean(r.hard.volCv) * 100, 0) + "%" : "—"} (bajo = volumen consistente)`);
  if (r.hard.frag) console.log(`  frag_decreciente ${pct(r.hard.frag)}`);
  // Top "qué pulir"
  const pulir = j.map((x) => x.que_pulir).filter(Boolean).slice(0, 6);
  if (pulir.length) {
    console.log("Qué pulir (muestras):");
    for (const p of pulir) console.log(`  - ${p}`);
  }
}

/* ─── Main ───────────────────────────────────────────────────────────────── */

async function main() {
  const sb = buildClient();
  console.log("Cargando bloques (ground truth)…");
  const blocks = await loadBlocks(sb);
  console.log(`Bloques: ${blocks.length}`);

  const models = (process.env.MODELS ?? "gpt-5-mini,gpt-5")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  console.log(`Modelos a comparar: ${models.join(", ")} · EVAL_N=${N_PER_GEN}/generador`);

  for (const m of models) {
    console.log(`\n#################### MODELO: ${m} ####################`);
    const col = await evalColumn(sb, blocks, m);
    const lad = await evalLadder(sb, blocks, m);
    report(`COLUMNA (#5) · ${m}`, col);
    report(`ESCALERA (peldaños) · ${m}`, lad);
  }
  console.log("\nEval completado.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
