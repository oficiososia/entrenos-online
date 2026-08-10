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
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync";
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
  /**
   * La OTRA capa (ver `ParseResult.executionNotes`): lo que el entrenador
   * escribió para el ATLETA y no para el reloj — "subiendo puerto",
   * "95%RZ6", "remadas/técnica/nado". Va a `workouts.execution_notes`.
   * El texto original nunca se pierde: `description` lo guarda entero.
   */
  executionNotes: string | null;
}

function parseCell(text: string, disc: DisciplineCode): ParsedCell {
  const out: ParsedCell = {
    structure: null,
    status: "unparsed",
    targetDurationSeconds: null,
    targetVolumeMeters: null,
    executionNotes: null,
  };
  const pr = parseWorkoutDescription(text.trim(), disc);
  out.executionNotes = pr.executionNotes ?? null;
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
 * Código de zona de la CELDA de un block ya existente ("Z7"). Para los caminos
 * que solo conocen el workout/block (aplicar variación referenciada) y aun así
 * deben medir con herencia de zona de celda (P0-5 — ver
 * lib/workouts/hardness.ts, canInheritZone). Best-effort: si no se puede leer,
 * se mide sin celda (sin herencia) y el guard/backfill lo pondrá al día.
 */
async function fetchCellZoneOfBlock(supabase: Db, blockId: number): Promise<string | null> {
  const { data } = await supabase
    .from("workout_blocks")
    .select("zones(code)")
    .eq("id", blockId)
    .maybeSingle();
  const zones = (data as { zones?: { code?: string | null } | null } | null)?.zones;
  return zones?.code ?? null;
}

/* -------------------------------------------------------------------------- */
/* Guardarraíl: no pisar un dato bueno con un re-parseo peor                    */
/* -------------------------------------------------------------------------- */

/** Normaliza para comparar textos: espacios colapsados, sin extremos. */
function mismoTexto(a: string | null | undefined, b: string | null | undefined): boolean {
  const n = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
  const na = n(a);
  return na.length > 0 && na === n(b);
}

/**
 * ¿Volver a escribir esta variación DESTRUIRÍA la medida que ya había?
 *
 * El upsert del catálogo re-parsea el texto en cada guardado. Eso está bien
 * cuando el entrenador cambia algo, pero es una mina cuando NO cambia nada: hay
 * 54 celdas cuyo texto el parser todavía no mide bien (`9x300/100Z1 (95%RZ6)`
 * mide 1 m en vez de 2700), y otras 90 vivían con una estructura hecha a mano
 * (`structure_status='manual'`). Abrir esa celda y pulsar Guardar sin tocar una
 * coma cambiaba 2700 por 1 — en silencio, y con la pantalla de celda nueva a un
 * solo clic.
 *
 * La regla es deliberadamente estrecha: solo protege cuando el texto es el
 * MISMO. Si el entrenador reescribe la celda, manda él y su parseo, aunque mida
 * menos. El umbral (la mitad) busca el placeholder de 1 m y los ceros, no
 * discrepancias de redondeo.
 */
export function reparseoDestruyeMedida(args: {
  textoNuevo: string;
  textoGuardado: string | null | undefined;
  medidaGuardada: number | null | undefined;
  medidaNueva: number | null | undefined;
}): boolean {
  const { textoNuevo, textoGuardado, medidaGuardada, medidaNueva } = args;
  if (!mismoTexto(textoNuevo, textoGuardado)) return false;
  if (medidaGuardada == null || medidaGuardada <= 0) return false;
  if (medidaNueva == null) return true;
  return medidaNueva < medidaGuardada * 0.5;
}

/** Upsert de la variación base (variation_index=1) por block. */
async function writeBaseVariation(
  supabase: Db,
  blockId: number,
  variationIndex: number,
  description: string,
  status: string,
  structure: WorkoutStructure | null,
  cellZone: string | null,
  executionNotes?: string | null,
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("workouts")
    .select("id, description, zone_amount")
    .eq("block_id", blockId)
    .eq("variation_index", variationIndex)
    .maybeSingle();
  const hardness = computeWorkoutHardnessPatch(structure, {
    cellZone: cellZone ?? undefined,
  });
  const payload = {
    description,
    structure_status: status,
    structure: structure as never,
    // Segunda capa: la prosa para el atleta, separada de lo que ejecuta el
    // reloj. `undefined` deja la columna como esté; `null` la limpia.
    ...(executionNotes !== undefined ? { execution_notes: executionNotes } : {}),
    // D4.3: métricas de dureza DERIVADAS de `structure` — se recalculan en
    // cada escritura para que nunca se desincronicen en silencio (ver
    // lib/workouts/hardness-metrics.ts y la migración de estas columnas).
    // La zona de la CELDA viaja con la medida (herencia P0-5).
    ...hardness,
  };
  if (existing) {
    // Guardado sin cambios sobre un texto que el parser aún no sabe medir: se
    // conserva lo que había. Ver `reparseoDestruyeMedida`.
    if (
      reparseoDestruyeMedida({
        textoNuevo: description,
        textoGuardado: existing.description,
        medidaGuardada:
          existing.zone_amount == null ? null : Number(existing.zone_amount),
        medidaNueva: hardness.zone_amount,
      })
    ) {
      return null;
    }
    const { error } = await supabase.from("workouts").update(payload).eq("id", existing.id);
    return error ? readableSupabaseError(error.message) : null;
  }
  const { error } = await supabase
    .from("workouts")
    .insert({ block_id: blockId, variation_index: variationIndex, ...payload });
  return error ? readableSupabaseError(error.message) : null;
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
  cellZone: string | null,
  lineage?: VariationLineage,
): Promise<
  { ok: true; variation_index: number; workout_id: number } | { ok: false; error: string }
> {
  // Siguiente variation_index libre (max+1; 1 si el block aún no tiene ninguna).
  // Solo la ESPINA: con alternativas colgadas (variation_index NULL, migración
  // 20260804193000) en el block, el ORDER BY ... DESC de Postgres pone los
  // NULL PRIMERO — sin este filtro el "max" saldría NULL → nextIndex=1 →
  // choque con el UNIQUE(block_id, variation_index).
  const { data: existing, error: maxErr } = await supabase
    .from("workouts")
    .select("variation_index")
    .eq("block_id", blockId)
    .not("variation_index", "is", null)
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
      // D4.3: métricas de dureza DERIVADAS — ver writeBaseVariation más arriba.
      ...computeWorkoutHardnessPatch(structure, { cellZone: cellZone ?? undefined }),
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

  const wErr = await writeBaseVariation(supabase, blockRow.id, 1, description, p.status, p.structure, coord.zone_code, p.executionNotes);
  if (wErr) return { ok: false, error: wErr };

  // D4.3: recalcula la mecánica dominante del block (puede tener más peldaños
  // ya sembrados por setLadderCore/propagateFamily; este peldaño-1 pudo
  // acabar de cambiar su dureza). Best-effort, ver block-hardness-sync.ts.
  await syncBlockLadderMechanic(supabase, blockRow.id);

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

  const inserted = await insertNextVariation(supabase, blockRow.id, desc, status, structure, coord.zone_code);
  if (!inserted.ok) return inserted;

  // D4.3: la nueva variación puede alargar (o crear) la escalera del block.
  await syncBlockLadderMechanic(supabase, blockRow.id);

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

  // Zona de la CELDA del block de origen — la medida hereda con ella (P0-5).
  const cellZone = await fetchCellZoneOfBlock(supabase, target.block_id);

  if (mode === "replace") {
    const { error } = await supabase
      .from("workouts")
      .update({
        description: desc,
        structure: structure as never,
        structure_status: "manual",
        // D4.3: la estructura cambió → sus métricas de dureza también.
        ...computeWorkoutHardnessPatch(structure, { cellZone: cellZone ?? undefined }),
      })
      .eq("id", target.id);
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    await syncBlockLadderMechanic(supabase, target.block_id);
    return { ok: true, data: { workout_id: target.id, block_id: target.block_id, mode } };
  }

  // mode === "variation": inserta una variación nueva ligada al original.
  const inserted = await insertNextVariation(
    supabase,
    target.block_id,
    desc,
    "manual",
    structure,
    cellZone,
    { parent_workout_id: target.id, source: "llm_variation" },
  );
  if (!inserted.ok) return inserted;
  await syncBlockLadderMechanic(supabase, target.block_id);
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

/**
 * D4.3: cada celda escrita SÍ lleva sus métricas de dureza propias (vía
 * `writeBaseVariation`, compartido con el resto del fichero) — lo que este
 * batch NO hace, a propósito, es llamar a `syncBlockLadderMechanic` por cada
 * celda: un fill-down/paste puede tocar hasta 400 celdas y cada una es
 * típicamente peldaño único de su block (`computeLadderMechanic` da `null`
 * con <2 medibles de todas formas), así que el coste de 400 lecturas extra no
 * compraría nada. Si una celda de un batch resulta ser el 2º+ peldaño de un
 * block ya existente, su mecánica se pondrá al día en el próximo guardado por
 * `upsertCellCore`/`setLadderCore`, o en el backfill/guard periódicos
 * (scripts/backfill-hardness-metrics.ts, scripts/verify-hardness-metrics.ts).
 */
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
    const wErr = await writeBaseVariation(supabase, blockRow.id, 1, description, p.status, p.structure, cell.zone_code, p.executionNotes);
    if (wErr) {
      firstError ??= wErr;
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
    const wErr = await writeBaseVariation(
      supabase,
      blockRow.id,
      p.peldano,
      p.text.trim(),
      pp.status,
      pp.structure,
      coord.zone_code,
      pp.executionNotes,
    );
    if (wErr) firstError ??= wErr;
    else count++;
  }
  if (count === 0) return { ok: false, error: firstError ?? "No se pudo guardar la escalera." };

  // D4.3: mecánica dominante de la escalera recién escrita. UNA vez para toda
  // la escalera (no por peldaño) — evita N lecturas redundantes del mismo block.
  await syncBlockLadderMechanic(supabase, blockRow.id);

  return { ok: true, data: { block_id: blockRow.id, count } };
}
