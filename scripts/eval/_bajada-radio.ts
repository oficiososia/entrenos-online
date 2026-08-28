/**
 * EL RADIO DE «LO DE LA BAJADA», sobre TODO el catálogo.
 *
 * Mide, sobre las 3.416 filas de `workouts` (paginado con `.range()`, porque
 * el tope de mil filas de PostgREST no avisa cuando corta):
 *
 *   1. lo PERSISTIDO  vs  la medida viva desde la `structure` GUARDADA
 *      (es lo que compara `scripts/verify-hardness-metrics.ts`);
 *   2. la medida viva desde la `structure` guardada  vs  desde el RE-PARSEO
 *      de su descripción (¿qué se pierde o se gana al re-parsear?);
 *   3. el efecto sobre SU ORDEN: Spearman entre la dureza y el
 *      `variation_index` que él dio, sobre sus escaleras de >=8 peldaños
 *      (misma vara que `scripts/eval/_fuera-de-zona-orden.ts`).
 *
 * SOLO LECTURA: no escribe nada en la base.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_bajada-radio.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { measureHardness, type HardnessMetrics } from "@/lib/workouts/hardness";
import { computeWorkoutHardnessPatch, workoutHardnessPatchesEqual } from "@/lib/workouts/hardness-metrics";
import { mismaEstructura } from "@/lib/workouts/structure-loss";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

const PAGINA = 1000;
const MIN_RUNGS = 8;

const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

function spearman(values: number[]): number {
  const n = values.length;
  if (n < 3) return NaN;
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && sorted[j + 1]!.v === sorted[i]!.v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[sorted[k]!.i] = avg;
    i = j + 1;
  }
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let k = 0; k < n; k++) {
    num += (k + 1 - (n + 1) / 2) * (ranks[k]! - (n + 1) / 2);
    dx += (k + 1 - (n + 1) / 2) ** 2;
    dy += (ranks[k]! - (n + 1) / 2) ** 2;
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : NaN;
}

interface Fila {
  id: number;
  block_id: number;
  variation_index: number;
  description: string | null;
  structure: unknown;
  measure_unit: string | null;
  zone_amount: number | null;
  recovery_amount: number | null;
  longest_bout: number | null;
  pieces: number | null;
  density: number | null;
  continuity: number | null;
  hardness: number | null;
  metrics_computed_at: string | null;
}

async function leerTodo<T>(tabla: "workouts" | "workout_blocks", cols: string): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGINA) {
    const { data, error } = await db.from(tabla).select(cols).order("id").range(from, from + PAGINA - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const page = (data ?? []) as unknown as T[];
    all.push(...page);
    if (page.length < PAGINA) break;
  }
  return all;
}

function rests(steps: readonly Step[], acc: Step[] = []): Step[] {
  for (const s of steps) {
    if (s.type === "rest") acc.push(s);
    if (s.children) rests(s.children, acc);
  }
  return acc;
}

const disciplinaDeCodigo = (c: string) =>
  c === "swim" ? "natacion" : c === "bike" ? "ciclismo" : c === "run" ? "carrera" : c;

async function main() {
  const filas = await leerTodo<Fila>(
    "workouts",
    "id, block_id, variation_index, description, structure, measure_unit, zone_amount, recovery_amount, longest_bout, pieces, density, continuity, hardness, metrics_computed_at",
  );
  const bloques = await leerTodo<{ id: number; zone_id: number | null; discipline_id: number | null }>(
    "workout_blocks",
    "id, zone_id, discipline_id",
  );
  const { data: zonas } = await db.from("zones").select("id, code");
  const { data: discs } = await db.from("disciplines").select("id, code");
  const zc = new Map((zonas ?? []).map((z) => [z.id, z.code]));
  const dc = new Map((discs ?? []).map((d) => [d.id, d.code]));
  const zonaDeBloque = new Map(bloques.map((b) => [b.id, b.zone_id != null ? zc.get(b.zone_id) : undefined]));
  const discDeBloque = new Map(bloques.map((b) => [b.id, b.discipline_id != null ? dc.get(b.discipline_id) : undefined]));

  console.log(`workouts: ${filas.length} · workout_blocks: ${bloques.length}\n`);

  const desincronizadas: Array<{ id: number; block: number; campos: string[] }> = [];
  const estructuraDistinta: number[] = [];
  const medidaDistinta: Array<{
    id: number;
    block: number;
    coord: string;
    desc: string;
    g: HardnessMetrics;
    r: HardnessMetrics;
    campos: string[];
  }> = [];
  const conRelleno: number[] = [];

  const vivas = new Map<number, HardnessMetrics>();
  const reparseadas = new Map<number, HardnessMetrics>();

  for (const f of filas) {
    const cellZone = zonaDeBloque.get(f.block_id);
    const disc = disciplinaDeCodigo(discDeBloque.get(f.block_id) ?? "ciclismo");
    const guardada = f.structure as WorkoutStructure | null;
    const mG = measureHardness(guardada, { cellZone });
    vivas.set(f.id, mG);

    if (f.metrics_computed_at != null) {
      const fresh = computeWorkoutHardnessPatch(guardada, { cellZone });
      const cur = {
        measure_unit: f.measure_unit as "s" | "m" | null,
        zone_amount: f.zone_amount,
        recovery_amount: f.recovery_amount,
        longest_bout: f.longest_bout,
        pieces: f.pieces,
        density: f.density,
        continuity: f.continuity,
        hardness: f.hardness,
      };
      if (!workoutHardnessPatchesEqual(cur, fresh)) {
        const campos: string[] = [];
        const dd = (a: number | null, b: number | null) =>
          a === null || b === null ? a !== b : Math.abs(a - b) > 1e-9;
        if (cur.measure_unit !== fresh.measure_unit) campos.push("measure_unit");
        if (dd(cur.zone_amount, fresh.zone_amount)) campos.push("zone_amount");
        if (dd(cur.recovery_amount, fresh.recovery_amount)) campos.push("recovery_amount");
        if (dd(cur.longest_bout, fresh.longest_bout)) campos.push("longest_bout");
        if (dd(cur.pieces, fresh.pieces)) campos.push("pieces");
        if (dd(cur.density, fresh.density)) campos.push("density");
        if (dd(cur.continuity, fresh.continuity)) campos.push("continuity");
        if (dd(cur.hardness, fresh.hardness)) campos.push("hardness");
        desincronizadas.push({ id: f.id, block: f.block_id, campos });
      }
    }

    if (
      guardada?.steps &&
      rests(guardada.steps).some(
        (s) => (s as { distance_m?: number }).distance_m === 1 && (s as { duration_s?: number }).duration_s == null,
      )
    ) {
      conRelleno.push(f.id);
    }

    const p = parseWorkoutDescription(f.description ?? "", disc);
    const mR = measureHardness(p.structure, { cellZone });
    reparseadas.set(f.id, mR);
    // `mismaEstructura` y NO `JSON.stringify`: Postgres devuelve el jsonb con
    // SU orden de claves, y comparar en crudo decia que habian cambiado las
    // 3.416 de 3.416 cuando no habia cambiado ninguna.
    if (!mismaEstructura(guardada, p.structure)) estructuraDistinta.push(f.id);

    const campos: string[] = [];
    const d = (a: number, b: number) => Math.abs(a - b) > 1e-9;
    if (mG.measurable !== mR.measurable) campos.push("measurable");
    if (mG.unit !== mR.unit) campos.push("unit");
    if (d(mG.zoneSeconds, mR.zoneSeconds)) campos.push("zone_amount");
    if (d(mG.recoverySeconds, mR.recoverySeconds)) campos.push("recovery_amount");
    if (d(mG.longestBoutSeconds, mR.longestBoutSeconds)) campos.push("longest_bout");
    if (d(mG.pieces, mR.pieces)) campos.push("pieces");
    if (d(mG.density, mR.density)) campos.push("density");
    if (d(mG.continuity, mR.continuity)) campos.push("continuity");
    if (d(mG.hardness, mR.hardness)) campos.push("hardness");
    if (campos.length > 0) {
      medidaDistinta.push({
        id: f.id,
        block: f.block_id,
        coord: `${disc}·${cellZone ?? "?"}`,
        desc: (f.description ?? "").slice(0, 56),
        g: mG,
        r: mR,
        campos,
      });
    }
  }

  console.log("── 1. PERSISTIDO vs medida viva desde la structure GUARDADA ─────────────");
  console.log(`   desincronizadas: ${desincronizadas.length} de ${filas.length}`);
  for (const m of desincronizadas) console.log(`     x ${m.id} (block ${m.block}): ${m.campos.join(", ")}`);

  console.log("\n── 2. structure GUARDADA vs RE-PARSEO de su descripción ─────────────────");
  console.log(
    `   filas con la structure DISTINTA al re-parsear: ${estructuraDistinta.length} de ${filas.length} (${((estructuraDistinta.length / filas.length) * 100).toFixed(1)}%)`,
  );
  console.log(`   filas con el relleno viejo rest{distance_m:1}:  ${conRelleno.length}`);
  console.log(`   filas cuya MEDIDA cambia al re-parsear:         ${medidaDistinta.length}`);
  const porCampo = new Map<string, number>();
  for (const m of medidaDistinta) for (const c of m.campos) porCampo.set(c, (porCampo.get(c) ?? 0) + 1);
  for (const [c, n] of [...porCampo].sort((a, b) => b[1] - a[1])) console.log(`     ${c.padEnd(16)} ${n}`);
  console.log("\n   las que cambian de medida, una a una:");
  for (const m of medidaDistinta.slice(0, 90)) {
    console.log(`     ${String(m.id).padStart(5)} b${String(m.block).padStart(3)} ${m.coord.padEnd(18)} ${m.campos.join(",")}`);
    console.log(`           ${JSON.stringify(m.desc)}`);
    console.log(
      `           GUARD: zona ${m.g.zoneSeconds} desc ${m.g.recoverySeconds} piezas ${m.g.pieces} cont ${m.g.continuity.toFixed(4)} dur ${m.g.hardness.toFixed(4)}`,
    );
    console.log(
      `           REPAR: zona ${m.r.zoneSeconds} desc ${m.r.recoverySeconds} piezas ${m.r.pieces} cont ${m.r.continuity.toFixed(4)} dur ${m.r.hardness.toFixed(4)}`,
    );
  }
  if (medidaDistinta.length > 90) console.log(`     … y ${medidaDistinta.length - 90} más.`);

  const porBloque = new Map<number, Fila[]>();
  for (const f of filas) {
    const l = porBloque.get(f.block_id) ?? [];
    l.push(f);
    porBloque.set(f.block_id, l);
  }
  let nEsc = 0;
  let sumaG = 0;
  let sumaR = 0;
  let nG = 0;
  let nR = 0;
  let mejora = 0;
  let empeora = 0;
  let igual = 0;
  const perfectasG: number[] = [];
  const perfectasR: number[] = [];
  for (const [, rows0] of porBloque) {
    const rows = [...rows0].sort((a, b) => a.variation_index - b.variation_index);
    if (rows.length < MIN_RUNGS) continue;
    const mG = rows.map((r) => vivas.get(r.id)!);
    const mR = rows.map((r) => reparseadas.get(r.id)!);
    if (mG.filter((m) => m.measurable).length < MIN_RUNGS) continue;
    nEsc++;
    const rG = spearman(mG.map((m) => m.hardness));
    const rR = spearman(mR.map((m) => m.hardness));
    if (Number.isFinite(rG)) {
      sumaG += rG;
      nG++;
      if (Math.abs(rG - 1) < 1e-9) perfectasG.push(rows[0]!.block_id);
    }
    if (Number.isFinite(rR)) {
      sumaR += rR;
      nR++;
      if (Math.abs(rR - 1) < 1e-9) perfectasR.push(rows[0]!.block_id);
    }
    if (Number.isFinite(rG) && Number.isFinite(rR)) {
      if (rR > rG + 1e-9) mejora++;
      else if (rR < rG - 1e-9) empeora++;
      else igual++;
    }
  }
  console.log("\n── 3. SU ORDEN — Spearman(dureza, variation_index) sobre sus escaleras ──");
  console.log(`   escaleras de >=${MIN_RUNGS} peldaños medibles: ${nEsc}`);
  console.log(`   rho con la structure GUARDADA   : ${(sumaG / nG).toFixed(4)}   (n=${nG})`);
  console.log(`   rho con la structure REPARSEADA : ${(sumaR / nR).toFixed(4)}   (n=${nR})`);
  console.log(`   escalera a escalera: mejora ${mejora} · empeora ${empeora} · igual ${igual}`);
  console.log(`   escaleras perfectas (rho=1): ${perfectasG.length} -> ${perfectasR.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
