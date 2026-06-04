"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import {
  assignSessionSchema,
  assignmentCreateSchema,
  assignmentUpdateSchema,
  mesocycleUpdateSchema,
  microcycleTargetTssSchema,
  periodizationCreateSchema,
  periodizationUpdateSchema,
} from "@/lib/schemas";
import {
  addDays,
  enumerateWeekStarts,
  formatDate,
  getISOWeekStart,
  parseDate,
} from "@/lib/periodization/utils";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

function firstZodMessage(err: { issues: { message: string }[] }): string {
  return err.issues[0]?.message ?? "Datos del formulario no válidos.";
}

// ---------------------------------------------------------------------------
// createPeriodization
// ---------------------------------------------------------------------------

interface CreatePayload {
  athlete_id: string;
  name: string;
  start_date: string;
  end_date: string;
  target_event: string | null;
  notes: string | null;
  event_type: "sprint" | "olimpico" | "medio" | "iron" | "otro" | null;
  event_date: string | null;
  methodology_id?: string | null;
  mesocycles: Array<{
    phase_code: string;
    start_date: string;
    end_date: string;
    notes: string | null;
    weekly_hours_target: number | null;
  }>;
}

/**
 * Maps a training_phases.code string to the methodology zone template
 * phase_code ('base' | 'build' | 'peak' | 'race'). Defaults to 'base'.
 */
function toMethodologyPhaseCode(
  phaseCode: string,
): "base" | "build" | "peak" | "race" {
  const lower = phaseCode.toLowerCase();
  if (
    lower.includes("build") ||
    lower.includes("preparatorio_especial") ||
    lower.includes("specific")
  ) {
    return "build";
  }
  if (
    lower.includes("peak") ||
    lower.includes("pico") ||
    lower.includes("afilamiento") ||
    lower.includes("pre_competi")
  ) {
    return "peak";
  }
  if (
    lower.includes("race") ||
    lower.includes("competi")
  ) {
    return "race";
  }
  // base / preparatorio_general / prep → 'base'
  return "base";
}

export async function createPeriodization(
  payload: CreatePayload,
): Promise<ActionResult<{ id: string }>> {
  const parsed = periodizationCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }
  const data = parsed.data;

  if (data.start_date > data.end_date) {
    return { ok: false, error: "La fecha final debe ser posterior al inicio." };
  }

  // Si hay event_date, debe caer dentro del rango.
  if (data.event_date) {
    if (data.event_date < data.start_date || data.event_date > data.end_date) {
      return {
        ok: false,
        error: "La fecha del evento debe estar dentro del rango de la periodización.",
      };
    }
  }

  const supabase = await createClient();

  // Map phase codes → ids
  const { data: phases, error: phasesErr } = await supabase
    .from("training_phases")
    .select("id, code");
  if (phasesErr || !phases) {
    return { ok: false, error: "No se pudo cargar el catálogo de fases." };
  }
  const phaseIdByCode = new Map<string, number>();
  for (const p of phases) phaseIdByCode.set(p.code, p.id);

  // Insert periodization
  const { data: created, error: insertErr } = await supabase
    .from("periodizations")
    .insert({
      athlete_id: data.athlete_id,
      name: data.name,
      start_date: data.start_date,
      end_date: data.end_date,
      target_event: data.target_event ?? null,
      notes: data.notes ?? null,
      event_type: data.event_type ?? null,
      event_date: data.event_date ?? null,
      methodology_id: data.methodology_id ?? null,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[createPeriodization] insert", insertErr);
    return {
      ok: false,
      error: "No hemos podido crear la periodización.",
    };
  }

  // Build phase_code-per-meso for later auto-seed (index maps to mesocycle order)
  const mesoPhaseCodeByIdx: string[] = data.mesocycles.map((m) => m.phase_code);

  // Insert mesocycles
  const mesoRows = data.mesocycles.map((m, idx) => {
    const pid = phaseIdByCode.get(m.phase_code);
    if (pid == null) {
      return null;
    }
    return {
      periodization_id: created.id,
      phase_id: pid,
      start_date: m.start_date,
      end_date: m.end_date,
      order_index: idx,
      notes: m.notes ?? null,
      weekly_hours_target: m.weekly_hours_target ?? null,
    };
  });

  const validRows = mesoRows.filter((r): r is NonNullable<typeof r> => r !== null);
  if (validRows.length === 0) {
    return { ok: false, error: "Fases no válidas en los mesociclos." };
  }

  const { data: insertedMesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .insert(validRows)
    .select("id, start_date, end_date, order_index");

  if (mesoErr || !insertedMesos) {
    console.error("[createPeriodization] mesocycles", mesoErr);
    // Best-effort cleanup
    await supabase.from("periodizations").delete().eq("id", created.id);
    return {
      ok: false,
      error: "No hemos podido crear los mesociclos.",
    };
  }

  // For each mesocycle, insert microcycles (one per ISO week intersecting it)
  const microRows: Array<{
    mesocycle_id: string;
    week_start: string;
    intensity_target: string | null;
  }> = [];
  // Track which mesocycle_id maps to which phase_code (for auto-seed)
  const mesoIdToPhaseCode = new Map<string, string>();
  for (const m of insertedMesos) {
    const phaseCode = mesoPhaseCodeByIdx[m.order_index] ?? "base";
    mesoIdToPhaseCode.set(m.id, phaseCode);
    const weeks = enumerateWeekStarts(parseDate(m.start_date), parseDate(m.end_date));
    for (const w of weeks) {
      microRows.push({
        mesocycle_id: m.id,
        week_start: formatDate(w),
        intensity_target: null,
      });
    }
  }

  let insertedMicroIds: Array<{ id: string; mesocycle_id: string }> = [];
  if (microRows.length > 0) {
    const { data: insertedMicros, error: microErr } = await supabase
      .from("microcycles")
      .insert(microRows)
      .select("id, mesocycle_id");
    if (microErr) {
      console.error("[createPeriodization] microcycles", microErr);
      // Don't roll back; mesos can be useful.
    } else {
      insertedMicroIds = (insertedMicros ?? []) as Array<{
        id: string;
        mesocycle_id: string;
      }>;
    }
  }

  // -------------------------------------------------------------------------
  // Auto-seed microcycle_zone_targets if a methodology was chosen
  // -------------------------------------------------------------------------
  if (data.methodology_id && insertedMicroIds.length > 0) {
    // Fetch zone templates for this methodology (all phases at once)
    const { data: zoneTemplates, error: ztErr } = await supabase
      .from("methodology_zone_templates")
      .select("phase_code, zone_code, target_pct")
      .eq("methodology_id", data.methodology_id);

    if (ztErr) {
      console.error("[createPeriodization] zone_templates", ztErr);
    } else if (zoneTemplates && zoneTemplates.length > 0) {
      // Group templates by phase_code for fast lookup
      const templatesByPhase = new Map<
        string,
        Array<{ zone_code: string; target_pct: number }>
      >();
      for (const t of zoneTemplates) {
        const arr = templatesByPhase.get(t.phase_code) ?? [];
        arr.push({ zone_code: t.zone_code, target_pct: t.target_pct });
        templatesByPhase.set(t.phase_code, arr);
      }

      const zoneTargetRows: Array<{
        microcycle_id: string;
        zone_code: string;
        target_pct: number;
        source: string;
      }> = [];

      for (const micro of insertedMicroIds) {
        const rawPhaseCode = mesoIdToPhaseCode.get(micro.mesocycle_id) ?? "base";
        const methodologyPhase = toMethodologyPhaseCode(rawPhaseCode);
        const templates = templatesByPhase.get(methodologyPhase) ?? [];
        for (const t of templates) {
          zoneTargetRows.push({
            microcycle_id: micro.id,
            zone_code: t.zone_code,
            target_pct: t.target_pct,
            source: "auto",
          });
        }
      }

      if (zoneTargetRows.length > 0) {
        const { error: ztInsertErr } = await supabase
          .from("microcycle_zone_targets")
          .insert(zoneTargetRows);
        if (ztInsertErr) {
          console.error("[createPeriodization] microcycle_zone_targets", ztInsertErr);
          // Non-fatal — don't roll back
        }
      }
    }
  }

  revalidatePath("/periodization");
  revalidatePath(`/athletes/${data.athlete_id}`);
  return { ok: true, data: { id: created.id } };
}

// ---------------------------------------------------------------------------
// updatePeriodization
// ---------------------------------------------------------------------------

export async function updatePeriodization(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const raw = {
    name: String(formData.get("name") ?? ""),
    start_date: String(formData.get("start_date") ?? ""),
    end_date: String(formData.get("end_date") ?? ""),
    target_event: formData.get("target_event"),
    notes: formData.get("notes"),
    event_type: formData.get("event_type"),
    event_date: formData.get("event_date"),
  };
  const parsed = periodizationUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  // Validar event_date dentro del rango.
  if (parsed.data.event_date) {
    if (
      parsed.data.event_date < parsed.data.start_date ||
      parsed.data.event_date > parsed.data.end_date
    ) {
      return {
        ok: false,
        error: "La fecha del evento debe estar dentro del rango de la periodización.",
      };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("periodizations")
    .update({
      name: parsed.data.name,
      start_date: parsed.data.start_date,
      end_date: parsed.data.end_date,
      target_event: parsed.data.target_event ?? null,
      notes: parsed.data.notes ?? null,
      event_type: parsed.data.event_type ?? null,
      event_date: parsed.data.event_date ?? null,
    })
    .eq("id", id);

  if (error) {
    console.error("[updatePeriodization]", error);
    return { ok: false, error: "No hemos podido actualizar la periodización." };
  }

  revalidatePath(`/periodization/${id}`);
  revalidatePath("/periodization");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deletePeriodization
// ---------------------------------------------------------------------------

export async function deletePeriodization(
  id: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("periodizations").delete().eq("id", id);
  if (error) {
    console.error("[deletePeriodization]", error);
    return { ok: false, error: "No hemos podido eliminar la periodización." };
  }
  revalidatePath("/periodization");
  redirect("/periodization");
}

// ---------------------------------------------------------------------------
// updateMesocycle
// ---------------------------------------------------------------------------

export async function updateMesocycle(
  id: string,
  payload: {
    phase_id: number;
    start_date: string;
    end_date: string;
    notes: string | null;
    weekly_hours_target?: number | null;
  },
): Promise<ActionResult> {
  const parsed = mesocycleUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data: meso, error: fetchErr } = await supabase
    .from("mesocycles")
    .update({
      phase_id: parsed.data.phase_id,
      start_date: parsed.data.start_date,
      end_date: parsed.data.end_date,
      notes: parsed.data.notes ?? null,
      weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    })
    .eq("id", id)
    .select("periodization_id")
    .single();

  if (fetchErr || !meso) {
    console.error("[updateMesocycle]", fetchErr);
    return { ok: false, error: "No hemos podido actualizar el mesociclo." };
  }

  revalidatePath(`/periodization/${meso.periodization_id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// updateMicrocycleTargetTss
// ---------------------------------------------------------------------------

/**
 * Coach edita el `target_tss` de un microciclo concreto. `targetTss=null`
 * limpia el target (la card se oculta en el lado atleta). RLS implícita:
 * el coach sólo puede tocar microciclos de periodizaciones de sus atletas
 * (chain: microcycles → mesocycles → periodizations.athlete_id ↔ coach_id).
 *
 * Revalida la página del atleta (donde se muestra el TSS target visible) y
 * la propia periodización (donde el coach edita).
 */
export async function updateMicrocycleTargetTss(
  microcycleId: string,
  targetTss: number | null,
): Promise<ActionResult> {
  const parsed = microcycleTargetTssSchema.safeParse(targetTss);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  // Update + recuperar athleteId vía join para revalidar la página del atleta.
  const { data, error } = await supabase
    .from("microcycles")
    .update({ target_tss: parsed.data })
    .eq("id", microcycleId)
    .select(
      `
      id,
      mesocycles!inner (
        periodization_id,
        periodizations!inner ( athlete_id )
      )
    `,
    )
    .single();

  if (error || !data) {
    console.error("[updateMicrocycleTargetTss]", error);
    return { ok: false, error: "No hemos podido actualizar el target TSS." };
  }

  const row = data as unknown as {
    mesocycles: {
      periodization_id: string;
      periodizations: { athlete_id: string };
    };
  };
  const periodizationId = row.mesocycles.periodization_id;
  const athleteId = row.mesocycles.periodizations.athlete_id;

  revalidatePath(`/periodization/${periodizationId}`);
  revalidatePath(`/athletes/${athleteId}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// assignWorkout
// ---------------------------------------------------------------------------

/**
 * Creates a workout_assignment. If the target microcycle doesn't cover the
 * requested date (edge case when the coach drops on a week without a microcycle
 * row), this falls back to finding the microcycle whose week contains the date.
 */
export async function assignWorkout(payload: {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time?: string | null;
  workout_id?: number | null;
  custom_description?: string | null;
}): Promise<ActionResult<{ id: string; periodization_id: string }>> {
  const parsed = assignmentCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  // Lookup the mesocycle to derive periodization_id for revalidation.
  const { data: micro, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, mesocycles ( periodization_id )")
    .eq("id", parsed.data.microcycle_id)
    .maybeSingle();

  if (microErr || !micro) {
    return { ok: false, error: "Microciclo no encontrado." };
  }

  const { data: created, error: insertErr } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: parsed.data.microcycle_id,
      scheduled_date: parsed.data.scheduled_date,
      scheduled_time: parsed.data.scheduled_time ?? null,
      workout_id: parsed.data.workout_id ?? null,
      custom_description: parsed.data.custom_description ?? null,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[assignWorkout] insert", insertErr);
    return { ok: false, error: "No hemos podido asignar el entrenamiento." };
  }

  const meso = micro.mesocycles as unknown as
    | { periodization_id: string }
    | null;
  const periodizationId = meso?.periodization_id ?? "";

  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`);
  }
  return { ok: true, data: { id: created.id, periodization_id: periodizationId } };
}

// ---------------------------------------------------------------------------
// assignSession — assigns a full workout_session to a day
// ---------------------------------------------------------------------------

export async function assignSession(payload: {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time?: string | null;
  session_id: string;
}): Promise<ActionResult<{ assignment_id: string; periodization_id: string }>> {
  const parsed = assignSessionSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  const { data: micro, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, mesocycles ( periodization_id )")
    .eq("id", parsed.data.microcycle_id)
    .maybeSingle();

  if (microErr || !micro) {
    return { ok: false, error: "Microciclo no encontrado." };
  }

  const { data: created, error: insertErr } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: parsed.data.microcycle_id,
      scheduled_date: parsed.data.scheduled_date,
      scheduled_time: parsed.data.scheduled_time ?? null,
      session_id: parsed.data.session_id,
      status: "planned",
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[assignSession] insert", insertErr);
    return { ok: false, error: "No hemos podido asignar la sesión." };
  }

  const meso = micro.mesocycles as unknown as
    | { periodization_id: string }
    | null;
  const periodizationId = meso?.periodization_id ?? "";

  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`);
  }
  return {
    ok: true,
    data: { assignment_id: created.id, periodization_id: periodizationId },
  };
}

// ---------------------------------------------------------------------------
// updateAssignment
// ---------------------------------------------------------------------------

export async function updateAssignment(
  id: string,
  payload: {
    status?: "planned" | "completed" | "skipped";
    athlete_feedback?: string | null;
    scheduled_time?: string | null;
  },
): Promise<ActionResult> {
  const parsed = assignmentUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  const updates: Record<string, unknown> = {};
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.athlete_feedback !== undefined) {
    updates.athlete_feedback = parsed.data.athlete_feedback ?? null;
  }
  if (parsed.data.scheduled_time !== undefined) {
    updates.scheduled_time = parsed.data.scheduled_time ?? null;
  }

  const { data: updated, error } = await supabase
    .from("workout_assignments")
    .update(updates)
    .eq("id", id)
    .select("microcycle_id, microcycles ( mesocycle_id, mesocycles ( periodization_id ) )")
    .single();

  if (error || !updated) {
    console.error("[updateAssignment]", error);
    return { ok: false, error: "No hemos podido actualizar la asignación." };
  }

  // Best-effort revalidation via the periodization id (nested embed).
  const nested = updated as unknown as {
    microcycles: {
      mesocycles: { periodization_id: string } | null;
    } | null;
  };
  const pid = nested.microcycles?.mesocycles?.periodization_id;
  if (pid) revalidatePath(`/periodization/${pid}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deleteAssignment
// ---------------------------------------------------------------------------

export async function deleteAssignment(id: string): Promise<ActionResult> {
  const supabase = await createClient();

  const { data: existing, error: fetchErr } = await supabase
    .from("workout_assignments")
    .select("microcycle_id, microcycles ( mesocycles ( periodization_id ) )")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) {
    console.error("[deleteAssignment] fetch", fetchErr);
  }

  const { error } = await supabase
    .from("workout_assignments")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("[deleteAssignment]", error);
    return { ok: false, error: "No hemos podido eliminar la asignación." };
  }

  const nested = existing as unknown as
    | { microcycles: { mesocycles: { periodization_id: string } | null } | null }
    | null;
  const pid = nested?.microcycles?.mesocycles?.periodization_id;
  if (pid) revalidatePath(`/periodization/${pid}`);

  return { ok: true };
}

// ---------------------------------------------------------------------------
// moveAssignment — drag-drop between days
// ---------------------------------------------------------------------------

/**
 * Moves an assignment to a new date. If the new date falls outside the current
 * microcycle's week, locates the appropriate microcycle in the same
 * periodization and updates both `microcycle_id` and `scheduled_date`.
 */
export async function moveAssignment(
  id: string,
  newDate: string,
): Promise<ActionResult> {
  const supabase = await createClient();

  const { data: existing, error: fetchErr } = await supabase
    .from("workout_assignments")
    .select(
      "id, microcycle_id, microcycles ( id, week_start, mesocycle_id, mesocycles ( periodization_id ) )",
    )
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { ok: false, error: "Asignación no encontrada." };
  }

  const nested = existing as unknown as {
    id: string;
    microcycle_id: string;
    microcycles: {
      id: string;
      week_start: string;
      mesocycle_id: string;
      mesocycles: { periodization_id: string } | null;
    } | null;
  };

  const currentWeek = nested.microcycles?.week_start;
  const periodizationId = nested.microcycles?.mesocycles?.periodization_id;

  // Compute the ISO Monday for the new date.
  const newWeekIso = formatDate(getISOWeekStart(parseDate(newDate)));

  let targetMicrocycleId = nested.microcycle_id;

  if (newWeekIso !== currentWeek && periodizationId) {
    // Find any microcycle within this periodization whose week_start equals
    // newWeekIso. Walk via mesocycles → periodization_id filter.
    const { data: candidates, error: candErr } = await supabase
      .from("microcycles")
      .select(
        "id, week_start, mesocycles!inner ( periodization_id )",
      )
      .eq("week_start", newWeekIso)
      .eq("mesocycles.periodization_id", periodizationId)
      .limit(1);

    if (candErr) {
      console.error("[moveAssignment] candidates", candErr);
    }

    const candidate = candidates?.[0];
    if (candidate) {
      targetMicrocycleId = candidate.id;
    } else {
      return {
        ok: false,
        error: "Esa fecha está fuera de la periodización.",
      };
    }
  }

  const { error } = await supabase
    .from("workout_assignments")
    .update({
      scheduled_date: newDate,
      microcycle_id: targetMicrocycleId,
    })
    .eq("id", id);

  if (error) {
    console.error("[moveAssignment] update", error);
    return { ok: false, error: "No hemos podido mover la asignación." };
  }

  if (periodizationId) revalidatePath(`/periodization/${periodizationId}`);
  return { ok: true };
}
