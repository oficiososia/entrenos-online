/**
 * swim-z4-preview.ts — GENERA (SIN GUARDAR) sesiones de UMBRAL (Z4) de natación
 * con el generador REAL (swim-generator) para que el coach las revise ANTES de
 * sembrar el catálogo. NO inserta NADA en BD; solo imprime las propuestas.
 * (El catálogo de natación tiene 0 bloques Z4 → las prescripciones de umbral
 * caen a Z3; esto previsualiza lo que llenaría ese hueco.)
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/swim-z4-preview.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { generateSwimSession, type SwimGenParams } from "@/lib/ai/swim-generator";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
const supa = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });

// Coordenadas de UMBRAL (Z4) representativas — objetivos reales del catálogo de
// natación (desarrollo_progresion / desarrollo_habilidad), varios niveles.
const COORDS: Array<SwimGenParams & { label: string }> = [
  { label: "Umbral · progresión · N5 · 25m", zone_code: "Z4", objective_code: "desarrollo_progresion", level_n: 5, pool_length_m: 25, methodologyCode: "cejuela" },
  { label: "Umbral · mantener · N5 · 25m", zone_code: "Z4", objective_code: "desarrollo_habilidad", level_n: 5, pool_length_m: 25, methodologyCode: "cejuela" },
  { label: "Umbral · progresión · N7 · 25m", zone_code: "Z4", objective_code: "desarrollo_progresion", level_n: 7, pool_length_m: 25, methodologyCode: "cejuela" },
  { label: "Umbral · progresión · N3 · 25m", zone_code: "Z4", objective_code: "desarrollo_progresion", level_n: 3, pool_length_m: 25, methodologyCode: "cejuela" },
];

async function main() {
  const seen: string[] = [];
  for (const c of COORDS) {
    console.log("\n" + "=".repeat(74));
    console.log(`▶ ${c.label}`);
    console.log("=".repeat(74));
    try {
      const p = await generateSwimSession(supa, { ...c, avoid_signatures: seen }, { timeoutMs: 90000 });
      seen.push(p.main_signature);
      for (const s of p.segments) {
        const tags = [s.stroke, s.mode, (s.equipment ?? []).join("+")].filter(Boolean).join(" · ");
        console.log(`  [${s.role}]${tags ? "  (" + tags + ")" : ""}`);
        console.log(`     ${s.text}`);
        if (s.note) console.log(`       · ${s.note}`);
      }
      console.log(`  ──  vol total ${p.total_volume_m}m · en Z4 ${p.main_zone_volume_m}m · ejemplos usados ${p.examples_used} · citas ${p.citations.length}`);
      if (p.warnings.length) console.log(`  ⚠  ${p.warnings.join(" | ")}`);
      console.log(`  Rationale: ${p.rationale}`);
      if (p.citations.length) {
        console.log(`  Fuentes:`);
        for (const cit of p.citations as unknown as Array<Record<string, unknown>>) {
          console.log(`    - ${cit.title ?? cit.source ?? cit.url ?? JSON.stringify(cit)}`);
        }
      }
    } catch (e) {
      console.log(`  ✗ ERROR: ${(e as Error).message}`);
    }
  }
  console.log("\n(NO se ha guardado NADA en BD — solo previsualización para revisión del coach.)");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
