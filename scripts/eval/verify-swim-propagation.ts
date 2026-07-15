/**
 * verify-swim-propagation.ts — Verifica en BD REAL el fix de propagación de nado
 * (block-resolver.ts effectiveDimension): encuentra una familia de natación rota
 * (scaling_rule NULL, Z4-Z8, con N5==N10 = no escalaba), la RE-PROPAGA con el fix,
 * y comprueba que ahora N5 < N10 (escala por distancia). Arregla esa familia de paso.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/verify-swim-propagation.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { propagateFamily } from "@/lib/library/propagate-family";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Faltan env vars de Supabase");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient<Database>(url, key, { auth: { persistSession: false } });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function totalDistance(structure: any): number {
  if (!structure || !Array.isArray(structure.steps)) return 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const visit = (steps: any[], mult: number): number =>
    steps.reduce((t, s) => {
      if (s.type === "repeat" && Array.isArray(s.children)) return t + visit(s.children, mult * (s.reps ?? 1));
      if (s.type === "interval" && typeof s.distance_m === "number") return t + s.distance_m * mult;
      return t;
    }, 0);
  return visit(structure.steps, 1);
}

async function main() {
  const { data: discs } = await supa.from("disciplines").select("id, code");
  const natId = discs.find((d: { code: string }) => d.code === "natacion")?.id;
  const { data: zones } = await supa.from("zones").select("id, code");
  const zoneCode = new Map<number, string>(zones.map((z: { id: number; code: string }) => [z.id, z.code]));
  const hardZoneIds = zones
    .filter((z: { code: string }) => /^Z[4-8]$/.test(z.code))
    .map((z: { id: number }) => z.id);

  const { data: fams } = await supa
    .from("workout_families")
    .select("id, canonical_block_id, zone_id")
    .eq("discipline_id", natId)
    .is("scaling_rule", null)
    .in("zone_id", hardZoneIds);

  console.log(`Familias de nado Z4-Z8 con scaling_rule NULL: ${(fams ?? []).length}`);

  for (const f of fams ?? []) {
    const { data: blocks } = await supa
      .from("workout_blocks")
      .select("id, level_id, structure")
      .eq("family_id", f.id);
    const n5 = (blocks ?? []).find((b: { level_id: number }) => b.level_id === 5);
    const n10 = (blocks ?? []).find((b: { level_id: number }) => b.level_id === 10);
    if (!n5 || !n10) continue;
    const d5 = totalDistance(n5.structure);
    const d10 = totalDistance(n10.structure);
    if (d5 === d10 && d10 > 0) {
      console.log(`\n▶ Familia ROTA encontrada: ${f.id} · zona=${zoneCode.get(f.zone_id)}`);
      console.log(`  ANTES:  N5=${d5}m  ==  N10=${d10}m  (no escalaba → bug)`);
      console.log(`  Re-propagando con el fix…`);
      const res = await propagateFamily(f.id, supa);
      console.log(`  Resultado: ${JSON.stringify(res).slice(0, 220)}`);
      const { data: after } = await supa
        .from("workout_blocks")
        .select("id, level_id, structure")
        .eq("family_id", f.id);
      const a1 = (after ?? []).find((b: { level_id: number }) => b.level_id === 1);
      const a5 = (after ?? []).find((b: { level_id: number }) => b.level_id === 5);
      const a10 = (after ?? []).find((b: { level_id: number }) => b.level_id === 10);
      const da1 = totalDistance(a1?.structure);
      const da5 = totalDistance(a5?.structure);
      const da10 = totalDistance(a10?.structure);
      console.log(`  DESPUÉS: N1=${da1}m  N5=${da5}m  N10=${da10}m`);
      console.log(
        `  ${da1 < da5 && da5 < da10 && da10 > 0 ? "✅ ARREGLADO — escala monótono N1 < N5 < N10 (por distancia)" : "❌ sigue sin escalar bien"}`,
      );
      return;
    }
  }
  console.log("No encontré familia de nado rota (N5==N10) — puede que ya estén todas escaladas o sin niveles.");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
