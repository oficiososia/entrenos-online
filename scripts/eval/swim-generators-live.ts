/**
 * Prueba EN VIVO de los generadores de natación (estilo OpenSwim):
 *   - generate_swim_session  (crear de cero, variado)
 *   - vary_swim_session      (variar un entreno preservando el main, por foco)
 *
 * Llama al LLM real + Supabase real (service-role). No persiste nada.
 *
 *   npx dotenvx run -f .env.test -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/swim-generators-live.ts
 *
 * Env: SWIM_FOCUS (def "arrastra las piernas"), SWIM_ZONE (def Z4), SWIM_LEVEL (def 5).
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  generateSwimSession,
  generateSwimVariation,
} from "@/lib/ai/swim-generator";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

function buildClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}

const ZONE = process.env.SWIM_ZONE ?? "Z4";
const LEVEL = process.env.SWIM_LEVEL ? Number(process.env.SWIM_LEVEL) : 5;
const FOCUS = process.env.SWIM_FOCUS ?? "arrastra las piernas";

function hr(title: string) {
  console.log("\n" + "=".repeat(70) + "\n" + title + "\n" + "=".repeat(70));
}

function printSegments(segments: Array<Record<string, unknown>>) {
  for (const s of segments) {
    const meta = [s.stroke, s.mode, ...((s.equipment as string[]) ?? [])]
      .filter(Boolean)
      .join(", ");
    console.log(`  · [${s.role}] ${s.text}${meta ? `  (${meta})` : ""}${s.note ? `  — ${s.note}` : ""}`);
  }
}

async function main() {
  const supabase = buildClient();

  /* ── 1) Crear de cero ──────────────────────────────────────────────── */
  hr(`generate_swim_session  (objetivo desarrollo, ${ZONE}, N${LEVEL})`);
  const gen = await generateSwimSession(supabase, {
    objective_code: "desarrollo_generico",
    zone_code: ZONE,
    level_n: LEVEL,
    pool_length_m: 25,
  });
  console.log(`volumen total: ${gen.total_volume_m} m · main en ${ZONE}: ${gen.main_zone_volume_m} m · ejemplos: ${gen.examples_used}`);
  printSegments(gen.segments as unknown as Array<Record<string, unknown>>);
  console.log("rationale:", gen.rationale);
  if (gen.warnings.length) console.log("⚠ warnings:", gen.warnings);

  /* ── 2) Variar un entreno real preservando el main ─────────────────── */
  hr(`vary_swim_session  (foco: "${FOCUS}")`);
  // Coge un entreno de natación con estructura válida del catálogo.
  const { data: rows } = await supabase
    .from("workouts")
    .select("id, description, structure, workout_blocks!inner(disciplines!inner(code), zones(code))")
    .eq("workout_blocks.disciplines.code", "natacion")
    .not("structure", "is", null)
    .limit(25);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base = (rows as any[] | null)?.find((r) => isValidStructure(r.structure));
  if (!base) {
    console.log("No encontré un entreno de natación con estructura válida para variar.");
    return;
  }
  console.log(`base #${base.id}: ${base.description}`);

  const vary = await generateSwimVariation(supabase, {
    baseStructure: base.structure as WorkoutStructure,
    baseDescription: base.description,
    focus: FOCUS,
    level_n: LEVEL,
  });
  console.log(
    `main preservado: ${vary.preserved_main.zone} ${vary.preserved_main.volume_m} m · volumen total: ${vary.total_volume_m} m`,
  );
  printSegments(vary.segments as unknown as Array<Record<string, unknown>>);
  console.log("rationale:", vary.rationale);
  if (vary.warnings.length) console.log("⚠ warnings:", vary.warnings);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
