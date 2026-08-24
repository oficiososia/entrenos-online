/**
 * LA CELDA DEL CASO, volcada entera: `carrera · Z7 · desarrollo_progresion · N10`.
 * Sus peldaños al lado de lo que la rejilla propone hoy. SOLO LECTURA.
 *
 * Con `--todos` recorre los diez niveles de la coordenada.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  construirMatrizCelda,
  medirPeldanos,
  unidadDeCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { esCompuesta, notacionDeCasilla } from "@/lib/workouts/cell-matrix";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const DISC = process.env["CASO_DISC"] ?? "carrera";
const ZONA = process.env["CASO_ZONA"] ?? "Z7";
const OBJ = process.env["CASO_OBJ"] ?? "desarrollo_progresion";
const NIVELES = process.argv.includes("--todos") ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [10];

async function main() {
  const { data, error } = await db
    .from("workout_blocks")
    .select(
      "id, disciplines!inner(code), zones!inner(code), objectives!inner(code, name), athlete_levels!inner(n)",
    )
    .eq("disciplines.code", DISC)
    .eq("zones.code", ZONA)
    .eq("objectives.code", OBJ);
  if (error) throw error;
  const bloques = (data ?? []) as unknown as Array<{
    id: number;
    objectives: { code: string; name: string };
    athlete_levels: { n: number };
  }>;
  console.log(`${DISC} · ${ZONA} · ${bloques[0]?.objectives.name ?? OBJ} — ${bloques.length} bloques (niveles)`);

  for (const n of NIVELES) {
    const b = bloques.find((x) => x.athlete_levels.n === n);
    if (!b) {
      console.log(`\nN${n}: no hay bloque`);
      continue;
    }
    const { data: w, error: e2 } = await db
      .from("workouts")
      .select("id, description, structure, variation_index")
      .eq("block_id", b.id)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true });
    if (e2) throw e2;
    const peldanos: PeldanoDeCelda[] = (w ?? []).map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));

    const medidos = medirPeldanos(peldanos, DISC as never, ZONA, null);
    const comp = medidos.filter((m) => m.rasgos.reparto === "compuesta").length;
    console.log(`\n${"=".repeat(78)}`);
    console.log(`N${n}  (bloque ${b.id})  — ${peldanos.length} peldaños, ${medidos.length} medibles, ${comp} COMPUESTOS suyos`);
    console.log(`${"=".repeat(78)}`);
    console.log(`  SUS PELDAÑOS:`);
    for (const m of medidos) {
      console.log(
        `    #${String(m.indice ?? "?").padStart(2)}  ${m.texto.padEnd(40)} vol ${String(m.volumen).padStart(6)}  ` +
          `cont ${m.rasgos.continuidad.toFixed(4)}  ${m.rasgos.reparto}`,
      );
    }

    const matriz = construirMatrizCelda({
      disciplina: DISC as never,
      zona: ZONA,
      nivel: n,
      semilla: peldanos[0]!,
      peldanos,
      columnas: 2,
    });
    if (!matriz.medible) {
      console.log(`  NO MEDIBLE: ${matriz.motivo}`);
      continue;
    }
    // La MISMA regla que usa la pantalla. Codificarla a mano («carrera = s») es
    // lo que hacía que este volcado escribiera `5x5'` donde la app pinta `5x300`.
    const unidad = unidadDeCelda(peldanos[0]!, DISC as never, ZONA) ?? "m";
    console.log(`\n  LA REJILLA DE HOY (volúmenes ${matriz.esqueleto.volumes.join(" · ")}):`);
    matriz.esqueleto.rows.forEach((row, i) => {
      const celdas = row.cells.map((c, j) => {
        if (c !== null) {
          return (notacionDeCasilla(c, ZONA, unidad as "m" | "s") + (esCompuesta(c) ? "  <<COMPUESTA" : "")).padEnd(30);
        }
        const h = matriz.huecos.find((x) => x.fila === i + 1 && x.col === j + 1);
        return (h?.motivo.clase === "compuesta-no-tuya" ? `· RETIRADA ${h.motivo.descartada}` : "· hueco ·").padEnd(30);
      });
      console.log(
        `   f${String(i + 1).padStart(2)} cont ${row.rasgos.continuidad.toFixed(4)} ` +
          `${row.rasgos.reparto.padEnd(9)} | ${celdas.join("| ")}`,
      );
    });
    const compuestas = matriz.esqueleto.rows.flatMap((r) =>
      r.cells.filter((c) => c !== null && esCompuesta(c!)),
    ).length;
    const total = matriz.esqueleto.rows.flatMap((r) => r.cells.filter((c) => c !== null)).length;
    console.log(`\n  casillas con forma: ${total}, de ellas COMPUESTAS: ${compuestas}; huecos: ${matriz.huecos.length}`);
    for (const a of matriz.avisos) console.log(`   · ${a}`);
  }
}
void main();
