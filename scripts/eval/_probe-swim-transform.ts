/**
 * PROBE end-to-end (LLM + RAG + catálogo REALES) de las dos capacidades nuevas:
 *   1. transform_swim_workout — pegar un entreno + instrucción.
 *   2. propose_swim_warmups   — metros dichos / metros NO dichos.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_probe-swim-transform.ts
 *
 * Fichero TEMPORAL de verificación (prefijo `_`, como `_probe-trailing-rest.ts`).
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { parsePastedSwimWorkout } from "@/lib/ai/swim/paste-parse";
import { transformSwimWorkout } from "@/lib/ai/swim/transform-workout";
import { proposeSwimWarmups } from "@/lib/ai/swim/warmup-proposals";
import { stringifyStructure } from "@/lib/workouts/stringify";
import { modelFor } from "@/lib/ai/model-config";

function sb(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

const PASTED = `Calentamiento: 400 crol suave
4x50 técnica r=15"
Serie principal: 8x100 Z4 c/1'40
Vuelta a la calma: 200 espalda suave`;

const INSTRUCTION =
  "me vas a cambiar este entreno para hacerlo con pull y palas manteniendo el objetivo";

async function main() {
  const db = sb();

  /* ── 1. TRANSFORMACIÓN ───────────────────────────────────────────────── */
  console.log("=".repeat(78));
  console.log("1) transform_swim_workout");
  console.log("=".repeat(78));
  console.log("\n--- PEGADO POR EL COACH ---\n" + PASTED);
  console.log("\n--- INSTRUCCIÓN ---\n" + INSTRUCTION);

  const t0 = Date.now();
  const parsed = await parsePastedSwimWorkout(PASTED, {
    poolLengthM: 25,
    llm: { model: modelFor("workout_parse") },
  });
  console.log("\n--- LECTURA DEL PEGADO ---");
  console.log(
    JSON.stringify(
      {
        source: parsed.source,
        status: parsed.status,
        totalVolumeM: parsed.totalVolumeM,
        mainZone: parsed.mainZone,
        mainZoneVolumeM: parsed.mainZoneVolumeM,
        segments: parsed.segments,
        warnings: parsed.warnings,
      },
      null,
      2,
    ),
  );

  if (!parsed.structure) throw new Error("El pegado no se pudo leer.");

  const proposal = await transformSwimWorkout(db, {
    baseSegments: parsed.segments,
    baseStructure: parsed.structure,
    baseMainZone: parsed.mainZone,
    instruction: INSTRUCTION,
    pool_length_m: 25,
    level_n: 5,
  });

  console.log("\n--- PROPUESTA ---");
  console.log("notación: " + stringifyStructure(proposal.structure, "natacion"));
  console.log(
    JSON.stringify(
      {
        achieved: proposal.achieved,
        attempts: proposal.attempts,
        unmet: proposal.unmet,
        base_total_volume_m: proposal.base_total_volume_m,
        total_volume_m: proposal.total_volume_m,
        base_main_zone: proposal.base_main_zone,
        main_zone_volume_m: proposal.main_zone_volume_m,
        base_architecture: proposal.base_architecture,
        segments: proposal.segments,
        invariants: proposal.invariants,
        rationale: proposal.rationale,
        warnings: proposal.warnings,
        expert_review: proposal.expert_review
          ? {
              verdict: proposal.expert_review.verdict,
              overall: proposal.expert_review.overall,
              issues: proposal.expert_review.issues.map((i) => `[${i.severity}] ${i.message}`),
              summary: proposal.expert_review.summary,
            }
          : null,
      },
      null,
      2,
    ),
  );
  console.log(`\n(${Math.round((Date.now() - t0) / 1000)}s)`);

  /* ── 2a. CALENTAMIENTOS SIN METROS → PREGUNTA ────────────────────────── */
  console.log("\n" + "=".repeat(78));
  console.log("2a) propose_swim_warmups — el coach NO dijo los metros");
  console.log("=".repeat(78));
  const noMeters = await proposeSwimWarmups(db, {
    mainZone: parsed.mainZone,
    mainVolumeM: parsed.totalVolumeM,
    level_n: 5,
    pool_length_m: 25,
  });
  console.log(
    JSON.stringify(
      { status: noMeters.status, question: noMeters.question, proposals: noMeters.proposals.length },
      null,
      2,
    ),
  );

  /* ── 2b. CALENTAMIENTOS CON METROS → 3 VARIADOS ──────────────────────── */
  console.log("\n" + "=".repeat(78));
  console.log("2b) propose_swim_warmups — el coach dice 600 m");
  console.log("=".repeat(78));
  const t1 = Date.now();
  const withMeters = await proposeSwimWarmups(db, {
    meters_m: 600,
    mainZone: parsed.mainZone,
    mainVolumeM: parsed.totalVolumeM,
    level_n: 5,
    pool_length_m: 25,
    count: 3,
  });
  for (const p of withMeters.proposals) {
    console.log(`\n--- ${p.variantLabel} (${p.totalVolumeM} m) ---`);
    console.log("nombre: " + p.name);
    console.log("notación: " + p.text);
    console.log("segmentos: " + JSON.stringify(p.segments));
    console.log("por qué: " + p.rationale);
    if (p.warnings.length) console.log("avisos: " + p.warnings.join(" | "));
  }
  console.log("\nfirmas: " + JSON.stringify(withMeters.proposals.map((p) => p.signature)));
  if (withMeters.warnings.length) console.log("avisos: " + withMeters.warnings.join(" | "));
  console.log(`\n(${Math.round((Date.now() - t1) / 1000)}s)`);

  /* ── 2c. SEGUNDA LLAMADA IGUAL → ¿varía de verdad? ───────────────────── */
  console.log("\n" + "=".repeat(78));
  console.log("2c) MISMA petición otra vez — ¿sale distinto?");
  console.log("=".repeat(78));
  const again = await proposeSwimWarmups(db, {
    meters_m: 600,
    mainZone: parsed.mainZone,
    mainVolumeM: parsed.totalVolumeM,
    level_n: 5,
    pool_length_m: 25,
    count: 2,
  });
  for (const p of again.proposals) {
    console.log(`\n--- ${p.variantLabel} (${p.totalVolumeM} m) ---`);
    console.log("notación: " + p.text);
  }
  const firstTexts = new Set(withMeters.proposals.map((p) => p.text));
  const repeated = again.proposals.filter((p) => firstTexts.has(p.text));
  console.log(
    `\n¿repite alguna de la tanda anterior? ${repeated.length > 0 ? "SÍ ✗" : "NO ✓"}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
