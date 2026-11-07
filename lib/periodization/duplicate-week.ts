/**
 * Lógica pura de duplicar una semana: mapea cada asignación al mismo día de la semana destino
 * (`buildDuplicatedAssignmentRows`, `mapDateToTargetWeek`).
 * Y cuántos peldaños sube cada semana destino al progresar (`pasosRelativosDesdeLaBase`:
 * reinicia en cada bloque y en cada semana de ENTRADA, la primera del ciclo siguiente).
 * Lo llaman app/(app)/periodization/actions.ts y lib/periodization/clone-periodization.ts.
 * Es módulo plano, sin server-only, para testearlo sin Supabase.
 */
import { addDays, formatDate, parseDate, shiftIso } from "./utils";

/**
 * duplicate-week.ts — lógica PURA de "Duplicar semana" (Fase 1 de "autoría
 * directa del entrenador", docs/specs/autoria-directa-entrenador/diagnostico.md:
 * nada permitía repetir/duplicar una semana — en planes de 12-24 semanas
 * repetir un patrón de carga varias veces seguidas es habitual, y hasta
 * ahora el coach tenía que recrear cada asignación a mano, día a día).
 *
 * Mismo patrón que lib/periodization/drag-drop.ts: módulo PLANO (sin
 * "use client" ni "server-only"), importable tanto desde el test (vitest,
 * sin Supabase) como desde la server action
 * (lib/periodization/duplicar-semanas.ts, detrás de la acción duplicateMicrocycleAssignments) que sí
 * toca la BD — esta última decide además el manejo defensivo de la columna
 * `generated_status` (mismo patrón que
 * lib/periodization/assign-catalog-workouts.ts:toInsertRow), que
 * deliberadamente NO vive aquí.
 *
 * Contrato de "duplicar": lunes de la semana origen → lunes de la semana
 * destino, martes→martes… — mapeo POR DÍA DE SEMANA, no por posición en el
 * array ni por índice de asignación (dos asignaciones el mismo día de la
 * semana origen aterrizan las DOS en ese mismo día de la semana destino).
 */

/**
 * Campos de una asignación origen que SÍ definen el entreno y por tanto se copian.
 *
 * `planned_duration_s`, `planned_distance_m` y `planned_tss` SON parte del entreno, no de su
 * ejecución, y por eso viajan: son la CARGA POR SESIÓN que el motor calculó
 * para esa fila (ver `assign-catalog-workouts.ts`, donde se escriben junto a
 * la asignación). Sin ellas la semana pegada nacía sin carga y perdía además
 * la duración escalada de la sesión larga (`resolveLongDurationOverride`) —
 * y como duplicar marca `is_manual_override: true`, "Regenerar" ya no podía
 * recalcularla: la copia quedaba MÁS POBRE que el original y sin nadie que
 * la rescatara. No confundir con `actual_tss`, que sí es ejecución y no se
 * copia jamás.
 */
export interface CopyableAssignmentFields {
  /**
   * `workout_assignments.id` de la fila ORIGEN. No se copia (el destino es una
   * fila nueva) pero viaja hasta el resultado como `sourceId`: sin él no hay
   * forma de recolgar `strength_session_items`, cuya FK es dura al id de la
   * asignación — la TERCERA pérdida silenciosa, la misma que
   * `clonePeriodizationToAthlete` ya cerró para el clonado y que el duplicado
   * arrastraba (docs/specs/semana-base-progresiones/propuesta.md §4).
   */
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
  planned_duration_s: number | null;
  /** La distancia del plan (migración 20261023142638); ausente en lecturas sin la columna. */
  planned_distance_m?: number | null;
  planned_tss: number | null;
}

/**
 * Fila lista para el INSERT que duplica una asignación en la semana destino.
 * Deliberadamente NO incluye `status`/`athlete_feedback` de la fila origen —
 * la copia nace SIEMPRE "planned" y sin feedback del atleta (son datos de
 * EJECUCIÓN de la semana origen, no del entreno en sí) — ni `generated_status`
 * (decisión de "columna existe o no en BD todavía" que le corresponde a la
 * action, no a esta lógica pura; ver el docblock de arriba).
 */
export interface DuplicatedAssignmentRow {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  status: "planned";
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
  planned_duration_s: number | null;
  /** La distancia del plan (migración 20261023142638); ausente en lecturas sin la columna. */
  planned_distance_m?: number | null;
  planned_tss: number | null;
}

/**
 * Offset en días (0=lunes..6=domingo) de `date` dentro de la semana que
 * arranca en `weekStart` (debe ser un lunes ISO — mismo contrato que
 * `microcycles.week_start` en toda la base, ver getISOWeekStart en
 * lib/periodization/utils.ts).
 *
 * Defensivo ("bordes con gracia"): si `date` cae FUERA de los 7 días de esa
 * semana — nunca debería ocurrir por el flujo normal (assignWorkout/
 * moveAssignment siempre alinean microcycle_id con la semana real de
 * scheduled_date), pero una fila con datos históricos/anómalos, o un
 * microciclo cuyo `week_start` no fuera exactamente un lunes, no debe romper
 * la duplicación entera — se pliega al rango 0..6 con módulo en vez de
 * propagar un offset fuera de rango que tiraría la fecha destino a otra
 * semana (o incluso fuera de la periodización).
 */
export function dayOffsetInWeek(weekStart: string, date: string): number {
  const diffDays = Math.round(
    (parseDate(date).getTime() - parseDate(weekStart).getTime()) / 86_400_000,
  );
  return ((diffDays % 7) + 7) % 7;
}

/**
 * Mapea la fecha de una asignación de la semana origen a su equivalente en
 * la semana destino, por DÍA DE SEMANA (lunes→lunes, martes→martes…). Pura:
 * solo fechas ISO `week_start` (lunes), nunca IDs ni Supabase. Usa
 * `addDays`/`formatDate`/`parseDate` (UTC-noon, ver utils.ts) para que un
 * destino que cruce mes/año (dic→ene) no sufra ningún off-by-one de DST —
 * exactamente el motivo por el que esos helpers ya existen en el resto del
 * módulo de periodización.
 */
export function mapDateToTargetWeek(
  sourceWeekStart: string,
  targetWeekStart: string,
  sourceDate: string,
): string {
  const offset = dayOffsetInWeek(sourceWeekStart, sourceDate);
  return formatDate(addDays(parseDate(targetWeekStart), offset));
}

/**
 * Fila destino + de qué fila ORIGEN sale, que es lo que hace falta para
 * recolgarle lo que CUELGA de la asignación (hoy `strength_session_items`,
 * con FK dura al id). Mismo motivo que `buildClonedAssignmentRows`
 * (clone-periodization.ts).
 *
 * La CLAVE NATURAL con la que se correlaciona tras el INSERT la calcula el
 * caller con `assignmentNaturalKey` (clone-periodization.ts) y NO viaja aquí:
 * ese módulo ya importa de este, y devolver la clave obligaría a importarlo de
 * vuelta — un ciclo por una comodidad de una línea.
 */
export interface DuplicatedAssignmentPlanRow {
  /** `workout_assignments.id` de la fila ORIGEN. */
  sourceId: string;
  row: DuplicatedAssignmentRow;
}

/**
 * Construye las filas listas para INSERT que duplican las asignaciones de
 * la semana origen (`assignments`) en la semana destino
 * (`targetMicrocycleId`, cuya semana arranca en `targetWeekStart`).
 * Determinista y sin efectos — el caller (server action) decide cómo
 * insertar (batching, columna `generated_status` defensiva, etc.) y qué
 * hacer si `opts.replace` pide vaciar antes el destino.
 *
 * Devuelve `{sourceId, row}` y no `row` a secas porque duplicar tiene que
 * arrastrar lo que CUELGA de la asignación (los ejercicios de fuerza), y para
 * eso hace falta saber qué id NUEVO le tocó a cada fila ORIGEN. Ver
 * `DuplicatedAssignmentPlanRow`.
 */
export function buildDuplicatedAssignmentRows(args: {
  sourceWeekStart: string;
  targetWeekStart: string;
  targetMicrocycleId: string;
  assignments: readonly CopyableAssignmentFields[];
  /**
   * Guarda del PASADO. Si viene, las filas que aterricen ANTES de esta fecha
   * se descartan: pegar en la semana en curso no puede crear entrenos en días
   * que el atleta ya vivió (serían plan retroactivo, y además ensucian el
   * histórico del que depende la progresión adaptativa). `undefined` = sin
   * guarda, el comportamiento de siempre para semanas enteramente futuras.
   */
  minDate?: string;
}): DuplicatedAssignmentPlanRow[] {
  const {
    sourceWeekStart,
    targetWeekStart,
    targetMicrocycleId,
    assignments,
    minDate,
  } = args;
  return assignments
    .map((a) => {
      const row: DuplicatedAssignmentRow = {
        microcycle_id: targetMicrocycleId,
        scheduled_date: mapDateToTargetWeek(
          sourceWeekStart,
          targetWeekStart,
          a.scheduled_date,
        ),
        scheduled_time: a.scheduled_time,
        workout_id: a.workout_id,
        session_id: a.session_id,
        custom_description: a.custom_description,
        status: "planned" as const,
        override_warmup_session_id: a.override_warmup_session_id,
        override_cooldown_session_id: a.override_cooldown_session_id,
        planned_duration_s: a.planned_duration_s,
        planned_distance_m: a.planned_distance_m ?? null,
        planned_tss: a.planned_tss,
      };
      return { sourceId: a.id, row };
    })
    .filter((p) => minDate == null || p.row.scheduled_date >= minDate);
}

/* -------------------------------------------------------------------------- */
/* Duplicar a VARIAS semanas seguidas                                          */
/* -------------------------------------------------------------------------- */

/**
 * Tope de semanas de un «Duplicar»: un trimestre (más es casi siempre un error
 * de dedo). EL ÚNICO: lo usan el del plan de un atleta (duplicar-semanas.ts y
 * su diálogo) y el del plan del grupo (lib/grupos/duplicar-huecos.ts y el suyo).
 */
export const MAX_SEMANAS_DUPLICAR = 12;

/** Una semana del plan, con lo justo para elegir destinos y contar pasos. */
export interface SemanaDelPlanParaDuplicar {
  id: string;
  /** Lunes ISO, `YYYY-MM-DD`. */
  week_start: string;
  /** Bloque (mesociclo) al que pertenece: la progresión reinicia al cambiar. */
  mesocycle_id: string;
  /** ¿Es semana de descarga? (REC/RECU/AJUSTE, persistido o derivado.) */
  deload: boolean;
  /**
   * ¿Es semana de ENTRADA? (`microcycle_type = 'ENTRADA'`, puesta a mano en el
   * mapa de temporada: la primera semana del ciclo siguiente, carga suave). La
   * escalera vuelve a arrancar en ella. Ausente = no.
   */
  entrada?: boolean;
  /** ¿Es semana de IMPACTO? (`esSemanaDeImpacto`: el pico del bloque). Solo la mira `bloqueAnteriorDe`. Ausente = no. */
  impacto?: boolean;
}

/**
 * Las `n` semanas del plan que empiezan en `primeraId`, en orden cronológico.
 * PURA. Si el plan se acaba antes, devuelve las que haya (nunca inventa
 * semanas). `primeraId` desconocida → `[]`.
 */
export function semanasSeguidas(
  semanas: readonly Pick<SemanaDelPlanParaDuplicar, "id" | "week_start">[],
  primeraId: string,
  n: number,
): string[] {
  const ordenadas = [...semanas].sort(
    (a, b) => a.week_start.localeCompare(b.week_start) || a.id.localeCompare(b.id),
  );
  const i = ordenadas.findIndex((s) => s.id === primeraId);
  if (i < 0) return [];
  const cuantas = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  return ordenadas.slice(i, i + cuantas).map((s) => s.id);
}

/**
 * LA TEMPORADA CONTINUA (23-oct-2026): los lunes de las `n` semanas destino
 * que el plan AÚN NO TIENE, para crearlas antes de duplicar (con
 * `asegurarSemanas`, el único camino). Las destino son las `n` seguidas desde
 * `primeraId`; sin ella (la origen es la última del plan), desde la semana
 * siguiente a la origen. PURA. `n` se acota a `MAX_SEMANAS_DUPLICAR`.
 */
export function lunesQueFaltan(
  semanas: readonly Pick<SemanaDelPlanParaDuplicar, "id" | "week_start">[],
  origenId: string,
  primeraId: string | null,
  n: number,
): string[] {
  const primera = primeraId ? semanas.find((s) => s.id === primeraId) : undefined;
  const origen = semanas.find((s) => s.id === origenId);
  const desde = primera?.week_start ?? (origen ? shiftIso(origen.week_start, 7) : null);
  if (!desde) return [];
  const cuantas = Math.min(MAX_SEMANAS_DUPLICAR, Math.max(1, Math.floor(Number.isFinite(n) ? n : 1)));
  const hay = new Set(semanas.map((s) => s.week_start));
  return Array.from({ length: cuantas }, (_, k) => shiftIso(desde, 7 * k)).filter((l) => !hay.has(l));
}

/**
 * PELDAÑOS QUE SUBE la semana destino respecto de la semana base, cuando se
 * pega en varias semanas seguidas con «Progresar los entrenos». PURA.
 *
 * DECISIÓN DE DOCTRINA DEL ENTRENADOR (12-oct-2026, sustituye al «acumulado
 * sin reiniciar» anterior): los peldaños REINICIAN EN CADA BLOQUE
 * (mesociclo).
 *  - Destino en el MISMO bloque que la base: se cuentan las semanas de CARGA
 *    entre la base (excluida) y el destino (incluido): semana+1 sube 1
 *    peldaño, semana+2 sube 2…
 *  - Destino en OTRO bloque: se vuelve al peldaño de la base y se sube desde
 *    ahí. Se cuentan las semanas de CARGA de ESE bloque estrictamente
 *    posteriores a su primera semana y hasta el destino (incluido): +0 en su
 *    primera semana, +1 en la segunda de carga, +2 en la tercera…
 * Una descarga en medio no suma paso (en la descarga manda su propia garantía,
 * que BAJA desde el peldaño de la base) y la semana de carga que sigue retoma
 * la cuenta donde iba.
 *  - Semana de ENTRADA (17-oct-2026: la primera semana del ciclo siguiente,
 *    carga suave, puesta a mano en el mapa): reinicia como un bloque nuevo.
 *    En ella, +0 (el peldaño base); las semanas de carga que siguen cuentan
 *    desde ella: +1, +2… Manda la más reciente entre ella y el inicio del
 *    bloque del destino. El TECHO no se decide aquí: lo pone la escalera
 * (`siguientePeldano`, siguiente-peldano.ts: cuando no queda nada suyo que
 * suba, se repite).
 *
 * Un destino ANTERIOR a la base (pegar hacia atrás) son 0 pasos: su peldaño
 * exacto. Es el mismo número para una sola semana que para doce, así que pegar
 * de una en una o todas de golpe da lo mismo.
 */
export function pasosRelativosDesdeLaBase(
  semanas: readonly SemanaDelPlanParaDuplicar[],
  sourceWeekStart: string,
  targetWeekStart: string,
): number {
  if (targetWeekStart <= sourceWeekStart) return 0;
  const origen = semanas.find((s) => s.week_start === sourceWeekStart);
  const destino = semanas.find((s) => s.week_start === targetWeekStart);
  if (!origen || !destino) return 0;

  // Desde dónde se cuenta (excluido): la base, en el mismo bloque; la primera
  // semana del bloque del destino, si es otro (reinicia); y, si hay una semana
  // de ENTRADA más reciente entre la base y el destino, ella (reinicia también).
  let ancla = sourceWeekStart;
  if (origen.mesocycle_id !== destino.mesocycle_id) {
    ancla = semanas
      .filter((s) => s.mesocycle_id === destino.mesocycle_id)
      .reduce((min, s) => (s.week_start < min ? s.week_start : min), destino.week_start);
  }
  for (const s of semanas) {
    if (s.entrada === true && s.week_start > ancla && s.week_start > sourceWeekStart && s.week_start <= targetWeekStart) {
      ancla = s.week_start;
    }
  }
  return semanas.filter(
    (s) =>
      s.mesocycle_id === destino.mesocycle_id &&
      s.week_start > ancla &&
      s.week_start <= targetWeekStart &&
      !s.deload,
  ).length;
}

/**
 * La BASE y el IMPACTO del bloque que acaba antes de `targetWeekStart` (su
 * decisión del 7-nov-2026, «bloque nuevo → punto medio»: la primera semana de
 * un bloque nuevo va entre las dos). La base es la misma de
 * `pasosRelativosDesdeLaBase`: la semana de carga en la que su cuenta está a
 * cero (la primera de su bloque o, si la hay después, su semana de ENTRADA). El
 * impacto, su última semana de IMPACTO; sin ella, su última de carga. Las
 * descargas no son ni una ni otra. SOLO TRAS UNA DESCARGA (su respuesta del
 * 7-nov-2026): si la semana justo antes de la nueva no es de descarga (el
 * caso 11 del banco: IMPACTO → CARGA del bloque siguiente), no hay punto
 * medio y la semana progresa como una carga normal desde la N. null entonces,
 * o si no hay bloque anterior, o la base y el impacto son la misma semana.
 * Lunes ISO. PURA.
 */
export function bloqueAnteriorDe(
  semanas: readonly SemanaDelPlanParaDuplicar[],
  targetWeekStart: string,
): { base: string; impacto: string } | null {
  const justoAntes = semanas.filter((s) => s.week_start < targetWeekStart).sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
  if (!justoAntes?.deload) return null;
  const antes = semanas.filter((s) => s.week_start < targetWeekStart && !s.deload).sort((a, b) => a.week_start.localeCompare(b.week_start));
  const ultima = antes[antes.length - 1];
  if (!ultima) return null;
  const delBloque = antes.filter((s) => s.mesocycle_id === ultima.mesocycle_id);
  const entrada = [...delBloque].reverse().find((s) => s.entrada === true);
  const ciclo = entrada ? delBloque.filter((s) => s.week_start >= entrada.week_start) : delBloque;
  const base = ciclo[0]!;
  const impacto = [...ciclo].reverse().find((s) => s.impacto === true) ?? ultima;
  return impacto.week_start > base.week_start ? { base: base.week_start, impacto: impacto.week_start } : null;
}
