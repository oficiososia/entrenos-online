/**
 * claude-copilot-rejuicio-doctrina.ts — DIAGNÓSTICO (mejoras IA, 14-dic-2026):
 * re-juzga las MISMAS 12 familias de Claude de `_claude-copilot-calidad.json`
 * con el mismo juez (Opus 5.5) y la misma rúbrica, MÁS la doctrina de escalado
 * que el prompt del agente da como obligatoria (escalonado con mesetas por objetivo, solo dos
 * mecánicas, el recupero no es un dial). Sirve para separar cuánto de la nota
 * baja por las mesetas que pide su doctrina y cuánto por fallos de verdad.
 * No cambia nada de la app. No toca la base.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-copilot-rejuicio-doctrina.ts
 */

import "./shims/server-only-stub.cjs";

process.loadEnvFile("C:/Users/migue/Desktop/entrenos-online/.env.local");

import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";

import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { modeloPorId } from "@/lib/ai/model-config";

import { DOCTRINA_JUEZ, SISTEMA_JUEZ_BASE } from "./claude-copilot-rubrica";
import { esperarApuntes, etiquetar, gastoTotal, instalarContador } from "./claude-contador";

instalarContador();

const judgeSchema = z.object({
  n10_domain_quality: z.number().int(),
  progression_coherence: z.number().int(),
  realism: z.number().int(),
  parallel_structure: z.number().int(),
  issues: z.array(z.string()),
  verdict: z.enum(["good", "acceptable", "poor"]),
});

// La misma rúbrica de `claude-copilot-calidad.ts` más la doctrina que el agente
// tiene como obligatoria (la de `lib/library/mesetas-por-objetivo.ts`).
const SISTEMA_JUEZ = SISTEMA_JUEZ_BASE + DOCTRINA_JUEZ;

const ESC: Record<string, { request: string; discipline: string; zone: string }> = {
  "run-z6-dev": { discipline: "carrera", zone: "Z6", request: "Crea un entreno para desarrollo de Z6 de carrera, para todos los niveles." },
  "swim-z4-thr": { discipline: "natacion", zone: "Z4", request: "Diséñame un bloque de Z4 de natación, desarrollo de umbral, para todos los niveles." },
  "bike-z2-base": { discipline: "ciclismo", zone: "Z2", request: "Crea un entreno de Z2 de ciclismo, base aeróbica, para todos los niveles." },
  "run-z5-vo2": { discipline: "carrera", zone: "Z5", request: "Quiero un bloque de Z5 de carrera, VO2max, para todos los niveles." },
  "swim-z1-tech": { discipline: "natacion", zone: "Z1", request: "Crea un entreno de Z1 de natación, técnica suave, para todos los niveles." },
  "bike-z4-thr": { discipline: "ciclismo", zone: "Z4", request: "Diséñame un bloque de Z4 de ciclismo para umbral, para todos los niveles." },
  "run-z3-tempo": { discipline: "carrera", zone: "Z3", request: "Crea un entreno de Z3 de carrera, tempo, para todos los niveles." },
  "swim-z5-vo2": { discipline: "natacion", zone: "Z5", request: "Bloque de Z5 de natación, VO2, para todos los niveles." },
  "bike-z6-an": { discipline: "ciclismo", zone: "Z6", request: "Entreno de Z6 de ciclismo, capacidad anaeróbica, para todos los niveles." },
  "run-z1-easy": { discipline: "carrera", zone: "Z1", request: "Crea un rodaje suave Z1 de carrera para todos los niveles." },
  "swim-z3-aer": { discipline: "natacion", zone: "Z3", request: "Bloque aeróbico Z3 de natación, para todos los niveles." },
  "bike-z5-vo2": { discipline: "ciclismo", zone: "Z5", request: "Entreno Z5 de ciclismo, VO2max, para todos los niveles." },
};
const media = (j: z.infer<typeof judgeSchema>) => (j.n10_domain_quality + j.progression_coherence + j.realism + j.parallel_structure) / 4;

async function main() {
  const { filas } = JSON.parse(readFileSync("scripts/eval/_claude-copilot-calidad.json", "utf8")) as {
    filas: Array<{ id: string; levels?: Array<{ level_n: number; peldanos: string[] }>; claude?: { avg: number; judge: { verdict: string } } }>;
  };
  const out = [];
  for (const f of filas) {
    if (!f.levels) continue;
    if (gastoTotal() > 1) break;
    etiquetar(`rejuicio-${f.id}`);
    const niveles = [...f.levels].sort((a, b) => a.level_n - b.level_n).map((l) => `N${l.level_n}: ${l.peldanos.join(" | ")}`).join("\n");
    const s = ESC[f.id]!;
    const r = await generateObjectGuarded(
      {
        model: modeloPorId("claude-opus-5-5"),
        schema: judgeSchema,
        system: SISTEMA_JUEZ,
        prompt: `Petición del coach: "${s.request}"\nZona esperada: ${s.zone} · Disciplina: ${s.discipline}\n\nNiveles propuestos:\n${niveles}\n\nEvalúa.`,
      },
      { timeoutMs: 120_000 },
    );
    await esperarApuntes();
    const j = r.object;
    out.push({ id: f.id, antes: f.claude?.avg, antesVeredicto: f.claude?.judge.verdict, ahora: media(j), veredicto: j.verdict, issues: j.issues });
    console.log(`${f.id.padEnd(13)} ${f.claude?.avg} (${f.claude?.judge.verdict}) → ${media(j)} (${j.verdict}) · gasto ${gastoTotal().toFixed(3)}`);
  }
  const m = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const resumen = {
    n: out.length,
    mediaSinDoctrina: m(out.map((o) => o.antes ?? 0)),
    mediaConDoctrina: m(out.map((o) => o.ahora)),
    poorSin: out.filter((o) => o.antesVeredicto === "poor").length,
    poorCon: out.filter((o) => o.veredicto === "poor").length,
    goodCon: out.filter((o) => o.veredicto === "good").length,
    gasto: gastoTotal(),
  };
  console.log(resumen);
  writeFileSync("scripts/eval/_claude-copilot-rejuicio-doctrina.json", JSON.stringify({ resumen, out }, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
