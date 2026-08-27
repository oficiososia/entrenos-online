/**
 * Resincroniza SOLO `workout_blocks.progression_mechanic` / `hardness_span`,
 * desde las métricas YA PERSISTIDAS en `workouts`.
 *
 * POR QUÉ NO SE USA scripts/backfill-hardness-metrics.ts. Ese recalcula también
 * los `workouts`, y hoy eso DESHARÍA la migración 20260827153607
 * (dureza_trabajo_fuera_de_zona) en 10 filas: sus entrenos de puerto
 * (`8’PZ4/bajada; …`) tienen la bajada como recuperación, la migración la cuenta
 * (desc 240, densidad 0,33) y `computeWorkoutHardnessPatch` NO —escribiría desc
 * 0 y densidad 1,00, o sea subir el puerto cuatro veces sin bajarlo nunca.
 * La lógica de zona ajena existe en hardness.ts y no llega al patch que se
 * persiste. Hasta que eso se cierre, los workouts NO se tocan.
 */
import { createClient } from "@supabase/supabase-js";
import { computeLadderMechanic, ladderMechanicResultsEqual } from "@/lib/workouts/hardness-metrics";
import type { HardnessMetrics } from "@/lib/workouts/hardness";

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const SECO = process.argv.includes("--dry-run");

(async () => {
  const filas: any[] = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await sb.from("workouts")
      .select("id, block_id, variation_index, measure_unit, zone_amount, recovery_amount, longest_bout, pieces, density, continuity, hardness")
      .order("block_id").order("variation_index").range(d, d + 999);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    filas.push(...data);
    if (data.length < 1000) break;
  }

  const porBloque = new Map<number, any[]>();
  for (const w of filas) (porBloque.get(w.block_id) ?? porBloque.set(w.block_id, []).get(w.block_id)!).push(w);

  const { data: bloques } = await sb.from("workout_blocks").select("id, progression_mechanic, hardness_span");
  const actual = new Map<number, any>((bloques ?? []).map((b: any) => [b.id, b]));

  let escritos = 0; const cambios: string[] = [];
  for (const [blockId, ws] of porBloque) {
    const b = actual.get(blockId);
    if (!b) continue;
    const metricas: HardnessMetrics[] = ws
      .sort((x, y) => (x.variation_index ?? 0) - (y.variation_index ?? 0))
      .map((w) => (w.hardness == null || w.density == null || w.continuity == null
        ? ({ measurable: false } as HardnessMetrics)
        : ({ measurable: true, density: Number(w.density), continuity: Number(w.continuity),
             hardness: Number(w.hardness) } as HardnessMetrics)));
    const nuevo = computeLadderMechanic(metricas);
    const viejo = b.progression_mechanic == null && b.hardness_span == null
      ? null : { mechanic: b.progression_mechanic, hardnessSpan: Number(b.hardness_span) };
    if (ladderMechanicResultsEqual(viejo as never, nuevo)) continue;

    cambios.push(`block ${blockId}: ${b.progression_mechanic ?? "—"} (${b.hardness_span ?? "—"}) → ${nuevo?.mechanic ?? "—"} (${nuevo?.hardnessSpan?.toFixed(4) ?? "—"})`);
    if (!SECO) {
      const { error } = await sb.from("workout_blocks")
        .update({ progression_mechanic: nuevo?.mechanic ?? null, hardness_span: nuevo?.hardnessSpan ?? null })
        .eq("id", blockId);
      if (error) { console.error(`  ✗ block ${blockId}: ${error.message}`); continue; }
    }
    escritos++;
  }

  console.log(SECO ? "── EN SECO, no escribe ──" : "── ESCRITO ──");
  console.log(`bloques con escalera: ${porBloque.size} · a cambiar: ${cambios.length}`);
  cambios.forEach((c) => console.log("   ·", c));
})();
