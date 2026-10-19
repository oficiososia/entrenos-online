/**
 * deload-by-microcycle.ts — ¿QUÉ SEMANAS DE UN PLAN SON DE DESCARGA?
 *
 * LA respuesta única a esa pregunta para los motores que escriben el
 * calendario. Antes la misma lógica vivía copiada en tres sitios
 * (`assign-catalog-workouts.ts`, `duplicar-semanas.ts` y, de otra forma, nada
 * en la fuerza); un concepto, un sitio.
 *
 * El valor PERSISTIDO en `microcycles.microcycle_type` manda
 * (`isDeloadMicrocycleType`, microcycle-type-factors.ts). Las semanas a NULL se
 * DERIVAN con la misma función pura que sembró las horas
 * (`resolveWeekPlansByMicrocycle`) y el ciclo de recuperación del atleta
 * (`fetchCicloDeRecuperacion`, cascada plan→atleta), exactamente como hace
 * `fetch-foto-core.ts`: el tipado se escribe con UPDATEs sueltos que pueden
 * quedarse a medias (se han visto planes con 19 de 28 semanas a NULL), y sin
 * esta derivación nada bajaría en esos planes.
 *
 * FAIL-SOFT: si la derivación falla, se cae al valor persistido (o a «no es
 * descarga») y se registra el error con la etiqueta del llamante.
 *
 * Lo llaman: `assign-catalog-workouts.ts` (la escalera de resistencia),
 * `assign-strength-sessions.ts` (el peldaño de fuerza de la descarga) y
 * `duplicar-semanas.ts` (la semana destino de un pegado). Sin `server-only`:
 * recibe el cliente Supabase.
 */

import { planPhaseFromTrainingPhaseCode } from "./discipline-volume";
import { isDeloadMicrocycleType } from "./microcycle-type-factors";
import { fetchCicloDeRecuperacion } from "./ciclo-de-recuperacion";
import { resolveWeekPlansByMicrocycle } from "./mesocycle-progression";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * `microcycleId → ¿es semana de descarga?` para TODOS los microciclos dados.
 *
 * @param mesos   los mesociclos del plan con el CÓDIGO de su fase
 *                (`training_phases.code`; `null`/`undefined` = «base»).
 * @param micros  los microciclos con su `microcycle_type` persistido.
 * @param logTag  etiqueta del llamante para el log del fallo de derivación.
 */
export async function resolveDeloadByMicrocycle(
  supabase: SupabaseLike,
  periodizationId: string,
  mesos: ReadonlyArray<{ id: string; phaseCode: string | null | undefined }>,
  micros: ReadonlyArray<{
    id: string;
    mesocycle_id: string;
    week_start: string;
    microcycle_type: string | null;
  }>,
  logTag: string,
): Promise<Map<string, boolean>> {
  const deloadByMicro = new Map<string, boolean>();
  for (const m of micros) deloadByMicro.set(m.id, isDeloadMicrocycleType(m.microcycle_type));
  try {
    // La MISMA cadencia con la que foto-fill/seed-* tipan y siembran, para que
    // todo baje exactamente en las semanas que el resto del motor considera de
    // descarga.
    const ciclo = await fetchCicloDeRecuperacion(supabase, periodizationId);
    const plans = resolveWeekPlansByMicrocycle(
      mesos.map((m) => ({ id: m.id, phase: planPhaseFromTrainingPhaseCode(m.phaseCode) })),
      micros.map((m) => ({ id: m.id, mesocycle_id: m.mesocycle_id, week_start: m.week_start })),
      { cicloSemanasDeCarga: ciclo?.semanasDeCarga ?? null },
    );
    for (const m of micros) {
      if (m.microcycle_type != null) continue; // el persistido SIEMPRE manda
      const derived = plans.get(m.id)?.type;
      if (derived) deloadByMicro.set(m.id, isDeloadMicrocycleType(derived));
    }
  } catch (err) {
    console.error(`[${logTag}] derivar el tipo de microciclo (descarga)`, err);
  }
  return deloadByMicro;
}
