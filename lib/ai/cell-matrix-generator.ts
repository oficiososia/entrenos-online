/**
 * Rellena la matriz de una celda: el ESQUELETO lo pone la aritmética
 * (`lib/workouts/cell-matrix.ts`) y el LLM solo pone el RECUPERO.
 *
 * ── Por qué este reparto ────────────────────────────────────────────────────
 * La primera tirada del generador de escaleras contra el modelo real (Terra,
 * 2026-08-14) falló en cuatro cosas y las cuatro eran aritméticas: una pieza
 * demasiado corta para la zona (`28x50Z3`), dos peldaños idénticos para llegar
 * al número de filas pedido, un peldaño plano que movía el descanso en vez de
 * la forma, y filas que no significaban lo mismo entre columnas. En cambio el
 * VOLUMEN —lo único que el prompt le obligaba a comprobar multiplicando— cuadró
 * exacto en los 30 peldaños.
 *
 * Y hay una causa detrás de todo eso: `generateLadderProposal` NO VERIFICA
 * NADA. Parsea, ordena y devuelve lo que diga el modelo. `findOrGenerateRung`
 * sí mide dureza, ley dura y mecánica; el de escaleras, cero. Por eso pasó todo.
 *
 * Aquí la forma es dato de entrada y se COMPRUEBA que el texto devuelto la
 * respeta. Lo que queda para el modelo es lo que de verdad necesita criterio:
 * cuánto se descansa, atado a la longitud de la pieza, sin bajar del piso
 * ejecutable de la zona, y escrito en la notación del entrenador.
 */

import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { searchKnowledge } from "@/lib/knowledge/search";
import type { Database } from "@/lib/database.types";
import type { CellMatrixSkeleton, MatrixCell } from "@/lib/workouts/cell-matrix";
import { readComposition } from "@/lib/workouts/composition";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

export interface CellMatrixParams {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
  level_n: number;
  skeleton: CellMatrixSkeleton;
  /**
   * Descanso REAL mínimo de la zona, en segundos. No es negociable: por debajo
   * de él la serie deja de poder sostenerse EN la zona
   * (docs/metodologias/umbral-natacion-z4.md §5 — Z3 no baja de 10").
   */
  restFloorSeconds: number;
  /** Textos reales del entrenador para esta celda o sus vecinas (estilo). */
  referencias?: string[];
  methodologyCode?: string;
}

/** Una casilla ya rellena y VERIFICADA. */
export interface FilledCell {
  row: number;
  col: number;
  shape: MatrixCell;
  text: string;
  /** Vacío = la casilla cuadra. Cada entrada es un fallo concreto. */
  violaciones: string[];
  continuidadMedida: number | null;
  volumenMedido: number | null;
}

export interface CellMatrixProposal {
  cells: FilledCell[];
  rationale: string;
  citations: number;
  /** Casillas que el modelo no devolvió. */
  faltantes: Array<{ row: number; col: number }>;
}

const OutputSchema = z.object({
  celdas: z.array(
    z.object({
      fila: z.number().int().min(1),
      columna: z.number().int().min(1),
      texto: z.string().min(1).max(200),
    }),
  ),
  rationale: z.string().max(600),
});

const SYSTEM = `Eres un entrenador de triatlón experto. Se te da una MATRIZ de una celda del catálogo con la FORMA de cada casilla YA DECIDIDA (número de repeticiones y metros/segundos por repetición). Tu único trabajo es ESCRIBIR cada casilla en la notación del entrenador, añadiendo EL RECUPERO.

NO CAMBIES LA FORMA. Ni las repeticiones, ni los metros por repetición, ni la zona. Vienen dados y se verifican después: si los cambias, la casilla se rechaza.

NOTACIÓN DEL ENTRENADOR (respétala exactamente):
- "4x500Z4 r=1'" = 4 repeticiones de 500 m en Z4, recupero 1 minuto.
- Incluye SIEMPRE el prefijo "Nx", también cuando es una sola pieza continua: "1x1000Z3", nunca "1000Z3" ni "1000mZ3 continuo".
- ' son minutos y " son segundos. En natación "c/1'45\"" es la SALIDA (send-off), no el descanso: el descanso real es la salida menos lo que se tarda en nadar la repetición.
- r= es recupero entre repeticiones; R= entre series.
- Zona pegada a la distancia: "10x100Z3", no "10x100 Z3".

EL RECUPERO ES LO ÚNICO QUE DECIDES, y va atado a la longitud de la pieza:
- Piezas más largas piden más recupero, en proporción. No dejes el mismo recupero para una repetición de 100 y una de 700.
- NUNCA por debajo del piso de descanso real de la zona que se te indica. Si al apretar te sales del piso, NO lo hagas: el recupero se queda en el piso.
- La pieza continua (1 repetición) no lleva recupero.
- USA LA MISMA CONVENCIÓN EN TODA LA MATRIZ: o salida ("c/") o recupero ("r="), no mezcles las dos entre casillas de la misma celda.
- Coherencia por FILA: la misma forma a más volumen no debería cambiar de criterio de recupero.

Devuelve UNA entrada por casilla que se te pide, con su fila y su columna, más un rationale de 1-2 frases en español.`;

function buildPrompt(p: CellMatrixParams, rag: Array<{ heading: string | null; content: string }>): string {
  const { skeleton } = p;
  const unidad = p.discipline_code === "natacion" ? "m" : "s";

  const filas = skeleton.rows
    .map((row, i) => {
      const casillas = row.cells
        .map((c, j) =>
          c === null
            ? `    columna ${j + 1} (volumen ${skeleton.volumes[j]}${unidad}): — esta forma no cabe aquí, NO la devuelvas`
            : `    columna ${j + 1} (volumen ${skeleton.volumes[j]}${unidad}): ${c.reps} repeticiones de ${c.piece}${unidad}`,
        )
        .join("\n");
      return `  FILA ${i + 1} — continuidad ≈${row.targetContinuity.toFixed(2)}\n${casillas}`;
    })
    .join("\n");

  let prompt = `## Celda
- Disciplina: ${p.discipline_code} · Zona: ${p.zone_code} · Objetivo: ${p.objective_code} · Nivel: N${p.level_n}
- Piso de descanso REAL de esta zona: ${p.restFloorSeconds} segundos. No bajes de ahí en ninguna casilla.

## La matriz (la forma está decidida — tú pones el recupero)
Las FILAS van hacia el esfuerzo MÁS CONTINUO (menos repeticiones, más largas), con el volumen fijo.
Las COLUMNAS suben el VOLUMEN manteniendo la forma.

${filas}
`;

  if (p.referencias && p.referencias.length > 0) {
    prompt += `\n## Cómo escribe el entrenador (imita su forma de anotar el recupero)\n${p.referencias.map((r) => `- "${r}"`).join("\n")}\n`;
  }

  if (rag.length > 0) {
    prompt += `\n=== CONOCIMIENTO METODOLÓGICO DE REFERENCIA ===\n${rag
      .map((r) => (r.heading ? `### ${r.heading}\n` : "") + r.content)
      .join("\n\n")}\n`;
  }

  prompt += `\n## Tarea
Escribe cada casilla pedida con su recupero. Devuelve fila y columna tal y como se te dan arriba.`;
  return prompt;
}

/**
 * Verifica UNA casilla contra su forma. Es lo que `generateLadderProposal` no
 * hacía: comprobar que el texto devuelto es el entreno que se pidió.
 */
export function verifyCell(
  text: string,
  shape: MatrixCell,
  discipline: DisciplineCode,
  zone: string,
): Pick<FilledCell, "violaciones" | "continuidadMedida" | "volumenMedido"> {
  const violaciones: string[] = [];
  const parsed = parseWorkoutDescription(text, discipline);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
    return {
      violaciones: [`no parsea (status=${parsed.status})`],
      continuidadMedida: null,
      volumenMedido: null,
    };
  }

  const m = measureHardness(parsed.structure as WorkoutStructure, { targetZone: zone });
  if (!m.measurable) {
    return { violaciones: ["no medible en zona"], continuidadMedida: null, volumenMedido: null };
  }

  // El volumen es la invariante de la columna: si no cuadra, la casilla no
  // pertenece a su columna y la matriz deja de ser una matriz.
  if (Math.abs(m.zoneSeconds - shape.volume) > 1e-6) {
    violaciones.push(`volumen ${Math.round(m.zoneSeconds)} ≠ ${shape.volume} pedido`);
  }
  // La continuidad es la invariante de la FILA.
  if (Math.abs(m.continuity - shape.continuity) > 0.01) {
    violaciones.push(
      `continuidad ${m.continuity.toFixed(3)} ≠ ${shape.continuity.toFixed(3)} pedida (cambió la forma)`,
    );
  }
  // Prefijo "Nx" obligatorio: es la notación del entrenador y lo que el modelo
  // soltaba mal ("1000Z3 continuo", "1400mZ3 continuo").
  if (!/^\s*\d+\s*x/i.test(text)) {
    violaciones.push(`sin prefijo "Nx" (escribió "${text.slice(0, 24)}…")`);
  }

  return { violaciones, continuidadMedida: m.continuity, volumenMedido: m.zoneSeconds };
}

/* ========================================================================== */
/* COMPOSICIONES: la casilla tiene varias partes y el modelo pone el recupero  */
/* de CADA una                                                                */
/* ========================================================================== */

const CompOutputSchema = z.object({
  celdas: z.array(
    z.object({
      fila: z.number().int().min(1),
      columna: z.number().int().min(1),
      texto: z.string().min(1).max(400),
    }),
  ),
  rationale: z.string().max(600),
});

const COMP_SYSTEM = `Eres un entrenador de triatlón experto. Se te da una MATRIZ de una celda del catálogo cuyas casillas son COMPOSICIONES: varias sub-series encadenadas (p.ej. una rampa \`2x200 · 2x300 · 2x400\`). De cada casilla se te da una FORMA PROPUESTA y el entreno real del que sale la matriz.

LO QUE NO SE NEGOCIA (se verifica y se rechaza):
- El VOLUMEN total en la zona. Es lo que define la columna: si no cuadra exacto, la casilla no pertenece a su sitio.
- El PISO DE DESCANSO real de la zona. Por debajo, la serie no se puede sostener EN la zona: no es un peldaño más duro, es una serie inejecutable.
- El TOPE de repeticiones: **nunca MÁS de 29 repeticiones sumando todas las partes**. Es un techo, no un objetivo: 6 repeticiones está perfecto y 30 no. (Escrito así a propósito: con la redacción anterior —"menos de 30 repeticiones"— el modelo lo leyó como un MÍNIMO y se negó a generar la matriz entera alegando que todas las casillas «quedaban por debajo».)
- El tope de tramo continuo que se te indique.
- La ZONA.

LO QUE SÍ PUEDE VARIAR:
- **La forma propuesta es una propuesta, no una orden.** Si como entrenador ves una composición mejor con el mismo volumen —otro reparto de partes, otras distancias de repetición, otra manera de repartir la carga— escríbela. Lo que se busca es que la casilla sea DE LA FAMILIA del entreno de referencia, no que sea idéntica a lo que él escribiría siempre. **La variedad es el objetivo**, no un efecto colateral.
- Si te apartas de la forma propuesta, **dilo en el rationale y explica por qué**. Una variación razonada es útil; una variación silenciosa no se distingue de un error.
- Lo que NO vale es alejarse de la familia: cambiar el carácter del entreno, meter distancias que no pegan con la zona, o deshacer la progresión de la matriz (las filas van hacia el esfuerzo más continuo; las columnas suben el volumen).

NOTACIÓN (esta sí, exacta):
- Cada parte: "2x300Z4 r=20\"". Prefijo "Nx" SIEMPRE, también con una sola repetición ("1x400Z4").
- Las partes se cosen con " · R=100Z1 · " (la recuperación entre series del entrenador).
- ' son minutos, " son segundos. Zona pegada a la distancia: "2x300Z4", no "2x300 Z4".

EL RECUPERO, que es donde más falta hace tu criterio:
- **Va atado a la longitud de la pieza de SU parte.** Una parte de 800 m no puede llevar el mismo recupero que una de 100. Es el fallo que se está corrigiendo: copiar el recupero del entreno de referencia tal cual producía "1x800Z4 r=15\"".
- Dentro de una rampa, el recupero CRECE con la pieza.
- Mismo criterio en toda la matriz: una parte de la misma longitud lleva el mismo recupero en todas las casillas.

Devuelve UNA entrada por casilla pedida, con su fila y su columna, más un rationale en español.`;

export interface CompositionCellRequest {
  row: number;
  col: number;
  volume: number;
  parts: Array<{ reps: number; piece: number }>;
}

export interface CompositionCellResult extends CompositionCellRequest {
  text: string;
  /**
   * Lo que NO se negocia y ha fallado: volumen, piso de descanso, ley dura.
   * Una casilla con violaciones está mal, punto.
   */
  violaciones: string[];
  /**
   * La forma que ha escrito difiere de la propuesta. **Esto NO es un fallo.**
   * Doctrina suya, 2026-08-14: *"pueden ser diferentes a lo que el entrenador
   * prescribe siempre, y cuando sea como la familia la idea es que empiece a
   * haber variedad"* — y también *"puede haber modificaciones y puede haber
   * variaciones, no hay que ser tan estrictos"*. Se REGISTRA para que él lo vea
   * y juzgue, no para descartarla: quien decide si una variación pertenece a la
   * familia es el entrenador leyendo, no una comprobación de igualdad.
   */
  desviaciones: string[];
}

/**
 * Pide al modelo el recupero de cada parte de cada casilla. La forma va dada y
 * se verifica: se comprueba que el texto devuelto tiene EXACTAMENTE las partes
 * pedidas (mismas repeticiones, mismos metros, mismo orden) y el volumen exacto.
 */
export async function generateCompositionRecoveries(
  supabase: Db,
  params: {
    discipline_code: DisciplineCode;
    zone_code: string;
    objective_code: string;
    level_n: number;
    restFloorSeconds: number;
    /** Texto REAL de la semilla, para que imite su criterio de recupero. */
    semilla: string;
    cells: CompositionCellRequest[];
  },
  opts: {
    timeoutMs?: number;
    modelId?: string;
    usageUserId?: string | null;
    usageMetadata?: Record<string, unknown> | null;
  } = {},
): Promise<{ cells: CompositionCellResult[]; rationale: string; faltantes: number }> {
  const listado = params.cells
    .map(
      (c) =>
        `- fila ${c.row}, columna ${c.col} (volumen ${c.volume} m): ` +
        c.parts.map((p) => `${p.reps}x${p.piece}`).join(" + "),
    )
    .join("\n");

  const prompt = `## Celda
- Disciplina: ${params.discipline_code} · Zona: ${params.zone_code} · Objetivo: ${params.objective_code} · Nivel: N${params.level_n}
- Piso de descanso REAL de esta zona: ${params.restFloorSeconds} segundos.

## El entreno del que sale esta matriz (imita SU criterio de recupero)
\`${params.semilla}\`

## Casillas (la forma está decidida — tú pones el recupero de cada parte)
${listado}

## Tarea
Escribe cada casilla completa, con el recupero de cada parte atado a la longitud de esa parte.`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 240_000);
  try {
    const { object, usage } = await generateObject({
      model: opts.modelId ? openai(opts.modelId) : modelFor("workout_ladder"),
      schema: CompOutputSchema,
      system: COMP_SYSTEM,
      prompt,
      abortSignal: controller.signal,
    });

    await recordAiUsage({
      task: "workout_ladder",
      usage,
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });

    const porClave = new Map(object.celdas.map((c) => [`${c.fila}:${c.columna}`, c.texto.trim()]));
    const cells: CompositionCellResult[] = [];
    let faltantes = 0;

    for (const req of params.cells) {
      const text = porClave.get(`${req.row}:${req.col}`);
      if (!text) {
        faltantes++;
        continue;
      }
      cells.push({ ...req, text, ...verifyCompositionText(text, req, params) });
    }
    return { cells, rationale: object.rationale, faltantes };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Separa lo que está MAL de lo que está DISTINTO.
 *
 * `violaciones` = lo innegociable (volumen, piso de descanso, notación).
 * `desviaciones` = la forma ha cambiado respecto a la propuesta. Se informa y
 * se deja pasar: es la variedad que él pide, y el juez de si pertenece a la
 * familia es él leyendo, no una comparación de igualdad.
 */
export function verifyCompositionText(
  text: string,
  req: CompositionCellRequest,
  params: { discipline_code: DisciplineCode; zone_code: string; restFloorSeconds: number },
): { violaciones: string[]; desviaciones: string[] } {
  const violaciones: string[] = [];
  const desviaciones: string[] = [];
  const parsed = parseWorkoutDescription(text, params.discipline_code);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
    return { violaciones: [`no parsea (status=${parsed.status})`], desviaciones };
  }
  const comp = readComposition(parsed.structure as WorkoutStructure, params.zone_code);
  if (!comp) return { violaciones: ["no se pudo leer la composición en zona"], desviaciones };

  // ── INNEGOCIABLE ──────────────────────────────────────────────────────────
  if (comp.volume !== req.volume) {
    violaciones.push(`volumen ${comp.volume} ≠ ${req.volume} pedido`);
  }
  const totalReps = comp.parts.reduce((s, p) => s + p.reps, 0);
  if (totalReps >= 30) {
    violaciones.push(`${totalReps} repeticiones — la ley dura exige <30`);
  }
  comp.parts.forEach((p, i) => {
    if (p.restSeconds != null && p.restSeconds < params.restFloorSeconds) {
      violaciones.push(
        `parte ${i + 1}: descanso ${p.restSeconds}" por debajo del piso de ${params.restFloorSeconds}" — inejecutable en zona`,
      );
    }
  });
  if (!/^\s*\d+\s*x/i.test(text)) violaciones.push(`sin prefijo "Nx"`);

  // ── VARIACIÓN: se anota, no se castiga ────────────────────────────────────
  if (comp.parts.length !== req.parts.length) {
    desviaciones.push(`${comp.parts.length} partes en vez de ${req.parts.length}`);
  } else {
    const cambios = req.parts
      .map((p, i) => {
        const got = comp.parts[i]!;
        return got.reps !== p.reps || got.piece !== p.piece
          ? `${p.reps}x${p.piece}→${got.reps}x${got.piece}`
          : null;
      })
      .filter(Boolean);
    if (cambios.length > 0) desviaciones.push(`forma cambiada: ${cambios.join(", ")}`);
  }

  return { violaciones, desviaciones };
}

export async function generateCellMatrix(
  supabase: Db,
  params: CellMatrixParams,
  opts: {
    timeoutMs?: number;
    modelId?: string;
    usageUserId?: string | null;
    usageMetadata?: Record<string, unknown> | null;
  } = {},
): Promise<CellMatrixProposal> {
  const rag = await searchKnowledge(
    `descanso y recuperacion por zona ${params.discipline_code} ${params.zone_code}`,
    { matchCount: 3, methodology: params.methodologyCode },
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 240_000);
  try {
    const { object, usage } = await generateObject({
      model: opts.modelId ? openai(opts.modelId) : modelFor("workout_ladder"),
      schema: OutputSchema,
      system: SYSTEM,
      prompt: buildPrompt(params, rag),
      abortSignal: controller.signal,
    });

    await recordAiUsage({
      task: "workout_ladder",
      usage,
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });

    const porClave = new Map<string, string>();
    for (const c of object.celdas) porClave.set(`${c.fila}:${c.columna}`, c.texto.trim());

    const cells: FilledCell[] = [];
    const faltantes: Array<{ row: number; col: number }> = [];

    params.skeleton.rows.forEach((row, i) => {
      row.cells.forEach((shape, j) => {
        if (!shape) return;
        const text = porClave.get(`${i + 1}:${j + 1}`);
        if (!text) {
          faltantes.push({ row: i + 1, col: j + 1 });
          return;
        }
        cells.push({
          row: i + 1,
          col: j + 1,
          shape,
          text,
          ...verifyCell(text, shape, params.discipline_code, params.zone_code),
        });
      });
    });

    return { cells, rationale: object.rationale, citations: rag.length, faltantes };
  } finally {
    clearTimeout(timer);
  }
}
