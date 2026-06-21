/**
 * Núcleo PURO de generación IA del catálogo (sin "use server", sin auth).
 *
 * Lo usan tanto las server actions (app/(app)/library/catalog-ai-actions.ts)
 * como el harness de eval (scripts/eval/library-generators.ts), para no duplicar
 * prompts/RAG y medir EXACTAMENTE lo que ve el coach.
 *
 * Recibe un cliente Supabase ya construido (server con cookies o service-role).
 */

import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { modelFor } from "@/lib/ai/model-config";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import type { Database } from "@/lib/database.types";

// Cliente Supabase aceptado (server con cookies o service-role).
type Db = SupabaseClient<Database>;

const objectiveName = (code: string) =>
  SCAFFOLD_OBJECTIVES.find((o) => o.code === code)?.name ?? code;

/* ========================================================================== */
/* Columna (escalado por nivel N1..N10)                                        */
/* ========================================================================== */

export interface ColumnParams {
  discipline_code: string;
  zone_code: string;
  objective_code: string;
  /** Notación del entreno MÁXIMO (N10). */
  max_text: string;
}

export interface ColumnProposal {
  levels: Array<{ level_n: number; text: string }>;
  rationale: string;
  examples_used: number;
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
    ) as Array<{ variation_index: number; description: string | null }>;
    const base = [...workouts].sort((a, b) => (a.variation_index ?? 0) - (b.variation_index ?? 0))[0];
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

REGLAS DE ESCALADO (deducidas del estilo real del coach):
- La ZONA se mantiene fija (la de la columna). NO cambies la zona.
- Escala VARIAS dimensiones a la vez: nº de repeticiones, distancia/duración por rep, y el recupero.
- El recupero suele atarse a la longitud de la rep; en natación el send-off puede apretarse arriba. NO asumas "el principiante descansa más": imita los ejemplos.
- Escalado ESCALONADO y a menudo por PARES de nivel (N1=N2, N3=N4). Incrementos PEQUEÑOS entre escalones (p.ej. +1 repetición, o +1 escalón de distancia), nunca saltos bruscos.
- N1 ≈ 30-40% del volumen de N10. Monotónico: cada nivel ≥ el anterior.

PROHIBICIONES (clave — el coach es la referencia de oro):
- NO fusiones repeticiones ni cambies la ESTRUCTURA del patrón de N10. Si N10 es "10x400Z4", los niveles inferiores son "Nx400Z4" (cambia N), NO "1x4000Z4" ni otra forma.
- CONSERVA EXACTAMENTE la notación y los recuperos del coach tal como aparecen (r=/R=, c/…, PZ, "cuesta 5-7%", "en llano"). No los cambies, reordenes ni omitas.
- NO introduzcas distancias, duraciones ni zonas que no estén en el patrón del coach (si usa reps de 1000m, no metas de 1500m).
- Devuelve N1..N9 (N10 ya lo da el coach). Rationale en español.`;

function buildColumnPrompt(p: ColumnParams, examples: ExampleColumn[]): string {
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
  return `## Columna objetivo
- Disciplina: ${p.discipline_code} · Zona: ${p.zone_code} (NO la cambies) · Objetivo: ${objectiveName(p.objective_code)}

## Entreno MÁXIMO (N10), del coach
${p.max_text}

## Ejemplos de columnas reales del coach (imita su forma de escalar)
${examplesSection}

## Tarea
Genera N1..N9 escalando N10 hacia abajo (zona ${p.zone_code} fija) + un rationale de 1-2 frases.`;
}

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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 30_000);
  try {
    const { object } = await generateObject({
      model: opts.modelId ? openai(opts.modelId) : modelFor("workout_variation"),
      schema: ColumnOutputSchema,
      system: COLUMN_SYSTEM,
      prompt: buildColumnPrompt(params, examples),
      abortSignal: controller.signal,
    });
    const seen = new Set<number>();
    const levels: Array<{ level_n: number; text: string }> = [];
    for (const l of object.levels) {
      if (l.level_n < 1 || l.level_n > 9 || seen.has(l.level_n)) continue;
      seen.add(l.level_n);
      levels.push({ level_n: l.level_n, text: l.text.trim() });
    }
    levels.sort((a, b) => a.level_n - b.level_n);
    return { levels, rationale: object.rationale, examples_used: examples.length };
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
}

export interface LadderProposal {
  peldanos: Array<{ peldano: number; text: string }>;
  rationale: string;
  examples_used: number;
}

const LadderStepSchema = z.object({
  peldano: z.number().int().min(1).max(12),
  text: z.string().min(1).max(400),
});

const LadderOutputSchema = z.object({
  peldanos: z.array(LadderStepSchema),
  rationale: z.string().min(1),
});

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
    ) as Array<{ variation_index: number; description: string | null }>;
    const steps = workouts
      .map((w) => ({ idx: w.variation_index, text: w.description?.trim() }))
      .filter((s): s is { idx: number; text: string } => !!s.text && s.text.length >= 3)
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

const LADDER_SYSTEM = `Eres un entrenador de triatlón experto. Generas la ESCALERA de peldaños de una celda del catálogo: varias versiones del MISMO trabajo (mismo volumen total en la misma zona) ordenadas por dificultad.

CONCEPTO DE PELDAÑO:
- Peldaño 1 = el MÁS fraccionado / fácil (muchas reps cortas, más recupero).
- Peldaño N = el MÁS continuo / difícil (pocas reps largas o un bloque continuo, menos recupero).
- TODOS mantienen aproximadamente el MISMO volumen total en zona (cambia la fragmentación/recupero, NO el volumen).
- La ZONA es fija. NO la cambies.

ESTRATEGIA — IMITA LA EVOLUCIÓN DE LOS EJEMPLOS REALES (no asumas una sola):
- Mira CÓMO progresan los ejemplos reales del coach del peldaño 1 al N y REPLICA esa misma forma de endurecer. Puede ser una mezcla de:
  · CONSOLIDAR: menos repeticiones más largas, hasta un bloque continuo (p.ej. 16x1000 → 4x4000 → 3x5000 → 16000). ESTO ESTÁ PERMITIDO y suele ser lo correcto.
  · REDUCIR EL RECUPERO manteniendo las repeticiones (p.ej. 10x2' r=2' → r=30").
  · VARIAR la estructura interna (combinaciones de distancias/series), como hacen los ejemplos.
- Elige la(s) estrategia(s) que muestren los ejemplos de ese objetivo/zona. NO te limites a "recortar el recupero" si los ejemplos consolidan.

REGLAS (el coach es la referencia de oro):
- Mantén el MISMO volumen total en zona en TODOS los peldaños (lo que cambia es la fragmentación/recupero/forma, NO el volumen). No aumentes el volumen de un peldaño a otro.
- La transición fraccionado → continuo es GRADUAL; el continuo (si lo hay) va en los últimos peldaños, como en los ejemplos.
- CONSERVA la notación del coach y distingue recupero intra-rep (r=) de recupero de serie (R=). No inventes recuperos absurdos (p.ej. 16x1000 con r=15" es inejecutable: si reduces tanto el recupero, consolida en reps más largas en su lugar).
- Si dos peldaños del coach son iguales, mantenlos iguales (respeta la simetría).

NOTACIÓN (respétala): "4x500Z4 r=1'", anidado "2x(3x200Z6 r=100Z1)R=200Z1", "'"=min "\\""=seg, natación "c/45\\"", ciclismo "PZ6"/"cuesta 5-7%".
Rationale en español.`;

function buildLadderPrompt(p: LadderParams, count: number, examples: ExampleLadder[]): string {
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
  return `## Celda objetivo
- Disciplina: ${p.discipline_code} · Zona: ${p.zone_code} (fija) · Objetivo: ${objectiveName(p.objective_code)} · Nivel: N${p.level_n}

## Entreno de referencia (volumen objetivo en zona)
${p.target_text}

## Ejemplos de escaleras reales del coach (imita su estilo)
${examplesSection}

## Tarea
Genera ${count} peldaños (1 = más fraccionado, ${count} = continuo) con el MISMO volumen en zona ${p.zone_code} + un rationale de 1-2 frases.`;
}

export async function generateLadderProposal(
  supabase: Db,
  params: LadderParams,
  opts: { timeoutMs?: number; modelId?: string } = {},
): Promise<LadderProposal> {
  const count = params.count ?? 10;
  const examples = await fetchExampleLadders(supabase, params.discipline_code, params.objective_code);

  const controller = new AbortController();
  // gpt-5 (razonamiento) es lento → timeout amplio por defecto para la escalera.
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90_000);
  try {
    const { object } = await generateObject({
      model: opts.modelId ? openai(opts.modelId) : modelFor("workout_ladder"),
      schema: LadderOutputSchema,
      system: LADDER_SYSTEM,
      prompt: buildLadderPrompt(params, count, examples),
      abortSignal: controller.signal,
    });
    const seen = new Set<number>();
    const peldanos: Array<{ peldano: number; text: string }> = [];
    for (const p of object.peldanos) {
      if (p.peldano < 1 || p.peldano > count || seen.has(p.peldano)) continue;
      seen.add(p.peldano);
      peldanos.push({ peldano: p.peldano, text: p.text.trim() });
    }
    peldanos.sort((a, b) => a.peldano - b.peldano);
    return { peldanos, rationale: object.rationale, examples_used: examples.length };
  } finally {
    clearTimeout(timer);
  }
}
