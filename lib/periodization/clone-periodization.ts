/**
 * Lógica pura de clonar una periodización a otro atleta: reancla fechas del plan y construye las filas
 * de mesociclos, microciclos, asignaciones y datos asociados que se insertan.
 * Lo llaman app/(app)/periodization/clone-periodization-actions.ts (que toca la BD) y app/(app)/periodization/actions.ts.
 * Es módulo plano, sin server-only, para poder testearlo sin Supabase.
 */
import { addDays, formatDate, getISOWeekStart, isoDayOfWeek, parseDate } from "./utils";
import { dayOffsetInWeek, type CopyableAssignmentFields } from "./duplicate-week";
import { copiarSesiones, type MiniSemanaDelBloque, type SesionTipo } from "./mini-semana";

/**
 * clone-periodization.ts — lógica PURA de "Clonar periodización a otro
 * atleta" (F1, docs/specs/autoria-directa-entrenador/auditoria-plantillas-ui.md
 * §3 piezas 2/3/5 — la base de "plantilla → asignar": clonar una
 * periodización completa re-anclando fechas y reescalando al nivel del
 * atleta destino). Mismo patrón que lib/periodization/duplicate-week.ts:
 * módulo PLANO (sin "use client" ni "server-only"), importable tanto desde
 * el test (vitest, sin Supabase) como desde la server action que sí toca la
 * BD (app/(app)/periodization/clone-periodization-actions.ts).
 *
 * QUÉ HAY AQUÍ:
 *   1. `remapPlanDates` — generaliza `dayOffsetInWeek`/`mapDateToTargetWeek`
 *      (duplicate-week.ts:71-94, "offset dentro de UNA semana") a "offset
 *      desde el día 0 del PLAN COMPLETO": cada fecha puede pertenecer a una
 *      semana distinta del plan, no todas a la misma.
 *   2. Constructores de fila (`buildCloned*Rows`) para cada tabla que se
 *      copia: mesociclos, microciclos, asignaciones, patrón de días,
 *      overrides manuales de zona/volumen, detalle de fuerza
 *      (`strength_session_items`) e intención por disciplina
 *      (`mesocycle_discipline_intent`). Puros: reciben filas origen + mapas
 *      de id ya resueltos, devuelven filas listas para INSERT. La server
 *      action decide CUÁNDO insertar cada lote y qué hacer si algo falla a
 *      mitad (rollback) — eso no es lógica pura.
 *   3. `correlateInsertedRows` — helper genérico para averiguar, DESPUÉS de
 *      un INSERT por lotes, qué id nuevo corresponde a qué fila origen, sin
 *      asumir que Postgres devuelve las filas en el mismo orden en que se
 *      mandaron (no lo garantiza). `assignmentNaturalKey` es la clave que
 *      usa para las asignaciones — necesaria para poder recolgar
 *      `strength_session_items` (FK dura a `workout_assignments.id`) en las
 *      filas NUEVAS.
 *   4. `countUnavailableDayAssignments` — detecta (no corrige: mover
 *      asignaciones es la complejidad de scheduler que la estrategia
 *      in-place decidió no re-ejecutar) cuántas asignaciones clonadas caen
 *      en un día de la semana en el que el atleta DESTINO no está
 *      disponible, para poder avisar en vez de fallar en silencio.
 *
 * La CUARTA pieza — sustituir el `workout_id` de cada asignación clonada por
 * su equivalente en el NIVEL del atleta destino — vive en un módulo hermano,
 * `clone-level-adaptation.ts` (no aquí: necesita el índice del catálogo, que
 * es una cosa muy distinta a "remapear filas ya conocidas" y comparte
 * maquinaria con `assign-catalog-workouts.ts`, no con este fichero).
 *
 * QUÉ NO SE CLONA (decisión deliberada, ver docblocks de cada builder):
 *   - `mesocycles.weekly_hours_target` / `microcycles.target_tss` — targets
 *     NUMÉRICOS atados al atleta ORIGEN; el atleta destino puede tener un
 *     nivel/presupuesto de horas distinto, así que se dejan en null y el
 *     motor (seedPlanVolumeCore) los rellena desde CERO con los datos del
 *     atleta destino — exactamente lo que pide la pieza 5 de la auditoría
 *     ("reescalado por nivel del atleta DESTINO").
 *   - Todo lo de EJECUCIÓN del atleta origen (`athlete_feedback`,
 *     `athlete_rpe`, `athlete_feeling`, `actual_tss`, `completed_at`,
 *     `generated_status`) — la copia nace SIEMPRE "planned", igual que
 *     `duplicate-week.ts` ya hace para "Duplicar semana".
 *   - `microcycle_zone_targets`/`microcycle_plan_volume` que NO tengan
 *     `is_manual_override=true` — son el % / horas ya sembrados por el
 *     motor con el nivel del atleta ORIGEN; copiarlos tal cual arrastraría
 *     ese sesgo al destino. Solo se copian los que el COACH fijó a mano
 *     (decisión suya, no derivación del motor) — el resto lo vuelve a
 *     sembrar `seedPlanVolumeCore`/`seedMicrocycleZoneTargets` para el
 *     atleta destino (ver clone-periodization-actions.ts).
 */

/* -------------------------------------------------------------------------- */
/* 1. Mapeo de fechas — generaliza duplicate-week.ts a todo el plan           */
/* -------------------------------------------------------------------------- */

/**
 * Remapea una lista de fechas de la LÍNEA DE TIEMPO del plan ORIGEN a la del
 * plan DESTINO. Generaliza `dayOffsetInWeek`/`mapDateToTargetWeek`
 * (duplicate-week.ts), que solo sabían mover fechas DENTRO DE UNA semana
 * (todas las asignaciones de un microciclo comparten el mismo `weekStart`),
 * a "offset desde el día 0 del plan": cada fecha puede caer en cualquier
 * semana del plan (mesociclo 1, semana 3; mesociclo 4, semana 1…), así que el
 * offset se descompone en DOS partes, cada una preservada por separado:
 *
 *   1. `weekIndex` — cuántas semanas ISO (lunes a lunes) hay entre la semana
 *      de `sourceStart` y la semana de la fecha. Es la "distancia en
 *      semanas" que pide la spec.
 *   2. `offset` — qué día de ESA semana es (0=lunes..6=domingo), calculado
 *      con el MISMO `dayOffsetInWeek` que ya usa "Duplicar semana". Es el
 *      "día de la semana relativo" que pide la spec.
 *
 * El resultado ancla `weekIndex` semanas después del LUNES ISO de la semana
 * de `targetStart` (`getISOWeekStart`), y le suma `offset` días. Esto
 * GARANTIZA que una fecha que era lunes en el origen sigue siendo lunes en
 * el destino (y martes→martes, etc.) SIN IMPORTAR en qué día de la semana
 * caiga `targetStart` — justo lo que necesita el scheduler (disponibilidad
 * por día de semana, `periodization_day_preferences.day_of_week`) para que
 * el patrón semanal del coach siga significando lo mismo tras clonar.
 *
 * DECISIÓN DOCUMENTADA (qué pasa si `targetStart` no cae en el mismo día de
 * la semana que `sourceStart`, pedido explícitamente por la spec): esta
 * función SIEMPRE alinea la semana 0 del destino al LUNES ISO de la semana
 * que contiene `targetStart` — el mismo criterio que ya usa
 * `enumerateWeekStarts`/`microcycles.week_start` para CUALQUIER plan nuevo
 * (un `start_date` de mesociclo que cae en miércoles ya genera hoy un primer
 * microciclo cuyo `week_start` es el lunes ANTERIOR). Consecuencia práctica:
 * `remapPlanDates(sourceStart, targetStart, [sourceStart])` puede diferir de
 * `targetStart` en hasta 6 días si los días de semana no coinciden — por
 * eso `clonePeriodizationToAthlete` (la server action) usa `targetStart`
 * TAL CUAL para la columna `periodizations.start_date` del plan clonado (es
 * la fecha que el coach eligió a propósito en el diálogo, no algo derivado)
 * y reserva esta función para TODO lo demás (mesociclos, microciclos,
 * asignaciones) — igual que hoy `periodizations.start_date` puede ya no
 * coincidir con el `week_start` de su primer microciclo.
 *
 * Pura: solo fechas ISO, sin IDs ni Supabase. `sourceStart`/`targetStart`
 * son el `start_date` de cada plan (el "día 0" de cada línea de tiempo), no
 * necesariamente lunes.
 */
export function remapPlanDates(
  sourceStart: string,
  targetStart: string,
  dates: readonly string[],
): string[] {
  const sourceWeek0 = getISOWeekStart(parseDate(sourceStart));
  const targetWeek0 = getISOWeekStart(parseDate(targetStart));
  return dates.map((date) => {
    const dateWeekStart = getISOWeekStart(parseDate(date));
    const weekIndex = Math.round(
      (dateWeekStart.getTime() - sourceWeek0.getTime()) / (7 * 86_400_000),
    );
    const offset = dayOffsetInWeek(formatDate(dateWeekStart), date);
    const targetWeekStart = addDays(targetWeek0, weekIndex * 7);
    return formatDate(addDays(targetWeekStart, offset));
  });
}

/* -------------------------------------------------------------------------- */
/* 2. Correlación de filas insertadas — sin asumir orden de retorno de PG    */
/* -------------------------------------------------------------------------- */

/**
 * Correlaciona filas recién INSERTadas con sus filas ORIGEN por una CLAVE
 * NATURAL — nunca por posición en el array. Un `insert()` de varias filas
 * (PostgREST/Supabase) no garantiza que el array devuelto conserve el orden
 * de entrada, y la server action necesita, tras insertar N mesociclos o
 * microciclos de golpe, saber qué id NUEVO corresponde a cada fila ORIGEN
 * para construir el siguiente nivel (microciclos → mesociclo; asignaciones →
 * microciclo).
 *
 * `sourceIdsAndKeys` trae, para cada fila origen (el orden no importa), su
 * `sourceId` y la `key` que esa MISMA fila tendrá en el destino — algo que
 * el caller ya sabe sin volver a tocar la BD, porque es exactamente lo que
 * mandó a `insert()` (p.ej. para microciclos: `` `${mesocycleIdNuevo}|${weekStartRemapeado}` ``,
 * ver `microcycleKey`). `insertedRows` es la respuesta cruda de Postgres;
 * `insertedKey`/`insertedId` la reducen a la misma forma de clave/id.
 *
 * Si una key no aparece en `insertedRows` (no debería pasar — cada fila que
 * se manda a insertar debe volver), esa fila origen simplemente no aparece
 * en el mapa resultado; el caller decide si eso es fatal.
 */
export function correlateInsertedRows<TInserted>(
  sourceIdsAndKeys: ReadonlyArray<{ sourceId: string; key: string }>,
  insertedRows: readonly TInserted[],
  insertedKey: (row: TInserted) => string,
  insertedId: (row: TInserted) => string,
): Map<string, string> {
  const idByKey = new Map<string, string>();
  for (const row of insertedRows) {
    idByKey.set(insertedKey(row), insertedId(row));
  }
  const result = new Map<string, string>();
  for (const { sourceId, key } of sourceIdsAndKeys) {
    const newId = idByKey.get(key);
    if (newId !== undefined) result.set(sourceId, newId);
  }
  return result;
}

/** Clave natural de un microciclo: única por (mesociclo, semana) — mismo UNIQUE que la tabla. */
export function microcycleKey(mesocycleId: string, weekStart: string): string {
  return `${mesocycleId}|${weekStart}`;
}

/* -------------------------------------------------------------------------- */
/* 3. Mesociclos                                                             */
/* -------------------------------------------------------------------------- */

/** Columnas de `mesocycles` que esta feature necesita leer del plan origen. */
export interface SourceMesocycleRow {
  id: string;
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  coach_block_mode: string | null;
  coach_block_objective: string | null;
  coach_limiter_discipline: string | null;
  loading_pattern: string | null;
}

/** Fila lista para el INSERT en `mesocycles` del plan clonado. */
export interface ClonedMesocycleInsert {
  periodization_id: string;
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  coach_block_mode: string | null;
  coach_block_objective: string | null;
  coach_limiter_discipline: string | null;
  loading_pattern: string | null;
  /** SIEMPRE null — ver docblock del módulo ("QUÉ NO SE CLONA"): se rescala al atleta destino. */
  weekly_hours_target: null;
}

/**
 * Construye las filas de `mesocycles` del plan clonado. `order_index` se
 * copia TAL CUAL (es la clave natural para correlacionar tras el INSERT —
 * ver `correlateInsertedRows` — porque ya es única por periodización y no
 * depende de ninguna fecha).
 */
export function buildClonedMesocycleRows(args: {
  sourceMesocycles: readonly SourceMesocycleRow[];
  newPeriodizationId: string;
  sourcePlanStart: string;
  targetPlanStart: string;
}): Array<{ sourceId: string; key: string; row: ClonedMesocycleInsert }> {
  const { sourceMesocycles, newPeriodizationId, sourcePlanStart, targetPlanStart } = args;
  return sourceMesocycles.map((m) => {
    const [start_date, end_date] = remapPlanDates(sourcePlanStart, targetPlanStart, [
      m.start_date,
      m.end_date,
    ]) as [string, string];
    return {
      sourceId: m.id,
      key: String(m.order_index),
      row: {
        periodization_id: newPeriodizationId,
        phase_id: m.phase_id,
        start_date,
        end_date,
        order_index: m.order_index,
        coach_block_mode: m.coach_block_mode,
        coach_block_objective: m.coach_block_objective,
        coach_limiter_discipline: m.coach_limiter_discipline,
        loading_pattern: m.loading_pattern,
        weekly_hours_target: null,
      },
    };
  });
}

/* -------------------------------------------------------------------------- */
/* 4. Microciclos                                                            */
/* -------------------------------------------------------------------------- */

/** Columnas de `microcycles` que esta feature necesita leer del plan origen. */
export interface SourceMicrocycleRow {
  id: string;
  mesocycle_id: string;
  week_start: string;
  microcycle_type: string | null;
  notes: string | null;
}

/** Fila lista para el INSERT en `microcycles` del plan clonado. */
export interface ClonedMicrocycleInsert {
  mesocycle_id: string;
  week_start: string;
  microcycle_type: string | null;
  notes: string | null;
}

/**
 * Construye las filas de `microcycles` del plan clonado. Requiere
 * `oldMesoIdToNewMesoId` ya resuelto (ver `correlateInsertedRows` sobre el
 * resultado de insertar los mesociclos). Microciclos cuyo mesociclo origen no
 * aparece en el mapa se OMITEN (defensivo — no debería pasar: se construye a
 * partir de los mismos mesociclos que se acaban de insertar).
 *
 * `target_tss` NO se copia (ver docblock del módulo) — la fila insertada
 * simplemente no tiene esa columna, así que la BD la deja en su default
 * (null), igual que un microciclo recién creado por `createPeriodization`.
 */
export function buildClonedMicrocycleRows(args: {
  sourceMicrocycles: readonly SourceMicrocycleRow[];
  oldMesoIdToNewMesoId: ReadonlyMap<string, string>;
  sourcePlanStart: string;
  targetPlanStart: string;
}): Array<{ sourceId: string; key: string; row: ClonedMicrocycleInsert }> {
  const { sourceMicrocycles, oldMesoIdToNewMesoId, sourcePlanStart, targetPlanStart } = args;
  const out: Array<{ sourceId: string; key: string; row: ClonedMicrocycleInsert }> = [];
  for (const mc of sourceMicrocycles) {
    const newMesoId = oldMesoIdToNewMesoId.get(mc.mesocycle_id);
    if (!newMesoId) continue;
    const [week_start] = remapPlanDates(sourcePlanStart, targetPlanStart, [mc.week_start]) as [string];
    out.push({
      sourceId: mc.id,
      key: microcycleKey(newMesoId, week_start),
      row: {
        mesocycle_id: newMesoId,
        week_start,
        microcycle_type: mc.microcycle_type,
        notes: mc.notes,
      },
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 5. Asignaciones (workout_assignments)                                     */
/* -------------------------------------------------------------------------- */

/**
 * Fila origen de `workout_assignments`: los campos que DEFINEN el entreno
 * (mismo shape que duplicate-week.ts) + su microciclo + su `id`. El `id` NO
 * se copia a la fila clonada (`ClonedAssignmentInsert` no lo tiene) — se
 * necesita aparte para poder CORRELACIONAR, tras el INSERT, qué asignación
 * NUEVA corresponde a cada asignación ORIGEN (ver `assignmentNaturalKey` y
 * `buildClonedAssignmentRows`): sin esa correlación no hay forma de recolgar
 * `strength_session_items.assignment_id` (FK dura a `workout_assignments.id`)
 * en las filas clonadas.
 */
export interface SourceAssignmentRow
  extends Omit<CopyableAssignmentFields, "planned_duration_s" | "planned_tss"> {
  id: string;
  microcycle_id: string;
}

/** Fila lista para el INSERT en `workout_assignments` del plan clonado. */
export interface ClonedAssignmentInsert {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  status: "planned";
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
  /** SIEMPRE null — una copia es autoría del coach, nunca "pendiente de validar" (mismo criterio que duplicate-week.ts). */
  generated_status: null;
  /** SIEMPRE true — clonar un plan es autoría del coach, nunca algo que el motor deba regenerar (mismo criterio que duplicate-week.ts). */
  is_manual_override: true;
}

/**
 * Clave natural de una asignación clonada: única "en la práctica" por
 * (microciclo destino, fecha, hora, workout, sesión, descripción libre,
 * overrides de calentamiento/vuelta a la calma) — TODOS los campos que
 * `ClonedAssignmentInsert` copia del origen. Se usa para correlacionar, tras
 * el `INSERT … SELECT`, qué fila NUEVA corresponde a cada fila ORIGEN (mismo
 * patrón que `microcycleKey` para microciclos — ver `correlateInsertedRows`).
 *
 * LÍMITE CONOCIDO (documentado, no un bug): a diferencia de `order_index`
 * (mesociclos) o `(mesocycle_id, week_start)` (microciclos), NINGÚN
 * constraint de BD garantiza que esta combinación sea única — dos
 * asignaciones del plan origen podrían, en teoría, compartir microciclo,
 * fecha Y los siete campos de contenido (p.ej. dos entradas de fuerza el
 * mismo día con el mismo `custom_description` genérico). Si eso ocurre, la
 * correlación puede emparejar la fila nueva "equivocada" entre las dos
 * candidatas — ambas tienen contenido BYTE A BYTE idéntico en estos campos,
 * así que el único efecto práctico posible es que `strength_session_items`
 * (que sí puede diferir aunque el resumen no) aterrice en la ocurrencia
 * hermana en vez de la suya. Caso raro, y estrictamente mejor que el
 * comportamiento anterior (perderlos siempre) — ver clone-periodization-actions.ts.
 */
export function assignmentNaturalKey(row: {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
}): string {
  return [
    row.microcycle_id,
    row.scheduled_date,
    row.scheduled_time ?? "",
    row.workout_id ?? "",
    row.session_id ?? "",
    row.custom_description ?? "",
    row.override_warmup_session_id ?? "",
    row.override_cooldown_session_id ?? "",
  ].join("|");
}

/**
 * Construye las filas de `workout_assignments` del plan clonado. Requiere
 * `oldMicroIdToNewMicroId` ya resuelto. Asignaciones cuyo microciclo origen
 * no aparece en el mapa se OMITEN (defensivo).
 *
 * Se clonan TODAS las asignaciones origen (`planned`, `completed` o
 * `skipped`) — clonar un plan es copiar su CONTENIDO prescrito, no su
 * historial de ejecución — pero SIEMPRE como `status: 'planned'`, sin
 * `athlete_feedback`/`athlete_rpe`/`athlete_feeling`/`actual_tss`/
 * `completed_at` (no forman parte de `CopyableAssignmentFields`, así que ni
 * siquiera se aceptan como input) ni `planned_duration_s`/`planned_tss`.
 *
 * OJO — AQUÍ CLONAR Y DUPLICAR SE SEPARAN (2026-08-20). `duplicate-week.ts` SÍ
 * copia ya la carga por sesión: duplicar es repetir la misma semana DENTRO del
 * mismo plan y del mismo atleta, así que la carga calculada sigue siendo
 * válida y no copiarla dejaba la semana pegada sin carga y sin la duración
 * escalada de la larga. Clonar es otra cosa: el destino puede ser otro atleta
 * con otro nivel y otras horas, así que la carga de origen NO es válida y se
 * recalcula aguas abajo (ver `clone-level-adaptation.ts`). Por eso
 * `SourceAssignmentRow` hace `Omit` de esos dos campos en vez de heredarlos:
 * no es un olvido, es que aquí no deben viajar.
 *
 * PENDIENTE DE VERIFICAR: que ese «se recalcula aguas abajo» ocurre de verdad
 * en el clonado, dado que las filas nacen con `is_manual_override: true` y esa
 * marca es justo lo que impide a «Regenerar» recalcularlas.
 * SIEMPRE `is_manual_override: true` (igual que `generated_status: null`,
 * nunca copiado del origen): clonar un plan es autoría del coach, y esa
 * marca es lo que evita que "Rellenar foto"/"Regenerar" en el plan DESTINO
 * borre las filas recién clonadas (isEngineSeededAssignment,
 * assign-catalog-workouts.ts).
 *
 * Devuelve `{sourceId, key, row}` (mismo patrón que los demás builders, NO un
 * `ClonedAssignmentInsert[]` plano como antes): la action necesita
 * correlacionar cada fila nueva con su origen para recolgar
 * `strength_session_items` y para saber a qué asignaciones aplicar la
 * adaptación de nivel — ver `assignmentNaturalKey`.
 */
export function buildClonedAssignmentRows(args: {
  sourceAssignments: readonly SourceAssignmentRow[];
  oldMicroIdToNewMicroId: ReadonlyMap<string, string>;
  sourcePlanStart: string;
  targetPlanStart: string;
}): Array<{ sourceId: string; key: string; row: ClonedAssignmentInsert }> {
  const { sourceAssignments, oldMicroIdToNewMicroId, sourcePlanStart, targetPlanStart } = args;
  const remappedDates = remapPlanDates(
    sourcePlanStart,
    targetPlanStart,
    sourceAssignments.map((a) => a.scheduled_date),
  );
  const out: Array<{ sourceId: string; key: string; row: ClonedAssignmentInsert }> = [];
  sourceAssignments.forEach((a, idx) => {
    const newMicroId = oldMicroIdToNewMicroId.get(a.microcycle_id);
    if (!newMicroId) return;
    const row: ClonedAssignmentInsert = {
      microcycle_id: newMicroId,
      scheduled_date: remappedDates[idx]!,
      scheduled_time: a.scheduled_time,
      workout_id: a.workout_id,
      session_id: a.session_id,
      custom_description: a.custom_description,
      status: "planned",
      override_warmup_session_id: a.override_warmup_session_id,
      override_cooldown_session_id: a.override_cooldown_session_id,
      generated_status: null,
      is_manual_override: true,
    };
    out.push({ sourceId: a.id, key: assignmentNaturalKey(row), row });
  });
  return out;
}

/* -------------------------------------------------------------------------- */
/* 6. Patrón semanal (periodization_day_preferences) — sin fechas            */
/* -------------------------------------------------------------------------- */

/** Fila origen de `periodization_day_preferences`. */
export interface SourceDayPreferenceRow {
  discipline_id: number;
  slot_kind: string;
  day_of_week: number;
}

/** Fila lista para el INSERT en `periodization_day_preferences` del plan clonado. */
export interface ClonedDayPreferenceInsert {
  periodization_id: string;
  discipline_id: number;
  slot_kind: string;
  day_of_week: number;
}

/**
 * Construye las filas de `periodization_day_preferences` del plan clonado.
 * `day_of_week` es un entero abstracto 1..7 (ISO, no una fecha) — se copia
 * TAL CUAL, sin pasar por `remapPlanDates` (no hay nada que remapear: "la
 * calidad de carrera el martes" sigue significando lo mismo en cualquier
 * plan).
 */
export function buildClonedDayPreferenceRows(
  sourceRows: readonly SourceDayPreferenceRow[],
  newPeriodizationId: string,
): ClonedDayPreferenceInsert[] {
  return sourceRows.map((r) => ({
    periodization_id: newPeriodizationId,
    discipline_id: r.discipline_id,
    slot_kind: r.slot_kind,
    day_of_week: r.day_of_week,
  }));
}

/* -------------------------------------------------------------------------- */
/* 7. Overrides manuales — microcycle_zone_targets / microcycle_plan_volume  */
/* -------------------------------------------------------------------------- */

/** Fila origen de `microcycle_zone_targets` (ya filtrada por el caller a `is_manual_override=true`). */
export interface SourceZoneTargetOverrideRow {
  microcycle_id: string;
  zone_code: string;
  target_pct: number;
}

/** Fila lista para el INSERT en `microcycle_zone_targets` del plan clonado. */
export interface ClonedZoneTargetInsert {
  microcycle_id: string;
  zone_code: string;
  target_pct: number;
  is_manual_override: true;
}

/**
 * Construye las filas de overrides manuales de `microcycle_zone_targets`
 * para el plan clonado. Requiere `oldMicroIdToNewMicroId` ya resuelto; filas
 * cuyo microciclo origen no aparece en el mapa se OMITEN (defensivo). El
 * caller es responsable de haber filtrado `sourceRows` a
 * `is_manual_override=true` ANTES de llamar — esta función siempre escribe
 * `is_manual_override: true` porque solo existe para ese caso (decisiones
 * del coach, ver docblock del módulo).
 */
export function buildClonedManualZoneTargetRows(
  sourceRows: readonly SourceZoneTargetOverrideRow[],
  oldMicroIdToNewMicroId: ReadonlyMap<string, string>,
): ClonedZoneTargetInsert[] {
  const out: ClonedZoneTargetInsert[] = [];
  for (const r of sourceRows) {
    const newMicroId = oldMicroIdToNewMicroId.get(r.microcycle_id);
    if (!newMicroId) continue;
    out.push({
      microcycle_id: newMicroId,
      zone_code: r.zone_code,
      target_pct: r.target_pct,
      is_manual_override: true,
    });
  }
  return out;
}

/** Fila origen de `microcycle_plan_volume` (ya filtrada por el caller a `is_manual_override=true`). */
export interface SourcePlanVolumeOverrideRow {
  microcycle_id: string;
  discipline_id: number;
  planned_distance_m: number | null;
  planned_duration_s: number | null;
  planned_sessions_count: number | null;
  notes: string | null;
}

/** Fila lista para el INSERT en `microcycle_plan_volume` del plan clonado. */
export interface ClonedPlanVolumeInsert {
  microcycle_id: string;
  discipline_id: number;
  planned_distance_m: number | null;
  planned_duration_s: number | null;
  planned_sessions_count: number | null;
  notes: string | null;
  is_manual_override: true;
}

/** Mismo criterio que `buildClonedManualZoneTargetRows`, para `microcycle_plan_volume`. */
export function buildClonedManualPlanVolumeRows(
  sourceRows: readonly SourcePlanVolumeOverrideRow[],
  oldMicroIdToNewMicroId: ReadonlyMap<string, string>,
): ClonedPlanVolumeInsert[] {
  const out: ClonedPlanVolumeInsert[] = [];
  for (const r of sourceRows) {
    const newMicroId = oldMicroIdToNewMicroId.get(r.microcycle_id);
    if (!newMicroId) continue;
    out.push({
      microcycle_id: newMicroId,
      discipline_id: r.discipline_id,
      planned_distance_m: r.planned_distance_m,
      planned_duration_s: r.planned_duration_s,
      planned_sessions_count: r.planned_sessions_count,
      notes: r.notes,
      is_manual_override: true,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 8. Detalle de fuerza (strength_session_items) — una de las CUATRO pérdidas */
/*    silenciosas del clonado: hoy solo sobrevive el custom_description       */
/*    resumen, las series/reps/carga desaparecen porque la FK es dura a       */
/*    workout_assignments.id (el id VIEJO, que el clonado nunca reescribe).   */
/* -------------------------------------------------------------------------- */

/** Fila origen de `strength_session_items` (ya filtrada por el caller a los `assignment_id` del plan origen). */
export interface SourceStrengthItemRow {
  assignment_id: string;
  exercise_id: number;
  ord: number;
  sets: number;
  reps: number | null;
  duration_s: number | null;
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
  note: string | null;
}

/** Fila lista para el INSERT en `strength_session_items` del plan clonado. */
export interface ClonedStrengthItemInsert {
  assignment_id: string;
  exercise_id: number;
  ord: number;
  sets: number;
  reps: number | null;
  duration_s: number | null;
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
  note: string | null;
}

/**
 * Construye las filas de `strength_session_items` del plan clonado. Requiere
 * `oldAssignmentIdToNewAssignmentId` ya resuelto (ver `assignmentNaturalKey` +
 * `correlateInsertedRows` sobre las asignaciones recién insertadas). Ítems
 * cuya asignación origen no aparece en el mapa se OMITEN (defensivo — la
 * asignación no se clonó, o la correlación no pudo resolverla, ver el
 * "LÍMITE CONOCIDO" de `assignmentNaturalKey`).
 *
 * Copia la dosis completa (series, reps/duración, %1RM, descanso, si es el
 * movimiento PRINCIPAL, y la nota del coach) — todo lo que hoy desaparece.
 */
export function buildClonedStrengthItemRows(
  sourceRows: readonly SourceStrengthItemRow[],
  oldAssignmentIdToNewAssignmentId: ReadonlyMap<string, string>,
): ClonedStrengthItemInsert[] {
  const out: ClonedStrengthItemInsert[] = [];
  for (const r of sourceRows) {
    const newAssignmentId = oldAssignmentIdToNewAssignmentId.get(r.assignment_id);
    if (!newAssignmentId) continue;
    out.push({
      assignment_id: newAssignmentId,
      exercise_id: r.exercise_id,
      ord: r.ord,
      sets: r.sets,
      reps: r.reps,
      duration_s: r.duration_s,
      pct_1rm: r.pct_1rm,
      rest_s: r.rest_s,
      principal: r.principal,
      note: r.note,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 9. Intención por disciplina y mesociclo (mesocycle_discipline_intent) —    */
/*    segunda pérdida silenciosa: hoy no se copia en absoluto.                */
/* -------------------------------------------------------------------------- */

/** Fila origen de `mesocycle_discipline_intent`. */
export interface SourceDisciplineIntentRow {
  mesocycle_id: string;
  discipline_code: string;
  intent_text: string | null;
  quality_emphasis: number;
  quality_band: string | null;
}

/** Fila lista para el INSERT en `mesocycle_discipline_intent` del plan clonado. */
export interface ClonedDisciplineIntentInsert {
  mesocycle_id: string;
  discipline_code: string;
  intent_text: string | null;
  quality_emphasis: number;
  quality_band: string | null;
}

/**
 * Construye las filas de `mesocycle_discipline_intent` del plan clonado.
 * Requiere `oldMesoIdToNewMesoId` ya resuelto (el mismo mapa que ya produce
 * el INSERT de mesociclos). Filas cuyo mesociclo origen no aparece en el mapa
 * se OMITEN (defensivo). Clave primaria real `(mesocycle_id, discipline_code)`
 * — como cada mesociclo NUEVO nace sin filas propias, no hace falta upsert.
 */
export function buildClonedDisciplineIntentRows(
  sourceRows: readonly SourceDisciplineIntentRow[],
  oldMesoIdToNewMesoId: ReadonlyMap<string, string>,
): ClonedDisciplineIntentInsert[] {
  const out: ClonedDisciplineIntentInsert[] = [];
  for (const r of sourceRows) {
    const newMesoId = oldMesoIdToNewMesoId.get(r.mesocycle_id);
    if (!newMesoId) continue;
    out.push({
      mesocycle_id: newMesoId,
      discipline_code: r.discipline_code,
      intent_text: r.intent_text,
      quality_emphasis: r.quality_emphasis,
      quality_band: r.quality_band,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 9b. La MINI SEMANA de cada bloque (mesocycle_week_sessions +               */
/*     mesocycles.semana_tipo_propia) — F6 de docs/specs/mini-semana-          */
/*     mesociclo/propuesta.md §5.9: sin esto el clon la perdía en silencio,    */
/*     la misma «pérdida silenciosa» que este fichero documenta para la fuerza */
/* -------------------------------------------------------------------------- */

/**
 * Las mini semanas a escribir en el plan clonado: una por cada bloque ORIGEN
 * que la tiene PROPIA (aunque esté vacía: «la suya, vacía» no es «la de la
 * temporada»), con sus sesiones copiadas con ids nuevos (`copiarSesiones`).
 * Las sesiones tipo no llevan fechas (día de la semana + orden), así que no
 * hay nada que remapear: el lunes sigue siendo lunes, como en `remapPlanDates`.
 * Bloques que no aparecen en el mapa se OMITEN (defensivo, como el resto de
 * builders). PURA.
 */
export function buildClonedMiniSemanas(
  bloques: readonly Pick<MiniSemanaDelBloque, "mesocicloId" | "propia" | "sesiones">[],
  oldMesoIdToNewMesoId: ReadonlyMap<string, string>,
  nuevoId: () => string,
): Array<{ mesocicloId: string; sesiones: SesionTipo[] }> {
  const out: Array<{ mesocicloId: string; sesiones: SesionTipo[] }> = [];
  for (const b of bloques) {
    if (!b.propia) continue;
    const mesocicloId = oldMesoIdToNewMesoId.get(b.mesocicloId);
    if (!mesocicloId) continue;
    out.push({ mesocicloId, sesiones: copiarSesiones(b.sesiones, nuevoId) });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 10. Fechas vs. disponibilidad del atleta DESTINO — tercera pérdida         */
/*     silenciosa: el clonado conserva el DÍA DE SEMANA del origen (por       */
/*     diseño, ver remapPlanDates) sin comprobar si el atleta destino puede   */
/*     entrenar ese día. Igual que la brecha de nivel, esto NO se corrige     */
/*     moviendo asignaciones — moverlas es exactamente "recolocar qué día     */
/*     cae cada sesión", la complejidad completa del scheduler que la         */
/*     estrategia in-place decidió NO re-ejecutar (ver clone-level-           */
/*     adaptation.ts) — así que aquí solo se DETECTA y se cuenta, para que    */
/*     `clonedDayAvailabilityWarning` (plan-warnings.ts) lo convierta en un   */
/*     aviso honesto en vez de un silencio.                                  */
/* -------------------------------------------------------------------------- */

/**
 * Cuenta cuántas de `rows` (ya remapeadas al calendario destino) caen en un
 * día de la semana FUERA de `availableDays` (`athletes.available_days`,
 * convenio 1=lunes..7=domingo — ver `isoDayOfWeek`, utils.ts). Pura.
 *
 * `availableDays` vacío se trata como "todos disponibles" (mismo fallback que
 * `assignCatalogWorkouts` — un atleta sin días declarados no puede tener
 * huecos "no disponibles" que avisar, sería inventar una restricción que
 * nadie declaró).
 */
export function countUnavailableDayAssignments(
  rows: readonly { scheduled_date: string }[],
  availableDays: readonly number[],
): number {
  if (availableDays.length === 0) return 0;
  const allowed = new Set(availableDays);
  let count = 0;
  for (const r of rows) {
    if (!allowed.has(isoDayOfWeek(parseDate(r.scheduled_date)))) count += 1;
  }
  return count;
}
