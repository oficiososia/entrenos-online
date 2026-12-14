/**
 * claude-banco-progresion.ts — EL BANCO v2 DE LA PROGRESIÓN con Claude de
 * verdad (14-dic-2026), en dos pasos:
 *
 *   responder  Por cada caso de PRUEBA, el `prompt-K-hibrido.md` (lo que manda
 *              «Revisar con IA» en producción: el prompt + la propuesta del
 *              código) por `pedirRevisionDeLaSemana` (tarea
 *              `week_progression_review`, Opus 5.5 `low`, tope 90 s) →
 *              `respuestas-claude.json` ({casos:{K:[…]}}) + latencias.
 *   juzgar     Cada `par-K.json` de `pares` (duelo ciego A/B, lo genera
 *              `progresion-semana-bucle.ts pares`) a un JUEZ de Claude
 *              (Opus 5.5, `medium`, el de `modeloPorId`) que contesta como los jueces de las rondas
 *              3-4: {caso, A, B, prefiere, porque}. Se cuenta con
 *              `_bucle/ronda3/contar-prueba.js`.
 *
 * No escribe en la base (lee ficheros del banco). `recordAiUsage` sin usuario.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-banco-progresion.ts responder --dir <prueba>
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-banco-progresion.ts juzgar --dir <prueba> --pares pares-claude --salida veredicto-claude-1.json
 */

import "./shims/server-only-stub.cjs";

process.loadEnvFile("C:/Users/migue/Desktop/entrenos-online/.env.local");

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { generateObjectGuarded, generateTextGuarded } from "@/lib/ai/generate-object-guarded";
import { modeloPorId } from "@/lib/ai/model-config";
import { z } from "zod";

import { esperarApuntes, etiquetar, gastoTotal, guardarLlamadas, instalarContador, LLAMADAS, percentil } from "./claude-contador";

instalarContador();

const args = process.argv.slice(2);
const sub = args[0];
const opt = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const DIR = opt("dir") ?? "C:/Users/migue/Desktop/entrenos-online/scripts/eval/_bucle/progresion-v2/prueba";
const TOPE = Number(opt("tope") ?? "6");
/**
 * A/B de modelo (mejoras IA, 14-dic): `--modelo claude-sonnet-5-5 --esfuerzo medium`
 * cambia el modelo de la revisión SOLO en esta llamada (mismo prompt, mismo tope de
 * salida y de tiempo); sin `--modelo`, el de producción. `--salida-respuestas`.
 */
const MODELO = opt("modelo");
const ESFUERZO = (opt("esfuerzo") ?? "medium") as "low" | "medium" | "high";

async function responder() {
  const { pedirRevisionDeLaSemana, SALIDA_MAXIMA_DE_LA_REVISION } = await import("@/lib/ai/progresion-semana-modelo");
  const llamar = MODELO
    ? (prompt: string, { timeoutMs }: { timeoutMs: number }) =>
        generateTextGuarded({ model: modeloPorId(MODELO), prompt }, { timeoutMs, maxRetries: 0, effort: ESFUERZO, maxOutputTokens: SALIDA_MAXIMA_DE_LA_REVISION })
    : undefined;
  const ks = readdirSync(DIR)
    .map((f) => /^prompt-(\d+)-hibrido\.md$/.exec(f)?.[1])
    .filter((x): x is string => !!x)
    .map(Number)
    .sort((a, b) => a - b);
  const casos: Record<string, unknown[]> = {};
  const filas: Array<{ caso: number; ok: boolean; ms: number; causa?: string; sesiones?: number; coste?: number | null }> = [];
  for (const k of ks) {
    if (gastoTotal() > TOPE) {
      console.log(`tope ${TOPE} $ alcanzado`);
      break;
    }
    etiquetar(`progresion-${k}`);
    const prompt = readFileSync(path.join(DIR, `prompt-${k}-hibrido.md`), "utf8");
    const t0 = Date.now();
    const r = await pedirRevisionDeLaSemana(prompt, llamar ? { llamar, registrar: async () => null } : {});
    const ms = Date.now() - t0;
    await esperarApuntes();
    if (r.ok) {
      casos[String(k)] = r.sesiones;
      filas.push({ caso: k, ok: true, ms, sesiones: r.sesiones.length, coste: r.coste?.costUsd ?? null });
    } else {
      filas.push({ caso: k, ok: false, ms, causa: r.causa });
    }
    console.log(`caso ${k}: ${r.ok ? `${r.sesiones.length} sesiones` : `FALLO ${r.causa}`} · ${ms} ms · $${(r.coste?.costUsd ?? 0).toFixed(4)} · gasto ${gastoTotal().toFixed(2)}`);
  }
  const fichero = opt("salida-respuestas") ?? "respuestas-claude.json";
  writeFileSync(path.join(DIR, fichero), JSON.stringify({ variante: MODELO ? `${MODELO}-${ESFUERZO}-hibrido` : "claude-opus-5-5-low-hibrido", casos }, null, 2));
  const ms = filas.map((f) => f.ms);
  const resumen = { n: filas.length, ok: filas.filter((f) => f.ok).length, p50: percentil(ms, 50), p95: percentil(ms, 95), max: Math.max(...ms), gasto: gastoTotal() };
  console.log(resumen);
  guardarLlamadas(`scripts/eval/_claude-banco-progresion-${fichero}`, { filas, resumen });
}

const veredictoSchema = z.object({
  A: z.number().int().min(0).max(10),
  B: z.number().int().min(0).max(10),
  prefiere: z.enum(["A", "B", "empate"]),
  porque: z.string(),
});

async function juzgar() {
  const pares = opt("pares") ?? "pares-claude";
  const salida = opt("salida") ?? "veredicto-claude-1.json";
  const juez = opt("juez") ?? "claude-opus-5-5";
  const dirPares = path.join(DIR, pares);
  const ficheros = readdirSync(dirPares)
    .filter((f) => /^par-\d+\.json$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  const out: Array<{ caso: number } & z.infer<typeof veredictoSchema>> = [];
  const destino = path.join(path.dirname(DIR), "..", "ronda3", salida);
  for (const f of ficheros) {
    if (gastoTotal() > TOPE) {
      console.log(`tope ${TOPE} $ alcanzado`);
      break;
    }
    const par = JSON.parse(readFileSync(path.join(dirPares, f), "utf8")) as { caso: number; instrucciones: string } & Record<string, unknown>;
    etiquetar(`juez-${par.caso}`);
    const { instrucciones, ...resto } = par;
    const r = await generateObjectGuarded(
      {
        model: modeloPorId(juez),
        schema: veredictoSchema,
        system:
          "Eres el juez ciego de un banco de pruebas: un entrenador de triatlón de élite que conoce la doctrina que se te da. " +
          "No sabes quién escribió cada propuesta. Sé concreto: cita las sesiones que deciden tu preferencia.",
        prompt: `${instrucciones}\n\nEL CASO (JSON):\n${JSON.stringify(resto)}\n\nDevuelve tu nota 0-10 para A y para B ("¿lo aceptaría él?"), cuál prefieres (A, B o empate) y por qué en 1-3 frases.`,
      },
      { timeoutMs: 180_000 },
    );
    await esperarApuntes();
    out.push({ caso: par.caso, ...r.object });
    console.log(`caso ${par.caso}: A ${r.object.A} · B ${r.object.B} · ${r.object.prefiere} · gasto ${gastoTotal().toFixed(2)}`);
    writeFileSync(destino, JSON.stringify(out, null, 2));
  }
  console.log(`→ ${destino}`);
  guardarLlamadas(`scripts/eval/_claude-banco-progresion-${salida}`, { veredictos: out });
}

const run = sub === "responder" ? responder : sub === "juzgar" ? juzgar : null;
if (!run || !existsSync(DIR)) {
  console.error("Uso: claude-banco-progresion.ts responder|juzgar [--dir d] [--pares p] [--salida s] [--tope 6]");
  process.exit(1);
}
run()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
void LLAMADAS;
