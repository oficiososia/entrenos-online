/**
 * ¿CUÁNTAS CASILLAS COMPUESTAS HAY, Y CUÁNTAS SE LLEVA ENTERAS EL CONVERSOR?
 *
 * El defecto que mide: la rejilla de la celda ya propone formas de DOS tamaños
 * (`4x50Z7 + 4x25Z7`), pero `lib/library/casilla-a-estructura.ts` solo entendía
 * `N × pieza`. De un `4x50 + 4x25` se llevaba 200 m de los 300 — y sin decirlo.
 *
 * Aquí no se juzga de oído: se barre el catálogo ENTERO con el motor real
 * (`construirMatrizCelda`), se convierte CADA casilla con el conversor real y se
 * compara el volumen de la estructura resultante con el volumen que la casilla
 * declara. Lo que no cuadra se cuenta y se nombra.
 *
 * Cero llamadas al modelo: es aritmética. SOLO LECTURA contra la base.
 *
 * ── LA TRAMPA DE LA CONSULTA QUE MIDE ──────────────────────────────────────
 * PostgREST corta en 1.000 filas (`db_max_rows`) y `.limit(20000)` NO lo
 * levanta: devuelve las mil primeras sin decir una palabra. La espina son
 * ~3.400 peldaños, así que se pagina con `.range()`. Un tope silencioso en la
 * consulta que mide es la misma clase de avería que un dato que falta y se
 * enseña como un cero.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_compuestas-barrido.ts
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  avisoDeCasillaSinDescanso,
  casillaAEstructura,
  metricaDeLaEstructura,
  type MetricaDeZona,
} from "@/lib/library/casilla-a-estructura";
import {
  construirMatrizCelda,
  unidadDeCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import { esCompuesta, notacionDeCasilla, type MatrixCell } from "@/lib/workouts/cell-matrix";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { structureToTrainingPeaksLaps } from "@/lib/workouts/trainingpeaks-format";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

interface Fila {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivel: number;
  workout: number;
  texto: string;
  structure: unknown;
  indice: number | null;
}

/** TODA la espina, en páginas de 1.000. Ver el docblock. */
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

/**
 * El VOLUMEN que de verdad lleva una estructura: se recorre el árbol y cada
 * `repeat` multiplica lo que cuelga de él. Es la vara con la que se caza la
 * exportación de menos — si la estructura suma 200 donde la casilla dice 300,
 * el conversor se dejó una parte por el camino.
 *
 * Los `rest` no cuentan: la casilla es volumen EN ZONA.
 */
function volumenDeEstructura(estructura: WorkoutStructure, unidad: "m" | "s"): number {
  const suma = (steps: readonly Step[]): number => {
    let total = 0;
    for (const s of steps) {
      if (s.type === "repeat") {
        total += (s.reps ?? 1) * suma(s.children ?? []);
        continue;
      }
      if (s.type !== "interval") continue;
      total += (unidad === "m" ? s.distance_m : s.duration_s) ?? 0;
    }
    return total;
  };
  return suma(estructura.steps);
}

interface Recuento {
  total: number;
  convierte: number;
  noConvierte: number;
  volumenCompleto: number;
  volumenCorto: number;
  /** Casillas que convierten pero de las que un formateador saca texto vacío. */
  sinTextoTp: number;
  sinTextoIcu: number;
  /** Casillas con >1 trozo a las que el aviso de «sin descanso» NO les sale. */
  sinAviso: number;
}

function nuevoRecuento(): Recuento {
  return {
    total: 0,
    convierte: 0,
    noConvierte: 0,
    volumenCompleto: 0,
    volumenCorto: 0,
    sinTextoTp: 0,
    sinTextoIcu: 0,
    sinAviso: 0,
  };
}

async function main() {
  const data = await leerEspina();

  const filas: Fila[] = data.map((r) => {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    return {
      disciplina: g("disciplines", "code") as DisciplineCode,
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

  const uniformes = nuevoRecuento();
  const compuestas = nuevoRecuento();
  const motivos = new Map<string, number>();
  const cortas: Array<{ celda: string; notacion: string; dice: number; lleva: number }> = [];
  const muestrasCompuestas: Array<{ celda: string; notacion: string; tp: string; icu: string }> = [];
  let celdasOk = 0;
  let celdasNoMedibles = 0;
  let celdasSinUnidad = 0;
  let celdasConAlgunaCompuesta = 0;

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
    if (!m.medible) {
      celdasNoMedibles++;
      continue;
    }
    const unidad = unidadDeCelda(peldanos[0]!, disciplina as DisciplineCode, zona!);
    if (unidad === null) {
      celdasSinUnidad++;
      continue;
    }
    celdasOk++;
    const metrica: MetricaDeZona | undefined = metricaDeLaEstructura(peldanos[0]!.structure);

    let compuestasAqui = 0;

    for (const fila of m.esqueleto.rows) {
      for (const cell of fila.cells) {
        if (cell === null) continue;
        const comp = esCompuesta(cell);
        const r = comp ? compuestas : uniformes;
        r.total += 1;
        if (comp) compuestasAqui += 1;

        const res = casillaAEstructura({ casilla: cell, zona: zona!, unidad, metrica });
        if (!res.ok) {
          r.noConvierte += 1;
          motivos.set(res.motivo, (motivos.get(res.motivo) ?? 0) + 1);
          continue;
        }
        r.convierte += 1;

        const lleva = volumenDeEstructura(res.estructura, unidad);
        if (Math.abs(lleva - cell.volume) < 1e-6) r.volumenCompleto += 1;
        else {
          r.volumenCorto += 1;
          if (cortas.length < 400) {
            cortas.push({
              celda: clave,
              notacion: notacionDeCasilla(cell, zona!, unidad),
              dice: cell.volume,
              lleva,
            });
          }
        }

        const tp = structureToTrainingPeaksLaps(res.estructura, disciplina as never);
        const icu =
          stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: disciplina as never }) ??
          "";
        if (tp.trim().length === 0) r.sinTextoTp += 1;
        if (icu.trim().length === 0) r.sinTextoIcu += 1;

        const trozos = cell.reps + (cell.segunda?.reps ?? 0);
        if (trozos > 1 && avisoDeCasillaSinDescanso({ casilla: cell, zona: zona!, unidad }) === null) {
          r.sinAviso += 1;
        }

        if (comp && muestrasCompuestas.length < 8) {
          muestrasCompuestas.push({
            celda: clave,
            notacion: notacionDeCasilla(cell, zona!, unidad),
            tp,
            icu,
          });
        }
      }
    }
    if (compuestasAqui > 0) celdasConAlgunaCompuesta += 1;
  }

  const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(1)}%`);
  const bloque = (nombre: string, r: Recuento) => {
    console.log(`\n${nombre}`);
    console.log(`  casillas:            ${r.total}`);
    console.log(`  convierten:          ${r.convierte}  (${pct(r.convierte, r.total)})`);
    console.log(`  NO convierten:       ${r.noConvierte}  (${pct(r.noConvierte, r.total)})`);
    console.log(
      `  volumen COMPLETO:    ${r.volumenCompleto}  (${pct(r.volumenCompleto, r.convierte)} de las que convierten)`,
    );
    console.log(
      `  volumen CORTO:       ${r.volumenCorto}  (${pct(r.volumenCorto, r.convierte)} de las que convierten)  ← exportar de menos`,
    );
    console.log(`  sin texto TrainingPeaks: ${r.sinTextoTp}   sin texto intervals.icu: ${r.sinTextoIcu}`);
    console.log(`  con >1 trozo y SIN aviso de descanso: ${r.sinAviso}`);
  };

  console.log(`\n${"=".repeat(72)}`);
  console.log("CASILLAS COMPUESTAS: ¿el conversor se las lleva ENTERAS?");
  console.log("=".repeat(72));
  console.log(`Peldaños leídos de la espina: ${filas.length}`);
  console.log(
    `Celdas-nivel: ${celdasOk} medidas · ${celdasNoMedibles} no medibles · ${celdasSinUnidad} sin unidad`,
  );
  console.log(`Celdas con al menos una casilla compuesta: ${celdasConAlgunaCompuesta}`);

  bloque("UNIFORMES (N × pieza)", uniformes);
  bloque("COMPUESTAS (a×p + b×q)", compuestas);

  if (motivos.size > 0) {
    console.log(`\nMOTIVOS DE NO CONVERTIR`);
    for (const [k, v] of [...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
      console.log(`  ${String(v).padStart(5)}  ${k}`);
    }
  }

  if (cortas.length > 0) {
    console.log(`\nEJEMPLOS DE EXPORTACIÓN CORTA (primeros 10 de ${cortas.length} recogidos)`);
    for (const c of cortas.slice(0, 10)) {
      console.log(`  ${c.celda}  ${c.notacion}  dice ${c.dice} → lleva ${c.lleva}`);
    }
  }

  if (muestrasCompuestas.length > 0) {
    console.log(`\nQUÉ TEXTO SALE DE UNA COMPUESTA (muestras)`);
    for (const s of muestrasCompuestas) {
      console.log(`\n  ── ${s.celda}   ${s.notacion}`);
      console.log(`  TrainingPeaks:\n${s.tp.split("\n").map((l) => `    ${l}`).join("\n")}`);
      console.log(`  intervals.icu:\n${s.icu.split("\n").map((l) => `    ${l}`).join("\n")}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
