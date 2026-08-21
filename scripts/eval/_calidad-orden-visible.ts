/**
 * EL ORDEN QUE SE VE, NO EL QUE SE CALCULA.
 *
 * La fila se ordena por la DENSIDAD NOMINAL de la fila. Pero lo que se pinta en
 * la casilla es una FORMA, y esa forma solo tiene que caer dentro de la banda de
 * ±15% de la fila: su continuidad REAL puede no seguir el mismo orden.
 *
 * Su queja: «`24x25Z6` sale por debajo de `1x50Z6 + 22x25Z6`, y así no puede
 * ser». Aquí se cuenta cuántas veces pasa eso EN LA COLUMNA, comparando las
 * casillas vecinas por su continuidad real y por su densidad real.
 *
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

  let paresVecinos = 0;
  let invertidosCont = 0;
  let invertidosDensReal = 0;
  let iguales = 0;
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

    for (let col = 0; col < m.esqueleto.volumes.length; col++) {
      // Casillas de esta columna, en el orden en que se pintan.
      const pila: Array<{ fila: number; cont: number; desc: number; texto: string }> = [];
      m.esqueleto.rows.forEach((row, i) => {
        const c = row.cells[col];
        if (!c) return;
        pila.push({
          fila: i + 1,
          cont: c.continuity,
          desc: c.descanso ?? 0,
          texto: notacionDeCasilla(c, zona, unidad),
        });
      });
      for (let i = 0; i + 1 < pila.length; i++) {
        const a = pila[i]!;
        const b = pila[i + 1]!;
        paresVecinos++;
        if (Math.abs(a.cont - b.cont) < 1e-9) {
          iguales++;
          continue;
        }
        if (a.cont > b.cont) {
          invertidosCont++;
          if (ejemplos.length < 12 && disciplina === "natacion") {
            ejemplos.push(
              `${k} col${col + 1}: fila${a.fila} «${a.texto}» cont ${a.cont.toFixed(4)} r≈${Math.round(a.desc)}` +
                `  va ENCIMA de  fila${b.fila} «${b.texto}» cont ${b.cont.toFixed(4)} r≈${Math.round(b.desc)}`,
            );
          }
        }
        // Densidad REAL de la casilla: continuidad / (1 + descanso/pieza).
        const piezaA = a.cont * m.esqueleto.volumes[col]!;
        const piezaB = b.cont * m.esqueleto.volumes[col]!;
        const dA = piezaA > 0 ? a.cont / (1 + a.desc / piezaA) : a.cont;
        const dB = piezaB > 0 ? b.cont / (1 + b.desc / piezaB) : b.cont;
        if (dA > dB + 1e-12) invertidosDensReal++;
      }
    }
  }

  const cab = (t: string) => console.log(`\n${"=".repeat(96)}\n${t}\n${"=".repeat(96)}`);
  cab("ORDEN VISIBLE: ¿la casilla de arriba es siempre la mas fraccionada?");
  console.log(`pares de casillas VECINAS en una columna: ${paresVecinos}`);
  console.log(`  con la misma continuidad (indistinguibles a la vista): ${iguales} (${((iguales / paresVecinos) * 100).toFixed(1)}%)`);
  console.log(
    `  INVERTIDOS por continuidad (la de arriba es MENOS fraccionada): ${invertidosCont} (${((invertidosCont / paresVecinos) * 100).toFixed(1)}%)`,
  );
  console.log(
    `  INVERTIDOS por densidad REAL de la casilla:                      ${invertidosDensReal} (${((invertidosDensReal / paresVecinos) * 100).toFixed(1)}%)`,
  );
  console.log("\nejemplos (natacion):");
  for (const e of ejemplos) console.log("  " + e);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
