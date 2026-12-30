"use server";

/**
 * edit-assignment-actions.ts — Server action para EDITAR la estructura de una
 * sesión YA COLOCADA en el calendario (gap crítico #1 del inventario
 * manual-first; docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md
 * §3 #2). Hasta ahora assignment-detail-sheet.tsx mostraba `structure` en
 * solo-lectura y el camino real era borrar → biblioteca → re-asignar.
 *
 * Las DECISIONES son puras y viven en lib/periodization/
 * assignment-structure-edit.ts (vehículo copy-on-write, payloads, patch de la
 * asignación, protección anti-motor); aquí solo se valida (zod), se lee lo que
 * exige BD y se EJECUTA — mismo reparto que mesocycle-structure-actions.ts.
 *
 * Reglas que ejecuta (el porqué, en el módulo puro):
 *  - COPY-ON-WRITE: un workout del catálogo JAMÁS se muta — la primera edición
 *    inserta una copia en el mismo block (`variation_index = max+1`, idioma de
 *    insertNextVariation en catalog-cell-core.ts) con linaje
 *    `parent_workout_id` + `source='coach'` y `peldano_locked=true`; la
 *    asignación pasa a apuntar a esa copia. La segunda edición de la MISMA
 *    copia (si nadie más la referencia) es un UPDATE en sitio.
 *  - PROPONE-NO-PISA: la asignación editada queda `generated_status='accepted'`
 *    — el marcador que `isEngineSeededAssignment` (assign-catalog-workouts.ts)
 *    respeta al regenerar. DEFENSIVO pre-deploy: si la columna no existe aún
 *    (42703, migración 20260718090000 sin aplicar), se reintenta el UPDATE sin
 *    ella (patrón duplicateMicrocycleAssignments) — la edición no se pierde,
 *    aunque la protección anti-regeneración queda degradada hasta el deploy.
 *  - MÉTRICAS: dureza recalculada en la copia (computeWorkoutHardnessPatch),
 *    `planned_duration_s` derivado de la estructura cuando es derivable, y
 *    sincronización de la mecánica de escalera del block
 *    (syncBlockLadderMechanic) porque el block gana un peldaño.
 *
 * Ownership: cliente de servidor con la sesión del coach — RLS de la cadena
 * workout_assignments→microcycles→mesocycles→periodizations→athletes.coach_id
 * filtra; si la asignación no es suya, el SELECT vuelve vacío y se responde
 * "no encontrada" sin tocar nada. La escritura en `workouts` la limita RLS a
 * usuarios coach (catálogo: escritura solo coach).
 *
 * SIN TRANSACCIONES (supabase-js no las da sin RPC, y un RPC exigiría
 * migración): el orden minimiza el daño — se inserta la copia ANTES de
 * re-apuntar la asignación, y si el re-apuntado falla se borra la copia
 * (best-effort) para no dejar huérfanos en la escalera del block.
 */

import { apuntarCambioAMano } from "@/lib/temporada/ultimos-cambios-queries";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  isValidStructure,
  workoutStructureSchema,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import {
  buildAssignmentEditPatch,
  buildCoachCopyWorkoutInsert,
  buildCoachCopyWorkoutUpdate,
  decideEditVehicle,
  isCoachEditedCopy,
  type EditableWorkoutFields,
} from "@/lib/periodization/assignment-structure-edit";
import { perdidaAlGuardar } from "@/lib/workouts/structure-loss";
import { isMissingColumnError } from "@/lib/errores-de-esquema";
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync";
import { marcarPorSesion } from "@/lib/periodization/registro-de-sugerencias";
import type { ActionResult } from "./actions";
import { antesDeTocarFila, registrarCambioIndividual } from "@/lib/grupos/plan-del-grupo-escritura";
import { refrescarTemporada } from "@/lib/temporada/refrescar";

/* -------------------------------------------------------------------------- */
/* Schema (defensivo — la action es frontera externa)                          */
/* -------------------------------------------------------------------------- */

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;

const editAssignmentStructureSchema = z.object({
  assignmentId: z.string().uuid("Asignación no válida."),
  /**
   * El árbol de Steps COMPLETO que queda tras la edición (no un diff). Se
   * valida con el MISMO zod estricto del repo (workoutStructureSchema) — es el
   * guard obligatorio: `workouts.structure` alberga dos formatos (árbol y
   * plano de propuestas) y aquí solo se persiste el árbol.
   */
  structure: workoutStructureSchema.refine((s) => s.steps.length > 0, {
    message: "La estructura editada no puede quedar vacía.",
  }),
  /**
   * GUARDAR NO DESTRUYE (lib/workouts/structure-loss.ts). El editor ARRANCA
   * VACÍO cuando el workout no trae un árbol válido —structure null, o el
   * formato plano de propuestas— y eso convierte "abrir y guardar" en un
   * borrado silencioso de la sesión que había. Sin este flag, un guardado que
   * mida menos que lo guardado se para y devuelve CUÁNTO se perdería; el
   * entrenador lo ve y decide.
   */
  confirmarPerdida: z.boolean().optional(),
});

export type EditAssignmentStructureInput = z.input<typeof editAssignmentStructureSchema>;

export interface EditAssignmentStructureData {
  /** El workout que la asignación referencia tras guardar (copia o la misma). */
  workout_id: number;
  /** Qué vehículo se usó — la UI no lo necesita, pero los tests sí. */
  vehicle: "fork" | "update-in-place";
}

/* -------------------------------------------------------------------------- */
/* editAssignmentStructure                                                     */
/* -------------------------------------------------------------------------- */

export async function editAssignmentStructure(
  input: EditAssignmentStructureInput,
): Promise<ActionResult<EditAssignmentStructureData>> {
  const user = await requireCoach();

  const parsed = editAssignmentStructureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos de la edición no válidos.",
    };
  }
  const { assignmentId } = parsed.data;
  // Round-trip por el guard del repo: lo que se persiste es EXACTAMENTE lo que
  // isValidStructure acepta al leerlo de vuelta (defensa en profundidad; el
  // schema de arriba ya validó).
  const structure = parsed.data.structure as WorkoutStructure;
  if (!isValidStructure(structure)) {
    return { ok: false, error: "La estructura editada no es válida." };
  }

  const supabase = await createClient();

  // ── 1. La asignación (RLS: solo si es del coach) ──────────────────────────
  const { data: assignment, error: assignmentErr } = await supabase
    .from("workout_assignments")
    .select(
      "id, workout_id, session_id, custom_description, microcycles ( mesocycles ( periodization_id ) )",
    )
    .eq("id", assignmentId)
    .maybeSingle();

  if (assignmentErr) {
    console.error("[editAssignmentStructure] fetch assignment", assignmentErr);
    return { ok: false, error: "No hemos podido leer la asignación." };
  }
  if (!assignment) {
    return { ok: false, error: "Asignación no encontrada." };
  }
  if (assignment.session_id != null) {
    // Una sesión compuesta (workout_sessions + segmentos) es otro vehículo:
    // editarla exigiría copy-on-write de la sesión Y de cada segmento. Fuera
    // del alcance de este incremento — se dice honesto en vez de a medias.
    return {
      ok: false,
      error:
        "Esta asignación es una sesión compuesta; su edición por partes aún no está disponible.",
    };
  }
  if (assignment.workout_id == null) {
    return {
      ok: false,
      error: "Esta asignación no tiene entreno estructurado que editar.",
    };
  }

  const nested = assignment as unknown as {
    microcycles: { mesocycles: { periodization_id: string } | null } | null;
  };
  const periodizationId = nested.microcycles?.mesocycles?.periodization_id ?? null;

  // ── 2. El workout referenciado (linaje + disciplina para la notación) ─────
  const { data: workout, error: workoutErr } = await supabase
    .from("workouts")
    .select(
      "id, block_id, source, parent_workout_id, description, structure, workout_blocks ( disciplines ( code ), zones ( code ) )",
    )
    .eq("id", assignment.workout_id)
    .maybeSingle();

  if (workoutErr || !workout) {
    console.error("[editAssignmentStructure] fetch workout", workoutErr);
    return { ok: false, error: "No hemos podido leer el entreno de la asignación." };
  }

  const workoutNested = workout as unknown as {
    workout_blocks: {
      disciplines: { code: string } | null;
      zones: { code: string } | null;
    } | null;
  };
  const discCode = workoutNested.workout_blocks?.disciplines?.code ?? null;
  // Zona de la CELDA — la medida de la copia hereda con ella (P0-5).
  const cellZone = workoutNested.workout_blocks?.zones?.code ?? null;
  if (!DISCIPLINE_CODES.includes(discCode as DisciplineCode)) {
    return {
      ok: false,
      error: "No se pudo resolver la disciplina del entreno para editarlo.",
    };
  }
  const disciplineCode = discCode as DisciplineCode;

  // El bloque del padre: una copia lo tiene en su MISMO bloque; una derivada
  // de la cadena de los diez niveles, en otro nivel (`isCoachEditedCopy`).
  let parentBlockId: number | null = null;
  if (workout.parent_workout_id != null) {
    const { data: padre } = await supabase
      .from("workouts")
      .select("block_id")
      .eq("id", workout.parent_workout_id)
      .maybeSingle();
    parentBlockId = padre?.block_id ?? null;
  }

  const editable: EditableWorkoutFields = {
    id: workout.id,
    block_id: workout.block_id,
    source: workout.source ?? null,
    parent_workout_id: workout.parent_workout_id ?? null,
    parent_block_id: parentBlockId,
  };

  // ── 3. ¿Alguien MÁS referencia esta copia? (solo importa si ya es copia) ──
  // "Duplicar semana" copia workout_id tal cual: editar el lunes de la semana
  // 8 no debe mutar el de la semana 4. Si el conteo falla → null → fork (lado
  // seguro, decidido en el módulo puro).
  let otherAssignmentsCount: number | null = 0;
  if (isCoachEditedCopy(editable)) {
    const { count, error: countErr } = await supabase
      .from("workout_assignments")
      .select("id", { count: "exact", head: true })
      .eq("workout_id", editable.id)
      .neq("id", assignmentId);
    otherAssignmentsCount = countErr ? null : (count ?? null);
  }

  const vehicle = decideEditVehicle(editable, otherAssignmentsCount);

  // ── 4. Escribir el workout (copia nueva o la copia existente) ─────────────
  let finalWorkoutId: number;

  if (vehicle.kind === "update-in-place") {
    // GUARDAR NO DESTRUYE — el fork INSERTA una copia nueva y no puede
    // destruir nada; este brazo PISA la copia que ya existe. Y el editor
    // arranca vacío cuando el árbol guardado no es válido (ver el schema), así
    // que abrir el diálogo y darle a Guardar bastaba para borrar la sesión.
    if (!parsed.data.confirmarPerdida) {
      const perdida = perdidaAlGuardar(
        workout.structure as WorkoutStructure | null,
        structure,
      );
      if (perdida) {
        return {
          ok: false,
          error: `${perdida.resumen} No se ha guardado: revisa la sesión, o vuelve a guardar confirmando que quieres perderlo.`,
          perdida: { resumen: perdida.resumen },
        };
      }
    }
    const { error: updErr } = await supabase
      .from("workouts")
      .update(
        buildCoachCopyWorkoutUpdate({
          structure,
          disciplineCode,
          fallbackDescription: workout.description ?? "",
          cellZone,
        }) as never,
      )
      .eq("id", vehicle.workoutId);
    if (updErr) {
      console.error("[editAssignmentStructure] update copy", updErr);
      return { ok: false, error: "No hemos podido guardar la edición." };
    }
    finalWorkoutId = vehicle.workoutId;
  } else {
    // Siguiente variation_index libre del block (max+1) — mismo idioma que
    // insertNextVariation (catalog-cell-core.ts). No se reutiliza un índice
    // existente: la BD remota puede tener unicidad por (block, variación) y el
    // max+1 es la ruta probada en producción (applySwimVariation).
    const { data: maxRow, error: maxErr } = await supabase
      .from("workouts")
      .select("variation_index")
      .eq("block_id", vehicle.blockId)
      .order("variation_index", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (maxErr) {
      console.error("[editAssignmentStructure] max variation_index", maxErr);
      return { ok: false, error: "No hemos podido preparar la copia del entreno." };
    }

    const insertRow = buildCoachCopyWorkoutInsert({
      blockId: vehicle.blockId,
      variationIndex: (maxRow?.variation_index ?? 0) + 1,
      parentWorkoutId: vehicle.parentWorkoutId,
      structure,
      disciplineCode,
      fallbackDescription: workout.description ?? "",
      cellZone,
    });

    const { data: inserted, error: insErr } = await supabase
      .from("workouts")
      .insert(insertRow as never)
      .select("id")
      .single();
    if (insErr || !inserted) {
      console.error("[editAssignmentStructure] insert copy", insErr);
      return { ok: false, error: "No hemos podido crear tu copia del entreno." };
    }
    finalWorkoutId = (inserted as { id: number }).id;
  }

  // ── 5. Re-apuntar/proteger la asignación ──────────────────────────────────
  // Patch mínimo (módulo puro): workout_id (solo fork) + planned_duration_s
  // derivado + generated_status='accepted' (protección anti-motor). Todo lo
  // demás (overrides de warmup/cooldown, feedback del atleta, status, hora) se
  // PRESERVA por construcción: el UPDATE no menciona esas columnas.
  const patch = buildAssignmentEditPatch({
    structure,
    ...(vehicle.kind === "fork" ? { newWorkoutId: finalWorkoutId } : {}),
  });

  // Editar una sesión que viene del plan del grupo es un cambio individual
  // (D3): se registra con lo que tenía el grupo, para que se vea y no se pise.
  await apuntarCambioAMano(supabase, { assignmentId: assignmentId });
  const delGrupo = await antesDeTocarFila(supabase, assignmentId);

  const firstAttempt = await supabase
    .from("workout_assignments")
    .update(patch as never)
    .eq("id", assignmentId);
  let assignUpdateErr = firstAttempt.error;

  if (assignUpdateErr && isMissingColumnError(assignUpdateErr)) {
    // Pre-deploy de 20260718090000 (generated_status inexistente): la edición
    // vale más que el marcador — reintenta sin él. Protección anti-regeneración
    // degradada hasta aplicar la migración (documentado en el módulo puro).
    console.warn(
      "[editAssignmentStructure] columna workout_assignments.generated_status no existe todavía (migración sin aplicar) — guardando la edición sin el marcador de protección",
    );
    const retryPatch: Record<string, unknown> = { ...patch };
    delete retryPatch.generated_status;
    const retry = await supabase
      .from("workout_assignments")
      .update(retryPatch as never)
      .eq("id", assignmentId);
    assignUpdateErr = retry.error;
  }

  if (assignUpdateErr) {
    console.error("[editAssignmentStructure] update assignment", assignUpdateErr);
    if (vehicle.kind === "fork") {
      // Best-effort: no dejar la copia huérfana en la escalera del block.
      await supabase.from("workouts").delete().eq("id", finalWorkoutId);
    }
    return { ok: false, error: "No hemos podido guardar la edición en el calendario." };
  }

  await registrarCambioIndividual(supabase, delGrupo, "editar");

  // ── 6. Derivadas del block + revalidación ─────────────────────────────────
  // El block ganó (o cambió) un peldaño: mecánica de escalera al día. La
  // función ya es no-fatal por dentro (log + return).
  await syncBlockLadderMechanic(supabase, editable.block_id);

  // Si esta sesión salió de una sugerencia, el registro aprende que la puso
  // Y la ajustó (registro-de-sugerencias.ts). Best-effort: nunca lanza.
  await marcarPorSesion(supabase, assignmentId, "editada");

  // La copia aparece en la escalera del block con badge "Coach" → invalida la
  // caché de la biblioteca del coach (mismo patrón que swim-catalog-actions).
  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");
  if (periodizationId) {
    refrescarTemporada();
  }

  return { ok: true, data: { workout_id: finalWorkoutId, vehicle: vehicle.kind } };
}
