/**
 * LA MATRIZ DE UNA CELDA, con el motor ARREGLADO. Segunda tirada.
 *
 * ── Qué cambió respecto a la primera (2026-08-14, Terra) ────────────────────
 * La primera tirada pedía la matriz entera al LLM y falló en cuatro cosas, las
 * cuatro aritméticas: `28x50Z3` en una zona de tempo, dos peldaños idénticos
 * para llegar al número de filas pedido, un peldaño plano que movía el descanso
 * en vez de la forma, y filas que no significaban lo mismo entre columnas. El
 * volumen —lo único que el prompt le obligaba a comprobar multiplicando— cuadró
 * exacto en los 30 peldaños.
 *
 * Ahora **la forma la pone la aritmética** (`lib/workouts/cell-matrix.ts`) y el
 * LLM **solo pone el recupero** (`lib/ai/cell-matrix-generator.ts`), que es lo
 * que de verdad pide criterio. Y cada casilla se VERIFICA contra su forma, algo
 * que `generateLadderProposal` no hacía en absoluto.
 *
 * ── Los tres escenarios ─────────────────────────────────────────────────────
 *   1. PARCIAL — natación/Z3/desarrollo_activar/N5: existe con un solo peldaño.
 *   2. VACIA   — natación/Z3/desarrollo_generico/N5: la coordenada no existe.
 *   3. DESDE-ENTRENO — el caso REAL, y el que él pidió: partir de un entreno
 *      que ya está en el catálogo y construir su rejilla alrededor. La semilla
 *      es `3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"` (workout 3575), del
 *      entrenador. El volumen y la pieza NO se leen de `zone_volume_meters`
 *      (que en varias filas no cuadra con el texto): se MIDEN parseando el
 *      entreno, que es lo que haría el producto.
 *
 * El eje de volumen sube por PORCENTAJE, no sumando una repetición: "quien hace
 * 10x100 sube uno, quien hace 20 tiene que subir 2" (él). El % se redondea al
 * múltiplo de piscina y se informa del incremento REAL conseguido.
 *
 * NO ESCRIBE NADA EN EL CATÁLOGO.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/rejilla-celda-2d.ts
 *
 * Env:
 *   LADDER_MODEL  (def gpt-5.6-terra)
 *   PASO          escalón del eje de volumen. **Ya no es un número suelto**: si
 *                 se da, SUSTITUYE la tabla por nivel por una uniforme con ese
 *                 valor. Sin él manda `STEP_RATIO_BY_LEVEL`, el parámetro por
 *                 nivel de `lib/workouts/cell-matrix.ts`, que es donde el
 *                 entrenador lo calibra. Antes este script escribía `0.1` a
 *                 mano y la tabla documentada no la aplicaba nadie.
 *   TABLA_ESCALON `catalogo` usa su curva medida por nivel
 *                 (`STEP_RATIO_BY_LEVEL_CATALOGO_COACH`, +14,3% de mediana);
 *                 `calendario` usa su ×1,20 de planificación. Sin valor, la de
 *                 la literatura.
 */

import * as dotenv from "dotenv";
import * as path from "node:path";
import { writeFileSync } from "node:fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  generateCellMatrix,
  pisoDescansoDeCelda,
  pisoDesmentidoPorElEntrenador,
  type CellMatrixProposal,
} from "@/lib/ai/cell-matrix-generator";
import {
  buildCellMatrixSkeleton,
  volumeSteps,
  uniformStepRatios,
  STEP_RATIO_BY_LEVEL,
  STEP_RATIO_BY_LEVEL_CATALOGO_COACH,
  STEP_RATIO_BY_LEVEL_CALENDARIO_COACH,
  type CellMatrixSkeleton,
  type StepRatioByLevel,
} from "@/lib/workouts/cell-matrix";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

const MODEL = process.env.LADDER_MODEL ?? "gpt-5.6-terra";
const COACH_USER_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";
const POOL = 25;
/** Columnas de volumen además de la base. */
const COLUMNAS = 2;

/**
 * La tabla de escalón POR NIVEL que se va a usar. El script ya no tiene un
 * número propio: o es la del módulo, o es una de las suyas, o es el override
 * de `PASO` — pero siempre pasa por `stepRatioForLevel`.
 */
const TABLA: StepRatioByLevel = process.env.PASO
  ? uniformStepRatios(Number(process.env.PASO))
  : process.env.TABLA_ESCALON === "catalogo"
    ? STEP_RATIO_BY_LEVEL_CATALOGO_COACH
    : process.env.TABLA_ESCALON === "calendario"
      ? STEP_RATIO_BY_LEVEL_CALENDARIO_COACH
      : STEP_RATIO_BY_LEVEL;

const TABLA_NOMBRE = process.env.PASO
  ? `override PASO=${process.env.PASO}`
  : process.env.TABLA_ESCALON === "catalogo"
    ? "su catálogo, medido por nivel"
    : process.env.TABLA_ESCALON === "calendario"
      ? "su calendario (×1,20)"
      : "literatura (+10%, Frandsen 2025)";

interface Escenario {
  etiqueta: string;
  descripcion: string;
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
  level_n: number;
  /** Pieza mínima que sigue estando EN la zona. */
  minPiece: number;
  /** Tope de tramo continuo de la zona (doctrina). Sin tope = sin límite. */
  maxPiece?: number;
  /**
   * El piso de descanso NO va aquí. Estaba, con `restFloorSeconds: 10` repetido
   * en los cinco escenarios —tres de ellos de **Z4**, donde el canon dice 5—, y
   * ese 10 es el que hizo que el modelo corrigiese el `18x50Z4 r=8"` suyo a
   * `r=10"`. Ahora lo deriva el generador de la zona (`pisoDescansoDeCelda` →
   * `zoneRestFloorSeconds`), que es donde él lo calibra.
   */
  /** Volumen base fijo, o el id del entreno del que medirlo. */
  volumenBase: number | { desdeWorkout: number };
  referencias?: string[];
}

const ESCENARIOS: Escenario[] = [
  {
    etiqueta: "PARCIAL",
    descripcion: "natación/Z3/desarrollo_activar/N5 — existe con 1 peldaño (`10x100Z3 c/2'`, de máquina)",
    discipline_code: "natacion",
    zone_code: "Z3",
    objective_code: "desarrollo_activar",
    level_n: 5,
    minPiece: 100,
    volumenBase: 1000,
    referencias: ["10x100Z3 c/2'"],
  },
  {
    etiqueta: "VACIA",
    descripcion: "natación/Z3/desarrollo_generico/N5 — la coordenada NO existe en el catálogo",
    discipline_code: "natacion",
    zone_code: "Z3",
    objective_code: "desarrollo_generico",
    level_n: 5,
    minPiece: 100,
    volumenBase: 1000,
  },
  {
    etiqueta: "DESDE-ENTRENO",
    descripcion:
      "natación/Z4/desarrollo_habilidad/N5 — partiendo del entreno REAL del entrenador `3x200Z4 r=15\" R=100Z1 · 4x200Z4 r=15\"` (workout 3575)",
    discipline_code: "natacion",
    zone_code: "Z4",
    objective_code: "desarrollo_habilidad",
    level_n: 5,
    // Él escribe 50 en Z4 de verdad (`6x50Z4 r=10"`, `18x50Z4 r=8"`), así que
    // aquí la pieza corta SÍ es suya. En Z3 no aparece ni una vez.
    minPiece: 50,
    // docs/metodologias/umbral-natacion-z4.md, «Máximo CONTINUO en umbral»:
    // un tramo continuo de Z4 en un main repetible ≤ ~800 m. La v2 sin este
    // tope propuso `1x1700Z4`.
    maxPiece: 800,
    volumenBase: { desdeWorkout: 3575 },
  },
  {
    // Su entreno de DOS TAMAÑOS: 900 m de 100 + 900 m de 50, con una serie de
    // Z1 en medio. La matriz de una sola forma por casilla NO puede
    // representar esto — el esqueleto lo aplanará a 1800 m y propondrá
    // `Nx D` uniformes. Está aquí a propósito, para ver hasta dónde llega.
    etiqueta: "SUYO-DOS-TAMAÑOS",
    descripcion:
      'natación/Z4/desarrollo_habilidad/N7 — desde `9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"` (workout 3578)',
    discipline_code: "natacion",
    zone_code: "Z4",
    objective_code: "desarrollo_habilidad",
    level_n: 7,
    minPiece: 50,
    maxPiece: 800,
    volumenBase: { desdeWorkout: 3578 },
  },
  {
    // Su PIRÁMIDE: 2x200 + 2x300 + 2x400, recupero creciente con la pieza.
    // Es el caso que de verdad enseña el límite: la forma no es "N piezas
    // iguales" sino una rampa. Ninguna casilla de la matriz actual puede
    // decir esto.
    etiqueta: "SUYO-PIRAMIDE",
    descripcion:
      'natación/Z4/desarrollo_progresion/N7 — desde `2x200Z4 r=15" · R=100Z1 · 2x300Z4 r=20" · R=100Z1 · 2x400Z4 r=25"` (workout 3567)',
    discipline_code: "natacion",
    zone_code: "Z4",
    objective_code: "desarrollo_progresion",
    level_n: 7,
    minPiece: 50,
    maxPiece: 800,
    volumenBase: { desdeWorkout: 3567 },
  },
];

function sb(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/**
 * Volumen en zona MEDIDO de un entreno del catálogo. No se lee
 * `zone_volume_meters`: en varias filas no cuadra con el texto (p.ej. el 3575
 * dice 1150 y su texto suma 1400 en Z4). El texto manda.
 */
async function volumenDeWorkout(
  supabase: SupabaseClient<Database>,
  id: number,
  disc: DisciplineCode,
  zona: string,
): Promise<{ volumen: number; texto: string }> {
  const { data } = await supabase.from("workouts").select("description").eq("id", id).maybeSingle();
  const texto = (data?.description ?? "").trim();
  if (!texto) throw new Error(`workout ${id} sin descripción`);
  const p = parseWorkoutDescription(texto, disc);
  if (p.status !== "parsed" || !p.structure || !isValidStructure(p.structure)) {
    throw new Error(`workout ${id} no parsea (${p.status}): "${texto}"`);
  }
  const m = measureHardness(p.structure as WorkoutStructure, { targetZone: zona });
  if (!m.measurable) throw new Error(`workout ${id} no medible en ${zona}`);
  return { volumen: Math.round(m.zoneSeconds), texto };
}

function renderEsqueleto(sk: CellMatrixSkeleton, pasos: ReturnType<typeof volumeSteps>): string[] {
  const L: string[] = [];
  const primero = pasos[0]!;
  L.push(
    `**Escalones de volumen** — escalón de **N${primero.levelN}: +${(primero.ratio * 100).toFixed(1)}%** ` +
      `(tabla: ${TABLA_NOMBRE}), redondeado a ${POOL} m:\n`,
  );
  L.push(`| Volumen | Incremento pedido | Incremento real | Formas que admite |`);
  L.push(`|---|---|---|---|`);
  for (const p of pasos) {
    L.push(
      `| ${p.volume} m | ${p.nominal === 0 ? "base" : `+${(p.nominal * 100).toFixed(1)}%`} | ` +
        `${p.nominal === 0 ? "—" : `+${(p.real * 100).toFixed(1)}%`} | ${p.shapes} |`,
    );
  }
  L.push("");
  for (const a of [...new Set(pasos.flatMap((p) => p.avisos))]) L.push(`> ⚠ ${a}\n`);
  L.push(`**${sk.rows.length} filas**, salidas de la geometría (no de la convención de 10).\n`);
  if (sk.avisos.length > 0) {
    L.push(`Avisos del esqueleto:\n`);
    for (const a of [...new Set(sk.avisos)]) L.push(`- ${a}`);
    L.push("");
  }
  return L;
}

function renderMatriz(sk: CellMatrixSkeleton, prop: CellMatrixProposal): string[] {
  const L: string[] = [];
  const porClave = new Map(prop.cells.map((c) => [`${c.row}:${c.col}`, c]));

  L.push(`### La matriz\n`);
  L.push(`| Fila (continuidad) | ${sk.volumes.map((v) => `${v} m`).join(" | ")} |`);
  L.push(`|---|${sk.volumes.map(() => "---").join("|")}|`);
  sk.rows.forEach((row, i) => {
    const celdas = sk.volumes.map((_, j) => {
      const shape = row.cells[j];
      if (!shape) return "—";
      const c = porClave.get(`${i + 1}:${j + 1}`);
      if (!c) return `_(falta)_`;
      return `\`${c.text}\`${c.violaciones.length ? " ⚠" : ""}${c.avisos.length ? " ⓘ" : ""}`;
    });
    L.push(`| ${row.targetContinuity.toFixed(2)} | ${celdas.join(" | ")} |`);
  });
  L.push("");

  const malas = prop.cells.filter((c) => c.violaciones.length > 0);
  const avisadas = prop.cells.filter((c) => c.avisos.length > 0);
  L.push(
    malas.length === 0
      ? `**Verificación: las ${prop.cells.length} casillas cuadran.** Forma, volumen, continuidad (contra la ETIQUETA de su fila), piso de descanso de la zona, notación — y ninguna se repite.`
      : `**Verificación: ${malas.length} de ${prop.cells.length} casillas fallan.**`,
  );
  for (const c of malas) {
    L.push(`- fila ${c.row}, columna ${c.col} — \`${c.text}\`: ${c.violaciones.join(" · ")}`);
  }
  for (const c of avisadas) {
    L.push(`- ⓘ fila ${c.row}, columna ${c.col} — \`${c.text}\`: ${c.avisos.join(" · ")}`);
  }
  if (prop.faltantes.length > 0) {
    L.push(`- **${prop.faltantes.length} casillas no devueltas**: ${prop.faltantes.map((f) => `(${f.row},${f.col})`).join(", ")}`);
  }
  L.push("");
  L.push(`_${prop.rationale}_\n`);
  return L;
}

async function main() {
  const supabase = sb();
  const runId = `matriz-v2-${process.pid}`;
  console.log(
    `modelo=${MODEL} · escalón por nivel: ${TABLA_NOMBRE} ` +
      `[${TABLA.map((r, i) => `N${i + 1}:+${(r * 100).toFixed(1)}%`).join(" ")}] · run_id=${runId}\n`,
  );

  const out: string[] = [];
  out.push(`# La matriz de una celda — segunda tirada, con el motor arreglado\n`);
  out.push(
    `Modelo **${MODEL}** · \`run_id=${runId}\`\n\n` +
      `> La FORMA la pone la aritmética y se verifica; el LLM **solo pone el recupero**. ` +
      `Filas = hacia el esfuerzo más continuo. Columnas = volumen, subiendo por porcentaje.\n`,
  );

  for (const esc of ESCENARIOS) {
    console.log(`── ${esc.etiqueta}`);
    out.push(`## ${esc.etiqueta} — ${esc.descripcion}\n`);

    let base: number;
    // Los textos SUYOS de esta celda. Van al generador: además de dar estilo,
    // son la vara con la que se decide si un incumplimiento del piso de
    // descanso es un fallo de la casilla o una señal de que el piso está mal
    // calibrado. Antes la semilla se leía, se imprimía y NO se le pasaba.
    let referencias: string[] = esc.referencias ? [...esc.referencias] : [];
    try {
      if (typeof esc.volumenBase === "number") {
        base = esc.volumenBase;
      } else {
        const { volumen, texto } = await volumenDeWorkout(
          supabase, esc.volumenBase.desdeWorkout, esc.discipline_code, esc.zone_code,
        );
        base = volumen;
        referencias = [...referencias, texto];
        out.push(`Semilla: \`${texto}\` → **${base} m medidos en ${esc.zone_code}**.\n`);
        console.log(`   semilla: "${texto}" → ${base} m`);
      }
      const piso = pisoDescansoDeCelda(esc.discipline_code, esc.zone_code);
      const desmentido = pisoDesmentidoPorElEntrenador(referencias, esc.discipline_code, esc.zone_code);
      out.push(
        `Piso de descanso ${esc.zone_code}: **${piso ?? "sin medir"}${piso !== null ? '"' : ""}** ` +
          `(derivado de \`zoneRestFloorSeconds\`, no escrito en este script).\n`,
      );
      if (desmentido) {
        out.push(
          `> ⓘ **Lo desmienten sus propios entrenos**: escribe \`${desmentido.ejemplo}\` en ${esc.zone_code}, ` +
            `por debajo del piso de ${desmentido.piso}". Las casillas que bajen hasta ahí salen como AVISO (ⓘ), ` +
            `no como fallo: lo que está en cuestión es el parámetro, y lo calibra él.\n`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      out.push(`**No se pudo medir la semilla:** ${msg}\n`);
      console.log(`   ERROR semilla: ${msg}`);
      continue;
    }

    // El escalón sale del NIVEL de la celda, no de una constante del script.
    const pasos = volumeSteps(
      base,
      { levelN: esc.level_n, columns: COLUMNAS, table: TABLA },
      POOL,
      { minPiece: esc.minPiece, maxPiece: esc.maxPiece },
    );
    const sk = buildCellMatrixSkeleton({
      volumes: pasos.map((p) => p.volume),
      quantum: POOL,
      minPiece: esc.minPiece,
      maxPiece: esc.maxPiece,
    });
    out.push(...renderEsqueleto(sk, pasos));
    console.log(`   ${sk.rows.length} filas × ${sk.volumes.length} columnas`);

    try {
      const prop = await generateCellMatrix(
        supabase,
        {
          discipline_code: esc.discipline_code,
          zone_code: esc.zone_code,
          objective_code: esc.objective_code,
          level_n: esc.level_n,
          skeleton: sk,
          referencias,
        },
        { modelId: MODEL, usageUserId: COACH_USER_ID, usageMetadata: { run_id: runId, caso: esc.etiqueta } },
      );
      out.push(...renderMatriz(sk, prop));
      const malas = prop.cells.filter((c) => c.violaciones.length > 0).length;
      console.log(`   ${prop.cells.length} casillas · ${malas} con fallo · ${prop.faltantes.length} sin devolver`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      out.push(`**FALLÓ la generación:** ${msg}\n`);
      console.log(`   ERROR: ${msg}`);
    }
  }

  const dest = path.resolve(process.cwd(), "scripts/eval/_rejilla-celda-v2.md");
  writeFileSync(dest, out.join("\n"), "utf-8");
  console.log(`\nEscrito: ${dest}`);
  console.log(`Coste: metadata->>'run_id' = '${runId}'`);
}

main().then(
  () => process.exit(0),
  (err) => { console.error(err); process.exit(1); },
);
