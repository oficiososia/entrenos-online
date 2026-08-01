"use server";

/**
 * clone-periodization-actions.ts — F1 "plantilla → asignar" (autoría directa
 * del entrenador): clona una periodización COMPLETA a otro atleta, re-
 * anclando TODAS las fechas y reescalando horas/zona al NIVEL del atleta
 * destino. Ver docs/specs/autoria-directa-entrenador/auditoria-plantillas-ui.md
 * §3 (piezas 2, 3 y 5) y §4 (recomendación: sin tablas nuevas).
 *
 * Fina a propósito (docs/ESTRUCTURA.md): auth + zod + orquesta llamadas a
 * Supabase en el orden correcto; la TRANSFORMACIÓN de filas (mapeo de fechas,
 * qué columnas se copian/resetean) vive en
 * lib/periodization/clone-periodization.ts — pura, testeada sin BD.
 *
 * ---------------------------------------------------------------------------
 * "PLANTILLA" hoy, SIN tablas nuevas (pieza 1 de la auditoría, tamaño S,
 * Alternativa A recomendada en §4): `athletes.is_test = true`
 * (lib/athletes/test-visibility.ts, migración 20260717120000) YA oculta un
 * atleta de /periodization, del dashboard y de cualquier listado real del
 * coach salvo que abra `?testAthletes=1` — exactamente lo que necesita un
 * "atleta-plantilla" ficticio:
 *
 *   1. El coach crea un atleta cualquiera (p.ej. "PLANTILLA — IM base 24 sem")
 *      y lo marca `is_test = true` (hoy solo vía BD/scripts/eval/build-plans.ts
 *      — el formulario de alta de atleta no tiene un checkbox para esto
 *      todavía; ver "Falta" más abajo).
 *   2. Le construye una periodización real y corriente con el editor de
 *      siempre (/periodization/[id] + /objetivos) — es una periodización
 *      normal, así que TODO lo que ya existe (modos de bloque, patrón
 *      semanal, foto de zonas/horas…) funciona sin cambios.
 *   3. Cuando quiere "asignarla" a un atleta real, llama a
 *      `clonePeriodizationToAthlete(plantillaPeriodizationId, atletaRealId, fecha)`
 *      — o usa el diálogo `ClonePeriodizationDialog` desde la cabecera del
 *      plan. El resultado es un plan normal, indistinguible de uno creado a
 *      mano, colgado del atleta real, con horas/zona YA reescaladas a su
 *      nivel.
 *
 * Riesgo ("fuga de atleta ficticio en agregados reales") ya gestionado por el
 * mismo mecanismo que `is_test` resuelve en todos los demás sitios — cero
 * superficie nueva.
 *
 * Falta para "plantilla" completa (fuera de alcance de este F1, ver §3 de la
 * auditoría):
 *   - Checkbox "Es una plantilla" en el alta de atleta (pieza 1 real, S).
 *   - Listado dedicado "Mis plantillas" en vez de bucear el atleta ficticio
 *     en /periodization?testAthletes=1 (pieza 6, M) — el editor YA es
 *     reutilizable tal cual (es una periodización real).
 *   - Adaptador L2 (IA que ajusta series/cargas más allá de horas/zona) —
 *     pieza 8, L, fuera de alcance de este F1 (que reescala por NIVEL de
 *     forma determinista, no con IA).
 * ---------------------------------------------------------------------------
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  buildClonedMesocycleRows,
  buildClonedMicrocycleRows,
  buildClonedAssignmentRows,
  buildClonedDayPreferenceRows,
  buildClonedManualZoneTargetRows,
  buildClonedManualPlanVolumeRows,
  correlateInsertedRows,
  microcycleKey,
  remapPlanDates,
  type SourceMesocycleRow,
  type SourceMicrocycleRow,
  type SourceAssignmentRow,
  type SourceDayPreferenceRow,
  type SourceZoneTargetOverrideRow,
  type SourcePlanVolumeOverrideRow,
} from "@/lib/periodization/clone-periodization";
import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import {
  seedPlanVolumeCore,
  resolveDeclaredLimiter,
  resolveDisciplineLevels,
} from "@/lib/periodization/seed-plan-volume-core";
import { seedMicrocycleZoneTargets, type ZoneEmphasisContext } from "@/lib/methodologies/seed-zone-targets";
import { distanceToBand } from "@/lib/periodization/zone-emphasis";
import { computeGapNormalizado } from "@/lib/periodization/discipline-volume";
import { selectPlanTargetEvent } from "@/lib/periodization/resolve-target-event";
import type { BlockMode } from "@/lib/periodization/block-modes";

export type CloneActionResult =
  | { ok: true; data: { id: string } }
  | { ok: false; error: string };

const UUID = z.string().uuid({ message: "ID inválido." });
const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha no válida (YYYY-MM-DD).");

/**
 * Clona `sourceId` (periodización completa) al atleta `targetAthleteId`,
 * re-anclando toda su estructura a partir de `newStartDate` y reescalando
 * horas/zona al nivel del atleta destino. Devuelve el id del plan nuevo.
 *
 * Auth + ownership: el coach debe poseer AMBOS extremos — el plan origen
 * (vía RLS: `periodizations_owner` exige `athletes.coach_id = auth.uid()`
 * a través de `athlete_id`, así que un plan ajeno simplemente no aparece
 * aquí) y el atleta destino (comprobado EXPLÍCITAMENTE más abajo, para dar
 * un mensaje claro en vez de un "no encontrado" ambiguo).
 *
 * Transaccionalidad: sigue el MISMO criterio que `createPeriodization`
 * (actions.ts) — inserciones secuenciales; si falla una de las CUATRO
 * FATALES (periodización, mesociclos, microciclos, asignaciones), se borra
 * la periodización recién creada (el `on delete cascade` de
 * mesocycles/microcycles/workout_assignments/periodization_day_preferences/
 * microcycle_zone_targets/microcycle_plan_volume se lleva todo lo demás —
 * mismo patrón que documenta `orchestrate_macro_materialize`,
 * supabase/migrations/20260613140000). A partir de ahí (patrón semanal,
 * overrides manuales, reescalado) los fallos son NO FATALES — el plan ya es
 * usable con lo insertado, exactamente el mismo criterio que
 * `createPeriodization` aplica a su propio auto-seed de zona.
 */
export async function clonePeriodizationToAthlete(
  sourceId: string,
  targetAthleteId: string,
  newStartDate: string,
): Promise<CloneActionResult> {
  const idCheck = UUID.safeParse(sourceId);
  if (!idCheck.success) return { ok: false, error: "Periodización de origen no válida." };
  const athleteCheck = UUID.safeParse(targetAthleteId);
  if (!athleteCheck.success) return { ok: false, error: "Atleta destino no válido." };
  const dateCheck = dateOnlySchema.safeParse(newStartDate);
  if (!dateCheck.success) return { ok: false, error: "Fecha de inicio no válida." };

  const { id: coachId } = await requireUser();
  const supabase = await createClient();

  // 1. Plan origen. RLS ya exige propiedad vía athlete_id; si el coach no lo
  // posee, esta consulta no devuelve nada (indistinguible de "no existe",
  // que es la respuesta correcta de cara a él en ambos casos).
  const { data: sourcePlanRow, error: sourcePlanErr } = await supabase
    .from("periodizations")
    .select("id, athlete_id, name, start_date, end_date, notes, methodology_id")
    .eq("id", sourceId)
    .maybeSingle();
  if (sourcePlanErr || !sourcePlanRow) {
    return { ok: false, error: "No se encontró la periodización de origen." };
  }
  const source = sourcePlanRow as {
    id: string;
    athlete_id: string;
    name: string;
    start_date: string;
    end_date: string;
    notes: string | null;
    methodology_id: string | null;
  };

  if (source.athlete_id === targetAthleteId) {
    return { ok: false, error: "Elige un atleta destino distinto del atleta origen." };
  }

  // 2. Atleta destino — ownership EXPLÍCITA (además de la que ya impone RLS
  // sobre la siguiente consulta), pedida literalmente por la spec.
  const { data: targetAthleteRow, error: targetAthleteErr } = await supabase
    .from("athletes")
    .select("id, coach_id")
    .eq("id", targetAthleteId)
    .maybeSingle();
  if (targetAthleteErr || !targetAthleteRow) {
    return { ok: false, error: "No se encontró el atleta destino." };
  }
  if ((targetAthleteRow as { coach_id: string }).coach_id !== coachId) {
    return { ok: false, error: "No tienes permiso sobre el atleta destino." };
  }

  // 3. Mesociclos origen (orden estable por order_index — es la clave de
  // correlación tras insertar, ver buildClonedMesocycleRows).
  const { data: mesoRows, error: mesoErr } = await supabase
    .from("mesocycles")
    .select(
      "id, phase_id, start_date, end_date, order_index, notes, coach_block_mode, coach_block_objective, coach_limiter_discipline, loading_pattern",
    )
    .eq("periodization_id", sourceId)
    .order("order_index", { ascending: true });
  if (mesoErr) {
    console.error("[clonePeriodizationToAthlete] fetch mesocycles", mesoErr);
    return { ok: false, error: "No hemos podido leer los mesociclos del plan origen." };
  }
  const sourceMesocycles = (mesoRows ?? []) as SourceMesocycleRow[];
  if (sourceMesocycles.length === 0) {
    return { ok: false, error: "El plan de origen no tiene mesociclos que clonar." };
  }
  const sourceMesoIds = sourceMesocycles.map((m) => m.id);
  const phaseIdByOrderIndex = new Map(sourceMesocycles.map((m) => [m.order_index, m.phase_id]));

  // 4. Microciclos origen.
  const { data: microRows, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, intensity_target, microcycle_type, notes")
    .in("mesocycle_id", sourceMesoIds)
    .order("week_start", { ascending: true });
  if (microErr) {
    console.error("[clonePeriodizationToAthlete] fetch microcycles", microErr);
    return { ok: false, error: "No hemos podido leer los microciclos del plan origen." };
  }
  const sourceMicrocycles = (microRows ?? []) as SourceMicrocycleRow[];
  const sourceMicroIds = sourceMicrocycles.map((m) => m.id);

  // 5. Asignaciones origen — TODAS (planned/completed/skipped): clonar un
  // plan copia su CONTENIDO prescrito, no el historial de ejecución del
  // atleta origen (ver docblock de buildClonedAssignmentRows).
  let sourceAssignments: SourceAssignmentRow[] = [];
  if (sourceMicroIds.length > 0) {
    const { data: assignRows, error: assignErr } = await supabase
      .from("workout_assignments")
      .select(
        "microcycle_id, scheduled_date, scheduled_time, workout_id, session_id, custom_description, override_warmup_session_id, override_cooldown_session_id",
      )
      .in("microcycle_id", sourceMicroIds);
    if (assignErr) {
      console.error("[clonePeriodizationToAthlete] fetch workout_assignments", assignErr);
      return { ok: false, error: "No hemos podido leer las sesiones del plan origen." };
    }
    sourceAssignments = (assignRows ?? []) as SourceAssignmentRow[];
  }

  // 6. Patrón semanal declarado (periodization_day_preferences) — NO fatal
  // si la tabla no está desplegada todavía (42P01).
  let sourceDayPreferences: SourceDayPreferenceRow[] = [];
  {
    const { data: dpRows, error: dpErr } = await supabase
      .from("periodization_day_preferences")
      .select("discipline_id, slot_kind, day_of_week")
      .eq("periodization_id", sourceId);
    if (dpErr && !isMissingRelationError(dpErr)) {
      console.error("[clonePeriodizationToAthlete] fetch day preferences (non-fatal)", dpErr);
    }
    sourceDayPreferences = (dpRows ?? []) as SourceDayPreferenceRow[];
  }

  // 7-8. Overrides manuales del coach (is_manual_override=true) — son
  // decisiones suyas, se copian; el resto lo recalcula el motor para el
  // atleta destino (ver rescale más abajo).
  let sourceZoneOverrides: SourceZoneTargetOverrideRow[] = [];
  let sourcePlanVolumeOverrides: SourcePlanVolumeOverrideRow[] = [];
  if (sourceMicroIds.length > 0) {
    const [zoneRes, volRes] = await Promise.all([
      supabase
        .from("microcycle_zone_targets")
        .select("microcycle_id, zone_code, target_pct")
        .in("microcycle_id", sourceMicroIds)
        .eq("is_manual_override", true),
      supabase
        .from("microcycle_plan_volume")
        .select(
          "microcycle_id, discipline_id, planned_distance_m, planned_duration_s, planned_sessions_count, notes",
        )
        .in("microcycle_id", sourceMicroIds)
        .eq("is_manual_override", true),
    ]);
    if (zoneRes.error) {
      console.error("[clonePeriodizationToAthlete] fetch zone overrides (non-fatal)", zoneRes.error);
    }
    if (volRes.error) {
      console.error("[clonePeriodizationToAthlete] fetch plan-volume overrides (non-fatal)", volRes.error);
    }
    sourceZoneOverrides = (zoneRes.data ?? []) as SourceZoneTargetOverrideRow[];
    sourcePlanVolumeOverrides = (volRes.data ?? []) as SourcePlanVolumeOverrideRow[];
  }

  // ---------------------------------------------------------------------
  // INSERT 1/4 (FATAL): periodización nueva.
  // ---------------------------------------------------------------------
  // El FIN se remapea igual que el resto de la estructura (queda alineado
  // con el fin del último mesociclo, también remapeado); el INICIO usa
  // `newStartDate` TAL CUAL — es la fecha que el coach eligió en el diálogo,
  // no algo derivado. Ver el docblock de `remapPlanDates` para el porqué
  // exacto (alineación a lunes ISO cuando el día de semana no coincide).
  const targetEndDate = remapPlanDates(source.start_date, newStartDate, [source.end_date])[0]!;

  const { data: createdPlan, error: createErr } = await supabase
    .from("periodizations")
    .insert({
      athlete_id: targetAthleteId,
      name: `${source.name} (copia)`,
      start_date: newStartDate,
      end_date: targetEndDate,
      notes: source.notes,
      methodology_id: source.methodology_id,
    })
    .select("id")
    .single();
  if (createErr || !createdPlan) {
    console.error("[clonePeriodizationToAthlete] insert periodization", createErr);
    return { ok: false, error: "No hemos podido crear la periodización clonada." };
  }
  const newPeriodizationId = (createdPlan as { id: string }).id;

  /** Deshace la clonación a medio camino: borrar la periodización arrastra por CASCADE todo lo insertado bajo ella. */
  async function rollback(step: string, err: unknown): Promise<void> {
    console.error(`[clonePeriodizationToAthlete] fallo en "${step}", revirtiendo`, err);
    const { error: delErr } = await supabase.from("periodizations").delete().eq("id", newPeriodizationId);
    if (delErr) {
      console.error("[clonePeriodizationToAthlete] rollback delete también falló", delErr);
    }
  }

  // ---------------------------------------------------------------------
  // INSERT 2/4 (FATAL): mesociclos.
  // ---------------------------------------------------------------------
  const builtMesos = buildClonedMesocycleRows({
    sourceMesocycles,
    newPeriodizationId,
    sourcePlanStart: source.start_date,
    targetPlanStart: newStartDate,
  });
  const { data: insertedMesosRaw, error: insertMesoErr } = await supabase
    .from("mesocycles")
    .insert(builtMesos.map((b) => b.row))
    .select("id, order_index, coach_block_mode");
  // `!insertedMesosRaw` NO detecta un array vacío ([] es truthy en JS) — se
  // comprueba `.length` aparte para no seguir con un plan sin mesociclos si
  // el INSERT "tuvo éxito" pero el SELECT-back (sujeto a RLS) no devolvió
  // filas.
  if (insertMesoErr || !insertedMesosRaw || insertedMesosRaw.length === 0) {
    await rollback("insert mesocycles", insertMesoErr ?? "insert devolvió 0 filas");
    return { ok: false, error: "No hemos podido clonar los mesociclos." };
  }
  const insertedMesos = insertedMesosRaw as Array<{
    id: string;
    order_index: number;
    coach_block_mode: string | null;
  }>;
  const oldMesoIdToNewMesoId = correlateInsertedRows(
    builtMesos.map((b) => ({ sourceId: b.sourceId, key: b.key })),
    insertedMesos,
    (r) => String(r.order_index),
    (r) => r.id,
  );
  const newMesoIdToBlockMode = new Map<string, BlockMode | null>(
    insertedMesos.map((m) => [m.id, (m.coach_block_mode ?? null) as BlockMode | null]),
  );
  const mesoIdToPhaseCode = new Map<string, string>();

  // ---------------------------------------------------------------------
  // INSERT 3/4 (FATAL): microciclos.
  // ---------------------------------------------------------------------
  const builtMicros = buildClonedMicrocycleRows({
    sourceMicrocycles,
    oldMesoIdToNewMesoId,
    sourcePlanStart: source.start_date,
    targetPlanStart: newStartDate,
  });
  let oldMicroIdToNewMicroId = new Map<string, string>();
  let insertedMicros: Array<{ id: string; mesocycle_id: string }> = [];
  if (builtMicros.length > 0) {
    const { data: insertedMicrosRaw, error: insertMicroErr } = await supabase
      .from("microcycles")
      .insert(builtMicros.map((b) => b.row))
      .select("id, mesocycle_id, week_start");
    if (insertMicroErr || !insertedMicrosRaw || insertedMicrosRaw.length === 0) {
      await rollback("insert microcycles", insertMicroErr ?? "insert devolvió 0 filas");
      return { ok: false, error: "No hemos podido clonar los microciclos." };
    }
    const typedInserted = insertedMicrosRaw as Array<{
      id: string;
      mesocycle_id: string;
      week_start: string;
    }>;
    oldMicroIdToNewMicroId = correlateInsertedRows(
      builtMicros.map((b) => ({ sourceId: b.sourceId, key: b.key })),
      typedInserted,
      (r) => microcycleKey(r.mesocycle_id, r.week_start),
      (r) => r.id,
    );
    insertedMicros = typedInserted.map((r) => ({ id: r.id, mesocycle_id: r.mesocycle_id }));
  }

  // ---------------------------------------------------------------------
  // INSERT 4/4 (FATAL): asignaciones. Reintento defensivo sin
  // `generated_status` si la columna aún no existiera en esta BD (42703) —
  // mismo patrón que `duplicateMicrocycleAssignments` (actions.ts).
  // ---------------------------------------------------------------------
  const builtAssignments = buildClonedAssignmentRows({
    sourceAssignments,
    oldMicroIdToNewMicroId,
    sourcePlanStart: source.start_date,
    targetPlanStart: newStartDate,
  });
  if (builtAssignments.length > 0) {
    const firstAttempt = await supabase.from("workout_assignments").insert(builtAssignments);
    let insertAssignErr = firstAttempt.error;
    if (insertAssignErr && isMissingColumnError(insertAssignErr)) {
      console.warn(
        "[clonePeriodizationToAthlete] workout_assignments.generated_status no existe todavía — reintentando sin ese campo",
      );
      const retry = await supabase.from("workout_assignments").insert(
        builtAssignments.map(({ generated_status: _drop, ...rest }) => {
          void _drop;
          return rest;
        }),
      );
      insertAssignErr = retry.error;
    }
    if (insertAssignErr) {
      await rollback("insert workout_assignments", insertAssignErr);
      return { ok: false, error: "No hemos podido clonar las sesiones del plan." };
    }
  }

  // ---------------------------------------------------------------------
  // A partir de aquí, NO FATAL: el plan YA es usable con lo insertado. Lo
  // que sigue (patrón semanal, overrides manuales, reescalado) enriquece o
  // afina — un fallo se registra pero nunca deshace la clonación.
  // ---------------------------------------------------------------------

  if (sourceDayPreferences.length > 0) {
    const dpRows = buildClonedDayPreferenceRows(sourceDayPreferences, newPeriodizationId);
    const { error: dpInsertErr } = await supabase
      .from("periodization_day_preferences")
      .insert(dpRows);
    if (dpInsertErr) {
      console.error("[clonePeriodizationToAthlete] insert day preferences (non-fatal)", dpInsertErr);
    }
  }

  // Microciclos cuyo % de zona quedó FIJADO A MANO por el coach en el origen
  // — se excluyen del reseed automático de más abajo para no chocar con la
  // clave primaria (microcycle_id, zone_code) que su propia copia acaba de
  // ocupar. Si el override cubría solo ALGUNAS zonas de la semana (no debería
  // pasar con la UI actual, que siempre re-normaliza el set completo), esa
  // semana se queda sin las zonas restantes — el coach puede completarla con
  // "Rellenar foto", igual que cualquier otra semana.
  const microsWithManualZoneOverride = new Set<string>();
  if (sourceZoneOverrides.length > 0) {
    const zoneRows = buildClonedManualZoneTargetRows(sourceZoneOverrides, oldMicroIdToNewMicroId);
    if (zoneRows.length > 0) {
      const { error: zoneInsertErr } = await supabase
        .from("microcycle_zone_targets")
        .insert(zoneRows);
      if (zoneInsertErr) {
        console.error(
          "[clonePeriodizationToAthlete] insert manual zone-target overrides (non-fatal)",
          zoneInsertErr,
        );
      } else {
        for (const r of zoneRows) microsWithManualZoneOverride.add(r.microcycle_id);
      }
    }
  }

  if (sourcePlanVolumeOverrides.length > 0) {
    const volRows = buildClonedManualPlanVolumeRows(sourcePlanVolumeOverrides, oldMicroIdToNewMicroId);
    if (volRows.length > 0) {
      const { error: volInsertErr } = await supabase
        .from("microcycle_plan_volume")
        .insert(volRows);
      if (volInsertErr) {
        console.error(
          "[clonePeriodizationToAthlete] insert manual plan-volume overrides (non-fatal)",
          volInsertErr,
        );
      }
    }
  }

  // ---------------------------------------------------------------------
  // RESCALADO al atleta DESTINO (pieza 5 de la auditoría) — mismo camino que
  // createPeriodization usa para la siembra de % de zona
  // (resolveDeclaredLimiter/resolveDisciplineLevels/seedMicrocycleZoneTargets)
  // y que fillFotoGridCore/acceptAiProposal usan para horas
  // (seedPlanVolumeCore) — SIEMPRE resolviendo nivel/limitador/distancia del
  // atleta DESTINO (vía `targetAthleteId`/`newPeriodizationId`), nunca del
  // origen.
  // ---------------------------------------------------------------------
  if (source.methodology_id && insertedMicros.length > 0) {
    try {
      for (const m of insertedMesos) {
        const phaseId = phaseIdByOrderIndex.get(m.order_index);
        if (phaseId == null) continue;
        const { data: phaseRow } = await supabase
          .from("training_phases")
          .select("code")
          .eq("id", phaseId)
          .maybeSingle();
        const code = (phaseRow as { code: string } | null)?.code;
        if (code) mesoIdToPhaseCode.set(m.id, code);
      }

      const microsNeedingZoneSeed = insertedMicros.filter(
        (m) => !microsWithManualZoneOverride.has(m.id),
      );
      if (microsNeedingZoneSeed.length > 0) {
        const { data: evRows } = await supabase
          .from("athlete_goal_events")
          .select("distance, periodization_id, sport, event_date")
          .eq("athlete_id", targetAthleteId);
        const evs = (evRows ?? []) as Array<{
          distance: string | null;
          periodization_id: string | null;
          sport: string | null;
          event_date: string | null;
        }>;
        const linked = selectPlanTargetEvent(evs, newPeriodizationId, newStartDate, targetEndDate);
        const distanceBand = distanceToBand(linked?.distance ?? null);

        const declaredLimiter = await resolveDeclaredLimiter(supabase, targetAthleteId);
        const disciplineLevels = await resolveDisciplineLevels(supabase, targetAthleteId);
        const { gapNormalizado } = computeGapNormalizado(declaredLimiter, disciplineLevels);
        const emphasisContext: ZoneEmphasisContext = {
          distanceBand,
          limiterDiscipline: declaredLimiter,
          limiterGapNormalizado: gapNormalizado,
        };

        const seedZones = await seedMicrocycleZoneTargets(
          supabase,
          source.methodology_id,
          microsNeedingZoneSeed.map((m) => ({ id: m.id, mesocycle_id: m.mesocycle_id })),
          mesoIdToPhaseCode,
          emphasisContext,
          newMesoIdToBlockMode,
        );
        if (seedZones.error) {
          console.error(
            "[clonePeriodizationToAthlete] seedMicrocycleZoneTargets (non-fatal)",
            seedZones.error,
          );
        }
      }
    } catch (err) {
      console.error("[clonePeriodizationToAthlete] zone reseed threw (non-fatal)", err);
    }
  }

  // Horas por disciplina (microcycle_plan_volume): "fill-empty" solo escribe
  // en celdas SIN fila (nunca toca las de is_manual_override=true que
  // acabamos de copiar) — mismo RPC seed_microcycle_plan_volume que usan
  // acceptAiProposal/fillFotoGridCore/resyncCalendarWithFotoCore.
  try {
    const seedVolume = await seedPlanVolumeCore(supabase, newPeriodizationId, coachId, "fill-empty");
    if (!seedVolume.ok) {
      console.error("[clonePeriodizationToAthlete] seedPlanVolumeCore (non-fatal)", seedVolume.error);
    }
  } catch (err) {
    console.error("[clonePeriodizationToAthlete] seedPlanVolumeCore threw (non-fatal)", err);
  }

  revalidatePath("/periodization", "page");
  revalidatePath(`/athletes/${targetAthleteId}`, "page");
  return { ok: true, data: { id: newPeriodizationId } };
}
