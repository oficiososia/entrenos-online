/**
 * resolve-target-event.ts — Selecciona el evento OBJETIVO de un plan de entre
 * los `athlete_goal_events` del atleta, para derivar la banda de distancia
 * (zone-emphasis.ts:distanceToBand) y la modalidad
 * (seed-plan-volume-core.ts:resolveModality) con las que se siembra
 * `microcycle_zone_targets`.
 *
 * EXTRAÍDO de `app/(app)/periodization/actions.ts` (createPeriodization,
 * fix 2026-07-26) para que `lib/periodization/reseed-zone-targets.ts`
 * (re-siembra de planes YA EXISTENTES con la banda equivocada) use
 * EXACTAMENTE la misma selección — una sola fuente de verdad, sin arriesgar
 * que las dos rutas diverjan.
 *
 * EL BUG QUE ESTO ARREGLA: el fallback histórico a `evs[0]` cogía un evento
 * ARBITRARIO del atleta (el primero devuelto por la consulta, sin orden
 * garantizado). Para un atleta con varias carreras de distinta distancia
 * (p.ej. Ironman + Olímpico), el plan OLÍMPICO podía sembrarse con la banda
 * del Ironman ("long") → el pico salía SIN Z5 (VO2), porque en banda "long"
 * la polarización de fase va hacia Z3/Z4 (ritmo de competición), no hacia la
 * banda alta (ver PHASE_SEQUENCE_FACTOR_LONG en zone-emphasis.ts).
 *
 * SEÑAL CORRECTA Y DETERMINISTA: la carrera cuyo día cae en/junto a la
 * ventana del plan. La fecha fin del plan ≈ día de carrera (ahí ancla el
 * taper) → el evento más cercano a `endDate`, priorizando los que caen
 * dentro de `[startDate, endDate]`.
 */

/** Forma mínima de una fila de `athlete_goal_events` que esta selección necesita. */
export interface GoalEventForTargetSelection {
  distance: string | null;
  periodization_id: string | null;
  event_date: string | null;
}

/**
 * Selecciona el evento objetivo de un plan, en orden de prioridad:
 *
 *   1. El evento YA enlazado a esta periodización
 *      (`athlete_goal_events.periodization_id === periodizationId`). Para un
 *      plan RECIÉN insertado esto casi siempre falla — el evento se enlaza
 *      DESPUÉS de crear el plan (createPeriodization) —, pero para un plan
 *      EXISTENTE (reseed-zone-targets.ts) es la señal más fuerte si el
 *      enlace ya se hizo.
 *   2. El evento cuya `event_date` cae dentro de `[startDate, endDate]`,
 *      desempatando por cercanía a `endDate`.
 *   3. El evento con `event_date` más cercana a `endDate` aunque caiga fuera
 *      de la ventana del plan.
 *   4. El primer evento del atleta (`events[0]`), sin ninguna señal de
 *      fecha — último recurso, igual que el comportamiento previo al fix.
 *   5. `null` si el atleta no tiene eventos.
 *
 * Pura (sin DB, sin fechas "ahora") — determinista y unit-testeable directo.
 */
export function selectPlanTargetEvent<T extends GoalEventForTargetSelection>(
  events: readonly T[],
  periodizationId: string,
  startDate: string,
  endDate: string,
): T | null {
  const endMs = Date.parse(endDate);
  const startMs = Date.parse(startDate);
  const byProximityToRace = [...events].filter((e) => e.event_date).sort((a, b) => {
    const da = Date.parse(a.event_date as string);
    const db = Date.parse(b.event_date as string);
    const aIn = da >= startMs && da <= endMs ? 0 : 1;
    const bIn = db >= startMs && db <= endMs ? 0 : 1;
    if (aIn !== bIn) return aIn - bIn;
    return Math.abs(da - endMs) - Math.abs(db - endMs);
  });
  return (
    events.find((e) => e.periodization_id === periodizationId) ??
    byProximityToRace[0] ??
    events[0] ??
    null
  );
}
