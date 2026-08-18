/**
 * ¿CUÁNTAS CASILLAS DE LA REJILLA CONTIENEN MÁS DE UN ENTRENO SUYO?
 *
 * Su observación del 2026-08-18, mirando la celda del bloque 105: *«al intentar
 * agrupar las filas se unen entrenos en celdas y esto no es viable, porque si es
 * real no puede haber más de un entreno por celda en la matriz»*.
 *
 * Tiene razón en el caso que señala: sus peldaños 3, 5, 7 y 9 caen los cuatro en
 * la casilla `8x75Z6 · 600 m`. Los cuatro tienen 600 m de trabajo en Z6 y el
 * mismo tamaño de trozo efectivo — y sin embargo son entrenos DISTINTOS:
 *
 *   #3  3x100Z6 C/2'15 r=100Z1 + 6x50Z6 C/1'30
 *   #5  2x(2x(1x100Z6 C/2' + 1x50Z6 C/1'15))100Z1
 *   #7  3x(100Z6 C/2'15 + 2x50 Z6 C/1'30)R=200Z1
 *   #9  2x(2x100Z6 C/2'15 r=100Z1 + 2x50Z6 C/1'30)R=100Z1
 *
 * Lo que los separa no es ni el volumen ni el tamaño de trozo: es CÓMO están
 * ordenados y con qué recuperación. Los dos ejes de hoy no lo ven.
 *
 * Esto mide el alcance real: cuántas casillas del catálogo entero tienen 2+
 * entrenos suyos dentro, para saber si es una anomalía de una celda o un límite
 * del modelo de dos ejes.
 *
 * SOLO LECTURA. Paginado (PostgREST corta en 1.000 filas sin avisar).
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

interface Fila {
  bloque: number;
  disciplina: string;
  zona: string;
  objetivo: string;
  nivel: number;
  workout: number;
  texto: string;
  structure: unknown;
  indice: number | null;
}

async function main() {
  const data = await leerEspina();

  const filas: Fila[] = data.map((r) => {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    return {
      bloque: Number((wb as never as { id: number }).id),
      disciplina: g("disciplines", "code"),
      zona: g("zones", "code"),
      objetivo: g("objectives", "code"),
      nivel: Number((wb as never as { athlete_levels: { n: number } }).athlete_levels.n),
      workout: (r as never as { id: number }).id,
      texto: ((r as never as { description: string | null }).description ?? "").trim(),
      structure: (r as never as { structure: unknown }).structure,
      indice: (r as never as { variation_index: number | null }).variation_index,
    };
  });

  const porCelda = new Map<string, Fila[]>();
  for (const f of filas) {
    const k = `${f.disciplina}|${f.zona}|${f.objetivo}|${f.nivel}`;
    porCelda.set(k, [...(porCelda.get(k) ?? []), f]);
  }

  let casillasConEntreno = 0;
  let casillasCompartidas = 0;
  let peldanosApilados = 0;
  let celdasConAlgunaCompartida = 0;
  let celdasMedidas = 0;
  const reparto = new Map<number, number>(); // nº de entrenos en la casilla → cuántas casillas
  const peores: Array<{ celda: string; casilla: string; cuantos: number; textos: string[] }> = [];

  for (const [clave, grupo] of porCelda) {
    const [disciplina, zona, , nivelStr] = clave.split("|");
    const peldanos: PeldanoDeCelda[] = grupo.map((f) => ({
      id: f.workout,
      texto: f.texto,
      structure: f.structure,
      indice: f.indice,
    }));
    let m;
    try {
      m = construirMatrizCelda({
        disciplina: disciplina as DisciplineCode,
        zona: zona!,
        nivel: Number(nivelStr),
        semilla: peldanos[0]!,
        peldanos,
      });
    } catch {
      continue;
    }
    if (!m.medible) continue;
    celdasMedidas++;

    // Agrupar los peldaños ubicados por la casilla que les tocó.
    const porCasilla = new Map<string, Fila[]>();
    for (const u of m.peldanosUbicados ?? []) {
      if (!u.casilla) continue;
      // OJO: el campo es `col`, no `columna`. Con el nombre equivocado esto
      // devolvía `undefined` y agrupaba TODA una fila en una sola clave, dando
      // un 51,6% de casillas compartidas que no era verdad. Medir mal el
      // instrumento es el error que más caro ha salido hoy.
      const k = `${u.casilla.fila}|${u.casilla.col}`;
      const fila = grupo.find((f) => f.workout === u.id);
      if (!fila) continue;
      porCasilla.set(k, [...(porCasilla.get(k) ?? []), fila]);
    }

    let algunaCompartidaAqui = false;
    for (const [kc, dentro] of porCasilla) {
      casillasConEntreno++;
      reparto.set(dentro.length, (reparto.get(dentro.length) ?? 0) + 1);
      if (dentro.length > 1) {
        casillasCompartidas++;
        peldanosApilados += dentro.length;
        algunaCompartidaAqui = true;
        peores.push({
          celda: clave,
          casilla: kc,
          cuantos: dentro.length,
          textos: dentro.map((d) => `#${d.indice} ${d.texto.slice(0, 62)}`),
        });
      }
    }
    if (algunaCompartidaAqui) celdasConAlgunaCompartida++;
  }

  const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(1)}%`);

  console.log(`\n${"=".repeat(70)}`);
  console.log("¿CUÁNTOS ENTRENOS SUYOS COMPARTEN CASILLA?");
  console.log("=".repeat(70));
  console.log(`Celdas medibles:              ${celdasMedidas}`);
  console.log(`Casillas con al menos 1:      ${casillasConEntreno}`);
  console.log(`  · con MÁS de uno:           ${casillasCompartidas}  (${pct(casillasCompartidas, casillasConEntreno)})`);
  console.log(`Entrenos suyos apilados:      ${peldanosApilados}`);
  console.log(`Celdas con alguna compartida: ${celdasConAlgunaCompartida}  (${pct(celdasConAlgunaCompartida, celdasMedidas)})`);

  console.log(`\nREPARTO — cuántos entrenos caen en la misma casilla`);
  for (const [n, c] of [...reparto.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(`  ${String(n).padStart(2)} entreno(s):  ${String(c).padStart(5)} casillas`);
  }

  console.log(`\nLAS 8 PEORES, con los entrenos que se apilan`);
  for (const p of peores.sort((a, b) => b.cuantos - a.cuantos).slice(0, 8)) {
    console.log(`\n  ${p.cuantos} en la misma casilla — ${p.celda}  (fila|col ${p.casilla})`);
    for (const t of p.textos) console.log(`     ${t}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
