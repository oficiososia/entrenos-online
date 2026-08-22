/**
 * ¿EL ARREGLO REPRODUCE MEJOR O PEOR **SU** ORDEN?
 *
 * La vara de la casa: correlación de Spearman entre la medida y el orden que
 * ÉL dio a sus escaleras (`variation_index`). Mismo método que
 * `scripts/eval/hardness-validate.ts`, pero midiendo cada escalera DOS veces
 * —vara vieja (dos cubos) contra vara nueva (`ZONA_AJENA_MINIMA_DE_TRABAJO`)—
 * y enseñando escalera a escalera quién mejora y quién empeora.
 *
 * SOLO LECTURA. No escribe en la base ni genera informes.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness, ZONA_AJENA_MINIMA_DE_TRABAJO } from "@/lib/workouts/hardness";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;
const MIN_RUNGS = 8;
const UMBRAL = Number(process.argv[2] ?? ZONA_AJENA_MINIMA_DE_TRABAJO);

/** Spearman entre el índice del peldaño (1..n, el orden suyo) y el valor medido. */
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

interface Row {
  block_id: number;
  variation_index: number;
  structure: unknown;
  description: string | null;
}

async function main() {
  const filas: Row[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("block_id, variation_index, structure, description")
      .not("variation_index", "is", null)
      .not("block_id", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < PAGINA) break;
  }

  const bloques = new Map<number, { zona: string; coord: string }>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)")
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>) {
      const g = (k: string, f: string) => String((r[k] as never as Record<string, unknown>)[f]);
      bloques.set(r["id"] as never as number, {
        zona: g("zones", "code"),
        coord: `${g("disciplines", "code")}·${g("zones", "code")}·${g("objectives", "code")}·N${g("athlete_levels", "n")}`,
      });
    }
    if (!data || data.length < PAGINA) break;
  }

  const porBloque = new Map<number, Row[]>();
  for (const f of filas) {
    if (!porBloque.has(f.block_id)) porBloque.set(f.block_id, []);
    porBloque.get(f.block_id)!.push(f);
  }

  const res: Array<{
    block: number;
    coord: string;
    n: number;
    tocada: boolean;
    rhoA: number;
    rhoB: number;
    densA: number;
    densB: number;
  }> = [];

  for (const [block, rows0] of porBloque) {
    const rows = [...rows0].sort((a, b) => a.variation_index - b.variation_index);
    if (rows.length < MIN_RUNGS) continue;
    const b = bloques.get(block);
    const base = b ? { cellZone: b.zona } : {};
    const mA = rows.map((r) =>
      measureHardness(r.structure as WorkoutStructure | null, { ...base, zonaAjenaMinimaDeTrabajo: Infinity }),
    );
    const mB = rows.map((r) =>
      measureHardness(r.structure as WorkoutStructure | null, { ...base, zonaAjenaMinimaDeTrabajo: UMBRAL }),
    );
    if (mA.filter((m) => m.measurable).length < MIN_RUNGS) continue;

    const tocada = mA.some((m, i) => Math.abs(m.recoverySeconds - mB[i]!.recoverySeconds) > 1e-9);
    res.push({
      block,
      coord: b?.coord ?? "?",
      n: rows.length,
      tocada,
      rhoA: spearman(mA.map((m) => m.hardness)),
      rhoB: spearman(mB.map((m) => m.hardness)),
      densA: spearman(mA.map((m) => m.density)),
      densB: spearman(mB.map((m) => m.density)),
    });
  }

  const media = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
  const validas = res.filter((r) => Number.isFinite(r.rhoA) && Number.isFinite(r.rhoB));

  console.log(`umbral = ${UMBRAL}`);
  console.log(`escaleras de >=${MIN_RUNGS} peldaños: ${validas.length}`);
  console.log(`  de ellas TOCADAS por el arreglo:  ${validas.filter((r) => r.tocada).length}\n`);

  console.log("ρ media de la DUREZA contra su orden");
  console.log(`  TODAS      vieja ${media(validas.map((r) => r.rhoA)).toFixed(4)}   nueva ${media(validas.map((r) => r.rhoB)).toFixed(4)}`);
  const tocadas = validas.filter((r) => r.tocada);
  console.log(`  TOCADAS    vieja ${media(tocadas.map((r) => r.rhoA)).toFixed(4)}   nueva ${media(tocadas.map((r) => r.rhoB)).toFixed(4)}`);

  const mejora = validas.filter((r) => r.rhoB > r.rhoA + 1e-9).length;
  const empeora = validas.filter((r) => r.rhoB < r.rhoA - 1e-9).length;
  console.log(`\nescalera a escalera:  mejora ${mejora} · empeora ${empeora} · igual ${validas.length - mejora - empeora}`);
  console.log(`escaleras perfectas (ρ=1):  vieja ${validas.filter((r) => r.rhoA > 0.9999).length}   nueva ${validas.filter((r) => r.rhoB > 0.9999).length}`);

  console.log(`\n── LAS TOCADAS, una a una ──`);
  for (const r of tocadas.sort((a, b) => a.rhoB - a.rhoA - (b.rhoB - b.rhoA))) {
    const flecha = r.rhoB > r.rhoA + 1e-9 ? "▲" : r.rhoB < r.rhoA - 1e-9 ? "▼" : "=";
    console.log(
      `  ${flecha} b${String(r.block).padStart(4)} ${r.coord.padEnd(38)} n=${r.n}  ρdureza ${r.rhoA.toFixed(3)} → ${r.rhoB.toFixed(3)}   ρdensidad ${r.densA.toFixed(3)} → ${r.densB.toFixed(3)}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
