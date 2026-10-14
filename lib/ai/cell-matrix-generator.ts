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
 * Y hay una causa detrás de todo eso: el antiguo generador genérico de escaleras (retirado el
 * 2026-10-14) NO VERIFICABA NADA. Parsea, ordena y devuelve lo que diga el modelo. `findOrGenerateRung`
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

import { MODEL_KEY_FOR_TASK, modelFor } from "@/lib/ai/model-config";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { searchKnowledge } from "@/lib/knowledge/search";
import type { Database } from "@/lib/database.types";
import {
  anclasParaElPrompt,
  frasesDelReparto,
  leerForma,
  veredictoDeFamilia,
  type AnclasDeCelda,
  type FormaLeida,
  type RepartoDeSeries,
  type VeredictoDeFamilia,
} from "@/lib/library/anclas-de-celda";
import type { VetoDeForma } from "@/lib/library/vetos-de-forma";
import {
  CONTINUITY_MATCH_RATIO,
  sameContinuity,
  type CellMatrixSkeleton,
  type MatrixCell,
} from "@/lib/workouts/cell-matrix";
import { readComposition, tramosDeComposicion, type Composition } from "@/lib/workouts/composition";
import {
  partesBajoPiso as partesBajoPisoImpl,
  pisoDescansoDeCelda as pisoDescansoDeCeldaImpl,
  pisoDesmentidoPorElEntrenador as pisoDesmentidoImpl,
  salidasBajoPiso as salidasBajoPisoImpl,
} from "@/lib/workouts/piso-descanso";
import { measureHardness, shapeContinuity } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* EL PISO DE DESCANSO — vive en lib/workouts/piso-descanso.ts (módulo hoja)   */
/* ========================================================================== */

/**
 * MOVIDO, no copiado (2026-08-15). Estos ayudantes nacieron aquí y la RUTA VIVA
 * de la matriz (`lib/library/matriz-celda.ts`) no podía importarlos sin
 * arrastrar el SDK de IA, el RAG y el registro de coste — así que el piso solo
 * corría en los arneses de eval. En `lib/workouts/piso-descanso.ts` (hoja) lo
 * importan las dos orillas y sigue habiendo UNA definición; aquí se re-exportan
 * para los consumidores históricos de este módulo. La historia de por qué la
 * fuente es única (los tres valores divergentes, el `18x50Z4 r=8\"` corregido
 * al entrenador) está en la cabecera de aquel fichero.
 */
export {
  partesBajoPiso,
  pisoDescansoDeCelda,
  pisoDesmentidoPorElEntrenador,
  salidasBajoPiso,
  type DescansoBajoPiso,
  type PisoDesmentido,
  type SalidasBajoPiso,
} from "@/lib/workouts/piso-descanso";


/**
 * EJECUTA el piso sobre una composición ya leída, repartiendo cada hallazgo
 * entre `violaciones` (la casilla está mal) y `avisos` (el parámetro está por
 * encima de lo que él escribe).
 *
 * Devuelve las dos listas vacías cuando la disciplina no tiene piso medido —
 * y eso queda dicho en `avisos` sólo si se le pide, para no llenar de ruido
 * las 3 disciplinas donde no hay dato.
 */
function comprobarPiso(
  comp: Composition,
  discipline: DisciplineCode,
  zone: string,
  referencias: readonly string[] | undefined,
  /**
   * Ritmo de la zona para el nivel de la celda (s/100 m), para poder despejar
   * el descanso REAL de una SALIDA (`c/…` = ciclo, no descanso). Sin él, las
   * salidas quedan SIN comprobar y se dice — nunca se aprueban por defecto.
   */
  ritmoZonaSegPor100?: number | null,
): { violaciones: string[]; avisos: string[] } {
  const violaciones: string[] = [];
  const avisos: string[] = [];
  const piso = pisoDescansoDeCeldaImpl(discipline, zone);
  if (piso === null) return { violaciones, avisos };

  // ── La mitad que faltaba: las SALIDAS. Medido (escéptico 2026-08-15): un
  // `10x100Z3 c/55"` pasaba con cero avisos y descanso real NEGATIVO, y el
  // prompt autoriza expresamente escribir toda la matriz con `c/`.
  const salidas = salidasBajoPisoImpl(comp, discipline, zone, ritmoZonaSegPor100 ?? null);
  for (const v of salidas.violaciones) {
    violaciones.push(`parte ${v.parte} (${v.reps}x${v.piece} c/${v.sendOffSeconds}"): ${v.check.reason}`);
  }
  if (salidas.sinRitmo) {
    avisos.push(
      `hay salidas (c/) y no hay ritmo de ${zone} para este nivel: el piso de descanso NO se ha podido ` +
        `comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.`,
    );
  }

  const bajo = partesBajoPisoImpl(comp, piso);
  if (bajo.length === 0) return { violaciones, avisos };

  const desmentido = pisoDesmentidoImpl(referencias ?? [], discipline, zone);
  for (const p of bajo) {
    if (desmentido !== null && p.restSeconds >= desmentido.menor) {
      avisos.push(
        `parte ${p.parte}: descanso ${p.restSeconds}" por debajo del piso de ${zone} (${piso}") — ` +
          `pero el piso lo DESMIENTE su propio entreno: él escribe \`${desmentido.ejemplo}\` en ${zone} ` +
          `(\`${desmentido.fuente}\`). Esto es información sobre el parámetro, NO un error del entrenador ` +
          `ni de la casilla: el valor lo calibra él.`,
      );
    } else {
      violaciones.push(
        `parte ${p.parte}: descanso ${p.restSeconds}" por debajo del piso de ${piso}" — inejecutable en zona` +
          (desmentido !== null
            ? ` (y por debajo incluso del ${desmentido.menor}" que él mismo escribe en \`${desmentido.ejemplo}\`)`
            : ""),
      );
    }
  }
  return { violaciones, avisos };
}

export interface CellMatrixParams {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
  level_n: number;
  skeleton: CellMatrixSkeleton;
  /**
   * Textos reales del entrenador para esta celda o sus vecinas. Sirven para dos
   * cosas y la segunda no es de estilo: son la vara con la que se decide si un
   * incumplimiento del piso de descanso es un fallo de la casilla o una señal de
   * que el piso está mal calibrado (`pisoDesmentidoPorElEntrenador`).
   */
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
  /**
   * Información que NO rechaza la casilla. Hoy: el piso de descanso incumplido
   * por una casilla cuando el propio entrenador lo incumple en su entreno de
   * referencia — eso habla del parámetro, no de la casilla.
   */
  avisos: string[];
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

/**
 * La línea del piso de descanso en el prompt, derivada — nunca recibida.
 *
 * Cuando la disciplina no tiene piso medido, la línea NO se escribe: decirle al
 * modelo "no bajes de X" con una X inventada es peor que no decirle nada.
 *
 * Y cuando el propio entrenador lo incumple en la referencia de esta celda, se
 * le dice AL MODELO, con su entreno delante. Sin eso, el prompt le pide
 * obedecer un número que su propia referencia contradice, y el modelo resuelve
 * la contradicción como resolvió el `18x50Z4 r=8"`: corrigiendo al entrenador.
 */
function lineaDelPiso(
  discipline: DisciplineCode,
  zone: string,
  referencias: readonly string[] | undefined,
): string {
  const piso = pisoDescansoDeCeldaImpl(discipline, zone);
  if (piso === null) return "";
  let linea = `- Piso de descanso REAL de esta zona: ${piso} segundos. No bajes de ahí en ninguna casilla.\n`;
  const desmentido = pisoDesmentidoImpl(referencias ?? [], discipline, zone);
  if (desmentido !== null) {
    linea +=
      `- AVISO: el entrenador escribe \`${desmentido.ejemplo}\` en ${zone}, por debajo de ese piso. ` +
      `NO le corrijas ni subas el recupero de las piezas de ese tamaño para "cumplir" el piso: ` +
      `su criterio manda sobre el número, y el desajuste ya está registrado.\n`;
  }
  return linea;
}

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
${lineaDelPiso(p.discipline_code, p.zone_code, p.referencias)}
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
 * Verifica UNA casilla contra su forma Y contra su fila. Es lo que
 * el antiguo generador genérico de escaleras (retirado el 2026-10-14) no hacía: comprobar que el texto devuelto es el
 * entreno que se pidió.
 *
 * Son DOS comprobaciones distintas y hacen falta las dos:
 *   · texto vs FORMA — ¿escribió el modelo lo que se le dio? (tolerancia 0,01
 *     absoluta: aquí la forma va dada, así que no hay margen).
 *   · forma vs FILA — ¿pertenece esa forma a la fila donde está? La respuesta
 *     puede ser NO aunque el modelo haya obedecido: `assignShapesToTargets`
 *     coloca cada forma en la fila más cercana AUNQUE ninguna esté cerca.
 *     Medido el 2026-08-15 sobre los 5 escenarios de
 *     `scripts/eval/rejilla-celda-2d.ts` (archivo 2026-10-11-scripts-versionados): **12 de 73 casillas (16%)** caen fuera
 *     de la banda de su fila —`10x100` (0,100) en la fila 0,083, `6x200` (0,167)
 *     en la fila 0,200— y el informe las daba por buenas porque solo se
 *     comparaba el texto contra la forma.
 */
export function verifyCell(
  text: string,
  shape: MatrixCell,
  discipline: DisciplineCode,
  zone: string,
  /**
   * Continuidad ETIQUETA de la fila (`MatrixRow.targetContinuity`), NO la de la
   * forma. Pasar `shape.continuity` aquí convertiría la comprobación en una
   * tautología —la casilla comparada consigo misma, condición imposible de ser
   * falsa— que es exactamente el fallo que este módulo existe para no repetir.
   * Es obligatorio a propósito: opcional significaría que el llamante puede
   * apagar la regla en silencio.
   */
  targetContinuity: number,
  /**
   * Textos del entrenador para esta celda. Solo se usan para decidir de quién es
   * la culpa cuando el piso de descanso falla (ver `comprobarPiso`).
   */
  referencias?: readonly string[],
  /**
   * Ritmo de la zona (s/100 m) para despejar el descanso real de las SALIDAS
   * (`c/…`). Sin él, una casilla escrita con salidas queda con el piso SIN
   * comprobar — y `comprobarPiso` lo dice en un aviso en vez de aprobarla.
   */
  ritmoZonaSegPor100?: number | null,
): Pick<FilledCell, "violaciones" | "avisos" | "continuidadMedida" | "volumenMedido"> {
  const violaciones: string[] = [];
  const avisos: string[] = [];
  const parsed = parseWorkoutDescription(text, discipline);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
    return {
      violaciones: [`no parsea (status=${parsed.status})`],
      avisos,
      continuidadMedida: null,
      volumenMedido: null,
    };
  }

  const m = measureHardness(parsed.structure as WorkoutStructure, { targetZone: zone });
  if (!m.measurable) {
    return { violaciones: ["no medible en zona"], avisos, continuidadMedida: null, volumenMedido: null };
  }

  // El volumen es la invariante de la columna: si no cuadra, la casilla no
  // pertenece a su columna y la matriz deja de ser una matriz.
  if (Math.abs(m.zoneSeconds - shape.volume) > 1e-6) {
    violaciones.push(`volumen ${Math.round(m.zoneSeconds)} ≠ ${shape.volume} pedido`);
  }
  // La continuidad es la invariante de la FILA. Se mide con `shapeContinuity`
  // —1/piezas efectivas, la coordenada de fila— y NO con `continuity`, que es
  // la de la dureza y solo mira el trozo más largo: con esa, un `3x100+12x25`
  // y un `6x100` de 600 m dan el mismo número y la comprobación dejaría pasar
  // cualquiera de los dos en la fila del otro.
  if (Math.abs(m.shapeContinuity - shape.continuity) > 0.01) {
    violaciones.push(
      `continuidad ${m.shapeContinuity.toFixed(3)} ≠ ${shape.continuity.toFixed(3)} pedida (cambió la forma)`,
    );
  }
  // ...y la fila es su ETIQUETA, no la forma que le tocó. Aquí se caza el caso
  // en que el modelo obedece pero la forma nunca fue de esa fila.
  if (!sameContinuity(m.shapeContinuity, targetContinuity)) {
    violaciones.push(
      `continuidad ${m.shapeContinuity.toFixed(3)} fuera de su fila ≈${targetContinuity.toFixed(3)} ` +
        `(±${Math.round(CONTINUITY_MATCH_RATIO * 100)}% relativo)` +
        (sameContinuity(shape.continuity, targetContinuity)
          ? ""
          : ` — la forma ${shape.reps}x${shape.piece} ya venía fuera de la fila`),
    );
  }
  // Prefijo "Nx" obligatorio: es la notación del entrenador y lo que el modelo
  // soltaba mal ("1000Z3 continuo", "1400mZ3 continuo").
  if (!/^\s*\d+\s*x/i.test(text)) {
    violaciones.push(`sin prefijo "Nx" (escribió "${text.slice(0, 24)}…")`);
  }
  // EL PISO DE DESCANSO. Aquí no se comprobaba NUNCA: se le mandaba al modelo en
  // el prompt ("no bajes de X segundos") y después nadie miraba si había bajado.
  // Su hermana `verifyCompositionText` sí lo comprobaba desde el primer día —
  // con un número que le pasaba el llamante, que es la otra mitad de la avería.
  // La composición se lee en la unidad que acaba de medir `measureHardness`:
  // sin ella, una casilla de bici (que va en minutos) salía ilegible y el piso
  // de descanso se saltaba entera la comprobación sin decir nada.
  const comp = readComposition(parsed.structure as WorkoutStructure, zone, m.unit ?? "m");
  if (comp) {
    const piso = comprobarPiso(comp, discipline, zone, referencias, ritmoZonaSegPor100);
    violaciones.push(...piso.violaciones);
    avisos.push(...piso.avisos);
  }

  return { violaciones, avisos, continuidadMedida: m.shapeContinuity, volumenMedido: m.zoneSeconds };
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
- La CONTINUIDAD de la fila = **en cuántos trozos EFECTIVOS queda repartido el volumen**, contando cada trozo por su tamaño: la suma de los cuadrados de todas las repeticiones, dividida entre el cuadrado del volumen. Con N repeticiones iguales sale 1/N (\`10x100\` sobre 1000 m → 0,100) y con una sola pieza continua sale 1. Es lo que define la fila igual que el volumen define la columna. Se te da con cada casilla y admite un ±15%. Si cambias la forma —puedes— el reparto tiene que seguir cayendo ahí: \`3x100 · 12x25\` y \`6x100\` son los dos 600 m y los dos tienen un trozo máximo de 100, pero el primero está repartido en 9,6 trozos efectivos (0,104) y el segundo en 6 (0,167). Son DOS FILAS DISTINTAS, no la misma.
- El PISO DE DESCANSO real de la zona. Por debajo, la serie no se puede sostener EN la zona: no es un peldaño más duro, es una serie inejecutable.
- El TOPE de repeticiones: **nunca MÁS de 29 repeticiones sumando todas las partes**. Es un techo, no un objetivo: 6 repeticiones está perfecto y 30 no. (Escrito así a propósito: con la redacción anterior —"menos de 30 repeticiones"— el modelo lo leyó como un MÍNIMO y se negó a generar la matriz entera alegando que todas las casillas «quedaban por debajo».)
- El tope de tramo continuo que se te indique.
- La ZONA.

LO QUE SÍ PUEDE VARIAR:
- **La forma propuesta es una propuesta, no una orden.** Si como entrenador ves una composición mejor con el mismo volumen y la misma continuidad —otro reparto de partes, otras distancias de repetición, otra manera de repartir la carga— escríbela. Lo que se busca es que la casilla sea DE LA FAMILIA del entreno de referencia, no que sea idéntica a lo que él escribiría siempre. **La variedad es el objetivo**, no un efecto colateral.
- Si te apartas de la forma propuesta, **dilo en el rationale y explica por qué**. Una variación razonada es útil; una variación silenciosa no se distingue de un error.
- Lo que NO vale es alejarse de la familia: cambiar el carácter del entreno, meter distancias que no pegan con la zona, o deshacer la progresión de la matriz (las filas van hacia el esfuerzo más continuo; las columnas suben el volumen).

NINGUNA CASILLA PUEDE REPETIRSE. Dos casillas de la matriz con la misma forma y el mismo volumen son la misma casilla, y entonces la matriz tiene menos peldaños de los que dice tener. Si dos casillas te salen iguales, **no las escribas iguales**: la de la fila más continua lleva la pieza más larga. Y si de verdad no hay dos formas distintas para esas dos filas, es la fila la que sobra — dilo en el rationale.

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
  /**
   * Continuidad ETIQUETA de la fila — la que encabeza la fila en la matriz, no
   * la de `parts`.
   *
   * Es **obligatoria** por la misma razón por la que `volume` lo es: sin ella
   * `verifyCompositionText` no puede comprobar la invariante de la FILA, y sin
   * esa comprobación la verificación miente. Lo hizo: el informe guardado
   * `docs/diseno/matriz-composicion.md` declara «0 con fallo innegociable» en
   * sus tres matrices y, remedido el 2026-08-15, **8 de sus 49 casillas están
   * fuera de la fila que las encabeza** (hasta un 50%: un `1x800·1x800` de
   * continuidad 0,500 sentado en la fila 1,000) y **8 más forman 4 pares
   * idénticos**.
   *
   * Y NO se derive de `parts`: la continuidad de `parts` comparada consigo misma
   * da una condición que nunca puede ser falsa. La fila es un dato de entrada.
   */
  targetContinuity: number;
}

export interface CompositionCellResult extends CompositionCellRequest {
  text: string;
  /**
   * Lo que NO se negocia y ha fallado: volumen (columna), **continuidad
   * (fila)**, piso de descanso, ley dura y no repetirse. Una casilla con
   * violaciones está mal, punto.
   */
  violaciones: string[];
  /** Continuidad REAL del texto escrito. `null` si no se pudo leer. */
  continuidadMedida: number | null;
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
  /**
   * Ni fallo ni variación de forma: información sobre un PARÁMETRO. Hoy la
   * produce solo el piso de descanso, cuando la casilla lo incumple **y la
   * semilla del propio entrenador también** (`pisoDesmentidoPorElEntrenador`).
   * No rechaza la casilla: lo que está en cuestión es el número, no el entreno.
   */
  avisos: string[];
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
    /**
     * Texto REAL de la semilla. Sirve para dos cosas: que el modelo imite su
     * criterio de recupero, y que el piso de descanso sepa a quién señalar si
     * la propia semilla lo incumple (`pisoDesmentidoPorElEntrenador`).
     */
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
        `- fila ${c.row} (continuidad ≈${c.targetContinuity.toFixed(3)}), columna ${c.col} ` +
        `(volumen ${c.volume} m): ` +
        c.parts.map((p) => `${p.reps}x${p.piece}`).join(" + "),
    )
    .join("\n");

  const prompt = `## Celda
- Disciplina: ${params.discipline_code} · Zona: ${params.zone_code} · Objetivo: ${params.objective_code} · Nivel: N${params.level_n}
${lineaDelPiso(params.discipline_code, params.zone_code, [params.semilla])}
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
    const escritas: Array<CompositionCellRequest & { text: string }> = [];
    let faltantes = 0;

    for (const req of params.cells) {
      const text = porClave.get(`${req.row}:${req.col}`);
      if (!text) {
        faltantes++;
        continue;
      }
      escritas.push({ ...req, text });
    }
    // La comprobación de matriz entera va aquí y no dentro del bucle: «ninguna
    // casilla se repite» no se puede saber mirando una casilla.
    const cells = verifyCompositionMatrix(escritas, params);
    return { cells, rationale: object.rationale, faltantes };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Separa lo que está MAL de lo que está DISTINTO.
 *
 * `violaciones` = lo innegociable: las dos COORDENADAS de la casilla (volumen =
 * columna, continuidad = fila) más el piso de descanso, la ley dura y la
 * notación.
 * `desviaciones` = la forma ha cambiado respecto a la propuesta. Se informa y
 * se deja pasar: es la variedad que él pide, y el juez de si pertenece a la
 * familia es él leyendo, no una comparación de igualdad.
 *
 * ── Dónde estaba exactamente la línea, y por qué se movió ───────────────────
 * La versión anterior comprobaba el volumen y NO la continuidad. Eso no era
 * indulgencia con la variedad: era perder la mitad del sistema de coordenadas.
 * Sin la fila, dos casillas distintas de la matriz pueden recibir el mismo
 * texto y salir las dos «sin fallo» — y salieron:
 *
 *     fila 0,200 · 1800 m → `2x200 · 2x300 · 2x400`   violaciones = 0
 *     fila 0,250 · 1800 m → `2x200 · 2x300 · 2x400`   violaciones = 0
 *
 * La separación que él pide se mantiene entera, solo que en el eje correcto:
 *   · CAMBIAR LA FORMA a la misma continuidad (`2x400+2x300+2x200` →
 *     `3x300+3x200+1x300`) sigue siendo una DESVIACIÓN. Se informa, pasa.
 *   · SALIRSE DE LA FILA es otra cosa: la casilla ya no es esa casilla. No es
 *     una variación de la forma, es una variación de la COORDENADA.
 * Su hermana `verifyCell` lo comprobaba desde el primer día; esto solo iguala
 * el camino de composiciones con el simple.
 *
 * ── Y una tercera lista: `avisos` ───────────────────────────────────────────
 * El piso de descanso ya no llega como número: se deriva de la zona
 * (`pisoDescansoDeCelda`). Y cuando la SEMILLA del entrenador lo incumple, el
 * hallazgo se muda a `avisos`: el que está en cuestión es el parámetro, no la
 * casilla. Ver `pisoDesmentidoPorElEntrenador` para el caso medido que lo
 * motivó (`18x50Z4 r=8"` reescrito como `r=10"`).
 */
export function verifyCompositionText(
  text: string,
  req: CompositionCellRequest,
  params: {
    discipline_code: DisciplineCode;
    zone_code: string;
    /**
     * El entreno REAL del entrenador del que sale esta matriz. Opcional, pero
     * sin él un incumplimiento del piso siempre se le imputa a la casilla —
     * incluso cuando la casilla está copiando su criterio.
     */
    semilla?: string;
    /**
     * Ritmo de la zona (s/100 m) para despejar el descanso real de las SALIDAS
     * (`c/…`). Sin él, una casilla escrita con salidas queda con el piso SIN
     * comprobar — y el aviso lo dice, en vez de aprobarla por defecto.
     */
    ritmoZonaSegPor100?: number | null;
  },
): {
  violaciones: string[];
  desviaciones: string[];
  avisos: string[];
  continuidadMedida: number | null;
} {
  const violaciones: string[] = [];
  const desviaciones: string[] = [];
  const avisos: string[] = [];
  const parsed = parseWorkoutDescription(text, params.discipline_code);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
    return {
      violaciones: [`no parsea (status=${parsed.status})`],
      desviaciones,
      avisos,
      continuidadMedida: null,
    };
  }
  const comp = readComposition(parsed.structure as WorkoutStructure, params.zone_code);
  if (!comp) {
    return {
      violaciones: ["no se pudo leer la composición en zona"],
      desviaciones,
      avisos,
      continuidadMedida: null,
    };
  }

  // ── INNEGOCIABLE ──────────────────────────────────────────────────────────
  // Las dos coordenadas de la casilla. El volumen dice a qué COLUMNA pertenece;
  // la continuidad, a qué FILA. Fallar cualquiera de las dos significa que la
  // casilla está en un sitio que no es el suyo, y una matriz cuyas casillas no
  // están en su sitio no es una matriz.
  if (comp.volume !== req.volume) {
    violaciones.push(`volumen ${comp.volume} ≠ ${req.volume} pedido`);
  }
  if (!sameContinuity(comp.continuity, req.targetContinuity)) {
    const propuesta = continuidadPropuesta(req);
    // A quién señalar: si la forma que calculó la aritmética YA estaba fuera de
    // la banda, el modelo no tiene nada que ver — obedeció. Distinguirlo importa
    // porque los dos arreglos son distintos (uno es el generador, el otro el
    // esqueleto), y porque acusar al modelo de un fallo aritmético manda a
    // reescribir el prompt para siempre.
    const culpa =
      propuesta !== null && !sameContinuity(propuesta, req.targetContinuity)
        ? ` — la forma PROPUESTA (${propuesta.toFixed(3)}) ya venía fuera de la fila`
        : ` — el texto se salió de la fila que se le pidió`;
    violaciones.push(
      `continuidad ${comp.continuity.toFixed(3)} fuera de su fila ≈${req.targetContinuity.toFixed(3)} ` +
        `(±${Math.round(CONTINUITY_MATCH_RATIO * 100)}% relativo)${culpa}`,
    );
  }
  const totalReps = comp.parts.reduce((s, p) => s + p.reps, 0);
  if (totalReps >= 30) {
    violaciones.push(`${totalReps} repeticiones — la ley dura exige <30`);
  }
  // El piso de descanso, derivado de la zona y no recibido. `avisos` recoge el
  // caso en que quien no lo cumple es el propio entrenador.
  const piso = comprobarPiso(
    comp,
    params.discipline_code,
    params.zone_code,
    [params.semilla ?? ""],
    params.ritmoZonaSegPor100,
  );
  violaciones.push(...piso.violaciones);
  avisos.push(...piso.avisos);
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

  return { violaciones, desviaciones, avisos, continuidadMedida: comp.continuity };
}

/**
 * Continuidad de la forma que PROPUSO la aritmética, con la MISMA fórmula con
 * la que se juzga el texto (`shapeContinuity`). Era la cuarta copia de «pieza
 * más larga / volumen» del repo, y comparar la propuesta con una vara y el
 * resultado con otra es peor que no comparar: repartiría la culpa al revés.
 */
function continuidadPropuesta(req: CompositionCellRequest): number | null {
  if (req.parts.length === 0 || req.volume <= 0) return null;
  return shapeContinuity(tramosDeComposicion(req.parts));
}

/* ========================================================================== */
/* NINGUNA CASILLA DE LA MATRIZ PUEDE REPETIRSE                               */
/* ========================================================================== */

/**
 * Firma de FORMA de un texto: `volumen|reps x pieza + …|bloques|recuperaciones`
 * en la zona.
 *
 * Es la forma, **no el texto**, y a propósito. Dos casillas con la misma forma
 * y distinto recupero (`14x100 r=25"` y `14x100 r=15"`) son la avería que este
 * módulo lleva documentada desde su primera línea: mover el descanso para
 * fabricar una fila que no existe. Comparar textos crudos no la vería — y por
 * eso **el TAMAÑO del descanso no entra en la firma, ni la salida**.
 *
 * ── LO QUE SÍ ENTRA, Y POR QUÉ SE AÑADIÓ (medido 2026-08-21) ────────────────
 * La primera versión solo tenía `volumen|partes`, y `readComposition` APLANA el
 * multiplicador del `repeat`: de `3x(6x50Z6 C/1’) R=200Z1` devuelve `18x50`,
 * exactamente igual que de un `18x50Z6 C/1'` seguido. Con esa firma las dos son
 * la misma casilla — y no lo son: la suya lleva 600 m de Z1 nadados en medio y
 * la otra no para ni una vez. Cazado en vivo generando esta celda: el
 * verificador rechazaba `18x50Z6 C/1'` por «repetir» el peldaño #3 del
 * entrenador, que es un entreno distinto.
 *
 * Así que la firma lleva también **cuántos bloques encadena** y **cuántas
 * recuperaciones nadadas tiene** — la ESTRUCTURA, que es forma. Lo que se sigue
 * dejando fuera es cuánto dura cada descanso, que es el dial prohibido.
 *
 * `null` = no se pudo leer; esas casillas ya llevan su propia violación y se
 * quedan fuera de la comparación en vez de contarse como iguales entre sí.
 */
export function firmaDeForma(text: string, discipline: DisciplineCode, zone: string): string | null {
  const parsed = parseWorkoutDescription(text, discipline);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) return null;
  const comp = readComposition(parsed.structure as WorkoutStructure, zone);
  if (!comp) return null;
  const forma = leerForma(text, discipline, zone);
  const estructura =
    forma === null
      ? ""
      : `|b${forma.bloques}|r${forma.recuperacionesEnDistancia.length + forma.recuperacionesEnTiempo.length}`;
  return `${comp.volume}|${comp.parts.map((p) => `${p.reps}x${p.piece}`).join("+")}${estructura}`;
}

export interface CasillasGemelas {
  /** `volumen|partes` que comparten. */
  firma: string;
  casillas: Array<{ row: number; col: number }>;
}

/**
 * Las casillas de la matriz que son la MISMA casilla. Pura: se puede correr
 * sobre textos ya escritos, sin modelo y sin BD.
 *
 * Por qué es una comprobación de MATRIZ y no de casilla: mirando una casilla
 * sola no hay nada que objetar. Lo que está mal es el conjunto — una matriz de
 * 17 casillas de las que 8 son 4 pares repetidos no ofrece 17 peldaños, ofrece
 * 13. Es el mismo fallo que abre el docblock de `lib/workouts/cell-matrix.ts`
 * («dos peldaños IDÉNTICOS para rellenar hasta el número de filas»), que allí
 * se evitó en la aritmética de una sola forma y aquí volvió por la puerta de
 * las composiciones: `matriz-composicion.ts` (archivo 2026-10-11-scripts-versionados) deduplica FILAS enteras (compara
 * la firma de la fila completa), así que dos filas que solo chocan en UNA
 * columna pasan las dos.
 */
export function casillasRepetidas(
  cells: ReadonlyArray<{ row: number; col: number; text: string }>,
  discipline: DisciplineCode,
  zone: string,
): CasillasGemelas[] {
  const porFirma = new Map<string, Array<{ row: number; col: number }>>();
  for (const c of cells) {
    const firma = firmaDeForma(c.text, discipline, zone);
    if (firma === null) continue;
    const grupo = porFirma.get(firma);
    if (grupo) grupo.push({ row: c.row, col: c.col });
    else porFirma.set(firma, [{ row: c.row, col: c.col }]);
  }
  return [...porFirma.entries()]
    .filter(([, casillas]) => casillas.length > 1)
    .map(([firma, casillas]) => ({ firma, casillas }));
}

/**
 * EJECUTA la regla anterior: apunta la violación en TODAS las casillas del
 * grupo, no solo en la segunda. Ninguna de las dos es «la buena» a priori —
 * lo que hay que decidir es cuál de las dos filas se queda con esa forma, y esa
 * decisión es del entrenador leyendo, no del orden en que llegó la respuesta.
 *
 * Devuelve cuántas ha marcado, para que quien la llama pueda comprobar que de
 * verdad se ejecutó.
 */
export function marcarCasillasRepetidas(
  cells: Array<{ row: number; col: number; text: string; violaciones: string[] }>,
  discipline: DisciplineCode,
  zone: string,
): number {
  let marcadas = 0;
  for (const grupo of casillasRepetidas(cells, discipline, zone)) {
    for (const c of cells) {
      const yo = grupo.casillas.find((g) => g.row === c.row && g.col === c.col);
      if (!yo) continue;
      const otras = grupo.casillas.filter((g) => g !== yo);
      c.violaciones.push(
        `casilla repetida (${grupo.firma}): la misma que ${otras
          .map((o) => `fila ${o.row}/col ${o.col}`)
          .join(", ")}`,
      );
      marcadas++;
    }
  }
  return marcadas;
}

/**
 * Verifica la matriz ENTERA: cada casilla contra su fila y su columna, y además
 * las casillas entre sí.
 *
 * Está separada de `generateCompositionRecoveries` a propósito: la
 * comprobación no necesita el modelo, así que puede ejecutarse —y testearse—
 * sobre textos ya escritos. El informe que decía «0 con fallo innegociable» se
 * vuelve a pasar por aquí en `cell-matrix-generator.test.ts` sin gastar un token.
 */
export function verifyCompositionMatrix(
  cells: ReadonlyArray<CompositionCellRequest & { text: string }>,
  params: { discipline_code: DisciplineCode; zone_code: string; semilla?: string },
): CompositionCellResult[] {
  const out: CompositionCellResult[] = cells.map((c) => ({
    ...c,
    ...verifyCompositionText(c.text, c, params),
  }));
  marcarCasillasRepetidas(out, params.discipline_code, params.zone_code);
  return out;
}

/* ========================================================================== */
/* LA FORMA SUELTA, ANCLADA EN SUS PELDAÑOS                                   */
/* ========================================================================== */

/**
 * ── POR QUÉ EXISTE ESTE CAMINO ─────────────────────────────────────────────
 * *«Hay que hacer un generador bueno que haga cosas claras que no se tengan que
 * borrar… Los entrenos no son correctos, no siguen la estructura que tienen los
 * otros peldaños. Si te fijas, todo son series de 25 en lo generado por IA.»*
 * (él, 2026-08-21)
 *
 * Los dos caminos de arriba tienen la forma ATADA: `generateCellMatrix` se la
 * da hecha («NO CAMBIES LA FORMA») y `generateCompositionRecoveries` la propone
 * con dos partes como mucho. La forma se la pone `validShapes`, que enumera
 * `repeticiones × trozo` — y por eso salen los `24x25`.
 *
 * Medido sobre sus peldaños de natación Z6 contra las 21.419 casillas de la
 * rejilla (`docs/diseno/calidad-casillas.md`):
 *
 * |                        | sus peldaños        | las casillas |
 * |------------------------|---------------------|--------------|
 * | bloques encadenados    | **1,38** de media   | siempre 1    |
 * | piezas distintas       | **1,88** (68,8% >1) | 1,43, tope 2 |
 * | salidas distintas      | **1,16**            | **0**        |
 *
 * Aquí la forma se SUELTA. Pero «libre» no es «inventado»: el ancla son SUS
 * PELDAÑOS DE ESA MISMA CELDA (`lib/library/anclas-de-celda.ts`), no reglas
 * escritas por nadie. Y hay un ancla dura, contada: **dentro de una celda la
 * misma pieza lleva la misma salida el 81,3% de las veces**, con una cuota
 * media del 96,1% para la dominante. Eso es una TABLA, no un juicio del modelo.
 *
 * Lo innegociable no se mueve ni un milímetro: el VOLUMEN sigue siendo la
 * columna, el REPARTO sigue siendo la fila, y el piso de descanso y la ley dura
 * siguen rechazando. Lo que cambia es que dentro de esas coordenadas el modelo
 * puede componer como compone él.
 */
const LIBRE_SYSTEM = `Eres el entrenador. Escribes UNA CASILLA de una celda del catálogo: un entreno de la zona que se te diga, con un volumen exacto y un reparto exacto.

# LO INNEGOCIABLE (se verifica sobre tu texto y si falla, la casilla se tira)
- **El VOLUMEN en la zona**, exacto. Es lo que define la COLUMNA. Multiplica y comprueba: repeticiones × metros de cada parte, sumadas, tienen que dar el número que se te pide. Ni uno más ni uno menos.
- **El REPARTO**, que define la FILA: en cuántos trozos EFECTIVOS queda repartido el volumen. Se calcula como la suma de los cuadrados de todas las repeticiones dividida entre el cuadrado del volumen. Con N repeticiones iguales sale 1/N (\`10x100\` sobre 1000 m → 0,100); con una sola pieza continua sale 1. Se te da con cada casilla y admite un ±15%. **Dos formas con el mismo volumen y el mismo trozo más largo pueden ser de filas distintas**: \`3x100 + 12x25\` reparte 600 m en 9,6 trozos (0,104) y \`6x100\` en 6 (0,167).
- **La ZONA** que se te indica.
- **El PISO DE DESCANSO** real de la zona, cuando se te dé. Por debajo la serie no se sostiene EN la zona: no es más dura, es inejecutable.
- **Menos de 30 repeticiones** sumando todas las partes. Es un techo, no un objetivo: 9 repeticiones está perfecto y 30 no.
- **El tramo continuo más largo** que se te indique.

# LA FORMA ES TUYA — ésta es la diferencia con lo de antes
Puedes y DEBES componer como compones tú:
- **encadenar bloques** con su recuperación en medio: \`6x50Z6 C/1' R=150Z1 + 12x25Z6 C/30"\`;
- **repetir un bloque entero**: \`3x(100Z6 C/1'45 + 2x50Z6 C/1' + 4x25Z6 C/30")R=200Z1\`;
- **mezclar tamaños de pieza dentro de un bloque**, normalmente de más larga a más corta.

Se te da una forma PROPUESTA por la aritmética. **Es una propuesta, no una orden**: si ves una composición mejor con el mismo volumen y el mismo reparto, escríbela. La variedad es el objetivo, no un efecto colateral. Si te apartas de la propuesta, dilo en el rationale.

Lo que NO vale es salirse de la familia: cambiar el carácter del entreno, meter distancias que él no escribe en esta celda, o deshacer la progresión (las filas van hacia el esfuerzo más continuo, las columnas suben el volumen).

# NINGUNA CASILLA SE REPITE
Dos casillas con la misma forma y el mismo volumen son la MISMA casilla, y entonces la celda tiene menos peldaños de los que dice. Tampoco puede salir igual que un peldaño que él ya tiene escrito: ésos se te listan. Si dos casillas te salen iguales, la de la fila más continua lleva la pieza más larga.

# NOTACIÓN (exacta)
- Cada serie: \`6x50Z6 C/1'\` — repeticiones, "x", metros, zona PEGADA, y el descanso.
- Prefijo \`Nx\` SIEMPRE, también con una repetición: \`1x100Z6\`, nunca \`100Z6\` suelto al principio del texto.
- \`'\` son minutos y \`"\` segundos. \`C/1'45\` es una SALIDA (el ciclo: nado + descanso), \`r=15"\` es un recupero, \`R=200Z1\` es una recuperación nadada entre bloques.
- Bloques encadenados: se separan con \` + \`. Un bloque repetido: \`3x( … )R=200Z1\`.
- Zona pegada a la distancia: \`10x100Z3\`, no \`10x100 Z3\`.

Devuelve UNA entrada por casilla pedida, con su fila y su columna tal como se te dan, más un rationale en español de 2-3 frases sobre qué criterio has seguido.`;

const LibreOutputSchema = z.object({
  celdas: z.array(
    z.object({
      fila: z.number().int().min(1),
      columna: z.number().int().min(1),
      texto: z.string().min(1).max(400),
    }),
  ),
  rationale: z.string().max(800),
});

/** Una casilla que se le pide al modelo con la forma SUELTA. */
export interface CasillaLibreRequest {
  row: number;
  col: number;
  /** Volumen exacto de su COLUMNA, en la unidad de la celda. Innegociable. */
  volume: number;
  /** Reparto ETIQUETA de su FILA. Innegociable con ±15%. */
  targetContinuity: number;
  /**
   * La forma que propone la aritmética. **Propuesta, no orden**: viaja para que
   * el modelo tenga un punto de partida y para que las DESVIACIONES se puedan
   * nombrar («ha cambiado 24x25 por 3x100+12x25»). Nunca se exige.
   */
  parts: Array<{ reps: number; piece: number }>;
}

export interface CasillaLibreResult extends CasillaLibreRequest {
  text: string;
  /** Lo innegociable que ha fallado. Con una sola de éstas, la casilla no se escribe. */
  violaciones: string[];
  /** La forma difiere de la propuesta. NO rechaza: es la variedad que él pide. */
  desviaciones: string[];
  /** Información sobre un PARÁMETRO (hoy, el piso de descanso desmentido). */
  avisos: string[];
  /** En qué se aparta de lo que él escribe en esta celda. Se marca, no se veta. */
  familia: VeredictoDeFamilia | null;
  forma: FormaLeida | null;
  continuidadMedida: number | null;
}

export interface GeneracionLibre {
  cells: CasillaLibreResult[];
  rationale: string;
  faltantes: number;
  /** Tokens y coste de la llamada, para poder decir el precio de verdad. */
  uso: { entrada: number; salida: number; modelo: string };
}

/**
 * LAS CASILLAS QUE REPITEN UN PELDAÑO QUE ÉL YA TIENE.
 *
 * `casillasRepetidas` compara lo generado consigo mismo y ahí se queda: una
 * casilla nueva idéntica a un peldaño suyo pasaba limpia y se escribía como
 * peldaño 11 de la misma celda. Es un duplicado igual que los otros, solo que
 * contra el catálogo en vez de contra la tanda.
 *
 * Pura y separada a propósito: en el camino de escritura es una VIOLACIÓN
 * (escribir dos veces lo mismo alarga la espina sin añadir peldaño), pero en un
 * arnés de medición es justo lo contrario —el modelo ha clavado uno suyo—, y
 * quien decide qué significa es quien llama.
 */
export function casillasQueRepitenLasSuyas(
  cells: ReadonlyArray<{ row: number; col: number; text: string }>,
  suyas: readonly string[],
  discipline: DisciplineCode,
  zone: string,
): Array<{ row: number; col: number; firma: string; suyo: string }> {
  const deElla = new Map<string, string>();
  for (const texto of suyas) {
    const firma = firmaDeForma(texto, discipline, zone);
    if (firma !== null && !deElla.has(firma)) deElla.set(firma, texto.trim());
  }
  const out: Array<{ row: number; col: number; firma: string; suyo: string }> = [];
  for (const c of cells) {
    const firma = firmaDeForma(c.text, discipline, zone);
    if (firma === null) continue;
    const suyo = deElla.get(firma);
    if (suyo !== undefined) out.push({ row: c.row, col: c.col, firma, suyo });
  }
  return out;
}

export interface ParametrosLibres {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
  level_n: number;
  /** Las anclas de la celda, sacadas de SUS peldaños. Ver `anclasDeCelda`. */
  anclas: AnclasDeCelda;
  cells: CasillaLibreRequest[];
  /**
   * Ritmo de la zona (s/100 m). Sin él, las SALIDAS quedan con el piso SIN
   * comprobar y se dice en un aviso — nunca se aprueban por defecto.
   */
  ritmoZonaSegPor100?: number | null;
  /** Tramo continuo más largo de la celda, si se conoce. */
  maxPiece?: number | null;
  /**
   * CUÁNTAS SERIES ENGANCHADAS LLEVA CADA CASILLA — su reparto, no un número.
   *
   * Decisión suya, 2026-08-21: *«las que mete él en esa misma rejilla… Y es un
   * reparto, no una media: si copias 1,6 a todas las celdas no sale ninguna de
   * tres, y él las escribe el 14% de las veces.»*
   *
   * La primera versión de este mando era un entero (`bloquesPorCasilla`) y
   * estaba sin poner; el generador salía con **2,33 series de media contra su
   * 1,60** — pasándose de rico, no quedándose corto. Ahora se alimenta de sus
   * propios peldaños igual que la tabla pieza→salida, y el reparto se REPARTE
   * entre las casillas de la tanda (`frasesDelReparto`) en vez de enseñarse
   * como una estadística.
   *
   * Ausente = no se pide ninguna cantidad en concreto, y se dice en el prompt.
   * Nunca se inventa un número por defecto.
   */
  reparto?: RepartoDeSeries | null;
  /**
   * LAS FORMAS QUE ÉL YA HA RECHAZADO en esta coordenada.
   *
   * Decisión suya, 2026-08-21: *«el veto es de esa FORMA en toda la celda… si
   * rechaza `24x25`, no se la vuelves a proponer en ninguna columna de esa
   * coordenada. Es lo que evita que borre lo mismo dos veces.»*
   *
   * Van por DOS caminos y hacen falta los dos: se le dicen al modelo para que
   * no las escriba, y se COMPRUEBAN después sobre lo que devuelva. Solo lo
   * primero sería confiar; solo lo segundo, gastar tokens en casillas que ya se
   * sabe que se van a tirar.
   */
  vetadas?: readonly VetoDeForma[];
  methodologyCode?: string;
}

function promptLibre(p: ParametrosLibres): string {
  const u = p.anclas.unidad;
  const unidad = u === "m" ? "m" : "s";
  const listado = p.cells
    .map(
      (c) =>
        `- fila ${c.row}, columna ${c.col}: **volumen ${c.volume} ${unidad} exactos**, ` +
        `reparto ${c.targetContinuity.toFixed(4)} (±15%). ` +
        `Forma propuesta por la aritmética (puedes cambiarla): ${c.parts.map((x) => `${x.reps}x${x.piece}`).join(" + ")}`,
    )
    .join("\n");

  const anclas = anclasParaElPrompt(p.anclas, p.zone_code);

  let prompt = `## La celda
- Disciplina: ${p.discipline_code} · Zona: ${p.zone_code} · Objetivo: ${p.objective_code} · Nivel: N${p.level_n}
${lineaDelPiso(p.discipline_code, p.zone_code, p.anclas.formas.map((f) => f.texto))}`;

  if (typeof p.maxPiece === "number" && p.maxPiece > 0) {
    prompt += `- Tramo continuo más largo de esta celda: ${p.maxPiece} ${unidad}. Ni una pieza por encima.\n`;
  }
  // EL REPARTO DE SERIES ENGANCHADAS. Va como CUENTA repartida entre las
  // casillas de esta tanda, no como porcentaje: una tanda escribe la columna
  // entera de una vez, así que el reparto se puede garantizar en vez de
  // esperarlo. Enseñarle «el 14% llevan tres» a un modelo que escribe 9 casillas
  // es pedirle que redondee, y redondear una cola del 14% la borra.
  const reparto = p.reparto ? frasesDelReparto(p.reparto, p.cells.length) : "";
  if (reparto.length > 0) {
    prompt += `- **Series enganchadas.** ${reparto}\n`;
    // QUE CUENTE COMO CUENTA ÉL: cada grupo de trabajo de primer nivel es UNA
    // serie, haya recuperación en medio o no. Sin esta línea el modelo cuenta
    // `1x100 + 16x50` como una sola —es lo que parece— y entonces el reparto que
    // se le pide deja de significar lo que él entiende por él. Es doctrina suya,
    // preguntada con la notación delante: «son dos series».
    prompt +=
      `  Una SERIE ENGANCHADA es cada grupo de trabajo, **lo separe o no una recuperación**: ` +
      `\`1x100Z6 C/1'45 + 16x50Z6 C/1'\` son DOS series; ` +
      `\`6x50Z6 C/1' R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z6 C/1'\` son TRES; ` +
      `y \`3x(100Z6 C/1'45 + 2x50Z6 C/1' + 4x25Z6 C/30")R=200Z1\` es UNA, con tres piezas dentro.\n`;
  } else if (p.reparto && p.reparto.de === "ninguno") {
    prompt += `- Series enganchadas: ${p.reparto.procedencia}.\n`;
  }

  if (anclas.length > 0) {
    prompt += `\n${anclas}\n`;
  } else {
    // Sin anclas no se finge que las hay. Decirle al modelo «escribe como él»
    // sin enseñarle nada suyo es pedirle que se lo invente y llamarlo suyo.
    prompt += `\n## Sin peldaños suyos legibles en esta celda
No hay ni un peldaño suyo que se pueda leer aquí, así que **no hay tabla de salidas ni vocabulario de piezas de esta celda**. Escribe la forma más sobria que cumpla el volumen y el reparto, y dilo en el rationale: esta casilla no está anclada en nada suyo.\n`;
  }

  if (p.anclas.formas.length > 0) {
    prompt += `\n## Peldaños que él YA tiene en esta celda — ninguna casilla puede salir igual\n${p.anclas.formas
      .map((f) => `- \`${f.texto}\``)
      .join("\n")}\n`;
  }

  // LAS FORMAS RECHAZADAS. Se le enseña el TEXTO que él tenía delante, no la
  // firma: la firma es una clave interna que no ha escrito nadie, y pedirle al
  // modelo que evite `900|18x50|b1|r0` es pedirle que adivine.
  const vetadas = p.vetadas ?? [];
  if (vetadas.length > 0) {
    prompt +=
      `\n## Formas que él ha RECHAZADO en esta celda — no las vuelvas a proponer\n` +
      `Las tiró a mano. No valen en ninguna columna de esta celda, ni con otro descanso ni con otro volumen ` +
      `repartido igual.\n` +
      vetadas.map((v) => `- ${v.texto ? `\`${v.texto}\`` : `forma \`${v.firma}\``}`).join("\n") +
      `\n`;
  }

  prompt += `\n## Las casillas que hay que escribir\n${listado}\n\n## Tarea
Escribe cada casilla entera, con su descanso dentro. Devuelve fila y columna tal como se te dan. Antes de responder, **multiplica y comprueba el volumen de cada una**.`;
  return prompt;
}

/**
 * Verifica una casilla de forma SUELTA.
 *
 * Reutiliza `verifyCompositionText` a propósito y no una comprobación paralela:
 * lo innegociable es lo mismo aquí que en el camino de composiciones —volumen,
 * fila, piso, ley dura, notación— y tener dos versiones de esa lista es como
 * acaban divergiendo. Lo único que se añade encima es el veredicto de FAMILIA,
 * que no rechaza.
 */
export function verificarCasillaLibre(
  text: string,
  req: CasillaLibreRequest,
  params: Pick<ParametrosLibres, "discipline_code" | "zone_code" | "anclas" | "ritmoZonaSegPor100">,
): Omit<CasillaLibreResult, keyof CasillaLibreRequest | "text"> {
  const base = verifyCompositionText(text, req, {
    discipline_code: params.discipline_code,
    zone_code: params.zone_code,
    semilla: params.anclas.formas[0]?.texto,
    ritmoZonaSegPor100: params.ritmoZonaSegPor100,
  });
  const forma = leerForma(text, params.discipline_code, params.zone_code, params.ritmoZonaSegPor100);
  return {
    violaciones: base.violaciones,
    desviaciones: base.desviaciones,
    avisos: base.avisos,
    continuidadMedida: base.continuidadMedida,
    forma,
    familia: forma ? veredictoDeFamilia(forma, params.anclas) : null,
  };
}

/**
 * Verifica la tanda ENTERA: cada casilla contra su fila y su columna, las
 * casillas entre sí, y todas contra los peldaños que él ya tiene.
 *
 * Pura: se puede correr sobre textos ya escritos, sin modelo y sin base. Es lo
 * que permite medir una tanda dos veces con dos modelos distintos y comparar
 * sin volver a pagar.
 */
export function verificarTandaLibre(
  escritas: ReadonlyArray<CasillaLibreRequest & { text: string }>,
  params: ParametrosLibres,
): CasillaLibreResult[] {
  const out: CasillaLibreResult[] = escritas.map((c) => ({
    ...c,
    ...verificarCasillaLibre(c.text, c, params),
  }));
  const paraMarcar = out.map((c) => ({
    row: c.row,
    col: c.col,
    text: c.text,
    violaciones: c.violaciones,
  }));
  marcarCasillasRepetidas(paraMarcar, params.discipline_code, params.zone_code);
  // Y contra las suyas: una casilla nueva idéntica a un peldaño que ya tiene no
  // añade un peldaño, solo alarga la espina.
  for (const rep of casillasQueRepitenLasSuyas(
    paraMarcar,
    params.anclas.formas.map((f) => f.texto),
    params.discipline_code,
    params.zone_code,
  )) {
    const destino = out.find((c) => c.row === rep.row && c.col === rep.col);
    destino?.violaciones.push(`repite un peldaño que ya tienes: «${rep.suyo}»`);
  }
  // Y LO QUE ÉL RECHAZÓ NO VUELVE. Se comprueba aquí y no solo en el prompt:
  // decirle al modelo «no propongas esto» y no mirar si obedeció es la misma
  // avería que tenía el piso de descanso — se pedía en el prompt y después no
  // lo comprobaba nadie.
  for (const c of out) {
    const firma = firmaDeForma(c.text, params.discipline_code, params.zone_code);
    if (firma === null) continue;
    const veto = (params.vetadas ?? []).find((v) => v.firma === firma);
    if (veto) {
      c.violaciones.push(
        `esta forma la rechazaste${veto.texto ? ` cuando salió como «${veto.texto}»` : ""}: no vuelve a proponerse en esta celda`,
      );
    }
  }
  return out;
}

/**
 * PIDE LAS CASILLAS CON LA FORMA SUELTA.
 *
 * `opts.modelId` salta el registro central de modelo (`modelFor`). Ojo con eso:
 * `computeCost` devuelve 0 si el modelo no está en la tabla de precios, así que
 * un modelo fuera de tabla registraría el gasto a CERO sin avisar. Ya ha pasado
 * dos veces en esta casa. Por eso `uso` devuelve el modelo con el que se llamó:
 * quien mida el coste puede comprobar que es uno de los tarifados.
 */
/**
 * PRESUPUESTO de `generateCellMatrixLibre`, en ms.
 *
 * ── EL DEFECTO (medido, 2026-08-29) ─────────────────────────────────────────
 * Esta función se escribió el 2026-08-15 con SU PROPIO `AbortController` a
 * 300.000 ms (5 min) y SIN tope de reintentos — cuatro días después de que
 * `lib/ai/generate-object-guarded.ts` (2026-08-11) existiera precisamente para
 * esta clase de fallo: *«una llamada de natación se colgó '>7 min' antes de
 * que `generateSwimObject` tuviera timeout»*. El mismo síntoma, sin el mismo
 * arreglo. Con el SDK en su default (2 reintentos, backoff que respeta
 * `retry-after` hasta 60 s CADA UNO) un 429 transitorio puede apilar minutos de
 * espera muerta bajo el mismo `AbortController` — sin devolver error, solo
 * lento, que es EXACTAMENTE lo que se midió en `grow_cell_matrix` sobre el
 * bloque 511 (carrera·Z2·N10): más de 5 minutos, sin excepción.
 *
 * Perfilado `buildCellMatrixSkeleton`/`construirMatrizCelda` (el esqueleto
 * puramente aritmético, `lib/workouts/cell-matrix.ts` y
 * `lib/library/matriz-celda.ts`) sobre ese mismo bloque y sobre una muestra de
 * 28 celdas reales repartidas por todo el catálogo (natación/ciclismo/carrera,
 * de 60 a 20.300 unidades de volumen): el máximo medido fue 94,6 ms de principio
 * a fin, y la peor búsqueda de `mejorCompuesta` (bloque 7, carrera·Z3·N7,
 * 132.902 pares (p,q) explorados) tardó 15,1 ms. La aritmética no es —hoy— la
 * causa: la llamada al modelo sí lo es.
 *
 * ── EL ARREGLO ──────────────────────────────────────────────────────────────
 * Adoptar `generateObjectGuarded`, igual que ya hicieron `agent-router.ts`,
 * `bike/warmup-proposals.ts` y el resto de la casa: tope de UN reintento
 * (`DEFAULT_GUARDED_MAX_RETRIES`) y un presupuesto de 90 s — el mismo que
 * `bike/warmup-proposals.ts` usa para una tarea de forma comparable (varias
 * celdas de texto estructurado, no el schema grande de natación). Es 3,3×
 * menos que los 300 s de antes y deja margen de sobra sobre lo que tarda una
 * generación que SÍ termina bien: si el modelo no responde en 90 s, mejor un
 * error claro e inmediato («inténtalo otra vez») que un spinner mudo cinco
 * minutos.
 */
const CELL_MATRIX_LIBRE_TIMEOUT_MS = 90_000;

export async function generateCellMatrixLibre(
  supabase: Db,
  params: ParametrosLibres,
  opts: {
    timeoutMs?: number;
    modelId?: string;
    usageUserId?: string | null;
    usageMetadata?: Record<string, unknown> | null;
  } = {},
): Promise<GeneracionLibre> {
  const modelo = opts.modelId ? `openai/${opts.modelId}` : MODEL_KEY_FOR_TASK.workout_ladder;
  const { object, usage } = await generateObjectGuarded(
    {
      model: opts.modelId ? openai(opts.modelId) : modelFor("workout_ladder"),
      schema: LibreOutputSchema,
      system: LIBRE_SYSTEM,
      prompt: promptLibre(params),
    },
    { timeoutMs: opts.timeoutMs ?? CELL_MATRIX_LIBRE_TIMEOUT_MS },
  );

  await recordAiUsage({
    task: "workout_ladder",
    usage,
    model: opts.modelId ? `openai/${opts.modelId}` : undefined,
    supabase,
    userId: opts.usageUserId ?? undefined,
    metadata: opts.usageMetadata ?? undefined,
  });

  const porClave = new Map(object.celdas.map((c) => [`${c.fila}:${c.columna}`, c.texto.trim()]));
  const escritas: Array<CasillaLibreRequest & { text: string }> = [];
  let faltantes = 0;
  for (const req of params.cells) {
    const text = porClave.get(`${req.row}:${req.col}`);
    if (!text) {
      faltantes++;
      continue;
    }
    escritas.push({ ...req, text });
  }

  return {
    cells: verificarTandaLibre(escritas, params),
    rationale: object.rationale,
    faltantes,
    uso: {
      entrada: usage.inputTokens ?? 0,
      salida: usage.outputTokens ?? 0,
      modelo,
    },
  };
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
          ...verifyCell(
            text,
            shape,
            params.discipline_code,
            params.zone_code,
            row.targetContinuity,
            params.referencias,
          ),
        });
      });
    });

    // Mismo cierre que en el camino de composiciones: dos casillas iguales son
    // un fallo de la MATRIZ, invisible casilla a casilla.
    marcarCasillasRepetidas(cells, params.discipline_code, params.zone_code);

    return { cells, rationale: object.rationale, citations: rag.length, faltantes };
  } finally {
    clearTimeout(timer);
  }
}
