/**
 * scripts/seed-columna-z3-activar.ts — cierre de la columna carrera Z3 ·
 * desarrollo_activar: siembra los peldaños 1–9 de los niveles N1–N7 y N9
 * (bloques con solo la foto final del coach en variation_index=10).
 *
 * CONTEXTO — ver
 * `docs/specs/autoria-directa-entrenador/cierre-columna-z3-activar.md`.
 * El coach autorizó cerrar la columna calcando la escalera bendecida del N8
 * (bloque 8): mismo volumen en todas las variaciones (±3 %), piezas que se
 * funden, descansos 25″→1′30″→1′ en Z1, remate asimétrico en dos trozos y la
 * foto del coach como peldaño 10. La dureza de cada peldaño está MEDIDA con
 * `lib/workouts/hardness` y la curva es estrictamente monótona en los 8
 * niveles; este script re-verifica todo eso en cada pasada.
 *
 * QUÉ NO TOCA: los peldaños 10 (la foto del coach, `source` NULL) ni el
 * bloque 8 (N8, ya completo) ni el bloque 10 (N10, doctrina en obras). Si la
 * foto de algún bloque no estuviera en el índice 10, ABORTA sin escribir
 * (verificado 2026-08-04: las 8 fotos están en el 10 — workouts 1441, 1533,
 * 1634, 1737, 1840, 1943, 2044, 2250).
 *
 * IDEMPOTENTE: los índices ya ocupados se saltan (respeta
 * UNIQUE(block_id, variation_index)); correr dos veces no duplica nada. Una
 * fila existente con texto DISTINTO al propuesto no se pisa jamás: se avisa.
 *
 * USO (por defecto NO escribe — este contenido lo revisa el coach en la UI):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/seed-columna-z3-activar.ts
 *   ... scripts/seed-columna-z3-activar.ts --apply
 *
 * Flags:
 *   --apply           escribe de verdad. Antes vuelca un backup .jsonl con
 *                     TODAS las filas actuales de los 8 bloques.
 *   --backup=<ruta>   ruta del backup (por defecto
 *                     columna-z3-activar.backup.<timestamp>.jsonl en el cwd).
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
const OBJECTIVE_CODE = "desarrollo_activar";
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
 * de segundos rectas ("), como en la escalera bendecida del bloque 8.
 */
const LEVELS: LevelSeed[] = [
  {
    level: 1,
    totalMeters: 7000,
    photo: "7000Z3",
    rungs: [
      '23x300Z3 r=25"Z1',
      '17x400Z3 r=30"Z1 +200Z3',
      '14x500Z3 r=35"Z1',
      '10x700Z3 r=40"Z1',
      '7x1000Z3 r=45"Z1',
      '5x1200Z3 r=50"Z1 +1000Z3',
      "4x1500Z3 r=1’Z1 +1000Z3",
      '4000+3000Z3 r=1’30"Z1',
      "4500+2500Z3 r=1’Z1",
    ],
  },
  {
    level: 2,
    totalMeters: 8000,
    photo: "8000Z3",
    rungs: [
      '27x300Z3 r=25"Z1',
      '20x400Z3 r=30"Z1',
      '13x600Z3 r=35"Z1 +200Z3',
      '10x800Z3 r=40"Z1',
      '8x1000Z3 r=45"Z1',
      '6x1200Z3 r=50"Z1 +800Z3',
      "5x1600Z3 r=1’Z1",
      '4500+3500Z3 r=1’30"Z1',
      "5000+3000Z3 r=1’Z1",
    ],
  },
  {
    level: 3,
    totalMeters: 9000,
    photo: "9000Z3",
    rungs: [
      '22x400Z3 r=25"Z1 +200Z3',
      '18x500Z3 r=30"Z1',
      '12x750Z3 r=35"Z1',
      '10x900Z3 r=40"Z1',
      '7x1200Z3 r=45"Z1 +600Z3',
      '6x1500Z3 r=50"Z1',
      "4x2000Z3 r=1’Z1 +1000Z3",
      '5000+4000Z3 r=1’30"Z1',
      "5500+3500Z3 r=1’Z1",
    ],
  },
  {
    level: 4,
    totalMeters: 11000,
    photo: "11000Z3",
    rungs: [
      '22x500Z3 r=25"Z1',
      '18x600Z3 r=30"Z1 +200Z3',
      '13x800Z3 r=35"Z1 +600Z3',
      '10x1100Z3 r=40"Z1',
      '7x1500Z3 r=45"Z1 +500Z3',
      '5x2000Z3 r=50"Z1 +1000Z3',
      "4x2500Z3 r=1’Z1 +1000Z3",
      '6000+5000Z3 r=1’30"Z1',
      "7000+4000Z3 r=1’Z1",
    ],
  },
  {
    level: 5,
    totalMeters: 13000,
    photo: "13000Z3",
    rungs: [
      '26x500Z3 r=25"Z1',
      '18x700Z3 r=30"Z1 +400Z3',
      '13x1000Z3 r=35"Z1',
      '10x1300Z3 r=40"Z1',
      '8x1500Z3 r=45"Z1 +1000Z3',
      '6x2000Z3 r=50"Z1 +1000Z3',
      "4x3000Z3 r=1’Z1 +1000Z3",
      '7000+6000Z3 r=1’30"Z1',
      "8000+5000Z3 r=1’Z1",
    ],
  },
  {
    level: 6,
    totalMeters: 15000,
    photo: "15000Z3",
    rungs: [
      '25x600Z3 r=25"Z1',
      '18x800Z3 r=30"Z1 +600Z3',
      '12x1200Z3 r=35"Z1 +600Z3',
      '10x1500Z3 r=40"Z1',
      '7x2000Z3 r=45"Z1 +1000Z3',
      '6x2500Z3 r=50"Z1',
      "5x3000Z3 r=1’Z1",
      '8000+7000Z3 r=1’30"Z1',
      "9500+5500Z3 r=1’Z1",
    ],
  },
  {
    level: 7,
    totalMeters: 17000,
    photo: "17000Z3",
    rungs: [
      '24x700Z3 r=25"Z1',
      '19x900Z3 r=30"Z1',
      '13x1300Z3 r=35"Z1',
      '9x1800Z3 r=40"Z1 +800Z3',
      '7x2200Z3 r=45"Z1 +1600Z3',
      '6x2700Z3 r=50"Z1 +800Z3',
      "4x3500Z3 r=1’Z1 +3000Z3",
      '9000+8000Z3 r=1’30"Z1',
      "11000+6000Z3 r=1’Z1",
    ],
  },
  {
    level: 9,
    totalMeters: 21000,
    photo: "21000Z3",
    rungs: [
      '23x900Z3 r=25"Z1',
      '19x1100Z3 r=30"Z1',
      '13x1600Z3 r=35"Z1',
      '9x2200Z3 r=40"Z1 +1200Z3',
      '7x2800Z3 r=45"Z1 +1400Z3',
      '6x3500Z3 r=50"Z1',
      "4x4500Z3 r=1’Z1 +3000Z3",
      '11000+10000Z3 r=1’30"Z1',
      "13000+8000Z3 r=1’Z1",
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
    path.join(process.cwd(), `columna-z3-activar.backup.${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);

  console.log("═══════════════════════════════════════════════════════════════════════");
  console.log(`CIERRE COLUMNA carrera Z3 · desarrollo_activar — modo: ${apply ? "APPLY (escribe)" : "DRY RUN (no escribe nada)"}`);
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
