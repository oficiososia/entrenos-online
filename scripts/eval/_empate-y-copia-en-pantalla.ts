/**
 * LO QUE ÉL VE, EN LAS DOS COSAS QUE SE HAN ARREGLADO HOY.
 *
 * Reproduce el camino de lectura EXACTO de la pantalla (`proponerMatrizCelda`,
 * la misma server action que llama el panel) y pinta cada casilla con las
 * MISMAS funciones que pinta la rejilla —`notacionDeCasilla` y
 * `notacionDeDescanso`—, más las dos cosas nuevas:
 *
 *   1. **⚖ salida elegida por la app** donde la rejilla ha tenido que partir un
 *      empate de SU tabla pieza → salida. Es la marca que ahora sale en la
 *      casilla, con la frase entera en su `title`.
 *   2. **LO QUE SE COPIA**: el texto de TrainingPeaks que produce
 *      `casillaAEstructura`, que hasta hoy salía SIN el descanso.
 *
 * SOLO LECTURA. No escribe ni en la base ni en el catálogo.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx \
 *     --tsconfig scripts/eval/tsconfig.matriz3d.json \
 *     scripts/eval/_empate-y-copia-en-pantalla.ts
 *
 * Opcional: `--bloque 144` para mirar otra celda.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { casillaAEstructura, metricaDeLaEstructura } from "@/lib/library/casilla-a-estructura";
import {
  notacionDeCasilla,
  notacionDeDescanso,
  type MatrixRow,
} from "@/lib/workouts/cell-matrix";
import { structureToTrainingPeaksLaps, type DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const args = process.argv.slice(2);
const i = args.indexOf("--bloque");
// El bloque del empate: natación · Z6 · desarrollo_habilidad · N6.
const BLOQUE = i >= 0 && args[i + 1] ? Number(args[i + 1]) : 120;

async function main() {
  const { data: bloque, error } = await db
    .from("workout_blocks")
    .select(
      "id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n), workouts(id, description, variation_index, structure)",
    )
    .eq("id", BLOQUE)
    .maybeSingle();
  if (error || !bloque) {
    console.error("no se ha podido leer el bloque:", error);
    process.exit(1);
  }
  const disciplina = (bloque.disciplines as { code: string }).code as DisciplineCode;
  const zona = (bloque.zones as { code: string }).code;
  const objetivo = (bloque.objectives as { code: string }).code;
  const nivel = (bloque.athlete_levels as { n: number }).n;

  console.log(`\n${disciplina} · ${zona} · ${objetivo} · N${nivel}   (bloque ${BLOQUE})\n`);

  // La rejilla se pide por PELDAÑO, no por bloque: la semilla es el entreno del
  // que nace la celda. Se coge el de menor `variation_index` de la espina, que
  // es el mismo que abre la pantalla.
  const espina = (bloque.workouts as Array<{ id: number; variation_index: number | null }>)
    .filter((w) => w.variation_index !== null)
    .sort((a, b) => (a.variation_index ?? 0) - (b.variation_index ?? 0));
  if (espina.length === 0) {
    console.error("el bloque no tiene peldaños con `variation_index`");
    process.exit(1);
  }
  const res = await proponerMatrizCelda({ workout_id: espina[0]!.id });
  if (!res.ok) {
    console.error("la rejilla no se ha podido medir:", res);
    process.exit(1);
  }
  const matriz = res.data.matriz;
  if (!matriz.medible) {
    console.error("no medible:", matriz.motivo);
    process.exit(1);
  }

  const unidad = matriz.semilla.unidad;
  const empatesPorPieza = new Map(matriz.empatesDeSalida.map((e) => [e.pieza, e]));

  /* ── 1. EL EMPATE ────────────────────────────────────────────────────── */
  console.log("── EMPATES DE SALIDA (donde la app elige por él) ──────────────");
  if (matriz.empatesDeSalida.length === 0) {
    console.log("  (ninguno en esta celda)\n");
  } else {
    for (const e of matriz.empatesDeSalida) {
      console.log(
        `  pieza ${e.pieza}: empatan ${e.empatadas.join(" y ")} s (${e.veces} y ${e.veces}, de ${e.apariciones}) → la app pone ${e.elegida} s`,
      );
    }
    console.log("");
    for (const a of matriz.avisos.filter((x) => x.includes("elegido la rejilla"))) {
      console.log(`  AVISO EN PANTALLA: ${a}\n`);
    }
  }

  /* ── 2. LA REJILLA, CASILLA A CASILLA ────────────────────────────────── */
  const semilla = (bloque.workouts as Array<{ id: number; structure: unknown }>).find(
    (w) => w.id === espina[0]!.id,
  )?.structure;
  const metrica = metricaDeLaEstructura(semilla);

  console.log("── LA REJILLA, COMO LA PINTA LA PANTALLA ─────────────────────");
  console.log("   (⚖ = la salida de esa pieza la eligió la app, no él)\n");
  const filas = matriz.esqueleto.rows as MatrixRow[];
  for (const [fi, fila] of filas.entries()) {
    for (const [ci, cell] of fila.cells.entries()) {
      if (cell === null) continue;
      const rasgos = {
        descansoCompleto: fila.rasgos.descansoCompleto,
        descansoDerivado: fila.rasgos.descansoDerivado === true,
      };
      const notacion = notacionDeCasilla(cell, zona, unidad);
      const descanso = notacionDeDescanso(cell, rasgos, unidad) ?? "";
      const piezas = [cell.piece, ...(cell.segunda ? [cell.segunda.piece] : [])];
      const conEmpate =
        (cell.salidas?.length ?? 0) > 0 && piezas.some((p) => empatesPorPieza.has(p));

      const conv = casillaAEstructura({ casilla: cell, zona, unidad, metrica, rasgos });
      const copiado = conv.ok
        ? structureToTrainingPeaksLaps(conv.estructura, disciplina).replace(/\n/g, " | ")
        : `✗ ${conv.motivo}`;
      const marcaCopia = conv.ok && conv.descanso ? conv.descanso.marca : "—";

      console.log(
        `  f${fi + 1}c${ci + 1}  ${(notacion + " " + descanso).padEnd(34)}${conEmpate ? "⚖ " : "  "}` +
          `\n          copia [${marcaCopia}]: ${copiado}`,
      );
    }
  }
  console.log("");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
