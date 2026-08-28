/**
 * DE DONDE SALEN LOS 240/300 QUE ESTABAN PERSISTIDOS — la prueba, sobre la fila real.
 *
 * Tres hipotesis sobre las mismas dos filas de puerto. La C reproduce lo que
 * habia en la base BIT A BIT, y "rampa tratada como paso mudo" es el codigo
 * ANTERIOR al 2026-08-24, el dia en que el entrenador dijo «solo el tramo final
 * que llega a Z6». Es la prueba de que 20260827153607 arrastraba una regla ya
 * derogada en estas diez filas, y de por que se deshizo
 * (20260828120000_bajada_deshacer_pisado_fuera_de_orden.sql).
 *
 * OJO: solo tiene sentido correrlo con los valores VIEJOS en la base. Despues
 * de la migracion del 28-ago, "PERSISTIDO HOY" ya coincide con la hipotesis A.
 *
 * SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_bajada-tres-hipotesis.ts
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { measureHardness } from "@/lib/workouts/hardness";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

async function main() {
  const sb = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data } = await sb.from("workouts").select("id, description, structure, zone_amount, recovery_amount, density, hardness").in("id", [677, 813]).order("id");
  for (const r of data ?? []) {
    const st = r.structure as unknown as WorkoutStructure;
    console.log(`\n═══ ${r.id} · ${JSON.stringify(r.description)}`);
    console.log(`  PERSISTIDO HOY            : recup ${r.recovery_amount} · dens ${Number(r.density).toFixed(4)}`);
    const A = measureHardness(st, { cellZone: "Z6" });
    console.log(`  A) hoy (3 cubos + rampa)  : recup ${A.recoverySeconds} · ajena ${A.offZoneSeconds} · dens ${A.density.toFixed(4)}`);
    const B = measureHardness(st, { cellZone: "Z6", zonaAjenaMinimaDeTrabajo: Infinity });
    console.log(`  B) 2 cubos  + rampa       : recup ${B.recoverySeconds} · ajena ${B.offZoneSeconds} · dens ${B.density.toFixed(4)}`);
    // C) 3 cubos SIN reparto de rampa: la rampa vuelve a ser paso mudo → recuperación.
    //    No hay opción para eso, así que se emula quitando ramp_from/ramp_to.
    const sinRampa = JSON.parse(JSON.stringify(st)) as WorkoutStructure;
    for (const s of sinRampa.steps ?? []) { if (s.type === "ramp") { delete (s as any).ramp_from; delete (s as any).ramp_to; (s as any).type = "interval"; } }
    const C = measureHardness(sinRampa, { cellZone: "Z6" });
    console.log(`  C) 3 cubos, rampa MUDA    : recup ${C.recoverySeconds} · ajena ${C.offZoneSeconds} · dens ${C.density.toFixed(4)}   ← ¿es lo persistido?`);
    const patch = computeWorkoutHardnessPatch(st, { cellZone: "Z6" });
    console.log(`  PATCH que se persistiría  : recup ${patch.recovery_amount} · dens ${patch.density?.toFixed(4)} · dureza ${patch.hardness?.toFixed(4)}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
