/**
 * LA MEDIDA QUE SALE JUNTO AL TÍTULO DEL BLOQUE, ¿SE SOSTIENE?
 *
 * Hallazgo de la evaluación de biblioteca del 2026-08-19: el bloque 21 es
 * ciclismo Z4 con peldaños de 48 a 60 minutos, y la ficha lo presentaba como
 * **«1 m»**. El 22 igual. El 300 (carrera Z8) decía **«1'»**.
 *
 * La causa estaba a la vista en `app/(app)/library/blocks/[blockId]/page.tsx`:
 * se pintaban las dos columnas guardadas del bloque —`target_duration_seconds`
 * y `target_volume_meters`— **a pelo**, sin preguntar si tenían sentido para esa
 * disciplina ni si el número se sostenía.
 *
 * ── UNA CORRECCIÓN A MI PRIMERA MEDICIÓN, que conviene no repetir ───────────
 * La primera versión de este script comparaba `target_volume_meters` contra los
 * metros de esfuerzo de los peldaños y anunciaba que **el 25,1% no cuadraba**.
 * Esa cifra NO vale: son cantidades distintas —lo guardado es el volumen DE LA
 * ZONA, y lo medido son los metros de esfuerzo de todas las zonas—, así que
 * discrepar es lo normal, no un defecto. Mismo error de lente que ya nos costó
 * caro dos veces esta semana. Aquí solo se mide lo que sí es defendible:
 *
 *   1. cuántos bloques enseñan una medida **imposible** (≤10 m o ≤120 s), y
 *   2. cuántos de bici y carrera llevan un volumen **en metros**, que no es su
 *      unidad en esta app (van por tiempo).
 *
 * Y la confusión de fondo, que es la que de verdad importaba: lo guardado es el
 * trabajo EN SU ZONA, no lo que dura la sesión. Por eso un bloque de Z8 anunciaba
 * «1'» — es su minuto de Z8, no el entreno. La ficha ahora lo dice: «38' en Z3».
 *
 * SOLO LECTURA. Paginado (PostgREST corta en 1.000 filas sin avisar).
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** Por debajo de esto, la cifra no es una medida: es un resto de importación. */
const MINIMO_CREIBLE_M = 50;
const MINIMO_CREIBLE_S = 120;

interface Fila {
  id: number;
  disciplina: string;
  zona: string;
  segundos: number | null;
  metros: number | null;
}

async function main() {
  const filas: Fila[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db
      .from("workout_blocks")
      .select(
        "id, target_duration_seconds, target_volume_meters, disciplines!inner(code), zones!inner(code)",
      )
      .order("id", { ascending: true })
      .range(desde, desde + 999);
    if (error) throw error;
    const trozo = (data ?? []) as never as Array<Record<string, never>>;
    for (const r of trozo) {
      filas.push({
        id: (r as never as { id: number }).id,
        disciplina: ((r as never as { disciplines: { code: string } }).disciplines).code,
        zona: ((r as never as { zones: { code: string } }).zones).code,
        segundos: (r as never as { target_duration_seconds: number | null }).target_duration_seconds,
        metros: (r as never as { target_volume_meters: number | null }).target_volume_meters,
      });
    }
    if (trozo.length < 1000) break;
  }

  const imposibles = filas.filter(
    (f) =>
      (f.metros != null && f.metros < MINIMO_CREIBLE_M) ||
      (f.segundos != null && f.segundos < MINIMO_CREIBLE_S),
  );
  const metrosFueraDelAgua = filas.filter((f) => f.disciplina !== "natacion" && f.metros != null);
  const sinNinguna = filas.filter((f) => f.segundos == null && f.metros == null);

  const pct = (n: number) => `${((100 * n) / filas.length).toFixed(1)}%`;

  console.log(`\n${"=".repeat(72)}`);
  console.log("LA MEDIDA DE LA CABECERA, ¿SE SOSTIENE?");
  console.log("=".repeat(72));
  console.log(`Bloques: ${filas.length}\n`);
  console.log(`Con una medida IMPOSIBLE (<${MINIMO_CREIBLE_M} m o <${MINIMO_CREIBLE_S} s):  ${imposibles.length}  (${pct(imposibles.length)})`);

  const porDisc = new Map<string, number>();
  for (const f of imposibles) porDisc.set(f.disciplina, (porDisc.get(f.disciplina) ?? 0) + 1);
  for (const [d, n] of [...porDisc.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`     ${String(n).padStart(4)}  ${d}`);
  }

  console.log(`\nBici/carrera con volumen EN METROS (no es su unidad):  ${metrosFueraDelAgua.length}`);
  console.log(`     de ésos, con valor imposible:  ${metrosFueraDelAgua.filter((f) => (f.metros ?? 0) < MINIMO_CREIBLE_M).length}`);
  console.log(`\nSin ninguna medida guardada:  ${sinNinguna.length}`);

  console.log(`\nLOS 12 PEORES`);
  for (const f of imposibles.slice(0, 12)) {
    const cifra = f.metros != null ? `${f.metros} m` : `${f.segundos} s`;
    console.log(`  bloque ${String(f.id).padStart(4)} · ${f.disciplina.padEnd(9)} ${f.zona}  ·  la ficha decía «${cifra}»`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
