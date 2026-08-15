/**
 * PROBE end-to-end de las alternativas colgadas (BD REAL, migración aplicada):
 *   A1. generate-alternative con los params EXACTOS del verbo → espera
 *       reutilización de catálogo (la celda tiene peldaños a ±0.05).
 *   A2. lo mismo excluyendo TODA la espina → fuerza generar→medir→verificar.
 *   B.  volumen objetivo 10000 m + findSiblingLevelByVolume → aviso "esto es N9".
 *   C.  contrato de BD: colgar A2 y B de la semilla; espina intacta; DELETE de
 *       la semilla DEBE FALLAR (CHECK variation-or-parent) — en tx con rollback.
 *   D.  limpieza: descartar las colgadas; hanging=0 al salir.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_probe-alternativas-colgadas.ts
 *
 * Fichero TEMPORAL de verificación (prefijo `_`).
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { findOrGenerateRung, type RungProposal } from "@/lib/ai/rung-generator";
import { findSiblingLevelByVolume } from "@/lib/library/hanging-alternatives";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";

const SEED_ID = 2714; // block 18 · carrera Z3 · mantenimiento · N8 · "18x500Z3 r=20"Z1"
const BLOCK_ID = 18;
const COORD = {
  discipline_code: "carrera" as const,
  zone_code: "Z3",
  objective_code: "mantenimiento",
  level_n: 8,
};

function sb(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

function line(t: string) {
  console.log(t);
}
function header(t: string) {
  line("=".repeat(74));
  line(t);
  line("=".repeat(74));
}

async function hang(db: SupabaseClient<Database>, texto: string): Promise<number> {
  const parsed = parseWorkoutDescription(texto, "carrera");
  if (!parsed.ok || !parsed.structure) throw new Error(`no parsea: ${texto}`);
  const structure = parsed.structure;
  const patch = computeWorkoutHardnessPatch(structure);
  const { data, error } = await db
    .from("workouts")
    .insert({
      block_id: BLOCK_ID,
      description: texto,
      variation_index: null,
      parent_workout_id: SEED_ID,
      source: "machine_generated",
      structure: structure as never,
      structure_status: "parsed",
      ...patch,
    } as never)
    .select("id")
    .single();
  if (error) throw new Error(`INSERT colgada falló: ${error.message}`);
  return (data as { id: number }).id;
}

async function main() {
  const db = sb();
  const creados: number[] = [];

  const { data: seed } = await db
    .from("workouts")
    .select("id, description, hardness")
    .eq("id", SEED_ID)
    .single();
  if (!seed) throw new Error("semilla no encontrada");
  const dureza = Number(seed.hardness);
  line(`Semilla #${seed.id}: ${seed.description} · dureza ${dureza.toFixed(3)}`);

  /* A1 — params exactos del verbo: la celda tiene vecinos a ±0.05 → catálogo */
  header("A1) verbo tal cual (espera REUTILIZACIÓN de catálogo, no genera)");
  const a1 = await findOrGenerateRung(
    db,
    {
      ...COORD,
      durezaObjetivo: dureza,
      tolerancia: 0.05,
      volumen: { modo: "igual" },
      volumeToleranceRatio: 0.03,
      excludeWorkoutIds: [SEED_ID],
    },
    { usageTool: "generate_workout_alternative" },
  );
  line(`origen=${a1.origen} texto=${a1.texto} h=${a1.metrics.hardness.toFixed(3)} desv=${a1.desviacion.toFixed(3)}`);

  /* A2 — excluye TODA la espina → fuerza el camino generar→medir→verificar */
  const { data: spine } = await db
    .from("workouts")
    .select("id")
    .eq("block_id", BLOCK_ID)
    .not("variation_index", "is", null);
  const spineIds = (spine ?? []).map((r) => r.id);
  header(`A2) espina entera excluida (${spineIds.length} ids) → debe GENERAR y medir`);
  const a2 = await findOrGenerateRung(
    db,
    {
      ...COORD,
      durezaObjetivo: dureza,
      tolerancia: 0.05,
      volumen: { modo: "igual" },
      volumeToleranceRatio: 0.03,
      excludeWorkoutIds: spineIds,
    },
    { usageTool: "generate_workout_alternative" },
  );
  line(`origen=${a2.origen} texto=${a2.texto} h=${a2.metrics.hardness.toFixed(3)} desv=${a2.desviacion.toFixed(3)} avisos=${a2.avisos.length}`);
  if (a2.origen === "generado") {
    const id = await hang(db, a2.texto);
    creados.push(id);
    line(`→ COLGADA #${id} de la semilla (variation_index NULL, parent ${SEED_ID})`);
  }

  /* B — volumen objetivo 10000 m: debe cuadrar con la celda N9 de la familia */
  header("B) subir volumen a 10000 m (la celda del N9) → aviso 'esto es N9'");
  const b = await findOrGenerateRung(
    db,
    {
      ...COORD,
      durezaObjetivo: dureza,
      tolerancia: 0.1,
      volumen: { modo: "objetivo", valor: 10000 },
      excludeWorkoutIds: [SEED_ID],
    },
    { usageTool: "raise_workout_volume" },
  );
  line(`origen=${b.origen} texto=${b.texto} h=${b.metrics.hardness.toFixed(3)} volZona=${b.metrics.zoneSeconds}${b.metrics.unit}`);

  const { data: fam } = await db
    .from("workout_blocks")
    .select("id, level_id, zone_volume_seconds, zone_volume_meters")
    .eq("discipline_id", 3)
    .eq("zone_id", 9)
    .eq("objective_id", 1);
  const sibling = findSiblingLevelByVolume(
    { amount: 10000, unit: "m" },
    (fam ?? []).map((f) => ({
      block_id: f.id,
      level_n: f.level_id as number,
      zone_volume_seconds: f.zone_volume_seconds as number | null,
      zone_volume_meters: f.zone_volume_meters as number | null,
    })),
    COORD.level_n,
  );
  line(
    sibling
      ? `sibling match: N${sibling.level_n} (block ${sibling.block_id}, celda ${sibling.cell_volume})`
      : "sibling match: NINGUNO — si la familia no tiene zone_volume_meters, el aviso no puede sonar (hallazgo)",
  );
  if (b.origen === "generado") {
    const id = await hang(db, b.texto);
    creados.push(id);
    line(`→ COLGADA #${id} (la que el coach podría "llevar a N9")`);
  }

  /* C — contrato de BD en vivo */
  header("C) contrato: espina intacta, colgadas contadas, borrar semilla FALLA");
  const { count: spineCount } = await db
    .from("workouts")
    .select("id", { count: "exact", head: true })
    .eq("block_id", BLOCK_ID)
    .not("variation_index", "is", null);
  const { count: hangingCount } = await db
    .from("workouts")
    .select("id", { count: "exact", head: true })
    .eq("block_id", BLOCK_ID)
    .is("variation_index", null);
  line(`espina=${spineCount} (esperado 10) · colgadas=${hangingCount} (esperado ${creados.length})`);

  const del = await db.from("workouts").delete().eq("id", SEED_ID);
  line(
    del.error
      ? `DELETE semilla RECHAZADO como debe: [${del.error.code}] ${del.error.message.slice(0, 90)}`
      : "DELETE semilla ACEPTADO — ¡¡MAL!! (la semilla tenía colgadas)",
  );
  if (!del.error) throw new Error("El CHECK no protegió la semilla — revisar antes de seguir.");

  /* D — limpieza */
  header("D) limpieza: descartar las colgadas del probe");
  for (const id of creados) {
    const r = await db.from("workouts").delete().eq("id", id);
    line(`descartada #${id} ${r.error ? `ERROR: ${r.error.message}` : "ok"}`);
  }
  const { count: rest } = await db
    .from("workouts")
    .select("id", { count: "exact", head: true })
    .eq("block_id", BLOCK_ID)
    .is("variation_index", null);
  line(`colgadas restantes en block ${BLOCK_ID}: ${rest} (esperado 0)`);
}

main().catch((e) => {
  console.error("PROBE FALLÓ:", e instanceof Error ? e.message : e);
  process.exit(1);
});
