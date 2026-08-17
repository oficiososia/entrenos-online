/**
 * ¿CUÁNTOS ENTRENOS SUYOS NO CABEN EN SU PROPIA REJILLA, Y POR QUÉ?
 *
 * Su petición del 2026-08-18: *«no hay que mirar tan al detalle, un poco de
 * vista general de lo que se está haciendo, y ver todos los entrenos que no
 * caben y por qué»*.
 *
 * Barre TODAS las celdas del catálogo con el motor real (`construirMatrizCelda`)
 * y agrupa por MOTIVO. Cero llamadas al modelo: es aritmética. Solo lectura.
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

/**
 * TODA la espina, en páginas de 1.000.
 *
 * `.limit(20000)` NO trae 20.000: PostgREST corta en 1.000 filas
 * (`db_max_rows`) y devuelve las primeras mil sin decir una palabra. Medido el
 * 2026-08-18: la espina son **3.416 peldaños** y este barrido veía 1.000 — el
 * 29%. Todos los recuentos que salieron de aquí antes de esta fecha (las «310
 * celdas-nivel», los «963 entrenos», los «297 que no caben») son una muestra
 * arbitraria, no la foto. Un tope silencioso en la consulta que mide es la
 * misma clase de avería que un dato que falta y se enseña como un cero.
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

  const filas: Fila[] = (data ?? []).map((r) => {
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

  // Agrupar por CELDA-NIVEL: es la unidad que construye una matriz.
  const porCelda = new Map<string, Fila[]>();
  for (const f of filas) {
    const k = `${f.disciplina}|${f.zona}|${f.objetivo}|${f.nivel}`;
    porCelda.set(k, [...(porCelda.get(k) ?? []), f]);
  }

  const motivos = new Map<string, number>();
  let medibles = 0;
  let conCasilla = 0;
  let celdasOk = 0;
  let celdasNoMedibles = 0;
  const peoresCeldas: Array<{ celda: string; fuera: number; total: number }> = [];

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
    } catch (err) {
      motivos.set("EXCEPCIÓN del motor", (motivos.get("EXCEPCIÓN del motor") ?? 0) + grupo.length);
      continue;
    }
    if (!m.medible) {
      celdasNoMedibles++;
      motivos.set("la celda no es medible", (motivos.get("la celda no es medible") ?? 0) + grupo.length);
      continue;
    }
    celdasOk++;
    const ub = m.peldanosUbicados ?? [];
    medibles += ub.length;
    const fuera = ub.filter((u) => u.casilla === null);
    conCasilla += ub.length - fuera.length;
    const base = m.pasos[0]?.volume ?? 0;
    for (const u of fuera) {
      const k = u.codigo ?? "(sin código)";
      motivos.set(k, (motivos.get(k) ?? 0) + 1);
      // ¿Está por DEBAJO de la columna base? El eje solo crece hacia arriba.
      if (base > 0 && u.volumen < base) {
        motivos.set("  ↳ de ésos, por DEBAJO de la columna base", (motivos.get("  ↳ de ésos, por DEBAJO de la columna base") ?? 0) + 1);
      }
    }
    if (fuera.length > 0) peoresCeldas.push({ celda: clave, fuera: fuera.length, total: ub.length });
  }

  const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(1)}%`);

  console.log(`\n${"=".repeat(64)}`);
  console.log("LA FOTO: ¿caben sus entrenos en su propia rejilla?");
  console.log("=".repeat(64));
  console.log(`Celdas-nivel con matriz: ${celdasOk}  ·  sin poder medir: ${celdasNoMedibles}`);
  console.log(`Entrenos suyos medidos:  ${medibles}`);
  console.log(`  · CABEN:    ${conCasilla}  (${pct(conCasilla, medibles)})`);
  console.log(`  · NO caben: ${medibles - conCasilla}  (${pct(medibles - conCasilla, medibles)})`);

  console.log(`\nPOR QUÉ NO CABEN`);
  for (const [k, v] of [...motivos.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(v).padStart(5)}  ${k}`);
  }

  console.log(`\nLAS 12 CELDAS PEORES`);
  for (const c of peoresCeldas.sort((a, b) => b.fuera - a.fuera).slice(0, 12)) {
    console.log(`  ${String(c.fuera).padStart(3)}/${c.total}  ${c.celda}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
