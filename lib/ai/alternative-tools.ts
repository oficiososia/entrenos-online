/**
 * Tools del copiloto sobre un entreno concreto del catálogo: `generate_workout_alternative` y
 * `raise_workout_volume` (export `alternativeTools`).
 * Las monta lib/ai/tools.ts dentro de `chatTools`; el router las da a biblioteca y natación (ALTERNATIVE_TOOLS en lib/ai/agent-tools.ts).
 */
import "server-only";

import { tool } from "ai";
import { z } from "zod";
import { revalidateTag } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/logger";
import { mensajeYRegistro } from "@/lib/errores-registro";
import {
  findOrGenerateRung,
  type RungCoordinate,
  type RungProposal,
} from "@/lib/ai/rung-generator";
import {
  findSiblingLevelByVolume,
  isHangingModelUnavailableError,
  type SiblingLevelMatch,
} from "@/lib/library/hanging-alternatives";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import { measureHardness } from "@/lib/workouts/hardness";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import type { Json } from "@/lib/database.types";
import { asDisciplineCode } from "@/lib/workouts/codigos";

/**
 * LOS DOS VERBOS del copiloto sobre un entreno CONCRETO del catálogo
 * ("abrir el número", mock aprobado 2026-08-04):
 *
 *  - `generate_workout_alternative` — "hazme una igual de dura con otra
 *    forma": misma celda, mismo volumen (±3%), dureza a ±0,05 de la semilla.
 *  - `raise_workout_volume` — "súbeme este a X": misma celda y forma, volumen
 *    OBJETIVO dicho por el coach; si el resultado cuadra (±5%) con la celda
 *    hermana de otro nivel de la familia, se dice ("esto es Nx").
 *
 * Ambos delegan el generar→MEDIR→verificar→reintentar→fallo honesto en
 * `findOrGenerateRung` (lib/ai/rung-generator.ts), que además registra el
 * gasto por intento (task `workout_variation`, tool = el verbo).
 *
 * LO QUE GUARDAN: una alternativa COLGADA (migración 20260804193000) —
 * `variation_index NULL` + `parent_workout_id` = semilla +
 * `source='llm_variation'` + métricas medidas. La espina de 10 del coach no
 * se toca: la colgada espera en el popover a que el coach la promocione o la
 * descarte. Si la migración AÚN no está aplicada (candado NOT NULL), el
 * INSERT falla con 23502 y el verbo DEGRADA a devolver la propuesta sin
 * guardar, avisándolo — el patrón 42703 de lib/ai/usage-recorder.ts.
 */

/* -------------------------------------------------------------------------- */
/* Semilla: el peldaño del que se parte                                        */
/* -------------------------------------------------------------------------- */

interface SeedRung {
  id: number;
  blockId: number;
  description: string;
  variationIndex: number | null;
  hardness: number | null;
  structure: WorkoutStructure | null;
  measureUnit: "s" | "m" | null;
  familyId: string | null;
  levelN: number;
  coord: RungCoordinate;
}

/** PostgREST devuelve embeds como objeto o array — mismo helper que copilot-about-actions. */
function pick<T>(e: T | T[] | null | undefined): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/**
 * Carga el peldaño semilla con su coordenada completa. Mismo criterio de
 * visibilidad que `getWorkoutAbout`: canónicos (owner null) + los del propio
 * coach; cualquier otra cosa es "no visible", no un error distinto (no se
 * filtra la existencia de bloques ajenos).
 */
async function fetchSeedRung(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workoutId: number,
  userId: string,
): Promise<{ seed: SeedRung } | { error: string }> {
  const { data, error } = await supabase
    .from("workouts")
    .select(
      "id, block_id, description, variation_index, hardness, structure, measure_unit, workout_blocks!inner(id, family_id, owner_user_id, disciplines(code), zones(code), objectives(code), athlete_levels(n))",
    )
    .eq("id", workoutId)
    .maybeSingle();

  // La frase de siempre, pero sin la cola de PostgREST pegada detrás: ese texto
  // viene en inglés («JSON object requested, multiple rows returned»,
  // «permission denied for table workouts») y acababa en el globo del chat. El
  // SQLSTATE y el detalle siguen existiendo — van al registro, no a su cara.
  if (error) {
    return {
      error: mensajeYRegistro("alternativas.leer_entreno", error, {
        queIntentaba: `No se pudo leer el entreno #${workoutId}`,
        userId,
        contexto: { workout_id: workoutId },
      }),
    };
  }
  if (!data) return { error: `El entreno #${workoutId} no existe o no es visible.` };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = data as any;
  const block = pick(row.workout_blocks);
  if (!block) return { error: `El entreno #${workoutId} no pertenece a ninguna celda del catálogo.` };
  if (block.owner_user_id !== null && block.owner_user_id !== userId) {
    return { error: `El entreno #${workoutId} no existe o no es visible.` };
  }

  const discipline = asDisciplineCode(pick<{ code: string }>(block.disciplines)?.code);
  const zone = pick<{ code: string }>(block.zones)?.code ?? null;
  const objective = pick<{ code: string }>(block.objectives)?.code ?? null;
  const levelN = pick<{ n: number }>(block.athlete_levels)?.n ?? null;
  if (!discipline || !zone || !objective || levelN == null) {
    return { error: `La celda del entreno #${workoutId} no tiene coordenada completa (disciplina/zona/objetivo/nivel).` };
  }

  return {
    seed: {
      id: row.id as number,
      blockId: row.block_id as number,
      description: ((row.description as string | null) ?? "").trim(),
      variationIndex: (row.variation_index as number | null) ?? null,
      hardness: (row.hardness as number | null) ?? null,
      structure: (row.structure ?? null) as WorkoutStructure | null,
      measureUnit: row.measure_unit === "s" || row.measure_unit === "m" ? row.measure_unit : null,
      familyId: (block.family_id as string | null) ?? null,
      levelN,
      coord: {
        discipline_code: discipline,
        zone_code: zone,
        objective_code: objective,
        level_n: levelN,
      },
    },
  };
}

/** Dureza de la semilla: la persistida, o medida al vuelo de su structure. */
function seedHardness(seed: SeedRung): number | null {
  if (typeof seed.hardness === "number" && Number.isFinite(seed.hardness)) return seed.hardness;
  const m = measureHardness(seed.structure, { targetZone: seed.coord.zone_code });
  return m.measurable ? m.hardness : null;
}

/* -------------------------------------------------------------------------- */
/* Guardar la colgada (con degradación sin migración)                          */
/* -------------------------------------------------------------------------- */

interface HangResult {
  persisted: boolean;
  hanging_workout_id: number | null;
  /** Aviso legible cuando NO se pudo guardar (p.ej. migración sin aplicar). */
  persist_warning: string | null;
}

/**
 * Cuelga la propuesta de su semilla: `variation_index NULL` explícito +
 * `parent_workout_id` + `source='llm_variation'` + métricas MEDIDAS
 * (computeWorkoutHardnessPatch — "siempre medido antes de guardarse").
 *
 * Degradación sin migración: si el candado NOT NULL sigue puesto (23502 sobre
 * variation_index, o el CHECK intermedio 23514), devuelve `persisted: false`
 * con el aviso — la propuesta VIAJA en la respuesta igualmente, solo que sin
 * quedarse en BD. Cualquier otro error también degrada, con su mensaje.
 */
async function hangProposal(
  supabase: Awaited<ReturnType<typeof createClient>>,
  seed: SeedRung,
  proposal: RungProposal,
): Promise<HangResult> {
  const { data, error } = await supabase
    .from("workouts")
    .insert({
      block_id: seed.blockId,
      variation_index: null,
      parent_workout_id: seed.id,
      // `machine_generated`: alternativa COLGADA. La generó el copiloto y nadie
      // la ha aceptado todavía — por eso va con `variation_index: null`, fuera
      // de la espina. Si el entrenador la acepta, la ruta que la aplica
      // (`applySwimVariationCore`) escribe `machine_generated`.
      source: "machine_generated",
      description: proposal.texto,
      structure: proposal.structure as unknown as Json,
      structure_status: "parsed",
      // `cellZone` y NO `targetZone`: éste es un camino de PERSISTENCIA, y
      // tiene que medir con la MISMA vara que el backfill y el guard
      // (scripts/backfill-hardness-metrics.ts, scripts/verify-hardness-metrics.ts),
      // que pasan la zona de la celda. `targetZone` IMPONE la zona y pisa la
      // inferencia (ver measureHardness); `cellZone` no la pisa y solo (a) hace
      // de objetivo cuando el texto no declara ninguna zona y (b) habilita la
      // herencia de los pasos mudos. En un entreno MIXTO —el `9x300/100Z1
      // (95%RZ6)` de una celda Z5— las dos dan números distintos, y la colgada
      // se quedaba desincronizada desde el minuto uno: el guard la marcaría y
      // el siguiente backfill la reescribiría. `seed.coord.zone_code` ya ES la
      // zona de la celda (sale de `workout_blocks.zones(code)` en fetchSeedRung).
      ...computeWorkoutHardnessPatch(proposal.structure, {
        cellZone: seed.coord.zone_code,
      }),
    })
    .select("id")
    .single();

  if (!error && data) {
    return { persisted: true, hanging_workout_id: data.id, persist_warning: null };
  }

  if (isHangingModelUnavailableError(error)) {
    return {
      persisted: false,
      hanging_workout_id: null,
      persist_warning:
        "La migración de alternativas colgadas aún no está aplicada en esta base de datos: te devuelvo la propuesta SIN guardar. Cuando se aplique, vuelve a pedirla y quedará colgada de su peldaño.",
    };
  }

  // El aviso lo LEE el entrenador, así que el motivo se lo cuenta la puerta —
  // no el `error.message` de PostgREST, que llegaba en inglés. El detalle crudo
  // (SQLSTATE, constraint, hint) queda en el registro, que es donde sirve.
  return {
    persisted: false,
    hanging_workout_id: null,
    persist_warning: `${mensajeYRegistro("alternativas.colgar_propuesta", error, {
      queIntentaba: "No se pudo guardar la alternativa",
      contexto: { block_id: seed.blockId, parent_workout_id: seed.id },
    })} Te devuelvo la propuesta sin guardar.`,
  };
}

/** Revalida la hoja del catálogo tras colgar algo. Best-effort: jamás rompe el verbo. */
function bustCatalogCache(userId: string): void {
  try {
    // Route handler → revalidateTag (updateTag es solo de server actions).
    revalidateTag(`library:blocks:${userId}`, "max");
  } catch {
    // Fuera de request de Next (tests/harnesses) no hay caché que invalidar.
  }
}

/* -------------------------------------------------------------------------- */
/* "Esto es Nx" — celda hermana de la familia que cuadra en volumen            */
/* -------------------------------------------------------------------------- */

async function findFamilySiblingForVolume(
  supabase: Awaited<ReturnType<typeof createClient>>,
  seed: SeedRung,
  proposal: RungProposal,
): Promise<SiblingLevelMatch | null> {
  if (!seed.familyId) return null;
  const unit = proposal.metrics.unit;
  if (unit !== "s" && unit !== "m") return null;

  const { data, error } = await supabase
    .from("workout_blocks")
    .select("id, zone_volume_seconds, zone_volume_meters, athlete_levels!inner(n)")
    .eq("family_id", seed.familyId)
    .neq("id", seed.blockId);
  if (error || !data) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const siblings = (data as any[]).map((b) => ({
    block_id: b.id as number,
    level_n: (pick<{ n: number }>(b.athlete_levels)?.n ?? 0) as number,
    zone_volume_seconds: (b.zone_volume_seconds as number | null) ?? null,
    zone_volume_meters: (b.zone_volume_meters as number | null) ?? null,
  }));

  return findSiblingLevelByVolume(
    { amount: proposal.metrics.zoneSeconds, unit },
    siblings,
    seed.levelN,
  );
}

/* -------------------------------------------------------------------------- */
/* Forma común de la respuesta                                                 */
/* -------------------------------------------------------------------------- */

function proposalPayload(seed: SeedRung, proposal: RungProposal) {
  return {
    seed_workout_id: seed.id,
    seed_text: seed.description,
    seed_rung: seed.variationIndex,
    origen: proposal.origen,
    /** Solo cuando origen='catalogo': el workouts.id ya existente que sirve. */
    existing_workout_id: proposal.workoutId ?? null,
    texto: proposal.texto,
    hardness: proposal.metrics.hardness,
    volumen_en_zona: proposal.metrics.zoneSeconds,
    unidad: proposal.metrics.unit,
    desviacion_dureza: proposal.desviacion,
    avisos: proposal.avisos,
  };
}

const NOT_PERSISTED_CATALOG_HIT =
  "Ya existe en la celda un entreno que cumple lo pedido — se reutiliza en vez de generar (no se guarda nada nuevo).";

/* -------------------------------------------------------------------------- */
/* Tool: generate_workout_alternative                                          */
/* -------------------------------------------------------------------------- */

const generateWorkoutAlternative = tool({
  description:
    "Genera una ALTERNATIVA de un entreno concreto del catálogo (workout_id): misma celda, MISMO volumen en zona (±3%) y dureza igual a la del original (±0,05) — otra forma de hacer el mismo trabajo. Mide y verifica lo generado antes de devolverlo (reintenta; si no cuadra lo dice con honestidad). Si en la celda ya hay un peldaño o alternativa que cumple, lo reutiliza en vez de generar. La alternativa se guarda COLGADA de su peldaño (no ocupa índice de la escalera del coach: él la promociona o descarta desde el popover de la celda). No toca el original.",
  inputSchema: z.object({
    workout_id: z
      .number()
      .int()
      .positive()
      .describe("workouts.id del entreno semilla (el que el coach está mirando)."),
    hardness_tolerance: z
      .number()
      .min(0.01)
      .max(0.2)
      .optional()
      .describe("Tolerancia de dureza sobre la semilla. Default 0,05."),
    conversation_id: z.string().uuid().optional(),
  }),
  execute: async ({ workout_id, hardness_tolerance }) => {
    try {
      const user = await requireCoach();
      const supabase = await createClient();

      const seedRes = await fetchSeedRung(supabase, workout_id, user.id);
      if ("error" in seedRes) return { error: seedRes.error };
      const { seed } = seedRes;

      const dureza = seedHardness(seed);
      if (dureza == null) {
        return {
          error: `El entreno #${workout_id} no tiene dureza medible (sin métricas persistidas ni estructura parseable): no puedo apuntar a "igual de dura". Estructúralo primero.`,
        };
      }

      // La ESPINA ENTERA de la celda queda fuera de la reutilización, no solo
      // la semilla: "dame una alternativa" respondida con el peldaño vecino —
      // que el coach ya tiene delante en su escalera — no aporta nada (cazado
      // en probe en vivo 2026-08-05: devolvía el peldaño 2 como "alternativa"
      // del 1). Las COLGADAS previas sí participan: reutilizar una alternativa
      // ya generada es respuesta legítima ("ya tienes una igual de dura").
      const { data: spineRows } = await supabase
        .from("workouts")
        .select("id")
        .eq("block_id", seed.blockId)
        .not("variation_index", "is", null);
      const spineIds = (spineRows ?? []).map((r) => (r as { id: number }).id);

      const proposal = await findOrGenerateRung(
        supabase,
        {
          ...seed.coord,
          durezaObjetivo: dureza,
          tolerancia: hardness_tolerance ?? 0.05,
          volumen: { modo: "igual" },
          // "volumen igual" en este verbo es ±3% — más estricto que el 5% de celda.
          volumeToleranceRatio: 0.03,
          excludeWorkoutIds: spineIds.length > 0 ? spineIds : [seed.id],
        },
        { usageTool: "generate_workout_alternative" },
      );

      if (proposal.origen === "catalogo") {
        logEvent({ event: "chat.library.workout_alternative", status: "ok", reused: true });
        return {
          ...proposalPayload(seed, proposal),
          persisted: false,
          hanging_workout_id: null,
          message: NOT_PERSISTED_CATALOG_HIT,
        };
      }

      const hang = await hangProposal(supabase, seed, proposal);
      if (hang.persisted) bustCatalogCache(user.id);
      logEvent({
        event: "chat.library.workout_alternative",
        status: "ok",
        persisted: hang.persisted,
      });

      return {
        ...proposalPayload(seed, proposal),
        persisted: hang.persisted,
        hanging_workout_id: hang.hanging_workout_id,
        ...(hang.persist_warning ? { persist_warning: hang.persist_warning } : {}),
        message: hang.persisted
          ? `Alternativa generada, medida y COLGADA del peldaño ${seed.variationIndex ?? "semilla"} — el coach la verá en el popover de la celda como "+1 alternativa" para promocionarla o descartarla.`
          : "Alternativa generada y medida, pero NO guardada (ver persist_warning).",
      };
    } catch (err) {
      // Aquí caía el peor de todos: `err.message` A PELO, sin ni siquiera una
      // frase delante. Cuando la cuenta de OpenAI se quedó sin saldo, el globo
      // del chat mostraba el texto de facturación en inglés con su enlace, como
      // si la app se hubiera roto. La puerta dice de quién es la pelota, y el
      // `logEvent` de `warn` sin detalle que había aquí sobraba: `mensajeYRegistro`
      // anota el mismo evento en `error` y además con el motivo dentro.
      return {
        error: mensajeYRegistro("chat.library.workout_alternative", err, {
          queIntentaba: "No se pudo generar la alternativa",
          contexto: { workout_id },
        }),
      };
    }
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: raise_workout_volume                                                  */
/* -------------------------------------------------------------------------- */

const raiseWorkoutVolume = tool({
  description:
    "Cambia el VOLUMEN en zona de un entreno concreto del catálogo (workout_id) al valor que pide el coach, manteniendo la forma y el estilo de la celda ('súbeme este a 24x900', 'ponlo en 21600 m'). Mide y verifica lo generado. Si el volumen resultante cuadra (±5%) con la celda de OTRO nivel de la misma familia, lo dice ('esto es Nx') con el bloque destino. El resultado se guarda COLGADO del entreno original (no ocupa índice de la escalera; el coach lo promociona, lo lleva al nivel que le toca, o lo descarta desde el popover). No toca el original.",
  inputSchema: z.object({
    workout_id: z
      .number()
      .int()
      .positive()
      .describe("workouts.id del entreno semilla."),
    target_volume: z
      .number()
      .positive()
      .describe(
        "Volumen en zona OBJETIVO, en la unidad dominante de la celda: METROS si el entreno se mide en distancia (natación, carrera por metros), SEGUNDOS si se mide en tiempo (ciclismo). Convierte minutos a segundos antes de llamar.",
      ),
    unit: z
      .enum(["m", "s"])
      .optional()
      .describe("Unidad del target_volume, si el coach la dijo — se valida contra la de la celda."),
    conversation_id: z.string().uuid().optional(),
  }),
  execute: async ({ workout_id, target_volume, unit }) => {
    try {
      const user = await requireCoach();
      const supabase = await createClient();

      const seedRes = await fetchSeedRung(supabase, workout_id, user.id);
      if ("error" in seedRes) return { error: seedRes.error };
      const { seed } = seedRes;

      // La unidad de la celda manda: si el coach dijo otra, mejor un error
      // honesto ANTES de gastar LLM que un entreno de 21.600 segundos.
      if (unit && seed.measureUnit && unit !== seed.measureUnit) {
        return {
          error: `Este entreno se mide en ${seed.measureUnit === "m" ? "metros" : "segundos"} y target_volume llegó en "${unit}". Convierte el valor a ${seed.measureUnit === "m" ? "metros" : "segundos"} y vuelve a llamar.`,
        };
      }

      const dureza = seedHardness(seed);
      if (dureza == null) {
        return {
          error: `El entreno #${workout_id} no tiene dureza medible: no puedo mantener su forma al cambiar el volumen. Estructúralo primero.`,
        };
      }

      const proposal = await findOrGenerateRung(
        supabase,
        {
          ...seed.coord,
          durezaObjetivo: dureza,
          volumen: { modo: "objetivo", valor: target_volume },
          excludeWorkoutIds: [seed.id],
        },
        { usageTool: "raise_workout_volume" },
      );

      // ¿El volumen resultante ya es la celda de OTRO nivel de la familia?
      const fitsLevel = await findFamilySiblingForVolume(supabase, seed, proposal);
      const fitsNote = fitsLevel
        ? `OJO: con ${Math.round(proposal.metrics.zoneSeconds)}${proposal.metrics.unit ?? ""} en zona, esto es N${fitsLevel.level_n} (la celda hermana de la familia, block #${fitsLevel.block_id}, cuadra a ±5%). Díselo al coach: puede llevarla a ese nivel desde el popover ("Llevar a N${fitsLevel.level_n}") en vez de dejarla en N${seed.levelN}.`
        : null;

      if (proposal.origen === "catalogo") {
        logEvent({ event: "chat.library.raise_volume", status: "ok", reused: true });
        return {
          ...proposalPayload(seed, proposal),
          persisted: false,
          hanging_workout_id: null,
          fits_level: fitsLevel,
          message: [NOT_PERSISTED_CATALOG_HIT, fitsNote].filter(Boolean).join(" "),
        };
      }

      const hang = await hangProposal(supabase, seed, proposal);
      if (hang.persisted) bustCatalogCache(user.id);
      logEvent({
        event: "chat.library.raise_volume",
        status: "ok",
        persisted: hang.persisted,
      });

      return {
        ...proposalPayload(seed, proposal),
        persisted: hang.persisted,
        hanging_workout_id: hang.hanging_workout_id,
        fits_level: fitsLevel,
        ...(hang.persist_warning ? { persist_warning: hang.persist_warning } : {}),
        message: [
          hang.persisted
            ? `Entreno generado con el volumen pedido, medido y COLGADO del original — el coach lo verá en el popover de la celda.`
            : "Entreno generado y medido, pero NO guardado (ver persist_warning).",
          fitsNote,
        ]
          .filter(Boolean)
          .join(" "),
      };
    } catch (err) {
      // Mismo caso que el verbo de al lado: `err.message` crudo, sin prefijo.
      // El `logEvent` de `warn` que había aquí se retira porque la puerta anota
      // el mismo evento en `error` y con el detalle técnico dentro.
      return {
        error: mensajeYRegistro("chat.library.raise_volume", err, {
          queIntentaba: "No se pudo generar el entreno con ese volumen",
          contexto: { workout_id },
        }),
      };
    }
  },
});

/* -------------------------------------------------------------------------- */
/* Export                                                                      */
/* -------------------------------------------------------------------------- */

export const alternativeTools = {
  generate_workout_alternative: generateWorkoutAlternative,
  raise_workout_volume: raiseWorkoutVolume,
} as const;
