"use server";

/**
 * Server actions para la UI "Adaptar a todos los niveles" (biblioteca).
 *
 * El MOTOR ya vive en `lib/library/propagate-family.ts`: al guardar la semilla
 * en el nivel del AUTOR (Miguel: nado N8, carrera N6) la propagación deriva los
 * 10 niveles en ambas direcciones. Hoy eso ocurre en silencio al guardar. Estas
 * dos actions lo hacen EXPLÍCITO y REVISABLE desde un botón sobre un entreno:
 *
 *   - `getAdaptPreview`  → LEE (sin propagar) los 10 niveles del entreno del coach
 *                          + resuelve en qué nivel ancla → estado "antes".
 *   - `adaptToAllLevels` → dispara `propagateFamily` anclado en el nivel del autor
 *                          (reusa `resolveOrCreateFamily` + `propagateFamily`, NO
 *                          reescribe su lógica) y RELEE los 10 niveles → "después".
 *
 * Ambas reutilizan un lector de coordenada; no tocan el escalado
 * (`default-scaling-rule.ts` / `block-resolver.ts`).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { extractDisplayName } from "@/lib/library/display-name";
import { resolveOrCreateFamily } from "@/lib/library/resolve-or-create-family";
import { propagateFamily, previewPropagationDeletions } from "@/lib/library/propagate-family";

type SupabaseServer = Awaited<ReturnType<typeof createClient>>;

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Códigos de error que la UI trata como ESTADO accionable (no como toast de
 * fallo genérico):
 *
 * - `no_scaling_rule`: la familia no tiene regla de escalado calibrada. No se
 *   propagó nada — propagar así sobrescribiría los 10 niveles con una escalera
 *   genérica. Viene de `propagateFamily` (contención de pérdida de datos).
 */
export type AdaptErrorCode = "no_scaling_rule";

export type AdaptActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: AdaptErrorCode };

/** Un nivel (N1..N10) tal como se muestra en el preview. */
export interface AdaptLevelPreview {
  level_n: number;
  /** Textos de los peldaños de ese nivel (vacío si el nivel aún no existe). */
  peldanos: string[];
  /** El nivel es un override fijado (`level_locked`) → la propagación lo respeta. */
  locked: boolean;
  /** Es el nivel del AUTOR (la semilla desde la que se propaga). */
  is_anchor: boolean;
  /** Existe un bloque para este nivel en el catálogo del coach. */
  exists: boolean;
}

/**
 * Un peldaño derivado que "Adaptar a todos los niveles" BORRARÍA ahora mismo
 * si el coach confirma (ver `previewPropagationDeletions` en
 * `lib/library/propagate-family.ts`, paso 5d del motor). El diálogo lo usa
 * para exigir una confirmación explícita ANTES de propagar — el motor borra
 * en silencio, así que quien dispara la acción debe enseñar la pérdida.
 */
export interface AdaptPendingDeletion {
  level_n: number;
  variation_index: number;
  /** Notación del peldaño, para que el coach lo reconozca antes de perderlo. */
  text: string;
}

export interface AdaptPreviewData {
  /** Nivel del autor en esta disciplina (semilla de la propagación). */
  anchor_level: number;
  discipline_code: string;
  /** Nombre legible de la disciplina (p.ej. "Natación"). */
  discipline_label: string;
  zone_code: string;
  /** Nombre del entreno (para encabezar el preview). */
  block_name: string;
  /** El coach tiene una semilla en SU nivel (condición para poder adaptar). */
  seed_exists: boolean;
  /** Los 10 niveles ordenados N1..N10 (el preview los pinta de N10 a N1). */
  levels: AdaptLevelPreview[];
  /**
   * Peldaños que se PERDERÍAN ahora mismo si el coach confirma la
   * propagación. Vacío cuando no hay pérdida real — incluye el caso en que la
   * familia no tiene `scaling_rule` calibrada, porque entonces el motor
   * ABORTA antes de llegar a borrar nada (ver NO_SCALING_RULE_MESSAGE): no
   * hay nada real que avisar.
   */
  pending_deletions: AdaptPendingDeletion[];
  /**
   * ¿Está calibrada la regla de escalado de la familia? Sin ella,
   * `propagateFamily` ABORTA y no escribe ni un nivel.
   *
   * Viaja hasta el preview porque hasta el 2026-08-17 NO lo hacía y el diálogo
   * mentía: enumeraba los nueve niveles que iba a generar —con su notación
   * concreta y un «SIN GENERAR · se generará al adaptar»— sobre una acción que
   * escribiría CERO. Medido: 30 de 44 familias no tienen regla, así que la
   * promesa era falsa en dos de cada tres. Y el dato ya se calculaba aquí
   * (`familyHasScalingRule`, dentro de `resolvePendingDeletions`) y se tiraba:
   * el entrenador solo se enteraba DESPUÉS de pulsar.
   */
  familia_calibrada: boolean;
}

export interface AdaptResultData extends AdaptPreviewData {
  /** Resultado de la propagación que se acaba de disparar. */
  family: {
    family_id: string;
    levels_written: number;
    levels_skipped: number;
  };
}

/* -------------------------------------------------------------------------- */
/* Schema                                                                      */
/* -------------------------------------------------------------------------- */

const blockRefSchema = z.object({
  block_id: z.number().int().positive(),
});

export type AdaptBlockRefInput = z.input<typeof blockRefSchema>;

/* -------------------------------------------------------------------------- */
/* Helpers (lectura de coordenada + nivel ancla + niveles del coach)          */
/* -------------------------------------------------------------------------- */

interface BlockCoord {
  block_id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  discipline_code: string;
  discipline_label: string;
  zone_code: string;
  block_name: string;
}

/** Relación embebida de PostgREST: objeto, array o null. */
function pickEmbed<T>(e: T | T[] | null | undefined): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/**
 * Carga la coordenada (discipline/zone/objective) + etiquetas legibles del
 * bloque. Devuelve null si el bloque no existe o le falta la coordenada.
 */
async function loadBlockCoord(
  supabase: SupabaseServer,
  blockId: number,
): Promise<BlockCoord | null> {
  const { data: blockRaw } = await supabase
    .from("workout_blocks")
    .select(
      "id, name, discipline_id, zone_id, objective_id, notes, disciplines(code, name), zones(code)",
    )
    .eq("id", blockId)
    .maybeSingle();

  // Las relaciones embebidas de PostgREST pueden llegar como objeto o array;
  // se castea la fila completa (mismo patrón que blocks/[blockId]/page.tsx).
  const block = blockRaw as unknown as {
    id: number;
    name: string | null;
    discipline_id: number | null;
    zone_id: number | null;
    objective_id: number | null;
    notes: string | null;
    disciplines: { code: string; name: string } | { code: string; name: string }[] | null;
    zones: { code: string } | { code: string }[] | null;
  } | null;

  if (
    !block ||
    block.discipline_id == null ||
    block.zone_id == null ||
    block.objective_id == null
  ) {
    return null;
  }

  const disc = pickEmbed(block.disciplines);
  const zone = pickEmbed(block.zones);

  return {
    block_id: block.id,
    discipline_id: block.discipline_id,
    zone_id: block.zone_id,
    objective_id: block.objective_id,
    discipline_code: disc?.code ?? "",
    discipline_label: disc?.name ?? disc?.code ?? "",
    zone_code: zone?.code ?? "",
    // Con `name`: es el mismo cómputo que la ficha y la migaja de pan. Sin
    // él, el diálogo de adaptar a niveles llamaba al bloque por la primera
    // línea de sus notas mientras la pantalla de detrás lo llamaba por su
    // nombre — dos nombres para el mismo bloque en la misma pantalla.
    block_name: extractDisplayName(block.notes, `Bloque #${block.id}`, block.name),
  };
}

/**
 * Resuelve el nivel ANCLA del autor en una disciplina: el nivel del propio coach
 * (vía `athletes.user_id = owner`) en esa disciplina. Misma cadena y mismo
 * FALLBACK a 10 que `resolveAuthorAnchorLevel` en catalog-cell-actions.ts (la
 * lógica de la propagación no se toca; esto es una lectura espejo para la UI).
 */
async function resolveAnchorLevel(
  supabase: SupabaseServer,
  ownerUserId: string,
  disciplineId: number,
): Promise<number> {
  try {
    const { data: selfAthletes } = await supabase
      .from("athletes")
      .select("id")
      .eq("user_id", ownerUserId)
      .limit(1);
    const athleteId = selfAthletes?.[0]?.id;
    if (!athleteId) return 10;

    const { data: adl } = await supabase
      .from("athlete_discipline_levels")
      .select("level_id")
      .eq("athlete_id", athleteId)
      .eq("discipline_id", disciplineId)
      .maybeSingle();
    if (!adl?.level_id) return 10;

    const { data: lvl } = await supabase
      .from("athlete_levels")
      .select("n")
      .eq("id", adl.level_id)
      .maybeSingle();
    const n = lvl?.n;
    if (typeof n !== "number" || n < 1 || n > 10) return 10;
    return n;
  } catch (err) {
    console.error("[resolveAnchorLevel]", err);
    return 10;
  }
}

interface CoordLevels {
  levels: AdaptLevelPreview[];
  /** block_id de la semilla del coach en el nivel ancla (null si no existe). */
  seedBlockId: number | null;
}

/**
 * Lee los 10 niveles del coach para una coordenada (discipline × zone ×
 * objective), rellenando con `exists:false` los que aún no existen. Marca el
 * nivel ancla y devuelve el block_id de la semilla (para propagar).
 */
async function readCoordLevels(
  supabase: SupabaseServer,
  ownerUserId: string,
  coord: Pick<BlockCoord, "discipline_id" | "zone_id" | "objective_id">,
  anchorLevel: number,
): Promise<CoordLevels> {
  // Niveles canónicos N1..N10.
  const { data: levelRows } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .lte("n", 10)
    .order("n", { ascending: true });
  const levels = (levelRows ?? []).filter((l) => l.n >= 1 && l.n <= 10);

  // Bloques del coach para esta coordenada (todos los niveles que existan).
  const { data: blocks } = await supabase
    .from("workout_blocks")
    .select("id, level_id, level_locked")
    .eq("discipline_id", coord.discipline_id)
    .eq("zone_id", coord.zone_id)
    .eq("objective_id", coord.objective_id)
    .eq("owner_user_id", ownerUserId);

  const blockByLevelId = new Map<number, { id: number; level_locked: boolean }>();
  for (const b of blocks ?? []) {
    blockByLevelId.set(b.level_id, { id: b.id, level_locked: b.level_locked });
  }

  // Peldaños (workouts) de esos bloques, ordenados por variation_index.
  const blockIds = (blocks ?? []).map((b) => b.id);
  const peldanosByBlock = new Map<number, string[]>();
  if (blockIds.length > 0) {
    const { data: workoutRows } = await supabase
      .from("workouts")
      .select("block_id, variation_index, description")
      .in("block_id", blockIds)
      .order("variation_index", { ascending: true });
    for (const w of workoutRows ?? []) {
      const text = (w.description ?? "").trim();
      if (!text) continue;
      const list = peldanosByBlock.get(w.block_id) ?? [];
      list.push(text);
      peldanosByBlock.set(w.block_id, list);
    }
  }

  const anchorLevelId = levels.find((l) => l.n === anchorLevel)?.id ?? null;
  const seedBlockId =
    anchorLevelId != null ? (blockByLevelId.get(anchorLevelId)?.id ?? null) : null;

  const out: AdaptLevelPreview[] = levels.map((l) => {
    const block = blockByLevelId.get(l.id);
    return {
      level_n: l.n,
      peldanos: block ? (peldanosByBlock.get(block.id) ?? []) : [],
      locked: block?.level_locked ?? false,
      is_anchor: l.n === anchorLevel,
      exists: !!block,
    };
  });

  return { levels: out, seedBlockId };
}

/* -------------------------------------------------------------------------- */
/* Preview de la pérdida — qué peldaños BORRARÍA propagar ahora mismo          */
/* -------------------------------------------------------------------------- */

/**
 * ¿Tiene esta coordenada una familia con `scaling_rule` YA calibrada? Si no la
 * tiene (o la familia ni siquiera existe todavía), `propagateFamily` ABORTA
 * antes de llegar al paso de borrado (contención de `no_scaling_rule`, ver
 * NO_SCALING_RULE_MESSAGE) — así que calcular una pérdida en ese caso sería
 * una falsa alarma: nada se tocaría. Mismo criterio de unicidad que
 * `resolveOrCreateFamily` (discipline_id, zone_id, objective_id,
 * owner_user_id — la UNIQUE constraint real de `workout_families`).
 */
async function familyHasScalingRule(
  supabase: SupabaseServer,
  coord: Pick<BlockCoord, "discipline_id" | "zone_id" | "objective_id">,
  ownerUserId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("workout_families")
    .select("scaling_rule")
    .eq("discipline_id", coord.discipline_id)
    .eq("zone_id", coord.zone_id)
    .eq("objective_id", coord.objective_id)
    .eq("owner_user_id", ownerUserId)
    .maybeSingle();
  return data?.scaling_rule != null;
}

/**
 * Envuelve `previewPropagationDeletions` con el gate de `familyHasScalingRule`
 * (sin regla calibrada, propagar no borra nada — ver arriba) y mapea al shape
 * snake_case que consume el diálogo. Sin semilla en el nivel ancla → `[]`
 * (todavía no hay nada que propagar, así que nada que perder).
 */
async function resolvePendingDeletions(
  supabase: SupabaseServer,
  coord: BlockCoord,
  ownerUserId: string,
  anchorLevel: number,
  seedBlockId: number | null,
): Promise<AdaptPendingDeletion[]> {
  if (seedBlockId == null) return [];
  const hasRule = await familyHasScalingRule(supabase, coord, ownerUserId);
  if (!hasRule) return [];

  const { deletions } = await previewPropagationDeletions(supabase, {
    disciplineId: coord.discipline_id,
    zoneId: coord.zone_id,
    objectiveId: coord.objective_id,
    ownerUserId,
    anchorBlockId: seedBlockId,
    anchorLevel,
  });

  return deletions.map((d) => ({
    level_n: d.levelN,
    variation_index: d.variationIndex,
    text: d.text,
  }));
}

/* -------------------------------------------------------------------------- */
/* getAdaptPreview — estado "antes" (lectura, sin propagar)                    */
/* -------------------------------------------------------------------------- */

/**
 * Lee los 10 niveles actuales del coach para el entreno del bloque dado y
 * resuelve el nivel ancla. NO dispara la propagación — es el estado inicial
 * que ve el coach al abrir el diálogo.
 */
export async function getAdaptPreview(
  input: AdaptBlockRefInput,
): Promise<AdaptActionResult<AdaptPreviewData>> {
  const user = await requireUser();
  const parsed = blockRefSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  try {
    const supabase = await createClient();
    const coord = await loadBlockCoord(supabase, parsed.data.block_id);
    if (!coord) {
      return { ok: false, error: "No se encontró el entreno o le falta la coordenada." };
    }

    const anchorLevel = await resolveAnchorLevel(supabase, user.id, coord.discipline_id);
    const { levels, seedBlockId } = await readCoordLevels(
      supabase,
      user.id,
      coord,
      anchorLevel,
    );
    const [pendingDeletions, familiaCalibrada] = await Promise.all([
      resolvePendingDeletions(supabase, coord, user.id, anchorLevel, seedBlockId),
      familyHasScalingRule(supabase, coord, user.id),
    ]);

    return {
      ok: true,
      data: {
        familia_calibrada: familiaCalibrada,
        anchor_level: anchorLevel,
        discipline_code: coord.discipline_code,
        discipline_label: coord.discipline_label,
        zone_code: coord.zone_code,
        block_name: coord.block_name,
        seed_exists: seedBlockId != null,
        levels,
        pending_deletions: pendingDeletions,
      },
    };
  } catch (err) {
    console.error("[getAdaptPreview]", err);
    return { ok: false, error: "No se pudo cargar el preview de niveles." };
  }
}

/* -------------------------------------------------------------------------- */
/* adaptToAllLevels — dispara la propagación anclada + estado "después"        */
/* -------------------------------------------------------------------------- */

/**
 * Dispara la propagación de la familia anclada en el nivel del autor y RELEE los
 * 10 niveles resultantes. Reutiliza el motor existente
 * (`resolveOrCreateFamily` + `propagateFamily`) sin reescribir su lógica.
 *
 * Requiere que el coach tenga una semilla en SU nivel (nivel ancla). Si no la
 * tiene, devuelve un error legible (empty state en el cliente).
 *
 * También puede devolver `code: "no_scaling_rule"`: la familia no tiene regla de
 * escalado calibrada y el motor abortó SIN escribir nada (el cliente lo pinta
 * como estado explicativo, no como fallo).
 */
export async function adaptToAllLevels(
  input: AdaptBlockRefInput,
): Promise<AdaptActionResult<AdaptResultData>> {
  const user = await requireUser();
  const parsed = blockRefSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  try {
    const supabase = await createClient();
    const coord = await loadBlockCoord(supabase, parsed.data.block_id);
    if (!coord) {
      return { ok: false, error: "No se encontró el entreno o le falta la coordenada." };
    }

    const anchorLevel = await resolveAnchorLevel(supabase, user.id, coord.discipline_id);

    // Localizar la semilla del coach en su nivel (la que se propaga).
    const before = await readCoordLevels(supabase, user.id, coord, anchorLevel);
    if (before.seedBlockId == null) {
      return {
        ok: false,
        error: `Todavía no has creado este entreno a tu nivel N${anchorLevel}. Créalo en la hoja del catálogo y luego adáptalo a todos los niveles.`,
      };
    }

    // 1. Resolver / crear la familia anclando la semilla como canónico.
    const familyResult = await resolveOrCreateFamily(supabase, {
      disciplineId: coord.discipline_id,
      zoneId: coord.zone_id,
      objectiveId: coord.objective_id,
      ownerUserId: user.id,
      canonicalBlockId: before.seedBlockId,
    });
    if (!familyResult.ok) {
      return { ok: false, error: familyResult.error };
    }

    // 2. Propagar en ambas direcciones desde el nivel del autor.
    const propResult = await propagateFamily(familyResult.familyId, supabase, {
      methodologyCode: null,
      phaseCode: null,
      anchorLevel,
    });
    if (!propResult.ok) {
      // `no_scaling_rule` NO es un fallo técnico: la familia no está calibrada y
      // la propagación se abortó a propósito SIN escribir nada. Se propaga el
      // código para que el diálogo lo pinte como estado explicativo en vez de
      // como un toast de error.
      return { ok: false, error: propResult.error, code: propResult.code };
    }

    // 3. Releer los 10 niveles ya materializados.
    const after = await readCoordLevels(supabase, user.id, coord, anchorLevel);
    // Recalcula la pérdida SOBRE EL ESTADO NUEVO (debería salir vacía: la
    // propagación que se acaba de ejecutar ya sincronizó la espina). Se
    // recomputa en vez de reutilizar el "antes" para que el shape de
    // AdaptResultData siga siendo honesto si algo quedó pendiente (p.ej. un
    // nivel bloqueado con peldaños que ya no cuadran).
    const pendingDeletions = await resolvePendingDeletions(
      supabase,
      coord,
      user.id,
      anchorLevel,
      after.seedBlockId,
    );

    // Refrescar las vistas que leen del catálogo.
    revalidatePath("/library", "page");
    revalidatePath(`/library/blocks/${parsed.data.block_id}`);

    return {
      ok: true,
      data: {
        // Si la propagación ha llegado hasta aquí, la regla existía: sin ella
        // `propagateFamily` habría abortado antes.
        familia_calibrada: true,
        anchor_level: anchorLevel,
        discipline_code: coord.discipline_code,
        discipline_label: coord.discipline_label,
        zone_code: coord.zone_code,
        block_name: coord.block_name,
        seed_exists: true,
        levels: after.levels,
        pending_deletions: pendingDeletions,
        family: {
          family_id: familyResult.familyId,
          levels_written: propResult.levelsWritten,
          levels_skipped: propResult.levelsSkipped,
        },
      },
    };
  } catch (err) {
    console.error("[adaptToAllLevels]", err);
    return { ok: false, error: "No se pudo adaptar el entreno a todos los niveles." };
  }
}
