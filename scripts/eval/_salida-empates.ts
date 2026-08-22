/**
 * LOS EMPATES DE SALIDA DEL CATÁLOGO — dónde la app elige por él.
 *
 * Cuando su tabla pieza → salida de una celda NO es unánime, la mayoría decide;
 * pero cuando dos salidas van a la MISMA cuenta ya no hay mayoría que contar, y
 * quedarse con una es una elección de la app. Esa regla —quedarse con la más
 * corta— **la escribió un agente, no él** (ver `DESEMPATE_DE_SALIDA` en
 * `lib/library/anclas-de-celda.ts`).
 *
 * Este barrido dice cuántos empates hay de verdad, en qué celdas, y qué cambia
 * si se resuelven con la otra regla. Sirve para poder preguntárselo con los
 * números delante en vez de con una intuición.
 *
 * SOLO LECTURA. Ni una escritura, ni en la base ni en el catálogo.
 * PAGINADO: PostgREST corta en 1.000 filas y no avisa (ver `TAMANO_DE_PAGINA`
 * en `lib/library/queries.ts`) — un barrido sin `.range()` mediría un trozo del
 * catálogo y daría la cifra por buena, que es exactamente el fallo que este
 * repositorio ya pagó dos veces esta semana.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json \
 *     scripts/eval/_salida-empates.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  anclasDeCelda,
  notacionDeTiempo,
  type DesempateDeSalida,
  type PeldanoSuyo,
} from "@/lib/library/anclas-de-celda";
import { ritmoDeZonaParaCelda } from "@/lib/library/ritmo-de-celda";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

/** Recorre una tabla entera con `.range()`. Sin esto la cifra sale corta y muda. */
async function todas<T>(
  construir: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await construir(desde, desde + PAGINA - 1);
    if (error) throw new Error(`lectura fallida: ${JSON.stringify(error)}`);
    const pagina = data ?? [];
    filas.push(...pagina);
    if (pagina.length < PAGINA) break;
  }
  return filas;
}

interface Bloque {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number | null;
  level_id: number;
}

async function main() {
  const bloques = await todas<Bloque>((d, h) =>
    db
      .from("workout_blocks")
      .select("id, discipline_id, zone_id, objective_id, level_id")
      .order("id")
      .range(d, h),
  );
  const entrenos = await todas<{ block_id: number; description: string | null; variation_index: number | null }>(
    (d, h) =>
      db
        .from("workouts")
        .select("block_id, description, variation_index")
        .order("id")
        .range(d, h),
  );
  const [disc, zonas, niveles, objetivos] = await Promise.all([
    db.from("disciplines").select("id, code"),
    db.from("zones").select("id, code"),
    db.from("athlete_levels").select("id, n"),
    db.from("objectives").select("id, code"),
  ]);
  const codDisc = new Map((disc.data ?? []).map((d) => [d.id, d.code as string]));
  const codZona = new Map((zonas.data ?? []).map((z) => [z.id, z.code as string]));
  const nDeNivel = new Map((niveles.data ?? []).map((l) => [l.id, l.n as number]));
  const codObj = new Map((objetivos.data ?? []).map((o) => [o.id, o.code as string]));

  const porBloque = new Map<number, PeldanoSuyo[]>();
  for (const w of entrenos) {
    const texto = (w.description ?? "").trim();
    if (texto.length === 0) continue;
    const arr = porBloque.get(w.block_id) ?? [];
    arr.push({ indice: w.variation_index ?? null, texto });
    porBloque.set(w.block_id, arr);
  }

  let grupos = 0;
  let noUnanimes = 0;
  let empates = 0;
  let cuotaSuma = 0;
  const celdasConEmpate = new Set<string>();
  const celdasConGrupos = new Set<string>();
  const cambian: string[] = [];
  const detalle: string[] = [];

  for (const b of bloques) {
    const peldanos = porBloque.get(b.id) ?? [];
    if (peldanos.length === 0) continue;
    const d = codDisc.get(b.discipline_id);
    const z = codZona.get(b.zone_id);
    const n = nDeNivel.get(b.level_id);
    if (!d || !z || n === undefined) continue;
    const nombre = `${d}·${z}·${b.objective_id != null ? (codObj.get(b.objective_id) ?? "?") : "—"}·N${n}`;
    const ritmo = await ritmoDeZonaParaCelda(
      db as never,
      { discipline_id: b.discipline_id, level_id: b.level_id },
      d as never,
      z,
      n,
    ).catch(() => null);
    const pace = ritmo?.valor ?? null;

    const lee = (reg: DesempateDeSalida) =>
      anclasDeCelda(peldanos, d as never, z, pace, reg);
    const corta = lee("mas-corta");
    const larga = lee("mas-larga");

    if (corta.salidaPorPieza.length > 0) celdasConGrupos.add(nombre);
    for (const s of corta.salidaPorPieza) {
      grupos++;
      cuotaSuma += s.cuota;
      if (s.otras.length > 0) noUnanimes++;
      if (s.empate) {
        empates++;
        celdasConEmpate.add(nombre);
        detalle.push(
          `  ${nombre}  pieza ${s.pieza}  →  ${s.empatadas.map((x) => `C/${notacionDeTiempo(x)}`).join(" y ")} ` +
            `(${s.apariciones} apariciones, cuota ${(s.cuota * 100).toFixed(0)}%)  ·  la app pone C/${notacionDeTiempo(s.salida)}`,
        );
        const otra = larga.salidaPorPieza.find((x) => x.pieza === s.pieza);
        if (otra && otra.salida !== s.salida) {
          cambian.push(
            `  ${nombre}  pieza ${s.pieza}: más corta → C/${notacionDeTiempo(s.salida)} · más larga → C/${notacionDeTiempo(otra.salida)}`,
          );
        }
      }
    }
  }

  console.log(`\nGrupos celda×pieza con salida escrita ....... ${grupos}`);
  console.log(
    `NO unánimes (hay más de una salida) ......... ${noUnanimes} (${((noUnanimes / Math.max(1, grupos)) * 100).toFixed(1)}%)`,
  );
  console.log(`Cuota media de la dominante ................. ${((cuotaSuma / Math.max(1, grupos)) * 100).toFixed(1)}%`);
  console.log(
    `EMPATES REALES (la app elige) ............... ${empates} en ${celdasConEmpate.size} celdas de ${celdasConGrupos.size}`,
  );
  if (detalle.length > 0) {
    console.log(`\nDónde la app elige por él:`);
    for (const d of detalle) console.log(d);
  }
  if (cambian.length > 0) {
    console.log(`\nQué cambiaría con la otra regla (\`mas-larga\`):`);
    for (const c of cambian) console.log(c);
  }
  console.log("");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
