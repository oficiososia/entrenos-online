/**
 * audit-catalog.ts — Auditoría empírica de cobertura de catálogo de workouts
 *
 * Ejecuta 3 consultas SQL para evaluar:
 * 1. Cobertura granular (discipline × zone × level × duration)
 * 2. Resumen por discipline × zone
 * 3. Workouts sin estructura (nulls)
 *
 * Uso:
 *   npx dotenv -e .env.local -- npx tsx scripts/audit-catalog.ts
 */

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

function buildSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing env vars: NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY"
    );
  }

  return createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
}

async function runAudit() {
  const supabase = buildSupabaseClient();

  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log("AUDIT DE CATÁLOGO DE WORKOUTS");
  console.log("═══════════════════════════════════════════════════════════════════\n");

  // Primero obtener todos los datos necesarios
  const [disciplines, zones, levels, workouts, workoutBlocks] = await Promise.all([
    supabase.from("disciplines").select("*"),
    supabase.from("zones").select("*"),
    supabase.from("athlete_levels").select("*"),
    supabase.from("workouts").select("id, block_id, variation_index, structure"),
    supabase.from("workout_blocks").select("id, discipline_id, zone_id, level_id, target_duration_seconds, structure", { count: 'exact' }),
  ]);

  const disciplinesMap = new Map((disciplines.data || []).map((d) => [d.id, d]));
  const zonesMap = new Map((zones.data || []).map((z) => [z.id, z]));
  const levelsMap = new Map((levels.data || []).map((l) => [l.id, l]));

  // Usar todos los blocks (algunos pueden estar borrados pero aún tienen workouts asociados)
  // Primero, try with all blocks
  const allBlocks = (workoutBlocks.data || []);
  console.log(`[DEBUG] Total blocks: ${allBlocks.length}, Total workouts: ${(workouts.data || []).length}`);

  // CONSULTA 1: Cobertura granular
  console.log("1. COBERTURA GRANULAR (discipline × zone × level × duration)");
  console.log("─".repeat(70));

  const granularMap = new Map();
  (workouts.data || []).forEach((w) => {
    const block = allBlocks.find((b) => b.id === w.block_id);
    if (!block) return;

    const disc = disciplinesMap.get(block.discipline_id);
    const zone = zonesMap.get(block.zone_id);
    const level = block.level_id ? levelsMap.get(block.level_id) : null;

    if (!disc || !zone) return;

    const durationBand =
      !block.target_duration_seconds ? 'unknown' :
      block.target_duration_seconds < 1800 ? '<30min' :
      block.target_duration_seconds < 3600 ? '30-60min' :
      block.target_duration_seconds < 5400 ? '60-90min' :
      block.target_duration_seconds < 7200 ? '90-120min' :
      '>120min';

    const key = `${disc.code}|${zone.code}|${level?.n || 'NULL'}|${durationBand}`;
    granularMap.set(key, (granularMap.get(key) || 0) + 1);
  });

  const granularResults = Array.from(granularMap.entries())
    .map(([key, count]) => {
      const [disc, zone, level, duration] = key.split('|');
      return { discipline: disc, zone, level, duration_band: duration, workouts_count: count };
    })
    .sort((a, b) => {
      if (a.discipline !== b.discipline) return a.discipline.localeCompare(b.discipline);
      if (a.zone !== b.zone) return a.zone.localeCompare(b.zone);
      if (a.level !== b.level) return (a.level === 'NULL' ? 1 : b.level === 'NULL' ? -1 : parseInt(a.level) - parseInt(b.level));
      return a.duration_band.localeCompare(b.duration_band);
    });

  console.log(`Total de combinaciones: ${granularResults.length}`);
  granularResults.forEach((row) => {
    console.log(
      `  ${row.discipline.padEnd(10)} ${row.zone.padEnd(6)} Level ${String(row.level).padEnd(4)} ${row.duration_band.padEnd(10)} → ${row.workouts_count} workouts`
    );
  });

  // CONSULTA 2: Resumen por discipline × zone
  console.log("\n2. RESUMEN POR DISCIPLINE × ZONE");
  console.log("─".repeat(70));

  const summaryMap = new Map();
  (workouts.data || []).forEach((w) => {
    const block = allBlocks.find((b) => b.id === w.block_id);
    if (!block) return;

    const disc = disciplinesMap.get(block.discipline_id);
    const zone = zonesMap.get(block.zone_id);

    if (!disc || !zone) return;

    const key = `${disc.code}|${zone.code}`;
    summaryMap.set(key, (summaryMap.get(key) || 0) + 1);
  });

  const summaryResults = Array.from(summaryMap.entries())
    .map(([key, count]) => {
      const [disc, zone] = key.split('|');
      return { discipline: disc, zone, count };
    })
    .sort((a, b) => {
      if (a.discipline !== b.discipline) return a.discipline.localeCompare(b.discipline);
      return a.zone.localeCompare(b.zone);
    });

  console.log(`Total de filas: ${summaryResults.length}`);
  summaryResults.forEach((row) => {
    console.log(`  ${row.discipline.padEnd(10)} ${row.zone.padEnd(6)} → ${row.count}`);
  });

  // CONSULTA 3: Workouts sin estructura
  console.log("\n3. WORKOUTS SIN ESTRUCTURA (structure IS NULL)");
  console.log("─".repeat(70));

  const nullStructureMap = new Map();
  allBlocks.forEach((block) => {
    if (block.structure) return;

    const disc = disciplinesMap.get(block.discipline_id);
    const zone = zonesMap.get(block.zone_id);

    if (!disc || !zone) return;

    const key = `${disc.code}|${zone.code}`;
    nullStructureMap.set(key, (nullStructureMap.get(key) || 0) + 1);
  });

  const nullResults = Array.from(nullStructureMap.entries())
    .map(([key, count]) => {
      const [disc, zone] = key.split('|');
      return { discipline: disc, zone, nulls: count };
    })
    .sort((a, b) => {
      if (a.discipline !== b.discipline) return a.discipline.localeCompare(b.discipline);
      return a.zone.localeCompare(b.zone);
    });

  console.log(`Total de filas: ${nullResults.length}`);
  nullResults.forEach((row) => {
    console.log(
      `  ${row.discipline.padEnd(10)} ${row.zone.padEnd(6)} → ${row.nulls} sin estructura`
    );
  });

  // Estadísticas generales
  console.log("\n4. ESTADÍSTICAS GENERALES");
  console.log("─".repeat(70));

  const blocksWithStructure = allBlocks.filter((b) => b.structure).length;
  const totalWorkouts = workouts.data?.length || 0;
  const totalBlocks = allBlocks.length;
  const totalDisciplines = disciplinesMap.size;
  const totalZones = zonesMap.size;
  const totalLevels = levelsMap.size;

  const stats = [
    ['Workouts totales', totalWorkouts],
    ['Workout blocks totales', totalBlocks],
    ['Blocks con structure', blocksWithStructure],
    ['Blocks SIN structure', totalBlocks - blocksWithStructure],
    ['Disciplines', totalDisciplines],
    ['Zones', totalZones],
    ['Levels', totalLevels],
  ];

  stats.forEach(([metric, value]) => {
    console.log(`  ${String(metric).padEnd(30)} → ${value}`);
  });

  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log("FIN DE AUDITORÍA");
  console.log("═══════════════════════════════════════════════════════════════════\n");
}

runAudit().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
