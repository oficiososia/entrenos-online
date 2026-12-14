/**
 * claude-con-contador.ts — corre un arnés de `scripts/eval/` con el contador
 * de Claude (`claude-contador.ts`) puesto y las variables de `.env.local`
 * cargadas: al salir deja `CONTADOR_SALIDA` (def. `scripts/eval/_claude-contador.json`)
 * con cada llamada a Anthropic (modelo, tokens, latencia, stop_reason, coste).
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-con-contador.ts scripts/eval/swim-pro-bucle.ts --vuelta=6
 */

import "./shims/server-only-stub.cjs";

process.loadEnvFile("C:/Users/migue/Desktop/entrenos-online/.env.local");

import path from "node:path";
import { pathToFileURL } from "node:url";

import { gastoTotal, guardarLlamadas, instalarContador, LLAMADAS } from "./claude-contador";

instalarContador();

const SALIDA = process.env.CONTADOR_SALIDA ?? "scripts/eval/_claude-contador.json";
let guardado = false;
const guardar = () => {
  if (guardado) return;
  guardado = true;
  guardarLlamadas(SALIDA, { arnes: process.argv[2] });
  console.log(`\n[contador] ${LLAMADAS.length} llamadas a Claude · $${gastoTotal().toFixed(4)} → ${SALIDA}`);
};
process.on("exit", guardar);

const objetivo = process.argv[2];
if (!objetivo) throw new Error("Falta el arnés a correr");
// El arnés lee sus opciones de process.argv: se le quita este script de en medio.
process.argv.splice(1, 1);
void import(pathToFileURL(path.resolve(objetivo)).href);
