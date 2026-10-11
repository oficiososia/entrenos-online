"use server";

/**
 * mesocycle-mode-actions.ts - Increment 2 de los MODOS DE BLOQUE
 * (lib/periodization/block-modes.ts): server actions del SELECTOR de modo
 * (base|calidad|descarga|afinamiento) + el toggle de limitador-por-bloque
 * ("prioriza natación/bici/carrera"), dentro del panel de individualización
 * (components/periodization/coach-dials-panel.tsx).
 *
 * Mismo contrato Modo B que dial-actions.ts (plan-implementacion.md §1.3,
 * Fase 5 punto 5): elegir un modo/prioridad NUNCA aplica directo.
 * `previewMesocycleBlockMode` calcula el impacto -- SOLO en las semanas de
 * ESE mesociclo -- sin escribir nada; `saveMesocycleBlockMode` persiste
 * mesocycles.coach_block_mode/coach_limiter_discipline, y luego RE-LEE de BD
 * (recomputeZoneTargetsForDials sin override) para recalcular
 * microcycle_zone_targets -- prueba que el motor lee el modo de BD, no de un
 * valor en memoria. Es el MISMO motor que "mover un dial"
 * (recomputeZoneTargetsForDials, ahora mesociclo-aware): respeta
 * is_manual_override / objetivos de periodo aceptados / periodizacion
 * inversa exactamente igual que dial-actions.ts.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { PostgrestError } from "@supabase/supabase-js";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import { fillFotoGridCore } from "@/lib/periodization/foto-fill-core";
import {
  recomputeZoneTargetsForDials,
  type MicrocycleZoneTargetDiff,
} from "@/lib/periodization/coach-dial-recompute";
import {
  isMissingColumnError,
  isMissingRelationError,
} from "@/lib/periodization/validation-queue";
import {
  INTENT_DISCIPLINES,
  INTENT_TEXT_MAX_LENGTH,
  QUALITY_BANDS,
  clampQualityEmphasis,
  normalizeIntentText,
  sortDisciplineIntents,
  type BlockDisciplineIntent,
  type IntentDisciplineCode,
  type QualityBand,
} from "@/lib/periodization/discipline-intent";
import { fetchCoachDials } from "./dial-actions";
import type { BlockMode } from "@/lib/periodization/block-modes";

const UUID = z.string().uuid({ message: "ID invalido." });

/** Disciplina para el toggle de limitador-por-bloque (mesocycles.coach_limiter_discipline). */
export type LimiterDisciplineOption = "natacion" | "ciclismo" | "carrera";

// BLOCK_MODES (block-modes.ts) y Discipline (discipline-volume.ts) son 4/3
// literales cerrados -- si cambian alli, este schema debe actualizarse a
// mano. Mismo criterio que dialValuesSchema en dial-actions.ts, que tampoco
// deriva el schema de DIAL_NAMES dinamicamente.
const blockModeSchema = z.enum(["base", "calidad", "descarga", "afinamiento"]).nullable();
const limiterDisciplineSchema = z.enum(["natacion", "ciclismo", "carrera"]).nullable();
// Objetivo de bloque (G7 Fase 1): frase libre del coach, <=500 chars (calza con
// el CHECK de la columna coach_block_objective). Se normaliza a null cuando
// llega vacío/espacios (ver saveMesocycleBlockMode). Opcional en el input:
// cuando el caller NO lo pasa (undefined), la columna NO se toca.
const objectiveTextSchema = z
  .string()
  .max(500, { message: "El objetivo del bloque no puede superar los 500 caracteres." })
  .nullable();

export type MesocycleModeActionResult =
  | {
      ok: true;
      /**
       * Semanas del bloque que el recálculo NO tocó porque ya tenían entrenos
       * del entrenador (semanas-del-entrenador.ts). Solo lo rellenan las
       * acciones que re-renderizan la foto.
       */
      semanasDelEntrenadorExcluidas?: number;
      semanasDelEntrenadorWeekStarts?: string[];
    }
  | { ok: false; error: string };

export interface MesocycleModeOption {
  id: string;
  order_index: number;
  start_date: string;
  end_date: string;
  phase_name: string;
  phase_color_hex: string;
  coach_block_mode: BlockMode | null;
  /** G7 Fase 1: frase de objetivo del coach para este bloque. NULL = sin objetivo. */
  coach_block_objective: string | null;
  coach_limiter_discipline: LimiterDisciplineOption | null;
  /**
   * Procedencia DURABLE (mejora 2, supabase/migrations/
   * 20260727123142_mesocycle_coach_block_adjusted.sql): true si el coach ha
   * guardado alguna vez un cambio en este bloque via `saveBlockIntents`.
   * Alimenta el chip "Ajustado por ti" de block-objective-editor.tsx de forma
   * que sobreviva a recargar la pantalla. Siempre un boolean concreto (nunca
   * `null`/`undefined`): si la columna aún no existe en BD, esta función la
   * degrada a `false` (ver el fallback 42703 más abajo).
   */
  coach_block_adjusted: boolean;
  /**
   * Código REAL de `training_phases` (base/especifico/pico/descarga/
   * transicion, u otro catálogo). Fusión "Objetivo del bloque": alimenta la
   * SUGERENCIA por fase (NOTE_BY_PHASE, lib/periodization/
   * build-default-macro.ts) que MesocycleModeEditor pinta como placeholder
   * cuando `coach_block_objective` está vacío. Opcional/nullable — un fixture
   * o fallback sin este dato simplemente no ofrece sugerencia.
   */
  phase_code?: string | null;
}

/**
 * Lista los mesociclos del plan (orden cronologico) para el picker del
 * selector de modo. Self-fetch client-side desde CoachDialsPanel -- mismo
 * patron que fetchCoachDials/fetchActivePeriodObjectives/fetchPeriodizationInverse
 * (el panel no recibe la lista de mesociclos por props).
 */
export async function fetchMesocyclesForModePicker(
  periodizationId: string,
): Promise<MesocycleModeOption[]> {
  await requireUser();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return [];

  const supabase = await createClient();

  // DEFENSIVO pre-deploy (mismo patrón que fetchPeriodizationById con
  // generated_status): intenta traer coach_block_objective (columna de
  // 20260720130000_mesocycle_block_objective.sql) y coach_block_adjusted
  // (columna de 20260727123142_mesocycle_coach_block_adjusted.sql, mejora 2 —
  // procedencia durable — DEPLOY-GATED, puede no estar aplicada todavía). Si
  // el SELECT completo falla por columna ausente (42703), se pela la MÁS
  // NUEVA primero (coach_block_adjusted puede faltar aunque
  // coach_block_objective ya lleve tiempo en producción) y, si aún así falla,
  // se pela también coach_block_objective — el picker de modo sigue
  // funcionando en cualquier combinación, degradando a null/false lo que la
  // BD todavía no tenga.
  const MODE_PICKER_SELECT_BASE =
    "id, order_index, start_date, end_date, coach_block_mode, coach_limiter_discipline, training_phases ( code, name, color_hex )";
  const MODE_PICKER_SELECT_WITH_OBJECTIVE = `${MODE_PICKER_SELECT_BASE}, coach_block_objective`;
  const MODE_PICKER_SELECT_FULL = `${MODE_PICKER_SELECT_WITH_OBJECTIVE}, coach_block_adjusted`;

  let data: unknown[] | null;
  let error: Pick<PostgrestError, "code" | "message"> | null;

  ({ data, error } = await supabase
    .from("mesocycles")
    .select(MODE_PICKER_SELECT_FULL)
    .eq("periodization_id", periodizationId)
    .order("order_index", { ascending: true }));

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from("mesocycles")
      .select(MODE_PICKER_SELECT_WITH_OBJECTIVE)
      .eq("periodization_id", periodizationId)
      .order("order_index", { ascending: true }));
  }

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from("mesocycles")
      .select(MODE_PICKER_SELECT_BASE)
      .eq("periodization_id", periodizationId)
      .order("order_index", { ascending: true }));
  }

  type Row = {
    id: string;
    order_index: number;
    start_date: string;
    end_date: string;
    coach_block_mode: string | null;
    coach_block_objective?: string | null;
    coach_limiter_discipline: string | null;
    coach_block_adjusted?: boolean | null;
    training_phases: { code: string; name: string; color_hex: string } | null;
  };

  return ((data ?? []) as unknown as Row[]).map((m) => ({
    id: m.id,
    order_index: m.order_index,
    start_date: m.start_date,
    end_date: m.end_date,
    phase_name: m.training_phases?.name ?? "Fase",
    phase_color_hex: m.training_phases?.color_hex ?? "#94A3B8",
    phase_code: m.training_phases?.code ?? null,
    coach_block_mode: (m.coach_block_mode ?? null) as BlockMode | null,
    coach_block_objective: (m.coach_block_objective ?? null) as string | null,
    coach_limiter_discipline: (m.coach_limiter_discipline ?? null) as LimiterDisciplineOption | null,
    coach_block_adjusted: m.coach_block_adjusted ?? false,
  }));
}

export interface MesocycleModeZoneDelta {
  zone_code: string;
  before: number;
  after: number;
}

export interface MesocycleModePreviewResult {
  ok: true;
  /** Delta agregado por zona, promediado sobre las semanas recalculadas de ESTE mesociclo. */
  deltas: MesocycleModeZoneDelta[];
  microcyclesRecomputed: number;
  microcyclesLocked: number;
  microcyclesWithObjective: number;
  /** true si la periodizacion inversa esta activa (Fase 6): el panel debe avisar/bloquear en vez de aplicar. */
  inverseActive: boolean;
}
export type MesocycleModePreviewError = { ok: false; error: string };

/**
 * Microciclos de los mesociclos indicados — el ALCANCE del re-render del
 * CALENDARIO (P0, ver `FillFotoOptions` en lib/periodization/foto-fill-core.ts).
 *
 * Por qué basta con el mesociclo editado: el modo de bloque y el limitador
 * por bloque solo entran en `recomputeZoneTargetsForDials` (que lee el modo de
 * CADA mesociclo por separado) y en los hooks de intención de
 * `fillFotoGridCore` (mapeados microciclo→mesociclo). El presupuesto de horas
 * NO los mira: `seedPlanVolumeCore` resuelve el limitador del ATLETA
 * (`resolveDeclaredLimiter`), nunca `mesocycles.coach_limiter_discipline`. Así
 * que cambiar el modo del bloque 3 no altera ni la rejilla ni el calendario de
 * los bloques 1, 2 y 4 — y no hay razón para rehacerlos (antes se borraban
 * enteros).
 *
 * Ante cualquier fallo devuelve `null` = "no sé acotar" → el caller no acota y
 * se comporta como siempre (nunca acota de MENOS por un error de lectura).
 */
async function microcycleIdsOfMesocycles(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: { from: (table: string) => any },
  mesocycleIds: readonly string[],
): Promise<string[] | null> {
  if (mesocycleIds.length === 0) return null;
  const { data, error } = await supabase
    .from("microcycles")
    .select("id")
    .in("mesocycle_id", [...new Set(mesocycleIds)]);
  if (error) {
    console.error("[mesocycle-mode-actions] microcycleIdsOfMesocycles", error);
    return null;
  }
  const ids = ((data ?? []) as Array<{ id: string }>).map((m) => m.id);
  return ids.length > 0 ? ids : null;
}

function aggregateMesoDeltas(diffs: MicrocycleZoneTargetDiff[]): MesocycleModeZoneDelta[] {
  const recomputed = diffs.filter((d) => d.after !== null);
  if (recomputed.length === 0) return [];
  const sums = new Map<string, { before: number; after: number }>();
  for (const d of recomputed) {
    const beforeByZone = new Map(d.before.map((z) => [z.zone_code, z.target_pct]));
    const afterByZone = new Map((d.after ?? []).map((z) => [z.zone_code, z.target_pct]));
    const zones = new Set([...beforeByZone.keys(), ...afterByZone.keys()]);
    for (const zone of zones) {
      const entry = sums.get(zone) ?? { before: 0, after: 0 };
      entry.before += beforeByZone.get(zone) ?? 0;
      entry.after += afterByZone.get(zone) ?? 0;
      sums.set(zone, entry);
    }
  }
  const n = recomputed.length;
  return [...sums.entries()]
    .map(([zone_code, v]) => ({
      zone_code,
      before: Math.round(v.before / n),
      after: Math.round(v.after / n),
    }))
    .sort((a, b) => a.zone_code.localeCompare(b.zone_code));
}

/**
 * Calcula el impacto de un modo/prioridad HIPOTETICO para UN mesociclo, SIN
 * escribir nada (Modo B). Recalcula TODO el plan con el MISMO motor que los
 * diales (recomputeZoneTargetsForDials) pasando el mesociclo como
 * `mesocycleOverride`, y filtra el resultado a las semanas de ESE mesociclo
 * (MicrocycleZoneTargetDiff.mesocycleId) para el preview.
 */
export async function previewMesocycleBlockMode(input: {
  periodizationId: string;
  mesocycleId: string;
  mode: BlockMode | null;
  limiterDiscipline: LimiterDisciplineOption | null;
}): Promise<MesocycleModePreviewResult | MesocycleModePreviewError> {
  await requireUser();

  const periodizationIdCheck = UUID.safeParse(input.periodizationId);
  if (!periodizationIdCheck.success) return { ok: false, error: mensajeDeFormulario(periodizationIdCheck.error) };
  const mesocycleIdCheck = UUID.safeParse(input.mesocycleId);
  if (!mesocycleIdCheck.success) return { ok: false, error: mensajeDeFormulario(mesocycleIdCheck.error) };
  const modeCheck = blockModeSchema.safeParse(input.mode);
  if (!modeCheck.success) return { ok: false, error: mensajeDeFormulario(modeCheck.error) };
  const limiterCheck = limiterDisciplineSchema.safeParse(input.limiterDiscipline);
  if (!limiterCheck.success) return { ok: false, error: mensajeDeFormulario(limiterCheck.error) };

  const supabase = await createClient();
  const dials = await fetchCoachDials(input.periodizationId);
  const result = await recomputeZoneTargetsForDials(supabase, input.periodizationId, dials, {
    mesocycleId: input.mesocycleId,
    blockMode: modeCheck.data,
    limiterDiscipline: limiterCheck.data,
  });
  if (!result.ok) return { ok: false, error: result.error };

  const scoped = result.diffs.filter((d) => d.mesocycleId === input.mesocycleId);

  return {
    ok: true,
    deltas: aggregateMesoDeltas(scoped),
    microcyclesRecomputed: scoped.filter((d) => d.after !== null).length,
    microcyclesLocked: scoped.filter((d) => d.skippedReason === "manual_override").length,
    microcyclesWithObjective: scoped.filter((d) => d.skippedReason === "period_objective").length,
    inverseActive: result.inverseActive,
  };
}

/**
 * Acepta la propuesta Modo B: persiste mesocycles.coach_block_mode +
 * coach_limiter_discipline (+ coach_block_objective si el caller pasa
 * objectiveText, G7 Fase 1), RE-LEE de BD (recomputeZoneTargetsForDials SIN
 * override -- el calculo sale 100% del estado persistido) y recalcula
 * microcycle_zone_targets de todo el plan (mismo motor que los diales:
 * respeta is_manual_override / objetivos aceptados / inversa). Re-renderiza
 * la foto igual que saveCoachDials.
 */
export async function saveMesocycleBlockMode(input: {
  periodizationId: string;
  mesocycleId: string;
  mode: BlockMode | null;
  limiterDiscipline: LimiterDisciplineOption | null;
  /**
   * G7 Fase 1 (paso "Objetivos de los bloques"): frase de objetivo libre del
   * coach para ESTE mesociclo. OPCIONAL a propósito — cuando el caller NO la
   * pasa (undefined; p.ej. el editor de modo de coach-dials-panel), la columna
   * coach_block_objective NO se toca. `null`/"" la borra; un string la fija.
   */
  objectiveText?: string | null;
}): Promise<MesocycleModeActionResult> {
  const { id: coachId } = await requireUser();

  const periodizationIdCheck = UUID.safeParse(input.periodizationId);
  if (!periodizationIdCheck.success) return { ok: false, error: mensajeDeFormulario(periodizationIdCheck.error) };
  const mesocycleIdCheck = UUID.safeParse(input.mesocycleId);
  if (!mesocycleIdCheck.success) return { ok: false, error: mensajeDeFormulario(mesocycleIdCheck.error) };
  const modeCheck = blockModeSchema.safeParse(input.mode);
  if (!modeCheck.success) return { ok: false, error: mensajeDeFormulario(modeCheck.error) };
  const limiterCheck = limiterDisciplineSchema.safeParse(input.limiterDiscipline);
  if (!limiterCheck.success) return { ok: false, error: mensajeDeFormulario(limiterCheck.error) };

  // Objetivo: solo se persiste cuando el caller lo pasa explícitamente
  // (undefined = "no tocar la columna"). Vacío/espacios se normaliza a null.
  const includeObjective = input.objectiveText !== undefined;
  let objectiveValue: string | null = null;
  if (includeObjective) {
    const objectiveCheck = objectiveTextSchema.safeParse(input.objectiveText);
    if (!objectiveCheck.success) return { ok: false, error: mensajeDeFormulario(objectiveCheck.error) };
    objectiveValue =
      objectiveCheck.data && objectiveCheck.data.trim().length > 0
        ? objectiveCheck.data.trim()
        : null;
  }

  const supabase = await createClient();

  // 0. Mismo guard que saveCoachDials: con periodizacion inversa activa el
  //    recompute se saltaria TODOS los microciclos y persistiria un modo sin
  //    efecto visible, en silencio.
  const { data: perioInverse } = await supabase
    .from("periodizations")
    .select("is_inverse_active")
    .eq("id", input.periodizationId)
    .maybeSingle();
  if ((perioInverse as { is_inverse_active: boolean | null } | null)?.is_inverse_active) {
    return {
      ok: false,
      error:
        "La periodización inversa está activa: desactívala antes de fijar el modo de un bloque (ambos mecanismos reponderan el mismo gradiente y no se combinan en V1).",
    };
  }

  // 1. Persistir el modo + el limitador-por-bloque (+ objetivo, si el caller lo
  //    pasó) en el mesociclo.
  const updatePayload: {
    coach_block_mode: BlockMode | null;
    coach_limiter_discipline: LimiterDisciplineOption | null;
    coach_block_objective?: string | null;
  } = {
    coach_block_mode: modeCheck.data,
    coach_limiter_discipline: limiterCheck.data,
  };
  if (includeObjective) {
    updatePayload.coach_block_objective = objectiveValue;
  }

  const upd1 = await supabase
    .from("mesocycles")
    .update(updatePayload)
    .eq("id", input.mesocycleId)
    .eq("periodization_id", input.periodizationId);
  let updateErr = upd1.error;

  // DEFENSIVO pre-deploy: si coach_block_objective aún no existe en BD (42703),
  // reintenta SIN esa columna para que modo+limitador se persistan igual (el
  // objetivo se guardará cuando se aplique 20260720130000_mesocycle_block_objective.sql).
  if (updateErr && includeObjective && isMissingColumnError(updateErr)) {
    console.warn(
      "[saveMesocycleBlockMode] columna coach_block_objective no existe todavía (migración sin aplicar) — persistiendo modo+limitador sin el objetivo",
    );
    const upd2 = await supabase
      .from("mesocycles")
      .update({
        coach_block_mode: modeCheck.data,
        coach_limiter_discipline: limiterCheck.data,
      })
      .eq("id", input.mesocycleId)
      .eq("periodization_id", input.periodizationId);
    updateErr = upd2.error;
  }

  if (updateErr) {
    console.error("[saveMesocycleBlockMode] update mesocycles", updateErr);
    return { ok: false, error: updateErr.message };
  }

  // 2. Recomputar con los diales guardados y el modo/limitador RECIEN
  //    persistidos -- se leen de BD dentro de recomputeZoneTargetsForDials
  //    (sin mesocycleOverride), no del valor que acabamos de escribir.
  const dials = await fetchCoachDials(input.periodizationId);
  const recompute = await recomputeZoneTargetsForDials(supabase, input.periodizationId, dials);
  if (!recompute.ok) {
    return { ok: false, error: `Modo guardado pero falló el recálculo: ${recompute.error}` };
  }

  // 3. Escribir SOLO las filas recalculadas (after != null), SIN marcar
  //    is_manual_override (siguen siendo derivadas del motor, recomputables).
  const now = new Date().toISOString();
  const rowsToWrite = recompute.diffs
    .filter((d) => d.after !== null)
    .flatMap((d) =>
      (d.after ?? []).map((z) => ({
        microcycle_id: d.microcycleId,
        zone_code: z.zone_code,
        target_pct: z.target_pct,
        is_manual_override: false,
        updated_at: now,
      })),
    );

  if (rowsToWrite.length > 0) {
    const { error: upsertErr } = await supabase
      .from("microcycle_zone_targets")
      .upsert(rowsToWrite, { onConflict: "microcycle_id,zone_code" });
    if (upsertErr) {
      console.error("[saveMesocycleBlockMode] upsert microcycle_zone_targets", upsertErr);
      return { ok: false, error: `Modo guardado pero falló al escribir los targets: ${upsertErr.message}` };
    }
  }

  // 4. Re-renderizar la foto (sesiones por zona x disciplina) desde los % nuevos.
  //    El CALENDARIO solo se rehace en las semanas de ESTE bloque (ver
  //    microcycleIdsOfMesocycles): elegir un modo no puede llevarse por delante
  //    los entrenos que el coach o la IA pusieron en el resto del plan.
  const calendarMicrocycleIds = await microcycleIdsOfMesocycles(supabase, [input.mesocycleId]);
  const fillResult = await fillFotoGridCore(
    supabase,
    input.periodizationId,
    "overwrite",
    coachId,
    calendarMicrocycleIds ? { calendarMicrocycleIds } : undefined,
  );
  if (!fillResult.ok) {
    return { ok: false, error: `Targets actualizados pero falló el re-render de la foto: ${fillResult.error}` };
  }

  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  return {
    ok: true,
    semanasDelEntrenadorExcluidas: fillResult.semanasDelEntrenadorExcluidas,
    semanasDelEntrenadorWeekStarts: fillResult.semanasDelEntrenadorWeekStarts,
  };
}

/* ========================================================================== */
/* FUSIÓN "OBJETIVO DEL BLOQUE" — coach_block_objective como fuente ÚNICA     */
/* ========================================================================== */

/**
 * Persiste SOLO `mesocycles.coach_block_objective`, sin tocar
 * modo/limitador/disciplinas y SIN recompute ni re-render de la foto.
 *
 * POR QUÉ EXISTE APARTE de `saveMesocycleBlockMode`/`saveBlockIntents`: esas
 * dos SIEMPRE recalculan `microcycle_zone_targets` + re-renderizan la foto
 * entera (coste real, no cosmético — ver sus propios docblocks), porque modo y
 * limitador MUEVEN el reparto de zona. El objetivo del bloque es "solo
 * anotación" (tag explícito en block-objective-editor.tsx: no mueve la foto,
 * solo describe la intención) — pagar un recompute completo por cada tecla
 * que confirma el coach en el editor inline de la barra del timeline
 * (mesocycle-bar.tsx) sería tan caro como incorrecto semánticamente.
 *
 * Es el action que usa la barra del timeline (edición inline, un mesociclo a
 * la vez); el paso "Objetivos de los bloques" sigue usando
 * `saveMesocycleBlockMode`/`saveBlockIntents` porque ahí el objetivo viaja
 * JUNTO al modo/limitador/disciplinas en el mismo "Aplicar cambios" — pero
 * ambas superficies escriben la MISMA columna, así que lo que guarda una la ve
 * la otra en cuanto refresca.
 */
export async function saveMesocycleBlockObjective(input: {
  periodizationId: string;
  mesocycleId: string;
  /** `null`/""/solo espacios borra el objetivo (acción explícita del coach). */
  objectiveText: string | null;
}): Promise<MesocycleModeActionResult> {
  await requireUser();

  const periodizationIdCheck = UUID.safeParse(input.periodizationId);
  if (!periodizationIdCheck.success) return { ok: false, error: mensajeDeFormulario(periodizationIdCheck.error) };
  const mesocycleIdCheck = UUID.safeParse(input.mesocycleId);
  if (!mesocycleIdCheck.success) return { ok: false, error: mensajeDeFormulario(mesocycleIdCheck.error) };
  const objectiveCheck = objectiveTextSchema.safeParse(input.objectiveText);
  if (!objectiveCheck.success) return { ok: false, error: mensajeDeFormulario(objectiveCheck.error) };

  const supabase = await createClient();

  // Procedencia DURABLE (mesocycles.coach_block_adjusted, migración
  // 20260727123142_mesocycle_coach_block_adjusted.sql): esta era la ÚNICA
  // superficie que escribía coach_block_objective SIN marcarla — el editor de
  // "Objetivos de los bloques" (saveBlockIntents, más abajo en este fichero)
  // sí lo hace, así que un objetivo guardado DESDE AQUÍ (el timeline,
  // mesocycle-bar.tsx) seguía leyéndose como "Propuesta del plan" en esa
  // pantalla aunque lo hubiera escrito el coach — la app se atribuía su
  // trabajo. Se marca en el MISMO UPDATE: ni una query nueva, ni el recompute
  // pesado que esta action evita a propósito (es "solo anotación", ver el
  // docblock de arriba).
  const upd1 = await supabase
    .from("mesocycles")
    .update({
      coach_block_objective: normalizeIntentText(objectiveCheck.data),
      coach_block_adjusted: true,
    })
    .eq("id", input.mesocycleId)
    .eq("periodization_id", input.periodizationId);
  let error = upd1.error;

  // DEFENSIVO pre-deploy (mismo patrón que saveMesocycleBlockMode/
  // saveBlockIntents en este mismo fichero): coach_block_adjusted es una
  // columna MÁS NUEVA que coach_block_objective y puede no estar desplegada
  // todavía (DEPLOY-GATED). Si el UPDATE falla por columna ausente, se
  // reintenta sin ella para que el objetivo SIGA guardándose — la procedencia
  // durable cae al fallback de SESIÓN (touchedIds en
  // block-objective-editor.tsx) hasta que se aplique la migración, igual que
  // ya le pasa a fetchMesocyclesForModePicker.
  if (error && isMissingColumnError(error)) {
    console.warn(
      "[saveMesocycleBlockObjective] columna coach_block_adjusted no existe todavía (migración sin aplicar) — guardando el objetivo sin marcar procedencia durable",
    );
    const upd2 = await supabase
      .from("mesocycles")
      .update({ coach_block_objective: normalizeIntentText(objectiveCheck.data) })
      .eq("id", input.mesocycleId)
      .eq("periodization_id", input.periodizationId);
    error = upd2.error;
  }

  if (error) {
    console.error("[saveMesocycleBlockObjective] update mesocycles", error);
    return { ok: false, error: error.message };
  }

  // Revalida las DOS superficies que leen coach_block_objective/coach_block_adjusted:
  // la barra del timeline (page.tsx, plan detail) y el editor de objetivos.
  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  revalidatePath(`/periodization/${input.periodizationId}/objetivos`, "page");
  return { ok: true };
}

/* ========================================================================== */
/* FASE 2a — INTENCIÓN POR DISCIPLINA                                         */
/* (docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §3.1 y §5)   */
/* ========================================================================== */

/** Intención de UN bloque: modo + frase del bloque + las filas por disciplina. */
export interface BlockIntentInput {
  mesocycleId: string;
  /** `undefined` = no tocar `coach_block_mode` (mismo contrato que objectiveText). */
  mode?: BlockMode | null;
  limiterDiscipline?: LimiterDisciplineOption | null;
  objectiveText?: string | null;
  /**
   * Conjunto COMPLETO de disciplinas activas de este bloque. Es un REEMPLAZO,
   * no un parche: las filas que no aparezcan aquí se BORRAN (chip
   * deseleccionado = la disciplina ya no participa, §3.1). `undefined` = no
   * tocar las filas de intención de este bloque.
   */
  disciplines?: BlockDisciplineIntent[];
}

const disciplineIntentSchema = z.object({
  disciplineCode: z.enum(INTENT_DISCIPLINES),
  intentText: z
    .string()
    .max(INTENT_TEXT_MAX_LENGTH, {
      message: `La intención por disciplina no puede superar los ${INTENT_TEXT_MAX_LENGTH} caracteres.`,
    })
    .nullable()
    .optional(),
  qualityEmphasis: z
    .number()
    .int()
    .min(-2, { message: "El énfasis de calidad va de -2 a +2." })
    .max(2, { message: "El énfasis de calidad va de -2 a +2." }),
  qualityBand: z.enum(QUALITY_BANDS).nullable().optional(),
});

const blockIntentSchema = z.object({
  mesocycleId: UUID,
  mode: blockModeSchema.optional(),
  limiterDiscipline: limiterDisciplineSchema.optional(),
  objectiveText: objectiveTextSchema.optional(),
  // Como mucho 4 filas y sin repetir disciplina: la PK de la tabla es
  // (mesocycle_id, discipline_code), así que un duplicado reventaría el upsert
  // con "ON CONFLICT DO UPDATE command cannot affect row a second time".
  disciplines: z
    .array(disciplineIntentSchema)
    .max(INTENT_DISCIPLINES.length)
    .refine(
      (rows) => new Set(rows.map((r) => r.disciplineCode)).size === rows.length,
      { message: "Hay disciplinas repetidas en un mismo bloque." },
    )
    .optional(),
});

const blockIntentsSchema = z.array(blockIntentSchema).refine(
  (blocks) => new Set(blocks.map((b) => b.mesocycleId)).size === blocks.length,
  { message: "Hay bloques repetidos en la misma llamada." },
);

/**
 * Lee las filas de `mesocycle_discipline_intent` de TODOS los mesociclos de un
 * plan, agrupadas por mesociclo.
 *
 * DEFENSIVO pre-deploy (§7, fila "Migración sin aplicar"): con una TABLA nueva
 * el error de Postgres es **42P01** (`undefined_table`), no 42703 — el helper
 * `isMissingColumnError` NO lo cubre, de ahí `isMissingRelationError`. Si la
 * migración 20260722120000 aún no está aplicada, esto devuelve `{}` y el paso
 * /objetivos sigue funcionando exactamente como en Fase 1 en vez de reventar
 * entero. Cualquier otro error también cae a `{}` (misma política que
 * fetchMyBlocks): esta lectura decora la pantalla, no la bloquea.
 */
export async function fetchBlockDisciplineIntents(
  periodizationId: string,
): Promise<Record<string, BlockDisciplineIntent[]>> {
  await requireUser();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return {};

  const supabase = await createClient();

  const { data: mesoRows, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("periodization_id", periodizationId);
  if (mesoErr) {
    console.error("[fetchBlockDisciplineIntents] mesocycles", mesoErr);
    return {};
  }
  const mesocycleIds = ((mesoRows ?? []) as Array<{ id: string }>).map((m) => m.id);
  if (mesocycleIds.length === 0) return {};

  const { data, error } = await supabase
    .from("mesocycle_discipline_intent")
    .select("mesocycle_id, discipline_code, intent_text, quality_emphasis, quality_band")
    .in("mesocycle_id", mesocycleIds);

  if (error) {
    if (isMissingRelationError(error)) {
      console.warn(
        "[fetchBlockDisciplineIntents] la tabla mesocycle_discipline_intent no existe todavía (migración 20260722120000 sin aplicar) — la pantalla sigue sin intención por disciplina",
      );
    } else {
      console.error("[fetchBlockDisciplineIntents]", error);
    }
    return {};
  }

  type Row = {
    mesocycle_id: string;
    discipline_code: string;
    intent_text: string | null;
    quality_emphasis: number | null;
    quality_band: string | null;
  };

  const byMesocycle: Record<string, BlockDisciplineIntent[]> = {};
  for (const row of (data ?? []) as unknown as Row[]) {
    const list = byMesocycle[row.mesocycle_id] ?? (byMesocycle[row.mesocycle_id] = []);
    list.push({
      disciplineCode: row.discipline_code as IntentDisciplineCode,
      intentText: row.intent_text ?? null,
      qualityEmphasis: clampQualityEmphasis(row.quality_emphasis ?? 0),
      qualityBand: (row.quality_band ?? null) as QualityBand | null,
    });
  }
  for (const key of Object.keys(byMesocycle)) {
    byMesocycle[key] = sortDisciplineIntents(byMesocycle[key]);
  }
  return byMesocycle;
}

/**
 * Persiste la intención de TODOS los bloques del plan de una sola vez: modo +
 * limitador + frase de bloque en `mesocycles`, y el conjunto completo de filas
 * por disciplina en `mesocycle_discipline_intent`. Luego hace **UN SOLO**
 * `recomputeZoneTargetsForDials` y **UN SOLO** `fillFotoGridCore` al final.
 *
 * POR QUÉ EXISTE (§5, "Coste O(N)"): `saveMesocycleBlockMode` hace un recompute
 * completo del plan + un re-render completo de la foto POR LLAMADA. Con 4
 * disciplinas x N bloques, guardar el paso /objetivos bloque a bloque sería
 * inviable — N recomputes de todo el plan para un solo gesto del coach. Aquí el
 * coste pesado se paga UNA vez, después de escribirlo todo.
 *
 * HEREDA el guard de periodización inversa de `saveMesocycleBlockMode`: con la
 * inversa activa el recompute se saltaría TODOS los microciclos y se
 * persistirían modos sin efecto visible, en silencio.
 *
 * Semántica de `disciplines` (§3.1): es un REEMPLAZO del conjunto. Se hace
 * primero el upsert y DESPUÉS el borrado de las que ya no están, para que un
 * fallo a medias deje filas de más (recuperable) y nunca filas de menos.
 */
export async function saveBlockIntents(
  periodizationId: string,
  intents: BlockIntentInput[],
): Promise<MesocycleModeActionResult> {
  const { id: coachId } = await requireUser();

  const periodizationIdCheck = UUID.safeParse(periodizationId);
  if (!periodizationIdCheck.success) return { ok: false, error: mensajeDeFormulario(periodizationIdCheck.error) };

  const intentsCheck = blockIntentsSchema.safeParse(intents);
  if (!intentsCheck.success) return { ok: false, error: mensajeDeFormulario(intentsCheck.error) };
  const blocks = intentsCheck.data;

  // Sin bloques no hay nada que persistir NI nada que recalcular: se sale antes
  // de pagar el recompute (que es justo lo que esta action existe para evitar).
  if (blocks.length === 0) return { ok: true };

  const supabase = await createClient();

  // 0. Guard de inversa — idéntico al de saveMesocycleBlockMode.
  const { data: perioInverse } = await supabase
    .from("periodizations")
    .select("is_inverse_active")
    .eq("id", periodizationId)
    .maybeSingle();
  if ((perioInverse as { is_inverse_active: boolean | null } | null)?.is_inverse_active) {
    return {
      ok: false,
      error:
        "La periodización inversa está activa: desactívala antes de fijar los objetivos de los bloques (ambos mecanismos reponderan el mismo gradiente y no se combinan en V1).",
    };
  }

  // 1. Modo / limitador / frase por bloque. Solo se escriben los campos que el
  //    caller pasó explícitamente (undefined = no tocar esa columna) — EXCEPTO
  //    `coach_block_adjusted`, que se marca `true` incondicionalmente: llegar
  //    hasta aquí (dentro de `blocks`) YA significa "el coach acaba de guardar
  //    este bloque" (persistDirty en block-objective-editor.tsx solo envía los
  //    `dirtyIds`), así que también cubre un bloque donde SOLO cambiaron las
  //    disciplinas (mode/limiterDiscipline/objectiveText undefined). Mejora 2
  //    (procedencia DURABLE): alimenta el chip "Ajustado por ti" para que
  //    sobreviva a recargar la pantalla — antes solo vivía en memoria
  //    (touchedIds, comparado contra el snapshot de props al montar).
  for (const block of blocks) {
    const includeObjective = block.objectiveText !== undefined;
    const updatePayload: {
      coach_block_mode?: BlockMode | null;
      coach_limiter_discipline?: LimiterDisciplineOption | null;
      coach_block_objective?: string | null;
      coach_block_adjusted?: boolean;
    } = {
      coach_block_adjusted: true,
    };
    if (block.mode !== undefined) updatePayload.coach_block_mode = block.mode;
    if (block.limiterDiscipline !== undefined) {
      updatePayload.coach_limiter_discipline = block.limiterDiscipline;
    }
    if (includeObjective) {
      updatePayload.coach_block_objective = normalizeIntentText(block.objectiveText);
    }

    const upd1 = await supabase
      .from("mesocycles")
      .update(updatePayload)
      .eq("id", block.mesocycleId)
      .eq("periodization_id", periodizationId);
    let updateErr = upd1.error;

    // DEFENSIVO pre-deploy: pela las columnas MÁS NUEVAS primero.
    // coach_block_adjusted (20260726090000, DEPLOY-GATED -- el usuario la
    // aplica aparte) puede faltar aunque coach_block_objective ya lleve
    // tiempo en producción. Si tras quitarla el guardado AÚN falla por
    // columna ausente, se asume que coach_block_objective tampoco existe
    // (mismo fallback que ya había) y se guarda solo modo+limitador. En
    // cualquier combinación, el resto del bloque se guarda igual -- la
    // procedencia durable cae al fallback de sesión (touchedIds) mientras la
    // migración no esté aplicada.
    if (updateErr && isMissingColumnError(updateErr)) {
      console.warn(
        "[saveBlockIntents] columna coach_block_adjusted no existe todavía (migración sin aplicar) — persistiendo el bloque sin marcar procedencia durable",
      );
      const { coach_block_adjusted: _omitAdjusted, ...withoutAdjusted } = updatePayload;
      void _omitAdjusted;
      const upd2 = await supabase
        .from("mesocycles")
        .update(withoutAdjusted)
        .eq("id", block.mesocycleId)
        .eq("periodization_id", periodizationId);
      updateErr = upd2.error;

      if (updateErr && includeObjective && isMissingColumnError(updateErr)) {
        console.warn(
          "[saveBlockIntents] columna coach_block_objective no existe todavía (migración sin aplicar) — persistiendo modo+limitador sin el objetivo",
        );
        const { coach_block_objective: _omitObjective, ...withoutObjectiveOrAdjusted } =
          withoutAdjusted;
        void _omitObjective;
        if (Object.keys(withoutObjectiveOrAdjusted).length > 0) {
          const upd3 = await supabase
            .from("mesocycles")
            .update(withoutObjectiveOrAdjusted)
            .eq("id", block.mesocycleId)
            .eq("periodization_id", periodizationId);
          updateErr = upd3.error;
        } else {
          updateErr = null;
        }
      }
    }

    if (updateErr) {
      console.error("[saveBlockIntents] update mesocycles", updateErr);
      return { ok: false, error: updateErr.message };
    }
  }

  // 2. Filas de intención por disciplina. UN upsert para TODOS los bloques.
  const now = new Date().toISOString();
  const blocksWithDisciplines = blocks.filter((b) => b.disciplines !== undefined);
  const intentRows = blocksWithDisciplines.flatMap((block) =>
    (block.disciplines ?? []).map((d) => ({
      mesocycle_id: block.mesocycleId,
      discipline_code: d.disciplineCode,
      intent_text: normalizeIntentText(d.intentText),
      quality_emphasis: clampQualityEmphasis(d.qualityEmphasis),
      quality_band: d.qualityBand ?? null,
      updated_at: now,
    })),
  );

  if (intentRows.length > 0) {
    const { error: upsertErr } = await supabase
      .from("mesocycle_discipline_intent")
      .upsert(intentRows, { onConflict: "mesocycle_id,discipline_code" });
    if (upsertErr) {
      if (isMissingRelationError(upsertErr)) {
        // Entre deploy y migración: el modo/la frase SÍ se han guardado; la
        // intención por disciplina no puede persistirse todavía. Se avisa al
        // coach en vez de fingir que se guardó.
        console.warn(
          "[saveBlockIntents] la tabla mesocycle_discipline_intent no existe todavía (migración 20260722120000 sin aplicar)",
        );
        return {
          ok: false,
          error:
            "Modo y objetivo guardados, pero la intención por disciplina aún no se puede guardar: falta aplicar la migración mesocycle_discipline_intent.",
        };
      }
      console.error("[saveBlockIntents] upsert mesocycle_discipline_intent", upsertErr);
      return { ok: false, error: `Falló al guardar la intención por disciplina: ${upsertErr.message}` };
    }
  }

  // 3. Borrar las disciplinas DESELECCIONADAS. Va DESPUÉS del upsert a
  //    propósito (ver docblock). Un delete por bloque: son borrados baratos,
  //    y el coste que esta action evita es el del recompute, no el del viaje a
  //    BD.
  for (const block of blocksWithDisciplines) {
    const kept = (block.disciplines ?? []).map((d) => d.disciplineCode);
    const del = supabase
      .from("mesocycle_discipline_intent")
      .delete()
      .eq("mesocycle_id", block.mesocycleId);
    const { error: deleteErr } =
      kept.length > 0 ? await del.not("discipline_code", "in", `(${kept.join(",")})`) : await del;
    if (deleteErr && !isMissingRelationError(deleteErr)) {
      console.error("[saveBlockIntents] delete mesocycle_discipline_intent", deleteErr);
      return {
        ok: false,
        error: `Falló al quitar las disciplinas deseleccionadas: ${deleteErr.message}`,
      };
    }
  }

  // 4. UN SOLO recompute de todo el plan, con el estado RECIÉN persistido
  //    (recomputeZoneTargetsForDials re-lee de BD, sin mesocycleOverride).
  const dials = await fetchCoachDials(periodizationId);
  const recompute = await recomputeZoneTargetsForDials(supabase, periodizationId, dials);
  if (!recompute.ok) {
    return { ok: false, error: `Objetivos guardados pero falló el recálculo: ${recompute.error}` };
  }

  const rowsToWrite = recompute.diffs
    .filter((d) => d.after !== null)
    .flatMap((d) =>
      (d.after ?? []).map((z) => ({
        microcycle_id: d.microcycleId,
        zone_code: z.zone_code,
        target_pct: z.target_pct,
        is_manual_override: false,
        updated_at: now,
      })),
    );

  if (rowsToWrite.length > 0) {
    const { error: upsertErr } = await supabase
      .from("microcycle_zone_targets")
      .upsert(rowsToWrite, { onConflict: "microcycle_id,zone_code" });
    if (upsertErr) {
      console.error("[saveBlockIntents] upsert microcycle_zone_targets", upsertErr);
      return {
        ok: false,
        error: `Objetivos guardados pero falló al escribir los targets: ${upsertErr.message}`,
      };
    }
  }

  // 5. UN SOLO re-render de la foto, con el CALENDARIO acotado a los bloques
  //    que esta llamada ha tocado (mismo criterio que saveMesocycleBlockMode).
  const calendarMicrocycleIds = await microcycleIdsOfMesocycles(
    supabase,
    blocks.map((b) => b.mesocycleId),
  );
  const fillResult = await fillFotoGridCore(
    supabase,
    periodizationId,
    "overwrite",
    coachId,
    calendarMicrocycleIds ? { calendarMicrocycleIds } : undefined,
  );
  if (!fillResult.ok) {
    return {
      ok: false,
      error: `Targets actualizados pero falló el re-render de la foto: ${fillResult.error}`,
    };
  }

  revalidatePath(`/periodization/${periodizationId}`, "page");
  revalidatePath(`/periodization/${periodizationId}/objetivos`, "page");
  return {
    ok: true,
    semanasDelEntrenadorExcluidas: fillResult.semanasDelEntrenadorExcluidas,
    semanasDelEntrenadorWeekStarts: fillResult.semanasDelEntrenadorWeekStarts,
  };
}
