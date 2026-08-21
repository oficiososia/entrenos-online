/**
 * ¿EN QUÉ NOTACIÓN ESCRIBE LA REJILLA EL DESCANSO, Y CUÁNTAS CASILLAS SIGUE
 * OFRECIENDO DOS VECES? Sobre las 472 celdas del catálogo. SOLO LECTURA.
 *
 * Es la vara con la que se comprueban los dos arreglos del 2026-08-21, y por eso
 * mide las dos cosas con la MISMA pasada:
 *
 *   1. **La notación.** Cada casilla de natación, clasificada por lo que
 *      escribe: la SALIDA en tiempo (`C/≈30"`), la recuperación en tiempo
 *      (`r≈15"`), en metros (`r=`/`r≈`), el suelo (`r≥`) o nada. Antes del
 *      arreglo eran 4.636 de 4.681 en metros.
 *
 *   2. **Las repetidas**, con las DOS varas, porque no dicen lo mismo:
 *      · la de la FORMA sola —con la que se midió el 52,1% de partida—, que
 *        cuenta como repetida su escalera de descanso entera;
 *      · la de lo que se PINTA (`firmaVisibleDeCasilla`), que es la que la
 *        rejilla usa para retirar una casilla y la única que responde a «¿se ve
 *        repetida?».
 *
 * Pagina con `.range()`: PostgREST corta en 1.000 filas y `.limit()` no lo
 * levanta.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { construirMatrizCelda, type MatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { notacionDeCasilla, notacionDeDescanso } from "@/lib/workouts/cell-matrix";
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
  const P = 1000;
  const out: Fila[] = [];
  for (let d = 0; ; d += P) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, block_id, workout_blocks!inner(discipline_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(d, d + P - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < P) break;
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

function empuja<T>(m: Map<string, T[]>, k: string, v: T): void {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
}

async function main() {
  const filas = await leer();
  const celdas = new Map<string, Fila[]>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}|${wb.athlete_levels.n}|${f.block_id}`;
    empuja(celdas, k, f);
  }
  const ritmos = new Map<string, number | null>();

  let celdasMedidas = 0;
  let filasTot = 0;
  let casillas = 0;
  let retiradas = 0;
  let celdasConRetirada = 0;
  let filasVaciadas = 0;
  let visiblesDup = 0;
  let formaDup = 0;
  let casillasEnFormaDup = 0;
  let casillasEnVisibleDup = 0;
  let nadoCasillas = 0;
  let nadoSalida = 0;
  let nadoMetros = 0;
  let nadoSuelo = 0;
  let nadoTiempo = 0;
  let nadoSinDescanso = 0;
  const dupPorDisciplina = new Map<string, number>();
  const deltas: number[] = [];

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
    filasTot += m.esqueleto.rows.length;

    const rep = m.huecos.filter((h) => h.motivo.clase === "repetida").length;
    retiradas += rep;
    if (rep > 0) celdasConRetirada++;
    filasVaciadas += m.esqueleto.rows.filter((r) => r.cells.every((c) => c === null)).length;

    for (let col = 0; col < m.esqueleto.volumes.length; col++) {
      const visible = new Map<string, number[]>();
      const forma = new Map<string, number[]>();
      m.esqueleto.rows.forEach((row, i) => {
        const c = row.cells[col];
        if (!c) return;
        casillas++;
        const shape = notacionDeCasilla(c, zona, unidad);
        const desc = notacionDeDescanso(c, row.rasgos, unidad);
        if (disciplina === "natacion") {
          nadoCasillas++;
          if (desc === null) nadoSinDescanso++;
          else if (desc.startsWith("C/")) nadoSalida++;
          else if (desc.endsWith(" m")) {
            if (desc.startsWith("r≥")) nadoSuelo++;
            else nadoMetros++;
          } else nadoTiempo++;
        }
        empuja(visible, `${shape} ${desc ?? ""}`, i);
        empuja(forma, shape, i);
      });
      for (const [, idx] of visible)
        if (idx.length > 1) {
          visiblesDup += (idx.length * (idx.length - 1)) / 2;
          casillasEnVisibleDup += idx.length;
        }
      for (const [, g] of forma) {
        if (g.length < 2) continue;
        const pares = (g.length * (g.length - 1)) / 2;
        formaDup += pares;
        casillasEnFormaDup += g.length;
        dupPorDisciplina.set(disciplina, (dupPorDisciplina.get(disciplina) ?? 0) + pares);
        for (let a = 0; a < g.length; a++) {
          for (let b = a + 1; b < g.length; b++) {
            const ca = m.esqueleto.rows[g[a]!]!.cells[col]!;
            const cb = m.esqueleto.rows[g[b]!]!.cells[col]!;
            const da = ca.salidas?.[0] ?? ca.descanso ?? 0;
            const dbv = cb.salidas?.[0] ?? cb.descanso ?? 0;
            const esc = Math.max(da, dbv);
            if (esc > 0) deltas.push(Math.abs(da - dbv) / esc);
          }
        }
      }
    }
  }

  const p = (n: number, d: number) => `${n} (${((n / d) * 100).toFixed(1)}%)`;
  console.log(`celdas medidas: ${celdasMedidas}   filas: ${filasTot}   casillas: ${casillas}`);
  console.log(
    `\nRETIRADAS POR REPETIDA: ${retiradas}  en ${celdasConRetirada} celdas   (filas que quedan enteras en blanco: ${filasVaciadas})`,
  );
  console.log(`pares que se PINTAN identicos que quedan: ${visiblesDup}   (solo pueden ser casillas suyas)`);
  console.log(`casillas metidas en un par que se pinta identico: ${p(casillasEnVisibleDup, casillas)}`);
  console.log(`pares con la misma FORMA y distinto descanso: ${formaDup}`);
  console.log(`  casillas metidas en uno de esos pares (la vara de su medida): ${p(casillasEnFormaDup, casillas)}`);
  for (const [d, n] of [...dupPorDisciplina].sort((a, b) => b[1] - a[1])) console.log(`    ${d}: ${n}`);
  deltas.sort((a, b) => a - b);
  const q = (x: number) => (deltas.length ? deltas[Math.floor(deltas.length * x)]! : 0);
  console.log(
    `  separacion relativa del descanso en esos pares: p10=${(q(0.1) * 100).toFixed(1)}%  mediana=${(q(0.5) * 100).toFixed(1)}%  p90=${(q(0.9) * 100).toFixed(1)}%`,
  );
  console.log(`\nNATACION: ${nadoCasillas} casillas`);
  console.log(`  escriben SALIDA en tiempo (C/):      ${p(nadoSalida, nadoCasillas)}`);
  console.log(`  escriben descanso en METROS (r=/r≈): ${p(nadoMetros, nadoCasillas)}`);
  console.log(`  descanso en TIEMPO (r≈ en segundos):  ${p(nadoTiempo, nadoCasillas)}`);
  console.log(`  suelo (r≥ en metros, cuenta incompleta): ${p(nadoSuelo, nadoCasillas)}`);
  console.log(`  sin descanso que escribir:           ${p(nadoSinDescanso, nadoCasillas)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
