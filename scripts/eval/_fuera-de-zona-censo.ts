/**
 * CENSO: ¿cuánto TRABAJO FUERA DE ZONA se está contando como RECUPERACIÓN?
 *
 * `measureHardness` manda a `recoverySeconds` todo tramo que no esté en la
 * zona objetivo — incluidos los tramos de TRABAJO etiquetados con otra zona
 * (`6x50Z5` dentro de una celda Z6). Este script mide, SOLO LECTURA y sobre el
 * catálogo entero paginado, cuántos entrenos tienen ese trabajo y cuánto pesa.
 *
 * No cambia nada. No escribe nada.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness, inferTargetZone } from "@/lib/workouts/hardness";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

interface Fila {
  id: number;
  description: string | null;
  structure: unknown;
  variation_index: number | null;
  block_id: number | null;
  pieces: number | null;
  continuity: number | null;
  hardness: number | null;
  density: number | null;
  zone_amount: number | null;
  recovery_amount: number | null;
  measure_unit: string | null;
  metrics_computed_at: string | null;
}

async function leerTodo(): Promise<Fila[]> {
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, block_id, pieces, continuity, hardness, density, zone_amount, recovery_amount, measure_unit, metrics_computed_at",
      )
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

/** Coordenada (disciplina·zona·objetivo·nivel) de cada block_id. */
async function leerBloques(): Promise<Map<number, { disc: string; zona: string; obj: string; n: number }>> {
  const map = new Map<number, { disc: string; zona: string; obj: string; n: number }>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)")
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>) {
      const g = (k: string, f: string) => (r[k] as never as Record<string, unknown>)[f];
      map.set(r["id"] as never as number, {
        disc: String(g("disciplines", "code")),
        zona: String(g("zones", "code")),
        obj: String(g("objectives", "code")),
        n: Number(g("athlete_levels", "n")),
      });
    }
    if (!data || data.length < PAGINA) break;
  }
  return map;
}

function zoneRank(z: string): number | null {
  const m = /^Z(\d+)$/i.exec(z.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Tramos de TRABAJO con ETIQUETA de zona reconocible distinta de la objetivo,
 * expandiendo los `repeat`. Devuelve la dosis total por zona.
 */
function trabajoFueraDeZona(
  steps: readonly Step[],
  target: string,
  unidad: "s" | "m",
): Map<string, { dosis: number; tramos: number; conSalida: number }> {
  const out = new Map<string, { dosis: number; tramos: number; conSalida: number }>();
  const tRank = zoneRank(target);
  const visit = (list: readonly Step[], veces: number) => {
    for (const s of list) {
      const k = s.type === "repeat" ? Math.max(1, s.reps ?? 1) : 1;
      if (s.children && s.children.length > 0) {
        visit(s.children, veces * k);
        continue;
      }
      if (s.type === "rest") continue;
      const z = s.target?.zone;
      if (typeof z !== "string") continue;
      const r = zoneRank(z);
      if (r === null || tRank === null) continue;
      if (r === tRank) continue;
      const amount = (unidad === "s" ? s.duration_s : s.distance_m) ?? 0;
      if (amount <= 0) continue;
      const prev = out.get(z) ?? { dosis: 0, tramos: 0, conSalida: 0 };
      prev.dosis += amount * veces;
      prev.tramos += veces;
      if (typeof s.send_off_s === "number" && s.send_off_s > 0) prev.conSalida += veces;
      out.set(z, prev);
    }
  };
  visit(steps, 1);
  return out;
}

async function main() {
  const [filas, bloques] = await Promise.all([leerTodo(), leerBloques()]);
  console.log(`workouts leídos: ${filas.length}`);
  const { count } = await db.from("workouts").select("id", { count: "exact", head: true });
  console.log(`count exacto:    ${count}\n`);

  let conStructure = 0;
  let medibles = 0;
  let conFuera = 0;
  const porZonaAjena = new Map<string, number>();
  const porCoord = new Map<string, number>();
  const casos: Array<{ id: number; coord: string; desc: string; target: string; fuera: string; recup: number; zona: number }> = [];

  // Las 113 sospechosas
  let planos = 0;
  const planosConFuera: number[] = [];
  const planosSinFuera: Array<{ id: number; desc: string; coord: string; medida: string }> = [];

  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st || !Array.isArray(st.steps) || st.steps.length === 0) continue;
    conStructure++;
    const coordB = f.block_id != null ? bloques.get(f.block_id) : undefined;
    const cellZone = coordB?.zona;
    const coord = coordB ? `${coordB.disc}·${coordB.zona}·${coordB.obj}·N${coordB.n}` : "(sin bloque)";

    const m = measureHardness(st, cellZone ? { cellZone } : undefined);

    const esPlano =
      f.pieces === 1 && Number(f.continuity) === 1 && Math.abs(Number(f.hardness) - 1) < 1e-9;

    if (!m.measurable) {
      if (esPlano) {
        planos++;
        planosSinFuera.push({
          id: f.id,
          desc: (f.description ?? "").slice(0, 90),
          coord,
          medida: "NO MEDIBLE al recalcular",
        });
      }
      continue;
    }
    medibles++;

    const target = inferTargetZone(st) ?? cellZone ?? "";
    const fuera = target ? trabajoFueraDeZona(st.steps, target, m.unit ?? "m") : new Map();

    if (esPlano) {
      planos++;
      if (fuera.size > 0) planosConFuera.push(f.id);
      else
        planosSinFuera.push({
          id: f.id,
          desc: (f.description ?? "").slice(0, 90),
          coord,
          medida: `piezas=${m.pieces} cont=${m.continuity.toFixed(3)} dur=${m.hardness.toFixed(3)} unit=${m.unit} zona=${Math.round(m.zoneSeconds)} recup=${Math.round(m.recoverySeconds)} fiable=${m.densityReliable}`,
        });
    }

    if (fuera.size === 0) continue;
    conFuera++;
    porCoord.set(coord, (porCoord.get(coord) ?? 0) + 1);
    const partes: string[] = [];
    for (const [z, v] of [...fuera].sort()) {
      porZonaAjena.set(z, (porZonaAjena.get(z) ?? 0) + 1);
      partes.push(`${z}:${Math.round(v.dosis)}${v.conSalida ? `(${v.conSalida} con C/)` : ""}`);
    }
    casos.push({
      id: f.id,
      coord,
      desc: (f.description ?? "").slice(0, 80),
      target,
      fuera: partes.join(" "),
      recup: m.recoverySeconds,
      zona: m.zoneSeconds,
    });
  }

  console.log(`con structure:      ${conStructure}`);
  console.log(`medibles:           ${medibles}`);
  console.log(
    `CON TRABAJO FUERA DE ZONA (etiquetado, no rest): ${conFuera}  (${((conFuera / medibles) * 100).toFixed(1)}% de los medibles)\n`,
  );

  console.log("zonas ajenas que aparecen (nº de entrenos):");
  for (const [z, n] of [...porZonaAjena].sort((a, b) => b[1] - a[1])) console.log(`  ${z}  ${n}`);

  console.log(`\ncoordenadas afectadas: ${porCoord.size}`);
  for (const [c, n] of [...porCoord].sort((a, b) => b[1] - a[1]).slice(0, 25))
    console.log(`  ${String(n).padStart(4)}  ${c}`);

  console.log(`\n─── LAS "PLANAS" (pieces=1, continuity=1, hardness=1) ───`);
  console.log(`  total en BD: ${planos}`);
  console.log(`  de ellas CON trabajo fuera de zona: ${planosConFuera.length}`);
  console.log(`  de ellas SIN trabajo fuera de zona: ${planosSinFuera.length}`);
  console.log(`  muestra de las SIN:`);
  for (const p of planosSinFuera.slice(0, 20))
    console.log(`    ${p.id} ${p.coord}\n       «${p.desc}»\n       ${p.medida}`);

  console.log(`\n─── MUESTRA de entrenos con trabajo fuera de zona ───`);
  for (const c of casos.slice(0, 25))
    console.log(
      `  ${c.id} ${c.coord} target=${c.target} fuera=[${c.fuera}] zona=${Math.round(c.zona)} recup=${Math.round(c.recup)}\n     «${c.desc}»`,
    );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
