/**
 * materialize-composed-mesocycle.ts — FASE 2: MATERIALIZA una propuesta de
 * `composeMesocycle` (ver ./compose-mesocycle.ts) cuando el coach la ACEPTA.
 *
 * Crea el mesociclo + sus N microciclos + siembra los microcycle_zone_targets
 * de cada semana. Sigue el mismo patrón que las otras propuestas Modo B
 * (shape_foto_distribution / adjust_global_volume / set_period_objective en
 * lib/ai/tools.ts + app/(app)/periodization/[id]/foto-actions.ts /
 * period-objective-actions.ts): la propuesta viaja completa desde el
 * "propone" (no persiste) hasta el "acepta" (persiste con
 * is_manual_override=true — la propuesta aceptada POR EL COACH es, por
 * definición, una edición manual, igual que shapeFotoDistribution/setInverse).
 *
 * PORT DE `track/fase2-materializar` (opción B2 de la spec
 * docs/specs/intencion-mesociclo/fase2-materializar-compose.md): el
 * `ComposeMesocycleResult` que consume ya NO lo emite `composeMesocycle`
 * directamente (main diverge: su compose es un tipo de zonas/carácter). Lo
 * produce el adaptador PURO `compositionToProposal` (en ./compose-mesocycle),
 * que combina la `MesocycleComposition` de main con los datos vivos
 * ({periodizationId, phaseCode, startDate}). Este fichero se porta casi tal
 * cual: todo el mapeo de tipos vive en el adaptador.
 *
 * Reutiliza el camino existente de materialización en vez de inventar
 * inserts sueltos:
 *   - `callMesoCommit` / `orchestrate_meso_commit` (lib/orchestrator/db-helpers)
 *     para las N filas de `microcycles` — su contrato es EXACTAMENTE "crea N
 *     microciclos para un mesociclo YA EXISTENTE" (ver migración
 *     20260611120000_orchestrate_procs.sql), que es lo que necesitamos aquí.
 *   - `seedMicrocycleZoneTargets` (lib/methodologies/seed-zone-targets) como
 *     FALLBACK para semanas cuya propuesta no trajo `targets` explícitos
 *     (mismo camino que usa createPeriodization para sembrar zona nueva).
 *
 * DECISIÓN DE DISEÑO: NO se reutiliza `orchestrate_macro_materialize` para
 * crear el mesociclo. Esa RPC borra TODOS los mesociclos existentes de la
 * periodización antes de re-insertar — es el camino correcto para "reemplazar
 * el macrociclo entero", pero NO para "añadir UN mesociclo nuevo a una
 * periodización que ya tiene otros bloques", que es lo que compose_mesocycle
 * propone. Usarla aquí borraría mesociclos hermanos por accidente. En su
 * lugar, el mesociclo se inserta DIRECTAMENTE contra `public.mesocycles`
 * (mismo patrón que las escrituras Modo B de foto-actions.ts: la RLS
 * —`mesocycles_owner`— ya exige la cadena de propiedad
 * coach→atleta→periodización, así que un insert directo es tan seguro como
 * pasar por una RPC security-definer).
 *
 * `compose` es ADITIVO (añade un bloque al final); `macro_materialize` es
 * REEMPLAZO (borra y re-crea el macrociclo entero). No reusar uno por el otro.
 *
 * No tiene "server-only": recibe el cliente de Supabase por parámetro (igual
 * que db-helpers.ts y seed-zone-targets.ts) para poder reutilizarse desde la
 * action del servidor, desde un harness de integración o desde tests.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  callMesoCommit,
  OrchestrateError,
  type MesoMicrocycleInput,
} from "@/lib/orchestrator/db-helpers";
import {
  seedMicrocycleZoneTargets,
  type ZoneEmphasisContext,
} from "@/lib/methodologies/seed-zone-targets";
import type { ZoneTargets } from "./foto-copilot-helpers";
import type { ComposeMesocycleResult } from "./compose-mesocycle";

/* -------------------------------------------------------------------------- */
/* Pure builders — testable sin DB (arman las filas, no las escriben)          */
/* -------------------------------------------------------------------------- */

export interface MesocycleInsertRow {
  periodization_id: string;
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  loading_pattern: string | null;
}

export interface MaterializePlan {
  mesocycleInsert: MesocycleInsertRow;
  /** En el MISMO orden que `proposal.proposed` — se pasa tal cual a callMesoCommit. */
  microcycleInputs: MesoMicrocycleInput[];
  /**
   * Alineado 1:1 por índice con `microcycleInputs`. Se usa para volver a
   * emparejar los `microcycle_id` (que `orchestrate_meso_commit` devuelve EN
   * EL MISMO ORDEN del array `p_microcycles` — `jsonb_array_elements`
   * preserva el orden del array JSON, ver migración
   * 20260611120000_orchestrate_procs.sql) con los targets de zona de cada
   * semana.
   */
  weekTargets: Array<ZoneTargets | null>;
}

/**
 * Arma (sin tocar DB) las filas a insertar para una propuesta de
 * `composeMesocycle` ya aceptada. `phaseId`/`orderIndex` se resuelven fuera
 * (requieren lectura de DB) y se pasan resueltos.
 */
export function buildMaterializePlan(
  proposal: ComposeMesocycleResult,
  opts: { phaseId: number; orderIndex: number; loadingPattern?: string | null },
): MaterializePlan {
  if (proposal.proposed.length === 0) {
    throw new Error(
      "La propuesta no tiene semanas (weeks=0); nada que materializar.",
    );
  }

  return {
    mesocycleInsert: {
      periodization_id: proposal.periodization_id,
      phase_id: opts.phaseId,
      start_date: proposal.start_date,
      end_date: proposal.end_date,
      order_index: opts.orderIndex,
      loading_pattern: opts.loadingPattern ?? null,
    },
    microcycleInputs: proposal.proposed.map((w) => ({
      week_start: w.week_start,
      microcycle_type: w.type,
      // Fuera de alcance de F2 (la tarea solo pide mesociclo + microciclos +
      // targets de zona): target_tss lo siembra por separado
      // seed-target-tss-core.ts / el flujo de "Rellenar foto" existente.
      target_tss: null,
      notes: null,
    })),
    weekTargets: proposal.proposed.map((w) => w.targets),
  };
}

export interface ZoneTargetInsertRow {
  microcycle_id: string;
  zone_code: string;
  target_pct: number;
  is_manual_override: boolean;
}

/**
 * Empareja `microcycleIds` (mismo orden que `weekTargets`) con sus % de zona
 * y arma las filas a upsertear con `is_manual_override=true`: la propuesta
 * fue aceptada explícitamente por el coach, así que es una edición manual
 * por definición (mismo criterio que `upsertMicrocycleZoneTargets` para
 * shape_foto_distribution/set_inverse). Semanas con `targets=null` se omiten
 * aquí — las siembra el fallback de `seedMicrocycleZoneTargets` en
 * `materializeComposedMesocycle`.
 *
 * Como `microcycleIds` son SIEMPRE microciclos recién creados por este mismo
 * materialize (no pueden tener filas previas en microcycle_zone_targets — el
 * PK es (microcycle_id, zone_code) y el microcycle_id no existía antes), no
 * hay ninguna fila previa que pisar; el upsert es, en la práctica, un insert.
 */
export function buildZoneTargetRows(
  microcycleIds: string[],
  weekTargets: Array<ZoneTargets | null>,
): ZoneTargetInsertRow[] {
  const rows: ZoneTargetInsertRow[] = [];
  const n = Math.min(microcycleIds.length, weekTargets.length);
  for (let i = 0; i < n; i++) {
    const targets = weekTargets[i];
    if (!targets) continue;
    const microcycleId = microcycleIds[i]!;
    for (const [zone_code, target_pct] of Object.entries(targets)) {
      rows.push({
        microcycle_id: microcycleId,
        zone_code,
        target_pct,
        is_manual_override: true,
      });
    }
  }
  return rows;
}

/* -------------------------------------------------------------------------- */
/* materializeComposedMesocycle — IO: escribe la propuesta aceptada           */
/* -------------------------------------------------------------------------- */

export interface MaterializeComposedMesocycleOptions {
  /**
   * order_index explícito; si se omite, se resuelve como
   * MAX(order_index)+1 de los mesociclos existentes de la periodización
   * (se añade al final del macrociclo). Resolverlo en materialize (no en
   * compose) evita que quede obsoleto si otro mesociclo se crea entre
   * "proponer" y "aceptar". NOTA: MAX+1 no es atómico; dos accepts simultáneos
   * podrían chocar (riesgo teórico: un coach, un plan).
   */
  orderIndex?: number;
  /** loading_pattern informativo a guardar en el mesociclo (el tipo real de cada semana ya viene fijado en la propuesta). */
  loadingPattern?: string | null;
  /**
   * Metodología del atleta, para el FALLBACK de zonas de semanas sin
   * `targets` explícito en la propuesta. Sin esto, esas semanas quedan sin
   * sembrar (se avisa en `warnings`, no es fatal).
   */
  methodologyId?: string | null;
  /** Contexto de énfasis de zona para el fallback — opcional, ver seed-zone-targets.ts. */
  zoneEmphasisContext?: ZoneEmphasisContext | null;
}

export type MaterializeComposedMesocycleResult =
  | {
      ok: true;
      mesocycle_id: string;
      microcycle_ids: string[];
      zone_target_rows_written: number;
      warnings: string[];
    }
  | { ok: false; error: string };

/**
 * Materializa una propuesta de `composeMesocycle` ya ACEPTADA por el coach:
 *   1. Resuelve phase_id desde training_phases.code.
 *   2. Resuelve order_index (append al final si no viene explícito).
 *   3. Inserta el mesociclo (directo — ver nota de diseño arriba).
 *   4. Crea sus N microciclos vía callMesoCommit/orchestrate_meso_commit.
 *   5. Siembra microcycle_zone_targets: los `targets` propuestos si vienen
 *      (is_manual_override=true), o el fallback de seedMicrocycleZoneTargets
 *      para las semanas que no los traían.
 *
 * No es una única transacción DB (igual que acceptAiProposal para modo
 * macro, que también encadena callMacroMaterialize + seedPlanVolumeCore como
 * pasos separados): si crear los microciclos falla tras crear el mesociclo,
 * se intenta un rollback best-effort (borrar el mesociclo huérfano) antes de
 * devolver el error.
 */
export async function materializeComposedMesocycle(
  supabase: SupabaseClient,
  coachId: string,
  proposal: ComposeMesocycleResult,
  options: MaterializeComposedMesocycleOptions = {},
): Promise<MaterializeComposedMesocycleResult> {
  if (proposal.proposed.length === 0) {
    return {
      ok: false,
      error: "La propuesta no tiene semanas; nada que materializar.",
    };
  }

  // --- 1) Resolver phase_id desde training_phases.code --------------------
  const { data: phaseRow, error: phaseErr } = await supabase
    .from("training_phases")
    .select("id")
    .eq("code", proposal.phase_code)
    .maybeSingle();
  if (phaseErr || !phaseRow) {
    return {
      ok: false,
      error: `Fase '${proposal.phase_code}' no encontrada en training_phases.`,
    };
  }
  const phaseId = (phaseRow as { id: number }).id;

  // --- 2) Resolver order_index (append al final si no viene explícito) ----
  let orderIndex = options.orderIndex;
  if (orderIndex == null) {
    const { data: existingMesos, error: mesoQueryErr } = await supabase
      .from("mesocycles")
      .select("order_index")
      .eq("periodization_id", proposal.periodization_id)
      .order("order_index", { ascending: false })
      .limit(1);
    if (mesoQueryErr) {
      return {
        ok: false,
        error: `No se pudo resolver order_index: ${mesoQueryErr.message}`,
      };
    }
    const rows = (existingMesos ?? []) as Array<{ order_index: number }>;
    orderIndex = rows.length > 0 ? rows[0]!.order_index + 1 : 0;
  }

  const plan = buildMaterializePlan(proposal, {
    phaseId,
    orderIndex,
    loadingPattern: options.loadingPattern ?? null,
  });

  // --- 3) Insertar el mesociclo --------------------------------------------
  const { data: insertedMeso, error: mesoInsertErr } = await supabase
    .from("mesocycles")
    .insert(plan.mesocycleInsert)
    .select("id")
    .single();
  if (mesoInsertErr || !insertedMeso) {
    return {
      ok: false,
      error: `No se pudo crear el mesociclo: ${mesoInsertErr?.message ?? "desconocido"}`,
    };
  }
  const mesocycleId = (insertedMeso as { id: string }).id;

  // --- 4) Crear los N microciclos (reusa orchestrate_meso_commit) ---------
  let microcycleIds: string[];
  try {
    const mesoResult = await callMesoCommit(supabase, {
      p_coach_id: coachId,
      p_mesocycle_id: mesocycleId,
      p_microcycles: plan.microcycleInputs,
    });
    microcycleIds = mesoResult.microcycle_ids;
  } catch (err) {
    // Rollback best-effort: no dejar un mesociclo huérfano sin semanas.
    await supabase.from("mesocycles").delete().eq("id", mesocycleId);
    const message =
      err instanceof OrchestrateError
        ? (err.detail ?? err.code)
        : err instanceof Error
          ? err.message
          : String(err);
    return { ok: false, error: `No se pudieron crear los microciclos: ${message}` };
  }

  if (microcycleIds.length !== plan.microcycleInputs.length) {
    await supabase.from("mesocycles").delete().eq("id", mesocycleId);
    return {
      ok: false,
      error: `orchestrate_meso_commit devolvió ${microcycleIds.length} id(s) pero se pidieron ${plan.microcycleInputs.length}.`,
    };
  }

  // --- 5) Sembrar targets de zona por semana ------------------------------
  const warnings: string[] = [];
  let zoneRowsWritten = 0;

  const explicitRows = buildZoneTargetRows(microcycleIds, plan.weekTargets);
  if (explicitRows.length > 0) {
    const { error: upsertErr } = await supabase
      .from("microcycle_zone_targets")
      .upsert(explicitRows, { onConflict: "microcycle_id,zone_code" });
    if (upsertErr) {
      warnings.push(
        `No se pudieron escribir los targets de zona propuestos: ${upsertErr.message}`,
      );
    } else {
      zoneRowsWritten += explicitRows.length;
    }
  }

  // Semanas sin targets explícitos → fallback a seedMicrocycleZoneTargets
  // (plantilla de la metodología), mismo camino que createPeriodization.
  const microsWithoutTargets = microcycleIds
    .map((id, i) => ({ id, targets: plan.weekTargets[i] ?? null }))
    .filter((m) => !m.targets);
  if (microsWithoutTargets.length > 0) {
    if (!options.methodologyId) {
      warnings.push(
        `${microsWithoutTargets.length} semana(s) sin targets de zona propuestos y sin methodologyId para el fallback; quedaron sin sembrar.`,
      );
    } else {
      const mesoIdToPhaseCode = new Map<string, string>([
        [mesocycleId, proposal.phase_code],
      ]);
      const seedResult = await seedMicrocycleZoneTargets(
        supabase,
        options.methodologyId,
        microsWithoutTargets.map((m) => ({ id: m.id, mesocycle_id: mesocycleId })),
        mesoIdToPhaseCode,
        options.zoneEmphasisContext ?? null,
      );
      if (seedResult.error) {
        warnings.push(`Fallback seedMicrocycleZoneTargets: ${seedResult.error}`);
      } else {
        zoneRowsWritten += seedResult.inserted;
      }
    }
  }

  return {
    ok: true,
    mesocycle_id: mesocycleId,
    microcycle_ids: microcycleIds,
    zone_target_rows_written: zoneRowsWritten,
    warnings,
  };
}
