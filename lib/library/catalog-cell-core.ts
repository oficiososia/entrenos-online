/**
 * Núcleo PURO de escritura del catálogo (sin "use server", sin auth, sin
 * revalidate de Next). Recibe un cliente Supabase (server con cookies o
 * service-role) y el userId. Lo usan las server actions
 * (app/(app)/library/catalog-cell-actions.ts) y el harness de integración
 * (scripts/eval/catalog-actions-integration.ts), para medir/blindar EXACTO la
 * ruta de escritura sin duplicar lógica.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import type { Database } from "@/lib/database.types";

type Db = SupabaseClient<Database>;

export type CoreResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface CellCoord {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
  level_n: number;
}

export interface PeldanoInput {
  peldano: number;
  text: string;
  /**
   * Eje PELDAÑO-SEMANA (doctrina-escalera.md §1): rampa semanal 1..3 hasta
   * el FINAL de este peldaño (`text`). Opcional para no romper llamadas
   * existentes (scripts/eval/catalog-actions-integration.ts, applyLadder en
   * catalog-sheet.tsx) que aún no la pasan. Cuando se pasa, SIEMPRE debe
   * incluir las 3 semanas (vacías o no) — ver `writeWeekSteps`: un texto
   * vacío BORRA la fila existente si la había (vacío ≠ error, pero SÍ es
   * instrucción de borrado explícita para que una semana que el coach
   * limpia no reaparezca fantasma tras refrescar).
   */
  weeks?: WeekStepInput[];
}

export interface WeekStepInput {
  week_in_meso: 1 | 2 | 3;
  text: string;
}

/* -------------------------------------------------------------------------- */
/* Helpers compartidos                                                         */
/* -------------------------------------------------------------------------- */

export function readableSupabaseError(message: string | undefined): string {
  if (!message) return "Error al guardar. Inténtalo de nuevo en unos minutos.";
  const lower = message.toLowerCase();
  if (lower.includes("duplicate") || lower.includes("unique"))
    return "Ya existe un registro con esos datos.";
  if (lower.includes("foreign key") || lower.includes("violates"))
    return "Alguno de los valores seleccionados no es válido.";
  if (lower.includes("permission") || lower.includes("rls"))
    return "No tienes permisos para editar el catálogo.";
  return "Error al guardar. Inténtalo de nuevo en unos minutos.";
}

function deriveTargets(summary: { total_distance_m: number; total_duration_s: number }) {
  return {
    targetVolumeMeters: summary.total_distance_m > 0 ? Math.round(summary.total_distance_m) : null,
    targetDurationSeconds:
      summary.total_distance_m === 0 && summary.total_duration_s > 0
        ? Math.round(summary.total_duration_s)
        : null,
  };
}

interface ParsedCell {
  structure: WorkoutStructure | null;
  status: "parsed" | "partial" | "unparsed";
  targetDurationSeconds: number | null;
  targetVolumeMeters: number | null;
}

function parseCell(text: string, disc: DisciplineCode): ParsedCell {
  const out: ParsedCell = {
    structure: null,
    status: "unparsed",
    targetDurationSeconds: null,
    targetVolumeMeters: null,
  };
  const pr = parseWorkoutDescription(text.trim(), disc);
  if ((pr.status === "parsed" || pr.status === "partial") && pr.structure) {
    out.structure = pr.structure;
    out.status = pr.status;
    const t = deriveTargets(summarizeWorkload(pr.structure));
    out.targetVolumeMeters = t.targetVolumeMeters;
    out.targetDurationSeconds = t.targetDurationSeconds;
  }
  return out;
}

interface CellIds {
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
}

export async function resolveCellIds(
  supabase: Db,
  coord: CellCoord,
): Promise<{ ok: true; ids: CellIds } | { ok: false; error: string }> {
  const { data: discRow, error: discErr } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", coord.discipline_code)
    .single();
  if (discErr || !discRow) return { ok: false, error: "Disciplina no válida." };

  const { data: zoneRow, error: zoneErr } = await supabase
    .from("zones")
    .select("id")
    .eq("code", coord.zone_code)
    .eq("discipline_id", discRow.id)
    .maybeSingle();
  if (zoneErr || !zoneRow) return { ok: false, error: `Zona ${coord.zone_code} no válida.` };

  const { data: objRow, error: objErr } = await supabase
    .from("objectives")
    .select("id")
    .eq("code", coord.objective_code)
    .maybeSingle();
  if (objErr || !objRow) return { ok: false, error: "Objetivo no válido." };

  const { data: levelRow, error: levelErr } = await supabase
    .from("athlete_levels")
    .select("id")
    .eq("n", coord.level_n)
    .maybeSingle();
  if (levelErr || !levelRow) return { ok: false, error: "Nivel no válido." };

  return {
    ok: true,
    ids: {
      discipline_id: discRow.id,
      zone_id: zoneRow.id,
      objective_id: objRow.id,
      level_id: levelRow.id,
    },
  };
}

/**
 * Upsert de una variación (workouts) por (block, variation_index). Devuelve
 * el `id` de la fila escrita — lo necesita `setLadderCore` para colgar la
 * rampa semanal (workout_week_steps.workout_id) del peldaño recién guardado
 * en la MISMA llamada, sin una query extra de resolución.
 */
async function writeBaseVariation(
  supabase: Db,
  blockId: number,
  variationIndex: number,
  description: string,
  status: string,
  structure: WorkoutStructure | null,
): Promise<{ ok: true; workoutId: number } | { ok: false; error: string }> {
  const { data: existing } = await supabase
    .from("workouts")
    .select("id")
    .eq("block_id", blockId)
    .eq("variation_index", variationIndex)
    .maybeSingle();
  const payload = {
    description,
    structure_status: status,
    structure: structure as never,
  };
  if (existing) {
    const { error } = await supabase.from("workouts").update(payload).eq("id", existing.id);
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    return { ok: true, workoutId: existing.id };
  }
  const { data: inserted, error } = await supabase
    .from("workouts")
    .insert({ block_id: blockId, variation_index: variationIndex, ...payload })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, error: readableSupabaseError(error?.message) };
  return { ok: true, workoutId: inserted.id };
}

/**
 * Reconcilia la rampa semanal (workout_week_steps) de UN peldaño ya escrito
 * contra las 3 semanas recibidas: upsert de las que traen texto, DELETE de
 * las que llegan vacías (si había fila). Así el guardado es WYSIWYG — una
 * semana que el coach borra y guarda no reaparece fantasma al refrescar
 * (vacío ≠ error, pero es una instrucción de borrado si antes había algo).
 */
async function writeWeekSteps(
  supabase: Db,
  workoutId: number,
  weeks: WeekStepInput[],
): Promise<string | null> {
  const toUpsert = weeks
    .filter((w) => w.text.trim().length > 0)
    .map((w) => ({
      workout_id: workoutId,
      week_in_meso: w.week_in_meso,
      description: w.text.trim(),
    }));
  const toClear = weeks.filter((w) => w.text.trim().length === 0).map((w) => w.week_in_meso);

  if (toUpsert.length > 0) {
    const { error } = await supabase
      .from("workout_week_steps")
      .upsert(toUpsert, { onConflict: "workout_id,week_in_meso" });
    if (error) return readableSupabaseError(error.message);
  }
  if (toClear.length > 0) {
    const { error } = await supabase
      .from("workout_week_steps")
      .delete()
      .eq("workout_id", workoutId)
      .in("week_in_meso", toClear);
    if (error) return readableSupabaseError(error.message);
  }
  return null;
}

/**
 * Linaje opcional de una variación insertada: enlaza la nueva fila con el
 * entreno de origen (`parent_workout_id`) y registra su procedencia (`source`:
 * 'coach' | 'llm_variation' | 'voice'). Se usa al APLICAR una variación
 * referenciada generada por el copiloto (REFERENCIA→MODIFICACIÓN).
 */
export interface VariationLineage {
  parent_workout_id?: number | null;
  source?: string | null;
}

/**
 * Inserta una VARIACIÓN NUEVA (variation_index = max+1) para un block,
 * escribiendo la `structure` DADA tal cual (sin re-parsear). No pisa ninguna
 * variación existente (en particular, no toca el canónico variation_index=1).
 * Devuelve el variation_index (y el id de la fila) insertado o un mensaje de
 * error. Acepta un `lineage` opcional (parent_workout_id/source) para ligar la
 * variación a su entreno de origen sin romper las llamadas que no lo pasan.
 */
async function insertNextVariation(
  supabase: Db,
  blockId: number,
  description: string,
  status: string,
  structure: WorkoutStructure | null,
  lineage?: VariationLineage,
): Promise<
  { ok: true; variation_index: number; workout_id: number } | { ok: false; error: string }
> {
  // Siguiente variation_index libre (max+1; 1 si el block aún no tiene ninguna).
  const { data: existing, error: maxErr } = await supabase
    .from("workouts")
    .select("variation_index")
    .eq("block_id", blockId)
    .order("variation_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (maxErr) return { ok: false, error: readableSupabaseError(maxErr.message) };

  const nextIndex = (existing?.variation_index ?? 0) + 1;
  const { data: inserted, error } = await supabase
    .from("workouts")
    .insert({
      block_id: blockId,
      variation_index: nextIndex,
      description,
      structure_status: status,
      structure: structure as never,
      // Solo se incluyen si el llamante pasa linaje (REFERENCIA→MODIFICACIÓN).
      ...(lineage?.parent_workout_id != null
        ? { parent_workout_id: lineage.parent_workout_id }
        : {}),
      ...(lineage?.source != null ? { source: lineage.source } : {}),
    })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, error: readableSupabaseError(error?.message) };
  return { ok: true, variation_index: nextIndex, workout_id: inserted.id };
}

/* -------------------------------------------------------------------------- */
/* upsert celda (1)                                                            */
/* -------------------------------------------------------------------------- */

export async function upsertCellCore(
  supabase: Db,
  userId: string,
  coord: CellCoord,
  text: string,
  name?: string,
): Promise<CoreResult<{ block_id: number }>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;

  const description = text.trim();
  const p = parseCell(description, coord.discipline_code);
  const blockName =
    name?.trim() || `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}`;

  const { data: blockRow, error: blockErr } = await supabase
    .from("workout_blocks")
    .upsert(
      {
        ...ids,
        name: blockName,
        target_duration_seconds: p.targetDurationSeconds,
        target_volume_meters: p.targetVolumeMeters,
        structure: p.structure as never,
        owner_user_id: userId,
      },
      { onConflict: "discipline_id,zone_id,objective_id,level_id" },
    )
    .select("id")
    .single();
  if (blockErr || !blockRow) return { ok: false, error: readableSupabaseError(blockErr?.message) };

  const w = await writeBaseVariation(supabase, blockRow.id, 1, description, p.status, p.structure);
  if (!w.ok) return w;

  return { ok: true, data: { block_id: blockRow.id } };
}

/* -------------------------------------------------------------------------- */
/* upsert celda con ESTRUCTURA dada (guardar pieza generada por el copiloto)   */
/* -------------------------------------------------------------------------- */

/**
 * Guarda una PIEZA reutilizable (bloque o variación) cuya estructura ya viene
 * ensamblada por el copiloto (con stroke/mode/equipment), SIN re-parsear el
 * texto (que perdería esos metadatos).
 *
 * A diferencia de `upsertCellCore`:
 * - Reusa `resolveCellIds` + el upsert de `workout_blocks` (onConflict de la
 *   coordenada), pero ESCRIBE la `structure` dada en el block.
 * - En vez de pisar `variation_index=1` (el canónico), INSERTA una VARIACIÓN
 *   NUEVA (`variation_index = max+1`) con la description + structure dadas.
 * - Deriva `target_*` del `summarizeWorkload` de la estructura dada.
 *
 * Así el coach acumula variaciones de catálogo a partir de lo que genera el
 * copiloto, sin sobrescribir el peldaño base de la celda.
 */
export async function upsertCellWithStructureCore(
  supabase: Db,
  userId: string,
  coord: CellCoord,
  description: string,
  structure: WorkoutStructure,
  status: string,
  name?: string,
): Promise<CoreResult<{ block_id: number; variation_index: number }>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;

  const desc = description.trim();
  const { targetVolumeMeters, targetDurationSeconds } = deriveTargets(
    summarizeWorkload(structure),
  );
  const blockName =
    name?.trim() || `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}`;

  const { data: blockRow, error: blockErr } = await supabase
    .from("workout_blocks")
    .upsert(
      {
        ...ids,
        name: blockName,
        target_duration_seconds: targetDurationSeconds,
        target_volume_meters: targetVolumeMeters,
        structure: structure as never,
        owner_user_id: userId,
      },
      { onConflict: "discipline_id,zone_id,objective_id,level_id" },
    )
    .select("id")
    .single();
  if (blockErr || !blockRow) return { ok: false, error: readableSupabaseError(blockErr?.message) };

  const inserted = await insertNextVariation(supabase, blockRow.id, desc, status, structure);
  if (!inserted.ok) return inserted;

  return {
    ok: true,
    data: { block_id: blockRow.id, variation_index: inserted.variation_index },
  };
}

/* -------------------------------------------------------------------------- */
/* aplicar variación referenciada (REFERENCIA→MODIFICACIÓN)                    */
/* -------------------------------------------------------------------------- */

/** Modos de aplicación de una variación propuesta sobre un entreno de origen. */
export type ApplyVariationMode = "variation" | "replace";

/**
 * APLICA una variación generada por el copiloto sobre el entreno REFERENCIADO
 * (`targetWorkoutId`), preservando la estructura DADA tal cual (sin re-parsear).
 *
 * - mode="variation": resuelve el `block_id` del entreno de origen e INSERTA una
 *   variación NUEVA (variation_index = max+1) en ese mismo block, ligada al
 *   original (`parent_workout_id = targetWorkoutId`, `source = 'llm_variation'`).
 *   NO pisa el original.
 * - mode="replace": UPDATE del propio `targetWorkoutId` (structure + description
 *   + structure_status='manual'). NO toca variation_index ni block_id.
 *
 * Devuelve el `workout_id` resultante (la variación nueva, o el mismo target).
 */
export async function applySwimVariationCore(
  supabase: Db,
  targetWorkoutId: number,
  mode: ApplyVariationMode,
  description: string,
  structure: WorkoutStructure,
): Promise<CoreResult<{ workout_id: number; block_id: number; mode: ApplyVariationMode }>> {
  const desc = description.trim();

  // Localiza el entreno de origen (y su block para el modo variación).
  const { data: target, error: targetErr } = await supabase
    .from("workouts")
    .select("id, block_id")
    .eq("id", targetWorkoutId)
    .maybeSingle();
  if (targetErr) return { ok: false, error: readableSupabaseError(targetErr.message) };
  if (!target) return { ok: false, error: "El entreno de origen no existe." };

  if (mode === "replace") {
    const { error } = await supabase
      .from("workouts")
      .update({
        description: desc,
        structure: structure as never,
        structure_status: "manual",
      })
      .eq("id", target.id);
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    return { ok: true, data: { workout_id: target.id, block_id: target.block_id, mode } };
  }

  // mode === "variation": inserta una variación nueva ligada al original.
  const inserted = await insertNextVariation(
    supabase,
    target.block_id,
    desc,
    "manual",
    structure,
    { parent_workout_id: target.id, source: "llm_variation" },
  );
  if (!inserted.ok) return inserted;
  return {
    ok: true,
    data: { workout_id: inserted.workout_id, block_id: target.block_id, mode },
  };
}

/* -------------------------------------------------------------------------- */
/* upsert lote (fill-down / paste / columna)                                  */
/* -------------------------------------------------------------------------- */

export interface BatchCell {
  zone_code: string;
  objective_code: string;
  level_n: number;
  text: string;
}

async function resolveIdMaps(supabase: Db, disciplineCode: string) {
  const { data: discRow, error } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", disciplineCode)
    .single();
  if (error || !discRow) return null;
  const [{ data: zoneRows }, { data: objRows }, { data: levelRows }] = await Promise.all([
    supabase.from("zones").select("id, code").eq("discipline_id", discRow.id),
    supabase.from("objectives").select("id, code"),
    supabase.from("athlete_levels").select("id, n"),
  ]);
  return {
    discId: discRow.id,
    zoneId: new Map((zoneRows ?? []).map((z) => [z.code, z.id])),
    objId: new Map((objRows ?? []).map((o) => [o.code, o.id])),
    levelId: new Map((levelRows ?? []).map((l) => [l.n, l.id])),
  };
}

export async function upsertCellsBatchCore(
  supabase: Db,
  userId: string,
  disciplineCode: DisciplineCode,
  cells: BatchCell[],
): Promise<CoreResult<{ count: number }>> {
  const maps = await resolveIdMaps(supabase, disciplineCode);
  if (!maps) return { ok: false, error: "Disciplina no válida." };

  let count = 0;
  let firstError: string | null = null;
  for (const cell of cells) {
    const zid = maps.zoneId.get(cell.zone_code);
    const oid = maps.objId.get(cell.objective_code);
    const lid = maps.levelId.get(cell.level_n);
    if (zid == null || oid == null || lid == null) {
      firstError ??= "Coordenada de celda no válida.";
      continue;
    }
    const description = cell.text.trim();
    const p = parseCell(description, disciplineCode);
    const { data: blockRow, error: blockErr } = await supabase
      .from("workout_blocks")
      .upsert(
        {
          discipline_id: maps.discId,
          zone_id: zid,
          objective_id: oid,
          level_id: lid,
          name: `${cell.zone_code} · ${cell.objective_code} · N${cell.level_n}`,
          target_duration_seconds: p.targetDurationSeconds,
          target_volume_meters: p.targetVolumeMeters,
          structure: p.structure as never,
          owner_user_id: userId,
        },
        { onConflict: "discipline_id,zone_id,objective_id,level_id" },
      )
      .select("id")
      .single();
    if (blockErr || !blockRow) {
      firstError ??= readableSupabaseError(blockErr?.message);
      continue;
    }
    const w = await writeBaseVariation(supabase, blockRow.id, 1, description, p.status, p.structure);
    if (!w.ok) {
      firstError ??= w.error;
      continue;
    }
    count++;
  }
  if (count === 0) return { ok: false, error: firstError ?? "No se pudo guardar ninguna celda." };
  return { ok: true, data: { count } };
}

/* -------------------------------------------------------------------------- */
/* clear (1 / lote)                                                            */
/* -------------------------------------------------------------------------- */

export async function clearCellCore(supabase: Db, coord: CellCoord): Promise<CoreResult> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;
  const { error } = await supabase
    .from("workout_blocks")
    .delete()
    .eq("discipline_id", ids.discipline_id)
    .eq("zone_id", ids.zone_id)
    .eq("objective_id", ids.objective_id)
    .eq("level_id", ids.level_id);
  if (error) return { ok: false, error: readableSupabaseError(error.message) };
  return { ok: true, data: undefined };
}

export async function clearCellsBatchCore(
  supabase: Db,
  disciplineCode: DisciplineCode,
  cells: Array<{ zone_code: string; objective_code: string; level_n: number }>,
): Promise<CoreResult<{ count: number }>> {
  const maps = await resolveIdMaps(supabase, disciplineCode);
  if (!maps) return { ok: false, error: "Disciplina no válida." };
  let count = 0;
  let firstError: string | null = null;
  for (const cell of cells) {
    const zid = maps.zoneId.get(cell.zone_code);
    const oid = maps.objId.get(cell.objective_code);
    const lid = maps.levelId.get(cell.level_n);
    if (zid == null || oid == null || lid == null) continue;
    const { error } = await supabase
      .from("workout_blocks")
      .delete()
      .eq("discipline_id", maps.discId)
      .eq("zone_id", zid)
      .eq("objective_id", oid)
      .eq("level_id", lid);
    if (error) firstError ??= readableSupabaseError(error.message);
    else count++;
  }
  if (count === 0 && firstError) return { ok: false, error: firstError };
  return { ok: true, data: { count } };
}

/* -------------------------------------------------------------------------- */
/* Helpers de lock (F3)                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Marca un block-nivel derivado (N1–N9) como `level_locked = true`.
 * Se llama cuando el coach edita directamente un nivel derivado, convirtiendo
 * la celda en un override manual (spec §2.1, §4.4).
 */
export async function markBlockLevelLocked(
  supabase: Db,
  blockId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workout_blocks")
    .update({ level_locked: true })
    .eq("id", blockId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/**
 * Marca un peldaño concreto (workouts.id) como `peldano_locked = true`.
 * Se llama cuando el coach edita directamente un peldaño de un nivel derivado
 * (spec §2.1, §4.4).
 */
export async function markPeldanoLocked(
  supabase: Db,
  workoutId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workouts")
    .update({ peldano_locked: true })
    .eq("id", workoutId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/**
 * Desbloquea un block-nivel derivado (`level_locked = false`) para que vuelva
 * a seguir al N10 en la próxima propagación (spec §6, override toggle).
 */
export async function unlockBlockLevel(
  supabase: Db,
  blockId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workout_blocks")
    .update({ level_locked: false })
    .eq("id", blockId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/**
 * Desbloquea un peldaño concreto (`peldano_locked = false`) para que vuelva a
 * ser derivado del canónico en la próxima propagación (spec §6).
 */
export async function unlockPeldano(
  supabase: Db,
  workoutId: number,
): Promise<CoreResult> {
  const { error } = await supabase
    .from("workouts")
    .update({ peldano_locked: false })
    .eq("id", workoutId)
  if (error) return { ok: false, error: readableSupabaseError(error.message) }
  return { ok: true, data: undefined }
}

/* -------------------------------------------------------------------------- */
/* setLadder                                                                   */
/* -------------------------------------------------------------------------- */

export async function setLadderCore(
  supabase: Db,
  userId: string,
  coord: CellCoord,
  peldanos: PeldanoInput[],
): Promise<CoreResult<{ block_id: number; count: number }>> {
  const resolved = await resolveCellIds(supabase, coord);
  if (!resolved.ok) return resolved;
  const { ids } = resolved;

  const base = peldanos.find((p) => p.peldano === 1) ?? peldanos[0];
  const baseParsed = parseCell(base.text, coord.discipline_code);

  const { data: blockRow, error: blockErr } = await supabase
    .from("workout_blocks")
    .upsert(
      {
        ...ids,
        name: `${coord.zone_code} · ${coord.objective_code} · N${coord.level_n}`,
        target_duration_seconds: baseParsed.targetDurationSeconds,
        target_volume_meters: baseParsed.targetVolumeMeters,
        structure: baseParsed.structure as never,
        owner_user_id: userId,
      },
      { onConflict: "discipline_id,zone_id,objective_id,level_id" },
    )
    .select("id")
    .single();
  if (blockErr || !blockRow) return { ok: false, error: readableSupabaseError(blockErr?.message) };

  let count = 0;
  let firstError: string | null = null;
  for (const p of peldanos) {
    const pp = parseCell(p.text, coord.discipline_code);
    const w = await writeBaseVariation(
      supabase,
      blockRow.id,
      p.peldano,
      p.text.trim(),
      pp.status,
      pp.structure,
    );
    if (!w.ok) {
      firstError ??= w.error;
      continue;
    }
    count++;

    // Eje PELDAÑO-SEMANA (doctrina-escalera.md §1): rampa semanal opcional
    // colgada del peldaño recién escrito. No cuenta para `count` (que sigue
    // siendo "peldaños guardados", el contrato de siempre) — un fallo aquí no
    // tumba el guardado del peldaño, solo se reporta como firstError.
    if (p.weeks?.length) {
      const weekErr = await writeWeekSteps(supabase, w.workoutId, p.weeks);
      if (weekErr) firstError ??= weekErr;
    }
  }
  if (count === 0) return { ok: false, error: firstError ?? "No se pudo guardar la escalera." };
  return { ok: true, data: { block_id: blockRow.id, count } };
}
