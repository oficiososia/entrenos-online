/**
 * LA REJILLA DE LA CELDA DEL CASO, tal y como la construye la pantalla.
 *
 * Mismos ingredientes que `app/(app)/library/cell-matrix-actions.ts`
 * (semilla = peldaño #1, espina completa, ritmo de la zona del nivel), para
 * poder mirar las FILAS antes y después del arreglo. SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_fuera-de-zona-rejilla.ts [disciplina] [zona] [objetivo] [nivel]
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { construirMatrizCelda, medirPeldanos, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { notacionDeCasilla, notacionDeDosis, piezaEfectiva, mismaBandaDeFila } from "@/lib/workouts/cell-matrix";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
import { ZONA_AJENA_MINIMA_DE_TRABAJO } from "@/lib/workouts/hardness";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const [disciplina = "natacion", zona = "Z6", objetivo = "mantenimiento", nivelStr = "10"] =
  process.argv.slice(2);
const nivel = Number(nivelStr);

async function main() {
  console.log(`ZONA_AJENA_MINIMA_DE_TRABAJO = ${ZONA_AJENA_MINIMA_DE_TRABAJO}\n`);

  const { data: bloque } = await db
    .from("workout_blocks")
    .select(
      "id, discipline_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    )
    .eq("disciplines.code", disciplina)
    .eq("zones.code", zona)
    .eq("objectives.code", objetivo)
    .eq("athlete_levels.n", nivel)
    .maybeSingle();
  if (!bloque) {
    console.log("celda no encontrada");
    return;
  }
  const b = bloque as unknown as { id: number; discipline_id: number; level_id: number };

  const [umbral, banda] = await Promise.all([
    db.from("level_thresholds").select("z4_pace_seconds").eq("discipline_id", b.discipline_id).eq("level_id", b.level_id).maybeSingle(),
    db.from("zone_definitions").select("pct_low, pct_high").eq("discipline_id", b.discipline_id).eq("zone_code", zona).maybeSingle(),
  ]);
  const ritmo =
    disciplina === "natacion"
      ? zonePaceSecondsPer100({
          thresholdPaceSeconds: umbral.data?.z4_pace_seconds ?? null,
          pctLow: banda.data?.pct_low ?? null,
          pctHigh: banda.data?.pct_high ?? null,
        })
      : null;

  const { data: ws } = await db
    .from("workouts")
    .select("id, description, structure, variation_index")
    .eq("block_id", b.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });

  const peldanos: PeldanoDeCelda[] = (ws ?? []).map((w) => ({
    id: w.id,
    texto: (w.description ?? "").trim(),
    structure: w.structure,
    indice: w.variation_index,
  }));

  console.log(`${disciplina}·${zona}·${objetivo}·N${nivel} — bloque ${b.id} — ${peldanos.length} peldaños — ritmo ${ritmo?.toFixed(1) ?? "—"} s/100 m\n`);

  const medidos = medirPeldanos(peldanos, disciplina as DisciplineCode, zona, ritmo);
  console.log("RASGOS DE CADA PELDAÑO SUYO (la coordenada de fila)");
  console.log("  pel  volumen  continuidad  descRel  reparto");
  for (const m of medidos)
    console.log(
      `  #${String(m.indice).padStart(2)}  ${String(m.volumen).padStart(7)}  ${m.rasgos.continuidad.toFixed(4).padStart(11)}  ${m.rasgos.descansoRelativo.toFixed(3).padStart(7)}  ${m.rasgos.reparto}`,
    );

  console.log(`\n  ¿QUÉ PELDAÑOS COMPARTEN BANDA DE FILA? (mismaBandaDeFila)`);
  for (let i = 0; i < medidos.length; i++)
    for (let j = i + 1; j < medidos.length; j++)
      if (mismaBandaDeFila(medidos[i]!.rasgos, medidos[j]!.rasgos))
        console.log(`    #${medidos[i]!.indice} ≡ #${medidos[j]!.indice}`);

  const m = construirMatrizCelda({
    disciplina: disciplina as DisciplineCode,
    zona,
    nivel,
    semilla: peldanos[0]!,
    peldanos,
    ritmoZona: ritmo != null ? { valor: ritmo, procedencia: "probe" } : null,
  });

  if (!m.medible) {
    console.log(`\nNO MEDIBLE: ${m.motivo}`);
    return;
  }

  const u = m.semilla.unidad;
  console.log(`\nCOLUMNAS  ${m.esqueleto.volumes.join("  ")}`);
  console.log(`REJILLA (${m.esqueleto.rows.length} filas × ${m.esqueleto.volumes.length} columnas)`);
  console.log(`  fila   cont    desc  reparto     casillas`);
  m.esqueleto.rows.forEach((row, i) => {
    const etiqueta = row.cells.find((c) => c !== null);
    const pieza = etiqueta ? Math.round(piezaEfectiva(etiqueta)) : 0;
    const celdas = row.cells
      .map((c) =>
        c === null
          ? "—".padEnd(30)
          : `${notacionDeCasilla(c, zona, u)}${c.descanso ? ` r=${notacionDeDosis(c.descanso, u)}` : ""}`.padEnd(30),
      )
      .join("");
    console.log(
      `  f${String(i + 1).padStart(2)} ${row.rasgos.continuidad.toFixed(4)} ${row.rasgos.descansoRelativo.toFixed(3).padStart(6)}${row.rasgos.descansoCompleto ? " " : "?"} ${row.rasgos.reparto.padEnd(10)} (≈${pieza}${u}) ${celdas}`,
    );
  });

  console.log(`\nCONTENCIÓN  ${m.contencion.conCasilla}/${m.peldanosUbicados.length} peldaños con casilla`);
  for (const p of m.peldanosUbicados)
    console.log(
      `  ${p.casilla ? `f${p.casilla.fila}·c${p.casilla.col}` : "  —   "}  #${String(p.indice).padStart(2)}  ${String(p.volumen).padStart(5)}  cont ${p.continuidad.toFixed(4)}  descRel ${p.rasgos.descansoRelativo.toFixed(3)}  ${p.texto.slice(0, 55)}`,
    );

  console.log(`\nAVISOS (${m.avisos.length})`);
  for (const a of m.avisos) console.log(`  · ${a}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
