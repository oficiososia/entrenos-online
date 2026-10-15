/**
 * season-brief.ts — "Cuéntame la temporada": el entrenador RELATA su temporada
 * en lenguaje natural ("primer mesociclo base de carrera y bici; en el
 * siguiente elevar el umbral de ambos; terminar con un bloque final de
 * transiciones para llegar a la prueba") y la IA la traduce a una PROPUESTA
 * ESTRUCTURADA sobre los bloques QUE YA EXISTEN del plan.
 *
 * CONTRATO propone-no-pisa (estricto):
 *  - La IA NUNCA crea/borra/reordena bloques: solo propone valores de campo
 *    para los mesociclos existentes, referenciados por su índice 1..N. Si el
 *    relato describe otro número de actos, se declara en un aviso legible.
 *  - Los campos proponibles son EXACTAMENTE los que edita la pantalla
 *    /periodization/[id]/objetivos (block-objective-editor.tsx): modo del
 *    bloque, punto débil (limitador), frase de objetivo, y el conjunto de
 *    disciplinas con su énfasis/banda de calidad. Ni uno más.
 *  - `null` de la IA = "no tocar lo que haya". La propuesta jamás borra un
 *    valor existente; y las NOTAS por disciplina (intentText) no se proponen:
 *    se PRESERVAN de las filas actuales al construir el reemplazo.
 *  - Nada se escribe aquí: la salida es un DIFF (actual → propuesto) que el
 *    coach revisa; al aceptar, la UI escribe vía `saveBlockIntents` (la action
 *    existente de la pantalla, mesocycle-mode-actions.ts).
 *
 * Módulo PURO (sin BD, sin "use server", sin "use client") — mismo criterio
 * que lib/ai/periodization-draft-prompt.ts: lo importan la server action
 * (app/(app)/periodization/[id]/season-brief-actions.ts) y el Client Component
 * (components/periodization/season-brief-card.tsx), y se testea sin LLM
 * (season-brief.test.ts). Pariente determinista:
 * lib/periodization/propose-block-objectives.ts (propone al CREAR el plan, sin
 * IA); este módulo es el camino NARRATIVO sobre un plan ya estructurado.
 */

import { z } from "zod";

import { BLOCK_MODES, type BlockMode } from "@/lib/periodization/block-modes";
import {
  INTENT_DISCIPLINE_META,
  QUALITY_BAND_LABELS,
  clampQualityEmphasis,
  isIntentDisciplineCode,
  isQualityBand,
  normalizeIntentText,
  sameDisciplineIntents,
  sortDisciplineIntents,
  type BlockDisciplineIntent,
} from "@/lib/periodization/discipline-intent";

/* -------------------------------------------------------------------------- */
/* Constantes y vocabulario                                                    */
/* -------------------------------------------------------------------------- */

/** Longitud del relato del coach (el textarea de la caja). */
export const SEASON_BRIEF_MIN_LENGTH = 10;
export const SEASON_BRIEF_MAX_LENGTH = 2000;

/** Calza con el CHECK de mesocycles.coach_block_objective (≤500 chars). */
export const OBJECTIVE_TEXT_MAX_LENGTH = 500;

/** Vocabulario del limitador por bloque (mesocycles.coach_limiter_discipline). */
export const SEASON_BRIEF_LIMITERS = ["natacion", "ciclismo", "carrera"] as const;
export type SeasonBriefLimiter = (typeof SEASON_BRIEF_LIMITERS)[number];

export function isSeasonBriefLimiter(value: string): value is SeasonBriefLimiter {
  return (SEASON_BRIEF_LIMITERS as readonly string[]).includes(value);
}

/** Símbolo compacto del énfasis (-2..2) — mismo lenguaje visual que la matriz
 * de block-objective-editor.tsx (−−/−/=/+/++). */
export const EMPHASIS_SYMBOLS: Record<number, string> = {
  [-2]: "−−",
  [-1]: "−",
  0: "=",
  1: "+",
  2: "++",
};

/* -------------------------------------------------------------------------- */
/* Contexto real del plan (lo resuelve la server action, aquí solo la forma)   */
/* -------------------------------------------------------------------------- */

/** Un bloque EXISTENTE del plan con su estado actual (lo que ya hay en BD). */
export interface SeasonBriefBlockContext {
  mesocycleId: string;
  /** Posición 1-based en orden cronológico — el `block_index` que ve la IA. */
  blockIndex: number;
  phaseName: string;
  startDate: string;
  endDate: string;
  weeks: number;
  currentMode: BlockMode | null;
  currentLimiter: SeasonBriefLimiter | null;
  currentObjective: string | null;
  currentDisciplines: BlockDisciplineIntent[];
}

export interface SeasonBriefPlanContext {
  planName: string;
  planStartDate: string;
  planEndDate: string;
  /** Nombre legible de la metodología del plan, o null si no tiene. */
  methodologyName: string | null;
  /** Evento objetivo vinculado (selectPlanTargetEvent), o nulls si no hay. */
  eventName: string | null;
  eventDate: string | null;
  eventDistance: string | null;
  /** Bloques en orden cronológico (order_index), 1..N. */
  blocks: SeasonBriefBlockContext[];
}

/* -------------------------------------------------------------------------- */
/* Esquema de salida del LLM                                                   */
/* -------------------------------------------------------------------------- */

// TODOS los campos "ausentables" van .nullable() (NUNCA .optional()/.nullish()):
// con @ai-sdk/openai en STRICT mode un campo .optional() se cae del `required`
// del JSON Schema y OpenAI rechaza la petición con 400. Es el MISMO gotcha
// documentado (con bug de producción incluido) en PatchSchema de
// app/(app)/periodization/conversational-actions.ts. No volver a .optional().
const llmDisciplineSchema = z.object({
  /** "natacion" | "ciclismo" | "carrera" | "gimnasio" — se valida en código. */
  code: z.string(),
  /** -2..2 — se recorta en código (clampQualityEmphasis). */
  quality_emphasis: z.number(),
  /** "mid" | "high" | null — se valida en código; gimnasio se fuerza a null. */
  quality_band: z.string().nullable(),
});

const llmBlockSchema = z.object({
  /** Índice 1-based del bloque EXISTENTE al que aplica la propuesta. */
  block_index: z.number().int(),
  /** "base"|"calidad"|"descarga"|"afinamiento" o null = no tocar. */
  mode: z.string().nullable(),
  /** "natacion"|"ciclismo"|"carrera" o null = no tocar. */
  limiter_discipline: z.string().nullable(),
  /** Frase de objetivo del bloque, o null = no tocar. */
  objective_text: z.string().nullable(),
  /**
   * Conjunto COMPLETO de disciplinas que trabajan en el bloque (reemplazo), o
   * null = no tocar las actuales. [] se trata como null en el saneo: el relato
   * nunca significa "ninguna disciplina trabaja".
   */
  disciplines: z.array(llmDisciplineSchema).nullable(),
});

export const seasonBriefLlmSchema = z.object({
  /** Nº de actos/etapas que describe el relato (null si no está claro). */
  acts: z.number().int().nullable(),
  /** SOLO los bloques con algún cambio propuesto. */
  blocks: z.array(llmBlockSchema),
  /** Por cada concepto SIN campo propio: "concepto -> dónde ha caído". */
  concept_mapping: z.array(z.string()).nullable(),
  /** Conceptos del relato que no encajan en ningún campo. */
  unmapped: z.array(z.string()).nullable(),
  /** Solo cuando actos != bloques: cómo se repartieron los actos. */
  mapping_note: z.string().nullable(),
  /** 1-2 frases en español de entrenador resumiendo la propuesta. */
  summary: z.string(),
});

export type SeasonBriefLlmOutput = z.infer<typeof seasonBriefLlmSchema>;

/* -------------------------------------------------------------------------- */
/* Propuesta saneada: DIFF actual → propuesto por bloque                       */
/* -------------------------------------------------------------------------- */

export interface SeasonBriefFieldDiff<T> {
  current: T;
  proposed: T;
  changed: boolean;
}

export interface SeasonBriefBlockDiff {
  mesocycleId: string;
  blockIndex: number;
  phaseName: string;
  startDate: string;
  endDate: string;
  mode: SeasonBriefFieldDiff<BlockMode | null>;
  limiterDiscipline: SeasonBriefFieldDiff<SeasonBriefLimiter | null>;
  objectiveText: SeasonBriefFieldDiff<string | null>;
  disciplines: {
    current: BlockDisciplineIntent[];
    proposed: BlockDisciplineIntent[];
    changed: boolean;
  };
  /** true si ALGÚN campo del bloque cambia — lo que decide si entra al aplicar. */
  hasChanges: boolean;
}

export interface SeasonBriefProposal {
  /** UN diff por bloque EXISTENTE (todos, también los sin cambios), en orden. */
  blocks: SeasonBriefBlockDiff[];
  /** Avisos legibles: actos != bloques, índices inexistentes descartados… */
  notes: string[];
  /** Dónde cae cada concepto sin campo propio (p. ej. las transiciones). */
  conceptMapping: string[];
  /** Conceptos del relato que no se han podido mapear a ningún campo. */
  unmapped: string[];
  /** Resumen en lenguaje de entrenador. */
  summary: string;
}

function fieldDiff<T>(current: T, proposed: T): SeasonBriefFieldDiff<T> {
  return { current, proposed, changed: proposed !== current };
}

/**
 * Sanea la salida CRUDA del LLM contra el contexto REAL del plan y la convierte
 * en un diff por bloque. Nunca confía en el modelo:
 *  - índices fuera de 1..N se DESCARTAN (con aviso legible);
 *  - enums inválidos (modo/limitador/disciplina/banda) = "no tocar";
 *  - énfasis se recorta a -2..2; la banda de `gimnasio` se fuerza a null
 *    (la fuerza no vive en la rejilla de zonas);
 *  - disciplinas duplicadas se deduplican (gana la primera);
 *  - `disciplines: []` se trata como "no tocar" (el relato nunca significa
 *    "ninguna disciplina trabaja"; un reemplazo vacío borraría filas);
 *  - la NOTA por disciplina (intentText) SIEMPRE se preserva de la fila actual:
 *    la IA no la propone y el reemplazo no debe llevársela por delante.
 */
export function sanitizeSeasonBriefOutput(
  raw: SeasonBriefLlmOutput,
  ctx: SeasonBriefPlanContext,
): SeasonBriefProposal {
  const notes: string[] = [];
  const validIndexes = new Set(ctx.blocks.map((b) => b.blockIndex));

  // Dedupe por índice (gana la primera entrada) + descarta índices inexistentes.
  const proposalsByIndex = new Map<number, z.infer<typeof llmBlockSchema>>();
  const droppedIndexes: number[] = [];
  for (const block of raw.blocks ?? []) {
    if (!validIndexes.has(block.block_index)) {
      droppedIndexes.push(block.block_index);
      continue;
    }
    if (!proposalsByIndex.has(block.block_index)) {
      proposalsByIndex.set(block.block_index, block);
    }
  }
  if (droppedIndexes.length > 0) {
    notes.push(
      `La IA mencionó bloques que no existen en este plan (índice ${droppedIndexes.join(", ")}); esa parte de la propuesta se ha descartado.`,
    );
  }

  const blocks: SeasonBriefBlockDiff[] = ctx.blocks.map((blockCtx) => {
    const p = proposalsByIndex.get(blockCtx.blockIndex);

    // Modo: solo si es uno de los 4 literales; inválido/null = no tocar.
    const rawMode = p?.mode ?? null;
    const proposedMode =
      rawMode !== null && (BLOCK_MODES as readonly string[]).includes(rawMode)
        ? (rawMode as BlockMode)
        : null;
    const mode = fieldDiff(blockCtx.currentMode, proposedMode ?? blockCtx.currentMode);

    // Limitador (punto débil): natacion|ciclismo|carrera; inválido = no tocar.
    const rawLimiter = p?.limiter_discipline ?? null;
    const proposedLimiter =
      rawLimiter !== null && isSeasonBriefLimiter(rawLimiter) ? rawLimiter : null;
    const limiterDiscipline = fieldDiff(
      blockCtx.currentLimiter,
      proposedLimiter ?? blockCtx.currentLimiter,
    );

    // Frase de objetivo: normalizada y recortada al CHECK de la columna.
    const currentObjective = normalizeIntentText(blockCtx.currentObjective);
    const rawObjective = normalizeIntentText(p?.objective_text ?? null);
    const proposedObjective = rawObjective
      ? rawObjective.slice(0, OBJECTIVE_TEXT_MAX_LENGTH)
      : null;
    const objectiveText = fieldDiff(currentObjective, proposedObjective ?? currentObjective);

    // Disciplinas: reemplazo completo validado, con la nota preservada.
    const currentRows = sortDisciplineIntents(blockCtx.currentDisciplines);
    let proposedRows = currentRows;
    const rawRows = p?.disciplines ?? null;
    if (rawRows !== null && rawRows.length > 0) {
      const currentByCode = new Map(currentRows.map((r) => [r.disciplineCode, r]));
      const taken = new Set<string>();
      const clean: BlockDisciplineIntent[] = [];
      for (const row of rawRows) {
        if (!isIntentDisciplineCode(row.code) || taken.has(row.code)) continue;
        taken.add(row.code);
        const existing = currentByCode.get(row.code);
        const isEndurance = INTENT_DISCIPLINE_META[row.code].isEndurance;
        clean.push({
          disciplineCode: row.code,
          // La IA NO propone notas: se conserva la de la fila actual (si la hay).
          intentText: existing?.intentText ?? null,
          qualityEmphasis: clampQualityEmphasis(row.quality_emphasis),
          qualityBand:
            isEndurance && row.quality_band !== null && isQualityBand(row.quality_band)
              ? row.quality_band
              : null,
        });
      }
      // Si tras el saneo no queda NINGUNA fila válida, se trata como "no tocar".
      if (clean.length > 0) proposedRows = sortDisciplineIntents(clean);
    }
    const disciplinesChanged = !sameDisciplineIntents(currentRows, proposedRows);

    const hasChanges =
      mode.changed || limiterDiscipline.changed || objectiveText.changed || disciplinesChanged;

    return {
      mesocycleId: blockCtx.mesocycleId,
      blockIndex: blockCtx.blockIndex,
      phaseName: blockCtx.phaseName,
      startDate: blockCtx.startDate,
      endDate: blockCtx.endDate,
      mode,
      limiterDiscipline,
      objectiveText,
      disciplines: { current: currentRows, proposed: proposedRows, changed: disciplinesChanged },
      hasChanges,
    };
  });

  // Aviso "actos != bloques" — el requisito de honestidad del contrato.
  const mappingNote = normalizeIntentText(raw.mapping_note);
  if (raw.acts !== null && raw.acts > 0 && raw.acts !== ctx.blocks.length) {
    notes.push(
      `Tu relato describe ${raw.acts} ${raw.acts === 1 ? "acto" : "actos"} y el plan tiene ${ctx.blocks.length} bloques. ${mappingNote ?? "Revisa el mapeo bloque a bloque antes de aplicar."}`,
    );
  } else if (mappingNote) {
    notes.push(mappingNote);
  }

  return {
    blocks,
    notes,
    conceptMapping: (raw.concept_mapping ?? []).map((s) => s.trim()).filter((s) => s.length > 0),
    unmapped: (raw.unmapped ?? []).map((s) => s.trim()).filter((s) => s.length > 0),
    summary: raw.summary?.trim() || "Propuesta generada a partir de tu relato.",
  };
}

/* -------------------------------------------------------------------------- */
/* Aceptar: de los diffs aceptados al payload de saveBlockIntents              */
/* -------------------------------------------------------------------------- */

/**
 * Payload por bloque estructuralmente idéntico a `BlockIntentInput`
 * (mesocycle-mode-actions.ts) — se declara aquí (módulo puro) para no importar
 * desde un módulo "use server". `disciplines` viaja SIEMPRE con el conjunto
 * completo propuesto, con las notas ya preservadas por el saneo. Desde el
 * 15-oct-2026 `saveBlockIntents` ya no lo trata como reemplazo: guarda énfasis
 * y banda y NO quita deportes (qué entra en un bloque lo decide el mapa de
 * temporada; ver lib/periodization/intencion-de-calidad-escritura.ts).
 */
export interface SeasonBriefIntentInput {
  mesocycleId: string;
  mode: BlockMode | null;
  limiterDiscipline: SeasonBriefLimiter | null;
  objectiveText: string | null;
  disciplines: BlockDisciplineIntent[];
}

/**
 * Construye el payload para `saveBlockIntents` con SOLO los bloques que (a) el
 * coach dejó seleccionados y (b) tienen algún cambio real — guardar el resto
 * sería reescribir (y marcar "Ajustado por ti") bloques que no se tocan.
 */
export function acceptedBlocksToIntentInputs(
  blocks: readonly SeasonBriefBlockDiff[],
  acceptedMesocycleIds: ReadonlySet<string>,
): SeasonBriefIntentInput[] {
  return blocks
    .filter((b) => b.hasChanges && acceptedMesocycleIds.has(b.mesocycleId))
    .map((b) => ({
      mesocycleId: b.mesocycleId,
      mode: b.mode.proposed,
      limiterDiscipline: b.limiterDiscipline.proposed,
      objectiveText: b.objectiveText.proposed,
      disciplines: b.disciplines.proposed,
    }));
}

/* -------------------------------------------------------------------------- */
/* Descripción legible del cambio de disciplinas (para el diff de la UI)       */
/* -------------------------------------------------------------------------- */

function describeIntentRow(row: BlockDisciplineIntent): string {
  const band = row.qualityBand ? QUALITY_BAND_LABELS[row.qualityBand] : "sin tipo";
  return `énfasis ${EMPHASIS_SYMBOLS[clampQualityEmphasis(row.qualityEmphasis)]} · ${band}`;
}

/**
 * Líneas legibles del cambio de disciplinas de un bloque: altas ("+"), bajas
 * ("−") y cambios de énfasis/banda por disciplina. [] si no hay cambios. Pura,
 * para poder testear el texto exacto que ve el coach.
 */
export function describeDisciplineChanges(
  current: readonly BlockDisciplineIntent[],
  proposed: readonly BlockDisciplineIntent[],
): string[] {
  const lines: string[] = [];
  const currentByCode = new Map(current.map((r) => [r.disciplineCode, r]));
  const proposedByCode = new Map(proposed.map((r) => [r.disciplineCode, r]));

  for (const row of sortDisciplineIntents(proposed)) {
    const label = INTENT_DISCIPLINE_META[row.disciplineCode].label;
    const before = currentByCode.get(row.disciplineCode);
    if (!before) {
      lines.push(`+ ${label} (${describeIntentRow(row)})`);
      continue;
    }
    const parts: string[] = [];
    const beforeEmphasis = clampQualityEmphasis(before.qualityEmphasis);
    const afterEmphasis = clampQualityEmphasis(row.qualityEmphasis);
    if (beforeEmphasis !== afterEmphasis) {
      parts.push(`énfasis ${EMPHASIS_SYMBOLS[beforeEmphasis]} → ${EMPHASIS_SYMBOLS[afterEmphasis]}`);
    }
    if ((before.qualityBand ?? null) !== (row.qualityBand ?? null)) {
      const from = before.qualityBand ? QUALITY_BAND_LABELS[before.qualityBand] : "sin tipo";
      const to = row.qualityBand ? QUALITY_BAND_LABELS[row.qualityBand] : "sin tipo";
      parts.push(`tipo ${from} → ${to}`);
    }
    if (parts.length > 0) lines.push(`${label}: ${parts.join(" · ")}`);
  }

  for (const row of sortDisciplineIntents(current)) {
    if (!proposedByCode.has(row.disciplineCode)) {
      lines.push(`− ${INTENT_DISCIPLINE_META[row.disciplineCode].label} (deja de trabajar en este bloque)`);
    }
  }

  return lines;
}

/* -------------------------------------------------------------------------- */
/* Prompts                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * System prompt en español, con el VOCABULARIO EXACTO de los campos y la guía
 * de mapeo de dominio del contrato (base de X e Y → modo base + disciplinas;
 * "elevar el umbral" → calidad + banda mid; VO2/series cortas → calidad +
 * banda high; transiciones/afinar → afinamiento + frase, declarado en
 * concept_mapping porque NO tienen campo propio).
 */
export function buildSeasonBriefSystemPrompt(ctx: SeasonBriefPlanContext): string {
  const n = ctx.blocks.length;
  return [
    "Eres el asistente de planificación de un entrenador de triatlón/natación/ciclismo/carrera.",
    "El entrenador te CUENTA su temporada en lenguaje natural (su relato) y tú la traduces a una PROPUESTA ESTRUCTURADA sobre los bloques (mesociclos) QUE YA EXISTEN en su plan.",
    "PROHIBIDO usar em-dash en los textos que escribas. Usa guion normal (-).",
    "",
    "REGLAS DURAS (no las rompas nunca):",
    "- TÚ NO ESCRIBES NADA EN EL PLAN: la app enseña tu propuesta como un diff (actual -> propuesto) y el entrenador decide qué se aplica.",
    `- Los bloques existentes son INTOCABLES como estructura: no crees, borres, dividas ni reordenes bloques. Solo propones valores de campos PARA los bloques listados, referenciados por su block_index exacto (1..${n}).`,
    "- Si el relato describe un número de actos/etapas distinto del número de bloques del plan, mapea lo mejor posible por orden/fase/fechas y DECLÁRALO: pon en `acts` cuántos actos describe el relato y en `mapping_note` cómo has repartido los actos entre los bloques.",
    "- `null` en un campo significa 'no tocar lo que haya'. NUNCA propongas borrar un valor existente: si el relato no habla de un campo, déjalo en null.",
    "",
    "CAMPOS QUE PUEDES PROPONER POR BLOQUE (exactamente estos, con este vocabulario):",
    '- `mode`: "base" | "calidad" | "descarga" | "afinamiento".',
    "  · base = acumular volumen aeróbico (Z1/Z2), más horas.",
    "  · calidad = trabajo duro específico; el TIPO de calidad va en quality_band de cada disciplina.",
    "  · descarga = recorte profundo de volumen (recuperación).",
    "  · afinamiento = taper: menos volumen manteniendo la intensidad, para llegar fino a la prueba.",
    '- `limiter_discipline`: "natacion" | "ciclismo" | "carrera" | null. El punto débil que ese bloque refuerza. Solo si el relato lo dice (p. ej. "reforzar la natación, que es su punto débil").',
    "- `objective_text`: la frase de objetivo del bloque, en español de entrenador, máx 500 caracteres. Es una ANOTACIÓN (no mueve el reparto de zonas): úsala para recoger la intención que no cabe en los demás campos.",
    '- `disciplines`: el conjunto COMPLETO de disciplinas que trabajan en ese bloque (REEMPLAZA al actual; las que omitas dejan de participar). Códigos: "natacion" | "ciclismo" | "carrera" | "gimnasio" (fuerza). Por cada una:',
    "  · `quality_emphasis`: entero -2..2 (0 = calidad normal del bloque; +/- mueven CUÁNTA calidad hace esa disciplina).",
    '  · `quality_band`: "mid" (umbral, Z3-Z4) | "high" (VO2 / series cortas, Z5+) | null (sin especificar). Para "gimnasio" siempre null: la fuerza no vive en la rejilla de zonas.',
    "  Si el relato no dice nada de las disciplinas de un bloque, deja `disciplines` en null (se conserva lo actual). Cuando SÍ lo propongas, incluye TODAS las disciplinas que deben trabajar en ese bloque, no solo las nuevas.",
    "",
    "GUÍA DE MAPEO (lenguaje del entrenador -> campos):",
    '- "bloque base de X e Y" -> mode "base" + disciplines con X e Y (énfasis 0, banda null salvo matiz explícito).',
    '- "elevar/subir el umbral (de X)" -> mode "calidad" + quality_band "mid" en esas disciplinas.',
    '- "VO2 / series cortas / velocidad" -> mode "calidad" + quality_band "high".',
    '- "descansar / semana suave / recuperar / asimilar" -> mode "descarga".',
    '- "transiciones / llegar fino / afinar / puesta a punto" -> mode "afinamiento". Las transiciones bici-carrera NO tienen campo propio: recógelas en `objective_text` de ese bloque (y sube el énfasis de carrera/ciclismo SOLO si el relato pide más carga ahí). Declara SIEMPRE en `concept_mapping` dónde ha caído el concepto.',
    '- "más/menos trabajo de X" -> quality_emphasis +1/-1 (+2/-2 solo si es muy enfático) en esa disciplina.',
    "- Lo que siga sin encajar en ningún campo va a `unmapped`, en las palabras del entrenador.",
    "",
    "CRITERIO: la fase de cada bloque (base al principio, afinamiento pegado a la prueba) es una pista para repartir los actos del relato, pero el relato del entrenador MANDA sobre cualquier metodología: si pide algo poco ortodoxo, propónlo igual y coméntalo en `summary`. Sé conservador con lo que NO menciona: no lo toques.",
    "",
    "SALIDA (además de `blocks`):",
    "- `acts`: nº de actos que describe el relato (null si no está claro).",
    "- `concept_mapping`: una línea por concepto sin campo propio: 'concepto -> dónde ha caído'.",
    "- `unmapped`: conceptos del relato que no has podido mapear.",
    "- `mapping_note`: null salvo que actos != bloques (explica el reparto en una frase).",
    "- `summary`: 1-2 frases en español de entrenador. Sin tecnicismos, sin códigos internos, sin ids.",
  ].join("\n");
}

function describeBlockForPrompt(b: SeasonBriefBlockContext): string {
  const disciplines =
    b.currentDisciplines.length > 0
      ? sortDisciplineIntents(b.currentDisciplines)
          .map((d) => {
            const band = d.qualityBand ? QUALITY_BAND_LABELS[d.qualityBand] : "sin tipo";
            return `${INTENT_DISCIPLINE_META[d.disciplineCode].label} (énfasis ${EMPHASIS_SYMBOLS[clampQualityEmphasis(d.qualityEmphasis)]}, ${band})`;
          })
          .join(", ")
      : "(ninguna declarada)";
  const objective = normalizeIntentText(b.currentObjective);
  return [
    `${b.blockIndex}. Fase "${b.phaseName}" · ${b.startDate} a ${b.endDate} (${b.weeks} ${b.weeks === 1 ? "semana" : "semanas"})`,
    `   modo actual: ${b.currentMode ?? "(sin modo)"} · punto débil actual: ${b.currentLimiter ?? "(ninguno)"}`,
    `   frase actual: ${objective ? `"${objective}"` : "(ninguna)"}`,
    `   disciplinas actuales: ${disciplines}`,
  ].join("\n");
}

/** User prompt: el contexto REAL del plan (bloques incluidos) + el relato. */
export function buildSeasonBriefUserPrompt(
  ctx: SeasonBriefPlanContext,
  brief: string,
): string {
  const event = ctx.eventName
    ? `"${ctx.eventName}"${ctx.eventDistance ? ` (distancia: ${ctx.eventDistance})` : ""}${ctx.eventDate ? ` el ${ctx.eventDate}` : ""}`
    : "(sin evento vinculado)";
  return [
    "CONTEXTO REAL DEL PLAN:",
    `- Plan: "${ctx.planName}" · del ${ctx.planStartDate} al ${ctx.planEndDate}.`,
    `- Metodología: ${ctx.methodologyName ?? "(sin metodología asignada)"}`,
    `- Evento objetivo: ${event}`,
    "",
    `BLOQUES EXISTENTES (${ctx.blocks.length}), en orden cronológico — referencia por block_index:`,
    ...ctx.blocks.map(describeBlockForPrompt),
    "",
    "RELATO DEL ENTRENADOR (su temporada, en sus palabras):",
    `"${brief.trim()}"`,
    "",
    "Traduce el relato a la propuesta estructurada sobre estos bloques.",
  ].join("\n");
}
