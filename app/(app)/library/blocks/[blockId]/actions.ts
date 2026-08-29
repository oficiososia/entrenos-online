"use server";

/**
 * Server actions for the workout_blocks detail page.
 *
 * The review-pane flow has three terminal states for a block's
 * `progression_rules`:
 *   1. NULL (rules=NULL, source=NULL)            → no rules.
 *   2. AI-proposed (rules SET, source='ai', accepted_at=NULL) → pending review.
 *   3. Accepted (rules SET, source IN ('coach'|'ai'|'imported'), accepted_at SET).
 *
 * Actions exposed:
 *   - `acceptProgressionRules` ─ accept current OR edited rules, generate variations.
 *   - `rejectProgressionRules` ─ clear rules + delete cached variations.
 *   - `requestAiProgressionProposal` ─ call the AI endpoint and persist the
 *      proposal as pending review.
 *
 * RLS handles authorization (block owner OR canonical row). Defensive owner
 * check in each action gives us a readable error instead of a silent zero-row
 * update under RLS.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ProgressionRules } from "@/lib/library/block-resolver";
import { generateAllVariations } from "@/lib/library/variation-cache";

const optionalUuidOrNull = z
  .union([z.string().uuid("UUID no válido"), z.null()])
  .optional()
  .transform((v) => (v === undefined ? undefined : (v ?? null)));

/* -------------------------------------------------------------------------- */
/* Result types                                                                */
/* -------------------------------------------------------------------------- */

export type AcceptResult =
  | { ok: true; variations_generated: number }
  | { ok: false; error: string };

export type SimpleResult = { ok: true } | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Schemas (defensive — actions are an external boundary)                      */
/* -------------------------------------------------------------------------- */

const levelRuleSchema = z.object({
  base: z.number().nonnegative(),
  increment: z.number().nonnegative(),
});

// P0 fix (mismo bug que en app/(app)/library/families/[familyId]/actions.ts):
// sin `mode`, `acceptInputSchema.safeParse(input)` lo descartaba en silencio
// (un z.object sin .passthrough() elimina claves no declaradas) antes de
// persistir en `workout_blocks.progression_rules` — ver `update.progression_rules`
// en `acceptProgressionRules` más abajo. Consecuencia: una regla `mode:
// "relative"` (propuesta por la IA o editada por el coach) se guardaba SIN el
// campo, y `resolveWithRule` (lib/library/block-resolver.ts) trata la ausencia
// de `mode` como "absolute" — la escalera relativa a la semilla se perdía en
// silencio. El default ausente SIGUE siendo "absolute" (retrocompat con las
// reglas ya calibradas); este campo solo deja pasar el valor cuando SÍ viene
// explícito.
const progressionRulesSchema = z.object({
  weeks: z.number().int().min(1).max(12),
  deload_week: z.number().int().min(1).max(12),
  deload_pct: z.number().min(0.3).max(1),
  dimension: z.enum(["reps", "duration_s", "distance_m"]),
  mode: z.enum(["relative", "absolute"]).optional(),
  by_level: z.record(z.string(), levelRuleSchema),
});

const acceptInputSchema = z.object({
  blockId: z.number().int().positive(),
  rules: progressionRulesSchema.nullable().optional(),
});

const simpleInputSchema = z.object({
  blockId: z.number().int().positive(),
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Loads the block and verifies the current user owns it (defensive — RLS
 * already enforces this on writes; this just produces a readable error).
 *
 * Returns `null` ownership flag for canonical rows (owner_user_id IS NULL) —
 * those are read-only catalog and cannot be edited from this UI.
 *
 * ── LA EXCEPCIÓN DE LOS CANÓNICOS (2026-08-17) ──────────────────────────────
 * `permitirCanonico` existe para UNA cosa y solo una: colgarle a un bloque
 * canónico su calentamiento o su vuelta a la calma. La decisión, con su porqué,
 * está documentada en `updateBlockWarmupCooldown` — aquí solo se implementa.
 */
async function loadOwnedBlock(
  blockId: number,
  opciones: { permitirCanonico?: boolean } = {},
) {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workout_blocks")
    .select("id, owner_user_id, structure, progression_rules, progression_proposal_source, progression_rules_accepted_at")
    .eq("id", blockId)
    .maybeSingle();

  if (error) {
    return { ok: false as const, error: "No se pudo cargar el bloque." };
  }
  if (!data) {
    return { ok: false as const, error: "Bloque no encontrado." };
  }
  if (data.owner_user_id === null) {
    if (!opciones.permitirCanonico) {
      return {
        ok: false as const,
        error: "Los bloques canónicos no se pueden editar.",
      };
    }
  } else if (data.owner_user_id !== user.id) {
    return { ok: false as const, error: "No tienes permisos sobre este bloque." };
  }

  return { ok: true as const, block: data, supabase, userId: user.id };
}

function pathFor(blockId: number): string {
  return `/library/blocks/${blockId}`;
}

/* -------------------------------------------------------------------------- */
/* acceptProgressionRules                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Accept the progression_rules currently on the row (or replace them with edited
 * rules) and populate the workout_variations cache.
 *
 * - If `rules` is provided → UPDATE rules + source='coach' (coach edited) +
 *   accepted_at=now().
 * - If `rules` is NOT provided → UPDATE only accepted_at=now() (preserve the
 *   existing source — typically 'ai' when accepting AS-IS).
 *
 * After persistence we synchronously call `generateAllVariations(blockId)` so
 * the cache is ready for assignment flows. We return the number of variation
 * rows upserted.
 */
export async function acceptProgressionRules(input: {
  blockId: number;
  rules?: ProgressionRules | null;
}): Promise<AcceptResult> {
  const parsed = acceptInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos inválidos." };
  }
  const { blockId, rules } = parsed.data;

  const loaded = await loadOwnedBlock(blockId);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const { block, supabase } = loaded;

  // Decide what to write: edited rules vs accept-as-is.
  const nowIso = new Date().toISOString();
  const update: Record<string, unknown> = {
    progression_rules_accepted_at: nowIso,
  };

  if (rules) {
    update.progression_rules = rules as unknown as Record<string, unknown>;
    update.progression_proposal_source = "coach";
  } else {
    // Accept-as-is: must have rules already on the row, and a source.
    if (!block.progression_rules) {
      return {
        ok: false,
        error: "No hay reglas que aceptar. Pide primero una propuesta.",
      };
    }
    if (!block.progression_proposal_source) {
      // Defensive: source NULL with rules SET shouldn't happen (CHECK enforces).
      update.progression_proposal_source = "coach";
    }
  }

  const { error: updErr } = await supabase
    .from("workout_blocks")
    .update(update)
    .eq("id", blockId);

  if (updErr) {
    console.error("[acceptProgressionRules] update:", updErr);
    return { ok: false, error: "No se pudo guardar la progresión." };
  }

  // Variations cache. We block on it because the UI should show the count.
  // Idempotent (upsert on conflict).
  let variationsGenerated = 0;
  try {
    const result = await generateAllVariations(blockId);
    variationsGenerated = result.generated;
  } catch (err) {
    console.error("[acceptProgressionRules] generateAllVariations:", err);
    return {
      ok: false,
      error: "Las reglas se guardaron, pero no se pudieron generar las variaciones.",
    };
  }

  updateTag(`library:blocks:${loaded.userId}`);
  revalidatePath(pathFor(blockId), "page");
  return { ok: true, variations_generated: variationsGenerated };
}

/* -------------------------------------------------------------------------- */
/* rejectProgressionRules                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Clear progression_rules + delete cached variations for this block.
 * Returns to the "no rules" terminal state.
 */
export async function rejectProgressionRules(input: {
  blockId: number;
}): Promise<SimpleResult> {
  const parsed = simpleInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos." };
  const { blockId } = parsed.data;

  const loaded = await loadOwnedBlock(blockId);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const { supabase } = loaded;

  const { error: updErr } = await supabase
    .from("workout_blocks")
    .update({
      progression_rules: null,
      progression_proposal_source: null,
      progression_rules_accepted_at: null,
    })
    .eq("id", blockId);

  if (updErr) {
    console.error("[rejectProgressionRules] update:", updErr);
    return { ok: false, error: "No se pudo limpiar la progresión." };
  }

  const { error: delErr } = await supabase
    .from("workout_variations")
    .delete()
    .eq("block_id", blockId);

  if (delErr) {
    // Non-fatal: the rules are gone; orphan variation rows would be stale but
    // harmless. Log and continue.
    console.warn("[rejectProgressionRules] delete variations (non-fatal):", delErr);
  }

  updateTag(`library:blocks:${loaded.userId}`);
  revalidatePath(pathFor(blockId), "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* requestAiProgressionProposal                                                 */
/* -------------------------------------------------------------------------- */

interface AiProposalResponse {
  proposed: ProgressionRules;
  rationale?: string;
  examples_used?: number;
}

/**
 * Calls `/api/ai/propose-progression` and persists the proposal as
 * `progression_rules` with source='ai' and accepted_at=NULL (pending review).
 *
 * Designed to also be invoked fire-and-forget from `createPiece` — see
 * `new-piece-actions.ts`. In that path the user has already left the form and
 * a failure here just leaves the block without rules (and surfaces no error).
 */
export async function requestAiProgressionProposal(input: {
  blockId: number;
  mesoWeeks?: number;
}): Promise<SimpleResult> {
  const parsed = z
    .object({
      blockId: z.number().int().positive(),
      mesoWeeks: z.number().int().min(1).max(12).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos." };

  const { blockId, mesoWeeks } = parsed.data;
  const meso = mesoWeeks ?? 4;

  const loaded = await loadOwnedBlock(blockId);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const { supabase } = loaded;

  // Build absolute URL — server actions don't get one for free.
  // Prefer NEXT_PUBLIC_SITE_URL, fall back to VERCEL_URL, finally localhost.
  const base =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:3000";

  let aiResponse: AiProposalResponse;
  try {
    const res = await fetch(`${base}/api/ai/propose-progression`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ block_id: blockId, meso_weeks: meso }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("[requestAiProgressionProposal] HTTP", res.status, text);
      return { ok: false, error: "La IA no pudo proponer reglas ahora mismo." };
    }
    aiResponse = (await res.json()) as AiProposalResponse;
  } catch (err) {
    console.error("[requestAiProgressionProposal] fetch:", err);
    return { ok: false, error: "Error de red llamando a la IA." };
  }

  if (!aiResponse?.proposed) {
    return { ok: false, error: "La IA devolvió una respuesta inválida." };
  }

  const { error: updErr } = await supabase
    .from("workout_blocks")
    .update({
      progression_rules: aiResponse.proposed as unknown as Record<string, unknown>,
      progression_proposal_source: "ai",
      progression_rules_accepted_at: null,
    })
    .eq("id", blockId);

  if (updErr) {
    console.error("[requestAiProgressionProposal] persist:", updErr);
    return { ok: false, error: "No se pudo guardar la propuesta." };
  }

  updateTag(`library:blocks:${loaded.userId}`);
  revalidatePath(pathFor(blockId), "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* updateBlockWarmupCooldown                                                    */
/* -------------------------------------------------------------------------- */

const updateWarmupCooldownSchema = z.object({
  blockId: z.number().int().positive(),
  default_warmup_session_id: optionalUuidOrNull,
  default_cooldown_session_id: optionalUuidOrNull,
  /** `workout_blocks.is_whole_workout` — ver el bloque de doctrina de abajo. */
  is_whole_workout: z.boolean().optional(),
});

/**
 * Persists the default warmup and/or cooldown session IDs on a block.
 * Pass `null` to clear a field; pass `undefined` / omit to leave it unchanged.
 *
 * ── POR QUÉ AQUÍ SÍ SE TOCAN LOS BLOQUES CANÓNICOS (2026-08-17) ─────────────
 * Medido en BD: **50 bloques canónicos de natación** no podían recibir
 * calentamiento porque esta action los rechazaba. El agente los proponía, la
 * pieza se guardaba en la biblioteca… y no había forma de engancharla. El
 * `attach_warning` de `saveWarmupsToLibrary` existe justo por eso.
 *
 * Se estudiaron los tres caminos y se elige el tercero:
 *
 *  a) FORKEAR AL TOCAR (lo que hace la hoja de celda al editar contenido).
 *     Descartado: duplicar el bloque lo saca de su familia (`family_id`,
 *     `canonical_block_id`), le clona su escalera de peldaños y deja dos filas
 *     donde había una — una intervención enorme para colgar un puntero.
 *  b) DECIRLE EN PANTALLA QUE NO SE PUEDE. Es lo que ya pasaba, y es justo lo
 *     que hay que quitar: 50 bloques del catálogo sin forma de calentar.
 *  c) PERMITIR **SOLO LA ASOCIACIÓN** EN CANÓNICOS. ← esta.
 *
 * Por qué (c) es segura y no una grieta:
 *  · ⚠️ **ESTA VIÑETA ERA FALSA Y SE COMPROBÓ EL 2026-08-29.** Decía: «La base
 *    de datos YA lo permite: la policy `workout_blocks_write_coach` (migración
 *    20260603130000) autoriza a cualquier coach a escribir en CUALQUIER fila,
 *    canónica incluida». Esa policy NO EXISTE en producción. Leídas las de
 *    `workout_blocks`, la única de UPDATE es `workout_blocks_update_own`
 *    —`owner_user_id = auth.uid()`, con el mismo `with check`—, y a un canónico
 *    (`owner_user_id IS NULL`) no le deja pasar. La de SELECT sí es `true`, así
 *    que el bloque se LEE y no se ESCRIBE.
 *    Consecuencia medida: el veto de aplicación se quitó aquí, el de la base
 *    nunca se abrió, y como Postgres no da error al negar un UPDATE —deja la
 *    sentencia en cero filas—, la asociación se contaba como hecha. Los 50
 *    bloques canónicos de natación que esto venía a desbloquear **siguen sin
 *    poder recibir calentamiento**; lo único que cambió es que ahora se dice.
 *    Abrir la policy es decisión suya y no se hace desde aquí: RLS es por FILA,
 *    de modo que dejar escribir el puntero deja escribir también el contenido
 *    del bloque canónico, que es justo lo que «canónico» protege. Hace falta
 *    elegir mecanismo (columnas concretas con `GRANT`, o una función
 *    `security definer` que solo toque los dos punteros).
 *  · Lo que «canónico» protege es el CONTENIDO del bloque — su estructura, sus
 *    peldaños, su regla de escalado —, que es lo que la propagación reescribe y
 *    lo que comparten todos. `default_warmup_session_id` no es contenido: es un
 *    PUNTERO a otra pieza. Asociar un calentamiento no cambia ni un carácter del
 *    bloque, y quitarlo se deshace poniendo el selector en «Sin calentamiento».
 *  · Las otras tres actions de este fichero (aceptar, rechazar y pedir reglas de
 *    progresión) SÍ tocan contenido y siguen rechazando los canónicos: la
 *    excepción es de esta sola action, no del fichero.
 *
 * ── «ESTE BLOQUE ES EL ENTRENO COMPLETO» (2026-08-29) ───────────────────────
 * `is_whole_workout` y las dos piezas no pueden contradecirse: la restricción
 * `workout_blocks_entreno_completo_sin_piezas` lo impide en la base. Así que
 * esta action MANTIENE la coherencia en vez de dejar que la base rechace la
 * escritura con un error que nadie sabría leer:
 *
 *  · marcar el bloque como completo **suelta las dos piezas** (a NULL). Es la
 *    única dirección en la que se pierde algo, y por eso la pantalla pregunta
 *    antes, nombrando la pieza que se va a soltar: quitarle el calentamiento a
 *    un bloque que lo tiene es decisión suya, no efecto colateral de un clic.
 *  · elegir una pieza **desmarca** el bloque. Elegir un calentamiento ES decir
 *    que no es el entreno completo; obligarle a apagar antes un interruptor
 *    sería pedirle que diga dos veces lo mismo.
 *  · pedir las dos cosas a la vez en la MISMA llamada es una contradicción y se
 *    rechaza: no hay forma de adivinar cuál de las dos quería.
 */
export async function updateBlockWarmupCooldown(input: {
  blockId: number;
  default_warmup_session_id?: string | null;
  default_cooldown_session_id?: string | null;
  is_whole_workout?: boolean;
}): Promise<SimpleResult> {
  const parsed = updateWarmupCooldownSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos." };
  const { blockId } = parsed.data;

  const marcaCompleto = parsed.data.is_whole_workout;
  const piezaPedida =
    parsed.data.default_warmup_session_id != null ||
    parsed.data.default_cooldown_session_id != null;

  if (marcaCompleto === true && piezaPedida) {
    return {
      ok: false,
      error:
        "Un bloque no puede ser el entreno completo y llevar calentamiento a la vez. Elige una de las dos cosas.",
    };
  }

  const loaded = await loadOwnedBlock(blockId, { permitirCanonico: true });
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const { supabase } = loaded;

  const updates: Record<string, unknown> = {};
  if (parsed.data.default_warmup_session_id !== undefined) {
    updates.default_warmup_session_id = parsed.data.default_warmup_session_id;
  }
  if (parsed.data.default_cooldown_session_id !== undefined) {
    updates.default_cooldown_session_id = parsed.data.default_cooldown_session_id;
  }
  if (marcaCompleto !== undefined) {
    updates.is_whole_workout = marcaCompleto;
    if (marcaCompleto) {
      // Soltar las dos piezas es lo que exige la restricción de la base. La
      // pantalla ya ha preguntado nombrándolas.
      updates.default_warmup_session_id = null;
      updates.default_cooldown_session_id = null;
    }
  } else if (piezaPedida) {
    // Elegir una pieza desmarca el bloque. Se escribe siempre (no solo cuando
    // estaba marcado) porque leer antes para decidirlo sería un viaje de más
    // para escribir el mismo `false`.
    updates.is_whole_workout = false;
  }

  if (Object.keys(updates).length === 0) {
    return { ok: true };
  }

  /* ── EL `select` NO ES DECORATIVO: SIN ÉL, ESTA ACTION MIENTE ──────────────
     RLS no devuelve error cuando no te deja escribir: deja la sentencia en CERO
     FILAS y responde 200. Sin pedir de vuelta lo escrito, `updErr` viene a null
     y esta action contesta «ok» a una escritura que no ha ocurrido.

     No es teórico, está medido (2026-08-29): el reparto de `/library/reparto`
     escribió 116 bloques de natación, la pantalla dijo «Listo: 116» y **30 no se
     habían tocado** — los 30 canónicos, entre ellos los 20 de natación·Z4, que
     son justamente los que nadie discute que necesitan calentamiento. El
     docblock de arriba da por hecho que la policy `workout_blocks_write_coach`
     autoriza a cualquier coach a escribir en filas canónicas; en producción esa
     policy NO EXISTE. La única de UPDATE es `workout_blocks_update_own`, con
     `owner_user_id = auth.uid()`, que a un canónico (`owner_user_id IS NULL`) no
     le deja pasar. El veto de aplicación se quitó el 2026-08-17 y el de la base
     nunca se abrió.

     Abrir esa policy es una decisión suya, no de esta action. Lo que sí es un
     fallo sin decisión que tomar es CONTARLO COMO HECHO: es el mismo patrón
     catalogado como P0 en este repositorio —«la consulta falló» mostrado como
     «no hay datos»— y aquí sale más caro, porque quien lo lee cree que el
     catálogo ya está enganchado. */
  const { data: filasEscritas, error: updErr } = await supabase
    .from("workout_blocks")
    .update(updates)
    .eq("id", blockId)
    .select("id");

  if (updErr) {
    console.error("[updateBlockWarmupCooldown] update:", updErr);
    return { ok: false, error: "No se pudo guardar el calentamiento/vuelta a la calma." };
  }

  if (!filasEscritas || filasEscritas.length === 0) {
    console.error(
      `[updateBlockWarmupCooldown] 0 filas escritas en el bloque ${blockId} (RLS)`,
    );
    return {
      ok: false,
      error:
        "No se ha podido guardar: la base de datos no deja escribir en este bloque. Si es del catálogo compartido, hoy no admite calentamiento.",
    };
  }

  updateTag(`library:blocks:${loaded.userId}`);
  revalidatePath(pathFor(blockId), "page");
  return { ok: true };
}
