/**
 * EL REPARTO DE SERIES ENGANCHADAS, CELDA A CELDA — el suyo, contado.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * Decisión suya, 2026-08-21, sobre cuántas series enganchadas lleva una casilla:
 *   *«Las que mete él en esa misma rejilla. No un número fijo: mides SU reparto
 *   en esa coordenada y lo copias.»*
 *   *«Si en una coordenada no tiene bastantes peldaños para medir el reparto,
 *   dilo y usa el de la zona; no te inventes un número.»*
 *   *«Es un reparto, no una media: si copias 1,6 a todas las celdas no sale
 *   ninguna de tres, y él las escribe el 14% de las veces.»*
 *
 * Esto contesta lo único que faltaba por medir para poder aplicarlo: **en
 * cuántas celdas alcanza para medirlo, y en cuántas hay que tirar del respaldo
 * de la zona**.
 *
 * Vocabulario: lo que él llama SERIE ENGANCHADA es lo que el código llama
 * `bloques` — un grupo de trabajo separado del siguiente por una recuperación.
 * (Y ojo: su «celda» es la CASILLA de la rejilla, su «bloque» es la FAMILIA.
 * Aquí «celda» se usa en el sentido del código: la coordenada entera.)
 *
 * SOLO LECTURA. No llama a ningún modelo y no escribe una fila.
 *
 * ── Uso ─────────────────────────────────────────────────────────────────────
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_reparto-series.ts [disciplina]
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  MIN_PELDANOS_PARA_REPARTO,
  leerForma,
  repartoDeSeries,
  seriesPedidasPorCasilla,
  type FormaLeida,
} from "@/lib/library/anclas-de-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const DISCIPLINA = (process.argv[2] ?? "natacion") as DisciplineCode;

interface Fila {
  description: string | null;
  block_id: number;
  workout_blocks: {
    zones: { code: string };
    objectives: { code: string };
    athlete_levels: { n: number };
  };
}

/** PostgREST corta en 1.000 filas y no avisa. `.limit()` NO lo levanta. */
async function leerTodo(): Promise<Fila[]> {
  const PAGINA = 1000;
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "description, block_id, workout_blocks!inner(disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .eq("workout_blocks.disciplines.code", DISCIPLINA)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

function pct(x: number, n: number): string {
  return n === 0 ? "—" : `${((x / n) * 100).toFixed(0)}%`;
}

async function main() {
  const filas = await leerTodo();
  console.log(`disciplina: ${DISCIPLINA} · ${filas.length} peldaños suyos\n`);

  // ── Agrupar por celda (la coordenada entera) y por zona ──────────────────
  const porCelda = new Map<number, { zona: string; obj: string; n: number; formas: FormaLeida[]; ilegibles: number }>();
  const porZona = new Map<string, FormaLeida[]>();

  for (const f of filas) {
    const texto = (f.description ?? "").trim();
    if (texto.length === 0) continue;
    const zona = f.workout_blocks.zones.code;
    const forma = leerForma(texto, DISCIPLINA, zona);
    let celda = porCelda.get(f.block_id);
    if (!celda) {
      celda = { zona, obj: f.workout_blocks.objectives.code, n: f.workout_blocks.athlete_levels.n, formas: [], ilegibles: 0 };
      porCelda.set(f.block_id, celda);
    }
    if (forma === null) {
      celda.ilegibles++;
      continue;
    }
    celda.formas.push(forma);
    const z = porZona.get(zona) ?? [];
    z.push(forma);
    porZona.set(zona, z);
  }

  // ── 1. ¿En cuántas celdas alcanza para medirle el reparto? ───────────────
  console.log("=".repeat(100));
  console.log("1. ¿ALCANZA PARA MEDIRLE EL REPARTO CELDA A CELDA?");
  console.log("=".repeat(100));
  let deCelda = 0;
  let deZona = 0;
  let deNada = 0;
  for (const [, c] of porCelda) {
    const r = repartoDeSeries(c.formas, porZona.get(c.zona) ?? []);
    if (r.de === "celda") deCelda++;
    else if (r.de === "zona") deZona++;
    else deNada++;
  }
  const total = porCelda.size;
  console.log(`celdas con peldaños: ${total}   (hacen falta ${MIN_PELDANOS_PARA_REPARTO} para medirlo aquí)`);
  console.log(`  el reparto sale de LA CELDA:  ${deCelda} (${pct(deCelda, total)})`);
  console.log(`  hay que tirar de LA ZONA:     ${deZona} (${pct(deZona, total)})`);
  console.log(`  ni celda ni zona:             ${deNada} (${pct(deNada, total)})`);

  // ── 2. El reparto por zona ───────────────────────────────────────────────
  console.log("\n" + "=".repeat(100));
  console.log("2. SU REPARTO POR ZONA — el respaldo, y la vara con la que se juzga");
  console.log("=".repeat(100));
  console.log("zona  |   n | 1 serie | 2 series | 3 series | 4+  | media");
  for (const [zona, formas] of [...porZona.entries()].sort()) {
    // Sin fallback: con menos de MIN_PELDANOS_PARA_REPARTO el reparto sale
    // VACIO a proposito, y eso hay que decirlo en vez de pintar 0% en todas las
    // columnas como si fueran ceros medidos.
    const r = repartoDeSeries(formas, formas);
    const bastante = formas.length >= MIN_PELDANOS_PARA_REPARTO;
    const f = (k: number) => r.fracciones.get(k) ?? 0;
    if (!bastante) {
      console.log(
        `${zona.padEnd(5)} | ${String(formas.length).padStart(3)} | sin muestra: hacen falta ${MIN_PELDANOS_PARA_REPARTO}`,
      );
      continue;
    }
    const masDe3 = [...r.fracciones.entries()].filter(([n]) => n >= 4).reduce((a, [, v]) => a + v, 0);
    const media = formas.reduce((a, x) => a + x.bloques, 0) / formas.length;
    console.log(
      `${zona.padEnd(5)} | ${String(formas.length).padStart(3)} | ${(f(1) * 100).toFixed(0).padStart(6)}% | ` +
        `${(f(2) * 100).toFixed(0).padStart(7)}% | ${(f(3) * 100).toFixed(0).padStart(7)}% | ` +
        `${(masDe3 * 100).toFixed(0).padStart(2)}% | ${media.toFixed(2)}`,
    );
  }

  // ── 3. Lo que se le PIDE al modelo, por celda ────────────────────────────
  console.log("\n" + "=".repeat(100));
  console.log("3. LO QUE SE LE PIDE AL MODELO en una columna de 9 casillas");
  console.log("=".repeat(100));
  console.log("Reparto por RESTOS MAYORES sobre su distribución. Una MEDIA daría el mismo número");
  console.log("a las nueve, y eso borra a la vez las de una serie y las de tres.\n");
  console.log("celda (zona·obj·N)                       | su reparto                       | se le piden");
  const muestras = [...porCelda.entries()]
    .filter(([, c]) => c.formas.length >= MIN_PELDANOS_PARA_REPARTO)
    .sort((a, b) => b[1].formas.length - a[1].formas.length)
    .slice(0, 14);
  for (const [id, c] of muestras) {
    const r = repartoDeSeries(c.formas, porZona.get(c.zona) ?? []);
    const pedidas = seriesPedidasPorCasilla(r, 9);
    const suyo = [...r.fracciones.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([n, f]) => `${n}:${(f * 100).toFixed(0)}%`)
      .join(" ");
    const piden = [...pedidas.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([n, cu]) => `${cu}×${n}`)
      .join(" · ");
    console.log(
      `${`${c.zona}·${c.obj}·N${c.n} (b${id}, ${c.formas.length}p)`.padEnd(40)} | ${suyo.padEnd(32)} | ${piden}`,
    );
  }

  // ── 4. La media contra el reparto, para que se vea por qué no vale ───────
  console.log("\n" + "=".repeat(100));
  console.log("4. POR QUÉ NO VALE LA MEDIA");
  console.log("=".repeat(100));
  const z6 = porZona.get("Z6") ?? [];
  if (z6.length > 0) {
    const r = repartoDeSeries(z6);
    const media = z6.reduce((a, x) => a + x.bloques, 0) / z6.length;
    const pedidas = seriesPedidasPorCasilla(r, 9);
    console.log(`Z6, ${z6.length} peldaños suyos. Media de series enganchadas: ${media.toFixed(2)}.`);
    console.log(`  con la MEDIA redondeada (${Math.round(media)}): las 9 casillas llevarían ${Math.round(media)} series.`);
    console.log(
      `  con el REPARTO: ${[...pedidas.entries()].sort((a, b) => a[0] - b[0]).map(([n, c]) => `${c} con ${n}`).join(", ")}.`,
    );
    const conTres = (r.fracciones.get(3) ?? 0) * 100;
    console.log(`  las de tres series son el ${conTres.toFixed(0)}% de lo que él escribe: con la media, cero.`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
