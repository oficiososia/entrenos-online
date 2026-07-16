/**
 * smoke-models.ts — Verifica que los IDs de modelo nuevos EXISTEN y responden
 * en la cuenta (1 token c/u), ANTES de gastar en generaciones completas del A/B.
 * Un ID mal escrito o no habilitado revienta aquí, barato, no en mitad del A/B.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/smoke-models.ts
 */
import "dotenv/config";
import { generateText } from "ai";
import { openai } from "@ai-sdk/openai";

const IDS = (process.env.SMOKE_IDS ?? "gpt-5,gpt-5.6-sol,gpt-5.6-terra,gpt-5.6-luna,gpt-5.5")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

async function main() {
  console.log(`Smoke-test de ${IDS.length} modelos (prompt de 1 token)…\n`);
  for (const id of IDS) {
    const t0 = Date.now();
    try {
      const { text } = await generateText({ model: openai(id), prompt: "Reply with exactly: OK" });
      console.log(`  ✓ ${id.padEnd(16)} → "${text.trim().slice(0, 24)}"  (${Date.now() - t0}ms)`);
    } catch (e) {
      console.log(`  ✗ ${id.padEnd(16)} → ${(e as Error).message.slice(0, 140)}`);
    }
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
