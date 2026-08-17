/**
 * QUÉ LEE ÉL EN PANTALLA en las celdas que no se dejan medir del todo.
 *
 * El arreglo del 2026-08-18 tiene dos mitades y ésta comprueba la segunda: lo
 * que NO se puede medir se DICE. Imprime, para las celdas de la familia
 * `(95%RZ6)` de natación·Z5 y para las rampas de bici·Z6, exactamente el texto
 * que acaba en la pantalla:
 *
 *   · si la celda no se deja medir → el `motivo` que pinta `cell-matrix-panel`
 *     debajo de «Esta celda no se puede poner en rejilla todavía»;
 *   · si sí se deja → la línea de «N de tus M entrenos… no caben» (que sale de
 *     `peldanosUbicados`) y el aviso de los que no se dejan medir.
 *
 * Solo lectura.
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** Las celdas que el barrido señaló, más las de bici que se acaban de arreglar. */
const BLOQUES: Array<{ id: number; disciplina: DisciplineCode; zona: string; nivel: number }> = [
  { id: 69, disciplina: "natacion", zona: "Z5", nivel: 7 },
  { id: 70, disciplina: "natacion", zona: "Z5", nivel: 8 },
  { id: 71, disciplina: "natacion", zona: "Z5", nivel: 9 },
  { id: 72, disciplina: "natacion", zona: "Z5", nivel: 10 },
  { id: 156, disciplina: "ciclismo", zona: "Z6", nivel: 2 },
  { id: 164, disciplina: "ciclismo", zona: "Z6", nivel: 10 },
];

async function main() {
for (const b of BLOQUES) {
  const { data, error } = await db
    .from("workouts")
    .select("id, description, structure, variation_index")
    .eq("block_id", b.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });
  if (error) throw error;

  const peldanos: PeldanoDeCelda[] = (data ?? []).map((f) => ({
    id: f.id,
    texto: (f.description ?? "").trim(),
    structure: f.structure,
    indice: f.variation_index,
  }));

  console.log(`\n${"=".repeat(78)}`);
  console.log(`BLOQUE ${b.id} — ${b.disciplina}·${b.zona}·N${b.nivel} (${peldanos.length} peldaños)`);
  console.log("=".repeat(78));

  for (const semilla of peldanos) {
    const m = construirMatrizCelda({
      disciplina: b.disciplina,
      zona: b.zona,
      nivel: b.nivel,
      semilla,
      peldanos,
    });
    if (!m.medible) {
      console.log(`\n  ▸ abriendo desde el peldaño ${semilla.indice} — SIN REJILLA. La pantalla dice:`);
      console.log(`      «Esta celda no se puede poner en rejilla todavía»`);
      console.log(`      ${m.motivo}`);
      continue;
    }
    const fuera = m.peldanosUbicados.filter((u) => u.casilla === null);
    const sinMedida = m.peldanosUbicados.filter((u) => u.codigo === "sin_medida");
    console.log(
      `\n  ▸ abriendo desde el peldaño ${semilla.indice} — REJILLA de ${m.semilla.volumen}${m.semilla.unidad}. La pantalla dice:`,
    );
    if (fuera.length > 0) {
      console.log(
        `      «${fuera.length} de tus ${m.peldanosUbicados.length} entrenos de esta celda todavía no caben en ninguna casilla.»`,
      );
    }
    for (const a of m.avisos) {
      if (a.includes("no salen en la tabla")) console.log(`      [aviso] ${a}`);
    }
    if (sinMedida.length === 0 && fuera.length === 0) console.log(`      (nada que advertir)`);
    break; // con una que salga basta para ver el texto
  }
}
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
