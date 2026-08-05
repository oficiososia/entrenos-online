/**
 * Backfill de `workout_blocks.zone_volume_meters` para celdas cuyo CONTENIDO
 * vive en metros (carrera/natación por distancia) pero que solo tienen la
 * coordenada del Excel en segundos.
 *
 * Por qué: las dos coordenadas CONVIVEN — `zone_volume_seconds` es la cabecera
 * del Excel del coach ("36'"), `zone_volume_meters` es el contenido real
 * (18x500 → 9000). Sin la de metros, `findSiblingLevelByVolume`
 * (lib/library/hanging-alternatives.ts) no puede comparar una alternativa
 * medida en 'm' con las celdas hermanas y el aviso "esto es Nx" de
 * `raise_workout_volume` queda mudo (cazado en probe en vivo 2026-08-05).
 * `deriveAnchorVolume` (lib/ai/rung-generator.ts) también prefiere el
 * canónico en la unidad del contenido: rellenarlo lo hace fuente de verdad.
 *
 * Regla: solo bloques con `zone_volume_meters IS NULL` cuya ESPINA
 * (variation_index NOT NULL) sea de metros con dominancia >= 60%, tomando la
 * MEDIANA de `zone_amount` (robusta al peldaño suelto mal medido) redondeada
 * a 50 m. `zone_volume_seconds` NO se toca jamás.
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/backfill-zone-volume-meters.ts          # dry-run
 *   npx dotenvx run -f .env.local -- npx tsx scripts/backfill-zone-volume-meters.ts --apply  # escribe
 *
 * Rollback: el backup jsonl en ~/entrenos-backups lista los block_id tocados
 * (todos estaban a NULL): `update workout_blocks set zone_volume_meters=null
 * where id in (...)`.
 */

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { findSiblingLevelByVolume } from "@/lib/library/hanging-alternatives";

const APPLY = process.argv.includes("--apply");
const DOMINANCIA_MIN = 0.6;

function sb(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

function mediana(valores: number[]): number {
  const s = [...valores].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

interface Candidato {
  block_id: number;
  disc: string;
  zona: string;
  objetivo: string;
  nivel: number;
  seconds: number | null;
  metros: number;
  espina_m: number;
  espina_total: number;
}

async function main() {
  const db = sb();
  console.log("=".repeat(74));
  console.log(
    `BACKFILL zone_volume_meters — modo: ${APPLY ? "APPLY (escribe)" : "DRY RUN (no escribe nada)"}`,
  );
  console.log("=".repeat(74));

  const { data: blocks, error } = await db
    .from("workout_blocks")
    .select(
      "id, zone_volume_seconds, zone_volume_meters, level_id, disciplines(code), zones(code), objectives(code), workouts(variation_index, measure_unit, zone_amount)",
    )
    .is("zone_volume_meters", null);
  if (error) {
    console.error("Query falló:", error.message);
    process.exit(1);
  }

  const candidatos: Candidato[] = [];
  let sinEspinaMedible = 0;
  let dominanciaInsuficiente = 0;
  let volumenNoConstante = 0;

  for (const b of blocks ?? []) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = b as any;
    const espina = (Array.isArray(row.workouts) ? row.workouts : []).filter(
      (w: { variation_index: number | null }) => w.variation_index != null,
    ) as Array<{ measure_unit: string | null; zone_amount: number | null }>;
    const medibles = espina.filter((w) => w.measure_unit != null && (w.zone_amount ?? 0) > 0);
    if (medibles.length === 0) {
      sinEspinaMedible++;
      continue;
    }
    const enMetros = medibles.filter((w) => w.measure_unit === "m");
    if (enMetros.length / medibles.length < DOMINANCIA_MIN) {
      dominanciaInsuficiente++;
      continue;
    }
    const cantidades = enMetros.map((w) => w.zone_amount as number);
    const med = mediana(cantidades);
    // Guard aprendido de la revisión 2026-08-05 (P0 del juez): en familias de
    // volumen CRECIENTE (nado Z6 progresión: 600→2000) o con medidas
    // envenenadas, la mediana NO es un objetivo — deriveAnchorVolume la usaría
    // como volumen duro y aplanaría la rampa al generar. Si la espina no es
    // de volumen ~constante, la celda se queda sin canónico de metros.
    const dispersion = (Math.max(...cantidades) - Math.min(...cantidades)) / med;
    if (dispersion > 0.10) {
      volumenNoConstante++;
      continue;
    }
    candidatos.push({
      block_id: row.id as number,
      disc: row.disciplines?.code ?? "?",
      zona: row.zones?.code ?? "?",
      objetivo: row.objectives?.code ?? "?",
      nivel: row.level_id as number,
      seconds: (row.zone_volume_seconds ?? null) as number | null,
      metros: Math.round(med / 50) * 50,
      espina_m: enMetros.length,
      espina_total: espina.length,
    });
  }

  candidatos.sort(
    (a, b) =>
      a.disc.localeCompare(b.disc) ||
      a.zona.localeCompare(b.zona) ||
      a.objetivo.localeCompare(b.objetivo) ||
      a.nivel - b.nivel,
  );

  console.log(
    `Bloques con meters NULL: ${blocks?.length ?? 0} · candidatos (espina en metros >=${DOMINANCIA_MIN * 100}%): ${candidatos.length}` +
      ` · sin espina medible: ${sinEspinaMedible} · dominancia insuficiente: ${dominanciaInsuficiente}` +
      ` · volumen no constante (sin canónico a propósito): ${volumenNoConstante}`,
  );
  for (const c of candidatos) {
    console.log(
      `  ${c.disc} ${c.zona} ${c.objetivo} N${c.nivel} (block ${c.block_id}): ` +
        `${c.metros} m  [espina ${c.espina_m}/${c.espina_total} en m` +
        `${c.seconds != null ? ` · Excel ${Math.round(c.seconds / 60)}'` : ""}]`,
    );
  }

  // Verificación de referencia contra lo conocido (probe 2026-08-05). En
  // re-runs las referencias ya rellenadas no son candidatas (la query solo
  // mira NULLs): se comprueban contra el valor YA escrito en BD — sin esto el
  // assert era insatisfacible en cualquier pasada posterior a la primera.
  const esperados: Array<[string, string, string, number, number]> = [
    ["carrera", "Z3", "mantenimiento", 8, 9000],
    ["carrera", "Z3", "mantenimiento", 9, 10000],
    ["carrera", "Z3", "desarrollo_activar", 8, 19000],
  ];
  const { data: yaRellenas } = await db
    .from("workout_blocks")
    .select("zone_volume_meters, level_id, disciplines(code), zones(code), objectives(code)")
    .not("zone_volume_meters", "is", null);
  let refFallos = 0;
  for (const [d, z, o, n, esperado] of esperados) {
    const c = candidatos.find(
      (x) => x.disc === d && x.zona === z && x.objetivo === o && x.nivel === n,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const previa = (yaRellenas as any[] | null)?.find(
      (r) =>
        r.disciplines?.code === d &&
        r.zones?.code === z &&
        r.objectives?.code === o &&
        r.level_id === n,
    );
    const valor = c?.metros ?? (previa?.zone_volume_meters as number | undefined);
    const ok = valor != null && Math.abs(valor - esperado) <= 200;
    if (!ok) refFallos++;
    console.log(
      `  referencia ${d} ${z} ${o} N${n}: esperado ~${esperado}, ` +
        `${c ? `calculado ${c.metros}` : previa ? `ya rellenada con ${previa.zone_volume_meters}` : "—"} ${ok ? "✓" : "✗"}`,
    );
  }
  if (refFallos > 0) {
    console.error(`\n${refFallos} referencias no cuadran — NO se aplica. Revisar antes.`);
    process.exit(1);
  }

  if (!APPLY) {
    console.log("\nDRY RUN — nada escrito. Relanza con --apply.");
    return;
  }

  const backupDir = join(homedir(), "entrenos-backups");
  mkdirSync(backupDir, { recursive: true });
  const backupPath = join(
    backupDir,
    `backfill-zone-volume-meters.${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`,
  );
  writeFileSync(
    backupPath,
    candidatos.map((c) => JSON.stringify({ block_id: c.block_id, antes: null, despues: c.metros })).join("\n") + "\n",
    "utf8",
  );
  console.log(`\nBackup (para rollback a NULL): ${backupPath}`);

  let escritos = 0;
  for (const c of candidatos) {
    const { error: upErr } = await db
      .from("workout_blocks")
      .update({ zone_volume_meters: c.metros })
      .eq("id", c.block_id)
      .is("zone_volume_meters", null);
    if (upErr) {
      console.error(`  block ${c.block_id} FALLÓ: ${upErr.message}`);
    } else {
      escritos++;
    }
  }
  console.log(`Escritos: ${escritos}/${candidatos.length}`);

  // Prueba funcional del aviso: 10000 m sobre la familia mantenimiento → N9.
  const { data: fam } = await db
    .from("workout_blocks")
    .select("id, level_id, zone_volume_seconds, zone_volume_meters")
    .eq("discipline_id", 3)
    .eq("zone_id", 9)
    .eq("objective_id", 1);
  const match = findSiblingLevelByVolume(
    { amount: 10000, unit: "m" },
    (fam ?? []).map((f) => ({
      block_id: f.id,
      level_n: f.level_id as number,
      zone_volume_seconds: f.zone_volume_seconds as number | null,
      zone_volume_meters: f.zone_volume_meters as number | null,
    })),
    8,
  );
  console.log(
    match
      ? `Aviso funcional: 10000 m desde N8 → "esto es N${match.level_n}" (block ${match.block_id}) ✓`
      : "Aviso funcional: SIGUE MUDO ✗ — revisar",
  );
  if (!match) process.exit(1);
  console.log("HECHO.");
}

main().catch((e) => {
  console.error("FALLÓ:", e instanceof Error ? e.message : e);
  process.exit(1);
});
