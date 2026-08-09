"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import {
  isMissingColumnError,
  isMissingRelationError,
} from "@/lib/periodization/validation-queue";

/**
 * strength-actions.ts — CRUD del coach sobre `strength_session_items` (spec-v3
 * §2.5). El motor los ESCRIBE (assign-strength-sessions.ts); aquí el coach los
 * VE (assignment-detail-sheet.tsx) y los edita línea a línea.
 *
 * Fichero propio para no engordar `actions.ts` (ya grande). Mismo patrón que sus
 * vecinas (`injuries-actions.ts`, `updateAssignment`):
 *  · validación de FORMA con zod, con mensaje de coach en vez de un 23514/42703
 *    críptico (el CHECK de BD sigue siendo la última palabra);
 *  · la RLS `strength_items_coach_all` (FOR ALL, vía
 *    `fn_microcycle_managed_by_coach`) es quien MANDA; el ownership explícito de
 *    aquí es defensa en profundidad y sirve además para el `revalidatePath`;
 *  · fail-soft ante tabla sin desplegar (42P01) — mensaje único.
 *
 * REGLA DE DOCTRINA (del motor, catalog.ts): `pct_1rm` SOLO tiene sentido en
 * régimen `carga`, y reps XOR duration_s. El régimen es del EJERCICIO del
 * catálogo, no del ítem: al añadir/cambiar el ejercicio, el régimen (y qué
 * campos son válidos) cambia con él. Por eso las validaciones que dependen del
 * régimen se hacen contra el ejercicio, que se lee de `strength_exercises`.
 */

export type StrengthActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const NOT_DEPLOYED =
  "El catálogo de fuerza todavía no está disponible en esta base de datos (falta aplicar su migración).";

const GENERIC = "No hemos podido guardar el cambio en la sesión de fuerza.";

type StrengthRegimen = "carga" | "reps" | "tiempo" | "contactos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClient = any;

/* -------------------------------------------------------------------------- */
/* Schemas                                                                     */
/* -------------------------------------------------------------------------- */

const AssignmentId = z.string().uuid("Asignación no válida.");
const ItemId = z.number().int().positive("Ítem no válido.");
const ExerciseId = z.number().int().positive("Ejercicio no válido.");

/** Dosis editable de una línea. Todos opcionales (patch parcial). */
const DosePatch = z.object({
  sets: z.number().int().min(1, "Series ≥ 1.").max(20).optional(),
  reps: z.number().int().min(1, "Repeticiones ≥ 1.").max(200).nullable().optional(),
  duration_s: z.number().int().min(1, "Duración ≥ 1s.").max(3600).nullable().optional(),
  pct_1rm: z.number().int().min(1, "%1RM entre 1 y 100.").max(100).nullable().optional(),
  rest_s: z.number().int().min(0, "Descanso ≥ 0.").max(3600).optional(),
  note: z.string().trim().max(500, "Nota demasiado larga (máx. 500).").nullable().optional(),
  principal: z.boolean().optional(),
});

const AddInput = z
  .object({
    exercise_id: ExerciseId,
    ord: z.number().int().min(1).max(50).optional(),
    sets: z.number().int().min(1, "Series ≥ 1.").max(20),
    reps: z.number().int().min(1).max(200).nullable().optional(),
    duration_s: z.number().int().min(1).max(3600).nullable().optional(),
    pct_1rm: z.number().int().min(1).max(100).nullable().optional(),
    rest_s: z.number().int().min(0).max(3600),
    note: z.string().trim().max(500).nullable().optional(),
    principal: z.boolean().optional(),
  })
  .strict();

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function mapError(error: { code?: string; message?: string } | null): string {
  if (!error) return GENERIC;
  const norm = { code: error.code ?? "", message: error.message ?? "" };
  if (isMissingRelationError(norm) || isMissingColumnError(norm)) return NOT_DEPLOYED;
  // 23514 = CHECK violado (reps XOR duration, pct_1rm rango, ord ≥ 1…). El zod
  // debería atraparlo antes, pero si un régimen incoherente se cuela, se da un
  // mensaje de coach en vez del código.
  if (error.code === "23514") {
    return "La dosis no es coherente con el régimen del ejercicio (revisa repeticiones, duración y %1RM).";
  }
  if (error.code === "23505") {
    return "Ese orden ya está ocupado en la sesión.";
  }
  return GENERIC;
}

/**
 * Resuelve el `assignment_id` y el `periodization_id` de un ítem (para
 * revalidar) y confirma que existe/es visible (RLS). `null` = no encontrado o
 * sin permiso; el string es el error.
 */
async function resolveItem(
  supabase: SupabaseClient,
  itemId: number,
): Promise<
  | { ok: true; assignmentId: string; periodizationId: string | null }
  | { ok: false; error: string }
> {
  const { data, error } = await supabase
    .from("strength_session_items")
    .select(
      "assignment_id, workout_assignments ( microcycle_id, microcycles ( mesocycles ( periodization_id ) ) )",
    )
    .eq("id", itemId)
    .maybeSingle();

  if (error) return { ok: false, error: mapError(error) };
  if (!data) return { ok: false, error: "Ejercicio no encontrado o sin permiso." };

  const nested = data as unknown as {
    assignment_id: string;
    workout_assignments: {
      microcycles: { mesocycles: { periodization_id: string } | null } | null;
    } | null;
  };
  return {
    ok: true,
    assignmentId: nested.assignment_id,
    periodizationId:
      nested.workout_assignments?.microcycles?.mesocycles?.periodization_id ?? null,
  };
}

/** `periodization_id` de una asignación (para revalidar y como ownership). */
async function resolveAssignment(
  supabase: SupabaseClient,
  assignmentId: string,
): Promise<{ ok: true; periodizationId: string | null } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("workout_assignments")
    .select("id, microcycles ( mesocycles ( periodization_id ) )")
    .eq("id", assignmentId)
    .maybeSingle();
  if (error) return { ok: false, error: mapError(error) };
  if (!data) return { ok: false, error: "Asignación no encontrada o sin permiso." };
  const nested = data as unknown as {
    microcycles: { mesocycles: { periodization_id: string } | null } | null;
  };
  return { ok: true, periodizationId: nested.microcycles?.mesocycles?.periodization_id ?? null };
}

/** Lee el régimen del ejercicio del catálogo. `null` = no existe. */
async function regimenOf(
  supabase: SupabaseClient,
  exerciseId: number,
): Promise<{ ok: true; regimen: StrengthRegimen } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("strength_exercises")
    .select("regimen")
    .eq("id", exerciseId)
    .maybeSingle();
  if (error) return { ok: false, error: mapError(error) };
  if (!data) return { ok: false, error: "Ese ejercicio no está en el catálogo." };
  return { ok: true, regimen: (data as { regimen: StrengthRegimen }).regimen };
}

/**
 * Coacciona los campos de dosis a lo que el RÉGIMEN admite y valida la
 * invariante (spec-v3 §2.5). Devuelve el objeto limpio o un mensaje de error.
 *
 *   carga     → reps (obligatorio), pct_1rm opcional; sin duration_s.
 *   reps      → reps (obligatorio); sin duration_s ni pct_1rm.
 *   tiempo    → duration_s (obligatorio); sin reps ni pct_1rm.
 *   contactos → reps (obligatorio, «saltos»); sin duration_s ni pct_1rm.
 */
function coerceForRegimen(
  regimen: StrengthRegimen,
  fields: {
    reps?: number | null;
    duration_s?: number | null;
    pct_1rm?: number | null;
  },
): { ok: true; reps: number | null; duration_s: number | null; pct_1rm: number | null } | { ok: false; error: string } {
  if (regimen === "tiempo") {
    if (fields.duration_s == null) {
      return { ok: false, error: "Un ejercicio de tiempo necesita una duración en segundos." };
    }
    return { ok: true, reps: null, duration_s: fields.duration_s, pct_1rm: null };
  }
  // carga / reps / contactos → reps
  if (fields.reps == null) {
    return { ok: false, error: "Este ejercicio se prescribe por repeticiones." };
  }
  if (regimen === "carga") {
    return { ok: true, reps: fields.reps, duration_s: null, pct_1rm: fields.pct_1rm ?? null };
  }
  // reps / contactos: el %1RM no aplica (NULL no es 0).
  if (fields.pct_1rm != null) {
    return {
      ok: false,
      error: "El %1RM solo tiene sentido en ejercicios de carga; este va por repeticiones.",
    };
  }
  return { ok: true, reps: fields.reps, duration_s: null, pct_1rm: null };
}

/* -------------------------------------------------------------------------- */
/* listStrengthExercises — catálogo para el selector de "añadir ejercicio"     */
/* -------------------------------------------------------------------------- */

export interface StrengthExerciseOption {
  id: number;
  code: string;
  name: string;
  pattern: string;
  regimen: StrengthRegimen;
}

/**
 * Catálogo de ejercicios del gimnasio (`strength_exercises`), listo para el
 * `<select>` del control "añadir ejercicio" del StrengthBody. Devuelve el `id`
 * de BD (que es lo que `addStrengthItem` exige), no el `code` del catálogo
 * estático. Ordenado por patrón y nombre para agrupar. Fail-soft: catálogo sin
 * desplegar → lista vacía (el control lo comunica), nunca tumba el sheet.
 */
export async function listStrengthExercises(): Promise<
  StrengthActionResult<StrengthExerciseOption[]>
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("strength_exercises")
    .select("id, code, name, pattern, regimen")
    .order("pattern", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    if (isMissingRelationError({ code: error.code ?? "", message: error.message ?? "" })) {
      return { ok: false, error: NOT_DEPLOYED };
    }
    console.error("[listStrengthExercises]", error);
    return { ok: false, error: GENERIC };
  }

  const rows = (data ?? []) as Array<{
    id: number;
    code: string;
    name: string;
    pattern: string;
    regimen: string;
  }>;
  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      pattern: r.pattern,
      regimen: r.regimen as StrengthRegimen,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* addStrengthItem                                                             */
/* -------------------------------------------------------------------------- */

export async function addStrengthItem(
  assignmentId: string,
  input: z.input<typeof AddInput>,
): Promise<StrengthActionResult<{ id: number }>> {
  const idParsed = AssignmentId.safeParse(assignmentId);
  if (!idParsed.success) return { ok: false, error: idParsed.error.issues[0]!.message };
  const parsed = AddInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC };

  const supabase = await createClient();

  const own = await resolveAssignment(supabase, idParsed.data);
  if (!own.ok) return own;

  const reg = await regimenOf(supabase, parsed.data.exercise_id);
  if (!reg.ok) return reg;

  const dose = coerceForRegimen(reg.regimen, parsed.data);
  if (!dose.ok) return dose;

  // `ord` por defecto = max(ord) + 1 dentro de la asignación.
  let ord = parsed.data.ord ?? null;
  if (ord == null) {
    const { data: maxRow } = await supabase
      .from("strength_session_items")
      .select("ord")
      .eq("assignment_id", idParsed.data)
      .order("ord", { ascending: false })
      .limit(1)
      .maybeSingle();
    ord = ((maxRow as { ord: number } | null)?.ord ?? 0) + 1;
  }

  const { data: inserted, error } = await supabase
    .from("strength_session_items")
    .insert({
      assignment_id: idParsed.data,
      exercise_id: parsed.data.exercise_id,
      ord,
      sets: parsed.data.sets,
      reps: dose.reps,
      duration_s: dose.duration_s,
      pct_1rm: dose.pct_1rm,
      rest_s: parsed.data.rest_s,
      principal: parsed.data.principal ?? false,
      note: parsed.data.note ?? null,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    console.error("[addStrengthItem]", error);
    return { ok: false, error: mapError(error) };
  }

  revalidateStrength(own.periodizationId);
  return { ok: true, data: { id: (inserted as { id: number }).id } };
}

/* -------------------------------------------------------------------------- */
/* updateStrengthItem                                                          */
/* -------------------------------------------------------------------------- */

export async function updateStrengthItem(
  itemId: number,
  patch: z.input<typeof DosePatch>,
): Promise<StrengthActionResult> {
  const idParsed = ItemId.safeParse(itemId);
  if (!idParsed.success) return { ok: false, error: idParsed.error.issues[0]!.message };
  const parsed = DosePatch.safeParse(patch);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC };

  const supabase = await createClient();

  // Se lee la fila actual (con el régimen del ejercicio) para validar la dosis
  // resultante contra el régimen — que NO se cambia al editar (es del catálogo).
  const { data: current, error: readErr } = await supabase
    .from("strength_session_items")
    .select(
      "id, exercise_id, reps, duration_s, pct_1rm, assignment_id, workout_assignments ( microcycles ( mesocycles ( periodization_id ) ) ), strength_exercises ( regimen )",
    )
    .eq("id", idParsed.data)
    .maybeSingle();

  if (readErr) return { ok: false, error: mapError(readErr) };
  if (!current) return { ok: false, error: "Ejercicio no encontrado o sin permiso." };

  const row = current as unknown as {
    reps: number | null;
    duration_s: number | null;
    pct_1rm: number | null;
    workout_assignments: {
      microcycles: { mesocycles: { periodization_id: string } | null } | null;
    } | null;
    strength_exercises: { regimen: StrengthRegimen } | null;
  };
  const regimen = row.strength_exercises?.regimen ?? "reps";

  // Los campos dependientes del régimen (reps/duration_s/pct_1rm) solo se tocan
  // si el patch los trae; si no, se conserva el valor actual para revalidar la
  // invariante sobre el estado final.
  const nextReps = "reps" in parsed.data ? parsed.data.reps ?? null : row.reps;
  const nextDuration =
    "duration_s" in parsed.data ? parsed.data.duration_s ?? null : row.duration_s;
  const nextPct = "pct_1rm" in parsed.data ? parsed.data.pct_1rm ?? null : row.pct_1rm;

  const dose = coerceForRegimen(regimen, {
    reps: nextReps,
    duration_s: nextDuration,
    pct_1rm: nextPct,
  });
  if (!dose.ok) return dose;

  const updates: Record<string, unknown> = {
    reps: dose.reps,
    duration_s: dose.duration_s,
    pct_1rm: dose.pct_1rm,
  };
  if (parsed.data.sets !== undefined) updates.sets = parsed.data.sets;
  if (parsed.data.rest_s !== undefined) updates.rest_s = parsed.data.rest_s;
  if ("note" in parsed.data) updates.note = parsed.data.note ?? null;
  if (parsed.data.principal !== undefined) updates.principal = parsed.data.principal;

  const { error } = await supabase
    .from("strength_session_items")
    .update(updates)
    .eq("id", idParsed.data);

  if (error) {
    console.error("[updateStrengthItem]", error);
    return { ok: false, error: mapError(error) };
  }

  revalidateStrength(
    row.workout_assignments?.microcycles?.mesocycles?.periodization_id ?? null,
  );
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* deleteStrengthItem                                                          */
/* -------------------------------------------------------------------------- */

export async function deleteStrengthItem(itemId: number): Promise<StrengthActionResult> {
  const idParsed = ItemId.safeParse(itemId);
  if (!idParsed.success) return { ok: false, error: idParsed.error.issues[0]!.message };

  const supabase = await createClient();

  const resolved = await resolveItem(supabase, idParsed.data);
  if (!resolved.ok) return resolved;

  const { error } = await supabase
    .from("strength_session_items")
    .delete()
    .eq("id", idParsed.data);

  if (error) {
    console.error("[deleteStrengthItem]", error);
    return { ok: false, error: mapError(error) };
  }

  revalidateStrength(resolved.periodizationId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* reorderStrengthItems                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Reescribe el `ord` de los ítems de una asignación al orden de `orderedIds`.
 *
 * DOS PASADAS por el `unique(assignment_id, ord)` (spec-v3 §5, riesgo): asignar
 * el orden final en una sola pasada choca con el índice único (dos filas
 * intentan `ord = 2` a la vez). Se manda primero a `ord` temporales fuera de
 * rango (negativos) y luego al definitivo 1..n.
 */
export async function reorderStrengthItems(
  assignmentId: string,
  orderedIds: number[],
): Promise<StrengthActionResult> {
  const idParsed = AssignmentId.safeParse(assignmentId);
  if (!idParsed.success) return { ok: false, error: idParsed.error.issues[0]!.message };
  const idsParsed = z.array(ItemId).min(1).safeParse(orderedIds);
  if (!idsParsed.success) return { ok: false, error: "Lista de orden no válida." };
  const ids = idsParsed.data;
  if (new Set(ids).size !== ids.length) {
    return { ok: false, error: "La lista de orden tiene ejercicios repetidos." };
  }

  const supabase = await createClient();

  const own = await resolveAssignment(supabase, idParsed.data);
  if (!own.ok) return own;

  // Se confirma que TODOS los ids pertenecen a esta asignación (defensa: no
  // reordenar ítems de otra sesión colándolos en la lista).
  const { data: existing, error: readErr } = await supabase
    .from("strength_session_items")
    .select("id")
    .eq("assignment_id", idParsed.data);
  if (readErr) return { ok: false, error: mapError(readErr) };
  const owned = new Set(((existing ?? []) as Array<{ id: number }>).map((r) => r.id));
  if (owned.size !== ids.length || ids.some((id) => !owned.has(id))) {
    return {
      ok: false,
      error: "La lista de orden no coincide con los ejercicios de la sesión.",
    };
  }

  // Pasada 1 — a temporales negativos (fuera del rango ≥ 1 del CHECK/unique).
  // Nota: el CHECK `ord >= 1` prohíbe negativos, así que se usan temporales
  // ALTOS y únicos (1000 + índice) en su lugar, que sí pasan el CHECK y no
  // colisionan con el 1..n final (n ≤ 50 por el schema de add).
  for (let i = 0; i < ids.length; i++) {
    const { error } = await supabase
      .from("strength_session_items")
      .update({ ord: 1000 + i })
      .eq("id", ids[i])
      .eq("assignment_id", idParsed.data);
    if (error) {
      console.error("[reorderStrengthItems] pasada 1", error);
      return { ok: false, error: mapError(error) };
    }
  }

  // Pasada 2 — al orden definitivo 1..n.
  for (let i = 0; i < ids.length; i++) {
    const { error } = await supabase
      .from("strength_session_items")
      .update({ ord: i + 1 })
      .eq("id", ids[i])
      .eq("assignment_id", idParsed.data);
    if (error) {
      console.error("[reorderStrengthItems] pasada 2", error);
      return { ok: false, error: mapError(error) };
    }
  }

  revalidateStrength(own.periodizationId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Revalidación                                                                */
/* -------------------------------------------------------------------------- */

function revalidateStrength(periodizationId: string | null) {
  if (periodizationId) revalidatePath(`/periodization/${periodizationId}`, "page");
  revalidatePath("/periodization", "page");
}
