/**
 * ¿DÓNDE va cada descanso y EN QUÉ UNIDAD? La distinción que el eje aplana.
 *
 * Su notación separa DOS cosas que la rejilla funde en un solo número:
 *   · DENTRO de la serie  → la escribe como SALIDA (`C/30"`), en TIEMPO.
 *   · ENTRE bloques       → la escribe como RECUPERACIÓN (`R=200Z1`), en METROS.
 *
 * Aquí se cuentan por separado: un `rest` dentro de un `repeat` es intra-serie;
 * un `rest` hermano de los bloques es entre-bloques. Y de cada uno, su unidad.
 *
 * Además: cuántas FILAS de una misma celda repiten la MISMA notación (lo que en
 * pantalla parece la misma casilla tres veces), y el coste ya registrado del
 * generador con IA.
 *
 * SOLO LECTURA. Paginado.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import {
  construirMatrizCelda,
  type MatrizCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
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

interface Cuenta {
  n: number;
  intraTiempo: number;
  intraDist: number;
  entreTiempo: number;
  entreDist: number;
  salidas: number;
  entrenosConSalida: number;
  /* Entrenos donde intra va en tiempo Y entre va en distancia (su patrón). */
  patronSuyo: number;
}

const nueva = (): Cuenta => ({
  n: 0,
  intraTiempo: 0,
  intraDist: 0,
  entreTiempo: 0,
  entreDist: 0,
  salidas: 0,
  entrenosConSalida: 0,
  patronSuyo: 0,
});

/** Cuenta rests separando por profundidad: dentro de un repeat, o fuera. */
function contar(st: WorkoutStructure, c: Cuenta) {
  let iT = 0,
    iD = 0,
    eT = 0,
    eD = 0,
    sal = 0;
  const rec = (steps: readonly Step[], dentroDeRepeat: boolean) => {
    for (const s of steps) {
      if (typeof s.send_off_s === "number" && s.send_off_s > 0) sal++;
      if (s.type === "rest") {
        const t = typeof s.duration_s === "number" && s.duration_s > 0;
        const d = typeof s.distance_m === "number" && s.distance_m > 0;
        if (dentroDeRepeat) {
          if (t) iT++;
          if (d) iD++;
        } else {
          if (t) eT++;
          if (d) eD++;
        }
      }
      if (s.children) rec(s.children, dentroDeRepeat || s.type === "repeat");
    }
  };
  rec(st.steps, false);
  c.n++;
  c.intraTiempo += iT;
  c.intraDist += iD;
  c.entreTiempo += eT;
  c.entreDist += eD;
  c.salidas += sal;
  if (sal > 0) c.entrenosConSalida++;
  // Su patrón: el ciclo dentro (salida en tiempo o rest en tiempo) y la
  // recuperación de bloque en metros.
  if ((sal > 0 || iT > 0) && eD > 0) c.patronSuyo++;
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
  const cab = (t: string) => console.log(`\n${"=".repeat(104)}\n${t}\n${"=".repeat(104)}`);
  console.log(`POBLACION: ${filas.length} peldanos.`);

  const porDisc = new Map<string, Cuenta>();
  const swimZ6 = nueva();
  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st || !Array.isArray(st.steps)) continue;
    const d = f.workout_blocks.disciplines.code;
    let c = porDisc.get(d);
    if (!c) porDisc.set(d, (c = nueva()));
    contar(st, c);
    if (d === "natacion" && f.workout_blocks.zones.code === "Z6") contar(st, swimZ6);
  }

  cab("1. DONDE VA EL DESCANSO, Y EN QUE UNIDAD");
  console.log(
    "poblacion         n  | INTRA-SERIE: tiempo  distancia  %tiempo | ENTRE BLOQUES: tiempo distancia %tiempo | salidas c/  entr. | patron suyo",
  );
  const linea = (nombre: string, c: Cuenta) => {
    const ti = c.intraTiempo + c.intraDist;
    const te = c.entreTiempo + c.entreDist;
    const p = (a: number, b: number) => (b === 0 ? "  -  " : `${((a / b) * 100).toFixed(1)}%`);
    console.log(
      `${nombre.padEnd(15)} ${String(c.n).padStart(5)} | ` +
        `${String(c.intraTiempo).padStart(12)} ${String(c.intraDist).padStart(10)} ${p(c.intraTiempo, ti).padStart(8)} | ` +
        `${String(c.entreTiempo).padStart(14)} ${String(c.entreDist).padStart(9)} ${p(c.entreTiempo, te).padStart(7)} | ` +
        `${String(c.salidas).padStart(10)} ${String(c.entrenosConSalida).padStart(5)} | ` +
        `${String(c.patronSuyo).padStart(6)} (${p(c.patronSuyo, c.n)})`,
    );
  };
  for (const [d, c] of [...porDisc].sort((a, b) => b[1].n - a[1].n)) linea(d, c);
  linea("natacion Z6", swimZ6);

  /* ------------------------------------------------------------------ */
  /* 2. FILAS QUE REPITEN LA MISMA NOTACION EN LA MISMA COLUMNA          */
  /* ------------------------------------------------------------------ */
  const celdas = new Map<string, Fila[]>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}|${wb.athlete_levels.n}|${f.block_id}`;
    const l = celdas.get(k);
    if (l) l.push(f);
    else celdas.set(k, [f]);
  }
  const ritmos = new Map<string, number | null>();
  let colsTotales = 0;
  let colsConRepetida = 0;
  let casillasEnRepeticion = 0;
  let casillasTotales = 0;
  const ejemplos: string[] = [];

  for (const [k, lista] of celdas) {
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
    const unidad = disciplina === "natacion" ? "m" : "s";
    const nCols = m.esqueleto.volumes.length;
    for (let col = 0; col < nCols; col++) {
      const textos: string[] = [];
      for (const row of m.esqueleto.rows) {
        const c = row.cells[col];
        if (c) textos.push(notacionDeCasilla(c, zona, unidad));
      }
      if (textos.length === 0) continue;
      colsTotales++;
      casillasTotales += textos.length;
      const cuenta = new Map<string, number>();
      for (const t of textos) cuenta.set(t, (cuenta.get(t) ?? 0) + 1);
      const repes = [...cuenta].filter(([, v]) => v > 1);
      if (repes.length > 0) {
        colsConRepetida++;
        casillasEnRepeticion += repes.reduce((a, [, v]) => a + v, 0);
        if (ejemplos.length < 10) {
          ejemplos.push(
            `${k} col${col + 1} (${m.esqueleto.volumes[col]}): ` +
              repes.map(([t, v]) => `«${t}» x${v}`).join(" · "),
          );
        }
      }
    }
  }

  cab("2. FILAS DISTINTAS QUE ESCRIBEN LA MISMA CASILLA (mismo texto, misma columna)");
  console.log(`columnas examinadas: ${colsTotales}`);
  console.log(
    `columnas con al menos una notacion repetida: ${colsConRepetida} (${((colsConRepetida / colsTotales) * 100).toFixed(1)}%)`,
  );
  console.log(
    `casillas que son un duplicado de otra de su misma columna: ${casillasEnRepeticion} de ${casillasTotales} (${((casillasEnRepeticion / casillasTotales) * 100).toFixed(1)}%)`,
  );
  console.log("\nejemplos:");
  for (const e of ejemplos) console.log("  " + e);

  /* ------------------------------------------------------------------ */
  /* 3. COSTE YA REGISTRADO DEL GENERADOR CON IA                        */
  /* ------------------------------------------------------------------ */
  cab("3. COSTE REAL YA REGISTRADO (tabla de uso de IA, task=workout_ladder)");
  const { data: uso, error: errUso } = await db
    .from("ai_usage")
    .select("task, model, prompt_tokens, completion_tokens, cost_usd, created_at, metadata")
    .eq("task", "workout_ladder")
    .order("created_at", { ascending: false })
    .limit(200);
  if (errUso) {
    console.log(`no se pudo leer ai_usage_events: ${errUso.message}`);
  } else if (!uso || uso.length === 0) {
    console.log("cero eventos registrados con task=workout_ladder.");
  } else {
    const n = uso.length;
    const s = (k: "prompt_tokens" | "completion_tokens" | "cost_usd") =>
      uso.reduce((a, r) => a + (Number((r as Record<string, unknown>)[k]) || 0), 0);
    console.log(`eventos: ${n} (ultimos 200)`);
    console.log(`  prompt tokens:     total ${s("prompt_tokens")}  media ${(s("prompt_tokens") / n).toFixed(0)}`);
    console.log(
      `  completion tokens: total ${s("completion_tokens")}  media ${(s("completion_tokens") / n).toFixed(0)}`,
    );
    console.log(`  coste USD:         total ${s("cost_usd").toFixed(4)}  media ${(s("cost_usd") / n).toFixed(5)}`);
    console.log(`  modelos: ${[...new Set(uso.map((r) => (r as Record<string, unknown>).model))].join(", ")}`);
    console.log(`  mas reciente: ${(uso[0] as Record<string, unknown>).created_at}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
