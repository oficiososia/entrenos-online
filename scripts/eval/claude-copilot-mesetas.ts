/**
 * claude-copilot-mesetas.ts — el banco del copiloto (12 familias de 10 niveles)
 * para medir el cambio de las mesetas por objetivo (17-dic-2026).
 *
 *   FASE=antes   PASADA=1|2  diseña con el prompt de HOY y juzga con la rúbrica VIEJA
 *   FASE=despues PASADA=1|2  diseña con el prompt de HOY y juzga con la rúbrica NUEVA
 *   FASE=cruce   PASADA=1|2  re-juzga las familias de `antes-N` con la rúbrica NUEVA
 *                             (separa el efecto del juez del efecto del prompt)
 *
 * «antes» se corre ANTES de cambiar el prompt; «despues», con el prompt nuevo.
 * Mismo juez (Opus 5.5), mismos 12 escenarios que `claude-copilot-calidad.ts`.
 * Por familia apunta además sus escalones contra lo medido para su objetivo
 * (`escalonesDeLaColumna`). No toca la base.
 *
 *   FASE=antes PASADA=1 npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-copilot-mesetas.ts
 */

import "./shims/server-only-stub.cjs";

process.loadEnvFile("C:/Users/migue/Desktop/entrenos-online/.env.local");

import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";

import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { LIBRARY_AGENT_SYSTEM_PROMPT } from "@/lib/ai/library-agent-prompt";
import { modelFor, modeloPorId } from "@/lib/ai/model-config";
import { escalonesDeLaColumna } from "@/lib/library/mesetas-por-objetivo";

import { DOCTRINA_JUEZ, DOCTRINA_JUEZ_VIEJA, SISTEMA_JUEZ_BASE } from "./claude-copilot-rubrica";
import { esperarApuntes, etiquetar, gastoTotal, instalarContador } from "./claude-contador";

instalarContador();

const FASE = process.env.FASE as "antes" | "despues" | "cruce";
const PASADA = Number(process.env.PASADA ?? "1");
const TOPE = Number(process.env.TOPE ?? "1.5");
if (!["antes", "despues", "cruce"].includes(FASE)) throw new Error("FASE=antes|despues|cruce");

const SCENARIOS = [
  { id: "run-z6-dev", discipline: "carrera", zone: "Z6", request: "Crea un entreno para desarrollo de Z6 de carrera, para todos los niveles." },
  { id: "swim-z4-thr", discipline: "natacion", zone: "Z4", request: "Diséñame un bloque de Z4 de natación, desarrollo de umbral, para todos los niveles." },
  { id: "bike-z2-base", discipline: "ciclismo", zone: "Z2", request: "Crea un entreno de Z2 de ciclismo, base aeróbica, para todos los niveles." },
  { id: "run-z5-vo2", discipline: "carrera", zone: "Z5", request: "Quiero un bloque de Z5 de carrera, VO2max, para todos los niveles." },
  { id: "swim-z1-tech", discipline: "natacion", zone: "Z1", request: "Crea un entreno de Z1 de natación, técnica suave, para todos los niveles." },
  { id: "bike-z4-thr", discipline: "ciclismo", zone: "Z4", request: "Diséñame un bloque de Z4 de ciclismo para umbral, para todos los niveles." },
  { id: "run-z3-tempo", discipline: "carrera", zone: "Z3", request: "Crea un entreno de Z3 de carrera, tempo, para todos los niveles." },
  { id: "swim-z5-vo2", discipline: "natacion", zone: "Z5", request: "Bloque de Z5 de natación, VO2, para todos los niveles." },
  { id: "bike-z6-an", discipline: "ciclismo", zone: "Z6", request: "Entreno de Z6 de ciclismo, capacidad anaeróbica, para todos los niveles." },
  { id: "run-z1-easy", discipline: "carrera", zone: "Z1", request: "Crea un rodaje suave Z1 de carrera para todos los niveles." },
  { id: "swim-z3-aer", discipline: "natacion", zone: "Z3", request: "Bloque aeróbico Z3 de natación, para todos los niveles." },
  { id: "bike-z5-vo2", discipline: "ciclismo", zone: "Z5", request: "Entreno Z5 de ciclismo, VO2max, para todos los niveles." },
] as const;
type Scenario = (typeof SCENARIOS)[number];

const familySchema = z.object({
  name: z.string(),
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string(),
  objective_code: z.string(),
  levels: z.array(z.object({ level_n: z.number().int(), peldanos: z.array(z.string()) })),
});
type Family = z.infer<typeof familySchema>;

const judgeSchema = z.object({
  n10_domain_quality: z.number().int(),
  progression_coherence: z.number().int(),
  realism: z.number().int(),
  parallel_structure: z.number().int(),
  issues: z.array(z.string()),
  verdict: z.enum(["good", "acceptable", "poor"]),
});
type Judgement = z.infer<typeof judgeSchema>;
const media = (j: Judgement) => (j.n10_domain_quality + j.progression_coherence + j.realism + j.parallel_structure) / 4;

const sistemaJuez = SISTEMA_JUEZ_BASE + (FASE === "antes" ? DOCTRINA_JUEZ_VIEJA : DOCTRINA_JUEZ);

async function juzgar(s: Scenario, fam: Family): Promise<Judgement> {
  etiquetar(`juez-${FASE}-${PASADA}-${s.id}`);
  const niveles = [...fam.levels]
    .sort((a, b) => a.level_n - b.level_n)
    .map((l) => `N${l.level_n}: ${l.peldanos.join(" | ")}`)
    .join("\n");
  const r = await generateObjectGuarded(
    {
      model: modeloPorId("claude-opus-5-5"),
      schema: judgeSchema,
      system: sistemaJuez,
      prompt:
        `Petición del coach: "${s.request}"\nZona esperada: ${s.zone} · Disciplina: ${s.discipline} · ` +
        `Objetivo propuesto: ${fam.objective_code}\n\nNiveles propuestos:\n${niveles}\n\nEvalúa.`,
    },
    { timeoutMs: 120_000 },
  );
  return r.object;
}

async function disenar(s: Scenario): Promise<Family> {
  etiquetar(`diseno-${FASE}-${PASADA}-${s.id}`);
  const r = await generateObjectGuarded(
    {
      model: modelFor("chat"),
      schema: familySchema,
      system: LIBRARY_AGENT_SYSTEM_PROMPT,
      prompt:
        s.request +
        "\n\nDiseña los 10 niveles (N1 el más fácil → N10 el más difícil) como progresión coherente del MISMO entreno.",
    },
    { timeoutMs: 120_000 },
  );
  return r.object;
}

async function main() {
  const previas: Record<string, Family> = {};
  if (FASE === "cruce") {
    const a = JSON.parse(readFileSync(`scripts/eval/_claude-copilot-mesetas-antes-${PASADA}.json`, "utf8")) as {
      filas: Array<{ id: string; familia: Family }>;
    };
    for (const f of a.filas) previas[f.id] = f.familia;
  }
  const filas = [];
  for (const s of SCENARIOS) {
    if (gastoTotal() > TOPE) {
      console.log(`tope ${TOPE} $`);
      break;
    }
    let fam: Family | undefined = previas[s.id];
    if (FASE !== "cruce") fam = await disenar(s);
    if (!fam) continue;
    const j = await juzgar(s, fam);
    await esperarApuntes();
    const esc = escalonesDeLaColumna(
      fam.levels.map((l) => ({ level_n: l.level_n, text: l.peldanos.join(" | ") })),
      fam.objective_code,
    );
    filas.push({ id: s.id, familia: fam, juez: j, media: media(j), escalones: esc });
    console.log(
      `${s.id.padEnd(13)} ${media(j).toFixed(2)} (${j.verdict}) · ${fam.objective_code} · ${esc.escalones} esc ${esc.forma}` +
        (esc.esperado ? ` · medido ${esc.esperado.escalones}` : "") +
        ` · gasto ${gastoTotal().toFixed(3)}`,
    );
  }
  const m = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
  const resumen = {
    fase: FASE,
    pasada: PASADA,
    n: filas.length,
    media: m(filas.map((f) => f.media)),
    poor: filas.filter((f) => f.juez.verdict === "poor").length,
    good: filas.filter((f) => f.juez.verdict === "good").length,
    conMedida: filas.filter((f) => f.escalones.esperado).length,
    cuadranConLoMedido: filas.filter((f) => f.escalones.cuadraConLoMedido).length,
    tresIgualesSeguidos: filas.filter((f) => /N\d+=N\d+=N\d+/.test(f.escalones.forma)).length,
    gasto: gastoTotal(),
  };
  console.log(resumen);
  writeFileSync(`scripts/eval/_claude-copilot-mesetas-${FASE}-${PASADA}.json`, JSON.stringify({ resumen, filas }, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
