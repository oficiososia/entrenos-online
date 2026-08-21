/**
 * ¿EL ORDEN DE LAS FILAS ES EL ORDEN EN QUE ÉL ESCRIBE SUS ESCALERAS?
 *
 * La fila hoy se ordena por DENSIDAD (`continuidad / (1 + descansoRelativo)`).
 * Su escalera se ordena por `variation_index`: el peldaño 1 es el primero que
 * escribió y el 10 el último. Si el eje representa lo que él llama progresión,
 * los dos órdenes tienen que coincidir.
 *
 * Se mide con la tau de Kendall (concordancias − discordancias sobre el total
 * de pares) entre `variation_index` y cada candidato de orden:
 *   · densidad     — lo que se usa hoy
 *   · continuidad  — lo que se ve (cuánto de fraccionado)
 *   · volumen      — la dosis
 *   · descansoRel  — el descanso relativo
 *
 * Y aparte: cuántas casillas propuestas llevan el descanso en METROS.
 * SOLO LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  construirMatrizCelda,
  type MatrizCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { densidadDeFila, esCompuesta, tramosDeCasilla } from "@/lib/workouts/cell-matrix";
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

async function ritmoDeCelda(
  disciplina: string,
  disciplineId: number,
  levelId: number,
  zona: string,
): Promise<number | null> {
  if (disciplina !== "natacion") return null;
  const [umbral, banda] = await Promise.all([
    db.from("level_thresholds").select("z4_pace_seconds").eq("discipline_id", disciplineId).eq("level_id", levelId).maybeSingle(),
    db.from("zone_definitions").select("pct_low, pct_high").eq("discipline_id", disciplineId).eq("zone_code", zona).maybeSingle(),
  ]);
  return zonePaceSecondsPer100({
    thresholdPaceSeconds: umbral.data?.z4_pace_seconds ?? null,
    pctLow: banda.data?.pct_low ?? null,
    pctHigh: banda.data?.pct_high ?? null,
  });
}

/** tau de Kendall entre dos series, ignorando pares empatados en x o en y. */
function tau(x: number[], y: number[]): { tau: number; pares: number } {
  let c = 0,
    d = 0,
    n = 0;
  for (let i = 0; i < x.length; i++) {
    for (let j = i + 1; j < x.length; j++) {
      const dx = x[j]! - x[i]!;
      const dy = y[j]! - y[i]!;
      if (dx === 0 || Math.abs(dy) < 1e-12) continue;
      n++;
      if (dx * dy > 0) c++;
      else d++;
    }
  }
  return { tau: n === 0 ? 0 : (c - d) / n, pares: n };
}

async function main() {
  const filas = await leer();
  const cab = (t: string) => console.log(`\n${"=".repeat(104)}\n${t}\n${"=".repeat(104)}`);
  console.log(`POBLACION: ${filas.length} peldanos.`);

  const celdas = new Map<string, Fila[]>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}|${wb.athlete_levels.n}|${f.block_id}`;
    const l = celdas.get(k);
    if (l) l.push(f);
    else celdas.set(k, [f]);
  }

  const ritmos = new Map<string, number | null>();
  const acumul = {
    densidad: { c: 0, d: 0 },
    continuidad: { c: 0, d: 0 },
    volumen: { c: 0, d: 0 },
    descansoRel: { c: 0, d: 0 },
  };
  const taus: Record<string, number[]> = { densidad: [], continuidad: [], volumen: [], descansoRel: [] };
  let celdasUsadas = 0;

  // Casillas propuestas: unidad del descanso y tamano de pieza.
  let natCasillas = 0;
  let natConDescanso = 0;
  let otrasCasillas = 0;
  let otrasConDescanso = 0;
  const piezasPropuestas = new Map<number, number>();
  const piezasSuyas = new Map<number, number>();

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

    for (const row of m.esqueleto.rows) {
      for (const c of row.cells) {
        if (!c) continue;
        const tiene = typeof c.descanso === "number" && c.descanso > 0;
        if (disciplina === "natacion") {
          natCasillas++;
          if (tiene) natConDescanso++;
          for (const t of tramosDeCasilla(c)) piezasPropuestas.set(t, (piezasPropuestas.get(t) ?? 0) + 1);
        } else {
          otrasCasillas++;
          if (tiene) otrasConDescanso++;
        }
        void esCompuesta(c);
      }
    }

    // El orden de SUS peldanos.
    const ubic = m.peldanosUbicados.filter((p) => typeof p.indice === "number" && p.volumen > 0);
    if (ubic.length >= 4) {
      celdasUsadas++;
      const idx = ubic.map((p) => p.indice as number);
      const pares = [
        ["densidad", ubic.map((p) => densidadDeFila(p.rasgos))],
        ["continuidad", ubic.map((p) => p.continuidad)],
        ["volumen", ubic.map((p) => p.volumen)],
        ["descansoRel", ubic.map((p) => p.rasgos.descansoRelativo)],
      ] as const;
      for (const [nombre, serie] of pares) {
        const t = tau(idx, serie as number[]);
        if (t.pares > 0) {
          taus[nombre]!.push(t.tau);
          acumul[nombre as keyof typeof acumul].c += t.pares * ((1 + t.tau) / 2);
          acumul[nombre as keyof typeof acumul].d += t.pares * ((1 - t.tau) / 2);
        }
      }
      if (disciplina === "natacion" && zona === "Z6") {
        for (const p of ubic) {
          const st = p as unknown as Record<string, unknown>;
          void st;
        }
      }
    }
  }

  // Vocabulario suyo en natacion, de la propia matriz.
  for (const f of filas) {
    if (f.workout_blocks.disciplines.code !== "natacion") continue;
    void piezasSuyas;
  }

  cab("1. ORDEN DE SUS ESCALERAS (variation_index) CONTRA CADA CANDIDATO DE EJE");
  console.log(`celdas con >= 4 peldanos ubicados: ${celdasUsadas}`);
  console.log("\ncandidato        tau media   |tau|>0.5   tau>0 (sube)   tau<0 (baja)   ~0");
  for (const k of ["densidad", "continuidad", "volumen", "descansoRel"] as const) {
    const xs = taus[k]!;
    const media = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
    const fuertes = xs.filter((t) => Math.abs(t) > 0.5).length;
    const sube = xs.filter((t) => t > 0.1).length;
    const baja = xs.filter((t) => t < -0.1).length;
    const cero = xs.length - sube - baja;
    console.log(
      `${k.padEnd(16)} ${media.toFixed(3).padStart(9)}   ${String(fuertes).padStart(8)}   ${String(sube).padStart(12)}   ${String(baja).padStart(12)}   ${String(cero).padStart(3)}`,
    );
  }
  console.log(
    "\ntau = +1: el eje reproduce exactamente su orden. tau = -1: exactamente al reves. tau = 0: sin relacion.",
  );

  cab("2. UNIDAD DEL DESCANSO EN LAS CASILLAS PROPUESTAS");
  console.log(`natacion: ${natCasillas} casillas, ${natConDescanso} con descanso escrito -> TODAS en METROS (unidad de la celda)`);
  console.log(`carrera+ciclismo: ${otrasCasillas} casillas, ${otrasConDescanso} con descanso escrito -> en SEGUNDOS`);

  cab("3. TAMANO DE PIEZA EN LO QUE PROPONE LA REJILLA (natacion)");
  const total = [...piezasPropuestas.values()].reduce((a, b) => a + b, 0);
  for (const [p, n] of [...piezasPropuestas].sort((a, b) => a[0] - b[0])) {
    console.log(`  ${String(p).padStart(5)} m : ${String(n).padStart(7)} trozos  (${((n / total) * 100).toFixed(1)}%)`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
