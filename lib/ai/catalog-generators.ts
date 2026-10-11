/**
 * Núcleo PURO de generación IA del catálogo (sin "use server", sin auth).
 *
 * Lo usan tanto las server actions (app/(app)/library/catalog-ai-actions.ts)
 * como el harness de eval (scripts/eval/library-generators.ts (archivo 2026-10-11-scripts-versionados)), para no duplicar
 * prompts/RAG y medir EXACTAMENTE lo que ve el coach.
 *
 * Recibe un cliente Supabase ya construido (server con cookies o service-role).
 */

import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import type { Database } from "@/lib/database.types";
import { searchKnowledge } from "@/lib/knowledge/search";
import { verificarColumna, type HallazgoColumna } from "@/lib/workouts/verificar-columna";
import { buildCitations, type Citation } from "@/lib/knowledge/citation";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { isValidStructure } from "@/lib/workouts/structure";

// Cliente Supabase aceptado (server con cookies o service-role).
type Db = SupabaseClient<Database>;

const objectiveName = (code: string) =>
  SCAFFOLD_OBJECTIVES.find((o) => o.code === code)?.name ?? code;

/**
 * Traduce el código de disciplina del catálogo (español) al código de deporte
 * de la base de conocimiento (inglés, ver knowledge_documents.sport_code). El
 * RAG aísla la doctrina por deporte: anclar la búsqueda al deporte de la
 * disciplina trae los chunks transversales (sport_code IS NULL) MÁS los
 * específicos de ese deporte, y NUNCA mezcla doctrina de otros deportes.
 * Devuelve undefined si la disciplina no mapea (búsqueda transversal).
 */
function sportCodeForDiscipline(disciplineCode: string): string | undefined {
  switch (disciplineCode) {
    case "natacion":
      return "swimming";
    case "ciclismo":
      return "cycling";
    case "carrera":
      return "running";
    default:
      return undefined;
  }
}

/* ========================================================================== */
/* Columna (escalado por nivel N1..N10)                                        */
/* ========================================================================== */

export interface ColumnParams {
  discipline_code: string;
  zone_code: string;
  objective_code: string;
  /** Notación del entreno MÁXIMO (N10). */
  max_text: string;
  /** Código de la metodología activa (ancla el RAG; sin valor = agnóstico). */
  methodologyCode?: string;
}

export interface ColumnProposal {
  levels: Array<{ level_n: number; text: string }>;
  rationale: string;
  examples_used: number;
  /** Citas verificables del RAG que respaldan la generación (Fuentes). */
  citations: Citation[];
  /**
   * Incumplimientos de la doctrina de escalado MEDIDOS sobre lo devuelto.
   *
   * `COLUMN_SYSTEM` le pide al modelo el escalonado, una mecánica por escalón,
   * la piscina y que no use el recupero como dial — y hasta el 2026-08-14 nadie
   * comprobaba nada de eso. La única columna que este generador produjo en
   * natación (Z3 · activar) violaba TRES de esas reglas a la vez y entró en el
   * catálogo. Ahora se mide y se devuelve: quien llame decide si rechaza,
   * reintenta o se lo enseña al entrenador, pero ya no puede no enterarse.
   *
   * Vacío = la columna cumple.
   */
  hallazgos: HallazgoColumna[];
}

const LevelProposalSchema = z.object({
  level_n: z.number().int().min(1).max(9),
  text: z.string().min(1).max(400),
});

const ColumnOutputSchema = z.object({
  levels: z.array(LevelProposalSchema),
  rationale: z.string().min(1),
});

interface ExampleColumn {
  zone: string;
  obj: string;
  sameObjective: boolean;
  levels: Array<{ n: number; text: string }>;
}

async function fetchExampleColumns(
  supabase: Db,
  disciplineCode: string,
  targetZone: string,
  targetObj: string,
): Promise<ExampleColumn[]> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select(
      "zones!inner(code), objectives!inner(code), athlete_levels!inner(n), disciplines!inner(code), workouts(description, variation_index)",
    )
    .eq("disciplines.code", disciplineCode);
  if (error || !data) return [];

  const byColumn = new Map<string, ExampleColumn>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const r of data as any[]) {
    const zone = (Array.isArray(r.zones) ? r.zones[0] : r.zones)?.code as string;
    const obj = (Array.isArray(r.objectives) ? r.objectives[0] : r.objectives)?.code as string;
    const n = (Array.isArray(r.athlete_levels) ? r.athlete_levels[0] : r.athlete_levels)?.n as number;
    const workouts = (
      Array.isArray(r.workouts) ? r.workouts : []
    ) as Array<{ variation_index: number | null; description: string | null }>;
    // Solo la ESPINA como ejemplo: una alternativa colgada (variation_index
    // NULL, migración 20260804193000) ordenaría primera con `?? 0` y se
    // haría pasar por el peldaño base del coach.
    const base = workouts
      .filter((w) => w.variation_index != null)
      .sort((a, b) => a.variation_index! - b.variation_index!)[0];
    const text = base?.description?.trim();
    if (!zone || !obj || !n || !text || text.length < 3) continue;
    if (zone === targetZone && obj === targetObj) continue;

    const key = `${zone}__${obj}`;
    if (!byColumn.has(key)) {
      byColumn.set(key, { zone, obj, sameObjective: obj === targetObj, levels: [] });
    }
    byColumn.get(key)!.levels.push({ n, text });
  }

  return Array.from(byColumn.values())
    .filter((c) => c.levels.length >= 6)
    .sort((a, b) => {
      if (a.sameObjective !== b.sameObjective) return a.sameObjective ? -1 : 1;
      return b.levels.length - a.levels.length;
    })
    .slice(0, 2)
    .map((c) => ({ ...c, levels: c.levels.sort((a, b) => a.n - b.n) }));
}

const COLUMN_SYSTEM = `Eres un entrenador de triatlón experto. Generas la columna de niveles N1..N10 de un entreno del catálogo, escalando un mismo entreno desde N10 (máximo) hasta N1 (principiante).

NOTACIÓN (formato abreviado del coach, respétalo EXACTAMENTE):
- "4x500Z4 r=1'" = 4 repeticiones de 500m en Z4, recupero 1 minuto.
- Repeticiones anidadas: "2x(3x200Z6 r=100Z1)R=200Z1".
- "'" = minutos, "\\"" = segundos, "c/45\\"" = salida cada 45s (natación), "PZ6" = potencia zona 6 (ciclismo).

REGLAS DE ESCALADO — DOCTRINA DEL ENTRENADOR.
(Reglas dictadas por el entrenador destinatario de la app y destiladas de dos años de su
histórico: docs/specs/importacion-historico-coach/metodologia-destilada.md. NO son heurística
nuestra: cumplirlas es obligatorio y prevalecen sobre cualquier otra consideración.)
- La ZONA se mantiene fija (la de la columna). NO cambies la zona.
- ESCALONADO, NUNCA CONTINUO. Los 10 niveles NO son 10 entrenos distintos: son unos POCOS
  escalones que se repiten. DOS o incluso TRES niveles consecutivos llevan EXACTAMENTE el
  mismo entreno, tal cual, sin cambiar una coma. El entreno solo cambia al saltar de escalón.
  Palabras del entrenador: "puede que dos niveles o tres juntos tengan el mismo entreno tal cual".
  Forma válida: N1=N2=N3 · N4=N5 · N6=N7=N8 · N9 (N10 lo da el coach).
  PROHIBIDO devolver una rampa suave con un valor distinto en cada uno de los nueve niveles.
- DOS MECÁNICAS, y SOLO dos, para bajar un escalón. Elige UNA por escalón:
  (a) QUITAR una serie/repetición entera: "10x400Z4" → "9x400Z4" → "8x400Z4".
  (b) BAJAR LOS METROS de las series en proporción: "10x400Z4" → "10x300Z4".
  No inventes una tercera. No uses el recupero como dial de escalado, no cambies la zona,
  no cambies el material ni el estilo.
- LA PISCINA MANDA (natación, restricción DURA y no negociable): toda distancia debe ser
  múltiplo de 25 m — la longitud real de la piscina — y de 50 m si el entreno ya va de 50 en 50.
  NO EXISTE un "4x180". Por eso la mecánica (b) NO conserva la proporción exacta: se
  REDONDEA al múltiplo válido. El 75% de "10x400" es "10x300" (cuadra); el 75% de "10x250"
  sería 187,5 → baja a "10x200" o "10x175", JAMÁS "10x187". Antes una proporción aproximada
  que una distancia que no se puede nadar.
- SALTOS FINOS SOLO EN ALTA INTENSIDAD. Bajar solo 25 o 75 m es un escalón real únicamente en
  series CORTAS por encima de Z4: "8x50Z6" → "8x25Z6" sí es un escalón. En series largas o
  suaves ("10x400Z2") quitar 25 m es ruido, no un escalón: ahí se quita una repetición entera
  (mecánica (a)).
- El recupero suele atarse a la longitud de la rep; en natación el send-off puede apretarse arriba, pero NUNCA por debajo del piso ejecutable de su zona (docs/metodologias/umbral-natacion-z4.md §5 — p.ej. Z3 no baja de 10" de descanso real, sea cual sea la salida "c/" que lo produzca). Un send-off que deje descanso negativo o cero en los niveles altos es SIEMPRE un error de escalado, nunca "el escalón más difícil" — prescribe el descanso primero y DERIVA la salida de él, no al revés. NO asumas "el principiante descansa más": imita los ejemplos.

HEURÍSTICA DE INGENIERÍA (nuestra, NO confirmada por el entrenador — cede ante lo anterior):
- N1 ≈ 30-40% del volumen de N10, como orden de magnitud. Monotónico en VOLUMEN: cada nivel
  ≥ el anterior (la igualdad es lo normal: es lo que produce el escalonado).
- FRACCIONACIÓN por nivel: los niveles BAJOS pueden ser MÁS fraccionados que N10 — reps MÁS
  CORTAS, no solo menos repeticiones. Es la mecánica (b) del entrenador llevada a su extremo:
  si N10 es "16x1000Z4", un N1-N3 puede ser "8x500Z4" o "10x400Z4". Mira los ejemplos del
  coach: si en niveles bajos usa reps más cortas, IMÍTALO.

PROHIBICIONES (clave — el coach es la referencia de oro):
- La fragmentación va en UNA sola dirección: al BAJAR de nivel, reps IGUALES o MÁS CORTAS (nunca más largas). PROHIBIDO colapsar a un bloque continuo en niveles bajos ("1x4000Z4" para un N1). Corolario directo de las dos mecánicas: ninguna de las dos FUSIONA repeticiones, así que fundirlas queda fuera de la doctrina. La fusión a reps largas/continuas es cosa de la ESCALERA de peldaños, NO de la columna de niveles.
- CONSERVA el estilo de notación y de recuperos del coach (r=/R=, c/…, PZ, "cuesta 5-7%", "en llano"). Al PARTIR una rep en niveles bajos, ata el recupero a la nueva longitud como haría el coach.
- Al fraccionar, usa reps MÁS CORTAS del MISMO tipo (parte 1000 en 500 o 250); NO metas distancias arbitrarias ajenas al patrón (si el coach usa 1000, no introduzcas 1500).
- El texto de cada nivel N1..N9 debe incluir ÚNICAMENTE el bloque principal ("bloque principal"). Excluye estrictamente calentamientos (warm-ups), vueltas a la calma (cool-downs) o series auxiliares para evitar confundir la lógica de escalado de la progresión.
- Devuelve N1..N9 (N10 ya lo da el coach). Rationale en español.`;

function buildColumnPrompt(
  p: ColumnParams,
  examples: ExampleColumn[],
  ragResults: Array<{ heading: string | null; content: string }>,
): string {
  const examplesSection =
    examples.length === 0
      ? "(sin columnas de ejemplo)"
      : examples
          .map(
            (c, i) =>
              `### Ejemplo ${i + 1} — ${p.discipline_code} ${c.zone} ${c.obj}${c.sameObjective ? " (mismo objetivo)" : ""}\n` +
              c.levels.map((l) => `N${l.n}: ${l.text}`).join("\n"),
          )
          .join("\n\n");

  let prompt = `## Columna objetivo
- Disciplina: ${p.discipline_code} · Zona: ${p.zone_code} (NO la cambies) · Objetivo: ${objectiveName(p.objective_code)}

## Entreno MÁXIMO (N10), del coach
${p.max_text}

## Ejemplos de columnas reales del coach (imita su forma de escalar)
${examplesSection}
`;

  if (ragResults && ragResults.length > 0) {
    const context = ragResults.map(r => (r.heading ? `### ${r.heading}\n` : '') + r.content).join('\n\n');
    prompt += `\n=== CONOCIMIENTO METODOLÓGICO DE REFERENCIA ===\n${context}\n`;
  }

  prompt += `\n## Tarea
Genera N1..N9 escalando N10 hacia abajo (zona ${p.zone_code} fija) + un rationale de 1-2 frases.`;

  return prompt;
}

// TODO(Fase 0, item 4 pendiente): `opts.modelId` es un string suelto que
// consumen los scripts de eval (scripts/eval/library-generators.ts (archivo 2026-10-11-scripts-versionados),
// scripts/eval/dump-generations.ts (archivo 2026-10-11-scripts-versionados)) con modelos arbitrarios (p.ej. env var
// LADDER_MODEL). Formalizarlo como `modelFor(task, { override })` tipado
// contra `ModelId` (lib/ai/model-config.ts) requiere tocar esos scripts de
// eval también; se deja fuera de esta refactor para no ampliar el alcance.
export async function generateColumnProposal(
  supabase: Db,
  params: ColumnParams,
  opts: { timeoutMs?: number; modelId?: string } = {},
): Promise<ColumnProposal> {
  const examples = await fetchExampleColumns(
    supabase,
    params.discipline_code,
    params.zone_code,
    params.objective_code,
  );

  const ragResults = await searchKnowledge(
    "escalado de niveles " + params.discipline_code + " " + params.zone_code,
    {
      matchCount: 3,
      sport: sportCodeForDiscipline(params.discipline_code),
      methodology: params.methodologyCode,
    }
  );
  const citations = buildCitations(ragResults);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 30_000);
  try {
    const { object, usage } = await generateObject({
      model: opts.modelId ? openai(opts.modelId) : modelFor("workout_variation"),
      schema: ColumnOutputSchema,
      system: COLUMN_SYSTEM,
      prompt: buildColumnPrompt(params, examples, ragResults),
      abortSignal: controller.signal,
    });

    await recordAiUsage({
      task: "workout_variation",
      usage,
      // Solo si el call site forzó modelo (A/B de eval); si no, lo deriva la task.
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
    });

    const seen = new Set<number>();
    const levels: Array<{ level_n: number; text: string }> = [];
    for (const l of object.levels) {
      if (l.level_n < 1 || l.level_n > 9 || seen.has(l.level_n)) continue;
      seen.add(l.level_n);
      levels.push({ level_n: l.level_n, text: l.text.trim() });
    }
    levels.sort((a, b) => a.level_n - b.level_n);

    // VERIFICACIÓN. El N10 del coach entra en la comprobación: el escalón de N9
    // a N10 es un escalón como los demás, y sin él no se puede ver si la
    // columna generada encaja con lo que él escribió arriba.
    const { hallazgos } = verificarColumna(
      [...levels, { level_n: 10, text: params.max_text }],
      {
        discipline_code: params.discipline_code as DisciplineCode,
        zone_code: params.zone_code,
      },
    );

    return {
      levels,
      rationale: object.rationale,
      examples_used: examples.length,
      citations,
      hallazgos,
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ========================================================================== */
/* Escalera (peldaños fraccionado→continuo dentro de una celda)                */
/* ========================================================================== */

export interface LadderParams {
  discipline_code: string;
  zone_code: string;
  objective_code: string;
  level_n: number;
  /** Entreno de referencia (volumen objetivo en zona). */
  target_text: string;
  count?: number;
  /** Código de la metodología activa (ancla el RAG; sin valor = agnóstico). */
  methodologyCode?: string;
}

export interface LadderProposal {
  peldanos: Array<{ peldano: number; text: string }>;
  rationale: string;
  examples_used: number;
  /** Citas verificables del RAG que respaldan la generación (Fuentes). */
  citations: Citation[];
}

const LadderStepSchema = z.object({
  peldano: z.number().int().min(1).max(12),
  text: z.string().min(1).max(400),
});

function getWorkoutLoad(text: string, discipline: DisciplineCode): number | null {
  const r = parseWorkoutDescription(text, discipline);
  if (!r.structure || !isValidStructure(r.structure)) return null;
  const s = summarizeWorkload(r.structure);
  if (s.total_distance_m > 0) return s.total_distance_m;
  if (s.total_duration_s > 0) return s.total_duration_s;
  return null;
}

interface WorkoutMetrics {
  totalReps: number;
  maxIntervalSize: number;
}

function getWorkoutMetrics(text: string, discipline: DisciplineCode): WorkoutMetrics | null {
  const r = parseWorkoutDescription(text, discipline);
  if (!r.structure || !isValidStructure(r.structure)) return null;
  
  const s = summarizeWorkload(r.structure);
  const totalReps = s.total_reps;
  
  let maxIntervalSize = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const visit = (steps: any[]) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) {
        visit(step.children);
      } else if (step.type === "interval") {
        const size = step.distance_m ?? step.duration_s ?? 0;
        if (size > maxIntervalSize) maxIntervalSize = size;
      }
    }
  };
  visit(r.structure.steps);
  
  return { totalReps, maxIntervalSize };
}

const LADDER_SYSTEM = `Eres un entrenador de triatlón experto y riguroso. Generas la ESCALERA de peldaños (de 1 a N) de una celda del catálogo: varias versiones del MISMO trabajo (mismo volumen total en la misma zona) ordenadas estrictamente por dificultad y fragmentación decreciente.

REGLA DE ORO 1: VOLUMEN MATEMÁTICAMENTE IDÉNTICO
- El volumen total en la zona de esfuerzo principal de CADA peldaño debe ser MATEMÁTICAMENTE IDÉNTICO al del entreno de referencia.
- Si el entreno de referencia es "20x100Z4" (volumen total = 20 * 100 = 2000 metros):
  * TODOS los peldaños deben sumar EXACTAMENTE 2000 metros (ej. 20x100=2000, 10x200=2000, 5x400=2000, 4x500=2000, 2x1000=2000, 1x2000=2000).
  * Está ESTRICTAMENTE PROHIBIDO que un peldaño tenga un volumen total diferente (por ejemplo, nada de "12x100Z4" [1200m] ni "12x200Z4" [2400m]).
  * Si el entreno de referencia es por TIEMPO (ej. "8x3'Z4" = 24 minutos en total), todos los peldaños deben sumar exactamente 24 minutos (ej. 8x3'=24, 6x4'=24, 4x6'=24, 2x12'=24, 1x24'=24).
  * Realiza la multiplicación mentalmente para CADA peldaño y valida que dé EXACTAMENTE la misma cifra que el entreno de referencia.

REGLA DE ORO 2: PROGRESIÓN ESTRICTAMENTE MONÓTONA Y GRADUAL
- Peldaño 1 es el MÁS fraccionado/fácil (mayor número de repeticiones, menor distancia/duración por repetición, mayor descanso).
- Peldaño N es el MÁS continuo/difícil (bloque único continuo, o el menor número de repeticiones más largas posible, menor descanso).
- Conforme sube el número de Peldaño (de 1 a N):
  * La distancia o duración de cada repetición individual DEBE SER MONÓTONAMENTE NO DECRECIENTE (debe aumentar o mantenerse igual, NUNCA disminuir). Ej. 100m -> 200m -> 400m -> 500m -> 1000m -> 2000m.
  * El número de repeticiones DEBE SER MONÓTONAMENTE NO CRECIENTE (debe disminuir o mantenerse igual, NUNCA aumentar). Ej. 20 -> 10 -> 5 -> 4 -> 2 -> 1.
  * Está terminantemente prohibido romper este orden. Por ejemplo, si el Peldaño 4 es "4x500Z4", el Peldaño 5 no puede ser "12x100Z4" (rompe volumen y progresión), ni "10x200Z4" (las repeticiones disminuyen de longitud en lugar de aumentar).
  * Si dos peldaños consecutivos tienen la misma estructura de series/repeticiones, la dificultad del peldaño posterior debe incrementarse reduciendo el descanso (ej. Peldaño 3: "10x200Z4 r=45\"" -> Peldaño 4: "10x200Z4 r=30\"").
  * PISO DURO del descanso: NUNCA lo bajes por debajo de lo mínimo ejecutable EN esa zona/sistema energético (en natación, docs/metodologias/umbral-natacion-z4.md §5 — p.ej. Z3 no baja de 10" reales, Z4 no baja de ~10-15" según la distancia de la repe). Si seguir reduciendo el descanso lo dejaría en cero, negativo, o por debajo de ese piso, NO lo hagas: sube la dificultad del siguiente peldaño por la OTRA mecánica (menos repeticiones, más continuidad) en su lugar. Un descanso por debajo del piso de su zona no es "el peldaño más difícil": es una serie INEJECUTABLE (el nadador/corredor/ciclista no puede sostenerse EN esa zona con ese descanso).

REGLAS ADICIONALES DE ESTILO:
- La ZONA se mantiene fija (la zona del entreno de referencia). NO cambies la zona.
- Conserva la notación del coach: "4x500Z4 r=1'", repeticiones anidadas "2x(3x200Z6 r=100Z1)R=200Z1", "'"=minutos, "\\""=segundos, natación "c/45\\"" (send-off), ciclismo "PZ6" o "cuesta 5-7%".
- Distingue r= (recupero intra-rep) de R= (recupero de serie).
- El texto de cada peldaño debe incluir ÚNICAMENTE el bloque principal ("bloque principal"), excluyendo estrictamente calentamientos, vueltas a la calma o series auxiliares.
- Devuelve un rationale descriptivo en español que explique brevemente la estrategia de progresión adoptada.`;

interface ExampleLadder {
  obj: string;
  sameObjective: boolean;
  steps: Array<{ idx: number; text: string }>;
}

async function fetchExampleLadders(
  supabase: Db,
  disciplineCode: string,
  targetObj: string,
): Promise<ExampleLadder[]> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select(
      "objectives!inner(code), disciplines!inner(code), workouts(description, variation_index)",
    )
    .eq("disciplines.code", disciplineCode);
  if (error || !data) return [];

  const ladders: ExampleLadder[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const r of data as any[]) {
    const obj = (Array.isArray(r.objectives) ? r.objectives[0] : r.objectives)?.code as string;
    const workouts = (
      Array.isArray(r.workouts) ? r.workouts : []
    ) as Array<{ variation_index: number | null; description: string | null }>;
    // Escaleras de ejemplo = la ESPINA (las colgadas no tienen peldaño y
    // romperían el orden del few-shot con un idx nulo).
    const steps = workouts
      .map((w) => ({ idx: w.variation_index, text: w.description?.trim() }))
      .filter((s): s is { idx: number; text: string } => s.idx != null && !!s.text && s.text.length >= 3)
      .sort((a, b) => a.idx - b.idx);
    if (!obj || steps.length < 6) continue;
    ladders.push({ obj, sameObjective: obj === targetObj, steps });
  }

  return ladders
    .sort((a, b) => {
      if (a.sameObjective !== b.sameObjective) return a.sameObjective ? -1 : 1;
      return b.steps.length - a.steps.length;
    })
    .slice(0, 2);
}

function buildLadderPrompt(
  p: LadderParams,
  count: number,
  examples: ExampleLadder[],
  ragResults: Array<{ heading: string | null; content: string }>,
): string {
  const discipline = p.discipline_code as DisciplineCode;
  const targetLoad = getWorkoutLoad(p.target_text, discipline);
  
  let targetLoadText = "";
  if (targetLoad !== null) {
    const unit = discipline === "natacion" || discipline === "carrera" ? "metros" : "segundos (tiempo total)";
    if (discipline === "ciclismo") {
      targetLoadText = `${targetLoad} segundos (${targetLoad / 60} minutos)`;
    } else {
      targetLoadText = `${targetLoad} ${unit}`;
    }
  } else {
    targetLoadText = "No determinado (asegúrate de que todos los peldaños tengan el mismo volumen que el entreno de referencia)";
  }

  const examplesSection =
    examples.length === 0
      ? "(sin escaleras de ejemplo)"
      : examples
          .map(
            (l, i) =>
              `### Ejemplo escalera ${i + 1} — ${p.discipline_code} ${l.obj}${l.sameObjective ? " (mismo objetivo)" : ""}\n` +
              l.steps.map((s) => `Peldaño ${s.idx}: ${s.text}`).join("\n"),
          )
          .join("\n\n");

  let prompt = `## Celda objetivo
- Disciplina: ${p.discipline_code} · Zona: ${p.zone_code} (fija) · Objetivo: ${objectiveName(p.objective_code)} · Nivel: N${p.level_n}

## Entreno de referencia (volumen objetivo en zona)
- Texto: ${p.target_text}
- Volumen total calculado: ${targetLoadText}

## Ejemplos de escaleras reales del coach (imita su estilo)
${examplesSection}
`;

  if (ragResults && ragResults.length > 0) {
    const context = ragResults.map(r => (r.heading ? `### ${r.heading}\n` : '') + r.content).join('\n\n');
    prompt += `\n=== CONOCIMIENTO METODOLÓGICO DE REFERENCIA ===\n${context}\n`;
  }

  prompt += `\n## Tarea
Genera ${count} peldaños (1 = más fraccionado, ${count} = continuo) con el MISMO volumen en zona ${p.zone_code} + un rationale de 1-2 frases.
Recuerda: El volumen total de cada peldaño debe calcularse multiplicando repeticiones por distancia/duración y debe coincidir EXACTAMENTE con el Volumen total calculado (${targetLoadText}). Está prohibido generar volúmenes incorrectos.`;

  return prompt;
}

// TODO(Fase 0, item 4 pendiente): ver nota en generateColumnProposal arriba;
// mismo `opts.modelId` suelto, mismos consumidores en scripts/eval/.
export async function generateLadderProposal(
  supabase: Db,
  params: LadderParams,
  opts: {
    timeoutMs?: number;
    modelId?: string;
    /**
     * Usuario al que imputar el gasto. SOLO lo necesitan los harnesses de
     * `scripts/eval/`: `recordAiUsage` resuelve el usuario del contexto de
     * request y, si no lo encuentra, se rinde en silencio — así que TODA
     * generación lanzada desde un script quedaba SIN registrar y su coste
     * salía invisible. Verificado el 2026-08-14: `ai_usage` tenía 39 filas de
     * por vida (solo chat y voz) pese a existir baterías de eval que llaman a
     * estos generadores. En un request de Next no hace falta pasarlo.
     */
    usageUserId?: string | null;
    /** Metadatos de imputación mezclados en `ai_usage.metadata` (p.ej. `{ run_id }`). */
    usageMetadata?: Record<string, unknown> | null;
  } = {},
): Promise<LadderProposal> {
  const count = params.count ?? 10;
  const examples = await fetchExampleLadders(supabase, params.discipline_code, params.objective_code);

  const ragResults = await searchKnowledge(
    "escalera de peldaños progresion " + params.discipline_code + " " + params.zone_code,
    {
      matchCount: 3,
      sport: sportCodeForDiscipline(params.discipline_code),
      methodology: params.methodologyCode,
    }
  );
  const citations = buildCitations(ragResults);

  const discipline = params.discipline_code as DisciplineCode;
  const targetLoad = getWorkoutLoad(params.target_text, discipline);

  // Define structured validation schema with refinements to enforce exact volume and strict progression
  const DynamicLadderOutputSchema = z.object({
    peldanos: z.array(LadderStepSchema),
    rationale: z.string().min(1),
  }).superRefine((data, ctx) => {
    const parsedSteps: Array<{ peldano: number; load: number; reps: number; maxIntervalSize: number }> = [];
    
    for (let i = 0; i < data.peldanos.length; i++) {
      const p = data.peldanos[i];
      const r = parseWorkoutDescription(p.text, discipline);
      if (r.status !== "parsed" || !r.structure || !isValidStructure(r.structure)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["peldanos", i, "text"],
          message: `El entreno "${p.text}" no se pudo parsear correctamente. Asegúrate de usar la notación exacta (ej. 20x100Z4 r=1').`,
        });
        continue;
      }
      
      const load = getWorkoutLoad(p.text, discipline);
      if (load === null || load <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["peldanos", i, "text"],
          message: `El entreno "${p.text}" no tiene un volumen medible.`,
        });
        continue;
      }

      if (targetLoad !== null && Math.abs(load - targetLoad) > 0.01) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["peldanos", i, "text"],
          message: `El volumen total de este peldaño (${load}) no coincide matemáticamente con el objetivo (${targetLoad}).`,
        });
      }
      
      const metrics = getWorkoutMetrics(p.text, discipline);
      if (metrics) {
        parsedSteps.push({
          peldano: p.peldano,
          load,
          reps: metrics.totalReps,
          maxIntervalSize: metrics.maxIntervalSize,
        });
      }
    }

    if (targetLoad === null && parsedSteps.length > 1) {
      const firstLoad = parsedSteps[0].load;
      for (let i = 1; i < parsedSteps.length; i++) {
        if (Math.abs(parsedSteps[i].load - firstLoad) > 0.01) {
          const origIndex = data.peldanos.findIndex(p => p.peldano === parsedSteps[i].peldano);
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["peldanos", origIndex, "text"],
            message: `El volumen de este peldaño (${parsedSteps[i].load}) no coincide con el del primer peldaño (${firstLoad}).`,
          });
        }
      }
    }

    const sortedSteps = [...parsedSteps].sort((a, b) => a.peldano - b.peldano);

    for (let i = 1; i < sortedSteps.length; i++) {
      const prev = sortedSteps[i - 1];
      const curr = sortedSteps[i];

      if (curr.reps > prev.reps) {
        const origIndex = data.peldanos.findIndex(p => p.peldano === curr.peldano);
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["peldanos", origIndex, "text"],
          message: `Progresión rota: el número de repeticiones aumentó de ${prev.reps} a ${curr.reps} en el peldaño ${curr.peldano}. Debe disminuir o mantenerse.`,
        });
      }

      if (curr.maxIntervalSize < prev.maxIntervalSize) {
        const origIndex = data.peldanos.findIndex(p => p.peldano === curr.peldano);
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["peldanos", origIndex, "text"],
          message: `Progresión rota: el tamaño de la repetición disminuyó de ${prev.maxIntervalSize} a ${curr.maxIntervalSize} en el peldaño ${curr.peldano}. Debe aumentar o mantenerse.`,
        });
      }
    }
  });

  const controller = new AbortController();
  // gpt-5 (razonamiento) es lento → timeout amplio por defecto para la escalera.
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90_000);
  try {
    const { object, usage } = await generateObject({
      model: opts.modelId ? openai(opts.modelId) : modelFor("workout_ladder"),
      schema: DynamicLadderOutputSchema,
      system: LADDER_SYSTEM,
      prompt: buildLadderPrompt(params, count, examples, ragResults),
      abortSignal: controller.signal,
    });

    await recordAiUsage({
      task: "workout_ladder",
      usage,
      // Solo si el call site forzó modelo (A/B de eval); si no, lo deriva la task.
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });

    const seen = new Set<number>();
    const peldanos: Array<{ peldano: number; text: string }> = [];
    for (const p of object.peldanos) {
      if (p.peldano < 1 || p.peldano > count || seen.has(p.peldano)) continue;
      seen.add(p.peldano);
      peldanos.push({ peldano: p.peldano, text: p.text.trim() });
    }
    peldanos.sort((a, b) => a.peldano - b.peldano);
    return { peldanos, rationale: object.rationale, examples_used: examples.length, citations };
  } finally {
    clearTimeout(timer);
  }
}
