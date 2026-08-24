/**
 * EL LISTÓN: «que no se tenga que borrar», medido — y el ANTES/DESPUÉS de la
 * celda del caso.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * *«Hay que hacer un generador bueno que haga cosas claras que no se tengan que
 * borrar… Pero es IA y tiene que ser un buen modelo.»* (él, 2026-08-21)
 *
 * «Que no se tenga que borrar» es el criterio de aceptación, así que hay que
 * poder medirlo. Aquí se mide con TRES PUERTAS, y están separadas a propósito
 * porque significan cosas distintas:
 *
 *   1. **INNEGOCIABLE** — volumen (la columna), reparto (la fila), piso de
 *      descanso, menos de 30 repeticiones, notación, y no repetirse (ni entre
 *      ellas ni contra un peldaño que él ya tiene). Falla una y la casilla se
 *      borra seguro. Es lo único que RECHAZA.
 *   2. **DE SU FAMILIA** — la pieza está en su vocabulario de esa celda, la
 *      salida es la que él escribe para esa pieza, y cada descanso está en su
 *      sitio (salida en TIEMPO dentro de la serie, `R=` en METROS entre
 *      bloques). Es lo que él señaló al pegar el `12x75` y el `24x25`. Se
 *      MARCA, no se veta: su doctrina de variedad es explícita.
 *   3. **RIQUEZA** — cuántas piezas y cuántos bloques, contra la distancia
 *      medida: él escribe 1,88 piezas distintas y 1,38 bloques encadenados en
 *      Z6, y la rejilla escribe 1,43 piezas y SIEMPRE 1 bloque.
 *
 * **El juez sigue siendo él leyendo.** Estas tres puertas no dicen si una
 * casilla es buena; dicen dónde mirar y cuánto se ha movido la aguja.
 *
 * ── SOLO LECTURA ────────────────────────────────────────────────────────────
 * No escribe una sola fila en el catálogo. Llama al modelo (eso sí cuesta) y
 * registra el uso en `ai_usage` como cualquier llamada de la aplicación, para
 * que el coste que se reporta sea el REAL y no una estimación.
 *
 * ── Uso ─────────────────────────────────────────────────────────────────────
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_liston-generador.ts [--modelo gpt-5-mini] [--modelo gpt-5] [--holdout] [--seco]
 *
 *   --seco     no llama a ningún modelo: solo mide sus peldaños y la aritmética.
 *   --holdout  las anclas salen SOLO de la primera mitad de sus peldaños y se
 *              generan las casillas de la otra mitad. Sin esto, el modelo ve de
 *              ejemplo el mismo peldaño que se le pide escribir y la medida se
 *              mira al espejo.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  generateCellMatrix,
  generateCellMatrixLibre,
  verificarTandaLibre,
  type CasillaLibreRequest,
  type CasillaLibreResult,
} from "@/lib/ai/cell-matrix-generator";
import {
  anclasDeCelda,
  leerForma,
  repartoDeSeries,
  seriesPedidasPorCasilla,
  veredictoDeFamilia,
  type AnclasDeCelda,
  type FormaLeida,
} from "@/lib/library/anclas-de-celda";
import { computeCost, type ModelKey } from "@/lib/ai/pricing";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
import { notacionDeCasilla, type CellMatrixSkeleton, type MatrixCell, type MatrixRow } from "@/lib/workouts/cell-matrix";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const COACH_USER_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";

const args = process.argv.slice(2);
const SECO = args.includes("--seco");
const HOLDOUT = args.includes("--holdout");
const MODELOS: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--modelo" && args[i + 1]) MODELOS.push(args[i + 1]!);
}
if (MODELOS.length === 0 && !SECO) MODELOS.push("gpt-5-mini", "gpt-5");

/* ========================================================================== */
/* La cuenta de las tres puertas                                              */
/* ========================================================================== */

interface Cuenta {
  nombre: string;
  n: number;
  /** Puerta 1. `null` cuando no aplica (sus propios peldaños no se verifican). */
  sinViolaciones: number | null;
  violacionesPorTipo: Map<string, number>;
  /** Puerta 2. */
  conPiezaFuera: number;
  conSalidaFuera: number;
  conDescansoFueraDeSitio: number;
  sinSalidaEscrita: number;
  /** Puerta 3. */
  mediaPiezas: number;
  mediaBloques: number;
  conMasDeUnaPieza: number;
  planas: number;
  /** Formas distintas sobre el total: la medida de los duplicados. */
  formasDistintas: number;
}

function clasificar(v: string): string {
  if (v.startsWith("volumen")) return "volumen (columna)";
  if (v.startsWith("continuidad")) return "reparto (fila)";
  if (v.includes("repeticiones")) return "ley dura (<30 reps)";
  if (v.includes("piso")) return "piso de descanso";
  if (v.includes("repetida")) return "casilla repetida";
  if (v.includes("repite un peldaño")) return "repite un peldaño suyo";
  if (v.includes("prefijo")) return "notación";
  if (v.includes("no parsea") || v.includes("no se pudo leer")) return "ilegible";
  return "otro";
}

function contar(
  nombre: string,
  items: Array<{ forma: FormaLeida | null; violaciones: string[] | null }>,
  anclas: AnclasDeCelda,
): Cuenta {
  const n = items.length;
  const c: Cuenta = {
    nombre,
    n,
    sinViolaciones: items.every((i) => i.violaciones === null)
      ? null
      : items.filter((i) => (i.violaciones ?? []).length === 0).length,
    violacionesPorTipo: new Map(),
    conPiezaFuera: 0,
    conSalidaFuera: 0,
    conDescansoFueraDeSitio: 0,
    sinSalidaEscrita: 0,
    mediaPiezas: 0,
    mediaBloques: 0,
    conMasDeUnaPieza: 0,
    planas: 0,
    formasDistintas: 0,
  };
  const firmas = new Set<string>();
  let piezas = 0;
  let bloques = 0;
  let legibles = 0;
  for (const it of items) {
    for (const v of it.violaciones ?? []) {
      const k = clasificar(v);
      c.violacionesPorTipo.set(k, (c.violacionesPorTipo.get(k) ?? 0) + 1);
    }
    if (!it.forma) continue;
    legibles++;
    const f = it.forma;
    firmas.add(`${f.volumen}|${f.piezas.join("+")}|${f.repeticiones}|${f.bloques}`);
    const ver = veredictoDeFamilia(f, anclas);
    if (ver.piezasFuera.length > 0) c.conPiezaFuera++;
    if (ver.salidasFuera.length > 0) c.conSalidaFuera++;
    if (ver.descansoFueraDeSitio.length > 0) c.conDescansoFueraDeSitio++;
    if (f.salidas.length === 0) c.sinSalidaEscrita++;
    if (ver.plana) c.planas++;
    if (f.piezas.length > 1) c.conMasDeUnaPieza++;
    piezas += f.piezas.length;
    bloques += f.bloques;
  }
  c.mediaPiezas = legibles > 0 ? piezas / legibles : 0;
  c.mediaBloques = legibles > 0 ? bloques / legibles : 0;
  c.formasDistintas = firmas.size;
  return c;
}

function pct(x: number, n: number): string {
  return n === 0 ? "—" : `${((x / n) * 100).toFixed(0)}%`;
}

function pintarCuentas(cuentas: Cuenta[]): void {
  const cab = ["".padEnd(34), ...cuentas.map((c) => c.nombre.padStart(18))].join(" | ");
  console.log("\n" + "=".repeat(cab.length));
  console.log("EL LISTÓN — tres puertas");
  console.log("=".repeat(cab.length));
  console.log(cab);
  console.log("-".repeat(cab.length));
  const fila = (etiqueta: string, f: (c: Cuenta) => string) =>
    console.log([etiqueta.padEnd(34), ...cuentas.map((c) => f(c).padStart(18))].join(" | "));

  fila("casillas", (c) => String(c.n));
  console.log("-- 1. INNEGOCIABLE (rechaza) ".padEnd(cab.length, "-"));
  fila("sin ninguna violación", (c) => (c.sinViolaciones === null ? "n/a" : `${c.sinViolaciones} (${pct(c.sinViolaciones, c.n)})`));
  const tipos = [...new Set(cuentas.flatMap((c) => [...c.violacionesPorTipo.keys()]))].sort();
  for (const t of tipos) fila(`  · ${t}`, (c) => String(c.violacionesPorTipo.get(t) ?? 0));
  console.log("-- 2. DE SU FAMILIA (marca) ".padEnd(cab.length, "-"));
  fila("pieza fuera de su vocabulario", (c) => `${c.conPiezaFuera} (${pct(c.conPiezaFuera, c.n)})`);
  fila("salida distinta de la suya", (c) => `${c.conSalidaFuera} (${pct(c.conSalidaFuera, c.n)})`);
  fila("descanso fuera de su sitio", (c) => `${c.conDescansoFueraDeSitio} (${pct(c.conDescansoFueraDeSitio, c.n)})`);
  fila("sin salida escrita (c/…)", (c) => `${c.sinSalidaEscrita} (${pct(c.sinSalidaEscrita, c.n)})`);
  console.log("-- 3. RIQUEZA (la distancia a batir) ".padEnd(cab.length, "-"));
  fila("piezas distintas (media)", (c) => c.mediaPiezas.toFixed(2));
  fila("bloques encadenados (media)", (c) => c.mediaBloques.toFixed(2));
  fila("con más de una pieza", (c) => `${c.conMasDeUnaPieza} (${pct(c.conMasDeUnaPieza, c.n)})`);
  fila("casillas planas", (c) => `${c.planas} (${pct(c.planas, c.n)})`);
  fila("formas distintas / total", (c) => `${c.formasDistintas}/${c.n}`);
}

/* ========================================================================== */

async function main() {
  const { data: bloque } = await db
    .from("workout_blocks")
    .select(
      "id, discipline_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    )
    .eq("disciplines.code", "natacion")
    .eq("zones.code", "Z6")
    .eq("objectives.code", "mantenimiento")
    .eq("athlete_levels.n", 10)
    .maybeSingle();
  if (!bloque) throw new Error("celda del caso no encontrada — no se sigue con media medida");
  const b = bloque as unknown as { id: number; discipline_id: number; level_id: number };

  const [umbral, banda] = await Promise.all([
    db.from("level_thresholds").select("z4_pace_seconds").eq("discipline_id", b.discipline_id).eq("level_id", b.level_id).maybeSingle(),
    db.from("zone_definitions").select("pct_low, pct_high").eq("discipline_id", b.discipline_id).eq("zone_code", "Z6").maybeSingle(),
  ]);
  const ritmo = zonePaceSecondsPer100({
    thresholdPaceSeconds: umbral.data?.z4_pace_seconds ?? null,
    pctLow: banda.data?.pct_low ?? null,
    pctHigh: banda.data?.pct_high ?? null,
  });

  const { data: ws, error: errWs } = await db
    .from("workouts")
    .select("id, description, variation_index")
    .eq("block_id", b.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });
  if (errWs) throw errWs;
  const suyos = (ws ?? []).map((w) => ({ id: w.id, texto: (w.description ?? "").trim(), indice: w.variation_index }));

  console.log(`CELDA DEL CASO · natación · Z6 · mantenimiento · N10 · bloque ${b.id}`);
  console.log(`ritmo de Z6 para N10: ${ritmo?.toFixed(1)} s/100 m · ${suyos.length} peldaños suyos`);
  if (HOLDOUT) console.log(`MODO HOLDOUT: las anclas salen solo de sus peldaños #1..#${Math.floor(suyos.length / 2)}`);

  // ── LAS ANCLAS ────────────────────────────────────────────────────────────
  const deAncla = HOLDOUT ? suyos.slice(0, Math.floor(suyos.length / 2)) : suyos;
  const deJuicio = HOLDOUT ? suyos.slice(Math.floor(suyos.length / 2)) : suyos;
  const anclas = anclasDeCelda(deAncla, "natacion", "Z6", ritmo);
  // Para MEDIR se usan SIEMPRE las anclas completas: juzgar el vocabulario de
  // una casilla contra media celda sería inventarse infracciones.
  const anclasCompletas = HOLDOUT ? anclasDeCelda(suyos, "natacion", "Z6", ritmo) : anclas;

  console.log("\n" + "=".repeat(96));
  console.log("LAS ANCLAS DE LA CELDA — sacadas de sus peldaños, no de reglas mías");
  console.log("=".repeat(96));
  console.log(`vocabulario de piezas: ${anclas.vocabulario.map((v) => `${v.pieza}m (${v.veces}×)`).join(" · ")}`);
  console.log(
    `tabla pieza→salida:    ${anclas.salidaPorPieza
      .map((s) => `${s.pieza}m → ${s.salida}s (${Math.round(s.cuota * 100)}% de ${s.apariciones})`)
      .join(" · ")}`,
  );
  console.log(`R= entre bloques:      ${anclas.recuperaciones.map((r) => `${r.cantidad}${r.unidad} (${r.veces}×)`).join(" · ")}`);
  console.log(`descanso entre bloques va en: ${anclas.descansoEntreBloques}`);
  console.log(
    `sus medias:            ${anclas.mediaPiezas?.toFixed(2)} piezas · ${anclas.mediaBloques?.toFixed(2)} bloques · ` +
      `${Math.round((anclas.conMasDeUnaPieza ?? 0) * 100)}% con más de una pieza · ${Math.round((anclas.conSalida ?? 0) * 100)}% con salida`,
  );
  console.log(`peldaños leídos: ${anclas.leidos} · ilegibles: ${anclas.ilegibles}`);

  // EL REPARTO DE SERIES ENGANCHADAS, que es lo que se le pide al modelo.
  const reparto = repartoDeSeries(anclas.formas);
  console.log(`
REPARTO DE SERIES ENGANCHADAS (lo que se le pide al modelo)`);
  console.log(`  el suyo: ${reparto.procedencia}`);

  // ── LA REJILLA DE HOY ─────────────────────────────────────────────────────
  const semilla = suyos[0];
  if (!semilla) throw new Error("la celda no tiene peldaños");
  const vista = await proponerMatrizCelda({ workout_id: semilla.id });
  if (!vista.ok) throw new Error(`la rejilla no se ha podido leer: ${vista.error}`);
  if (!vista.data.matriz.medible) throw new Error(`la rejilla no es medible: ${vista.data.matriz.motivo}`);
  const matriz = vista.data.matriz;

  // La columna donde viven sus peldaños: la del volumen que más repiten.
  const volumenes = new Map<number, number>();
  for (const f of anclasCompletas.formas) volumenes.set(f.volumen, (volumenes.get(f.volumen) ?? 0) + 1);
  const volumenSuyo = [...volumenes.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  const col = matriz.esqueleto.volumes.findIndex((v) => v === volumenSuyo);
  if (col < 0) {
    throw new Error(
      `la rejilla no tiene columna de ${volumenSuyo} m (tiene ${matriz.esqueleto.volumes.join(", ")}) — ` +
        `sin esa columna la comparación no sería con sus peldaños`,
    );
  }
  console.log(`\ncolumna comparada: ${volumenSuyo} m (columna ${col + 1} de ${matriz.esqueleto.volumes.length})`);

  const peticiones: CasillaLibreRequest[] = [];
  const formasDeLaAritmetica: Array<{ fila: number; notacion: string; forma: MatrixCell }> = [];
  matriz.esqueleto.rows.forEach((row: MatrixRow, i: number) => {
    const cell = row.cells[col];
    if (!cell) return;
    peticiones.push({
      row: i + 1,
      col: col + 1,
      volume: cell.volume,
      targetContinuity: row.rasgos.continuidad,
      parts: cell.segunda
        ? [
            { reps: cell.reps, piece: cell.piece },
            { reps: cell.segunda.reps, piece: cell.segunda.piece },
          ]
        : [{ reps: cell.reps, piece: cell.piece }],
    });
    formasDeLaAritmetica.push({ fila: i + 1, notacion: notacionDeCasilla(cell, "Z6", "m"), forma: cell });
  });
  console.log(`filas con forma en esa columna: ${peticiones.length}`);
  const pedidas = seriesPedidasPorCasilla(reparto, peticiones.length);
  console.log(
    `  se le piden: ${[...pedidas.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([n, c]) => `${c} con ${n}`)
      .join(" · ")} (de ${peticiones.length} casillas)`,
  );

  /* ---------------------------------------------------------------------- */
  const cuentas: Cuenta[] = [];

  // (a) SUS PELDAÑOS — la referencia.
  cuentas.push(
    contar(
      HOLDOUT ? "ÉL (los juzgados)" : "ÉL (sus peldaños)",
      (HOLDOUT ? deJuicio : suyos).map((p) => ({
        forma: leerForma(p.texto, "natacion", "Z6", ritmo),
        violaciones: null,
      })),
      anclasCompletas,
    ),
  );

  // (b) LA ARITMÉTICA — la casilla tal como la pinta la rejilla hoy.
  cuentas.push(
    contar(
      "ARITMÉTICA (hoy)",
      formasDeLaAritmetica.map((f) => ({
        forma: leerForma(f.notacion, "natacion", "Z6", ritmo),
        violaciones: null,
      })),
      anclasCompletas,
    ),
  );

  console.log("\n" + "=".repeat(96));
  console.log("ANTES — lo que pinta la rejilla hoy en esa columna (aritmética pura, sin modelo)");
  console.log("=".repeat(96));
  for (const f of formasDeLaAritmetica) console.log(`  fila ${String(f.fila).padStart(2)}: ${f.notacion}`);

  console.log("\n" + "=".repeat(96));
  console.log("SU REFERENCIA — lo que él escribe en esa misma celda");
  console.log("=".repeat(96));
  for (const p of suyos) console.log(`  #${String(p.indice).padStart(2)}: ${p.texto}`);

  if (SECO) {
    pintarCuentas(cuentas);
    console.log("\n(--seco: no se ha llamado a ningún modelo)");
    return;
  }

  /* ---------------------------------------------------------------------- */
  /* (c) EL GENERADOR DE HOY — la forma ATADA, gpt-5-mini                    */
  /* ---------------------------------------------------------------------- */
  const costes: Array<{ nombre: string; modelo: string; entrada: number; salida: number; usd: number }> = [];

  try {
    const rows: MatrixRow[] = peticiones.map((p, i) => ({
      targetContinuity: p.targetContinuity,
      rasgos: matriz.esqueleto.rows[p.row - 1]!.rasgos,
      cells: [formasDeLaAritmetica[i]!.forma],
    }));
    const skeleton: CellMatrixSkeleton = { volumes: [volumenSuyo], rows, avisos: [] };
    const atado = await generateCellMatrix(
      db as never,
      {
        discipline_code: "natacion",
        zone_code: "Z6",
        objective_code: "mantenimiento",
        level_n: 10,
        skeleton,
        referencias: deAncla.map((p) => p.texto),
      },
      { usageUserId: COACH_USER_ID, usageMetadata: { origen: "eval_liston", modo: "atado" } },
    );
    console.log("\n" + "=".repeat(96));
    console.log("ANTES (con modelo) — el generador de HOY: la forma atada, gpt-5-mini");
    console.log("=".repeat(96));
    for (const c of atado.cells.sort((x, y) => x.row - y.row)) {
      console.log(`  fila ${String(c.row).padStart(2)}: ${c.text}`);
      for (const v of c.violaciones) console.log(`            ✗ ${v}`);
    }
    console.log(`  rationale: ${atado.rationale}`);
    cuentas.push(
      contar(
        "ATADO gpt-5-mini",
        atado.cells.map((c) => ({
          forma: leerForma(c.text, "natacion", "Z6", ritmo),
          violaciones: c.violaciones,
        })),
        anclasCompletas,
      ),
    );
  } catch (e) {
    console.error("\n[ANTES con modelo] ha fallado:", e);
  }

  /* ---------------------------------------------------------------------- */
  /* (d) EL GENERADOR NUEVO — la forma SUELTA, anclada                       */
  /* ---------------------------------------------------------------------- */
  for (const modelo of MODELOS) {
    try {
      const salida = await generateCellMatrixLibre(
        db as never,
        {
          discipline_code: "natacion",
          zone_code: "Z6",
          objective_code: "mantenimiento",
          level_n: 10,
          anclas,
          cells: peticiones,
          ritmoZonaSegPor100: ritmo,
          maxPiece: matriz.parametros.maxPiece.valor,
          reparto,
        },
        { modelId: modelo, usageUserId: COACH_USER_ID, usageMetadata: { origen: "eval_liston", modo: "libre", modelo } },
      );
      console.log("\n" + "=".repeat(96));
      console.log(`DESPUÉS — la forma SUELTA anclada en sus peldaños · ${modelo}`);
      console.log("=".repeat(96));
      for (const c of [...salida.cells].sort((x, y) => x.row - y.row)) {
        console.log(`  fila ${String(c.row).padStart(2)} (${c.volume} m, reparto ${c.targetContinuity.toFixed(4)}): ${c.text}`);
        for (const v of c.violaciones) console.log(`            ✗ ${v}`);
        for (const a of c.avisos) console.log(`            · ${a}`);
        const fam = c.familia;
        if (fam) {
          if (fam.piezasFuera.length > 0) console.log(`            ~ pieza fuera de su vocabulario: ${fam.piezasFuera.join(", ")}`);
          for (const s of fam.salidasFuera) console.log(`            ~ salida de ${s.pieza}m: ${s.escrita}s, él escribe ${s.suya}s`);
          for (const d of fam.descansoFueraDeSitio) console.log(`            ~ ${d}`);
        }
      }
      console.log(`  faltantes: ${salida.faltantes}`);
      console.log(`  rationale: ${salida.rationale}`);
      const usd = computeCost(salida.uso.modelo as ModelKey, salida.uso.entrada, salida.uso.salida);
      costes.push({ nombre: `LIBRE ${modelo}`, modelo: salida.uso.modelo, entrada: salida.uso.entrada, salida: salida.uso.salida, usd });
      cuentas.push(
        contar(
          `LIBRE ${modelo}`,
          salida.cells.map((c: CasillaLibreResult) => ({ forma: c.forma, violaciones: c.violaciones })),
          anclasCompletas,
        ),
      );
    } catch (e) {
      console.error(`\n[LIBRE ${modelo}] ha fallado:`, e);
    }
  }

  pintarCuentas(cuentas);

  if (costes.length > 0) {
    console.log("\n" + "=".repeat(96));
    console.log("EL COSTE, MEDIDO (tokens reales de estas llamadas, precios de lib/ai/pricing.ts)");
    console.log("=".repeat(96));
    console.log("tanda                    | modelo                | entrada | salida  | $/llamada | $ catálogo (472 celdas)");
    for (const c of costes) {
      const enTabla = computeCost(c.modelo as ModelKey, 1000, 1000) > 0;
      console.log(
        `${c.nombre.padEnd(24)} | ${c.modelo.padEnd(21)} | ${String(c.entrada).padStart(7)} | ${String(c.salida).padStart(7)} | ` +
          `${c.usd.toFixed(5).padStart(9)} | ${(c.usd * 472).toFixed(2).padStart(10)}` +
          (enTabla ? "" : "   ⚠ MODELO FUERA DE LA TABLA DE PRECIOS: el coste se registra a CERO"),
      );
    }
    console.log(
      "\nUna llamada = una columna entera (todas las filas de golpe). El catálogo son 472 celdas;\n" +
        "a una columna por celda, eso es una llamada por celda.",
    );
  }

  void verificarTandaLibre;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
