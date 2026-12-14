/**
 * claude-copilot-rejuicio-doctrina.ts — DIAGNÓSTICO (mejoras IA, 14-dic-2026):
 * re-juzga las MISMAS 12 familias de Claude de `_claude-copilot-calidad.json`
 * con el mismo juez (Opus 5.5) y la misma rúbrica, MÁS la doctrina de escalado
 * que el prompt del agente da como obligatoria (escalonado con mesetas, solo dos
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

// La misma rúbrica de `claude-copilot-calidad.ts` …
const SISTEMA_JUEZ =
  "Eres un fisiólogo del ejercicio y entrenador experto de triatlón. Evalúas la " +
  "CALIDAD de una familia de 10 niveles de un entreno propuesta por una IA. " +
  "Puntúa 1-5 (5=excelente): n10_domain_quality (¿el nivel 10 es un entreno " +
  "sensato y correcto para esa zona/objetivo/disciplina?), progression_coherence " +
  "(¿los 10 niveles forman una progresión clara fácil→difícil, sin inversiones?), " +
  "realism (¿volúmenes y recuperaciones realistas, sin disparates?), " +
  "parallel_structure (¿es el MISMO entreno escalado, misma naturaleza en todos " +
  "los niveles?). Lista problemas concretos en issues. verdict: good (≥4 medio), " +
  "acceptable (3), poor (<3 o errores graves). Sé estricto y específico." +
  // … más la doctrina que el agente tiene como obligatoria (lib/ai/library-agent-prompt.ts).
  "\n\nDOCTRINA DEL ENTRENADOR (obligatoria; júzgala como correcta, no como defecto): los 10 niveles " +
  "son unos POCOS escalones repetidos; dos o tres niveles consecutivos llevan el MISMO entreno " +
  "(p. ej. N1=N2=N3 · N4=N5 · N6=N7=N8 · N9=N10). Para bajar un escalón solo hay dos mecánicas: quitar " +
  "una repetición entera o bajar los metros de la serie en proporción. El recupero, la zona y el " +
  "material NO son diales de escalado. No penalices las mesetas ni el recupero fijo; sí todo lo demás.";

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
