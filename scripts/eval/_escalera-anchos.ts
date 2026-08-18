/**
 * ¿CUÁNTO SITIO pide la notación del entrenador, y tiene el VOLUMEN el mismo
 * defecto de suma parcial que la duración?
 * SOLO LECTURA — 0 escrituras.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_escalera-anchos.ts
 *
 * Paginado con `.range()` (PostgREST corta en 1.000 filas y `.limit()` no lo
 * levanta).
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const P = 1000;

type Fila = {
  id: number;
  block_id: number | null;
  description: string | null;
  structure: unknown;
};

/**
 * El VOLUMEN solo se queda corto si hay ESFUERZOS (intervals) medidos en tiempo
 * conviviendo con esfuerzos medidos en distancia: un descanso cronometrado
 * (`r=10"`) aporta 0 m y eso es CORRECTO — no nadas durante la pausa.
 */
function esfuerzosPorMedida(
  steps: Step[],
  mult: number,
  acc: { conDistancia: number; conTiempo: number; mudos: number },
): void {
  for (const step of steps) {
    if (step.type === "repeat") {
      if (step.children) esfuerzosPorMedida(step.children, mult * (step.reps ?? 1), acc);
      continue;
    }
    if (step.type !== "interval") continue;
    if (step.distance_m !== undefined) acc.conDistancia += mult;
    else if (step.duration_s !== undefined) acc.conTiempo += mult;
    else acc.mudos += mult;
  }
}

async function main() {
  const filas: Fila[] = [];
  for (let d = 0; ; d += P) {
    const { data, error } = await db
      .from("workouts")
      .select("id, block_id, description, structure")
      .not("variation_index", "is", null)
      .order("id")
      .range(d, d + P - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as Fila[]));
    if (!data || data.length < P) break;
  }
  console.log(`peldaños: ${filas.length}`);

  /* ---- anchos de SU notación ---- */
  const largos = filas
    .map((f) => (f.description ?? "").trim().length)
    .sort((a, b) => a - b);
  const pctl = (p: number) => largos[Math.min(largos.length - 1, Math.floor((p / 100) * largos.length))];
  console.log(`\nLARGO de la notación del entrenador (caracteres)`);
  console.log(`  mediana ${pctl(50)} · p75 ${pctl(75)} · p90 ${pctl(90)} · p95 ${pctl(95)} · p99 ${pctl(99)} · máx ${largos[largos.length - 1]}`);
  for (const corte of [40, 50, 60, 70, 80, 100]) {
    const n = largos.filter((l) => l > corte).length;
    console.log(`  más de ${corte} caracteres: ${n} (${((100 * n) / largos.length).toFixed(1)}%)`);
  }

  /* ---- ¿el VOLUMEN también miente? ---- */
  let volCompleto = 0;
  let volParcial = 0;
  let volCero = 0;
  const ej: string[] = [];
  for (const f of filas) {
    if (!isValidStructure(f.structure)) continue;
    const acc = { conDistancia: 0, conTiempo: 0, mudos: 0 };
    esfuerzosPorMedida((f.structure as WorkoutStructure).steps, 1, acc);
    if (acc.conDistancia === 0) volCero++;
    else if (acc.conTiempo === 0 && acc.mudos === 0) volCompleto++;
    else {
      volParcial++;
      if (ej.length < 6) {
        ej.push(
          `  w${f.id} (bloque ${f.block_id}): ${acc.conDistancia} esfuerzos por distancia + ${acc.conTiempo} por tiempo + ${acc.mudos} sin medida — «${(f.description ?? "").slice(0, 60)}»`,
        );
      }
    }
  }
  console.log(`\nVOLUMEN — ¿suma parcial?`);
  console.log(`  sin esfuerzos por distancia (sale —) . ${volCero}`);
  console.log(`  todo por distancia (fiable) ......... ${volCompleto}`);
  console.log(`  MEZCLA → cifra corta ................ ${volParcial} (${((100 * volParcial) / filas.length).toFixed(1)}%)`);
  for (const e of ej) console.log(e);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
