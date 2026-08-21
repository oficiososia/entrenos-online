/**
 * ¿EN QUÉ SE DIFERENCIA LO QUE ÉL ESCRIBE DE LO QUE LA REJILLA PROPONE?
 *
 * Tres medidas, sobre la misma población y con la misma vara:
 *
 *   1. ESTRUCTURA — cuántos BLOQUES encadenados, cuántas PIEZAS distintas y
 *      cuántas SALIDAS distintas hay en un peldaño suyo, y cuántas en una
 *      casilla propuesta.
 *   2. ORDEN DE FILAS — ¿el orden que produce `densidadDeFila` coincide con el
 *      orden en que él escribe su escalera (`variation_index`)?
 *   3. LA CELDA DEL CASO — natacion·Z6·mantenimiento·N10, volcada entera.
 *
 * SOLO LECTURA. Paginado con .range().
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import {
  construirMatrizCelda,
  unidadDeCelda,
  type MatrizCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { densidadDeFila, esCompuesta, notacionDeCasilla } from "@/lib/workouts/cell-matrix";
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
    id: number;
    discipline_id: number;
    zone_id: number;
    objective_id: number;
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
        "id, description, structure, variation_index, block_id, workout_blocks!inner(id, discipline_id, zone_id, objective_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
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

/**
 * BLOQUES ENCADENADOS de un peldaño: cuántos GRUPOS de trabajo distintos hay.
 *
 * Se cuenta un bloque por cada `repeat` de primer nivel (o de dentro de un
 * repeat contenedor) y por cada `interval` suelto de primer nivel que lleve
 * zona de trabajo. Los `rest` no cuentan: son el pegamento, no el bloque.
 *
 * Es deliberadamente la cuenta MÁS CONSERVADORA: si algo duda, no suma.
 */
function bloquesDe(st: WorkoutStructure): number {
  let n = 0;
  const contar = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat") {
        // Un repeat que solo envuelve otros repeats es un contenedor: se baja.
        const hijos = s.children ?? [];
        const soloRepeats = hijos.length > 0 && hijos.every((h) => h.type === "repeat");
        if (soloRepeats) contar(hijos);
        else n++;
      } else if (s.type === "interval" || s.type === "ramp") {
        n++;
      }
    }
  };
  contar(st.steps);
  return n;
}

/** Tamaños de pieza DISTINTOS que trabajan en zona (metros o segundos). */
function piezasDistintas(st: WorkoutStructure, unidad: "m" | "s"): number {
  const set = new Set<number>();
  for (const s of recorrer(st.steps)) {
    if (s.type !== "interval" && s.type !== "ramp") continue;
    const d = unidad === "s" ? s.duration_s : s.distance_m;
    if (typeof d === "number" && d > 0) set.add(d);
  }
  return set.size;
}

/** Salidas (`c/…`) DISTINTAS en un mismo entreno. */
function salidasDistintas(st: WorkoutStructure): number {
  const set = new Set<number>();
  for (const s of recorrer(st.steps)) {
    if (typeof s.send_off_s === "number" && s.send_off_s > 0) set.add(s.send_off_s);
  }
  return set.size;
}

/** Recuperaciones DISTINTAS (por su valor + unidad) en un mismo entreno. */
function recuperacionesDistintas(st: WorkoutStructure): number {
  const set = new Set<string>();
  for (const s of recorrer(st.steps)) {
    if (s.type !== "rest") continue;
    if (typeof s.duration_s === "number" && s.duration_s > 0) set.add(`t${s.duration_s}`);
    if (typeof s.distance_m === "number" && s.distance_m > 0) set.add(`d${s.distance_m}`);
  }
  return set.size;
}

function media(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}
function mediana(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
function distrib(xs: number[]): string {
  const c = new Map<number, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c]
    .sort((a, b) => a[0] - b[0])
    .map(([k, v]) => `${k}:${((v / xs.length) * 100).toFixed(0)}%`)
    .join(" ");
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

  /* ---------------------------------------------------------------- */
  /* 1. ESTRUCTURA DE SUS PELDANOS                                     */
  /* ---------------------------------------------------------------- */
  interface Acc {
    bloques: number[];
    piezas: number[];
    salidas: number[];
    recups: number[];
  }
  const porDisc = new Map<string, Acc>();
  const swimZ6: Acc = { bloques: [], piezas: [], salidas: [], recups: [] };

  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st || !Array.isArray(st.steps)) continue;
    const disc = f.workout_blocks.disciplines.code;
    const unidad = disc === "natacion" ? "m" : "s";
    let a = porDisc.get(disc);
    if (!a) porDisc.set(disc, (a = { bloques: [], piezas: [], salidas: [], recups: [] }));
    const b = bloquesDe(st);
    const p = piezasDistintas(st, unidad);
    const s = salidasDistintas(st);
    const r = recuperacionesDistintas(st);
    a.bloques.push(b);
    a.piezas.push(p);
    a.salidas.push(s);
    a.recups.push(r);
    if (disc === "natacion" && f.workout_blocks.zones.code === "Z6") {
      swimZ6.bloques.push(b);
      swimZ6.piezas.push(p);
      swimZ6.salidas.push(s);
      swimZ6.recups.push(r);
    }
  }

  cab("1. ESTRUCTURA DE SUS PELDANOS (lo que el entrenador escribe)");
  console.log("poblacion        n     bloques(med/mediana)  >1bloque   piezas dist.  >1pieza   salidas dist.  recup dist.");
  const filaAcc = (nombre: string, a: Acc) => {
    const mas1b = a.bloques.filter((x) => x > 1).length;
    const mas1p = a.piezas.filter((x) => x > 1).length;
    console.log(
      `${nombre.padEnd(16)} ${String(a.bloques.length).padStart(5)}   ` +
        `${media(a.bloques).toFixed(2).padStart(6)} / ${mediana(a.bloques).toFixed(1).padStart(4)}    ` +
        `${((mas1b / a.bloques.length) * 100).toFixed(1).padStart(6)}%   ` +
        `${media(a.piezas).toFixed(2).padStart(6)}      ` +
        `${((mas1p / a.piezas.length) * 100).toFixed(1).padStart(6)}%    ` +
        `${media(a.salidas).toFixed(2).padStart(6)}         ${media(a.recups).toFixed(2).padStart(6)}`,
    );
  };
  for (const [d, a] of [...porDisc].sort((x, y) => y[1].bloques.length - x[1].bloques.length)) filaAcc(d, a);
  filaAcc("natacion Z6", swimZ6);
  console.log(`\ndistribucion de BLOQUES en natacion Z6: ${distrib(swimZ6.bloques)}`);
  console.log(`distribucion de PIEZAS distintas natacion Z6: ${distrib(swimZ6.piezas)}`);
  console.log(`distribucion de SALIDAS distintas natacion Z6: ${distrib(swimZ6.salidas)}`);

  /* ---------------------------------------------------------------- */
  /* 2. LA REJILLA: construirla en TODAS las celdas y medir lo mismo    */
  /* ---------------------------------------------------------------- */
  const celdas = new Map<string, Fila[]>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const k = `${wb.disciplines.code}|${wb.zones.code}|${wb.objectives.code}|${wb.athlete_levels.n}|${f.block_id}`;
    const l = celdas.get(k);
    if (l) l.push(f);
    else celdas.set(k, [f]);
  }
  console.log(`\nceldas (bloques con peldanos): ${celdas.size}`);

  const ritmos = new Map<string, number | null>();
  let propUniformes = 0;
  let propCompuestas = 0;
  let propConDescanso = 0;
  let celdasMedibles = 0;
  const propPiezas: number[] = [];
  // Orden de filas: cuantas veces el orden por densidad INVIERTE el orden por
  // continuidad (que es lo que se ve en pantalla: mas trozos = mas fraccionado).
  let paresTotales = 0;
  let paresInvertidos = 0;
  const inversionesEjemplo: string[] = [];

  const caso: { clave: string; filas: Fila[] } | null = (() => {
    for (const [k, l] of celdas) {
      const [d, z, o, n] = k.split("|");
      if (d === "natacion" && z === "Z6" && n === "10" && o?.includes("manten")) return { clave: k, filas: l };
    }
    return null;
  })();

  for (const [k, lista] of celdas) {
    const wb = lista[0]!.workout_blocks;
    const disciplina = wb.disciplines.code as DisciplineCode;
    const zona = wb.zones.code;
    const rk = `${wb.discipline_id}|${wb.level_id}|${zona}`;
    if (!ritmos.has(rk)) ritmos.set(rk, await ritmoDeCelda(disciplina, wb.discipline_id, wb.level_id, zona));
    const ritmo = ritmos.get(rk) ?? null;

    const peldanos: PeldanoDeCelda[] = lista.map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));
    const semilla = peldanos[0]!;
    let m: MatrizCelda;
    try {
      m = construirMatrizCelda({
        disciplina,
        zona,
        nivel: wb.athlete_levels.n,
        semilla,
        peldanos,
        columnas: 5,
        ritmoZona: ritmo === null ? null : { valor: ritmo, procedencia: "medida" },
        techoVolumen: undefined,
      });
    } catch {
      continue;
    }
    if (!m.medible) continue;
    celdasMedibles++;

    const unidad = unidadDeCelda(semilla, disciplina, zona) ?? "m";
    for (const row of m.esqueleto.rows) {
      for (const c of row.cells) {
        if (!c) continue;
        if (esCompuesta(c)) propCompuestas++;
        else propUniformes++;
        if (typeof c.descanso === "number" && c.descanso > 0) propConDescanso++;
        propPiezas.push(esCompuesta(c) ? 2 : 1);
      }
    }
    void unidad;

    // Orden de filas: se compara el orden por DENSIDAD (el que se pinta) con
    // el orden por CONTINUIDAD (lo que se ve: cuanto de fraccionado esta).
    const rows = m.esqueleto.rows;
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const a = rows[i]!.rasgos;
        const b = rows[j]!.rasgos;
        if (Math.abs(a.continuidad - b.continuidad) < 1e-9) continue;
        paresTotales++;
        const ordenDensidad = densidadDeFila(a) - densidadDeFila(b);
        const ordenContinuidad = a.continuidad - b.continuidad;
        if (ordenDensidad * ordenContinuidad < 0) {
          paresInvertidos++;
          if (inversionesEjemplo.length < 12) {
            const ca = rows[i]!.cells.find((c) => c) ?? null;
            const cb = rows[j]!.cells.find((c) => c) ?? null;
            inversionesEjemplo.push(
              `${k}  fila${i + 1} ${ca ? notacionDeCasilla(ca, zona, "m") : "-"} (cont ${a.continuidad.toFixed(4)}, dr ${a.descansoRelativo.toFixed(3)}, dens ${densidadDeFila(a).toFixed(5)})` +
                `  VS  fila${j + 1} ${cb ? notacionDeCasilla(cb, zona, "m") : "-"} (cont ${b.continuidad.toFixed(4)}, dr ${b.descansoRelativo.toFixed(3)}, dens ${densidadDeFila(b).toFixed(5)})`,
            );
          }
        }
      }
    }
  }

  cab("2. LA REJILLA: forma de las casillas que propone");
  console.log(`celdas medibles: ${celdasMedibles} de ${celdas.size}`);
  const totalProp = propUniformes + propCompuestas;
  console.log(`casillas propuestas: ${totalProp}`);
  console.log(
    `  uniformes  (N x pieza):        ${propUniformes}  (${((propUniformes / totalProp) * 100).toFixed(1)}%)`,
  );
  console.log(
    `  compuestas (a x p + b x q):    ${propCompuestas}  (${((propCompuestas / totalProp) * 100).toFixed(1)}%)`,
  );
  console.log(`  con descanso escrito:          ${propConDescanso}  (${((propConDescanso / totalProp) * 100).toFixed(1)}%)`);
  console.log(`  bloques encadenados por casilla: SIEMPRE 1 (la casilla es una serie, no una secuencia)`);
  console.log(`  piezas distintas por casilla: media ${media(propPiezas).toFixed(2)} (1 si uniforme, 2 si compuesta)`);
  console.log(`  salidas distintas por casilla: 0 (la rejilla no escribe salida)`);

  cab("3. ORDEN DE FILAS: densidad contra continuidad");
  console.log(`pares de filas comparados (misma celda, continuidad distinta): ${paresTotales}`);
  console.log(
    `pares en los que la DENSIDAD invierte el orden de la CONTINUIDAD: ${paresInvertidos}  (${((paresInvertidos / paresTotales) * 100).toFixed(1)}%)`,
  );
  console.log("\nejemplos:");
  for (const e of inversionesEjemplo) console.log("  " + e);

  /* ---------------------------------------------------------------- */
  /* 4. LA CELDA DEL CASO                                              */
  /* ---------------------------------------------------------------- */
  cab("4. LA CELDA DEL CASO: natacion Z6 mantenimiento N10");
  if (!caso) {
    console.log("NO ENCONTRADA. Celdas de natacion Z6 N10 disponibles:");
    for (const k of celdas.keys()) if (k.startsWith("natacion|Z6|")) console.log("  " + k);
  } else {
    console.log(`clave: ${caso.clave}   peldanos: ${caso.filas.length}`);
    const wb = caso.filas[0]!.workout_blocks;
    const ritmo = await ritmoDeCelda("natacion", wb.discipline_id, wb.level_id, "Z6");
    console.log(`ritmo de zona: ${ritmo === null ? "NULL" : ritmo.toFixed(1) + " s/100m"}`);
    const peldanos: PeldanoDeCelda[] = caso.filas.map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));
    console.log("\nSUS PELDANOS (en orden de variation_index):");
    for (const p of [...peldanos].sort((a, b) => (a.indice ?? 0) - (b.indice ?? 0))) {
      const st = p.structure as WorkoutStructure | null;
      const b = st ? bloquesDe(st) : 0;
      const pz = st ? piezasDistintas(st, "m") : 0;
      const sa = st ? salidasDistintas(st) : 0;
      const re = st ? recuperacionesDistintas(st) : 0;
      console.log(`  #${p.indice} [id ${p.id}] bloques=${b} piezas=${pz} salidas=${sa} recups=${re}`);
      console.log(`      ${p.texto}`);
    }
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 10,
      semilla: peldanos[0]!,
      peldanos,
      columnas: 5,
      ritmoZona: ritmo === null ? null : { valor: ritmo, procedencia: "medida" },
      techoVolumen: undefined,
    });
    if (!m.medible) {
      console.log(`\nMATRIZ NO MEDIBLE: ${m.motivo}`);
    } else {
      console.log(`\nvolumenes (columnas): ${m.esqueleto.volumes.join(" · ")}`);
      console.log(`vocabulario de pieza suyo: ${m.vocabulario.join(", ")}`);
      console.log(`parametros: quantum=${m.parametros.quantum.valor} minPiece=${m.parametros.minPiece.valor} maxPiece=${m.parametros.maxPiece.valor} maxReps=${m.parametros.maxReps.valor}`);
      console.log("\nLA REJILLA (fila: continuidad · descansoRel · densidad):");
      m.esqueleto.rows.forEach((row, i) => {
        const r = row.rasgos;
        const textos = row.cells.map((c) =>
          c
            ? `${notacionDeCasilla(c, "Z6", "m")}${c.descanso ? ` r≈${Math.round(c.descanso)} m` : ""}`
            : "—",
        );
        console.log(
          `  f${String(i + 1).padStart(2)}  cont=${r.continuidad.toFixed(4)} dr=${r.descansoRelativo.toFixed(3)} dens=${densidadDeFila(r).toFixed(5)} rep=${r.reparto}`,
        );
        console.log(`        ${textos.join("  |  ")}`);
      });
      console.log("\navisos:");
      for (const a of m.avisos) console.log("  - " + a);
      console.log(`\ncontencion: ${m.contencion.conCasilla}/${m.contencion.medibles} peldanos suyos con casilla`);
      for (const p of m.peldanosUbicados) {
        if (!p.casilla) console.log(`  SIN CASILLA [id ${p.id}] ${p.codigo}: ${p.motivo}`);
      }
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
