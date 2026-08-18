/**
 * CASILLAS COMPUESTAS DE VERDAD, para que el test no se las invente.
 *
 * Saca del catálogo real —con el motor real— unas cuantas casillas de dos
 * tamaños con los rasgos que hacen difícil el camino, y las imprime con TODO lo
 * que el test necesita para reproducirlas sin base de datos: coordenada de la
 * celda, entreno semilla, forma, volumen, unidad y métrica.
 *
 * Existe porque los casos de `casilla-a-estructura.test.ts` tienen que ser
 * suyos. Una casilla inventada prueba la aritmética; una casilla suya prueba que
 * lo que el entrenador ve en pantalla se copia entero.
 *
 * SOLO LECTURA. Paginado (PostgREST corta en 1.000 filas sin avisar).
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_compuestas-muestras.ts
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { metricaDeLaEstructura } from "@/lib/library/casilla-a-estructura";
import {
  construirMatrizCelda,
  unidadDeCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { esCompuesta, notacionDeCasilla, type MatrixCell } from "@/lib/workouts/cell-matrix";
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

interface Muestra {
  celda: string;
  bloque: number;
  semilla: number;
  textoSemilla: string;
  unidad: "m" | "s";
  metrica: string;
  cell: MatrixCell;
  notacion: string;
}

/** Los rasgos que hacen difícil el camino. Uno de cada, y ya. */
const RASGOS: Array<{ nombre: string; test: (mu: Muestra) => boolean }> = [
  {
    nombre: "compuesta en METROS con las dos partes de varias repeticiones",
    test: (mu) => mu.unidad === "m" && mu.cell.reps > 1 && (mu.cell.segunda?.reps ?? 0) > 1,
  },
  {
    nombre: "compuesta en METROS con la PRIMERA parte de una sola repetición (las 831 sin aviso)",
    test: (mu) => mu.unidad === "m" && mu.cell.reps === 1,
  },
  {
    nombre: "compuesta en METROS con la SEGUNDA parte de una sola repetición",
    test: (mu) => mu.unidad === "m" && mu.cell.segunda?.reps === 1,
  },
  {
    nombre: "compuesta en SEGUNDOS (bici/carrera)",
    test: (mu) => mu.unidad === "s",
  },
  {
    nombre: "compuesta en SEGUNDOS con métrica de potencia observada",
    test: (mu) => mu.unidad === "s" && mu.metrica === "power",
  },
  {
    nombre: "compuesta con MUCHAS repeticiones en la segunda parte",
    test: (mu) => (mu.cell.segunda?.reps ?? 0) >= 10,
  },
];

async function main() {
  const data = await leerEspina();

  interface Fila {
    disciplina: DisciplineCode;
    zona: string;
    objetivo: string;
    nivel: number;
    bloque: number;
    workout: number;
    texto: string;
    structure: unknown;
    indice: number | null;
  }

  const filas: Fila[] = data.map((r) => {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    return {
      disciplina: g("disciplines", "code") as DisciplineCode,
      zona: g("zones", "code"),
      objetivo: g("objectives", "code"),
      nivel: Number((wb as never as { athlete_levels: { n: number } }).athlete_levels.n),
      bloque: Number((wb as never as { id: number }).id),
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

  const todas: Muestra[] = [];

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
    const unidad = unidadDeCelda(peldanos[0]!, disciplina as DisciplineCode, zona!);
    if (unidad === null) continue;
    const metrica = metricaDeLaEstructura(peldanos[0]!.structure) ?? "(ninguna)";

    for (const fila of m.esqueleto.rows) {
      for (const cell of fila.cells) {
        if (cell === null || !esCompuesta(cell)) continue;
        todas.push({
          celda: clave,
          bloque: grupo[0]!.bloque,
          semilla: peldanos[0]!.id,
          textoSemilla: peldanos[0]!.texto.slice(0, 90),
          unidad,
          metrica,
          cell,
          notacion: notacionDeCasilla(cell, zona!, unidad),
        });
      }
    }
  }

  console.log(`\nCompuestas encontradas en el catálogo: ${todas.length}\n`);

  for (const rasgo of RASGOS) {
    const mu = todas.find(rasgo.test);
    console.log(`── ${rasgo.nombre}`);
    if (!mu) {
      console.log(`   (ninguna en el catálogo)\n`);
      continue;
    }
    console.log(`   celda      : ${mu.celda}   (bloque ${mu.bloque})`);
    console.log(`   semilla    : workout ${mu.semilla}  «${mu.textoSemilla}»`);
    console.log(`   unidad     : ${mu.unidad}    métrica: ${mu.metrica}`);
    console.log(`   notación   : ${mu.notacion}`);
    console.log(
      `   casilla    : { reps: ${mu.cell.reps}, piece: ${mu.cell.piece}, volume: ${mu.cell.volume}, volumeDeviation: ${mu.cell.volumeDeviation}, segunda: { reps: ${mu.cell.segunda!.reps}, piece: ${mu.cell.segunda!.piece} } }`,
    );
    console.log(
      `   comprobación: ${mu.cell.reps}×${mu.cell.piece} + ${mu.cell.segunda!.reps}×${mu.cell.segunda!.piece} = ${mu.cell.reps * mu.cell.piece + mu.cell.segunda!.reps * mu.cell.segunda!.piece}\n`,
    );
  }

  // El reparto por unidad, para saber sobre qué población está medido todo esto.
  const enMetros = todas.filter((t) => t.unidad === "m").length;
  console.log(`Reparto: ${enMetros} en metros · ${todas.length - enMetros} en segundos`);
  const primeraUna = todas.filter((t) => t.cell.reps === 1).length;
  const segundaUna = todas.filter((t) => t.cell.segunda?.reps === 1).length;
  console.log(`Con la PRIMERA parte de 1 repetición: ${primeraUna}`);
  console.log(`Con la SEGUNDA parte de 1 repetición: ${segundaUna}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
