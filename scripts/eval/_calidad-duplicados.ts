/**
 * ¿POR QUÉ SE REPITE LA MISMA CASILLA EN VARIAS FILAS?
 *
 * Dos causas posibles y hay que separarlas:
 *   A. filas con la MISMA continuidad que solo se diferencian en el descanso
 *      (las que existen desde que la fila es DENSIDAD);
 *   B. filas con continuidad DISTINTA a las que la banda de ±15% les asigna la
 *      misma forma (compuesta o uniforme).
 *
 * Y de paso: casillas con piezas FUERA de su vocabulario de la celda.
 * SOLO LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { construirMatrizCelda, type MatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { notacionDeCasilla } from "@/lib/workouts/cell-matrix";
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
    discipline_id: number;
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
        "id, description, structure, variation_index, block_id, workout_blocks!inner(discipline_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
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

async function ritmoDeCelda(d: string, di: number, li: number, z: string): Promise<number | null> {
  if (d !== "natacion") return null;
  const [u, b] = await Promise.all([
    db.from("level_thresholds").select("z4_pace_seconds").eq("discipline_id", di).eq("level_id", li).maybeSingle(),
    db.from("zone_definitions").select("pct_low, pct_high").eq("discipline_id", di).eq("zone_code", z).maybeSingle(),
  ]);
  return zonePaceSecondsPer100({
    thresholdPaceSeconds: u.data?.z4_pace_seconds ?? null,
    pctLow: b.data?.pct_low ?? null,
    pctHigh: b.data?.pct_high ?? null,
  });
}

async function main() {
  const filas = await leer();
  const celdas = new Map<string, Fila[]>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}|${wb.athlete_levels.n}|${f.block_id}`;
    const l = celdas.get(k);
    if (l) l.push(f);
    else celdas.set(k, [f]);
  }
  const ritmos = new Map<string, number | null>();

  let paresDup = 0;
  let dupMismaCont = 0;
  let dupDistintaCont = 0;
  let filasTotales = 0;
  let filasMismaCont = 0;
  let casillasTotales = 0;
  let fueraVocab = 0;
  let celdasConFuera = 0;
  let celdasMedidas = 0;

  for (const [, lista] of celdas) {
    const wb = lista[0]!.workout_blocks;
    const disciplina = wb.disciplines.code as DisciplineCode;
    const zona = wb.zones.code;
    const rk = `${wb.discipline_id}|${wb.level_id}|${zona}`;
    if (!ritmos.has(rk)) ritmos.set(rk, await ritmoDeCelda(disciplina, wb.discipline_id, wb.level_id, zona));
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
        ritmoZona: ritmos.get(rk) == null ? null : { valor: ritmos.get(rk)!, procedencia: "medida" },
        techoVolumen: undefined,
      });
    } catch {
      continue;
    }
    if (!m.medible) continue;
    celdasMedidas++;
    const unidad = disciplina === "natacion" ? "m" : "s";

    filasTotales += m.esqueleto.rows.length;
    // Filas que comparten continuidad con otra de la misma celda.
    const conts = m.esqueleto.rows.map((r) => r.rasgos.continuidad);
    for (let i = 0; i < conts.length; i++) {
      if (conts.some((c, j) => j !== i && Math.abs(c - conts[i]!) < 1e-9)) filasMismaCont++;
    }

    if (m.casillasFueraDeVocabulario.length > 0) celdasConFuera++;
    fueraVocab += m.casillasFueraDeVocabulario.length;

    for (let col = 0; col < m.esqueleto.volumes.length; col++) {
      const porTexto = new Map<string, number[]>();
      m.esqueleto.rows.forEach((row, i) => {
        const c = row.cells[col];
        if (!c) return;
        casillasTotales++;
        const t = notacionDeCasilla(c, zona, unidad);
        const l = porTexto.get(t);
        if (l) l.push(i);
        else porTexto.set(t, [i]);
      });
      for (const [, idxs] of porTexto) {
        if (idxs.length < 2) continue;
        for (let a = 0; a < idxs.length; a++) {
          for (let b = a + 1; b < idxs.length; b++) {
            paresDup++;
            const ca = m.esqueleto.rows[idxs[a]!]!.rasgos.continuidad;
            const cb = m.esqueleto.rows[idxs[b]!]!.rasgos.continuidad;
            if (Math.abs(ca - cb) < 1e-9) dupMismaCont++;
            else dupDistintaCont++;
          }
        }
      }
    }
  }

  const cab = (t: string) => console.log(`\n${"=".repeat(96)}\n${t}\n${"=".repeat(96)}`);
  cab("CAUSA DE LAS CASILLAS REPETIDAS");
  console.log(`celdas medidas: ${celdasMedidas}   filas totales: ${filasTotales}   casillas: ${casillasTotales}`);
  console.log(
    `filas que COMPARTEN continuidad con otra de su celda: ${filasMismaCont} (${((filasMismaCont / filasTotales) * 100).toFixed(1)}%) -> son las que nacieron al meter el descanso en el eje`,
  );
  console.log(`\npares de casillas identicas en la misma columna: ${paresDup}`);
  console.log(
    `  A) las dos filas tienen la MISMA continuidad (solo cambia el descanso): ${dupMismaCont} (${((dupMismaCont / paresDup) * 100).toFixed(1)}%)`,
  );
  console.log(
    `  B) continuidad distinta, misma forma por la banda de +-15%:             ${dupDistintaCont} (${((dupDistintaCont / paresDup) * 100).toFixed(1)}%)`,
  );

  cab("PIEZAS FUERA DE SU VOCABULARIO");
  console.log(`casillas fuera de vocabulario: ${fueraVocab} de ${casillasTotales} (${((fueraVocab / casillasTotales) * 100).toFixed(1)}%)`);
  console.log(`celdas con al menos una: ${celdasConFuera} de ${celdasMedidas} (${((celdasConFuera / celdasMedidas) * 100).toFixed(1)}%)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
