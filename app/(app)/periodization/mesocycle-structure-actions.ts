"use server";

/**
 * mesocycle-structure-actions.ts — Server actions de edición ESTRUCTURAL de
 * mesociclos sobre un plan YA CREADO (hueco #3 de docs/specs/
 * autoria-directa-entrenador/review-3-en-vivo-y-mcp.md §3): insertar un bloque
 * (al final o tras uno existente), eliminarlo con confirmación que cuenta la
 * verdad, e intercambiar adyacentes.
 *
 * La lógica de re-fechado es PURA y vive en lib/periodization/
 * mesocycle-structure.ts (con sus invariantes documentados y test exhaustivo);
 * aquí solo se valida (zod), se comprueba lo que exige BD y se EJECUTA el plan
 * de cambios.
 *
 * Ownership: mismo patrón que las actions vecinas (actions.ts) — el cliente de
 * servidor va con la sesión del coach y las políticas RLS de la cadena
 * mesocycles→periodizations→athletes.coach_id filtran todo; si el plan no es
 * suyo, los SELECT vuelven vacíos y se responde "no encontrado" sin tocar nada.
 *
 * FAIL-CLOSED (filosofía del commit 2ccf70d — guarda anti-borrado del macro):
 *  - El impacto del borrado se cuenta de verdad; si un conteo falla, se dice
 *    "no verificado" en vez de afirmar 0.
 *  - Desplazar bloques con sesiones COMPLETADAS/SALTADAS reescribiría el
 *    historial real del atleta → cualquier duda (query fallida, count null) o
 *    presencia de historial VETA el desplazamiento: insertar/reordenar se
 *    rechazan, y el borrado degrada a "sin cerrar hueco" avisando.
 *
 * SIN TRANSACCIONES: supabase-js no da transacciones sin RPC (y crear un RPC
 * exigiría migración, fuera del alcance). El orden de ejecución minimiza el
 * daño de un fallo a medias (ver cada action) y los errores lo dicen honesto.
 */

import { leerObjetivosEfectivos } from "@/lib/grupos/pertenencia";
import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import {
  enumerateWeekStarts,
  formatDate,
  parseDate,
} from "@/lib/periodization/utils";
import {
  deleteGapCloseEligibility,
  deleteMesocycleInputSchema,
  insertMesocycleInputSchema,
  planDeleteMesocycle,
  planInsertMesocycle,
  planSwapMesocycles,
  shiftIso,
  swapMesocycleInputSchema,
  tailMesoIds,
  type MesocycleDeleteImpact,
  type MesoStructureRow,
  type MesoStructureUpdate,
} from "@/lib/periodization/mesocycle-structure";
import {
  seedMicrocycleZoneTargets,
  type ZoneEmphasisContext,
} from "@/lib/methodologies/seed-zone-targets";
import { distanceToBand, type DistanceBand } from "@/lib/periodization/zone-emphasis";
import { describeTargetEventAmbiguity, selectPlanTargetEvent } from "@/lib/periodization/resolve-target-event";
import {
  computeGapNormalizado,
  type Discipline,
} from "@/lib/periodization/discipline-volume";
import {
  resolveDeclaredLimiter,
  resolveDisciplineLevels,
} from "@/lib/periodization/seed-plan-volume-core";
import type { BlockMode } from "@/lib/periodization/block-modes";
import type { ActionResult } from "./actions";
import { firstZodMessage } from "@/lib/schemas";

/* -------------------------------------------------------------------------- */
/* Helpers compartidos (no exportados — "use server" solo exporta async fns)  */
/* -------------------------------------------------------------------------- */

interface PlanContext {
  plan: {
    id: string;
    athlete_id: string;
    start_date: string;
    end_date: string;
    methodology_id: string | null;
  };
  mesos: MesoStructureRow[];
}

/** Plan + estructura de mesos, RLS-scoped. `null` = no existe o no es del coach. */
async function fetchStructure(
  supabase: Awaited<ReturnType<typeof createClient>>,
  periodizationId: string,
): Promise<PlanContext | null> {
  const { data: plan, error: planErr } = await supabase
    .from("periodizations")
    .select("id, athlete_id, start_date, end_date, methodology_id")
    .eq("id", periodizationId)
    .maybeSingle();
  if (planErr || !plan) {
    if (planErr) console.error("[mesocycle-structure] fetch plan", planErr);
    return null;
  }
  const { data: mesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, start_date, end_date, order_index")
    .eq("periodization_id", periodizationId);
  if (mesoErr || !mesos) {
    console.error("[mesocycle-structure] fetch mesos", mesoErr);
    return null;
  }
  return {
    plan: plan as PlanContext["plan"],
    mesos: (mesos as MesoStructureRow[]) ?? [],
  };
}

interface MicroRow {
  id: string;
  week_start: string;
  mesocycle_id: string;
}

type ShiftSafety =
  | { ok: true; micros: MicroRow[]; historyCount: number }
  | { ok: false };

/**
 * Microciclos de esos mesos + nº de asignaciones con historial REAL
 * (status != 'planned') dentro de ellos. FAIL-CLOSED: cualquier error o count
 * nulo → `{ok:false}` y el llamante NO debe desplazar nada.
 */
async function fetchShiftSafety(
  supabase: Awaited<ReturnType<typeof createClient>>,
  mesoIds: string[],
): Promise<ShiftSafety> {
  if (mesoIds.length === 0) return { ok: true, micros: [], historyCount: 0 };
  const { data: micros, error } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycle_id")
    .in("mesocycle_id", mesoIds);
  if (error || !micros) {
    console.error("[mesocycle-structure] fetch micros (safety)", error);
    return { ok: false };
  }
  const rows = micros as MicroRow[];
  if (rows.length === 0) return { ok: true, micros: [], historyCount: 0 };
  const { count, error: cErr } = await supabase
    .from("workout_assignments")
    .select("id", { count: "exact", head: true })
    .in("microcycle_id", rows.map((m) => m.id))
    .neq("status", "planned");
  if (cErr || count == null) {
    console.error("[mesocycle-structure] count history (safety)", cErr);
    return { ok: false };
  }
  return { ok: true, micros: rows, historyCount: count };
}

/**
 * Ejecuta los cambios de un plan estructural: fila del meso (fechas +
 * order_index), `week_start` de sus microciclos y `scheduled_date` de sus
 * asignaciones (todo con el MISMO delta, múltiplo de 7 — los datos de la
 * semana viajan enteros con su fila: foto, zone targets y tipo van colgados
 * del microcycle_id y no se tocan).
 *
 * Orden anti-colisión del `unique (mesocycle_id, week_start)`: al desplazar
 * hacia DELANTE se actualizan las semanas de más tarde a más temprano (la
 * última se mueve a hueco libre), hacia ATRÁS al revés. Devuelve `null` si
 * todo fue bien o un mensaje de error honesto si algo falló a medias.
 */
async function applyMesoUpdates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  updates: MesoStructureUpdate[],
  microsByMeso: Map<string, MicroRow[]>,
): Promise<string | null> {
  // 1. Filas de mesociclo (sin constraint de solape/orden en BD → cualquier orden).
  for (const u of updates) {
    const { error } = await supabase
      .from("mesocycles")
      .update({ start_date: u.newStart, end_date: u.newEnd, order_index: u.newOrderIndex })
      .eq("id", u.id);
    if (error) {
      console.error("[mesocycle-structure] update meso row", u.id, error);
      return "No hemos podido re-fechar los bloques. La estructura puede haber quedado a medias: revisa las fechas de los mesociclos.";
    }
  }

  // 2. Microciclos de los mesos desplazados, en orden anti-colisión.
  for (const u of updates) {
    if (u.deltaDays === 0) continue;
    const micros = microsByMeso.get(u.id) ?? [];
    const ordered = [...micros].sort((a, b) =>
      u.deltaDays > 0
        ? b.week_start.localeCompare(a.week_start)
        : a.week_start.localeCompare(b.week_start),
    );
    for (const mc of ordered) {
      const { error } = await supabase
        .from("microcycles")
        .update({ week_start: shiftIso(mc.week_start, u.deltaDays) })
        .eq("id", mc.id);
      if (error) {
        console.error("[mesocycle-structure] update micro week", mc.id, error);
        return "No hemos podido re-fechar las semanas de un bloque. La estructura puede haber quedado a medias: revisa el calendario.";
      }
    }
  }

  // 3. Asignaciones de esos microciclos (solo 'planned' llegan aquí — el
  //    historial veta el desplazamiento aguas arriba). Sin constraint de
  //    unicidad sobre fechas → chunks en paralelo.
  const deltaByMicro = new Map<string, number>();
  for (const u of updates) {
    if (u.deltaDays === 0) continue;
    for (const mc of microsByMeso.get(u.id) ?? []) deltaByMicro.set(mc.id, u.deltaDays);
  }
  const microIds = [...deltaByMicro.keys()];
  if (microIds.length > 0) {
    const { data: assignments, error } = await supabase
      .from("workout_assignments")
      .select("id, scheduled_date, microcycle_id")
      .in("microcycle_id", microIds);
    if (error) {
      console.error("[mesocycle-structure] fetch assignments to shift", error);
      return "No hemos podido leer las sesiones a desplazar. Las semanas se han movido pero sus sesiones pueden conservar la fecha antigua: revisa el calendario.";
    }
    const rows = (assignments ?? []) as Array<{
      id: string;
      scheduled_date: string;
      microcycle_id: string;
    }>;
    const CHUNK = 10;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const results = await Promise.all(
        chunk.map((a) =>
          supabase
            .from("workout_assignments")
            .update({
              scheduled_date: shiftIso(a.scheduled_date, deltaByMicro.get(a.microcycle_id) ?? 0),
            })
            .eq("id", a.id),
        ),
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) {
        console.error("[mesocycle-structure] shift assignment", failed.error);
        return "No hemos podido desplazar todas las sesiones planificadas. Revisa el calendario: alguna puede conservar la fecha antigua.";
      }
    }
  }

  return null;
}

/** Notas honestas de por qué la cola NO se adelanta al borrar. */
const TAIL_NOTE_NOT_WHOLE_WEEKS =
  "Este bloque no dura semanas completas: los bloques posteriores conservarán sus fechas (quedará un hueco).";
const TAIL_NOTE_UNVERIFIED =
  "No se ha podido verificar el contenido de los bloques posteriores: por seguridad conservarán sus fechas (quedará un hueco).";
function tailNoteHistory(n: number): string {
  return `Los bloques posteriores tienen ${n} ${n === 1 ? "sesión completada o saltada" : "sesiones completadas o saltadas"}: conservarán sus fechas para no reescribir el historial (quedará un hueco).`;
}

interface TailShiftDecision {
  closeGap: boolean;
  note: string | null;
  weeksMoved: number;
  tailCount: number;
  /** Microciclos de la cola (solo cuando closeGap=true, para ejecutar el shift). */
  tailMicros: MicroRow[];
}

/**
 * Decide si el borrado de `mesocycleId` puede adelantar la cola. Compartida
 * por `fetchMesocycleDeleteImpact` (lo que DICE el diálogo) y
 * `deleteMesocycleStructural` (lo que HACE) para que digan lo mismo.
 */
async function resolveTailShift(
  supabase: Awaited<ReturnType<typeof createClient>>,
  mesos: MesoStructureRow[],
  mesocycleId: string,
): Promise<TailShiftDecision> {
  const elig = deleteGapCloseEligibility(mesos, mesocycleId);
  const tailIds = tailMesoIds(mesos, mesocycleId);

  if (!elig.found || tailIds.length === 0) {
    return { closeGap: false, note: null, weeksMoved: 0, tailCount: tailIds.length, tailMicros: [] };
  }
  if (!elig.wholeWeeks) {
    return {
      closeGap: false,
      note: TAIL_NOTE_NOT_WHOLE_WEEKS,
      weeksMoved: 0,
      tailCount: tailIds.length,
      tailMicros: [],
    };
  }

  const safety = await fetchShiftSafety(supabase, tailIds);
  if (!safety.ok) {
    return {
      closeGap: false,
      note: TAIL_NOTE_UNVERIFIED,
      weeksMoved: 0,
      tailCount: tailIds.length,
      tailMicros: [],
    };
  }
  if (safety.historyCount > 0) {
    return {
      closeGap: false,
      note: tailNoteHistory(safety.historyCount),
      weeksMoved: 0,
      tailCount: tailIds.length,
      tailMicros: [],
    };
  }
  return {
    closeGap: true,
    note: null,
    weeksMoved: elig.gapWeeks,
    tailCount: tailIds.length,
    tailMicros: safety.micros,
  };
}

function microsByMesoMap(micros: MicroRow[]): Map<string, MicroRow[]> {
  const map = new Map<string, MicroRow[]>();
  for (const mc of micros) {
    const arr = map.get(mc.mesocycle_id) ?? [];
    arr.push(mc);
    map.set(mc.mesocycle_id, arr);
  }
  return map;
}

function revalidateStructure(periodizationId: string): void {
  revalidatePath(`/periodization/${periodizationId}`, "page");
  revalidatePath("/periodization", "page");
}

/* -------------------------------------------------------------------------- */
/* insertMesocycleAfter                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Añade un mesociclo de `weeks` semanas tras `after_mesocycle_id` (o al FINAL
 * con `null`). Fechas calculadas para mantener contigüidad: los bloques
 * posteriores se desplazan `weeks` semanas (sus microciclos y sesiones
 * planificadas viajan con ellos). Crea los microciclos vacíos igual que
 * createPeriodization y, si el plan tiene metodología, siembra sus
 * `microcycle_zone_targets` (no-fatal, mismo camino que la creación).
 *
 * Orden de ejecución (sin transacción): extender fin del plan → desplazar cola
 * → insertar meso → insertar microciclos → sembrar zonas. Si el insert del
 * meso fallara tras desplazar, la cola queda desplazada con un hueco donde iba
 * el bloque — recuperable editando fechas; el error lo cuenta.
 */
export async function insertMesocycleAfter(payload: {
  periodization_id: string;
  after_mesocycle_id: string | null;
  phase_id: number;
  weeks: number;
  coach_block_mode?: BlockMode | null;
}): Promise<ActionResult<{ mesocycle_id: string }>> {
  const parsed = insertMesocycleInputSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: firstZodMessage(parsed.error, "Datos no válidos.") };
  const input = parsed.data;

  const supabase = await createClient();
  const ctx = await fetchStructure(supabase, input.periodization_id);
  if (!ctx) return { ok: false, error: "Periodización no encontrada." };

  // Fase: validar contra el catálogo y quedarnos con el code (para la siembra).
  const { data: phases, error: phasesErr } = await supabase
    .from("training_phases")
    .select("id, code");
  if (phasesErr || !phases) {
    return { ok: false, error: "No se pudo cargar el catálogo de fases." };
  }
  const phase = (phases as Array<{ id: number; code: string }>).find(
    (p) => p.id === input.phase_id,
  );
  if (!phase) return { ok: false, error: "Fase no válida." };

  const plan = planInsertMesocycle({
    mesos: ctx.mesos,
    afterMesocycleId: input.after_mesocycle_id,
    weeks: input.weeks,
    planStart: ctx.plan.start_date,
    planEnd: ctx.plan.end_date,
  });
  if (!plan.ok) return { ok: false, error: plan.message };

  // Veto de historial en la cola a desplazar (fail-closed).
  const shifted = plan.updates.filter((u) => u.deltaDays !== 0);
  const safety = await fetchShiftSafety(
    supabase,
    shifted.map((u) => u.id),
  );
  if (!safety.ok) {
    return {
      ok: false,
      error:
        "No hemos podido verificar las sesiones de los bloques posteriores; por seguridad no se ha movido nada. Inténtalo de nuevo o añade el bloque al final.",
    };
  }
  if (safety.historyCount > 0) {
    return {
      ok: false,
      error: `No se puede insertar aquí: los bloques posteriores tienen ${safety.historyCount} ${safety.historyCount === 1 ? "sesión completada o saltada" : "sesiones completadas o saltadas"} y desplazarlas reescribiría el historial. Añade el bloque al final.`,
    };
  }

  // 1. Extender el fin del plan si la estructura crece más allá.
  if (plan.planEndUpdate) {
    const { error } = await supabase
      .from("periodizations")
      .update({ end_date: plan.planEndUpdate })
      .eq("id", ctx.plan.id);
    if (error) {
      console.error("[insertMesocycleAfter] extend plan end", error);
      return { ok: false, error: "No hemos podido extender el fin del plan." };
    }
  }

  // 2. Desplazar la cola (mesos + microciclos + sesiones planificadas).
  const applyErr = await applyMesoUpdates(supabase, plan.updates, microsByMesoMap(safety.micros));
  if (applyErr) return { ok: false, error: applyErr };

  // 3. Insertar el meso nuevo.
  const { data: createdMeso, error: mesoErr } = await supabase
    .from("mesocycles")
    .insert({
      periodization_id: ctx.plan.id,
      phase_id: input.phase_id,
      start_date: plan.newMeso.start_date,
      end_date: plan.newMeso.end_date,
      order_index: plan.newMeso.order_index,
      notes: null,
      weekly_hours_target: null,
      coach_block_mode: input.coach_block_mode ?? null,
    })
    .select("id")
    .single();
  if (mesoErr || !createdMeso) {
    console.error("[insertMesocycleAfter] insert meso", mesoErr);
    return {
      ok: false,
      error:
        "No hemos podido crear el bloque. Si había bloques posteriores, se han desplazado igualmente: revisa las fechas.",
    };
  }
  const newMesoId = (createdMeso as { id: string }).id;

  // 4. Microciclos vacíos — mismo criterio que createPeriodization: una fila
  //    por semana ISO que intersecta la ventana del meso.
  const weekStarts = enumerateWeekStarts(
    parseDate(plan.newMeso.start_date),
    parseDate(plan.newMeso.end_date),
  );
  const microRows = weekStarts.map((w) => ({
    mesocycle_id: newMesoId,
    week_start: formatDate(w),
    intensity_target: null,
  }));
  let insertedMicroIds: Array<{ id: string; mesocycle_id: string }> = [];
  if (microRows.length > 0) {
    const { data: insertedMicros, error: microErr } = await supabase
      .from("microcycles")
      .insert(microRows)
      .select("id, mesocycle_id");
    if (microErr) {
      console.error("[insertMesocycleAfter] insert micros", microErr);
      // Rollback local: borrar el meso recién creado (cascade se lleva lo poco
      // que hubiera). La cola queda desplazada — el error lo dice.
      await supabase.from("mesocycles").delete().eq("id", newMesoId);
      return {
        ok: false,
        error:
          "No hemos podido crear las semanas del bloque nuevo; el bloque se ha deshecho. Si había bloques posteriores, se han desplazado igualmente: revisa las fechas.",
      };
    }
    insertedMicroIds = (insertedMicros ?? []) as Array<{ id: string; mesocycle_id: string }>;
  }

  // 5. Siembra de % de zona para las semanas nuevas — mismo camino que la
  //    creación (seedMicrocycleZoneTargets), acotado SOLO a los microciclos
  //    recién creados (no puede pisar semanas existentes). NO-FATAL: el bloque
  //    ya es usable; sin siembra, la foto de esas semanas queda sin % (igual
  //    que un plan sin metodología).
  if (ctx.plan.methodology_id && insertedMicroIds.length > 0) {
    try {
      let distanceBand: DistanceBand = "all";
      let declaredLimiter: Discipline | "none" = "none";
      let disciplineLevels: Partial<Record<Discipline, number>> = {};
      // A diferencia de createPeriodization (donde la carrera aún no está en
      // BD), aquí el plan YA existe y su evento está enlazado → la fuente
      // correcta es athlete_goal_events vía selectPlanTargetEvent (la misma
      // que usa reseed-zone-targets.ts).
      // Carreras que cuentan (con grupo, las del grupo): lib/grupos/pertenencia.ts.
      const { data: evRows } = await leerObjetivosEfectivos(
        supabase,
        ctx.plan.athlete_id,
        "distance, periodization_id, sport, event_date, created_at",
      );
      const evs = (evRows ?? []) as Array<{
        distance: string | null;
        periodization_id: string | null;
        sport: string | null;
        event_date: string | null;
        created_at?: string | null;
      }>;
      const linked = selectPlanTargetEvent(
        evs,
        ctx.plan.id,
        ctx.plan.start_date,
        ctx.plan.end_date,
      );
      distanceBand = distanceToBand(linked?.distance ?? null);
      const ambiguity = describeTargetEventAmbiguity(evs, linked);
      if (ambiguity) {
        console.warn(
          `[insertMesocycleAfter] selectPlanTargetEvent: ambiguedad real en athlete_id=${ctx.plan.athlete_id} — ` +
            `${ambiguity.distances.length} distancias distintas (${ambiguity.distances.join(", ")}) comparten ` +
            `event_date=${ambiguity.event_date}. Elegido por creado-más-reciente: distance=${ambiguity.selected_distance ?? "custom"}.`,
        );
      }
      declaredLimiter = await resolveDeclaredLimiter(supabase, ctx.plan.athlete_id);
      disciplineLevels = await resolveDisciplineLevels(supabase, ctx.plan.athlete_id);
      const { gapNormalizado } = computeGapNormalizado(declaredLimiter, disciplineLevels);
      const emphasisContext: ZoneEmphasisContext = {
        distanceBand,
        limiterDiscipline: declaredLimiter,
        limiterGapNormalizado: gapNormalizado,
      };
      const seed = await seedMicrocycleZoneTargets(
        supabase,
        ctx.plan.methodology_id,
        insertedMicroIds,
        new Map([[newMesoId, phase.code]]),
        emphasisContext,
        new Map([[newMesoId, input.coach_block_mode ?? null]]),
      );
      if (seed.error) {
        console.error("[insertMesocycleAfter] seedMicrocycleZoneTargets (non-fatal)", seed.error);
      }
    } catch (err) {
      console.error("[insertMesocycleAfter] seed zone targets threw (non-fatal)", err);
    }
  }

  revalidateStructure(ctx.plan.id);
  return { ok: true, data: { mesocycle_id: newMesoId } };
}

/* -------------------------------------------------------------------------- */
/* fetchMesocycleDeleteImpact                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Lo que el AlertDialog de borrado debe DECIR: cuántos microciclos y
 * asignaciones se lleva la cascada (cuenta REAL, con `countsUncertain` cuando
 * no se ha podido verificar — nunca se afirma "0" sin comprobarlo) y qué
 * pasará con los bloques posteriores.
 */
export async function fetchMesocycleDeleteImpact(
  mesocycleId: string,
): Promise<ActionResult<MesocycleDeleteImpact>> {
  const parsed = deleteMesocycleInputSchema.safeParse({ mesocycle_id: mesocycleId });
  if (!parsed.success) return { ok: false, error: firstZodMessage(parsed.error, "Datos no válidos.") };

  const supabase = await createClient();
  const { data: meso, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, periodization_id")
    .eq("id", mesocycleId)
    .maybeSingle();
  if (mesoErr || !meso) return { ok: false, error: "Mesociclo no encontrado." };

  const ctx = await fetchStructure(supabase, (meso as { periodization_id: string }).periodization_id);
  if (!ctx) return { ok: false, error: "Periodización no encontrada." };

  // Conteos del bloque a borrar — fail-closed: error ⇒ countsUncertain.
  let countsUncertain = false;
  let microcycleCount = 0;
  let assignmentCount = 0;
  let historyCount = 0;

  const { data: micros, error: microErr } = await supabase
    .from("microcycles")
    .select("id")
    .eq("mesocycle_id", mesocycleId);
  if (microErr || !micros) {
    countsUncertain = true;
  } else {
    const microIds = (micros as Array<{ id: string }>).map((m) => m.id);
    microcycleCount = microIds.length;
    if (microIds.length > 0) {
      const [{ count: total, error: totalErr }, { count: history, error: histErr }] =
        await Promise.all([
          supabase
            .from("workout_assignments")
            .select("id", { count: "exact", head: true })
            .in("microcycle_id", microIds),
          supabase
            .from("workout_assignments")
            .select("id", { count: "exact", head: true })
            .in("microcycle_id", microIds)
            .neq("status", "planned"),
        ]);
      if (totalErr || total == null || histErr || history == null) {
        countsUncertain = true;
        assignmentCount = total ?? 0;
        historyCount = history ?? 0;
      } else {
        assignmentCount = total;
        historyCount = history;
      }
    }
  }

  const tail = await resolveTailShift(supabase, ctx.mesos, mesocycleId);

  return {
    ok: true,
    data: {
      microcycleCount,
      assignmentCount,
      historyCount,
      countsUncertain,
      tail: {
        count: tail.tailCount,
        willCloseGap: tail.closeGap,
        weeksMoved: tail.weeksMoved,
        note: tail.note,
      },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* deleteMesocycleStructural                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Borra el mesociclo (la cascada de BD arrastra microciclos → asignaciones,
 * foto y zone targets; la intención de disciplina cuelga del meso). La UI DEBE
 * haber confirmado antes con `fetchMesocycleDeleteImpact`. Vuelve a decidir el
 * cierre de hueco AQUÍ (no se fía del fetch previo — pudo cambiar algo entre
 * medias) con las mismas reglas fail-closed, y devuelve lo que de verdad hizo.
 */
export async function deleteMesocycleStructural(payload: {
  mesocycle_id: string;
}): Promise<ActionResult<{ closedGap: boolean; gapNote: string | null }>> {
  const parsed = deleteMesocycleInputSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: firstZodMessage(parsed.error, "Datos no válidos.") };
  const { mesocycle_id: mesocycleId } = parsed.data;

  const supabase = await createClient();
  const { data: meso, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, periodization_id")
    .eq("id", mesocycleId)
    .maybeSingle();
  if (mesoErr || !meso) return { ok: false, error: "Mesociclo no encontrado." };

  const ctx = await fetchStructure(supabase, (meso as { periodization_id: string }).periodization_id);
  if (!ctx) return { ok: false, error: "Periodización no encontrada." };

  const tail = await resolveTailShift(supabase, ctx.mesos, mesocycleId);
  const plan = planDeleteMesocycle({
    mesos: ctx.mesos,
    mesocycleId,
    planStart: ctx.plan.start_date,
    planEnd: ctx.plan.end_date,
    closeGap: tail.closeGap,
  });
  if (!plan.ok) return { ok: false, error: plan.message };

  // 1. DELETE del meso — la cascada hace el resto (confirmado por el coach).
  const { error: delErr } = await supabase.from("mesocycles").delete().eq("id", mesocycleId);
  if (delErr) {
    console.error("[deleteMesocycleStructural] delete", delErr);
    return { ok: false, error: "No hemos podido eliminar el mesociclo." };
  }

  // 2. Re-fechar/compactar la cola.
  const applyErr = await applyMesoUpdates(
    supabase,
    plan.updates,
    microsByMesoMap(tail.tailMicros),
  );
  if (applyErr) {
    // El meso ya no existe; el re-fechado quedó a medias — decirlo tal cual.
    revalidateStructure(ctx.plan.id);
    return { ok: false, error: `El bloque se ha eliminado, pero ${applyErr.charAt(0).toLowerCase()}${applyErr.slice(1)}` };
  }

  // 3. Encoger el fin del plan si estaba clavado al fin de la estructura.
  if (plan.planEndUpdate) {
    const { error } = await supabase
      .from("periodizations")
      .update({ end_date: plan.planEndUpdate })
      .eq("id", ctx.plan.id);
    if (error) {
      // No-fatal: el plan simplemente conserva su fin anterior (cola vacía).
      console.error("[deleteMesocycleStructural] shrink plan end (non-fatal)", error);
    }
  }

  revalidateStructure(ctx.plan.id);
  return { ok: true, data: { closedGap: tail.closeGap, gapNote: tail.note } };
}

/* -------------------------------------------------------------------------- */
/* swapMesocycleOrder                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Sube/baja un mesociclo intercambiándolo con su adyacente, conservando la
 * DURACIÓN de cada uno y re-fechando ambas ventanas para mantener la
 * contigüidad (la ventana conjunta del par no se mueve, así que el resto del
 * plan queda intacto). Sus microciclos y sesiones PLANIFICADAS viajan con cada
 * bloque; si cualquiera de los dos tiene sesiones completadas/saltadas (o no
 * se puede verificar), se rechaza — degradación honesta antes que un reorder
 * que reescriba historial.
 */
export async function swapMesocycleOrder(payload: {
  mesocycle_id: string;
  direction: "up" | "down";
}): Promise<ActionResult> {
  const parsed = swapMesocycleInputSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: firstZodMessage(parsed.error, "Datos no válidos.") };
  const input = parsed.data;

  const supabase = await createClient();
  const { data: meso, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, periodization_id")
    .eq("id", input.mesocycle_id)
    .maybeSingle();
  if (mesoErr || !meso) return { ok: false, error: "Mesociclo no encontrado." };

  const ctx = await fetchStructure(supabase, (meso as { periodization_id: string }).periodization_id);
  if (!ctx) return { ok: false, error: "Periodización no encontrada." };

  const plan = planSwapMesocycles({
    mesos: ctx.mesos,
    mesocycleId: input.mesocycle_id,
    direction: input.direction,
  });
  if (!plan.ok) return { ok: false, error: plan.message };

  const moved = plan.updates.filter((u) => u.deltaDays !== 0);
  const safety = await fetchShiftSafety(
    supabase,
    moved.map((u) => u.id),
  );
  if (!safety.ok) {
    return {
      ok: false,
      error:
        "No hemos podido verificar las sesiones de los bloques a reordenar; por seguridad no se ha movido nada.",
    };
  }
  if (safety.historyCount > 0) {
    return {
      ok: false,
      error: `No se puede reordenar: estos bloques tienen ${safety.historyCount} ${safety.historyCount === 1 ? "sesión completada o saltada" : "sesiones completadas o saltadas"} y moverlas reescribiría el historial real del atleta.`,
    };
  }

  const applyErr = await applyMesoUpdates(supabase, plan.updates, microsByMesoMap(safety.micros));
  if (applyErr) return { ok: false, error: applyErr };

  revalidateStructure(ctx.plan.id);
  return { ok: true };
}
