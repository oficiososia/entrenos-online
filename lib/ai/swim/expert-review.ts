/**
 * Núcleo del "entrenador experto": revisa una sesión de natación (nueva o
 * editada) con el MISMO rubric que `.claude/agents/entrenador-juez.md`, y si
 * hay issues, PROPONE una versión pulida (nunca la aplica ni persiste nada).
 *
 * Flujo (ver docs/specs/entrenador-experto-pulido/spec.md §3):
 * 1. `runExpertChecks()` — deterministas. Si hay algún P0, `verdict:"blocked"`
 *    y devolvemos ya (sin llamar al LLM: no tiene sentido puntuar/proponer
 *    sobre una estructura inválida).
 * 2. Crítico LLM (gpt-5-mini, `generateObject`) puntúa el rubric de 5
 *    dimensiones y devuelve issues propias (con rationale citado).
 * 3. Si hay issues accionables (P0 de los checks, o P1/P2 del LLM), se
 *    construye `proposedSession`. V1 (esta fase) solo cubre el fix
 *    determinista más común y más seguro de aplicar sin una llamada extra al
 *    LLM: cooldown corto tras una serie principal de alta intensidad (se
 *    alarga la cola en Z1 de una COPIA de la sesión, sin mutar la original).
 *    Cuando el fix real es "trabajo correctivo" alrededor de un main que hay
 *    que preservar (p.ej. reforzar patada), el sitio natural para construir
 *    esa propuesta es reusar `generateSwimVariation` (lib/ai/swim-generator.ts) —
 *    se deja preparado para una fase siguiente (necesita Supabase + LLM real,
 *    fuera del alcance "puro" de este módulo); por ahora esos casos quedan
 *    reportados como issue sin `proposedSession`.
 *
 * El rationale del crítico y de cualquier issue generado por este módulo
 * DEBE seguir la regla de oro `[evidencia]`/`[heuristica]`
 * (`expert-review-rubric.ts`, ver también
 * docs/specs/copiloto-individualizacion/pre-implementacion-gate.md §2).
 */

import { z } from "zod";

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { searchKnowledge } from "@/lib/knowledge/search";
import { buildCitations, type Citation } from "@/lib/knowledge/citation";
import type { SwimSessionProposal, SwimSegmentMeta } from "@/lib/ai/swim-generator";
import { cooldownRequirementForZone } from "@/lib/ai/swim-generator";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { summarizeWorkload } from "@/lib/workouts/progression";
import {
  EXPERT_REVIEW_DIMENSIONS,
  EVIDENCE_TAG,
  HEURISTIC_TAG,
  type ExpertReviewDimensionId,
} from "@/lib/ai/swim/expert-review-rubric";
import { runExpertChecks, type ExpertCheckContext, type ExpertCheckIssue } from "@/lib/ai/swim/expert-checks";

const SWIM_SPORT_CODE = "swimming";

/* ========================================================================== */
/* Schema de salida del crítico LLM                                            */
/* ========================================================================== */

const DIMENSION_IDS = EXPERT_REVIEW_DIMENSIONS.map((d) => d.id) as [
  ExpertReviewDimensionId,
  ...ExpertReviewDimensionId[],
];

const CriticScoreSchema = z.object({
  score: z.number().min(1).max(10),
  comment: z.string().min(1),
});

const CriticIssueSchema = z.object({
  dimension: z.enum(DIMENSION_IDS),
  severity: z.enum(["P1", "P2"]),
  message: z.string().min(1),
  /** Rationale con [evidencia]/[heuristica] obligatorio (regla de oro). */
  rationale: z.string().min(1),
});

const CriticOutputSchema = z.object({
  scores: z.object({
    coherencia: CriticScoreSchema,
    progresion_intensidad: CriticScoreSchema,
    ataca_objetivo: CriticScoreSchema,
    variedad: CriticScoreSchema,
    realismo: CriticScoreSchema,
  }),
  issues: z.array(CriticIssueSchema),
  summary: z.string().min(1),
});

type CriticOutput = z.infer<typeof CriticOutputSchema>;

/* ========================================================================== */
/* ExpertReviewResult (forma del spec §3.5)                                    */
/* ========================================================================== */

export interface ExpertReviewScores {
  coherencia: number;
  progresion_intensidad: number;
  ataca_objetivo: number;
  variedad: number;
  realismo: number;
}

export interface ExpertReviewIssue {
  id: string;
  severity: "P0" | "P1" | "P2";
  dimension: ExpertReviewDimensionId;
  message: string;
  /** Con [evidencia]/[heuristica] (regla de oro). */
  rationale: string;
  citations?: Citation[];
}

export interface ExpertReviewResult {
  verdict: "ok" | "needs_work" | "blocked";
  overall: number;
  scores: ExpertReviewScores;
  issues: ExpertReviewIssue[];
  /** Presente solo si hay un fix aplicable; NUNCA persiste nada por su cuenta. */
  proposedSession?: SwimSessionProposal;
  summary: string;
}

/**
 * Contexto de revisión: lo que se sabe de la sesión a revisar (parámetros de
 * generación o declarados por el coach) + lo necesario para poder proponer un
 * fix (Supabase para reusar `generateSwimVariation`, metodología para el RAG).
 */
export interface ExpertReviewContext extends ExpertCheckContext {
  objectiveCode?: string;
  methodologyCode?: string;
}

/* ========================================================================== */
/* Dependencias inyectables (mock en tests)                                    */
/* ========================================================================== */

export interface ExpertReviewDeps {
  /** Llama al LLM crítico. Por defecto: `generateObject` real con gpt-5-mini. */
  critique: (system: string, prompt: string) => Promise<CriticOutput>;
  /** Busca doctrina citable. Por defecto: `searchKnowledge` real. */
  searchKnowledge: typeof searchKnowledge;
}

async function defaultCritique(system: string, prompt: string): Promise<CriticOutput> {
  // generateObjectGuarded (no generateObject crudo, audit motores-duplicados
  // 2026-08-11): antes sin guarda — el crítico podía colgarse para siempre y
  // dejar transform_swim_workout / la revisión de biblioteca sin respuesta.
  const { object, usage } = await generateObjectGuarded({
    model: modelFor("workout_explain"),
    schema: CriticOutputSchema,
    system,
    prompt,
  });
  // Sin `tool`: el crítico entra tanto desde `transform_swim_workout` como desde
  // la server action de la biblioteca, y aquí no llega quién lo invocó.
  await recordAiUsage({ task: "workout_explain", tool: null, usage });
  return object;
}

const DEFAULT_DEPS: ExpertReviewDeps = {
  critique: defaultCritique,
  searchKnowledge,
};

/* ========================================================================== */
/* Prompt del crítico                                                          */
/* ========================================================================== */

const RUBRIC_TEXT = EXPERT_REVIEW_DIMENSIONS.map(
  (d) => `- **${d.id}** (${d.label}): ${d.description}`,
).join("\n");

const CRITIC_SYSTEM = `Eres un entrenador de natación experto que actúa como CRÍTICO de una sesión ya generada (nueva o editada por el coach). Puntúa 1-10 cada dimensión del rubric y, si detectas problemas reales, lístalos como issues accionables. Sé estricto, específico y honesto. Respondes en español.

Rubric (idéntico al del juez estándar del proyecto):
${RUBRIC_TEXT}

REGLA DE ORO DE VERACIDAD (obligatoria en CADA rationale de cada issue):
- Etiqueta "${EVIDENCE_TAG}" SOLO si lo que afirmas está medido por una fuente real que se te dé como CONOCIMIENTO DE REFERENCIA (cítala por su nombre entre corchetes). NUNCA inventes fuentes ni pongas "${EVIDENCE_TAG}" en una magnitud exacta, elección de material o número de repeticiones que sea juicio de entrenador.
- Etiqueta "${HEURISTIC_TAG}" para todo lo demás: magnitudes exactas (metros de cooldown, número de repeticiones), elección de material, cualquier recomendación que sea juicio experto sin RCT que la mida con esa precisión.
- Si no citas ninguna fuente de referencia, tu rationale debe llevar "${HEURISTIC_TAG}", nunca "${EVIDENCE_TAG}".

No inventes issues: si la sesión está bien, devuelve issues:[] y puntúa alto. JSON estricto.`;

function segmentsMd(segs: SwimSegmentMeta[]): string {
  return segs
    .map((s) => {
      const meta = [s.stroke, s.mode, ...(s.equipment ?? [])].filter(Boolean).join(", ");
      return `- [${s.role}] ${s.text}${meta ? ` (${meta})` : ""}${s.note ? ` — ${s.note}` : ""}`;
    })
    .join("\n");
}

function buildCriticPrompt(
  session: Pick<SwimSessionProposal, "segments" | "rationale" | "total_volume_m" | "main_zone_volume_m">,
  ctx: ExpertReviewContext,
  deterministicIssues: ExpertCheckIssue[],
  ragResults: Array<{ documentTitle?: string | null; heading: string | null; content: string }>,
): string {
  let prompt = `## Sesión a revisar
${ctx.declaredZone ? `Zona principal declarada: ${ctx.declaredZone}` : ""}${
    ctx.levelN ? ` · Nivel: N${ctx.levelN}` : ""
  }
Volumen total: ${session.total_volume_m} m${
    ctx.declaredZone ? ` (en zona principal: ${session.main_zone_volume_m} m)` : ""
  }

Segmentos:
${segmentsMd(session.segments)}

Rationale original: ${session.rationale}`;

  if (deterministicIssues.length > 0) {
    prompt += `\n\n## Issues YA detectados por checks deterministas (no los repitas, pero puedes complementarlos)\n${deterministicIssues
      .map((i) => `- [${i.severity}] (${i.dimension}) ${i.message}`)
      .join("\n")}`;
  }

  if (ragResults.length > 0) {
    const context = ragResults
      .map((r) => {
        const label = [r.documentTitle?.trim(), r.heading?.trim()].filter(Boolean).join(" · ");
        return (label ? `### [${label}]\n` : "") + r.content;
      })
      .join("\n\n");
    prompt += `\n\n=== CONOCIMIENTO METODOLÓGICO DE REFERENCIA ===\n${context}\nSi apoyas un issue en esto, cítalo textualmente entre corchetes y usa "${EVIDENCE_TAG}" solo para eso.`;
  }

  prompt += `\n\n## Tarea\nPuntúa las 5 dimensiones del rubric y lista issues accionables (P1/P2) si los hay, cada uno con rationale etiquetado "${EVIDENCE_TAG}"/"${HEURISTIC_TAG}" según corresponda. Da un resumen (summary) de 1-2 frases.`;

  return prompt;
}

/* ========================================================================== */
/* Construcción de la propuesta pulida (fix simple determinista)               */
/* ========================================================================== */

/** Volumen (m) de la cola continua en Z1 al final de la estructura. */
function trailingCooldownZ1Volume(structure: WorkoutStructure): number {
  const leaves: Array<{ zone: string | null; step: Step }> = [];
  const flatten = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) flatten(s.children);
      else if (s.type === "interval" && s.distance_m) leaves.push({ zone: s.target?.zone ?? null, step: s });
    }
  };
  flatten(structure.steps);
  let vol = 0;
  for (let i = leaves.length - 1; i >= 0; i--) {
    if (leaves[i].zone === "Z1") vol += leaves[i].step.distance_m ?? 0;
    else break;
  }
  return vol;
}

/**
 * Fix determinista más común: cooldown corto tras Z4+. Alarga el ÚLTIMO paso
 * en Z1 (o añade uno nuevo si no hay cola en Z1) hasta cubrir el mínimo
 * requerido. Devuelve una COPIA de la sesión; no muta la original.
 */
function fixShortCooldown(
  session: SwimSessionProposal,
  minVolumeM: number,
): SwimSessionProposal {
  const structure: WorkoutStructure = JSON.parse(JSON.stringify(session.structure));
  const currentVol = trailingCooldownZ1Volume(structure);
  const missing = minVolumeM - currentVol;
  if (missing <= 0) return session;

  // Busca el último interval en Z1 (recorrido plano de referencias, no copia).
  let lastZ1: Step | null = null;
  const findLastZ1 = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) findLastZ1(s.children);
      else if (s.type === "interval" && s.target?.zone === "Z1") lastZ1 = s;
    }
  };
  findLastZ1(structure.steps);

  if (lastZ1) {
    (lastZ1 as Step).distance_m = ((lastZ1 as Step).distance_m ?? 0) + missing;
  } else {
    structure.steps.push({
      type: "interval",
      distance_m: missing,
      target: { zone: "Z1" },
      stroke: "crol",
    });
  }

  const summary = summarizeWorkload(structure);
  const segments: SwimSegmentMeta[] = session.segments.map((s) => ({ ...s }));
  const lastCooldownSeg = [...segments].reverse().find((s) => s.role === "cooldown");
  if (lastCooldownSeg) {
    lastCooldownSeg.note = lastCooldownSeg.note
      ? `${lastCooldownSeg.note} · alargado por revisión experta`
      : "Alargado por revisión experta (cooldown corto tras alta intensidad)";
  } else {
    segments.push({
      role: "cooldown",
      text: `${missing}Z1`,
      stroke: "crol",
      note: "Añadido por revisión experta (faltaba vuelta a la calma tras alta intensidad)",
    });
  }

  return {
    ...session,
    structure,
    segments,
    total_volume_m: summary.total_distance_m,
    rationale: `${session.rationale} Vuelta a la calma alargada tras la revisión experta: la serie principal es de alta intensidad y necesitaba más metros en Z1 para limpiar lactato ${HEURISTIC_TAG} (longitud exacta es juicio de entrenador, no medida).`,
    warnings: session.warnings.filter((w) => !/vuelta a la calma|cooldown/i.test(w)),
  };
}

/* ========================================================================== */
/* reviewSwimSession                                                           */
/* ========================================================================== */

/**
 * Revisa una sesión de natación (nueva o editada) con checks deterministas +
 * crítico LLM (rubric del juez). Si hay issues accionables, propone una
 * versión pulida SIN aplicarla ni persistir nada: el coach decide (Modo B).
 *
 * `deps` es inyectable para tests (evita llamadas reales al LLM/RAG).
 */
export async function reviewSwimSession(
  session: SwimSessionProposal,
  ctx: ExpertReviewContext = {},
  deps: ExpertReviewDeps = DEFAULT_DEPS,
): Promise<ExpertReviewResult> {
  const deterministicIssues = runExpertChecks(session, ctx);
  const hasBlockingIssue = deterministicIssues.some((i) => i.severity === "P0");

  // Blocked: no tiene sentido puntuar con LLM una estructura inválida.
  if (hasBlockingIssue) {
    const issues: ExpertReviewIssue[] = deterministicIssues.map((i) => ({
      id: i.id,
      severity: i.severity,
      dimension: i.dimension,
      message: i.message,
      rationale: `${i.message} ${HEURISTIC_TAG} (chequeo determinista de estructura, no requiere fuente científica).`,
    }));
    return {
      verdict: "blocked",
      overall: 0,
      scores: {
        coherencia: 0,
        progresion_intensidad: 0,
        ataca_objetivo: 0,
        variedad: 0,
        realismo: 0,
      },
      issues,
      summary: "La sesión no se puede revisar: falla al menos un check bloqueante (P0) de estructura.",
    };
  }

  const ragChunks = ctx.objectiveCode
    ? await deps.searchKnowledge(`natación revisión experta ${ctx.objectiveCode} ${ctx.declaredZone ?? ""}`, {
        matchCount: 3,
        sport: SWIM_SPORT_CODE,
        methodology: ctx.methodologyCode,
      })
    : [];
  const ragCitations = buildCitations(ragChunks);

  const prompt = buildCriticPrompt(session, ctx, deterministicIssues, ragChunks);
  const critic = await deps.critique(CRITIC_SYSTEM, prompt);

  const scores: ExpertReviewScores = {
    coherencia: critic.scores.coherencia.score,
    progresion_intensidad: critic.scores.progresion_intensidad.score,
    ataca_objetivo: critic.scores.ataca_objetivo.score,
    variedad: critic.scores.variedad.score,
    realismo: critic.scores.realismo.score,
  };
  const overall =
    (scores.coherencia +
      scores.progresion_intensidad +
      scores.ataca_objetivo +
      scores.variedad +
      scores.realismo) /
    5;

  const criticIssues: ExpertReviewIssue[] = critic.issues.map((i, idx) => ({
    id: `critic_${idx}`,
    severity: i.severity,
    dimension: i.dimension,
    message: i.message,
    rationale: i.rationale,
    citations: ragCitations.length > 0 ? ragCitations : undefined,
  }));

  const deterministicAsReview: ExpertReviewIssue[] = deterministicIssues.map((i) => ({
    id: i.id,
    severity: i.severity,
    dimension: i.dimension,
    message: i.message,
    rationale: `${i.message} ${HEURISTIC_TAG} (chequeo determinista, magnitud de juicio de entrenador).`,
  }));

  const allIssues = [...deterministicAsReview, ...criticIssues];
  const hasActionableIssue = allIssues.length > 0;

  let proposedSession: SwimSessionProposal | undefined;
  if (hasActionableIssue) {
    const cooldownIssue = deterministicIssues.find(
      (i) => i.id === "cooldown_corto_tras_alta_intensidad",
    );
    if (cooldownIssue) {
      const zone = ctx.declaredZone ?? ctx.baseMainZone ?? undefined;
      // cooldownRequirementForZone devuelve texto legible; el mínimo numérico
      // real es 300m (ver expert-checks.ts), consistente con el generador.
      void cooldownRequirementForZone(zone);
      proposedSession = fixShortCooldown(session, 300);
    }
  }

  const verdict: ExpertReviewResult["verdict"] = hasActionableIssue ? "needs_work" : "ok";

  return {
    verdict,
    overall: Math.round(overall * 10) / 10,
    scores,
    issues: allIssues,
    proposedSession,
    summary: critic.summary,
  };
}
