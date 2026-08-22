/**
 * EL DELTA: qué se mueve al dejar de contar el trabajo fuera de zona como
 * recuperación (`ZONA_AJENA_MINIMA_DE_TRABAJO`).
 *
 * Mide el catálogo ENTERO dos veces —con la vara vieja (`Infinity`, dos cubos)
 * y con la nueva— y enseña, entreno a entreno y en agregado, qué columnas
 * cambian, cuánto, y qué NO cambia. SOLO LECTURA: no escribe en la base.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_fuera-de-zona-delta.ts [umbral]
 *
 * `umbral` (opcional) barre otro valor de `ZONA_AJENA_MINIMA_DE_TRABAJO`.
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
const UMBRAL = Number(process.argv[2] ?? ZONA_AJENA_MINIMA_DE_TRABAJO);
/**
 * `--target` mide como mide la REJILLA (`medirPeldanos` pasa `targetZone` = la
 * zona de la celda, no la infiere). Con la zona impuesta, un tramo POR ENCIMA
 * de la titular tambien es ajeno, asi que el alcance puede ser mayor.
 */
const IMPONER = process.argv.includes("--target");

interface Fila {
  id: number;
  description: string | null;
  structure: unknown;
  block_id: number | null;
  variation_index: number | null;
  recovery_amount: number | null;
  density: number | null;
  hardness: number | null;
  continuity: number | null;
  pieces: number | null;
}

async function leerTodo(): Promise<Fila[]> {
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, block_id, variation_index, recovery_amount, density, hardness, continuity, pieces",
      )
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

async function leerBloques(): Promise<Map<number, { zona: string; coord: string }>> {
  const map = new Map<number, { zona: string; coord: string }>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)")
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>) {
      const g = (k: string, f: string) => String((r[k] as never as Record<string, unknown>)[f]);
      map.set(r["id"] as never as number, {
        zona: g("zones", "code"),
        coord: `${g("disciplines", "code")}·${g("zones", "code")}·${g("objectives", "code")}·N${g("athlete_levels", "n")}`,
      });
    }
    if (!data || data.length < PAGINA) break;
  }
  return map;
}

async function main() {
  const [filas, bloques] = await Promise.all([leerTodo(), leerBloques()]);
  console.log(`umbral ZONA_AJENA_MINIMA_DE_TRABAJO = ${UMBRAL}`);
  console.log(`workouts: ${filas.length}\n`);

  let medibles = 0;
  let cambian = 0;
  let cambiaForma = 0;
  const deltas: Array<{
    id: number;
    coord: string;
    desc: string;
    recA: number;
    recB: number;
    ajena: number;
    denA: number;
    denB: number;
    durA: number;
    durB: number;
    fiable: boolean;
  }> = [];
  const coordsTocadas = new Map<string, number>();

  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st?.steps?.length) continue;
    const b = f.block_id != null ? bloques.get(f.block_id) : undefined;
    const base = b ? (IMPONER ? { cellZone: b.zona, targetZone: b.zona } : { cellZone: b.zona }) : {};

    const viejo = measureHardness(st, { ...base, zonaAjenaMinimaDeTrabajo: Infinity });
    const nuevo = measureHardness(st, { ...base, zonaAjenaMinimaDeTrabajo: UMBRAL });
    if (!viejo.measurable) continue;
    medibles++;

    // Lo que NO debe moverse
    if (
      viejo.pieces !== nuevo.pieces ||
      Math.abs(viejo.continuity - nuevo.continuity) > 1e-9 ||
      Math.abs(viejo.shapeContinuity - nuevo.shapeContinuity) > 1e-9 ||
      Math.abs(viejo.zoneSeconds - nuevo.zoneSeconds) > 1e-9 ||
      Math.abs(viejo.longestBoutSeconds - nuevo.longestBoutSeconds) > 1e-9
    ) {
      cambiaForma++;
      console.log(
        `  !! LA FORMA CAMBIÓ en ${f.id}: piezas ${viejo.pieces}→${nuevo.pieces} cont ${viejo.continuity.toFixed(4)}→${nuevo.continuity.toFixed(4)} zona ${viejo.zoneSeconds}→${nuevo.zoneSeconds}`,
      );
    }

    if (Math.abs(viejo.recoverySeconds - nuevo.recoverySeconds) < 1e-9) continue;
    cambian++;
    const coord = b?.coord ?? "(sin bloque)";
    coordsTocadas.set(coord, (coordsTocadas.get(coord) ?? 0) + 1);
    deltas.push({
      id: f.id,
      coord,
      desc: (f.description ?? "").trim().slice(0, 70),
      recA: viejo.recoverySeconds,
      recB: nuevo.recoverySeconds,
      ajena: nuevo.offZoneSeconds,
      denA: viejo.density,
      denB: nuevo.density,
      durA: viejo.hardness,
      durB: nuevo.hardness,
      fiable: nuevo.densityReliable,
    });
  }

  console.log(`medibles:               ${medibles}`);
  console.log(`CAMBIAN de recuperación: ${cambian}  (${((cambian / medibles) * 100).toFixed(2)}%)`);
  console.log(`cambian de FORMA:        ${cambiaForma}   ← tiene que ser 0`);

  const conDureza = deltas.filter((d) => Math.abs(d.durA - d.durB) > 1e-9);
  console.log(`\ncambian de DUREZA:       ${conDureza.length}  (los demás tenían la densidad no fiable, así que la dureza ya se apoyaba solo en la continuidad)`);
  if (conDureza.length > 0) {
    const dd = conDureza.map((d) => d.durB - d.durA).sort((a, b) => a - b);
    const dens = conDureza.map((d) => d.denB - d.denA).sort((a, b) => a - b);
    const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))]!;
    console.log(`  Δdureza   min ${dd[0]!.toFixed(4)}  mediana ${q(dd, 0.5).toFixed(4)}  máx ${dd[dd.length - 1]!.toFixed(4)}`);
    console.log(`  Δdensidad min ${dens[0]!.toFixed(4)}  mediana ${q(dens, 0.5).toFixed(4)}  máx ${dens[dens.length - 1]!.toFixed(4)}`);
    console.log(`  todas suben: ${dd.every((x) => x >= -1e-12)}`);
  }

  console.log(`\ncoordenadas tocadas: ${coordsTocadas.size}`);

  console.log(`\n── LOS 20 MAYORES CAMBIOS DE DUREZA ──`);
  for (const d of [...conDureza].sort((a, b) => Math.abs(b.durB - b.durA) - Math.abs(a.durB - a.durA)).slice(0, 20))
    console.log(
      `  ${String(d.id).padStart(5)} ${d.coord.padEnd(38)} recup ${Math.round(d.recA)}→${Math.round(d.recB)} (ajena ${Math.round(d.ajena)})  dens ${d.denA.toFixed(3)}→${d.denB.toFixed(3)}  DUREZA ${d.durA.toFixed(3)}→${d.durB.toFixed(3)}\n        «${d.desc}»`,
    );

  console.log(`\n── LOS QUE CAMBIAN RECUPERACIÓN PERO NO DUREZA (densidad no fiable) ──`);
  const sinDureza = deltas.filter((d) => Math.abs(d.durA - d.durB) <= 1e-9);
  console.log(`  ${sinDureza.length} entrenos`);
  for (const d of sinDureza.slice(0, 8))
    console.log(`  ${d.id} ${d.coord}  recup ${Math.round(d.recA)}→${Math.round(d.recB)}  «${d.desc}»`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
