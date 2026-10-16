/**
 * reseed-zone-targets.ts — Re-siembra `microcycle_zone_targets` de un plan YA
 * EXISTENTE con su banda de distancia CORRECTA.
 *
 * CONTEXTO (2026-07-26): `createPeriodization` (app/(app)/periodization/
 * actions.ts) sembraba la banda de distancia del plan a partir de `evs[0]` —
 * un evento ARBITRARIO del atleta. Para un atleta con varios eventos de
 * distinta distancia (p.ej. Ironman + Olímpico), el plan OLÍMPICO podía
 * sembrarse con la banda del Ironman ("long") → el pico salía SIN Z5 (VO2),
 * porque en banda "long" la polarización de fase va hacia Z3/Z4 (ritmo de
 * competición), no hacia la banda alta (ver PHASE_SEQUENCE_FACTOR_LONG en
 * zone-emphasis.ts). El fix elige el evento por proximidad de `event_date` a
 * la ventana del plan (selectPlanTargetEvent, extraído de createPeriodization
 * a lib/periodization/resolve-target-event.ts — ESTE módulo importa esa
 * MISMA función, no la duplica). Los planes YA creados con la banda mala
 * conservan esa siembra — `reseedPlanZoneTargets` es la re-siembra.
 *
 * QUÉ HACE (mismo motor que createPeriodization, no uno nuevo):
 *   1. Carga el plan (methodology_id) + sus mesocycles + microcycles.
 *   2. Resuelve la banda de distancia CORRECTA con selectPlanTargetEvent
 *      (idéntica selección que createPeriodization).
 *   3. Construye el mismo ZoneEmphasisContext (distanceBand + limitador
 *      declarado del atleta + gap_normalizado) y el mismo mapa
 *      mesocycle_id → modo de bloque (coach_block_mode) que createPeriodization
 *      pasa a seedMicrocycleZoneTargets.
 *   4. BORRA los microcycle_zone_targets existentes del plan y vuelve a
 *      sembrarlos con seedMicrocycleZoneTargets (lib/methodologies/
 *      seed-zone-targets.ts) — la MISMA función que usa createPeriodization
 *      y el harness de integración (scripts/eval/integration.ts).
 *   5. DEVUELVE a su sitio las filas que el entrenador había escrito a mano
 *      (`is_manual_override = true`), leídas ANTES de borrar nada.
 *
 * LO QUE NO HACE (fuera de alcance de este módulo, deliberado):
 *   - No toca `mesocycle_discipline_intent`, `coach_block_objective` ni
 *     ninguna propuesta del copiloto (proposeBlockObjectives) — eso vive en
 *     la creación del plan, no en su siembra de zona.
 *   - (Hasta el 12-oct tampoco resolvía el limitador POR MESOCICLO: leía
 *     `mesocycles.coach_limiter_discipline` y lo tiraba, así que un bloque que
 *     priorizaba otra disciplina se re-sembraba con la del atleta. Hoy se pasa
 *     en `emphasisContext.limiterPorBloque` y seedMicrocycleZoneTargets lo
 *     resuelve con `resolveEffectiveLimiterDiscipline` — NULL = hereda la
 *     ficha —, igual que la foto y el recálculo de diales.)
 *   - No preserva lo derivado de un recompute de diales posterior a la
 *     creación (esas filas van sin marca: son del motor, no del entrenador).
 *     Es una re-siembra "desde cero" del % que puso la máquina, no un merge
 *     incremental de todo lo que pasó después.
 *
 * LO QUE SÍ HACE, Y ANTES NO (2026-08-13):
 *   - PRESERVA las filas `is_manual_override = true`. El DELETE era total y se
 *     llevaba por delante el reparto que el entrenador había escrito a mano.
 *     Era tolerable mientras nadie editaba nada; con el reparto por bloque
 *     (docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md §6.1 punto 2)
 *     cualquier re-siembra le borraría el trabajo. Ahora esas coordenadas
 *     (microcycle_id, zone_code) vuelven exactamente como estaban — con su
 *     `target_pct`, su marca y su `updated_at` original — por encima de lo que
 *     la re-siembra haya escrito ahí.
 */

import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import type { SupabaseClient } from "@supabase/supabase-js";
import { seedMicrocycleZoneTargets, type ZoneEmphasisContext } from "@/lib/methodologies/seed-zone-targets";
import { distanceToBand, type DistanceBand } from "@/lib/periodization/zone-emphasis";
import { computeGapNormalizado, type Discipline } from "@/lib/periodization/discipline-volume";
import { resolveDeclaredLimiter, resolveDisciplineLevels } from "@/lib/periodization/seed-plan-volume-core";
import {
  describeTargetEventAmbiguity,
  selectPlanTargetEvent,
  type GoalEventForTargetSelection,
} from "@/lib/periodization/resolve-target-event";
import type { BlockMode } from "@/lib/periodization/block-modes";

/**
 * Por qué una re-siembra no llegó a sembrar. Sirve a quien la cablee a una
 * acción del entrenador (hoy la llama `applyTemplateToAthlete`, de
 * app/(app)/periodization/template-actions.ts) para distinguir "aquí no había
 * nada que sembrar" (`sin_mesociclos`/`sin_microciclos`: el plan es un
 * esqueleto sin semanas — no hay avería) de "la siembra se ha roto"
 * (`sin_plantillas`/`db`: eso SÍ se le cuenta al coach en vez de tragárselo).
 */
export type ReseedSkipReason =
  | "sin_metodologia"
  | "sin_mesociclos"
  | "sin_microciclos"
  | "sin_plantillas"
  | "db";

export interface ReseedPlanZoneTargetsResult {
  ok: boolean;
  /** Presente solo cuando `ok` es false — ver `ReseedSkipReason`. */
  reason?: ReseedSkipReason;
  /**
   * Filas que la re-siembra escribió en microcycle_zone_targets (0 si `ok` es
   * false antes de sembrar). Algunas pueden haber quedado tapadas después por
   * un override del entrenador — ver `overridesPreserved`.
   */
  reseeded: number;
  /**
   * Coordenadas (microcycle_id, zone_code) marcadas `is_manual_override` que
   * esta pasada devolvió intactas: el reparto que escribió el entrenador a
   * mano, que la re-siembra NO pisa.
   */
  overridesPreserved: number;
  /** Banda de distancia resuelta para este plan ("long" | "short" | "all"). */
  band: DistanceBand;
  /** Presente solo cuando `ok` es false. */
  error?: string;
}

/** Una fila de zona escrita a mano por el entrenador, tal cual estaba en BD. */
interface ManualZoneTargetRow {
  microcycle_id: string;
  zone_code: string;
  target_pct: number;
  updated_at: string;
}

/**
 * Re-siembra `microcycle_zone_targets` de `periodizationId` con la banda de
 * distancia correcta. Idempotente: correrlo dos veces seguidas produce el
 * mismo resultado (DELETE + INSERT determinista + restauración de los
 * overrides, sin depender del estado previo salvo para el ANTES/DESPUÉS que
 * reporta el script de CLI).
 *
 * Lo que el entrenador escribió a mano (`is_manual_override = true`) sobrevive
 * a la re-siembra; lo que puso el motor se rehace entero.
 */
export async function reseedPlanZoneTargets(
  supabase: SupabaseClient,
  periodizationId: string,
): Promise<ReseedPlanZoneTargetsResult> {
  // 1. Plan.
  const { data: perioRow, error: perioErr } = await supabase
    .from("periodizations")
    .select("id, athlete_id, methodology_id, start_date, end_date")
    .eq("id", periodizationId)
    .maybeSingle();
  if (perioErr) return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "db", error: `periodizations: ${perioErr.message}` };
  if (!perioRow) return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "db", error: "Periodización no encontrada." };

  const plan = perioRow as {
    id: string;
    athlete_id: string;
    methodology_id: string | null;
    start_date: string;
    end_date: string;
  };
  if (!plan.methodology_id) {
    return {
      ok: false,
      reseeded: 0,
      overridesPreserved: 0,
      band: "all",
      reason: "sin_metodologia",
      error: "El plan no tiene metodología asignada; no hay plantilla de zona con la que re-sembrar.",
    };
  }

  // 2. Mesocycles + microcycles del plan.
  const { data: mesoRows, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id, phase_id, order_index, coach_block_mode, coach_limiter_discipline")
    .eq("periodization_id", periodizationId);
  if (mesoErr) return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "db", error: `mesocycles: ${mesoErr.message}` };
  const mesos = (mesoRows ?? []) as Array<{
    id: string;
    phase_id: number;
    order_index: number;
    coach_block_mode: string | null;
    /** Override del limitador para este bloque. NULL = hereda el de la ficha del atleta. */
    coach_limiter_discipline: string | null;
  }>;
  if (mesos.length === 0) {
    return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "sin_mesociclos", error: "El plan no tiene mesociclos." };
  }
  const mesoIds = mesos.map((m) => m.id);

  const { data: microRows, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id")
    .in("mesocycle_id", mesoIds);
  if (microErr) return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "db", error: `microcycles: ${microErr.message}` };
  const micros = (microRows ?? []) as Array<{ id: string; mesocycle_id: string }>;
  if (micros.length === 0) {
    return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "sin_microciclos", error: "El plan no tiene microciclos." };
  }

  // 3. training_phases.code por phase_id — mismo shape CRUDO (sin convertir)
  //    que createPeriodization pasa a seedMicrocycleZoneTargets; la conversión
  //    a MethodologyPhaseCode (toMethodologyPhaseCode) ocurre DENTRO de
  //    seedMicrocycleZoneTargets, no aquí (ver su JSDoc).
  const { data: phaseRows, error: phaseErr } = await supabase.from("training_phases").select("id, code");
  if (phaseErr) return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "db", error: `training_phases: ${phaseErr.message}` };
  const phaseCodeById = new Map<number, string>(
    ((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );

  const mesoIdToPhaseCode = new Map<string, string>();
  const mesoIdToBlockMode = new Map<string, BlockMode | null>();
  for (const m of mesos) {
    mesoIdToPhaseCode.set(m.id, phaseCodeById.get(m.phase_id) ?? "base");
    mesoIdToBlockMode.set(m.id, (m.coach_block_mode ?? null) as BlockMode | null);
  }

  // 4. Banda de distancia CORRECTA — misma selección que createPeriodization
  //    (selectPlanTargetEvent, fuente única con el fix de 2026-07-26).
  // Carreras que cuentan (con grupo, las del grupo): lib/grupos/pertenencia.ts.
  const { data: evRows, error: evErr } = await leerObjetivosEfectivos(
    supabase,
    plan.athlete_id,
    "distance, periodization_id, sport, event_date, created_at",
  );
  if (evErr) return { ok: false, reseeded: 0, overridesPreserved: 0, band: "all", reason: "db", error: `athlete_goal_events: ${evErr.message}` };
  const evs = (evRows ?? []) as Array<GoalEventForTargetSelection & { sport: string | null }>;
  const linked = selectPlanTargetEvent(evs, plan.id, plan.start_date, plan.end_date);
  const band = distanceToBand(linked?.distance ?? null);
  // TRAZADO (no silencioso) — mismo criterio que createPeriodization (ver su
  // comentario gemelo en app/(app)/periodization/actions.ts).
  const ambiguity = describeTargetEventAmbiguity(evs, linked);
  if (ambiguity) {
    console.warn(
      `[reseedPlanZoneTargets] selectPlanTargetEvent: ambiguedad real en athlete_id=${plan.athlete_id} — ` +
        `${ambiguity.distances.length} distancias distintas (${ambiguity.distances.join(", ")}) comparten ` +
        `event_date=${ambiguity.event_date}. Elegido por creado-más-reciente: ` +
        `distance=${ambiguity.selected_distance ?? "custom"} (periodization_id=${periodizationId}).`,
    );
  }

  // 5. Limitador declarado del atleta (valor por defecto; cada bloque puede
  //    sobrescribirlo, ver limiterPorBloque) + gap_normalizado (D-A) — mismo camino
  //    que createPeriodization (resolveDeclaredLimiter + resolveDisciplineLevels
  //    + computeGapNormalizado, TODOS ya compartidos, sin duplicar).
  const declaredLimiter: Discipline | "none" = await resolveDeclaredLimiter(supabase, plan.athlete_id);
  const disciplineLevels = await resolveDisciplineLevels(supabase, plan.athlete_id);
  const { gapNormalizado } = computeGapNormalizado(declaredLimiter, disciplineLevels);

  const emphasisContext: ZoneEmphasisContext = {
    distanceBand: band,
    limiterDiscipline: declaredLimiter,
    limiterGapNormalizado: gapNormalizado,
    limiterPorBloque: new Map(
      mesos.map((m) => [m.id, (m.coach_limiter_discipline ?? null) as Discipline | null] as const),
    ),
    nivelesPorDisciplina: disciplineLevels,
  };

  // 6. Pre-chequeo defensivo ANTES de borrar nada: si la metodología no tiene
  //    NINGUNA plantilla de zona, seedMicrocycleZoneTargets devuelve
  //    `{inserted: 0, error: null}` (contrato de compatibilidad con harnesses
  //    existentes, ver seed-zone-targets.ts) — sin este chequeo, un
  //    methodology_id mal configurado dejaría el plan con CERO zone targets
  //    tras el DELETE, peor que la banda equivocada que tenía antes.
  const { data: templateProbe, error: templateProbeErr } = await supabase
    .from("methodology_zone_templates")
    .select("phase_code")
    .eq("methodology_id", plan.methodology_id)
    .limit(1);
  if (templateProbeErr) {
    return { ok: false, reseeded: 0, overridesPreserved: 0, band, reason: "db", error: `zone_templates_precheck: ${templateProbeErr.message}` };
  }
  if (!templateProbe || templateProbe.length === 0) {
    return {
      ok: false,
      reseeded: 0,
      overridesPreserved: 0,
      band,
      reason: "sin_plantillas",
      error: "La metodología del plan no tiene plantillas de zona (methodology_zone_templates); no se ha borrado nada.",
    };
  }

  const microIds = micros.map((m) => m.id);

  // 7. El trabajo del ENTRENADOR, leído ANTES de borrar nada.
  //    `is_manual_override` existe en esta tabla desde su creación
  //    (20260603150000_training_methodologies.sql:117), así que aquí no hace
  //    falta la degradación "por si la columna no está" que sí necesita su
  //    hermana `microcycle_zone_distribution` (columna añadida después, ver
  //    readZoneOverrideKeys en foto-fill-core.ts). Un fallo de lectura SÍ se
  //    propaga: es la única consulta de la que depende un DELETE destructivo, y
  //    seguir a ciegas volvería a borrar en silencio lo que él escribió.
  const { data: manualRows, error: manualErr } = await supabase
    .from("microcycle_zone_targets")
    .select("microcycle_id, zone_code, target_pct, updated_at")
    .in("microcycle_id", microIds)
    .eq("is_manual_override", true);
  if (manualErr) {
    return {
      ok: false,
      reseeded: 0,
      overridesPreserved: 0,
      band,
      reason: "db",
      error: `overrides_precheck: ${manualErr.message} (no se ha borrado nada)`,
    };
  }
  const manualTargets = (manualRows ?? []) as ManualZoneTargetRow[];

  // 8. DELETE + re-seed + restauración (idempotente: repetir produce el mismo
  //    resultado).
  //
  //    POR QUÉ EL DELETE SIGUE SIENDO TOTAL, y no `.not("is_manual_override",
  //    "is", true)` como en fillFotoGridCore: `microcycle_zone_targets` tiene
  //    PK (microcycle_id, zone_code) y `seedMicrocycleZoneTargets` escribe con
  //    un `insert` a secas, no un upsert. Dejar las filas del entrenador en pie
  //    haría chocar ese insert con la PK y PostgREST tumbaría el lote ENTERO:
  //    el plan se quedaría solo con los overrides y sin ningún % del motor —
  //    peor que el bug que estamos cerrando. Así que se borra todo, se siembra
  //    limpio, y las filas suyas vuelven encima. Las DOS guardas del patrón
  //    siguen ahí (acotar el borrado y sacar esas coordenadas de lo que queda
  //    escrito); solo cambia el orden, porque el insert de la función
  //    compartida no admite que se le filtre el payload desde fuera.
  const { error: delErr } = await supabase.from("microcycle_zone_targets").delete().in("microcycle_id", microIds);
  if (delErr) return { ok: false, reseeded: 0, overridesPreserved: 0, band, reason: "db", error: `delete: ${delErr.message}` };

  const seed = await seedMicrocycleZoneTargets(
    supabase,
    plan.methodology_id,
    micros,
    mesoIdToPhaseCode,
    emphasisContext,
    mesoIdToBlockMode,
  );

  // La restauración corre SIEMPRE, también si la siembra falló: entre el DELETE
  // y esta línea el reparto del entrenador solo vive en memoria, y devolverlo
  // es más urgente que reportar el fallo de la siembra.
  const restore = await restoreManualZoneTargets(supabase, manualTargets);

  if (seed.error) {
    return {
      ok: false,
      reseeded: seed.inserted,
      overridesPreserved: restore.restored,
      band,
      reason: "db",
      error: restore.error ? `${seed.error} | ${restore.error}` : seed.error,
    };
  }
  if (restore.error) {
    return { ok: false, reseeded: seed.inserted, overridesPreserved: restore.restored, band, reason: "db", error: restore.error };
  }

  return { ok: true, reseeded: seed.inserted, overridesPreserved: restore.restored, band };
}

/**
 * Devuelve a la tabla las filas que el entrenador había escrito a mano, tal
 * cual estaban: mismo `target_pct`, misma marca y mismo `updated_at` (la fila
 * no se ha vuelto a editar — se ha preservado; sellarla con `now()` diría que
 * la tocó él hoy).
 *
 * `upsert` con `onConflict` sobre la PK, no `insert`: la re-siembra acaba de
 * escribir su propio % en esas mismas coordenadas y hay que pisarlo. En un solo
 * statement (`on conflict do update`), así que no hay ventana entre borrar lo
 * sembrado y poner lo suyo.
 */
async function restoreManualZoneTargets(
  supabase: SupabaseClient,
  manualTargets: readonly ManualZoneTargetRow[],
): Promise<{ restored: number; error: string | null }> {
  if (manualTargets.length === 0) return { restored: 0, error: null };

  const { error } = await supabase.from("microcycle_zone_targets").upsert(
    manualTargets.map((r) => ({
      microcycle_id: r.microcycle_id,
      zone_code: r.zone_code,
      target_pct: r.target_pct,
      is_manual_override: true,
      updated_at: r.updated_at,
    })),
    { onConflict: "microcycle_id,zone_code" },
  );

  if (error) {
    // Este fallo SÍ pierde trabajo del entrenador: que se vea entero.
    console.error(
      `[reseedPlanZoneTargets] no se han podido restaurar ${manualTargets.length} fila(s) is_manual_override tras la re-siembra: ${error.message}`,
    );
    return {
      restored: 0,
      error: `restore_overrides: ${error.message} — ${manualTargets.length} ajuste(s) manuales del entrenador NO se han podido devolver a su sitio`,
    };
  }

  return { restored: manualTargets.length, error: null };
}
