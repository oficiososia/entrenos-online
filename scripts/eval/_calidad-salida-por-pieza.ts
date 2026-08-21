/**
 * ¿LA SALIDA ES FUNCIÓN DE LA PIEZA? La pregunta que decide si esto lo arregla
 * la aritmética o hace falta el modelo.
 *
 * Si en una celda él escribe SIEMPRE `C/30"` para los 25, `C/1'` para los 50 y
 * `C/1'45` para los 100, entonces la salida es una TABLA que sale de sus
 * propios peldaños y no hace falta que la invente nadie. Si varía mucho, es
 * criterio y hay que pedírselo (o al modelo).
 *
 * Se mide sobre natación: por celda y por tamaño de pieza, qué salidas escribe.
 * SOLO LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { estructuraDePeldano, type PeldanoDeCelda } from "@/lib/library/matriz-celda";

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
        "id, description, structure, variation_index, block_id, workout_blocks!inner(disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .eq("workout_blocks.disciplines.code", "natacion")
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

/** Pares (pieza, salida) de un entreno: la salida hereda del padre si el hijo no la trae. */
function paresPiezaSalida(st: WorkoutStructure): Array<{ pieza: number; salida: number }> {
  const out: Array<{ pieza: number; salida: number }> = [];
  const rec = (steps: readonly Step[], salidaHeredada: number | null) => {
    for (const s of steps) {
      const salida = typeof s.send_off_s === "number" && s.send_off_s > 0 ? s.send_off_s : salidaHeredada;
      if (s.type === "interval" && typeof s.distance_m === "number" && s.distance_m > 0 && salida) {
        out.push({ pieza: s.distance_m, salida });
      }
      if (s.children) rec(s.children, salida);
    }
  };
  rec(st.steps, null);
  return out;
}

function seg(x: number): string {
  const m = Math.floor(x / 60);
  const s = Math.round(x % 60);
  return m > 0 ? `${m}'${s > 0 ? String(s).padStart(2, "0") + '"' : ""}` : `${s}"`;
}

async function main() {
  const filas = await leer();
  console.log(`peldanos de natacion: ${filas.length}`);

  // clave: celda|pieza  -> multiconjunto de salidas
  const porCeldaPieza = new Map<string, Map<number, number>>();
  // clave global: zona|pieza
  const porZonaPieza = new Map<string, Map<number, number>>();

  for (const f of filas) {
    const wb = f.workout_blocks;
    const zona = wb.zones.code;
    const celda = `${zona}|${wb.objectives.code}|N${wb.athlete_levels.n}|${f.block_id}`;
    const p: PeldanoDeCelda = { id: f.id, texto: (f.description ?? "").trim(), structure: f.structure };
    const st = estructuraDePeldano(p, "natacion", zona) as WorkoutStructure | null;
    if (!st) continue;
    for (const { pieza, salida } of paresPiezaSalida(st)) {
      for (const [mapa, clave] of [
        [porCeldaPieza, `${celda}||${pieza}`],
        [porZonaPieza, `${zona}||${pieza}`],
      ] as const) {
        let m = mapa.get(clave);
        if (!m) mapa.set(clave, (m = new Map()));
        m.set(salida, (m.get(salida) ?? 0) + 1);
      }
    }
  }

  const cab = (t: string) => console.log(`\n${"=".repeat(96)}\n${t}\n${"=".repeat(96)}`);

  cab("1. DENTRO DE UNA CELDA: ¿la misma pieza lleva siempre la misma salida?");
  let grupos = 0;
  let unaSola = 0;
  let dominante90 = 0;
  const cuotas: number[] = [];
  for (const [, m] of porCeldaPieza) {
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    if (total < 2) continue;
    grupos++;
    const max = Math.max(...m.values());
    cuotas.push(max / total);
    if (m.size === 1) unaSola++;
    if (max / total >= 0.9) dominante90++;
  }
  console.log(`grupos (celda x pieza) con al menos 2 apariciones: ${grupos}`);
  console.log(`  con UNA sola salida:                ${unaSola} (${((unaSola / grupos) * 100).toFixed(1)}%)`);
  console.log(`  con una salida dominante >= 90%:    ${dominante90} (${((dominante90 / grupos) * 100).toFixed(1)}%)`);
  console.log(`  cuota media de la salida mas usada: ${((cuotas.reduce((a, b) => a + b, 0) / cuotas.length) * 100).toFixed(1)}%`);

  cab("2. POR ZONA Y PIEZA: la tabla que sale de sus propios peldanos");
  console.log("zona  pieza |  n  | salidas escritas (cuota)");
  for (const [k, m] of [...porZonaPieza].sort()) {
    const [zona, pieza] = k.split("||");
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    if (total < 5) continue;
    const lista = [...m]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([s, n]) => `C/${seg(s)} ${((n / total) * 100).toFixed(0)}%`)
      .join(" · ");
    console.log(`${zona.padEnd(5)} ${String(pieza).padStart(5)} | ${String(total).padStart(3)} | ${lista}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
