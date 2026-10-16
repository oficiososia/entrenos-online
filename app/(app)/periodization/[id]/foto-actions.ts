"use server";

/**
 * Server actions de la «foto» del plan (la vista de objetivos y reparto), en
 * grupos: tipo y ciclo de recuperación de microciclos; volumen del plan y ajuste
 * global; distribución de zonas y objetivos por zona; tests y notas del microciclo;
 * modo inverso; rellenado de la rejilla (fillFotoGrid, con «desde la semana X»
 * y las opciones de ese selector en fetchOpcionesRellenarDesde); y deriva del calendario
 * respecto a la foto (fetchCalendarDrift, resyncCalendarWithFoto).
 *
 * Delega buena parte en lib/periodization (calendar-drift, foto-fill-core,
 * foto-copilot-helpers); contiene lógica propia de resolución de ids de disciplina y
 * zona y de revalidación por microciclo que no está en lib/.
 * Las llaman components/periodization/ (periodization-foto, coach-dials-panel,
 * inverse-toggle-card, adjust-plan-volume-card, entre otros). Test colocado: foto-actions.test.ts.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { conLote } from "@/lib/periodization/lotes-deshacer";
import { mensajeDeFormulario } from "@/lib/errores";
import {
  fillFotoGridCore,
  isMissingManualOverrideColumn,
  type FillFotoResult,
} from "@/lib/periodization/foto-fill-core";
import { renormalizeTo100 } from "@/lib/periodization/foto-copilot-helpers";
import {
  loadCalendarDrift,
  resyncCalendarWithFotoCore,
} from "@/lib/periodization/calendar-drift";
import {
  cargarOpcionesRellenarDesde,
  type OpcionesRellenarDesde,
} from "@/lib/periodization/semanas-del-entrenador";
import { isWeekLived } from "@/lib/periodization/plan-temporal-state";
import { exigirFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";

/**
 * Las escrituras del MOTOR DE LA FOTO (tipo de semana, horas por disciplina,
 * ajuste global, % por zona e inversa) son una función en reserva
 * («motor_foto»): la estructura del plan se edita en el mapa de temporada.
 * Las aplican la barra del motor (reserva del plan) y las tarjetas del
 * copiloto —también las viejas del historial del chat—, así que la puerta va
 * aquí y no solo en la pantalla. Con la función apagada, no escriben.
 */
async function motorDeLaFotoApagado(): Promise<FotoActionResult | null> {
  const enReserva = await exigirFuncionEnReserva("motor_foto");
  return enReserva ? { ok: false, error: enReserva } : null;
}

/**
 * Server actions used by the inline editors of the periodization "foto" pivot
 * table (Excel-like view).
 *
 * Each action:
 *  - calls `requireUser()` (RLS does the real auth check on the row)
 *  - validates input with zod
 *  - issues a single upsert / update / delete
 *  - revalidates the periodization page so the next render reflects the change
 */

export type FotoActionResult =
  | { ok: true }
  | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Schemas                                                                    */
/* -------------------------------------------------------------------------- */

const UUID = z.string().uuid({ message: "ID inválido." });

const MICROCYCLE_TYPES = ["AJUSTE", "CARGA", "REC", "IMPACTO", "RECU"] as const;
const microcycleTypeSchema = z.enum(MICROCYCLE_TYPES);

const disciplineCodeSchema = z.string().min(1).max(40);

/**
 * Campos del volumen planificado de una semana × disciplina.
 *
 * Los CUATRO son opcionales, y ausencia y `null` significan cosas DISTINTAS:
 * ausente = "no lo toques" (la columna se queda como está), `null` = "bórralo".
 * `upsertPlanVolume` traduce esa diferencia al upsert: solo escribe las
 * columnas presentes en el payload.
 *
 * Por qué importa: la celda de la foto manda siempre la fila entera (edita un
 * campo sobre los otros tres que ya tenía), pero las tarjetas del copiloto solo
 * conocen sesiones y horas. Cuando esas mandaban `planned_distance_m: null` y
 * `notes: null` fijos para "rellenar el hueco", aceptar la propuesta BORRABA
 * los km y las notas de cada semana tocada.
 */
const planVolumePayloadSchema = z.object({
  planned_distance_m: z.number().int().nonnegative().nullable().optional(),
  planned_duration_s: z.number().int().nonnegative().nullable().optional(),
  planned_sessions_count: z.number().int().nonnegative().nullable().optional(),
  notes: z.string().nullable().optional(),
});

const zoneCodeSchema = z.string().regex(/^Z[1-9]$/u, "Código de zona inválido.");

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Resolves a periodization_id from a microcycle_id so we can revalidate the
 * right page. RLS-safe because RLS on microcycles already restricts to the
 * coach's athletes.
 */
async function findPeriodizationIdFromMicrocycle(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  microcycleId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("microcycles")
    .select("mesocycles!inner ( periodization_id )")
    .eq("id", microcycleId)
    .maybeSingle();
  if (error || !data) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const meso = (data as any).mesocycles;
  if (!meso) return null;
  return (meso.periodization_id as string) ?? null;
}

async function revalidateFotoForMicrocycle(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  microcycleId: string,
): Promise<void> {
  const periodizationId = await findPeriodizationIdFromMicrocycle(
    supabase,
    microcycleId,
  );
  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`, "page");
  }
}

async function resolveDisciplineId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  code: string,
): Promise<number | null> {
  const { data, error } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  if (error || !data) return null;
  return (data as { id: number }).id;
}

async function resolveZoneId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  zoneCode: string,
  disciplineId: number,
): Promise<number | null> {
  const { data, error } = await supabase
    .from("zones")
    .select("id")
    .eq("code", zoneCode)
    .eq("discipline_id", disciplineId)
    .maybeSingle();
  if (error || !data) return null;
  return (data as { id: number }).id;
}

/* -------------------------------------------------------------------------- */
/* upsertMicrocycleType                                                       */
/* -------------------------------------------------------------------------- */

export async function upsertMicrocycleType(input: {
  microcycleId: string;
  type: (typeof MICROCYCLE_TYPES)[number] | null;
}): Promise<FotoActionResult> {
  await requireUser();
  const apagado = await motorDeLaFotoApagado();
  if (apagado) return apagado;
  const supabase = await createClient();

  const idCheck = UUID.safeParse(input.microcycleId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  if (input.type !== null) {
    const typeCheck = microcycleTypeSchema.safeParse(input.type);
    if (!typeCheck.success) return { ok: false, error: mensajeDeFormulario(typeCheck.error) };
  }

  const { error } = await supabase
    .from("microcycles")
    .update({ microcycle_type: input.type })
    .eq("id", input.microcycleId);

  if (error) {
    console.error("[upsertMicrocycleType]", error);
    return { ok: false, error: error.message };
  }

  await revalidateFotoForMicrocycle(supabase, input.microcycleId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* upsertRecoveryCycleOverride                                                */
/* -------------------------------------------------------------------------- */

/** Mismo rango que la ficha del atleta (`lib/athletes/field-actions.ts`): 2-8. */
const recoveryCycleOverrideSchema = z.number().int().min(2).max(8).nullable();

/**
 * Escribe `periodizations.recovery_cycle_weeks_override` — el nivel PLAN de la
 * cascada del ciclo de recuperación (plan → atleta → doctrina por fase, ver
 * `lib/periodization/ciclo-de-recuperacion.ts`). `null` = heredar del atleta.
 *
 * El campo se pintaba y se leía pero NO tenía escritor ni migración (hallazgo
 * C-5 del diseño D3); este action + la migración de regularización lo
 * convierten en un override real. Escribirlo NO regenera nada: la cadencia
 * nueva se aplica en el siguiente «Regenerar foto» — decisión deliberada,
 * un plan no se reescribe solo (R-6 del diseño D3).
 */
export async function upsertRecoveryCycleOverride(input: {
  periodizationId: string;
  value: number | null;
}): Promise<FotoActionResult> {
  await requireUser();
  const supabase = await createClient();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const valueCheck = recoveryCycleOverrideSchema.safeParse(input.value);
  if (!valueCheck.success) {
    return { ok: false, error: "El ciclo del plan debe ser un entero de 2 a 8 (o heredar)." };
  }

  const { error } = await supabase
    .from("periodizations")
    .update({ recovery_cycle_weeks_override: valueCheck.data })
    .eq("id", input.periodizationId);

  if (error) {
    console.error("[upsertRecoveryCycleOverride]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* upsertPlanVolume                                                           */
/* -------------------------------------------------------------------------- */

export async function upsertPlanVolume(input: {
  microcycleId: string;
  disciplineCode: string;
  payload: z.infer<typeof planVolumePayloadSchema>;
}): Promise<FotoActionResult> {
  await requireUser();
  const apagado = await motorDeLaFotoApagado();
  if (apagado) return apagado;
  const supabase = await createClient();

  const idCheck = UUID.safeParse(input.microcycleId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  const discCheck = disciplineCodeSchema.safeParse(input.disciplineCode);
  if (!discCheck.success) return { ok: false, error: mensajeDeFormulario(discCheck.error) };

  const payloadCheck = planVolumePayloadSchema.safeParse(input.payload);
  if (!payloadCheck.success) return { ok: false, error: mensajeDeFormulario(payloadCheck.error) };

  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }

  const payload = payloadCheck.data;
  // Solo viajan las columnas PRESENTES en el payload. PostgREST traduce el
  // upsert a `insert ... on conflict do update set <columnas enviadas>`, asi
  // que lo que no se manda no se toca: un llamante que solo conoce sesiones y
  // horas (las tarjetas del copiloto) ya no puede borrar los km ni las notas
  // que el coach habia escrito en esa semana.
  const row = {
    microcycle_id: input.microcycleId,
    discipline_id: disciplineId,
    // Edicion inline del coach (celda de la foto o card de propuesta
    // aceptada) marca la fila como override manual. El motor
    // (seed_microcycle_plan_volume / fillFotoGridCore) respeta esta marca
    // y nunca la reescribe, ni en modo overwrite (Fase 4, contrato
    // SAVED_WEEKS; ver migracion 20260701150000_plan_volume_manual_override.sql).
    is_manual_override: true,
    updated_at: new Date().toISOString(),
    ...(payload.planned_distance_m !== undefined
      ? { planned_distance_m: payload.planned_distance_m }
      : {}),
    ...(payload.planned_duration_s !== undefined
      ? { planned_duration_s: payload.planned_duration_s }
      : {}),
    ...(payload.planned_sessions_count !== undefined
      ? { planned_sessions_count: payload.planned_sessions_count }
      : {}),
    ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
  };

  const { error } = await supabase
    .from("microcycle_plan_volume")
    .upsert(row, { onConflict: "microcycle_id,discipline_id" });

  if (error) {
    console.error("[upsertPlanVolume]", error);
    return { ok: false, error: error.message };
  }

  await revalidateFotoForMicrocycle(supabase, input.microcycleId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* applyGlobalVolumeAdjustment - Fase 6: acepta la propuesta de la tool      */
/* adjust_global_volume en un solo batch (mismo campo/semantica que           */
/* upsertPlanVolume, pero para N microciclos x disciplina a la vez).         */
/* -------------------------------------------------------------------------- */

const globalVolumeChangeSchema = z.object({
  microcycleId: UUID,
  disciplineCode: disciplineCodeSchema,
  planned_duration_s: z.number().int().nonnegative(),
});

const applyGlobalVolumeInputSchema = z.object({
  periodizationId: UUID,
  changes: z.array(globalVolumeChangeSchema).min(1, "Se requiere al menos un cambio."),
});

/**
 * Persiste el batch de cambios de horas de `adjust_global_volume` (Fase 6).
 * Cada fila se marca `is_manual_override = true`: aceptar la propuesta ES la
 * edicion del coach (mismo criterio que `upsertPlanVolume`): sobrevive a
 * futuros recalculos de diales/objetivos (contrato SAVED_WEEKS).
 *
 * La tool ya excluyo las filas con override previo al construir `changes`
 * (nunca las pisa), asi que aqui no se vuelve a filtrar: solo se escribe lo
 * que la propuesta trae.
 */
export async function applyGlobalVolumeAdjustment(
  input: z.infer<typeof applyGlobalVolumeInputSchema>,
): Promise<FotoActionResult> {
  const parsed = applyGlobalVolumeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };

  await requireUser();
  const apagado = await motorDeLaFotoApagado();
  if (apagado) return apagado;
  const supabase = await createClient();

  const { data: disciplinesData } = await supabase.from("disciplines").select("id, code");
  const discIdByCode = new Map<string, number>((disciplinesData ?? []).map((d) => [d.code, d.id]));

  const now = new Date().toISOString();
  const rows: Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_duration_s: number;
    is_manual_override: boolean;
    updated_at: string;
  }> = [];
  for (const change of parsed.data.changes) {
    const disciplineId = discIdByCode.get(change.disciplineCode);
    if (disciplineId === undefined) {
      return { ok: false, error: `Disciplina '${change.disciplineCode}' no encontrada.` };
    }
    rows.push({
      microcycle_id: change.microcycleId,
      discipline_id: disciplineId,
      planned_duration_s: change.planned_duration_s,
      is_manual_override: true,
      updated_at: now,
    });
  }

  const { error } = await supabase
    .from("microcycle_plan_volume")
    .upsert(rows, { onConflict: "microcycle_id,discipline_id" });

  if (error) {
    console.error("[applyGlobalVolumeAdjustment]", error);
    return { ok: false, error: error.message };
  }

  revalidatePath(`/periodization/${parsed.data.periodizationId}`, "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* upsertZoneDistribution                                                     */
/* -------------------------------------------------------------------------- */

export async function upsertZoneDistribution(input: {
  microcycleId: string;
  zoneCode: string;
  disciplineCode: string;
  sessions: number;
}): Promise<FotoActionResult> {
  await requireUser();
  const supabase = await createClient();

  const idCheck = UUID.safeParse(input.microcycleId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  const zoneCheck = zoneCodeSchema.safeParse(input.zoneCode);
  if (!zoneCheck.success) return { ok: false, error: mensajeDeFormulario(zoneCheck.error) };

  const discCheck = disciplineCodeSchema.safeParse(input.disciplineCode);
  if (!discCheck.success) return { ok: false, error: mensajeDeFormulario(discCheck.error) };

  const sessionsCheck = z.number().int().nonnegative().safeParse(input.sessions);
  if (!sessionsCheck.success) {
    return { ok: false, error: mensajeDeFormulario(sessionsCheck.error) };
  }

  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }
  const zoneId = await resolveZoneId(supabase, input.zoneCode, disciplineId);
  if (zoneId === null) {
    return {
      ok: false,
      error: `Zona '${input.zoneCode}' no encontrada para disciplina '${input.disciplineCode}'.`,
    };
  }

  const baseRow = {
    microcycle_id: input.microcycleId,
    zone_id: zoneId,
    discipline_id: disciplineId,
    planned_sessions_count: input.sessions,
    updated_at: new Date().toISOString(),
  };

  // Edicion inline del coach (popover de la celda de zona de la foto) marca la
  // fila como override manual, EXACTAMENTE igual que `upsertPlanVolume` con las
  // horas: fillFotoGridCore en modo overwrite ("Regenerar") ni borra ni
  // reescribe estas filas (ver migracion
  // 20260809120000_zone_distribution_manual_override.sql). Antes de esa columna,
  // "Regenerar" se llevaba por delante en silencio lo que el coach escribia aqui.
  const { error } = await supabase
    .from("microcycle_zone_distribution")
    .upsert({ ...baseRow, is_manual_override: true }, {
      onConflict: "microcycle_id,zone_id,discipline_id",
    });

  if (error) {
    // DEGRADACION SUAVE: entre el deploy del codigo y la aplicacion MANUAL de la
    // migracion, la columna no existe y PostgREST responde PGRST204 ("Could not
    // find the 'is_manual_override' column … in the schema cache"). Guardar el
    // numero sin marca es peor que con marca, pero infinitamente mejor que no
    // guardar nada: se reintenta sin el campo y se avisa por log (mismo criterio
    // fail-soft que `listStrengthExercises` con el catalogo sin desplegar).
    if (isMissingManualOverrideColumn(error)) {
      console.warn(
        "[upsertZoneDistribution] microcycle_zone_distribution.is_manual_override no existe todavia (migracion 20260809120000 sin aplicar) — se guarda SIN marca manual: 'Regenerar' seguira rehaciendo esta celda",
      );
      const { error: retryErr } = await supabase
        .from("microcycle_zone_distribution")
        .upsert(baseRow, { onConflict: "microcycle_id,zone_id,discipline_id" });
      if (retryErr) {
        console.error("[upsertZoneDistribution] retry sin marca", retryErr);
        return { ok: false, error: retryErr.message };
      }
      await revalidateFotoForMicrocycle(supabase, input.microcycleId);
      return { ok: true };
    }
    console.error("[upsertZoneDistribution]", error);
    return { ok: false, error: error.message };
  }

  await revalidateFotoForMicrocycle(supabase, input.microcycleId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* upsertMicrocycleTest                                                       */
/* -------------------------------------------------------------------------- */

const testDescriptionSchema = z.string().trim().min(1).max(500);

export async function upsertMicrocycleTest(input: {
  microcycleId: string;
  description: string;
}): Promise<FotoActionResult> {
  await requireUser();
  const supabase = await createClient();

  const idCheck = UUID.safeParse(input.microcycleId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  const descCheck = testDescriptionSchema.safeParse(input.description);
  if (!descCheck.success) return { ok: false, error: mensajeDeFormulario(descCheck.error) };

  const { error } = await supabase
    .from("microcycle_tests")
    .upsert(
      {
        microcycle_id: input.microcycleId,
        description: descCheck.data,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "microcycle_id" },
    );

  if (error) {
    console.error("[upsertMicrocycleTest]", error);
    return { ok: false, error: error.message };
  }

  await revalidateFotoForMicrocycle(supabase, input.microcycleId);
  return { ok: true };
}

export async function deleteMicrocycleTest(input: {
  microcycleId: string;
}): Promise<FotoActionResult> {
  await requireUser();
  const supabase = await createClient();

  const idCheck = UUID.safeParse(input.microcycleId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  const { error } = await supabase
    .from("microcycle_tests")
    .delete()
    .eq("microcycle_id", input.microcycleId);

  if (error) {
    console.error("[deleteMicrocycleTest]", error);
    return { ok: false, error: error.message };
  }

  await revalidateFotoForMicrocycle(supabase, input.microcycleId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* upsertMicrocycleNote                                                       */
/* -------------------------------------------------------------------------- */

const microcycleNoteSchema = z.string().trim().max(500);

/**
 * Fila "Nota de la semana" de la Foto — texto libre del coach persistido en
 * `microcycles.notes`. A diferencia de `upsertMicrocycleTest`/`deleteMicrocycleTest`
 * (tabla hija `microcycle_tests`, con fila propia que crear/borrar), `notes` es
 * una columna simple de `microcycles` — mismo patrón que `upsertMicrocycleType`:
 * un único `.update()` que acepta `null` para borrar, sin acción de delete aparte.
 */
export async function upsertMicrocycleNote(input: {
  microcycleId: string;
  note: string | null;
}): Promise<FotoActionResult> {
  await requireUser();
  const supabase = await createClient();

  const idCheck = UUID.safeParse(input.microcycleId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  let noteValue: string | null = null;
  if (input.note !== null) {
    const noteCheck = microcycleNoteSchema.safeParse(input.note);
    if (!noteCheck.success) return { ok: false, error: mensajeDeFormulario(noteCheck.error) };
    noteValue = noteCheck.data === "" ? null : noteCheck.data;
  }

  const { error } = await supabase
    .from("microcycles")
    .update({ notes: noteValue })
    .eq("id", input.microcycleId);

  if (error) {
    console.error("[upsertMicrocycleNote]", error);
    return { ok: false, error: error.message };
  }

  await revalidateFotoForMicrocycle(supabase, input.microcycleId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* upsertMicrocycleZoneTargets — overwrite zone targets + re-render foto      */
/* -------------------------------------------------------------------------- */

const upsertZoneTargetsInputSchema = z.object({
  periodizationId: UUID,
  updates: z
    .array(
      z.object({
        microcycleId: UUID,
        targets: z
          .record(
            z.string().regex(/^Z[1-9]$/u, "Codigo de zona invalido."),
            z.number().min(0).max(100),
          )
          .refine((t) => Object.keys(t).length > 0, {
            message: "targets no puede estar vacio.",
          }),
      }),
    )
    .min(1, "Se requiere al menos un update."),
  reason: z.string().max(500).optional(),
});

/**
 * Reescribe los targets de zona de los microciclos indicados y re-renderiza la
 * foto completa llamando a fillFotoGridCore en modo "overwrite".
 *
 * Uso principal: herramienta del agente `shape_foto_distribution` (Fase 3),
 * que propone nuevos targets y los persiste tras la aceptacion del coach.
 *
 * Comportamiento:
 *  1. Autentica al coach (requireUser).
 *  2. Valida el input con zod.
 *  3. Para cada microciclo: renormaliza a 100 y hace upsert de cada zona en
 *     microcycle_zone_targets con is_manual_override = true.
 *  4. Llama a fillFotoGridCore(overwrite) para recomputar distribucion + horas.
 *  5. revalidatePath para refrescar la pagina.
 *
 * La tabla microcycle_zone_targets usa zone_code (text) directamente; NO
 * requiere resolver zone_id. El PK es (microcycle_id, zone_code).
 */
export async function upsertMicrocycleZoneTargets(input: {
  periodizationId: string;
  updates: Array<{ microcycleId: string; targets: Record<string, number> }>;
  reason?: string;
}): Promise<FotoActionResult> {
  const { id: coachId } = await requireUser();
  const apagado = await motorDeLaFotoApagado();
  if (apagado) return apagado;

  const parsed = upsertZoneTargetsInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: mensajeDeFormulario(parsed.error) };
  }

  const supabase = await createClient();
  const now = new Date().toISOString();

  try {
    for (const update of parsed.data.updates) {
      const normalized = renormalizeTo100(update.targets);

      const rows = Object.entries(normalized).map(([zoneCode, targetPct]) => ({
        microcycle_id: update.microcycleId,
        zone_code: zoneCode,
        target_pct: targetPct,
        is_manual_override: true,
        updated_at: now,
      }));

      if (rows.length === 0) continue;

      const { error: upsertErr } = await supabase
        .from("microcycle_zone_targets")
        .upsert(rows, { onConflict: "microcycle_id,zone_code" });

      if (upsertErr) {
        console.error("[upsertMicrocycleZoneTargets] upsert", upsertErr);
        return {
          ok: false,
          error: `Error al guardar targets del microciclo ${update.microcycleId}: ${upsertErr.message}`,
        };
      }
    }
  } catch (err) {
    console.error("[upsertMicrocycleZoneTargets] unexpected", err);
    return {
      ok: false,
      error: `Error inesperado al escribir targets de zona: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  // Re-renderizar la foto desde los nuevos targets. El CALENDARIO se acota a
  // los microciclos que esta llamada ha tocado (P0: antes, cambiar los targets
  // de UNA semana borraba las asignaciones de TODAS — con ellas, las propuestas
  // de IA aceptadas y los entrenos que el coach había puesto a mano). La
  // rejilla se sigue recomputando entera a propósito: ver FillFotoOptions.
  const fillResult = await fillFotoGridCore(
    supabase,
    parsed.data.periodizationId,
    "overwrite",
    coachId,
    { calendarMicrocycleIds: parsed.data.updates.map((u) => u.microcycleId) },
  );
  if (!fillResult.ok) {
    return {
      ok: false,
      error: `Targets guardados pero fallo el re-render de la foto: ${fillResult.error}`,
    };
  }

  revalidatePath(`/periodization/${parsed.data.periodizationId}`, "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* setPeriodizationInverse - Fase 6: acepta/revierte la propuesta de la tool */
/* set_inverse. Persiste el flag periodizations.is_inverse_active y escribe  */
/* los targets invertidos por la MISMA ruta que shape_foto_distribution      */
/* (upsertMicrocycleZoneTargets), respetando is_manual_override.             */
/* -------------------------------------------------------------------------- */

const setInverseInputSchema = z.object({
  periodizationId: UUID,
  enabled: z.boolean(),
  proposed: z
    .array(
      z.object({
        microcycleId: UUID,
        targets: z.record(z.string().regex(/^Z[1-9]$/u), z.number().min(0).max(100)),
      }),
    )
    .min(1, "Se requiere al menos un microciclo propuesto."),
});

/**
 * Acepta la propuesta Modo B de `set_inverse` (lib/ai/tools.ts): escribe los
 * targets de zona ya invertidos (calculados por la tool, deterministas) y
 * marca `periodizations.is_inverse_active` con el nuevo valor. El coach debe
 * confirmar explicitamente desde la card (nunca se llama sin aceptacion).
 */
export async function setPeriodizationInverse(
  input: z.infer<typeof setInverseInputSchema>,
): Promise<FotoActionResult> {
  const parsed = setInverseInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: mensajeDeFormulario(parsed.error) };

  const apagado = await motorDeLaFotoApagado();
  if (apagado) return apagado;

  // Reusa la escritura de targets + re-render de upsertMicrocycleZoneTargets
  // (mismo camino que aceptar una propuesta de shape_foto_distribution).
  const writeResult = await upsertMicrocycleZoneTargets({
    periodizationId: parsed.data.periodizationId,
    updates: parsed.data.proposed,
    reason: parsed.data.enabled ? "set_inverse:enable" : "set_inverse:disable",
  });
  if (!writeResult.ok) return writeResult;

  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("periodizations")
    .update({ is_inverse_active: parsed.data.enabled })
    .eq("id", parsed.data.periodizationId);
  if (error) {
    console.error("[setPeriodizationInverse] update flag", error);
    return {
      ok: false,
      error: `Targets invertidos pero fallo al guardar el estado del plan: ${error.message}`,
    };
  }

  revalidatePath(`/periodization/${parsed.data.periodizationId}`, "page");
  return { ok: true };
}

/** Lee el flag actual de periodizacion inversa (para el panel al montar). */
export async function fetchPeriodizationInverse(periodizationId: string): Promise<boolean> {
  await requireUser();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return false;

  const supabase = await createClient();
  const { data } = await supabase
    .from("periodizations")
    .select("is_inverse_active")
    .eq("id", periodizationId)
    .maybeSingle();
  return Boolean((data as { is_inverse_active: boolean | null } | null)?.is_inverse_active);
}

/* -------------------------------------------------------------------------- */
/* fillFotoGrid — deterministic auto-fill of the zone × discipline grid       */
/* -------------------------------------------------------------------------- */

const fillModeSchema = z.enum(["fill-empty", "overwrite"]);
const desdeSemanaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "La semana de inicio no es una fecha válida." })
  .optional();

/**
 * Lo que necesita el selector «desde la semana…» de la barra de la Foto. Solo
 * lectura; devuelve `null` ante cualquier fallo (la barra se queda como
 * siempre). Ver `cargarOpcionesRellenarDesde`.
 */
export async function fetchOpcionesRellenarDesde(
  periodizationId: string,
): Promise<OpcionesRellenarDesde | null> {
  await requireUser();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return null;
  const supabase = await createClient();
  return cargarOpcionesRellenarDesde(supabase, idCheck.data, (w) => isWeekLived(w));
}

/**
 * Thin server wrapper around the testable core (lib/periodization/foto-fill-core).
 * The core holds the deterministic distribution + DB I/O so it can be exercised
 * end-to-end by the integration harness with a service-role client; here we only
 * add auth + revalidation.
 *
 * mode:
 *   - "fill-empty": only touches microcycles with NO distribution yet (never
 *     clobbers cells the coach already edited).
 *   - "overwrite": deletes and regenerates the grid for every week.
 */
export async function fillFotoGrid(input: {
  periodizationId: string;
  mode: "fill-empty" | "overwrite";
  /**
   * «Rellenar desde la semana X»: lunes ISO de la primera semana que se puede
   * escribir (FillFotoOptions.desdeWeekStart). Ausente = todo el plan.
   */
  desdeSemana?: string | null;
}): Promise<FillFotoResult & { loteId?: string | null }> {
  const { id: coachId } = await requireUser();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const modeCheck = fillModeSchema.safeParse(input.mode);
  if (!modeCheck.success) return { ok: false, error: mensajeDeFormulario(modeCheck.error) };
  const desdeCheck = desdeSemanaSchema.safeParse(input.desdeSemana ?? undefined);
  if (!desdeCheck.success) return { ok: false, error: mensajeDeFormulario(desdeCheck.error) };

  const supabase = await createClient();
  // coachId lets the core ALSO seed the HOURS dimension (microcycle_plan_volume)
  // via the seed_microcycle_plan_volume RPC, which re-checks ownership in SQL.
  // DESHACER (lotes-deshacer.ts): la pasada queda registrada para poder
  // deshacerla con un clic; sin la migración, corre igual y `loteId` es null.
  const { resultado: result, loteId } = await conLote(
    supabase,
    { periodizationId: input.periodizationId, tipo: input.mode === "overwrite" ? "regenerar" : "rellenar" },
    () =>
      fillFotoGridCore(
        supabase,
        input.periodizationId,
        input.mode,
        coachId,
        desdeCheck.data ? { desdeWeekStart: desdeCheck.data } : undefined,
      ),
  );
  if (result.ok) {
    revalidatePath(`/periodization/${input.periodizationId}`, "page");
  }
  return { ...result, loteId };
}

/**
 * «COMPLETAR ESTA SEMANA» — la máquina rellena SOLO los días libres de una
 * semana que el entrenador ha empezado, descontando lo que ya hay y sin borrar
 * nada (lib/periodization/completar-semana.ts). Es la única pasada que entra en
 * una semana con entrenos suyos, y solo porque él lo pide para esa semana.
 * Sin LLM: el mismo motor determinista que «Rellenar».
 */
export async function completarSemana(input: {
  periodizationId: string;
  microcycleId: string;
}): Promise<FillFotoResult & { loteId?: string | null }> {
  const { id: coachId } = await requireUser();
  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const mcCheck = UUID.safeParse(input.microcycleId);
  if (!mcCheck.success) return { ok: false, error: mensajeDeFormulario(mcCheck.error) };

  const supabase = await createClient();
  const { resultado: result, loteId } = await conLote(
    supabase,
    { periodizationId: idCheck.data, tipo: "completar_semana" },
    () =>
      fillFotoGridCore(supabase, idCheck.data, "fill-empty", coachId, {
        completarSemanaId: mcCheck.data,
      }),
  );
  if (result.ok) revalidatePath(`/periodization/${idCheck.data}`, "page");
  return { ...result, loteId };
}

/* -------------------------------------------------------------------------- */
/* Desfase foto ↔ calendario — DETECTAR y (solo si el coach acepta) RE-DERIVAR */
/* Ver lib/periodization/calendar-drift.ts para el porqué y la señal exacta.   */
/* -------------------------------------------------------------------------- */

export interface CalendarDriftSummary {
  /** Semanas cuyo calendario va por detrás de la foto. 0 = todo al día. */
  staleWeeks: number;
  /** Sesiones AUTOMÁTICAS que se rehacen si el coach acepta. */
  replaceable: number;
  /** `week_start` de las semanas desfasadas, en orden, para redactar el aviso. */
  weekStarts: string[];
}

/**
 * Lee el estado del desfase para el banner de la foto. Solo lectura: no escribe
 * ni propone nada por su cuenta. Ante cualquier fallo devuelve "sin desfase"
 * (`loadCalendarDrift` nunca lanza) — un banner falso empujaría al coach a
 * rehacer un calendario que estaba bien.
 */
export async function fetchCalendarDrift(
  periodizationId: string,
): Promise<CalendarDriftSummary> {
  const none: CalendarDriftSummary = { staleWeeks: 0, replaceable: 0, weekStarts: [] };
  await requireUser();
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return none;

  const supabase = await createClient();
  const drift = await loadCalendarDrift(supabase, periodizationId);
  const stale = drift.weeks.filter((w) => w.stale);
  return {
    staleWeeks: stale.length,
    replaceable: drift.replaceableInStale,
    weekStarts: stale
      .map((w) => w.weekStart)
      .filter((d): d is string => d != null)
      .sort(),
  };
}

/**
 * ACEPTACIÓN del coach: rehace las sesiones del calendario de las semanas
 * desfasadas con el reparto ACTUAL de la foto.
 *
 * El alcance NO viene del cliente: se vuelve a detectar en el servidor
 * (`resyncCalendarWithFotoCore` llama a `loadCalendarDrift` otra vez), así que
 * un id manipulado no puede ampliar lo que se toca ni colar un microciclo de
 * otro plan. Lo manual, lo validado y lo aceptado sigue intacto por el criterio
 * de propiedad de siempre (`isEngineSeededAssignment`).
 */
export async function resyncCalendarWithFoto(input: {
  periodizationId: string;
}): Promise<
  | { ok: true; weeks: number; created: number; generated: number; preserved: number }
  | { ok: false; error: string }
> {
  const { id: coachId } = await requireUser();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };

  const supabase = await createClient();
  const result = await resyncCalendarWithFotoCore(supabase, input.periodizationId, coachId);
  if (!result.ok) return result;

  revalidatePath(`/periodization/${input.periodizationId}`, "page");
  return {
    ok: true,
    weeks: result.weeks,
    created: result.created,
    generated: result.generated,
    preserved: result.preserved,
  };
}
