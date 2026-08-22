/**
 * CUÁNDO SU TABLA NO ES UNÁNIME — la pregunta que hay que hacerle a ÉL.
 *
 * La rejilla escribe ahora la salida que él escribe para esa pieza en esa celda
 * (`salidasSuyasDeLaCelda`). Cuando en una celda escribe DOS salidas distintas
 * para la misma pieza, elegir la mayoritaria es un juicio, no una lectura — y
 * los juicios sobre su notación son suyos.
 *
 * Esto cuenta cuánto pesa ese caso: cuántos grupos (celda × pieza) de natación
 * no son unánimes, con qué cuota, y en cuántas celdas pasa.
 *
 * SOLO LECTURA, paginado con `.range()`.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json \
 *     scripts/eval/_descanso-salida-cuota.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { anclasDeCelda, notacionDeTiempo } from "@/lib/library/anclas-de-celda";
import { ritmoDeZonaParaCelda } from "@/lib/library/ritmo-de-celda";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const uno = <T,>(e: T | T[] | null): T | null => (Array.isArray(e) ? (e[0] ?? null) : e);

async function main() {
  const bloques: Array<{
    id: number;
    discipline_id: number;
    level_id: number;
    zones: { code: string } | { code: string }[] | null;
    athlete_levels: { n: number } | { n: number }[] | null;
    objectives: { code: string } | { code: string }[] | null;
  }> = [];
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
    if (error) throw new Error(`bloques FALLÓ: ${error.message}`);
    const filas = (data ?? []) as unknown as typeof bloques;
    bloques.push(...filas);
    if (filas.length < paso) break;
  }

  let grupos = 0;
  let unanimes = 0;
  let celdasConTabla = 0;
  let celdasConDiscrepancia = 0;
  const ejemplos: string[] = [];
  const cuotas: number[] = [];

  for (const b of bloques) {
    const zona = uno(b.zones)?.code ?? "?";
    const nivel = uno(b.athlete_levels)?.n ?? 0;
    const objetivo = uno(b.objectives)?.code ?? "?";

    const { data: filas, error } = await db
      .from("workouts")
      .select("id, description, structure, variation_index")
      .eq("block_id", b.id)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true });
    if (error) throw new Error(`peldaños FALLÓ: ${error.message}`);
    const peldanos = (filas ?? []).map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));
    if (peldanos.length === 0) continue;

    const ritmoV = await ritmoDeZonaParaCelda(db, b, "natacion", zona, nivel);
    const ritmo = ritmoV?.valor ?? null;
    if (ritmo === null) continue;

    const anclas = anclasDeCelda(peldanos, "natacion", zona, ritmo);
    if (anclas.salidaPorPieza.length === 0) continue;
    celdasConTabla++;

    let discrepa = false;
    for (const s of anclas.salidaPorPieza) {
      grupos++;
      cuotas.push(s.cuota);
      if (s.otras.length === 0) {
        unanimes++;
        continue;
      }
      discrepa = true;
      if (ejemplos.length < 12) {
        ejemplos.push(
          `natacion·${zona}·${objetivo}·N${nivel}  pieza ${s.pieza} m → ` +
            `C/${notacionDeTiempo(s.salida)} (${Math.round(s.cuota * s.apariciones)} de ${s.apariciones}, cuota ${(s.cuota * 100).toFixed(0)}%)  ` +
            `contra ${s.otras.map((o) => `C/${notacionDeTiempo(o.salida)} (${o.veces}×)`).join(" · ")}`,
        );
      }
    }
    if (discrepa) celdasConDiscrepancia++;
  }

  const media = cuotas.length > 0 ? cuotas.reduce((a, b) => a + b, 0) / cuotas.length : 0;
  console.log(`\nceldas de natación con tabla pieza → salida ..... ${celdasConTabla}`);
  console.log(`grupos (celda × pieza) .......................... ${grupos}`);
  console.log(
    `  UNÁNIMES (una sola salida) .................... ${unanimes} ` +
      `(${grupos ? ((unanimes / grupos) * 100).toFixed(1) : 0}%)`,
  );
  console.log(
    `  con más de una salida ......................... ${grupos - unanimes} ` +
      `(${grupos ? (((grupos - unanimes) / grupos) * 100).toFixed(1) : 0}%)`,
  );
  console.log(`cuota media de la salida dominante .............. ${(media * 100).toFixed(1)}%`);
  console.log(
    `celdas donde alguna pieza NO es unánime ......... ${celdasConDiscrepancia} ` +
      `de ${celdasConTabla} (${celdasConTabla ? ((celdasConDiscrepancia / celdasConTabla) * 100).toFixed(1) : 0}%)`,
  );

  if (ejemplos.length > 0) {
    console.log(`\ndónde la rejilla está eligiendo por él (primeros ${ejemplos.length}):`);
    for (const e of ejemplos) console.log(`  ${e}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
