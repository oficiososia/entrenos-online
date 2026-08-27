/**
 * EL TERCER EJE (CUÁNTOS BLOQUES): qué cambia en el catálogo entero.
 *
 * Se ejecuta ANTES y DESPUÉS del cambio con la misma vara, y compara:
 *
 *   · cuántos peldaños suyos parten el trabajo en más de un bloque;
 *   · cuántas CASILLAS tienen más de un peldaño suyo dentro (la rejilla no
 *     los separa) y cuántos peldaños están ahí metidos;
 *   · cuántos peldaños se quedan SIN casilla, por motivo — la contrapartida:
 *     un eje que separa también puede dejar a alguien fuera;
 *   · cuántas casillas propone la rejilla en total.
 *
 * SOLO LECTURA. Paginado con .range().
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_eje-bloques-medir.ts
 */
import * as dotenv from "dotenv";
import * as path from "node:path";
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import {
  bloquesDeEntreno,
  construirMatrizCelda,
  type MatrizCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

interface Fila {
  id: number;
  description: string | null;
  structure: unknown;
  variation_index: number | null;
  block_id: number;
  workout_blocks: {
    id: number;
    discipline_id: number;
    zone_id: number;
    objective_id: number;
    level_id: number;
    disciplines: { code: string };
    zones: { code: string };
    objectives: { code: string };
    athlete_levels: { n: number };
  };
}

async function leer(): Promise<Fila[]> {
  const PAGINA = 1000;
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, block_id, workout_blocks!inner(id, discipline_id, zone_id, objective_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

async function ritmoDeCelda(
  disciplina: string,
  disciplineId: number,
  levelId: number,
  zona: string,
): Promise<number | null> {
  if (disciplina !== "natacion") return null;
  const [umbral, banda] = await Promise.all([
    db
      .from("level_thresholds")
      .select("z4_pace_seconds")
      .eq("discipline_id", disciplineId)
      .eq("level_id", levelId)
      .maybeSingle(),
    db
      .from("zone_definitions")
      .select("pct_low, pct_high")
      .eq("discipline_id", disciplineId)
      .eq("zone_code", zona)
      .maybeSingle(),
  ]);
  return zonePaceSecondsPer100({
    thresholdPaceSeconds: umbral.data?.z4_pace_seconds ?? null,
    pctLow: banda.data?.pct_low ?? null,
    pctHigh: banda.data?.pct_high ?? null,
  });
}

async function main() {
  const filas = await leer();
  const celdas = new Map<string, Fila[]>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}|N${wb.athlete_levels.n}|b${f.block_id}`;
    const l = celdas.get(k);
    if (l) l.push(f);
    else celdas.set(k, [f]);
  }

  /* 1. POBLACIÓN */
  const porBloques = new Map<number, number>();
  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st || !Array.isArray(st.steps)) continue;
    const b = bloquesDeEntreno(st.steps);
    porBloques.set(b, (porBloques.get(b) ?? 0) + 1);
  }
  console.log(
    `POBLACION: ${filas.length} peldanos en ${celdas.size} celdas (workout_blocks con peldanos).`,
  );
  const total = [...porBloques.values()].reduce((a, b) => a + b, 0);
  const mas1 = [...porBloques].filter(([k]) => k > 1).reduce((a, [, v]) => a + v, 0);
  console.log(
    `peldanos por n de bloques: ` +
      [...porBloques]
        .sort((a, b) => a[0] - b[0])
        .map(([k, v]) => `${k}=${v}`)
        .join("  ") +
      `   |  >1 bloque: ${mas1} (${((mas1 / total) * 100).toFixed(1)}%)`,
  );

  /* 2. LA REJILLA, CELDA A CELDA */
  const ritmos = new Map<string, number | null>();
  let medibles = 0;
  let casillas = 0;
  let filasTotales = 0;
  let apiladas = 0;
  let peldanosApilados = 0;
  let celdasConApiladas = 0;
  let conCasilla = 0;
  let sinCasilla = 0;
  let retiradas = 0;
  let celdasConRetirada = 0;
  const motivos = new Map<string, number>();
  const ejemplos: string[] = [];

  for (const [k, lista] of celdas) {
    const wb = lista[0]!.workout_blocks;
    const disciplina = wb.disciplines.code as DisciplineCode;
    const zona = wb.zones.code;
    const rk = `${wb.discipline_id}|${wb.level_id}|${zona}`;
    if (!ritmos.has(rk)) {
      ritmos.set(rk, await ritmoDeCelda(disciplina, wb.discipline_id, wb.level_id, zona));
    }
    const ritmo = ritmos.get(rk) ?? null;
    const peldanos: PeldanoDeCelda[] = lista.map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));
    let m: MatrizCelda;
    try {
      m = construirMatrizCelda({
        disciplina,
        zona,
        nivel: wb.athlete_levels.n,
        semilla: peldanos[0]!,
        peldanos,
        columnas: 5,
        ritmoZona: ritmo === null ? null : { valor: ritmo, procedencia: "medida" },
        techoVolumen: undefined,
      });
    } catch {
      continue;
    }
    if (!m.medible) continue;
    medibles++;
    filasTotales += m.esqueleto.rows.length;
    const r = m.huecos.filter((h) => h.motivo.clase === "repetida").length;
    retiradas += r;
    if (r > 0) celdasConRetirada++;
    for (const row of m.esqueleto.rows) for (const c of row.cells) if (c) casillas++;

    const porCasilla = new Map<string, number>();
    for (const u of m.peldanosUbicados) {
      if (u.casilla === null) {
        sinCasilla++;
        motivos.set(u.codigo ?? "sin_codigo", (motivos.get(u.codigo ?? "sin_codigo") ?? 0) + 1);
        continue;
      }
      conCasilla++;
      const clave = `${u.casilla.fila}:${u.casilla.col}`;
      porCasilla.set(clave, (porCasilla.get(clave) ?? 0) + 1);
    }
    let hayApilada = false;
    for (const [, n] of porCasilla) {
      if (n < 2) continue;
      apiladas++;
      peldanosApilados += n;
      hayApilada = true;
      if (ejemplos.length < 15) ejemplos.push(`${k}  ${n} peldanos en una casilla`);
    }
    if (hayApilada) celdasConApiladas++;
  }

  console.log(`\nceldas medibles: ${medibles} de ${celdas.size}`);
  console.log(`filas de rejilla: ${filasTotales}   ·   casillas propuestas: ${casillas}`);
  console.log(
    `casillas retiradas por repetida: ${retiradas}   ·   celdas con alguna: ${celdasConRetirada}`,
  );
  console.log(`peldanos CON casilla: ${conCasilla}   ·   SIN casilla: ${sinCasilla}`);
  console.log(
    `  motivos: ${[...motivos]
      .sort((a, b) => b[1] - a[1])
      .map(([m2, n]) => `${m2}:${n}`)
      .join("  ")}`,
  );
  console.log(
    `\nCASILLAS COMPARTIDAS (mas de un peldano suyo dentro): ${apiladas}` +
      `   ·   peldanos metidos ahi: ${peldanosApilados}` +
      `   ·   celdas afectadas: ${celdasConApiladas}`,
  );
  console.log(`ejemplos:\n  ${ejemplos.join("\n  ")}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
