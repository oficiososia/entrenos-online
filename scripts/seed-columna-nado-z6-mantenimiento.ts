/**
 * scripts/seed-columna-nado-z6-mantenimiento.ts — cierre de la columna
 * `natación × Z6 × mantenimiento`: pone los peldaños de los niveles N1–N7
 * (bloques 135–141) a lo que diga `lib/library/columna-nado-z6-mantenimiento`.
 *
 * CONTEXTO — ver
 * `docs/specs/autoria-directa-entrenador/cierre-columna-nado-z6-mantenimiento.md`.
 * El contenido (los 70 peldaños) vive en
 * `lib/library/columna-nado-z6-mantenimiento.ts` y su ley en
 * `lib/library/nado-z6-ladder-law.ts`, ambos con test colocado: aquí solo se
 * habla con la base de datos.
 *
 * QUÉ NO TOCA: los bloques 142/143/144 (N8/N9/N10, el molde del entrenador) y
 * cualquier peldaño que ya exista. Si un bloque de N1–N7 tuviera algo escrito,
 * ABORTA sin escribir nada: material del entrenador no se pisa ni se mezcla a
 * ciegas — se mira primero.
 *
 * CONVERGENTE, no solo idempotente: deja los siete bloques EXACTAMENTE como
 * los describe el módulo. Los peldaños generados que ya coinciden se dejan
 * quietos; los que cambiaron de texto y los que sobran —porque el nivel ahora
 * tiene menos peldaños— se borran y se vuelven a insertar. Correr dos veces
 * seguidas no escribe nada la segunda vez.
 *
 * Hace falta que converja, y no solo que no duplique, porque esta columna se
 * ha corregido ya tres veces sobre lo sembrado (§8, §9 y §10 del doc) y cada
 * corrección se aplicaba a mano en SQL: eso es exactamente lo que acaba
 * desincronizando el repo de la BD.
 *
 * Las filas se insertan ya MEDIDAS (`computeWorkoutHardnessPatch`, la misma
 * función pura que usa producción) y al final se recalculan, por bloque:
 * `progression_mechanic` / `hardness_span` con `computeLadderMechanic`,
 * `zone_volume_seconds` con la dosis DECLARADA del entrenador y
 * `target_volume_meters` con el total del v1 (zona + recuperación), que es la
 * convención de N8–N10. No hace falta pasar después el backfill.
 *
 * Lo que NO toca: `progression_semantics`. Es prosa con criterio —qué es esta
 * escalera, de qué se duda— y no se deriva de ninguna medida; va a mano y
 * queda registrada en el §7 del doc.
 *
 * USO (por defecto NO escribe — este contenido lo revisa el entrenador en la UI):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/seed-columna-nado-z6-mantenimiento.ts
 *   ... scripts/seed-columna-nado-z6-mantenimiento.ts --apply
 *
 * Flags:
 *   --apply           escribe de verdad. Antes vuelca un backup .jsonl con las
 *                     filas actuales de los 7 bloques (vacío si están vacíos).
 *   --backup=<ruta>   ruta del backup.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { NADO_Z6_MANTENIMIENTO_LEVELS } from "@/lib/library/columna-nado-z6-mantenimiento";
import { checkLadderLaw, measureLadder, type MeasuredRung } from "@/lib/library/nado-z6-ladder-law";
import { measureHardness } from "@/lib/workouts/hardness";
import { computeLadderMechanic, computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";

type Db = SupabaseClient<Database>;

const DISCIPLINE_CODE = "natacion";
const ZONE_CODE = "Z6";
const OBJECTIVE_CODE = "mantenimiento";
/** En este catálogo `source` no-nulo significa GENERADO; la mano del entrenador es NULL. */
const SOURCE = "llm_variation";
/** La zona de la celda: la hereda la medida cuando el texto calla (P0-5). */
const CELL_ZONE = "Z6";

function buildClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

async function main() {
  const apply = process.argv.includes("--apply");
  const backupPath =
    process.argv.find((a) => a.startsWith("--backup="))?.slice("--backup=".length) ??
    path.join(
      process.cwd(),
      `columna-nado-z6-mantenimiento.backup.${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`,
    );

  console.log("═══════════════════════════════════════════════════════════════════════");
  console.log(
    `CIERRE COLUMNA natación Z6 · mantenimiento — modo: ${apply ? "APPLY (escribe)" : "DRY RUN (no escribe nada)"}`,
  );
  console.log("═══════════════════════════════════════════════════════════════════════");

  const db = buildClient();

  /* ── Coordenadas: por código, nunca por id a pelo ───────────────────────
   * OJO: las zonas van POR DISCIPLINA (hay un Z6 de nado, otro de bici y otro
   * de carrera). Filtrar solo por `code` devuelve tres filas. */
  const { data: discipline, error: dErr } = await db
    .from("disciplines")
    .select("id")
    .eq("code", DISCIPLINE_CODE)
    .single();
  if (dErr || !discipline) throw new Error(`No resuelvo la disciplina ${DISCIPLINE_CODE}: ${dErr?.message}`);
  const { data: zone, error: zErr } = await db
    .from("zones")
    .select("id")
    .eq("discipline_id", discipline.id)
    .eq("code", ZONE_CODE)
    .single();
  if (zErr || !zone) throw new Error(`No resuelvo la zona ${ZONE_CODE} de ${DISCIPLINE_CODE}: ${zErr?.message}`);
  const { data: objective, error: oErr } = await db
    .from("objectives")
    .select("id")
    .eq("code", OBJECTIVE_CODE)
    .single();
  if (oErr || !objective) throw new Error(`No resuelvo el objetivo ${OBJECTIVE_CODE}: ${oErr?.message}`);

  const levelIds = NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => l.level);
  const { data: blocks, error: bErr } = await db
    .from("workout_blocks")
    .select("id, level_id, family_id")
    .eq("discipline_id", discipline.id)
    .eq("zone_id", zone.id)
    .eq("objective_id", objective.id)
    .in("level_id", levelIds);
  if (bErr) throw new Error(`leyendo bloques: ${bErr.message}`);
  const blockByLevel = new Map((blocks ?? []).map((b) => [b.level_id, b.id]));
  const missing = levelIds.filter((l) => !blockByLevel.has(l));
  if (missing.length > 0) throw new Error(`ABORTADO: faltan los bloques de los niveles ${missing.join(", ")}`);
  const blockIds = [...blockByLevel.values()];

  const { data: existingRaw, error: wErr } = await db
    .from("workouts")
    .select("*")
    .in("block_id", blockIds)
    .order("block_id")
    .order("variation_index");
  if (wErr) throw new Error(`leyendo workouts existentes: ${wErr.message}`);
  const existing = existingRaw ?? [];

  /* ── Guardián: las siete celdas deben estar VACÍAS ──────────────────────
   * Si alguna tuviera algo escrito, es material que hay que mirar antes de
   * decidir en qué peldaño encaja (la ley del detector de la doctrina §5.bis:
   * un entreno suelto puede ser el techo O el suelo de su escalera). */
  const written = existing.filter((w) => w.source === null);
  if (written.length > 0) {
    const detail = written
      .map((w) => `bloque ${w.block_id} v${w.variation_index}: ${JSON.stringify(w.description)}`)
      .join("\n  - ");
    throw new Error(
      `ABORTADO: hay material del entrenador en las celdas a sembrar. Decide a mano dónde encaja antes:\n  - ${detail}`,
    );
  }
  console.log(`Celdas verificadas: ${levelIds.length}/7 bloques sin material del entrenador.`);

  /* ── Validación: la ley dura, re-medida en cada pasada ────────────────
   * Y el DIFF contra lo que hay: qué sobra, qué falta, qué ya está bien. */
  const payload: Array<Record<string, unknown>> = [];
  const toDelete: Array<{ id: number; blockId: number; index: number | null; description: string | null }> = [];
  const measuredByBlock = new Map<number, MeasuredRung[]>();
  let skippedSame = 0;

  for (const level of NADO_Z6_MANTENIMIENTO_LEVELS) {
    const blockId = blockByLevel.get(level.level)!;
    const measured = measureLadder(level);
    const problems = checkLadderLaw(level, measured);
    if (problems.length > 0) {
      throw new Error(`ABORTADO, la escalera de N${level.level} no cumple la ley:\n  - ${problems.join("\n  - ")}`);
    }
    measuredByBlock.set(blockId, measured);

    const rows = existing.filter((w) => w.block_id === blockId);
    console.log(
      `\nN${level.level} · bloque ${blockId} · dosis ${level.doseMeters} m Z6 · ` +
        `${measured.length} peldaños (${level.shape})`,
    );

    /* Sobra todo lo generado que no case EXACTAMENTE con su peldaño del
     * módulo: texto distinto en el mismo índice, o índice que el nivel ya no
     * tiene (N1 pasó de 10 peldaños a 3 y hay que barrer los 7 de más). */
    for (const w of rows) {
      const quiere = measured.find((r) => r.variationIndex === w.variation_index);
      if (quiere && quiere.description === w.description) continue;
      toDelete.push({ id: w.id, blockId, index: w.variation_index, description: w.description });
      console.log(
        `  - v${String(w.variation_index ?? "?").padStart(2)} ${JSON.stringify(w.description)} ` +
          `${quiere ? "cambia de texto" : "sobra (el nivel ya no llega a ese peldaño)"}`,
      );
    }

    for (const r of measured) {
      const taken = rows.find((w) => w.variation_index === r.variationIndex);
      if (taken && taken.description === r.description) {
        skippedSame++;
        console.log(`  = v${r.variationIndex} ya sembrado, sin cambios`);
        continue;
      }
      console.log(
        `  + v${String(r.variationIndex).padStart(2)} ${r.description.padEnd(64)} ` +
          `Z6=${String(r.zoneMeters).padStart(3)} pieza=${String(r.longestBoutMeters).padStart(3)} ` +
          `piezas=${String(r.pieces).padStart(2)} dureza=${r.hardness.toFixed(3)}`,
      );
      payload.push({
        block_id: blockId,
        variation_index: r.variationIndex,
        description: r.description,
        structure: r.structure,
        structure_status: r.structureStatus,
        source: SOURCE,
        peldano_locked: false,
        ...computeWorkoutHardnessPatch(r.structure, { cellZone: CELL_ZONE }),
      });
    }
  }

  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log(`Peldaños a borrar: ${toDelete.length} · a insertar: ${payload.length} · sin tocar: ${skippedSame}`);

  if (!apply) {
    console.log("\nDRY RUN — nada se ha escrito. Relanza con --apply para aplicar.");
    console.log("═══════════════════════════════════════════════════════════════════════");
    return;
  }

  /* El backup se escribe SIEMPRE que haya algo que tocar, aunque solo sean
   * las columnas del bloque: es lo único que permite deshacer a mano. */
  writeFileSync(backupPath, existing.map((w) => JSON.stringify(w)).join("\n") + "\n", "utf8");
  console.log(`\nBackup de ${existing.length} filas → ${backupPath}`);

  /* ── Borrar primero, insertar después ──────────────────────────────────
   * En este orden y no al revés: `workouts` lleva UNIQUE(block_id,
   * variation_index), así que un v3 que cambia de texto tiene que irse antes
   * de que entre el nuevo v3. */
  if (toDelete.length > 0) {
    const ids = toDelete.map((d) => d.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await db.from("workouts").delete().in("id", ids.slice(i, i + 100));
      if (error) throw new Error(`borrando peldaños (lote ${i}): ${error.message}`);
    }
    console.log(`  borrados ${ids.length} peldaños`);
  }

  let done = 0;
  for (let i = 0; i < payload.length; i += 100) {
    const batch = payload.slice(i, i + 100);
    const { error } = await db.from("workouts").insert(batch as never);
    if (error) throw new Error(`insertando peldaños (lote ${i}): ${error.message}`);
    done += batch.length;
    process.stdout.write(`\r  insertados ${done}/${payload.length}`);
  }
  if (payload.length > 0) process.stdout.write("\n");

  /* ── Las columnas del bloque, por bloque ───────────────────────────────
   * La mecánica es lo que hace el backfill al final de su pasada, pero solo
   * sobre estos siete y con los peldaños ya medidos en memoria. La dosis y el
   * volumen objetivo van aquí porque los dos SALEN del módulo: la dosis es la
   * que declara el entrenador y el volumen es el total del v1 (zona +
   * recuperación), la convención de N8–N10 (950/1050/1150). */
  for (const level of NADO_Z6_MANTENIMIENTO_LEVELS) {
    const blockId = blockByLevel.get(level.level)!;
    const measured = measuredByBlock.get(blockId)!;
    const metrics = measured.map((r) => measureHardness(r.structure, { cellZone: CELL_ZONE }));
    const ladder = computeLadderMechanic(metrics);
    const opener = measured[0]!;
    const patch: Record<string, unknown> = {
      zone_volume_seconds: level.declaredZoneSeconds,
      target_volume_meters: opener.zoneMeters + opener.recoveryMeters,
    };
    if (ladder) {
      patch.progression_mechanic = ladder.mechanic;
      patch.hardness_span = ladder.hardnessSpan;
    }
    const { error } = await db.from("workout_blocks").update(patch as never).eq("id", blockId);
    if (error) throw new Error(`actualizando el bloque ${blockId}: ${error.message}`);
    console.log(
      `  bloque ${blockId} (N${level.level}): ${level.declaredZoneSeconds} s · ` +
        `${patch.target_volume_meters} m objetivo · mecánica ${ladder?.mechanic ?? "—"} · ` +
        `span ${ladder ? ladder.hardnessSpan.toFixed(4) : "—"}`,
    );
  }

  console.log("\nHECHO.");
  console.log("═══════════════════════════════════════════════════════════════════════");
}

main().catch((err) => {
  console.error("\nError fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
