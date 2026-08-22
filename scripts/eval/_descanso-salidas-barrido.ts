/**
 * EL BARRIDO: qué le pasa al descanso de TODA la natación, no solo a su celda.
 *
 * Para cada celda de natación con peldaños, construye la rejilla por el camino
 * de la pantalla y cuenta, casilla a casilla:
 *
 *   · cuántas salidas se escriben con SU número (leído de su tabla pieza →
 *     salida de esa celda) y cuántas siguen deduciéndose del ritmo del nivel;
 *   · cuántas CAMBIAN respecto a lo que la deducción daba sola;
 *   · cuántas casillas se retiran por repetidas.
 *
 * SOLO LECTURA. Pagina con `.range()`: PostgREST corta en 1.000 filas y no avisa.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json \
 *     scripts/eval/_descanso-salidas-barrido.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { ritmoDeZonaParaCelda } from "@/lib/library/ritmo-de-celda";
import { salidasDeCasilla, type MatrixRow } from "@/lib/workouts/cell-matrix";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const LIMITE = Number(process.argv.includes("--limite") ? process.argv[process.argv.indexOf("--limite") + 1] : 0);

interface FilaBloque {
  id: number;
  discipline_id: number;
  level_id: number;
  zones: { code: string } | { code: string }[] | null;
  athlete_levels: { n: number } | { n: number }[] | null;
  objectives: { code: string } | { code: string }[] | null;
}
const uno = <T,>(e: T | T[] | null): T | null => (Array.isArray(e) ? (e[0] ?? null) : e);

async function bloquesDeNatacion(): Promise<FilaBloque[]> {
  const out: FilaBloque[] = [];
  const paso = 500;
  for (let desde = 0; ; desde += paso) {
    const { data, error } = await db
      .from("workout_blocks")
      .select(
        "id, discipline_id, level_id, disciplines!inner(code), zones!inner(code), athlete_levels!inner(n), objectives!inner(code)",
      )
      .eq("disciplines.code", "natacion")
      .order("id", { ascending: true })
      .range(desde, desde + paso - 1);
    if (error) throw new Error(`la consulta de bloques FALLÓ: ${error.message}`);
    const filas = (data ?? []) as unknown as FilaBloque[];
    out.push(...filas);
    if (filas.length < paso) break;
  }
  return out;
}

async function main() {
  const bloques = await bloquesDeNatacion();
  console.log(`celdas de natación en el catálogo: ${bloques.length}\n`);

  let celdasMiradas = 0;
  let celdasConTabla = 0;
  let salidas = 0;
  let suyas = 0;
  let cambiadas = 0;
  let retiradas = 0;
  let casillas = 0;
  const porZona = new Map<string, { salidas: number; suyas: number; cambiadas: number }>();
  const noMedibles: string[] = [];

  const lista = LIMITE > 0 ? bloques.slice(0, LIMITE) : bloques;
  for (const b of lista) {
    const zona = uno(b.zones)?.code ?? "?";
    const nivel = uno(b.athlete_levels)?.n ?? 0;
    const objetivo = uno(b.objectives)?.code ?? "?";
    const etiqueta = `natacion·${zona}·${objetivo}·N${nivel}`;

    const { data: filas, error } = await db
      .from("workouts")
      .select("id")
      .eq("block_id", b.id)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true })
      .limit(1);
    if (error) throw new Error(`peldaños de ${etiqueta} FALLÓ: ${error.message}`);
    const semilla = (filas ?? [])[0];
    if (!semilla) continue;

    const vista = await proponerMatrizCelda({ workout_id: semilla.id });
    if (!vista.ok) {
      noMedibles.push(`${etiqueta}: ${vista.error}`);
      continue;
    }
    if (!vista.data.matriz.medible) {
      noMedibles.push(`${etiqueta}: ${vista.data.matriz.motivo}`);
      continue;
    }
    celdasMiradas++;
    const m = vista.data.matriz;
    const ritmoV = await ritmoDeZonaParaCelda(db, b, "natacion", zona, nivel);
    const ritmo = ritmoV?.valor ?? null;

    retiradas += m.huecos.filter((h) => h.motivo.clase === "repetida").length;

    let tieneAlguna = false;
    const z = porZona.get(zona) ?? { salidas: 0, suyas: 0, cambiadas: 0 };
    m.esqueleto.rows.forEach((row: MatrixRow) => {
      for (const cell of row.cells) {
        if (!cell) continue;
        casillas++;
        const pintadas = cell.salidas ?? [];
        if (pintadas.length === 0) continue;
        const marcas = cell.salidasSuyas ?? [];
        // Lo que la deducción sola habría dado: mismo motor, sin su tabla.
        const sinTabla = (salidasDeCasilla(cell, row.rasgos, ritmo) ?? []).map((x) => x.segundos);
        pintadas.forEach((s, k) => {
          salidas++;
          z.salidas++;
          if (marcas[k] === true) {
            suyas++;
            z.suyas++;
            tieneAlguna = true;
          }
          if (sinTabla[k] !== undefined && sinTabla[k] !== s) {
            cambiadas++;
            z.cambiadas++;
          }
        });
      }
    });
    porZona.set(zona, z);
    if (tieneAlguna) celdasConTabla++;
  }

  console.log(`celdas medibles miradas ......... ${celdasMiradas}`);
  console.log(`celdas con tabla suya aplicada .. ${celdasConTabla}`);
  console.log(`casillas pintadas ............... ${casillas}`);
  console.log(`salidas escritas ................ ${salidas}`);
  console.log(
    `  de ellas, con SU número ....... ${suyas} (${salidas ? ((suyas / salidas) * 100).toFixed(1) : 0}%)`,
  );
  console.log(
    `  CAMBIADAS respecto a deducir ... ${cambiadas} (${salidas ? ((cambiadas / salidas) * 100).toFixed(1) : 0}%)`,
  );
  console.log(`casillas retiradas por repetidas . ${retiradas}`);

  console.log(`\npor zona:`);
  for (const [zona, z] of [...porZona.entries()].sort()) {
    console.log(
      `  ${zona.padEnd(5)} salidas ${String(z.salidas).padStart(6)} · suyas ${String(z.suyas).padStart(6)} ` +
        `(${z.salidas ? ((z.suyas / z.salidas) * 100).toFixed(1) : 0}%) · cambiadas ${String(z.cambiadas).padStart(6)}`,
    );
  }

  if (noMedibles.length > 0) {
    console.log(`\nceldas que no se han podido medir: ${noMedibles.length}`);
    for (const n of noMedibles.slice(0, 10)) console.log(`  ${n}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
