/**
 * UNA CELDA, ENTERA Y EN CRUDO — para poder discutir sobre números y no sobre
 * impresiones.
 *
 * Uso:
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/filas-celda.ts natacion Z7 mantenimiento 10
 *
 * Sin argumentos usa natación·Z7·mantenimiento·N10, que es la celda de su queja
 * del 2026-08-19 («esto tendría que tener 10 filas para todos los volúmenes,
 * mínimo, porque no aparecen»). Solo lectura, cero llamadas al modelo.
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { notacionDeCasilla, piezaEfectiva } from "@/lib/workouts/cell-matrix";
import { notacionDeDosis } from "@/lib/workouts/grano";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const [disciplina = "natacion", zona = "Z7", objetivo = "mantenimiento", nivelStr = "10"] =
  process.argv.slice(2);
const nivel = Number(nivelStr);

/**
 * TODA la espina, en páginas de 1.000. Sin este bucle PostgREST corta en 1.000
 * (`db_max_rows`) sin decir una palabra, y con `.order("variation_index")` el
 * recorte no es «los primeros» sino un subconjunto arbitrario: la primera
 * versión de este script veía 3 peldaños de esta celda donde hay 4, y ninguno
 * era el mismo. Es la avería que ya nos dio cifras falsas esta semana.
 */
async function leerEspina(): Promise<Array<Record<string, never>>> {
  const PAGINA = 1000;
  const out: Array<Record<string, never>> = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, workout_blocks!inner(id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as never as Array<Record<string, never>>));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

async function main() {
  const data = await leerEspina();

  const grupo = (data ?? []).filter((r) => {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    return (
      g("disciplines", "code") === disciplina &&
      g("zones", "code") === zona &&
      g("objectives", "code") === objetivo &&
      Number((wb as never as { athlete_levels: { n: number } }).athlete_levels.n) === nivel
    );
  });

  if (grupo.length === 0) {
    console.log(`No hay peldaños para ${disciplina}·${zona}·${objetivo}·N${nivel}.`);
    return;
  }

  const peldanos: PeldanoDeCelda[] = grupo.map((r) => ({
    id: (r as never as { id: number }).id,
    texto: ((r as never as { description: string | null }).description ?? "").trim(),
    structure: (r as never as { structure: unknown }).structure,
    indice: (r as never as { variation_index: number | null }).variation_index,
  }));

  console.log(`\n${"=".repeat(72)}`);
  console.log(`${disciplina} · ${zona} · ${objetivo} · N${nivel} — ${peldanos.length} peldaños`);
  console.log("=".repeat(72));
  for (const p of peldanos) console.log(`  #${p.indice ?? "?"} (${p.id})  ${p.texto}`);

  const m = construirMatrizCelda({
    disciplina: disciplina as DisciplineCode,
    zona,
    nivel,
    semilla: peldanos[0]!,
    peldanos,
  });

  if (!m.medible) {
    console.log(`\nNO MEDIBLE: ${m.motivo}`);
    return;
  }

  const u = m.semilla.unidad;
  console.log(`\nPARÁMETROS`);
  console.log(`  grano       ${m.parametros.quantum.valor}`);
  console.log(`  minPiece    ${m.parametros.minPiece.valor}`);
  console.log(`  maxPiece    ${m.parametros.maxPiece.valor}`);
  console.log(`  maxReps     ${m.parametros.maxReps.valor}`);
  console.log(`  filas       ${m.parametros.filas.valor} pedidas`);
  console.log(`  vocabulario ${m.vocabulario.join(", ")}`);

  console.log(`\nCOLUMNAS  ${m.esqueleto.volumes.join("  ")}`);
  console.log(`
REJILLA (${m.esqueleto.rows.length} filas × ${m.esqueleto.volumes.length} columnas)`);
  console.log(`  fila   cont  desc reparto     casillas (con el descanso de su fila)`);
  m.esqueleto.rows.forEach((row, i) => {
    const etiqueta = row.cells.find((c) => c !== null);
    const pieza = etiqueta ? Math.round(piezaEfectiva(etiqueta)) : 0;
    const celdas = row.cells
      .map((c) =>
        c === null
          ? "—".padEnd(26)
          : `${notacionDeCasilla(c, zona, u)}${c.descanso ? ` r=${notacionDeDosis(c.descanso, u)}` : ""}`.padEnd(26),
      )
      .join("");
    console.log(
      `  f${String(i + 1).padStart(2)} ${row.rasgos.continuidad.toFixed(4)} ${row.rasgos.descansoRelativo.toFixed(2)}${row.rasgos.descansoCompleto ? " " : "?"} ${row.rasgos.reparto.padEnd(10)} (≈${pieza}${u}) ${celdas}`,
    );
  });

  console.log(`\nHUECOS`);
  for (const h of m.huecos) console.log(`  f${h.fila}·c${h.col}  ${h.texto}`);

  console.log(`\nCONTENCIÓN  ${m.contencion.conCasilla}/${m.peldanosUbicados.length} peldaños con casilla`);
  for (const p of m.peldanosUbicados) {
    console.log(
      `  ${p.casilla ? `f${p.casilla.fila}·c${p.casilla.col}` : "  —   "}  ${String(p.volumen).padStart(5)}  ${p.continuidad.toFixed(3)}  ${p.texto}`,
    );
  }

  console.log(`\nAVISOS (${m.avisos.length})`);
  for (const a of m.avisos) console.log(`  · ${a}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
