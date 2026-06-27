/**
 * Batería de calidad de los GENERADORES DE NATACIÓN (estilo OpenSwim):
 *   - generate_swim_session  (crear de cero, variado)
 *   - vary_swim_session      (variar preservando el main, por foco/debilidad)
 *
 * Para cada caso: genera en vivo (LLM real + Supabase real), corre HARD-CHECKS
 * deterministas (estructura/volumen/zona/main preservado/variedad/coherencia de
 * material/ataca-el-foco) y un LLM-JUDGE con rúbrica de natación. Agrega un
 * informe puntuado. No persiste nada.
 *
 *   npx dotenvx run -f .env.test -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/swim-quality-battery.ts
 *
 * Env: SWIM_EVAL_N (casos por generador, def 3).
 */

import "dotenv/config";
import { writeFileSync } from "fs";
import { resolve } from "path";

// El proyecto enruta el LLM por el Vercel AI Gateway (igual que /api/chat). Si
// solo hay AI_GATEWAY_API_KEY, apuntamos el provider OpenAI al gateway por env
// (@ai-sdk/openai respeta OPENAI_API_KEY + OPENAI_BASE_URL). No toca prod.
if (!process.env.OPENAI_API_KEY && process.env.AI_GATEWAY_API_KEY) {
  process.env.OPENAI_API_KEY = process.env.AI_GATEWAY_API_KEY;
  process.env.OPENAI_BASE_URL = "https://ai-gateway.vercel.sh/v1";
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import {
  generateSwimSession,
  generateSwimVariation,
  dominantZone,
  defaultVolumeForLevel,
  isHighIntensityZone,
  isCorrectiveInflated,
  type SwimSegmentMeta,
  type SwimSessionProposal,
  type SwimVariationProposal,
} from "@/lib/ai/swim-generator";
import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import { summarizeWorkload } from "@/lib/workouts/progression";

/* ─── Setup ──────────────────────────────────────────────────────────────── */

function buildClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}

const N = process.env.SWIM_EVAL_N ? Number(process.env.SWIM_EVAL_N) : 3;
// SWIM_INLINE_JUDGE=0 → no usar el juez gpt-5-mini interno (juzga el agente entrenador).
const INLINE_JUDGE = process.env.SWIM_INLINE_JUDGE !== "0";
const DUMP_PATH = resolve(process.cwd(), "scripts/eval/_swim-generations.json");

// Registros completos para que el agente entrenador-juez los lea y evalúe.
const genRecords: Record<string, unknown>[] = [];
const varyRecords: Record<string, unknown>[] = [];

/* ─── Helpers deterministas (conocimiento codificado) ────────────────────── */

/** Distancia (m) de los interval en una zona concreta. */
function zoneVolume(structure: WorkoutStructure, zone: string): number {
  let total = 0;
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m && s.target?.zone === zone)
        total += s.distance_m * mult;
    }
  };
  visit(structure.steps, 1);
  return total;
}

interface StructMeta {
  strokes: Set<string>;
  modes: Set<string>;
  equip: Set<string>;
}

/** Recoge estilos/modos/material de la estructura ENSAMBLADA (la verdad real). */
function collectFromStructure(structure: WorkoutStructure): StructMeta {
  const strokes = new Set<string>();
  const modes = new Set<string>();
  const equip = new Set<string>();
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval") {
        if (s.stroke) strokes.add(s.stroke);
        if (s.mode) modes.add(s.mode);
        for (const e of s.equipment ?? []) equip.add(e);
      }
    }
  };
  visit(structure.steps);
  return { strokes, modes, equip };
}

/**
 * ¿Material coherente con el modo? Sobre la estructura ensamblada. Veta los
 * "kits imposibles" que el A/B del entrenador-juez detectó (gpt-5 coló
 * palas+pull_buoy+tabla con mode:null). Reglas:
 *  - patada con material → debe llevar tabla.
 *  - brazada con material → debe llevar pull_buoy o palas (brazada+palas sin
 *    flotador es legítima; lo arreglamos antes).
 *  - combinaciones imposibles en el MISMO set: palas+snorkel, palas+tabla,
 *    pull_buoy+tabla.
 *  - NUNCA ≥3 equipos en una misma serie (no existe el kit "todo a la vez").
 *  - equipo presente con `mode` ausente/null → kit sin sentido (no sabes qué
 *    haces con ese material).
 */
function equipmentCoherent(structure: WorkoutStructure): boolean {
  let ok = true;
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval") {
        const eq = s.equipment ?? [];
        if (s.mode === "patada" && eq.length > 0 && !eq.includes("tabla")) ok = false;
        // Brazada con palas de tracción SIN flotador es legítima → solo es
        // incoherente si lleva material pero ni pull_buoy ni palas.
        if (
          s.mode === "brazada" &&
          eq.length > 0 &&
          !eq.includes("pull_buoy") &&
          !eq.includes("palas")
        )
          ok = false;
        // Combinaciones imposibles en el mismo set.
        if (eq.includes("palas") && eq.includes("snorkel")) ok = false;
        if (eq.includes("palas") && eq.includes("tabla")) ok = false;
        if (eq.includes("pull_buoy") && eq.includes("tabla")) ok = false;
        // Nunca ≥3 equipos a la vez (kit imposible).
        if (eq.length >= 3) ok = false;
        // Material presente sin modo declarado → kit sin sentido.
        if (eq.length > 0 && !s.mode) ok = false;
      }
    }
  };
  visit(structure.steps);
  return ok;
}

/**
 * ¿La variación ataca la debilidad? Evaluado sobre la estructura ENSAMBLADA
 * (no sobre los segmentos propuestos): si el trabajo correctivo no parseó y se
 * descartó, este check debe FALLAR (antes daba falso verde leyendo lo propuesto).
 */
function addressesFocus(focus: string, structure: WorkoutStructure): boolean {
  const f = focus.toLowerCase();
  const { modes, equip } = collectFromStructure(structure);
  const hasKick = modes.has("patada") || equip.has("tabla");
  const hasPull = modes.has("brazada") || equip.has("pull_buoy");
  const hasDrill = modes.has("tecnica");
  if (/(pierna|patada|batido)/.test(f)) return hasKick;
  if (/(posici|cadera|flota|hundi)/.test(f)) return hasPull || equip.has("snorkel");
  if (/(respiraci|aire)/.test(f)) return equip.has("snorkel") || hasDrill;
  if (/(brazad|agarre|codo|traccion|tracci|fuerza)/.test(f))
    return hasPull || equip.has("palas") || hasDrill;
  return hasKick || hasPull || hasDrill;
}

/**
 * Volumen (m) de la COLA continua en Z1 = la vuelta a la calma. Aplana las hojas
 * en orden y suma desde el final mientras sean Z1 (el trabajo correctivo en Z2
 * rompe la racha). Sirve para validar que el cooldown escala al pico (nit P2).
 */
function trailingCooldownVolume(structure: WorkoutStructure): number {
  const leaves: Array<{ zone: string | null; dist: number }> = [];
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m)
        leaves.push({ zone: s.target?.zone ?? null, dist: s.distance_m * mult });
    }
  };
  visit(structure.steps, 1);
  let vol = 0;
  for (let i = leaves.length - 1; i >= 0; i--) {
    if (leaves[i].zone === "Z1") vol += leaves[i].dist;
    else break;
  }
  return vol;
}

interface HardChecks {
  [k: string]: boolean;
}

function hardChecksGenerate(p: SwimSessionProposal, targetVol: number, zone: string): HardChecks {
  const total = summarizeWorkload(p.structure).total_distance_m;
  const m = collectFromStructure(p.structure);
  return {
    estructura_valida: isValidStructure(p.structure),
    volumen_en_rango: total > 0 && Math.abs(total - targetVol) / targetVol <= 0.2,
    zona_principal_presente: zoneVolume(p.structure, zone) > 0,
    variedad: m.strokes.size >= 2 || m.modes.size >= 2,
    material_coherente: equipmentCoherent(p.structure),
    sin_warnings: p.warnings.length === 0,
  };
}

function hardChecksVary(p: SwimVariationProposal, focus: string): HardChecks {
  const total = summarizeWorkload(p.structure).total_distance_m;
  const m = collectFromStructure(p.structure);
  // El main se inserta verbatim → su volumen debe estar contenido en el total.
  const mainOk = p.preserved_main.volume_m > 0 && total >= p.preserved_main.volume_m;
  // Cooldown escalado al pico: tras un main Z4+, la cola en Z1 debe ser ≥300 m;
  // en lo demás, ≥150 m. (Nit P2: cooldown escalado al pico en vary.)
  const cdMin = isHighIntensityZone(p.preserved_main.zone) ? 300 : 150;
  return {
    estructura_valida: isValidStructure(p.structure),
    main_preservado: mainOk,
    ataca_el_foco: addressesFocus(focus, p.structure),
    cooldown_escalado: trailingCooldownVolume(p.structure) >= cdMin,
    correctivo_no_inflado: !isCorrectiveInflated(total, p.preserved_main.volume_m),
    variedad: m.strokes.size >= 1 && m.modes.size >= 1,
    material_coherente: equipmentCoherent(p.structure),
    sin_warnings: p.warnings.length === 0,
  };
}

/* ─── LLM judge (rúbrica de natación) ────────────────────────────────────── */

const JudgeDim = z.object({ score: z.number().min(1).max(10), comentario: z.string() });
const JudgeSchema = z.object({
  coherencia: JudgeDim,
  progresion_intensidad: JudgeDim,
  ataca_objetivo: JudgeDim,
  variedad: JudgeDim,
  realismo: JudgeDim,
  overall: z.number().min(1).max(10),
  que_pulir: z.string(),
});
type Judge = z.infer<typeof JudgeSchema>;

const JUDGE_SYSTEM = `Eres un entrenador de natación experto. Evalúas una sesión (o variación) de natación generada por IA. Sé estricto y específico.

Dimensiones (1-10):
- coherencia: estructura lógica (calentamiento → técnica/activación → serie principal → vuelta a la calma); transiciones sensatas.
- progresion_intensidad: calentamiento/cooldown suaves (Z1-Z2), la serie principal en su zona; nada de empezar a tope ni cerrar fuerte.
- ataca_objetivo: en una sesión nueva, ¿cumple el objetivo y la zona pedidos? En una VARIACIÓN, ¿el trabajo correctivo ataca de verdad la debilidad indicada y RESPETA la serie principal sin tocarla?
- variedad: estilos/modos/material variados y con sentido; no todo crol a nado.
- realismo: ejecutable por un nadador real (send-off c/, descansos, volumen y material razonables).
En que_pulir, di EXACTAMENTE qué mejorar en el prompt o el motor. JSON estricto.`;

async function judge(contextMd: string): Promise<Judge | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    const { object } = await generateObject({
      model: openai("gpt-5-mini"),
      schema: JudgeSchema,
      system: JUDGE_SYSTEM,
      prompt: contextMd,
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

function segmentsMd(segs: SwimSegmentMeta[]): string {
  return segs
    .map((s) => {
      const meta = [s.stroke, s.mode, ...(s.equipment ?? [])].filter(Boolean).join(", ");
      return `- [${s.role}] ${s.text}${meta ? ` (${meta})` : ""}${s.note ? ` — ${s.note}` : ""}`;
    })
    .join("\n");
}

/* ─── Casos ──────────────────────────────────────────────────────────────── */

const GEN_CASES = [
  { objective_code: "desarrollo_generico", zone_code: "Z4", level_n: 5 },
  { objective_code: "desarrollo_progresion", zone_code: "Z3", level_n: 7 },
  { objective_code: "mantenimiento", zone_code: "Z2", level_n: 4 },
  { objective_code: "desarrollo_habilidad", zone_code: "Z5", level_n: 8 },
  { objective_code: "desarrollo_activar", zone_code: "Z2", level_n: 3 },
] as const;

const FOCI = [
  "arrastra las piernas",
  "mala posición del cuerpo, caderas bajas",
  "respiración descontrolada",
  "brazada poco eficiente, agarre débil",
  "poca técnica de viraje",
] as const;

/* ─── Métricas ───────────────────────────────────────────────────────────── */

const round = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function aggHard(rows: HardChecks[]): Record<string, string> {
  const keys = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) keys.add(k);
  const out: Record<string, string> = {};
  for (const k of keys) {
    const vals = rows.map((r) => r[k]).filter((v) => v !== undefined) as boolean[];
    const pass = vals.filter(Boolean).length;
    out[k] = `${pass}/${vals.length}`;
  }
  return out;
}

function aggJudge(js: Judge[]): Record<string, number> | null {
  if (js.length === 0) return null;
  return {
    coherencia: round(mean(js.map((j) => j.coherencia.score))),
    progresion_intensidad: round(mean(js.map((j) => j.progresion_intensidad.score))),
    ataca_objetivo: round(mean(js.map((j) => j.ataca_objetivo.score))),
    variedad: round(mean(js.map((j) => j.variedad.score))),
    realismo: round(mean(js.map((j) => j.realismo.score))),
    overall: round(mean(js.map((j) => j.overall))),
  };
}

/* ─── Main ───────────────────────────────────────────────────────────────── */

async function main() {
  const supabase = buildClient();
  console.log(`\n🏊 Batería de calidad de natación · N=${N} por generador\n`);

  /* === GENERATE === */
  const genHard: HardChecks[] = [];
  const genJudges: Judge[] = [];
  for (let i = 0; i < Math.min(N, GEN_CASES.length); i++) {
    const c = GEN_CASES[i];
    process.stdout.write(`generate #${i + 1} (${c.objective_code} ${c.zone_code} N${c.level_n})… `);
    try {
      const p = await generateSwimSession(supabase, { ...c, pool_length_m: 25 });
      const targetVol = defaultVolumeForLevel(c.level_n); // objetivo derivado del nivel
      const hc = hardChecksGenerate(p, targetVol, c.zone_code);
      genHard.push(hc);
      genRecords.push({
        caso: c,
        target_volume_m: targetVol,
        total_volume_m: p.total_volume_m,
        main_zone_volume_m: p.main_zone_volume_m,
        segmentos: p.segments,
        rationale: p.rationale,
        warnings: p.warnings,
        hard_checks: hc,
      });
      let j: Judge | null = null;
      if (INLINE_JUDGE) {
        j = await judge(
          `TIPO: sesión nueva\nObjetivo: ${c.objective_code} · Zona principal: ${c.zone_code} · Nivel N${c.level_n}\nVolumen total: ${p.total_volume_m} m (en ${c.zone_code}: ${p.main_zone_volume_m} m)\n\nSegmentos:\n${segmentsMd(p.segments)}\n\nRationale: ${p.rationale}`,
        );
        if (j) genJudges.push(j);
      }
      console.log(`ok${INLINE_JUDGE ? ` (overall ${j?.overall ?? "?"}/10)` : ""}`);
    } catch (e) {
      console.log(`FALLO: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /* === VARY === (entrenos reales de natación) */
  const { data: rows } = await supabase
    .from("workouts")
    .select("id, description, structure, workout_blocks!inner(disciplines!inner(code))")
    .eq("workout_blocks.disciplines.code", "natacion")
    .not("structure", "is", null)
    .limit(60);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bases = ((rows as any[] | null) ?? []).filter((r) => isValidStructure(r.structure));

  const varyHard: HardChecks[] = [];
  const varyJudges: Judge[] = [];
  for (let i = 0; i < Math.min(N, FOCI.length, bases.length); i++) {
    const base = bases[i];
    const focus = FOCI[i];
    const zone = dominantZone(base.structure as WorkoutStructure);
    process.stdout.write(`vary #${i + 1} (#${base.id} ${zone} · "${focus}")… `);
    try {
      const p = await generateSwimVariation(supabase, {
        baseStructure: base.structure as WorkoutStructure,
        baseDescription: base.description,
        focus,
        level_n: 5,
      });
      const hc = hardChecksVary(p, focus);
      varyHard.push(hc);
      varyRecords.push({
        base_workout_id: base.id,
        base_description: base.description,
        foco: focus,
        preserved_main: p.preserved_main,
        total_volume_m: p.total_volume_m,
        segmentos_correctivos: p.segments,
        rationale: p.rationale,
        warnings: p.warnings,
        hard_checks: hc,
      });
      let j: Judge | null = null;
      if (INLINE_JUDGE) {
        j = await judge(
          `TIPO: variación por foco (la serie principal NO debe cambiar)\nFoco/debilidad: ${focus}\nSerie principal preservada: ${p.preserved_main.zone} ${p.preserved_main.volume_m} m\nVolumen total tras variar: ${p.total_volume_m} m\n\nTrabajo correctivo añadido (segmentos):\n${segmentsMd(p.segments)}\n\nRationale: ${p.rationale}`,
        );
        if (j) varyJudges.push(j);
      }
      console.log(`ok${INLINE_JUDGE ? ` (overall ${j?.overall ?? "?"}/10)` : ""}`);
    } catch (e) {
      console.log(`FALLO: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /* === Volcado para el agente entrenador-juez === */
  writeFileSync(
    DUMP_PATH,
    JSON.stringify(
      { generated_at_note: "stamp fuera del script", generate: genRecords, vary: varyRecords },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`\n📄 Generaciones volcadas a: ${DUMP_PATH}`);

  /* === Informe === */
  console.log("\n" + "=".repeat(70));
  console.log("INFORME — generate_swim_session");
  console.log("=".repeat(70));
  console.log("Hard-checks:", aggHard(genHard));
  if (INLINE_JUDGE) {
    console.log("LLM-judge:", aggJudge(genJudges) ?? "sin resultados");
    if (genJudges.length) console.log("que_pulir (muestra):", genJudges[0].que_pulir);
  }

  console.log("\n" + "=".repeat(70));
  console.log("INFORME — vary_swim_session");
  console.log("=".repeat(70));
  console.log("Hard-checks:", aggHard(varyHard));
  if (INLINE_JUDGE) {
    console.log("LLM-judge:", aggJudge(varyJudges) ?? "sin resultados");
    if (varyJudges.length) console.log("que_pulir (muestra):", varyJudges[0].que_pulir);
  }

  console.log("\nLeyenda hard-checks: X/Y = casos que pasan / evaluados.\n");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
