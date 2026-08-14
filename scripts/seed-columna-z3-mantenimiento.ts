/**
 * scripts/seed-columna-z3-mantenimiento.ts — cierre de la columna carrera Z3 ·
 * mantenimiento: siembra los peldaños 1–9 de los niveles N1–N7 y N9
 * (bloques con solo la foto final del coach en variation_index=10).
 *
 * CONTEXTO — ver
 * `docs/specs/autoria-directa-entrenador/cierre-columna-z3-mantenimiento.md`.
 * Repite la receta de `seed-columna-z3-activar.ts` con el molde de ESTA
 * columna: la escalera bendecida del N8 (bloque 18, 18x500→9000). Mismo
 * volumen en todas las variaciones (±3 %), piezas que se funden, descansos
 * 20″→2′20″ en Z1 creciendo CON la pieza hasta el pico del p9 (sin desplome),
 * remate SIMÉTRICO en piezas iguales (p9 = 2x mitad) y la foto del coach como
 * peldaño 10. La dureza de cada peldaño está MEDIDA con `lib/workouts/hardness`
 * y la curva es estrictamente monótona en los 8 niveles; este script
 * re-verifica todo eso en cada pasada.
 *
 * QUÉ NO TOCA: los peldaños 10 (la foto del coach, `source` NULL) ni el
 * bloque 18 (N8, ya completo, el molde) ni el bloque 20 (N10, doctrina en
 * obras). Si la foto de algún bloque no estuviera en el índice 10, ABORTA sin
 * escribir (verificado 2026-08-04: las 8 fotos están en el 10 — workouts
 * 1440, 1532, 1633, 1736, 1839, 1942, 2043, 2249).
 *
 * IDEMPOTENTE: los índices ya ocupados se saltan (respeta
 * UNIQUE(block_id, variation_index)); correr dos veces no duplica nada. Una
 * fila existente con texto DISTINTO al propuesto no se pisa jamás: se avisa.
 *
 * USO (por defecto NO escribe — este contenido lo revisa el coach en la UI):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/seed-columna-z3-mantenimiento.ts
 *   ... scripts/seed-columna-z3-mantenimiento.ts --apply
 *
 * Flags:
 *   --apply           escribe de verdad. Antes vuelca un backup .jsonl con
 *                     TODAS las filas actuales de los 8 bloques.
 *   --backup=<ruta>   ruta del backup (por defecto
 *                     columna-z3-mantenimiento.backup.<timestamp>.jsonl en el cwd).
 *
 * Tras aplicar, refrescar las columnas derivadas:
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

const DISCIPLINE_CARRERA = 3;
const ZONE_CODE = "Z3";
const OBJECTIVE_CODE = "mantenimiento";
/** En este catálogo `source` no-nulo significa GENERADO; la foto del coach es NULL. */
const SOURCE = "machine_generated";

interface LevelSeed {
  level: number;
  /** Volumen de la foto final, para el control de ±3 %. */
  totalMeters: number;
  /** Texto exacto que debe tener la foto en variation_index=10. */
  photo: string;
  /** Peldaños 1..9, en orden. */
  rungs: string[];
}

/**
 * La propuesta cerrada del doc (§2). Comillas de minutos tipográficas (’) y
 * de segundos rectas ("), como en la escalera bendecida del bloque 18.
 * Descansos calcados POR POSICIÓN de b18: 20"/25"/30"/35"/40"/1’/1’10"/
 * 1’40"/2’20" — pico en el p9, sin desplome antes del continuo.
 */
const LEVELS: LevelSeed[] = [
  {
    level: 1,
    totalMeters: 3000,
    photo: "3000Z3",
    rungs: [
      '15x200Z3 r=20"Z1',
      '10x300Z3 r=25"Z1',
      '7x400Z3 r=30"Z1 +200Z3',
      '6x500Z3 r=35"Z1',
      '5x600Z3 r=40"Z1',
      "4x750Z3 r=1’Z1",
      '3x900Z3 r=1’10"Z1 +300Z3',
      '3x1000Z3 r=1’40"Z1',
      '2x1500Z3 r=2’20"Z1',
    ],
  },
  {
    level: 2,
    totalMeters: 4000,
    photo: "4000Z3",
    rungs: [
      '10x400Z3 r=20"Z1',
      '8x500Z3 r=25"Z1',
      '6x600Z3 r=30"Z1 +400Z3',
      '5x800Z3 r=35"Z1',
      '4x1000Z3 r=40"Z1',
      "3x1200Z3 r=1’Z1 +400Z3",
      '2x1500Z3 r=1’10"Z1 +1000Z3',
      '2x1800Z3 r=1’40"Z1 +400Z3',
      '2x2000Z3 r=2’20"Z1',
    ],
  },
  {
    level: 3,
    totalMeters: 4000,
    photo: "4000Z3",
    rungs: [
      '8x500Z3 r=20"Z1',
      '5x700Z3 r=25"Z1 +500Z3',
      '4x900Z3 r=30"Z1 +400Z3',
      '3x1100Z3 r=35"Z1 +700Z3',
      '3x1200Z3 r=40"Z1 +400Z3',
      "2x1500Z3 r=1’Z1 +1000Z3",
      '2x1600Z3 r=1’10"Z1 +800Z3',
      '2x1700Z3 r=1’40"Z1 +600Z3',
      '2x2000Z3 r=2’20"Z1',
    ],
  },
  {
    level: 4,
    totalMeters: 5000,
    photo: "5000Z3",
    rungs: [
      '16x300Z3 r=20"Z1 +200Z3',
      '12x400Z3 r=25"Z1 +200Z3',
      '10x500Z3 r=30"Z1',
      '8x600Z3 r=35"Z1 +200Z3',
      '6x750Z3 r=40"Z1 +500Z3',
      "5x1000Z3 r=1’Z1",
      '4x1200Z3 r=1’10"Z1 +200Z3',
      '3x1500Z3 r=1’40"Z1 +500Z3',
      '2x2500Z3 r=2’20"Z1',
    ],
  },
  {
    level: 5,
    totalMeters: 6000,
    photo: "6000Z3",
    rungs: [
      '15x400Z3 r=20"Z1',
      '12x500Z3 r=25"Z1',
      '10x600Z3 r=30"Z1',
      '8x750Z3 r=35"Z1',
      '6x1000Z3 r=40"Z1',
      "5x1200Z3 r=1’Z1",
      '4x1500Z3 r=1’10"Z1',
      '3x2000Z3 r=1’40"Z1',
      '2x3000Z3 r=2’20"Z1',
    ],
  },
  {
    level: 6,
    totalMeters: 7000,
    photo: "7000Z3",
    rungs: [
      '11x600Z3 r=20"Z1 +400Z3',
      '8x800Z3 r=25"Z1 +600Z3',
      '7x900Z3 r=30"Z1 +700Z3',
      '6x1100Z3 r=35"Z1 +400Z3',
      '5x1300Z3 r=40"Z1 +500Z3',
      "5x1400Z3 r=1’Z1",
      '3x2000Z3 r=1’10"Z1 +1000Z3',
      '2x3000Z3 r=1’40"Z1 +1000Z3',
      '2x3500Z3 r=2’20"Z1',
    ],
  },
  {
    level: 7,
    totalMeters: 8000,
    photo: "8000Z3",
    rungs: [
      '16x500Z3 r=20"Z1',
      '11x700Z3 r=25"Z1 +300Z3',
      '9x900Z3 r=30"Z1',
      '7x1100Z3 r=35"Z1 +300Z3',
      '6x1300Z3 r=40"Z1 +200Z3',
      "5x1500Z3 r=1’Z1 +500Z3",
      '4x2000Z3 r=1’10"Z1',
      '3x2500Z3 r=1’40"Z1 +500Z3',
      '2x4000Z3 r=2’20"Z1',
    ],
  },
  {
    level: 9,
    totalMeters: 10000,
    photo: "10000Z3",
    rungs: [
      '20x500Z3 r=20"Z1',
      '14x700Z3 r=25"Z1 +200Z3',
      '12x800Z3 r=30"Z1 +400Z3',
      '10x1000Z3 r=35"Z1',
      '9x1100Z3 r=40"Z1',
      "6x1600Z3 r=1’Z1 +400Z3",
      '5x2000Z3 r=1’10"Z1',
      '3x3000Z3 r=1’40"Z1 +1000Z3',
      '2x5000Z3 r=2’20"Z1',
    ],
  },
];

function buildClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

interface ValidatedRung {
  variationIndex: number;
  description: string;
  structure: WorkoutStructure;
  structureStatus: string;
  volume: number;
  hardness: number;
}

/**
 * La ley dura del doc, re-verificada en cada pasada: parseo limpio, volumen
 * ±3 %, <30 repeticiones (tope real 28), dureza estrictamente monótona y la
 * foto (parseada del texto esperado) rematando en 1,0. Si algo falla, el
 * script no propone NADA para ese nivel: aborta entero.
 */
function validateLevel(seed: LevelSeed): ValidatedRung[] {
  const out: ValidatedRung[] = [];
  let prevHardness = -1;

  const texts = [...seed.rungs, seed.photo];
  for (let i = 0; i < texts.length; i++) {
    const vi = i + 1;
    const text = texts[i]!;
    const parsed = parseWorkoutDescription(text, "carrera");
    if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
      throw new Error(`N${seed.level} p${vi} no parsea limpio (${parsed.status}): ${JSON.stringify(text)}`);
    }
    const m = measureHardness(parsed.structure);
    if (!m.measurable || m.unit !== "m") {
      throw new Error(`N${seed.level} p${vi} no es medible en metros: ${JSON.stringify(text)}`);
    }
    const dev = Math.abs(m.zoneSeconds - seed.totalMeters) / seed.totalMeters;
    if (dev > 0.03) {
      throw new Error(
        `N${seed.level} p${vi}: volumen ${m.zoneSeconds} fuera de ±3% de ${seed.totalMeters}`,
      );
    }
    for (const rep of text.matchAll(/(\d+)\s*[x×]/gi)) {
      if (Number(rep[1]) > 28) throw new Error(`N${seed.level} p${vi}: ${rep[1]} repeticiones (tope 28)`);
    }
    if (m.hardness <= prevHardness) {
      throw new Error(`N${seed.level}: dureza no monótona en p${vi} (${m.hardness.toFixed(4)})`);
    }
    prevHardness = m.hardness;
    if (vi === 10 && m.hardness !== 1) {
      throw new Error(`N${seed.level}: la foto debería medir 1,0 y mide ${m.hardness.toFixed(4)}`);
    }
    if (vi <= 9) {
      out.push({
        variationIndex: vi,
        description: text,
        structure: parsed.structure,
        structureStatus: parsed.status,
        volume: m.zoneSeconds,
        hardness: m.hardness,
      });
    }
  }
  return out;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const backupPath =
    process.argv.find((a) => a.startsWith("--backup="))?.slice("--backup=".length) ??
    path.join(process.cwd(), `columna-z3-mantenimiento.backup.${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);

  console.log("═══════════════════════════════════════════════════════════════════════");
  console.log(`CIERRE COLUMNA carrera Z3 · mantenimiento — modo: ${apply ? "APPLY (escribe)" : "DRY RUN (no escribe nada)"}`);
  console.log("═══════════════════════════════════════════════════════════════════════");

  const db = buildClient();

  // Coordenadas → bloques. Se resuelven por código, no por id a pelo.
  const { data: zone, error: zErr } = await db
    .from("zones")
    .select("id")
    .eq("discipline_id", DISCIPLINE_CARRERA)
    .eq("code", ZONE_CODE)
    .single();
  if (zErr || !zone) throw new Error(`No resuelvo la zona ${ZONE_CODE} de carrera: ${zErr?.message}`);
  const { data: objective, error: oErr } = await db
    .from("objectives")
    .select("id")
    .eq("code", OBJECTIVE_CODE)
    .single();
  if (oErr || !objective) throw new Error(`No resuelvo el objetivo ${OBJECTIVE_CODE}: ${oErr?.message}`);

  const levelIds = LEVELS.map((l) => l.level);
  const { data: blocks, error: bErr } = await db
    .from("workout_blocks")
    .select("id, level_id")
    .eq("discipline_id", DISCIPLINE_CARRERA)
    .eq("zone_id", zone.id)
    .eq("objective_id", objective.id)
    .in("level_id", levelIds);
  if (bErr) throw new Error(`leyendo bloques: ${bErr.message}`);
  const blockByLevel = new Map((blocks ?? []).map((b) => [b.level_id, b.id]));
  const missingLevels = levelIds.filter((l) => !blockByLevel.has(l));
  if (missingLevels.length > 0) {
    throw new Error(`ABORTADO: faltan los bloques de los niveles ${missingLevels.join(", ")}`);
  }
  const blockIds = [...blockByLevel.values()];

  const { data: existingRaw, error: wErr } = await db
    .from("workouts")
    .select("*")
    .in("block_id", blockIds)
    .order("block_id")
    .order("variation_index");
  if (wErr) throw new Error(`leyendo workouts existentes: ${wErr.message}`);
  const existing = existingRaw ?? [];

  /* ── Guardián: la foto del coach debe estar en el índice 10 ─────────────
   * Si un bloque tuviera su único entreno (source NULL) en otro índice habría
   * que recolocarlo ANTES de sembrar — pero eso NO lo hace este script en
   * silencio: aborta y lo cuenta, porque mover material del coach se decide
   * mirándolo. Verificado al redactar el doc: las 8 fotos están en el 10. */
  const problems: string[] = [];
  for (const seed of LEVELS) {
    const blockId = blockByLevel.get(seed.level)!;
    const rows = existing.filter((w) => w.block_id === blockId);
    const photo = rows.find((w) => w.variation_index === 10);
    if (!photo) {
      const stray = rows.find((w) => w.source === null);
      problems.push(
        `bloque ${blockId} (N${seed.level}): la foto no está en el índice 10` +
          (stray ? ` — hay material del coach en el índice ${stray.variation_index} (workout ${stray.id}); recolócalo a mano antes de sembrar` : ""),
      );
      continue;
    }
    if (photo.source !== null) {
      problems.push(`bloque ${blockId} (N${seed.level}): el índice 10 no es material del coach (source=${JSON.stringify(photo.source)})`);
    }
    if (photo.description !== seed.photo) {
      problems.push(
        `bloque ${blockId} (N${seed.level}): la foto dice ${JSON.stringify(photo.description)} y se esperaba ${JSON.stringify(seed.photo)}`,
      );
    }
  }
  if (problems.length > 0) {
    throw new Error(`ABORTADO, la columna no está como se documentó:\n  - ${problems.join("\n  - ")}`);
  }
  console.log(`Fotos verificadas: ${LEVELS.length}/8 bloques con la foto del coach en el índice 10.`);

  /* ── Validación de la propuesta (ley dura, re-medida en cada pasada) ──── */
  const payload: Array<Record<string, unknown>> = [];
  let skippedSame = 0;
  const conflicts: string[] = [];

  for (const seed of LEVELS) {
    const blockId = blockByLevel.get(seed.level)!;
    const validated = validateLevel(seed);
    const rows = existing.filter((w) => w.block_id === blockId);
    console.log(`\nN${seed.level} · bloque ${blockId} · foto ${seed.photo}`);
    for (const r of validated) {
      const taken = rows.find((w) => w.variation_index === r.variationIndex);
      if (taken) {
        if (taken.description === r.description) {
          skippedSame++;
          console.log(`  = p${r.variationIndex} ya sembrado (idempotente): ${taken.description}`);
        } else {
          conflicts.push(
            `bloque ${blockId} p${r.variationIndex}: existe ${JSON.stringify(taken.description)} (workout ${taken.id}) y la propuesta era ${JSON.stringify(r.description)} — NO se pisa`,
          );
          console.log(`  ! p${r.variationIndex} OCUPADO con otro texto (no se pisa): ${taken.description}`);
        }
        continue;
      }
      console.log(
        `  + p${r.variationIndex} ${r.description.padEnd(34)} vol=${r.volume} dureza=${r.hardness.toFixed(4)}`,
      );
      payload.push({
        block_id: blockId,
        variation_index: r.variationIndex,
        description: r.description,
        structure: r.structure,
        structure_status: r.structureStatus,
        source: SOURCE,
        peldano_locked: false,
      });
    }
  }

  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log(`Peldaños a insertar: ${payload.length} · ya sembrados iguales: ${skippedSame} · conflictos: ${conflicts.length}`);
  for (const c of conflicts) console.log(`  ! ${c}`);

  if (!apply) {
    console.log("\nDRY RUN — nada se ha escrito. Relanza con --apply para aplicar.");
    console.log("═══════════════════════════════════════════════════════════════════════");
    return;
  }

  if (payload.length === 0) {
    console.log("\nNada que insertar (todo sembrado ya). No se escribe backup.");
    return;
  }

  // Backup previo de TODO lo que hay en los 8 bloques (una fila JSON por línea).
  writeFileSync(backupPath, existing.map((w) => JSON.stringify(w)).join("\n") + "\n", "utf8");
  console.log(`\nBackup de ${existing.length} filas → ${backupPath}`);

  let written = 0;
  for (let i = 0; i < payload.length; i += 100) {
    const batch = payload.slice(i, i + 100);
    const { error } = await db.from("workouts").insert(batch as never);
    if (error) throw new Error(`insertando peldaños (lote ${i}): ${error.message}`);
    written += batch.length;
    process.stdout.write(`\r  insertados ${written}/${payload.length}`);
  }
  process.stdout.write("\n");

  console.log("\nHECHO. Ahora refresca las columnas derivadas:");
  console.log("  npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts");
  console.log("═══════════════════════════════════════════════════════════════════════");
}

main().catch((err) => {
  console.error("\nError fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
