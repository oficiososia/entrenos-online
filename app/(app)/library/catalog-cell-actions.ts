"use server";

/**
 * Server actions de edición de la matriz del catálogo: guardar o vaciar una casilla
 * (upsertCatalogCell, clearCatalogCell y sus versiones por lote), fijar la escalera
 * (setCatalogLadder) y bloquear niveles o peldaños (toggleLevelLock,
 * togglePeldanoLock). Invalidan la caché de la biblioteca con `updateTag`.
 *
 * Las llaman components/library/catalog-sheet.tsx, cell-levels-screen.tsx y
 * editor-casilla.tsx; también las importan lib/ai/library-write-tools.ts y
 * app/(app)/library/family-actions.ts.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_LEVELS,
} from "@/lib/library/catalog-scaffold";
import {
  upsertCellCore,
  upsertCellsBatchCore,
  clearCellCore,
  clearCellsBatchCore,
  setLadderCore,
  resolveCellIds,
  markBlockLevelLocked,
  markPeldanoLocked,
  unlockBlockLevel,
  unlockPeldano,
  readableSupabaseError,
  etiquetarCeldasOmitidas,
  type CellCoord,
  type CoreResult,
} from "@/lib/library/catalog-cell-core";
import { resolveOrCreateFamily } from "@/lib/library/resolve-or-create-family";
import { propagateFamily } from "@/lib/library/propagate-family";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | {
      ok: false;
      error: string;
      /**
       * GUARDAR NO DESTRUYE (lib/workouts/structure-loss.ts): el guardado se ha
       * parado porque habría reducido lo que ya estaba guardado. `error` ya
       * lleva el número; esto deja a la UI ofrecer "guardar igualmente"
       * (`confirmar_perdida: true`) sin tener que parsear el mensaje.
       */
      perdida?: { resumen: string; metros: number; series: number; pasos: number };
    };

/* -------------------------------------------------------------------------- */
/* Schemas                                                                     */
/* -------------------------------------------------------------------------- */

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
const ZONE_CODES = SCAFFOLD_ZONE_CODES as readonly string[];
const OBJECTIVE_CODES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [string, ...string[]];

const cellCoordSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
  level_n: z
    .number()
    .int()
    .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n), {
      message: "Nivel fuera de rango",
    }),
});

/**
 * GUARDAR NO DESTRUYE — el "sí, quiero perderlo" del entrenador.
 *
 * Vive en el esquema de cada acción de guardado (celda, lote, escalera) y NO
 * en el núcleo: el núcleo mide y para; QUIÉN puede levantar el freno es una
 * decisión de esta frontera. Sin el flag, un guardado que reduzca la
 * estructura guardada se para y devuelve cuánto se perdería.
 */
const confirmarPerdidaSchema = z.boolean().optional();

const upsertCellSchema = cellCoordSchema.extend({
  text: z.string().trim().min(1, "Escribe el contenido de la celda").max(4000),
  name: z.string().trim().max(120).optional(),
  confirmar_perdida: confirmarPerdidaSchema,
});

const batchCellSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  cells: z
    .array(
      z.object({
        zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
        objective_code: z.enum(OBJECTIVE_CODES),
        level_n: z
          .number()
          .int()
          .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n)),
        text: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1, "No hay celdas que guardar")
    .max(400, "Demasiadas celdas en una sola operación"),
  confirmar_perdida: confirmarPerdidaSchema,
});

const batchClearSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  cells: z
    .array(
      z.object({
        zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
        objective_code: z.enum(OBJECTIVE_CODES),
        level_n: z.number().int(),
      }),
    )
    .min(1)
    .max(400),
});

const setLadderSchema = cellCoordSchema.extend({
  peldanos: z
    .array(
      z.object({
        peldano: z.number().int().min(1).max(12),
        text: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(12),
  confirmar_perdida: confirmarPerdidaSchema,
});

export type UpsertCatalogCellInput = z.input<typeof upsertCellSchema>;
export type ClearCatalogCellInput = z.input<typeof cellCoordSchema>;
export type UpsertCatalogCellsBatchInput = z.input<typeof batchCellSchema>;
export type ClearCatalogCellsBatchInput = z.input<typeof batchClearSchema>;
export type SetCatalogLadderInput = z.input<typeof setLadderSchema>;

/* -------------------------------------------------------------------------- */
/* Tipos de resultado extendidos (F3)                                         */
/* -------------------------------------------------------------------------- */

/** Resultado de una operación de celda con propagación opcional. */
export interface CellSaveData {
  block_id: number;
  /** Número de peldaños escritos (solo en setCatalogLadder). */
  count?: number;
  /**
   * Se ha guardado bien PERO conviene decirle algo. Hoy solo un caso: el texto
   * no había cambiado, al releerlo salía una estructura distinta de la
   * guardada y se ha CONSERVADO la guardada (ver `writeBaseVariation`). La
   * pantalla lo saca por `toast.warning` — `components/library/catalog-sheet.tsx`.
   */
  aviso?: string;
  /** Presente solo cuando se guardó N10 y se disparó la propagación. */
  family?: {
    family_id: string;
    levels_written: number;
    levels_skipped: number;
  };
}

/* -------------------------------------------------------------------------- */
/* Actions (thin: validar → auth → core → F3 branching → revalidate)          */
/* -------------------------------------------------------------------------- */

function bustCache(userId: string) {
  updateTag(`library:blocks:${userId}`);
  revalidatePath("/library", "page");
}

/* -------------------------------------------------------------------------- */
/* Lógica F3: nivel-ancla del autor → crear familia + propagar; resto → lock  */
/* -------------------------------------------------------------------------- */

/**
 * Determina el nivel ANCLA de la propagación: el nivel del propio AUTOR (vía
 * `athletes.user_id = owner`) en la disciplina del entreno. El autor mete los
 * entrenos A SU nivel (N8 nado, N6 carrera…), así que ese es el nivel que la
 * estructura semilla representa; la familia genera el resto en ambas direcciones.
 *
 * Cadena: `athletes.user_id = owner` → `athlete_discipline_levels(athlete_id,
 * discipline_id)` → `athlete_levels.n`. Si algún eslabón falta (el autor no es
 * atleta, no tiene nivel en esa disciplina, o el nivel cae fuera de 1..10),
 * devuelve **10** → FALLBACK al comportamiento histórico (semilla = N10), para
 * no romper nada.
 */
async function resolveAuthorAnchorLevel(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ownerUserId: string,
  coord: CellCoord,
): Promise<number> {
  try {
    // discipline_code → discipline_id
    const { data: disc } = await supabase
      .from("disciplines")
      .select("id")
      .eq("code", coord.discipline_code)
      .maybeSingle();
    if (!disc?.id) return 10;

    // owner (user) → su fila de atleta (self-athlete: athletes.user_id = owner)
    const { data: selfAthletes } = await supabase
      .from("athletes")
      .select("id")
      .eq("user_id", ownerUserId)
      .limit(1);
    const athleteId = selfAthletes?.[0]?.id;
    if (!athleteId) return 10;

    // nivel del atleta en ESA disciplina
    const { data: adl } = await supabase
      .from("athlete_discipline_levels")
      .select("level_id")
      .eq("athlete_id", athleteId)
      .eq("discipline_id", disc.id)
      .maybeSingle();
    if (!adl?.level_id) return 10;

    // level_id → n
    const { data: lvl } = await supabase
      .from("athlete_levels")
      .select("n")
      .eq("id", adl.level_id)
      .maybeSingle();
    const n = lvl?.n;
    if (typeof n !== "number" || n < 1 || n > 10) return 10;
    return n;
  } catch (err) {
    console.error("[resolveAuthorAnchorLevel]", err);
    return 10;
  }
}

/**
 * Después de que el bloque SEMILLA fue escrito (core OK), resuelve/crea la
 * familia y llama a propagateFamily anclando en el nivel del autor.
 *
 * @param supabase    - Cliente Supabase (server con cookies).
 * @param userId      - ID del coach/owner.
 * @param coord       - Coordenada de la celda (level_n === anchorLevel).
 * @param blockId     - ID del bloque semilla ya escrito.
 * @param anchorLevel - Nivel del autor en esta disciplina (semilla). Default 10.
 * @returns Datos de la familia + resultado de la propagación, o null si falló.
 */
async function handleCanonicalSave(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  coord: CellCoord,
  blockId: number,
  anchorLevel = 10,
): Promise<CellSaveData["family"] | null> {
  // Resolver IDs de coordenada (ya los tenemos del core, pero los re-resolvemos
  // para no cambiar la firma del core — cost mínimo, 1 query por tabla).
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return null;
  const { ids } = resolved;

  // 1. Resolver o crear la familia para esta coordenada.
  const familyResult = await resolveOrCreateFamily(supabase, {
    disciplineId: ids.discipline_id,
    zoneId: ids.zone_id,
    objectiveId: ids.objective_id,
    ownerUserId: userId,
    canonicalBlockId: blockId,
  });
  if (!familyResult.ok) return null;

  // 2. Disparar propagación (todos los niveles ≠ ancla desde la semilla).
  //    OJO: desde la contención, `propagateFamily` NO propaga si la familia no
  //    tiene `scaling_rule` calibrada (antes caía a `defaultScalingRule`, que
  //    ignora la estructura semilla y sobrescribiría el catálogo con valores
  //    genéricos). En ese caso devuelve ok:false SIN escribir nada y esta
  //    función devuelve null → la celda se guarda igual, simplemente no arrastra
  //    los otros niveles. El coach calibra la regla de la familia (F6) y
  //    re-propaga desde "Adaptar a todos los niveles".
  //    methodologyCode y phaseCode: no disponibles en la action de celda
  //    (requeriría pasar el contexto del macro activo) y hoy inertes.
  const propResult = await propagateFamily(familyResult.familyId, supabase, {
    methodologyCode: null,
    phaseCode: null,
    anchorLevel,
  });

  if (!propResult.ok) {
    // La propagación falló pero la familia ya existe — no fallamos la acción
    // principal (la semilla ya se guardó). Devolvemos null para que el caller
    // no incluya los datos de familia en la respuesta.
    return null;
  }

  return {
    family_id: familyResult.familyId,
    levels_written: propResult.levelsWritten,
    levels_skipped: propResult.levelsSkipped,
  };
}

/**
 * Después de que un bloque derivado (N1–N9) fue escrito, marca el bloque
 * como level_locked = true. Si también se escribieron peldaños (setCatalogLadder),
 * marca cada uno como peldano_locked = true.
 *
 * @param supabase  - Cliente Supabase.
 * @param blockId   - ID del bloque derivado escrito.
 * @param peldanoWorkoutIds - IDs de workouts escritos (solo en el caso de ladder).
 */
async function handleDerivedSave(
  supabase: Awaited<ReturnType<typeof createClient>>,
  blockId: number,
  peldanoWorkoutIds?: number[],
): Promise<CoreResult> {
  // Marcar el nivel completo como override manual. Si el lock falla NO lo
  // tragamos en silencio: un override que no cuaja dejaría la próxima
  // propagación pisando la edición del coach (P1-11).
  const lockLevel = await markBlockLevelLocked(supabase, blockId);
  if (!lockLevel.ok) return lockLevel;

  // Si se escribieron peldaños específicos, marcarlos individualmente.
  if (peldanoWorkoutIds?.length) {
    const results = await Promise.all(
      peldanoWorkoutIds.map((id) => markPeldanoLocked(supabase, id)),
    );
    const failed = results.find((r) => !r.ok);
    if (failed && !failed.ok) return failed;
  }
  return { ok: true, data: undefined };
}

/* -------------------------------------------------------------------------- */
/* upsertCatalogCell (texto único, variation_index=1)                          */
/* -------------------------------------------------------------------------- */

export async function upsertCatalogCell(
  input: UpsertCatalogCellInput,
): Promise<ActionResult<CellSaveData>> {
  const user = await requireUser();
  const parsed = upsertCellSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { text, name, confirmar_perdida, ...coord } = parsed.data;
  const supabase = await createClient();

  // try/catch: cualquier excepción (red, propagación, locks) se traduce a
  // { ok:false, error } para NO romper el contrato del resto del fichero — si
  // rompiera, el `if (!res.ok)` del cliente nunca se alcanza y "Guardando…"
  // queda colgado (P1-11).
  try {
    // 1. Escritura del bloque (núcleo sin cambios).
    // `coach_authored`: esta acción es la celda de la cuadrícula del catálogo —
    // el entrenador la ha tecleado. Ojo con el orden de los argumentos: `source`
    // va ANTES de `name`.
    const out = await upsertCellCore(supabase, user.id, coord as CellCoord, text, "coach_authored", name, {
      confirmarPerdida: confirmar_perdida,
    });
    if (!out.ok) return out;

    const blockId = out.data.block_id;
    let family: CellSaveData["family"] | undefined = undefined;

    // 2. Branching F3 — anclado en el nivel del AUTOR (no en N10 fijo).
    const anchorLevel = await resolveAuthorAnchorLevel(supabase, user.id, coord as CellCoord);
    if (coord.level_n === anchorLevel) {
      // RAMA NUEVA (anclaje): el autor guarda a SU nivel → es la semilla.
      // Crear/actualizar familia y propagar en ambas direcciones desde aquí.
      const famData = await handleCanonicalSave(supabase, user.id, coord as CellCoord, blockId, anchorLevel);
      if (famData) family = famData;
    } else {
      // No es el nivel del autor: override manual del nivel derivado.
      // Solo marcamos el bloque; la variation_index=1 (peldaño base) ya está en
      // la DB pero NO marcamos peldano_locked aquí porque upsertCellCore escribe
      // solo el bloque (no rota peldaños individuales con IDs recuperables sin
      // una query adicional). El lock de nivel es suficiente para el override:
      // la propagación ya respeta level_locked y no pisará este bloque.
      const derived = await handleDerivedSave(supabase, blockId);
      if (!derived.ok) return derived;
    }

    bustCache(user.id);
    return { ok: true, data: { block_id: blockId, family, ...(out.aviso ? { aviso: out.aviso } : {}) } };
  } catch (err) {
    console.error("[upsertCatalogCell]", err);
    return { ok: false, error: "No se pudo guardar la celda. Inténtalo de nuevo." };
  }
}

/* -------------------------------------------------------------------------- */
/* upsertCatalogCellsBatch (fill-down / paste / columna)                      */
/* -------------------------------------------------------------------------- */

export async function upsertCatalogCellsBatch(
  input: UpsertCatalogCellsBatchInput,
): Promise<ActionResult<{ count: number; omitidas?: number; aviso?: string }>> {
  const user = await requireUser();
  const parsed = batchCellSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const supabase = await createClient();
  const out = await upsertCellsBatchCore(
    supabase,
    user.id,
    parsed.data.discipline_code,
    parsed.data.cells,
    // `coach_authored`: fill-down / pegado. El texto salió de su teclado aunque
    // lo replique en 400 celdas — replicar no es generar.
    "coach_authored",
    { confirmarPerdida: parsed.data.confirmar_perdida },
  );
  if (!out.ok) return out;

  // Batch: no disparamos propagación aquí. Las celdas batch pueden ser de
  // cualquier nivel (fill-down incluye todos los niveles). Si el batch incluye
  // N10, la propagación se dispara en el próximo save individual de N10
  // (el fill-down copia notación idéntica, no establece una familia nueva).
  // Los derivados escritos en batch quedan sin level_locked (son celdas
  // independientes pre-familia, como el modelo anterior).
  // TODO F5: la migración retroactiva agrupará estos bloques en familias.

  bustCache(user.id);

  // GUARDAR NO DESTRUYE, en lote: las celdas que habrían perdido contenido se
  // han OMITIDO (no abortan el pegado entero). Se devuelven con nombre y
  // número para que la pantalla lo diga; guardarlas y callar no es una opción,
  // pero omitirlas y callar tampoco.
  const omitidas = out.data.omitidas ?? [];
  // Los dos avisos pueden coincidir en el mismo pegado (unas celdas omitidas
  // por pérdida, otras con la estructura conservada): se dicen los dos.
  const avisoOmitidas =
    omitidas.length > 0
      ? `${omitidas.length === 1 ? "1 celda no se ha guardado" : `${omitidas.length} celdas no se han guardado`} (${etiquetarCeldasOmitidas(omitidas)}): ${omitidas[0]!.perdida.resumen}`
      : null;
  const aviso = [avisoOmitidas, out.aviso].filter(Boolean).join(" ");
  return {
    ok: true,
    data: {
      count: out.data.count,
      ...(omitidas.length > 0 ? { omitidas: omitidas.length } : {}),
      ...(aviso ? { aviso } : {}),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* clearCatalogCell / clearCatalogCellsBatch                                  */
/* -------------------------------------------------------------------------- */

export async function clearCatalogCell(
  input: ClearCatalogCellInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = cellCoordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const supabase = await createClient();
  const out = await clearCellCore(supabase, parsed.data as CellCoord);
  if (out.ok) bustCache(user.id);
  return out;
}

export async function clearCatalogCellsBatch(
  input: ClearCatalogCellsBatchInput,
): Promise<ActionResult<{ count: number }>> {
  const user = await requireUser();
  const parsed = batchClearSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const supabase = await createClient();
  const out = await clearCellsBatchCore(
    supabase,
    parsed.data.discipline_code,
    parsed.data.cells,
  );
  if (out.ok) bustCache(user.id);
  return out;
}

/* -------------------------------------------------------------------------- */
/* setCatalogLadder (escalera de peldaños)                                    */
/* -------------------------------------------------------------------------- */

export async function setCatalogLadder(
  input: SetCatalogLadderInput,
): Promise<ActionResult<CellSaveData>> {
  const user = await requireUser();
  const parsed = setLadderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { peldanos, confirmar_perdida, ...coord } = parsed.data;
  const supabase = await createClient();

  // try/catch: cualquier excepción (red, propagación, locks) → { ok:false,
  // error }. Sin esto, una excepción rechaza la server action y el `if
  // (!res.ok)` de PeldanosEditor.save nunca se alcanza → "Guardando…" cuelga
  // sin toast de error (P1-11).
  try {
    // 1. Escritura del bloque y sus peldaños (núcleo sin cambios).
    // `coach_authored`: el editor de peldaños, escrito por él a mano.
    const out = await setLadderCore(supabase, user.id, coord as CellCoord, peldanos, "coach_authored", {
      confirmarPerdida: confirmar_perdida,
    });
    if (!out.ok) return out;

    const blockId = out.data.block_id;
    let family: CellSaveData["family"] | undefined = undefined;

    // 2. Branching F3 — anclado en el nivel del AUTOR (no en N10 fijo).
    const anchorLevel = await resolveAuthorAnchorLevel(supabase, user.id, coord as CellCoord);
    if (coord.level_n === anchorLevel) {
      // RAMA NUEVA (anclaje): el autor guarda a SU nivel → es la semilla.
      // Crear/actualizar familia y propagar en ambas direcciones desde aquí.
      const famData = await handleCanonicalSave(supabase, user.id, coord as CellCoord, blockId, anchorLevel);
      if (famData) family = famData;
    } else {
      // No es el nivel del autor: override manual con escalera → marcar el nivel
      // Y cada peldaño escrito. Necesitamos los IDs de los workouts recién escritos.
      const { data: writtenWorkouts, error: writtenErr } = await supabase
        .from("workouts")
        .select("id")
        .eq("block_id", blockId)
        .in("variation_index", peldanos.map((p) => p.peldano));
      if (writtenErr) {
        return { ok: false, error: readableSupabaseError(writtenErr.message) };
      }

      const peldanoIds = (writtenWorkouts ?? []).map((w) => w.id);
      const derived = await handleDerivedSave(supabase, blockId, peldanoIds);
      if (!derived.ok) return derived;
    }

    bustCache(user.id);
    return {
      ok: true,
      data: { block_id: blockId, count: out.data.count, family, ...(out.aviso ? { aviso: out.aviso } : {}) },
    };
  } catch (err) {
    console.error("[setCatalogLadder]", err);
    return { ok: false, error: "No se pudo guardar la escalera. Inténtalo de nuevo." };
  }
}

/* -------------------------------------------------------------------------- */
/* toggleLevelLock — desbloquear / fijar un nivel derivado (F4)               */
/* -------------------------------------------------------------------------- */

const toggleLevelLockSchema = z.object({
  block_id: z.number().int().positive(),
  locked: z.boolean(),
});

export type ToggleLevelLockInput = z.input<typeof toggleLevelLockSchema>;

/**
 * Alterna el `level_locked` de un bloque derivado (N1–N9).
 *
 * - `locked: true`  → fija el nivel (override manual; la propagación lo saltará).
 * - `locked: false` → desvincula el nivel (volverá a seguir N10 en la próxima propagación).
 *
 * Solo aplica a niveles derivados (N1–N9). N10 no tiene `level_locked` significativo.
 */
export async function toggleLevelLock(
  input: ToggleLevelLockInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = toggleLevelLockSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { block_id, locked } = parsed.data;
  const supabase = await createClient();

  const out = locked
    ? await markBlockLevelLocked(supabase, block_id)
    : await unlockBlockLevel(supabase, block_id);
  if (!out.ok) return out;

  bustCache(user.id);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* togglePeldanoLock — desbloquear / fijar un peldaño concreto (F4)           */
/* -------------------------------------------------------------------------- */

const togglePeldanoLockSchema = z.object({
  workout_id: z.number().int().positive(),
  locked: z.boolean(),
});

export type TogglePeldanoLockInput = z.input<typeof togglePeldanoLockSchema>;

/**
 * Alterna el `peldano_locked` de un workout (peldaño) concreto.
 *
 * - `locked: true`  → el peldaño está fijado; la propagación lo saltará.
 * - `locked: false` → el peldaño vuelve a seguir al canónico en la próxima propagación.
 */
export async function togglePeldanoLock(
  input: TogglePeldanoLockInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = togglePeldanoLockSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { workout_id, locked } = parsed.data;
  const supabase = await createClient();

  const out = locked
    ? await markPeldanoLocked(supabase, workout_id)
    : await unlockPeldano(supabase, workout_id);
  if (!out.ok) return out;

  bustCache(user.id);
  return { ok: true };
}
