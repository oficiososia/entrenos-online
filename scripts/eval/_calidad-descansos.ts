/**
 * ¿EL DESCANSO LO ESCRIBE ÉL EN TIEMPO O EN DISTANCIA? Medido sobre el catálogo.
 *
 * Dos cosas DISTINTAS, y confundirlas es un error de lente:
 *   · SALIDA (`c/1'45`, `send_off_s`) — el ciclo. Cada cuánto sale.
 *   · RECUPERACIÓN (`R=150Z1`, `/30"`, `r=15"`, step `rest`) — lo que descansa.
 *
 * Se cuenta cada una por separado, y dentro de cada una: tiempo o distancia.
 * SOLO LECTURA. Paginado con .range() (PostgREST corta en 1.000).
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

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
  workout_blocks: {
    id: number;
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
        "id, description, structure, variation_index, workout_blocks!inner(id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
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

function* recorrer(steps: readonly Step[]): Generator<Step> {
  for (const s of steps) {
    yield s;
    if (s.children) yield* recorrer(s.children);
  }
}

interface Cuenta {
  entrenos: number;
  entrenosConSalida: number;
  salidas: number;
  entrenosConRecup: number;
  recupTiempo: number;
  recupDistancia: number;
  entrenosRecupSoloTiempo: number;
  entrenosRecupSoloDistancia: number;
  entrenosRecupMixto: number;
  entrenosSinRecupNiSalida: number;
}

const nueva = (): Cuenta => ({
  entrenos: 0,
  entrenosConSalida: 0,
  salidas: 0,
  entrenosConRecup: 0,
  recupTiempo: 0,
  recupDistancia: 0,
  entrenosRecupSoloTiempo: 0,
  entrenosRecupSoloDistancia: 0,
  entrenosRecupMixto: 0,
  entrenosSinRecupNiSalida: 0,
});

function pct(a: number, b: number): string {
  return b === 0 ? "  -  " : `${((a / b) * 100).toFixed(1)}%`;
}

async function main() {
  const filas = await leer();
  console.log(`POBLACION: ${filas.length} peldanos (workouts con variation_index no nulo)\n`);

  const porDisc = new Map<string, Cuenta>();
  const porDiscZona = new Map<string, Cuenta>();
  let sinStructure = 0;

  for (const f of filas) {
    const disc = f.workout_blocks.disciplines.code;
    const zona = f.workout_blocks.zones.code;
    const st = f.structure as WorkoutStructure | null;
    if (!st || !Array.isArray(st.steps)) {
      sinStructure++;
      continue;
    }
    const pasos = [...recorrer(st.steps)];
    const salidas = pasos.filter((p) => typeof p.send_off_s === "number" && p.send_off_s > 0).length;
    const rests = pasos.filter((p) => p.type === "rest");
    const rT = rests.filter((p) => typeof p.duration_s === "number" && p.duration_s > 0).length;
    const rD = rests.filter((p) => typeof p.distance_m === "number" && p.distance_m > 0).length;

    for (const [mapa, clave] of [
      [porDisc, disc],
      [porDiscZona, `${disc}|${zona}`],
    ] as const) {
      let c = mapa.get(clave);
      if (!c) mapa.set(clave, (c = nueva()));
      c.entrenos++;
      c.salidas += salidas;
      if (salidas > 0) c.entrenosConSalida++;
      c.recupTiempo += rT;
      c.recupDistancia += rD;
      if (rT + rD > 0) c.entrenosConRecup++;
      if (rT > 0 && rD === 0) c.entrenosRecupSoloTiempo++;
      if (rD > 0 && rT === 0) c.entrenosRecupSoloDistancia++;
      if (rT > 0 && rD > 0) c.entrenosRecupMixto++;
      if (rT + rD === 0 && salidas === 0) c.entrenosSinRecupNiSalida++;
    }
  }

  console.log(`sin structure parseada: ${sinStructure}\n`);

  const cab = (t: string) => console.log(`\n${"=".repeat(110)}\n${t}\n${"=".repeat(110)}`);

  cab("POR DISCIPLINA");
  console.log(
    "disciplina        entrenos | SALIDAS(c/): n  entr.  %entr | RECUP: tiempo distancia %tiempo | solo-T solo-D mixto ninguno",
  );
  for (const [d, c] of [...porDisc].sort((a, b) => b[1].entrenos - a[1].entrenos)) {
    const totR = c.recupTiempo + c.recupDistancia;
    console.log(
      `${d.padEnd(16)} ${String(c.entrenos).padStart(8)} | ` +
        `${String(c.salidas).padStart(13)} ${String(c.entrenosConSalida).padStart(5)} ${pct(c.entrenosConSalida, c.entrenos).padStart(6)} | ` +
        `${String(c.recupTiempo).padStart(13)} ${String(c.recupDistancia).padStart(9)} ${pct(c.recupTiempo, totR).padStart(7)} | ` +
        `${String(c.entrenosRecupSoloTiempo).padStart(6)} ${String(c.entrenosRecupSoloDistancia).padStart(6)} ${String(c.entrenosRecupMixto).padStart(5)} ${String(c.entrenosSinRecupNiSalida).padStart(7)}`,
    );
  }

  cab("NATACION POR ZONA");
  console.log(
    "zona     entrenos | salidas(n)  entr.  %entr | recupT  recupD  %tiempo | solo-T solo-D mixto ninguno",
  );
  for (const [k, c] of [...porDiscZona].filter(([k]) => k.startsWith("natacion|")).sort()) {
    const totR = c.recupTiempo + c.recupDistancia;
    console.log(
      `${k.split("|")[1]!.padEnd(8)} ${String(c.entrenos).padStart(8)} | ` +
        `${String(c.salidas).padStart(10)} ${String(c.entrenosConSalida).padStart(6)} ${pct(c.entrenosConSalida, c.entrenos).padStart(6)} | ` +
        `${String(c.recupTiempo).padStart(6)} ${String(c.recupDistancia).padStart(7)} ${pct(c.recupTiempo, totR).padStart(7)} | ` +
        `${String(c.entrenosRecupSoloTiempo).padStart(6)} ${String(c.entrenosRecupSoloDistancia).padStart(6)} ${String(c.entrenosRecupMixto).padStart(5)} ${String(c.entrenosSinRecupNiSalida).padStart(7)}`,
    );
  }

  cab("CONTRASTE CRUDO SOBRE EL TEXTO (por si la structure miente)");
  const AP = "['’]";
  const CO = '["”]';
  const reSalida = /[cC]\s*\//g;
  const reRecTiempo = new RegExp(`[rR]\\s*=?\\s*\\d+\\s*(?:${AP}|${CO})|/\\s*\\d+\\s*(?:${AP}|${CO})`, "g");
  const reRecDist = /[rR]\s*=\s*\d+\s*[zZ]/g;
  let tS = 0,
    tT = 0,
    tD = 0,
    nSwim = 0;
  const marcas = { recto: 0, tipo: 0, comillaRecta: 0, comillaTipo: 0 };
  for (const f of filas) {
    if (f.workout_blocks.disciplines.code !== "natacion") continue;
    const t = f.description ?? "";
    nSwim++;
    tS += (t.match(reSalida) ?? []).length;
    tT += (t.match(reRecTiempo) ?? []).length;
    tD += (t.match(reRecDist) ?? []).length;
    marcas.recto += (t.match(/'/g) ?? []).length;
    marcas.tipo += (t.match(/’/g) ?? []).length;
    marcas.comillaRecta += (t.match(/"/g) ?? []).length;
    marcas.comillaTipo += (t.match(/”/g) ?? []).length;
  }
  console.log(`natacion: ${nSwim} textos`);
  console.log(`  «c/» (salida):              ${tS}`);
  console.log(`  recuperacion EN TIEMPO:     ${tT}`);
  console.log(`  recuperacion EN DISTANCIA:  ${tD}`);
  console.log(`  apostrofo recto U+0027: ${marcas.recto} · tipografico U+2019: ${marcas.tipo}`);
  console.log(`  comilla recta U+0022: ${marcas.comillaRecta} · tipografica U+201D: ${marcas.comillaTipo}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
