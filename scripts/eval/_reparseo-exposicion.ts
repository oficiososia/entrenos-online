/**
 * LA EXPOSICIÓN VIVA DEL RE-PARSEO AL GUARDAR, fila a fila.
 *
 * Guardar una celda RE-PARSEA su texto y escribe el resultado encima de la
 * `structure` guardada. Este script mide, sobre las 3.416 filas del catálogo
 * (paginado con `.range()`), CUÁNTAS cambiarían si alguien las guardara HOY sin
 * tocar una letra, y las parte en las dos poblaciones que importan:
 *
 *   BLOQUEADA — `perdidaAlGuardar` salta (el re-parseo ENCOGE la estructura).
 *               El guardado se para y se le da el número. Ya estaba cubierto
 *               desde el 2026-08-14.
 *   SILENCIOSA — la estructura sale DISTINTA pero no MENOR. `perdidaAlGuardar`
 *               es unidireccional a propósito, así que esto pasaba sin avisar.
 *               Es el hueco que cierra la regla «si el texto no cambia, manda
 *               la guardada» (lib/library/catalog-cell-core.ts).
 *
 * SOLO LECTURA: no escribe nada en la base.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_reparseo-exposicion.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { mismaEstructura, perdidaAlGuardar } from "@/lib/workouts/structure-loss";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const PAGINA = 1000;
const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

interface Fila {
  id: number;
  block_id: number;
  variation_index: number;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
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

const disciplinaDeCodigo = (c: string) =>
  c === "swim" ? "natacion" : c === "bike" ? "ciclismo" : c === "run" ? "carrera" : c;

async function main() {
  const filas = await leerTodo<Fila>(
    "workouts",
    "id, block_id, variation_index, description, structure, structure_status",
  );
  const bloques = await leerTodo<{ id: number; zone_id: number | null; discipline_id: number | null }>(
    "workout_blocks",
    "id, zone_id, discipline_id",
  );
  const { data: zonas } = await db.from("zones").select("id, code");
  const { data: discs } = await db.from("disciplines").select("id, code");
  const zc = new Map((zonas ?? []).map((z) => [z.id, z.code]));
  const dc = new Map((discs ?? []).map((d) => [d.id, d.code]));
  const meta = new Map(
    bloques.map((b) => [
      b.id,
      {
        zona: b.zone_id != null ? zc.get(b.zone_id) : undefined,
        disc: disciplinaDeCodigo(b.discipline_id != null ? (dc.get(b.discipline_id) ?? "?") : "?"),
      },
    ]),
  );

  const bloqueada: Array<{ id: number; coord: string; desc: string; resumen: string }> = [];
  const silenciosa: Array<{ id: number; coord: string; desc: string; que: string[] }> = [];
  let distintas = 0;

  for (const f of filas) {
    const m = meta.get(f.block_id);
    const guardada = f.structure as WorkoutStructure | null;
    const p = parseWorkoutDescription(f.description ?? "", m?.disc ?? "ciclismo");
    if (mismaEstructura(guardada, p.structure)) continue;
    distintas++;
    const coord = `${m?.disc}·${m?.zona}·b${f.block_id}·v${f.variation_index}`;
    const desc = (f.description ?? "").slice(0, 62);

    const perdida = perdidaAlGuardar(guardada, p.structure);
    if (perdida) {
      bloqueada.push({ id: f.id, coord, desc, resumen: perdida.resumen });
      continue;
    }
    // No pierde cantidad. ¿Cambia la MEDIDA?
    const mG = measureHardness(guardada, { cellZone: m?.zona });
    const mR = measureHardness(p.structure, { cellZone: m?.zona });
    const que: string[] = [];
    const d = (a: number, b: number) => Math.abs(a - b) > 1e-9;
    if (mG.measurable !== mR.measurable) que.push(`medible ${mG.measurable}→${mR.measurable}`);
    if (d(mG.zoneSeconds, mR.zoneSeconds)) que.push(`zona ${mG.zoneSeconds}→${mR.zoneSeconds}`);
    if (d(mG.recoverySeconds, mR.recoverySeconds)) que.push(`desc ${mG.recoverySeconds}→${mR.recoverySeconds}`);
    if (d(mG.pieces, mR.pieces)) que.push(`piezas ${mG.pieces}→${mR.pieces}`);
    if (d(mG.continuity, mR.continuity)) que.push(`cont ${mG.continuity.toFixed(3)}→${mR.continuity.toFixed(3)}`);
    if (d(mG.hardness, mR.hardness)) que.push(`dureza ${mG.hardness.toFixed(3)}→${mR.hardness.toFixed(3)}`);
    if (f.structure_status === "manual") que.push("status manual→" + p.status);
    silenciosa.push({ id: f.id, coord, desc, que });
  }

  const pct = (n: number) => `${((n / filas.length) * 100).toFixed(1)}%`;
  console.log(`workouts: ${filas.length}`);
  console.log(`\nfilas cuya structure sale DISTINTA al re-parsear su propio texto: ${distintas} (${pct(distintas)})`);
  console.log(`  · BLOQUEADAS hoy por perdidaAlGuardar (el re-parseo ENCOGE): ${bloqueada.length}`);
  console.log(`  · SILENCIOSAS (distinta pero no menor — el hueco):          ${silenciosa.length}`);

  const conMedidaCambiada = silenciosa.filter((s) => s.que.some((q) => !q.startsWith("status")));
  console.log(`      de ellas, con la MEDIDA cambiada:                      ${conMedidaCambiada.length}`);
  console.log(`      de ellas, solo riqueza/forma sin mover la medida:      ${silenciosa.length - conMedidaCambiada.length}`);

  console.log(`\n── LAS BLOQUEADAS (el guardado se para y se le da el número) ────────────`);
  for (const b of bloqueada.slice(0, 30)) {
    console.log(`  ${String(b.id).padStart(5)} ${b.coord.padEnd(26)} ${b.resumen}`);
    console.log(`        ${JSON.stringify(b.desc)}`);
  }
  if (bloqueada.length > 30) console.log(`  … y ${bloqueada.length - 30} más.`);

  console.log(`\n── LAS SILENCIOSAS con la medida cambiada (lo que se perdía sin avisar) ──`);
  for (const s of conMedidaCambiada) {
    console.log(`  ${String(s.id).padStart(5)} ${s.coord.padEnd(26)} ${s.que.join(" · ")}`);
    console.log(`        ${JSON.stringify(s.desc)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
