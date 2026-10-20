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
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SEGUNDO HERMANO DEL BUG (2026-08-10, caso real "Olimpico Vitoria Prueba
 * 2"): la proximidad de fecha desempata entre distancias DISTINTAS, pero NO
 * dice qué hacer cuando dos (o más) candidatos comparten la MISMA
 * `event_date` — un atleta puede tener varias carreras de un mismo fin de
 * semana probadas/registradas (p.ej. 3 "Ironman de Vitoria" duplicados +
 * el "Olimpico de Vitoria" real, los 4 con idéntica `event_date`). Antes de
 * este fix, `Array.prototype.sort` (estable) resolvía ese empate por el
 * orden en que la consulta devolvía las filas — arbitrario en la práctica,
 * y en el caso real cogió uno de los Ironman.
 *
 * DESEMPATE ELEGIDO: el candidato creado MÁS RECIENTEMENTE
 * (`created_at` desc), cuando está disponible. Justificación: de los
 * candidatos que ya perdieron el criterio de proximidad (misma fecha), el
 * más recientemente creado es la señal más fuerte de "esto es lo que el
 * coach acaba de asociar a ESTE plan" — mucho más fiable que un duplicado de
 * prueba o la carrera de otro plan que resulta caer el mismo día. `evs[0]`
 * vs "más reciente" NO es la misma pregunta que "draft manda": el borrador
 * (cuando existe) se resuelve ANTES de llegar aquí — ver
 * `app/(app)/periodization/actions.ts` — así que esta función solo entra en
 * juego cuando NO hay borrador, y ahí "más reciente" es el único criterio
 * disponible con algo de señal real.
 *
 * `created_at` es OPCIONAL en `GoalEventForTargetSelection` — retrocompatible
 * a propósito: los llamantes que no lo seleccionen (algunos de solo lectura,
 * p.ej. `lib/ai/season-brief.ts`) siguen compilando y se comportan EXACTAMENTE
 * como antes (empate por orden estable de `events`). Solo los llamantes que
 * SÍ lo aportan ganan el desempate por recencia.
 *
 * TRAZABILIDAD: esta función sigue siendo pura (sin console, sin DB) — usa
 * `describeTargetEventAmbiguity` (más abajo) para detectar el caso ambiguo y
 * loguearlo desde el llamante en vez de dejarlo pasar en silencio.
 */

/** Forma mínima de una fila de `athlete_goal_events` que esta selección necesita. */
export interface GoalEventForTargetSelection {
  distance: string | null;
  periodization_id: string | null;
  event_date: string | null;
  /**
   * Cuándo se creó esta fila. Opcional: desempata candidatos con la MISMA
   * `event_date` (ver docblock del módulo). Ausente = el llamante no lo
   * seleccionó todavía → ese desempate concreto no se aplica y el resto del
   * comportamiento es idéntico al de siempre.
   */
  created_at?: string | null;
}

/** Forma mínima para saber si una fila pertenece a un plan concreto. */
export interface GoalEventPlanLink {
  periodization_id: string | null;
}

/**
 * LA CARRERA DE ESTE PLAN — y ninguna otra.
 *
 * Fuente ÚNICA de todo lo que la app le AFIRMA al entrenador sobre el evento
 * objetivo de un plan: cuántas semanas faltan, si la ventana da para un
 * ironman, si toca trabajo específico. Devuelve `null` cuando el plan no tiene
 * evento vinculado, y eso es una respuesta, no un hueco que rellenar.
 *
 * NO CONFUNDIR con `selectPlanTargetEvent` (abajo), que es su opuesto
 * deliberado: aquella SIEMBRA (necesita una banda de distancia sí o sí, así que
 * cae al evento más cercano y, en último extremo, a cualquiera del atleta).
 * Las dos preguntas son distintas y las dos son legítimas:
 *
 *   selectPlanTargetEvent  → "¿con qué forma siembro este bloque?"  (motor)
 *   selectPlanLinkedEvent  → "¿cuál es la carrera de este plan?"    (pantalla)
 *
 * EL BUG QUE ESTO CIERRA (medido 2026-09-21, plan creado SIN evento): tres
 * paneles daban tres respuestas distintas a la segunda pregunta, y ninguno
 * decía que se las estaba inventando.
 *   · Resumen  → "Faltan 8 semanas para [una carrera del atleta, de otro plan]".
 *   · Sugerencias → "Quedan 0 semanas para la competición y solo 0% del tiempo
 *     es Z4+", nueve veces, ancladas en un ironman de DOS MESES ANTES de que
 *     empezara el plan y vinculado a OTRA periodización (`?? find(priority ===
 *     "A")`).
 *   · Avisos del motor → "El plan tiene 8 semanas para un objetivo de tipo
 *     'ironman', por debajo del mínimo razonable (~20)" (`?? evs[0]`, orden
 *     ARBITRARIO: la consulta no lleva `ORDER BY`).
 *
 * Que `athlete_goal_events.periodization_id` sea NULLABLE es justo lo que hace
 * expresable la distinción: un evento puede ser del atleta y no de este plan.
 * Eso es doctrina, no un agujero que haya que tapar con un fallback.
 */
export function selectPlanLinkedEvent<T extends GoalEventPlanLink>(
  events: readonly T[],
  periodizationId: string,
): T | null {
  return events.find((e) => e.periodization_id === periodizationId) ?? null;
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
 *   3. El evento con `event_date` más cercana a `endDate` aunque caiga
 *      DESPUÉS de la ventana del plan. Las carreras con fecha ANTERIOR a
 *      `startDate` quedan excluidas (20-oct-2026, aprobado por el entrenador):
 *      desde que el importador de TrainingPeaks trae carreras pasadas
 *      (prioridad C), una antigua podía ganar por cercanía a `endDate` y
 *      cambiar la banda de distancia al resembrar un plan sin carrera propia.
 *      Una carrera ya corrida no puede ser el objetivo de un plan que aún no
 *      ha empezado.
 *   3b. Empate EXACTO de proximidad (típicamente, misma `event_date`): el
 *       creado más recientemente (`created_at` desc) cuando el campo está
 *       disponible — ver "SEGUNDO HERMANO DEL BUG" arriba. Sin `created_at`,
 *       conserva el orden estable previo (idéntico al comportamiento previo
 *       al fix).
 *   4. El primer evento del atleta que no sea anterior al inicio del plan
 *      (sin fecha, o fechado desde `startDate`) — último recurso, sin ninguna
 *      señal de fecha. Mismo filtro que el paso 3.
 *   5. `null` si el atleta no tiene eventos, o si todos los que tiene son
 *      anteriores al inicio del plan (sin objetivo es mejor que uno ya corrido).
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
  // 20-oct-2026: las carreras con fecha ANTERIOR al inicio del plan no son
  // candidatas de los pasos 3 y 4 (ver docblock). Sin fecha válida de inicio
  // no se descarta nada. Fecha ausente/ilegible tampoco se descarta aquí: el
  // paso 4 ya las trataba como último recurso.
  const isBeforePlan = (e: T): boolean => {
    if (!e.event_date || Number.isNaN(startMs)) return false;
    const d = Date.parse(e.event_date);
    return Number.isFinite(d) && d < startMs;
  };
  const candidates = events.filter((e) => !isBeforePlan(e));
  const byProximityToRace = [...candidates].filter((e) => e.event_date).sort((a, b) => {
    const da = Date.parse(a.event_date as string);
    const db = Date.parse(b.event_date as string);
    const aIn = da >= startMs && da <= endMs ? 0 : 1;
    const bIn = db >= startMs && db <= endMs ? 0 : 1;
    if (aIn !== bIn) return aIn - bIn;
    const proximityDiff = Math.abs(da - endMs) - Math.abs(db - endMs);
    if (proximityDiff !== 0) return proximityDiff;
    // 3b. Empate exacto (normalmente: misma event_date) — desempata por
    // creado-mas-reciente cuando el dato está disponible. `Number.isFinite`
    // en vez de un `??`/truthy check porque created_at inválido/ausente debe
    // degradar al orden estable, nunca colarse como NaN en la resta.
    const ca = a.created_at ? Date.parse(a.created_at) : NaN;
    const cb = b.created_at ? Date.parse(b.created_at) : NaN;
    if (Number.isFinite(ca) && Number.isFinite(cb) && ca !== cb) return cb - ca; // desc
    return 0; // sin created_at (o empatados) — sort() es estable: conserva el orden de entrada
  });
  return (
    events.find((e) => e.periodization_id === periodizationId) ??
    byProximityToRace[0] ??
    candidates[0] ??
    null
  );
}

/** Ambigüedad real detectada por `describeTargetEventAmbiguity`. */
export interface TargetEventAmbiguityWarning {
  /** `event_date` compartida por los candidatos ambiguos. */
  event_date: string;
  /** Distancias distintas que compiten por esa misma fecha (incluida la elegida). */
  distances: string[];
  /** Distancia que finalmente ganó (la del evento seleccionado). */
  selected_distance: string | null;
}

/**
 * Detecta si la selección de `selectPlanTargetEvent` fue AMBIGUA: entre
 * `events` hay ≥2 candidatos con la MISMA `event_date` que el elegido pero
 * DISTINTA `distance` — la situación real que descubrió "Olimpico Vitoria
 * Prueba 2" (3 "Ironman de Vitoria" + el "Olimpico de Vitoria", los 4 el
 * mismo día). El desempate de `selectPlanTargetEvent` (created_at desc) ya
 * resuelve el caso con un criterio defendible; esta función solo sirve para
 * que el llamante lo TRACE (console.warn) en vez de dejarlo pasar en
 * silencio — no cambia la selección.
 *
 * Pura: no vuelve a ordenar ni a elegir, solo inspecciona `events` y el
 * resultado ya elegido. `null` cuando no hay ambigüedad (incluye: `selected`
 * es `null`, o `selected.event_date` es `null`).
 */
export function describeTargetEventAmbiguity<T extends GoalEventForTargetSelection>(
  events: readonly T[],
  selected: T | null,
): TargetEventAmbiguityWarning | null {
  if (!selected?.event_date) return null;
  const sameDate = events.filter((e) => e.event_date === selected.event_date);
  const distances = [...new Set(sameDate.map((e) => e.distance ?? "custom"))];
  if (distances.length <= 1) return null;
  return {
    event_date: selected.event_date,
    distances,
    selected_distance: selected.distance,
  };
}
