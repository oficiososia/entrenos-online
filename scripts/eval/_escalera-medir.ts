/**
 * MEDIDA de los defectos de la ESCALERA DE PROGRESIÓN, sobre la población real.
 * SOLO LECTURA — 0 escrituras.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_escalera-medir.ts
 *
 * OJO: PostgREST corta en 1.000 filas (`db_max_rows`) y `.limit(N)` NO lo
 * levanta — devuelve las mil primeras sin avisar. Aquí se pagina con `.range()`
 * en bucle y se comprueba el total con un `count: "exact"` aparte.
 *
 * Mide cuatro cosas, una por defecto de la pantalla:
 *   A) DURACIÓN — ¿cuántos peldaños enseñan un número que solo suma los
 *      descansos cronometrados e ignora las piezas por distancia?
 *   B) NOTACIÓN — ¿cuántos peldaños tienen texto del entrenador, y en cuántos
 *      el re-dibujado desde `structure` lo contradice o le come contenido?
 *   C) COLUMNAS CONSTANTES — por bloque: ¿cuántas escaleras enseñan el MISMO
 *      valor en las diez filas de estado/continuidad/origen?
 *   D) ORIGEN — ¿cuántos peldaños tienen de verdad linaje (padre o fuente)?
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import { structureToPlainText } from "@/components/library/block-ladder-view";
import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import { summarizeWorkload } from "@/lib/workouts/progression";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

type Fila = {
  id: number;
  block_id: number | null;
  variation_index: number | null;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
  parent_workout_id: number | null;
  source: string | null;
};

const PAGINA = 1000;

async function traerTodo(): Promise<Fila[]> {
  const { count, error: cErr } = await db
    .from("workouts")
    .select("id", { count: "exact", head: true })
    .not("variation_index", "is", null);
  if (cErr) throw cErr;
  console.log(`count(exact) de peldaños = ${count}`);

  const filas: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, block_id, variation_index, description, structure, structure_status, parent_workout_id, source",
      )
      .not("variation_index", "is", null)
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  console.log(`filas traídas paginando = ${filas.length}`);
  if (count != null && filas.length !== count) {
    console.log(`  ¡AVISO! la paginación no cuadra con el count exacto`);
  }
  return filas;
}

/* ---------------------------------------------------------------- */
/* A) ¿La duración total está COMPLETA o es una suma parcial?        */
/* ---------------------------------------------------------------- */

type Censo = {
  pasosConTiempo: number;
  pasosSinTiempo: number; // pasos que ocupan tiempo real pero no lo declaran
  segundos: number;
};

function censar(steps: Step[], mult: number, acc: Censo): void {
  for (const step of steps) {
    if (step.type === "repeat") {
      if (step.children) censar(step.children, mult * (step.reps ?? 1), acc);
      continue;
    }
    // interval | rest | ramp: los tres ocupan tiempo del atleta.
    if (step.duration_s !== undefined) {
      acc.pasosConTiempo += mult;
      acc.segundos += step.duration_s * mult;
    } else {
      acc.pasosSinTiempo += mult;
    }
  }
}

function censarEstructura(s: WorkoutStructure): Censo {
  const acc: Censo = { pasosConTiempo: 0, pasosSinTiempo: 0, segundos: 0 };
  censar(s.steps, 1, acc);
  return acc;
}

/* ---------------------------------------------------------------- */

function moda<T>(valores: T[]): { valor: T; veces: number } {
  const m = new Map<T, number>();
  for (const v of valores) m.set(v, (m.get(v) ?? 0) + 1);
  let mejor: T = valores[0];
  let veces = 0;
  for (const [v, n] of m) if (n > veces) [mejor, veces] = [v, n];
  return { valor: mejor, veces };
}

const THRESHOLD_FRAGMENTED = 5;
const THRESHOLD_CONTINUOUS = 2;

function contarIntervalos(steps: Step[], mult = 1): number {
  let n = 0;
  for (const step of steps) {
    if (step.type === "repeat") {
      if (step.children) n += contarIntervalos(step.children, mult * (step.reps ?? 1));
    } else if (step.type === "interval") n += mult;
  }
  return n;
}

function continuidad(structure: unknown): string {
  if (!isValidStructure(structure)) return "—";
  const n = contarIntervalos((structure as WorkoutStructure).steps);
  if (n === 0) return "—";
  if (n >= THRESHOLD_FRAGMENTED) return "fragmentado";
  if (n <= THRESHOLD_CONTINUOUS) return "continuo";
  return "mixto";
}

async function main() {
  const filas = await traerTodo();

  /* ---------------- A) duración ---------------- */
  let sinEstructura = 0;
  let todoCronometrado = 0;
  let todoPorDistancia = 0; // ni un solo paso con tiempo → hoy sale "—", bien
  let mentiraParcial = 0; // ENSEÑA un número que solo cuenta una parte
  const ejemplos: string[] = [];

  /* ---------------- B) notación ---------------- */
  let conTextoSuyo = 0;
  let sinTextoSuyo = 0;
  let redibujadoDistinto = 0;
  let redibujadoPierdeParentesis = 0; // su anotación "(...)" desaparece
  let redibujadoCambiaDescansos = 0; // sus descansos marcados con zona salen sin ella

  /* ---------------- D) origen ---------------- */
  let conLinaje = 0;

  for (const f of filas) {
    const s = isValidStructure(f.structure)
      ? (f.structure as WorkoutStructure)
      : null;

    if (!s) {
      sinEstructura++;
    } else {
      const c = censarEstructura(s);
      const total = summarizeWorkload(s).total_duration_s;
      if (c.pasosSinTiempo === 0 && c.pasosConTiempo > 0) todoCronometrado++;
      else if (c.pasosConTiempo === 0) todoPorDistancia++;
      else {
        mentiraParcial++;
        if (ejemplos.length < 8) {
          ejemplos.push(
            `  w${f.id} (bloque ${f.block_id} #${f.variation_index}): enseña ${Math.round(
              total / 60,
            )} min sumando ${c.pasosConTiempo} pasos cronometrados e ignorando ${c.pasosSinTiempo} por distancia`,
          );
        }
      }
    }

    const suyo = (f.description ?? "").trim();
    if (suyo) {
      conTextoSuyo++;
      const redibujado = structureToPlainText(f.structure, f.description);
      if (redibujado !== suyo) redibujadoDistinto++;
      const anotaciones = suyo.match(/\([^)]*\)/g) ?? [];
      if (anotaciones.length > 0 && !anotaciones.some((a) => redibujado.includes(a))) {
        redibujadoPierdeParentesis++;
      }
      if (/r\s*=?\s*\d+\s*Z\d/i.test(suyo) && /r=\d+m(?!Z)/.test(redibujado)) {
        redibujadoCambiaDescansos++;
      }
    } else {
      sinTextoSuyo++;
    }

    if (f.parent_workout_id != null || (f.source && f.source !== "coach")) conLinaje++;
  }

  /* ---------------- C) columnas constantes por bloque ---------------- */
  const porBloque = new Map<number, Fila[]>();
  for (const f of filas) {
    if (f.block_id == null) continue;
    const arr = porBloque.get(f.block_id) ?? [];
    arr.push(f);
    porBloque.set(f.block_id, arr);
  }

  let escalerasMulti = 0;
  let estadoConstante = 0;
  let continuidadConstante = 0;
  let origenTodoVacio = 0;
  let estadoConstanteRuidoso = 0; // constante Y ademas no es "parsed"/"manual"

  for (const [, rungs] of porBloque) {
    if (rungs.length < 2) continue;
    escalerasMulti++;

    const estados = rungs.map((r) => r.structure_status ?? "null");
    const e = moda(estados);
    if (e.veces === rungs.length) {
      estadoConstante++;
      if (e.valor !== "parsed" && e.valor !== "manual") estadoConstanteRuidoso++;
    }

    const conts = rungs.map((r) => continuidad(r.structure));
    if (moda(conts).veces === rungs.length) continuidadConstante++;

    const sinOrigen = rungs.every(
      (r) => r.parent_workout_id == null && (!r.source || r.source === "coach"),
    );
    if (sinOrigen) origenTodoVacio++;
  }

  const pct = (n: number, total: number) =>
    `${n} (${((100 * n) / total).toFixed(1)}%)`;

  console.log(`\n======================================================`);
  console.log(`A) DURACIÓN — sobre ${filas.length} peldaños`);
  console.log(`======================================================`);
  console.log(`  sin estructura válida ....... ${pct(sinEstructura, filas.length)}`);
  console.log(`  todo cronometrado (fiable) .. ${pct(todoCronometrado, filas.length)}`);
  console.log(`  todo por distancia (sale —) . ${pct(todoPorDistancia, filas.length)}`);
  console.log(`  NÚMERO PARCIAL (el defecto) . ${pct(mentiraParcial, filas.length)}`);
  console.log(`  ejemplos:`);
  for (const e of ejemplos) console.log(e);

  console.log(`\n======================================================`);
  console.log(`B) NOTACIÓN — sobre ${filas.length} peldaños`);
  console.log(`======================================================`);
  console.log(`  con texto del entrenador .... ${pct(conTextoSuyo, filas.length)}`);
  console.log(`  SIN texto (habría fallback) . ${pct(sinTextoSuyo, filas.length)}`);
  console.log(
    `  re-dibujado != su texto ..... ${pct(redibujadoDistinto, Math.max(1, conTextoSuyo))} de los que tienen texto`,
  );
  console.log(`  se come su anotación (...) .. ${redibujadoPierdeParentesis}`);
  console.log(`  cambia sus descansos con zona ${redibujadoCambiaDescansos}`);

  console.log(`\n======================================================`);
  console.log(`C) COLUMNAS CONSTANTES — ${escalerasMulti} escaleras de 2+ peldaños`);
  console.log(`======================================================`);
  console.log(`  estado igual en TODAS las filas ......... ${pct(estadoConstante, escalerasMulti)}`);
  console.log(`   ...y además pinta aviso (no parsed) ... ${pct(estadoConstanteRuidoso, escalerasMulti)}`);
  console.log(`  continuidad igual en TODAS las filas ... ${pct(continuidadConstante, escalerasMulti)}`);
  console.log(`  origen vacío en TODAS las filas ........ ${pct(origenTodoVacio, escalerasMulti)}`);

  console.log(`\n======================================================`);
  console.log(`D) ORIGEN — peldaños con linaje real`);
  console.log(`======================================================`);
  console.log(`  con padre o fuente != coach ... ${pct(conLinaje, filas.length)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
