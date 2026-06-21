/**
 * backfill-block-targets.ts — Rellena (fill-empty) los huecos de
 * `workout_blocks.target_duration_seconds` y `target_volume_meters` derivándolos
 * de la estructura ya parseada de la variación base del bloque.
 *
 * Por qué: 41 bloques sin duración y 323 sin volumen hacen que (a) la tarjeta de
 * la biblioteca se vea "muda" y (b) la IA estime TSS con el fallback 50
 * (estimateTss usa target_duration_seconds). Los valores SON derivables de la
 * estructura: summarizeWorkload expande los `repeat` y suma distancia/duración.
 *
 * Estrategia (NO destructiva):
 *  - Solo toca filas donde la columna está NULL (fill-empty). Nunca pisa valores.
 *  - duration_seconds ← total_duration_s  (cuando la estructura tiene tiempos).
 *  - volume_meters    ← total_distance_m  (cuando la estructura tiene distancias).
 *  - Variación base = el workout con menor variation_index que tenga estructura
 *    válida (zod). Si ningún workout del bloque tiene estructura válida, se omite.
 *
 * Este script NO escribe en prod: solo LEE y EMITE un .sql de UPDATEs revisable,
 * que se aplica como migración versionada.
 *
 * Uso:
 *   npx dotenvx run -f .env.local -- npx tsx scripts/backfill-block-targets.ts --emit-sql scripts/_backfill_block_targets.sql
 */

import "dotenv/config";
import * as fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

import { isValidStructure } from "../lib/workouts/structure";
import { summarizeWorkload } from "../lib/workouts/progression";

function buildSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing env vars: NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY",
    );
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

interface BlockRow {
  id: number;
  discipline_id: number | null;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
}

interface WorkoutRow {
  id: number;
  block_id: number;
  variation_index: number;
  structure: unknown;
  structure_status: string | null;
}

// Suelos de cordura: por debajo de esto el valor derivado es casi seguro basura
// (p. ej. el placeholder distance_m:1 de estructuras partial). No lo escribimos.
const MIN_VOLUME_M = 50;
const MIN_DURATION_S = 60;

interface Fill {
  block_id: number;
  source_workout_id: number;
  set_duration_seconds: number | null;
  set_volume_meters: number | null;
}

function getEmitPath(): string | null {
  const i = process.argv.indexOf("--emit-sql");
  if (i === -1) return null;
  return process.argv[i + 1] ?? null;
}

async function run() {
  const supabase = buildSupabaseClient();

  // Solo bloques con AL MENOS un hueco que podríamos rellenar.
  const { data: blocksData, error: blocksErr } = await supabase
    .from("workout_blocks")
    .select("id, discipline_id, target_duration_seconds, target_volume_meters")
    .or("target_duration_seconds.is.null,target_volume_meters.is.null");
  if (blocksErr) throw blocksErr;
  const blocks = (blocksData ?? []) as BlockRow[];

  const blockIds = blocks.map((b) => b.id);
  if (blockIds.length === 0) {
    console.log("Nada que rellenar: 0 bloques con huecos.");
    return;
  }

  // Variaciones de esos bloques (ordenadas para elegir la base de forma estable).
  const { data: workoutsData, error: woErr } = await supabase
    .from("workouts")
    .select("id, block_id, variation_index, structure, structure_status")
    .in("block_id", blockIds)
    .order("variation_index", { ascending: true });
  if (woErr) throw woErr;
  const workouts = (workoutsData ?? []) as WorkoutRow[];

  const variationsByBlock = new Map<number, WorkoutRow[]>();
  for (const w of workouts) {
    const arr = variationsByBlock.get(w.block_id) ?? [];
    arr.push(w);
    variationsByBlock.set(w.block_id, arr);
  }

  const fills: Fill[] = [];
  let skippedNoStructure = 0;
  let skippedSanity = 0;

  for (const block of blocks) {
    const variations = variationsByBlock.get(block.id) ?? [];
    // Variación base: menor variation_index con estructura COMPLETA (parsed) y
    // válida. Excluimos 'partial' a propósito: pueden tener placeholders
    // (distance_m:1) que inflarían el total con basura.
    const base = variations.find(
      (w) => w.structure_status === "parsed" && isValidStructure(w.structure),
    );
    if (!base) {
      skippedNoStructure += 1;
      continue;
    }
    const totals = summarizeWorkload(base.structure as never);

    // Duración SOLO si el entreno es puramente por tiempo (sin distancia). En
    // entrenos por distancia (natación, series de carrera por metros) el
    // total_duration_s solo captura los descansos → sería engañoso (infraestima
    // el TSS). En esos casos rellenamos volumen, no duración.
    const isTimeBased = totals.total_distance_m === 0;
    let setDuration =
      block.target_duration_seconds == null &&
      isTimeBased &&
      totals.total_duration_s > 0
        ? Math.round(totals.total_duration_s)
        : null;
    let setVolume =
      block.target_volume_meters == null && totals.total_distance_m > 0
        ? Math.round(totals.total_distance_m)
        : null;

    // Suelo de cordura: descarta valores absurdamente pequeños.
    if (setDuration != null && setDuration < MIN_DURATION_S) {
      setDuration = null;
      skippedSanity += 1;
    }
    if (setVolume != null && setVolume < MIN_VOLUME_M) {
      setVolume = null;
      skippedSanity += 1;
    }

    if (setDuration == null && setVolume == null) continue;

    fills.push({
      block_id: block.id,
      source_workout_id: base.id,
      set_duration_seconds: setDuration,
      set_volume_meters: setVolume,
    });
  }

  // Resumen.
  const nDuration = fills.filter((f) => f.set_duration_seconds != null).length;
  const nVolume = fills.filter((f) => f.set_volume_meters != null).length;
  console.log("─".repeat(64));
  console.log("BACKFILL workout_blocks (fill-empty, derivado de estructura)");
  console.log("─".repeat(64));
  console.log(`Bloques con hueco analizados:     ${blocks.length}`);
  console.log(`Bloques que se rellenarían:       ${fills.length}`);
  console.log(`  · target_duration_seconds:      ${nDuration}`);
  console.log(`  · target_volume_meters:         ${nVolume}`);
  console.log(`Omitidos (sin variación parsed):  ${skippedNoStructure}`);
  console.log(`Valores descartados por cordura:  ${skippedSanity}`);
  console.log("─".repeat(64));

  const emitPath = getEmitPath();
  if (!emitPath) {
    console.log("\n(dry-run) Pasa --emit-sql <ruta> para generar el SQL de UPDATEs.");
    for (const f of fills.slice(0, 20)) {
      console.log(
        `  block ${f.block_id} ← w${f.source_workout_id}  dur=${f.set_duration_seconds ?? "-"}  vol=${f.set_volume_meters ?? "-"}`,
      );
    }
    if (fills.length > 20) console.log(`  … (+${fills.length - 20} más)`);
    return;
  }

  // Emite SQL: cada UPDATE es fill-empty (WHERE ... IS NULL) → idempotente.
  const lines: string[] = [];
  lines.push("-- Backfill fill-empty de workout_blocks.target_duration_seconds / target_volume_meters");
  lines.push("-- Derivado de la estructura parseada de la variación base (summarizeWorkload).");
  lines.push("-- Generado por scripts/backfill-block-targets.ts — idempotente (solo rellena NULLs).");
  lines.push("");
  for (const f of fills) {
    const sets: string[] = [];
    if (f.set_duration_seconds != null) {
      sets.push(
        `target_duration_seconds = ${f.set_duration_seconds}`,
      );
    }
    if (f.set_volume_meters != null) {
      sets.push(`target_volume_meters = ${f.set_volume_meters}`);
    }
    const guard =
      (f.set_duration_seconds != null ? "target_duration_seconds is null" : null);
    const guard2 =
      (f.set_volume_meters != null ? "target_volume_meters is null" : null);
    const guards = [guard, guard2].filter(Boolean).join(" or ");
    lines.push(
      `update public.workout_blocks set ${sets.join(", ")} where id = ${f.block_id} and (${guards});`,
    );
  }
  lines.push("");
  fs.writeFileSync(emitPath, lines.join("\n"), "utf8");
  console.log(`\nSQL emitido en: ${emitPath} (${fills.length} UPDATEs)`);
}

run().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
