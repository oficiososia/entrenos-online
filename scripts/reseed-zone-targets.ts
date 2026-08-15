/**
 * reseed-zone-targets.ts — Re-siembra `microcycle_zone_targets` de planes YA
 * CREADOS con la banda de distancia CORRECTA.
 *
 * CONTEXTO (2026-07-26): `createPeriodization` (app/(app)/periodization/
 * actions.ts) sembraba la banda de distancia del plan a partir de `evs[0]` —
 * un evento ARBITRARIO del atleta. Para un atleta con varios eventos de
 * distinta distancia (p.ej. Ironman + Olímpico), el plan OLÍMPICO podía
 * sembrarse con la banda del Ironman ("long") → el pico salía SIN Z5 (VO2).
 * El fix (lib/periodization/resolve-target-event.ts:selectPlanTargetEvent)
 * elige el evento por proximidad de `event_date` a la ventana del plan. Los
 * planes YA creados conservan la siembra mala — este script los re-siembra
 * con lib/periodization/reseed-zone-targets.ts:reseedPlanZoneTargets (mismo
 * motor que createPeriodization: DELETE + re-seed idempotente).
 *
 * USO:
 *   npx dotenvx run -f .env.local -- npx tsx scripts/reseed-zone-targets.ts <planId...>
 *
 * Ejemplo (varios planes en una tirada):
 *   npx dotenvx run -f .env.local -- npx tsx scripts/reseed-zone-targets.ts \
 *     3f2a1c4e-aaaa-bbbb-cccc-111111111111 9b7d0e21-dddd-eeee-ffff-222222222222
 *
 * Por cada plan imprime la banda resuelta y el %Z5 medio de las semanas del
 * mesociclo de fase "peak" (pico) ANTES y DESPUÉS de re-sembrar — para
 * comprobar que el Z5 aparece cuando la banda corregida deja de ser "long".
 *
 * ADVERTENCIA: este script rehace las filas de `microcycle_zone_targets` del
 * plan (ver reseedPlanZoneTargets). Cualquier recompute de diales posterior a
 * la creación SE PIERDE — la re-siembra reconstruye desde la plantilla de la
 * metodología + la banda corregida, igual que createPeriodization en el
 * momento de crear el plan. Lo que SÍ sobrevive desde 2026-08-13 son los
 * ajustes manuales del entrenador (is_manual_override=true): se leen antes de
 * borrar y vuelven a su sitio después (el script los cuenta como
 * "Overrides intactos"). Aun así, NO se ejecuta contra planes reales sin
 * supervisión explícita.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { reseedPlanZoneTargets } from "@/lib/periodization/reseed-zone-targets";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";

function buildSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing env vars: NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

/**
 * %Z5 medio de las semanas (microciclos) cuyo mesociclo mapea a la fase
 * "peak" (toMethodologyPhaseCode(training_phases.code) === "peak", p.ej.
 * training_phases.code === "pico"). Una semana del pico sin fila Z5 cuenta
 * como 0% (ausencia = no se sembró Z5 esa semana) — eso es exactamente lo
 * que el bug produce y lo que este número debe delatar ANTES de re-sembrar.
 * `null` si el plan no tiene un mesociclo de fase "peak" (nada que medir).
 */
async function peakZ5Average(supabase: SupabaseClient, periodizationId: string): Promise<number | null> {
  const { data: mesoRows } = await supabase
    .from("mesocycles")
    .select("id, phase_id")
    .eq("periodization_id", periodizationId);
  const mesos = (mesoRows ?? []) as Array<{ id: string; phase_id: number }>;
  if (mesos.length === 0) return null;

  const { data: phaseRows } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(
    ((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );

  const peakMesoIds = mesos
    .filter((m) => toMethodologyPhaseCode(phaseCodeById.get(m.phase_id) ?? "base") === "peak")
    .map((m) => m.id);
  if (peakMesoIds.length === 0) return null;

  const { data: microRows } = await supabase.from("microcycles").select("id").in("mesocycle_id", peakMesoIds);
  const microIds = ((microRows ?? []) as Array<{ id: string }>).map((m) => m.id);
  if (microIds.length === 0) return null;

  const { data: ztRows } = await supabase
    .from("microcycle_zone_targets")
    .select("target_pct")
    .eq("zone_code", "Z5")
    .in("microcycle_id", microIds);
  const rows = (ztRows ?? []) as Array<{ target_pct: number }>;
  const sum = rows.reduce((s, r) => s + Number(r.target_pct), 0);
  return sum / microIds.length;
}

function fmtPct(v: number | null): string {
  return v == null ? "n/d (sin mesociclo de pico)" : `${v.toFixed(2)}%`;
}

async function main() {
  const planIds = process.argv.slice(2).filter(Boolean);
  if (planIds.length === 0) {
    console.error("Uso: npx dotenvx run -f .env.local -- npx tsx scripts/reseed-zone-targets.ts <planId...>");
    process.exit(1);
    return;
  }

  const supabase = buildSupabaseClient();

  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log("RE-SIEMBRA DE microcycle_zone_targets — banda de distancia corregida");
  console.log("═══════════════════════════════════════════════════════════════════");

  let failures = 0;
  for (const planId of planIds) {
    console.log(`\nPlan ${planId}`);
    console.log("─".repeat(70));

    const z5Before = await peakZ5Average(supabase, planId);
    console.log(`  Z5 pico ANTES:    ${fmtPct(z5Before)}`);

    const result = await reseedPlanZoneTargets(supabase, planId);
    console.log(`  Banda resuelta:   ${result.band}`);

    if (!result.ok) {
      failures += 1;
      console.log(`  ERROR:            ${result.error}`);
      continue;
    }

    const z5After = await peakZ5Average(supabase, planId);
    console.log(`  Filas sembradas:  ${result.reseeded}`);
    // Lo que la re-siembra NO tocó: el reparto que escribió el entrenador.
    console.log(`  Overrides intactos: ${result.overridesPreserved}`);
    console.log(`  Z5 pico DESPUÉS:  ${fmtPct(z5After)}`);
  }

  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log(`FIN — ${planIds.length - failures}/${planIds.length} planes re-sembrados sin error`);
  console.log("═══════════════════════════════════════════════════════════════════\n");

  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
