/**
 * assign-catalog-workouts.ts — CAPA 3 en PRODUCCIÓN: por cada sesión de la foto
 * (microcycle_zone_distribution) resuelve un entreno REAL del catálogo o, si no
 * hay para la coordenada, GENERA uno adaptando la zona adyacente
 * (resolveOrGenerate), y crea las `workout_assignments` con su carga por sesión.
 *
 * Antes esto vivía SOLO en scripts/eval (medía D4 contra una capa que ningún
 * coach recibía). Aquí es el flujo real: fillFotoGridCore lo llama tras sembrar
 * la rejilla, de modo que un plan de producción trae entrenos enlazados.
 *
 * Carga por sesión = `target_tss` del microciclo repartido PONDERADO por
 * duración×IF² —IF³ en natación— (una salida larga pesa más que un opener); progresa por semana y
 * descarga en REC. Los GENERADOS llevan nota honesta en `custom_description`
 * ("⚙ adaptado… pendiente de validación") — semilla de la cola de validación
 * del coach (docs/specs/planificacion-3-capas). No-fatal por contrato del caller.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * P0 — QUÉ SE BORRA Y QUÉ NO (antes: pérdida de trabajo del coach y de la IA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Hasta este fix la idempotencia se conseguía con un
 * `DELETE … WHERE microcycle_id IN (TODOS los del plan) AND status='planned'`
 * — es decir, el plan ENTERO en CADA pasada, sin mirar de quién era cada fila.
 * Como TODO lo que se planifica nace con `status='planned'`, ese borrado se
 * llevaba por delante las propuestas de IA aceptadas
 * (app/(app)/periodization/proposals-actions.ts), los entrenos y sesiones asignados a
 * mano (app/(app)/periodization/actions.ts · assignWorkout/assignSession), la
 * fuerza (assign-strength-sessions.ts), las semanas duplicadas
 * (duplicate-week.ts) y la cola "Por validar" ya revisada. Y no lo disparaba
 * solo "Regenerar": también guardar un dial, un modo de bloque o un objetivo
 * de periodo.
 *
 * Ahora el borrado tiene DOS límites, ambos verificables:
 *
 *  1. ALCANCE — solo los microciclos que ESTA ejecución regenera
 *     (`options.microcycleIds`; sin él, todo el plan, como antes).
 *     `fillFotoGridCore` le pasa los microciclos que acaba de rellenar, así que
 *     "Rellenar" (fill-empty) ya no puede tocar una semana que no tocó.
 *
 *  2. PROPIEDAD — solo las filas que el motor puede DEMOSTRAR que sembró él
 *     (`isEngineSeededAssignment`, abajo, con el inventario de columnas y sus
 *     límites). Todo lo demás sobrevive; y para no duplicar encima de lo que
 *     sobrevive, las filas nuevas se saltan los huecos
 *     (microciclo, fecha, workout) ya ocupados.
 *
 * El criterio lo copia de su hermana `assign-strength-sessions.ts` (§
 * "Idempotente SIN borrar nada ajeno"), que ya lo hacía bien a propósito.
 *
 * Obj6 completo: además del texto, cada fila GENERADA escribe
 * `generated_status: 'pending'` (columna nueva, supabase/migrations/
 * 20260718090000_workout_assignments_generated_status.sql) — DEFENSIVO: si esa
 * migración no se ha aplicado todavía (42703), el INSERT reintenta sin el
 * campo (`toInsertRow`, más abajo). La generación de un plan NUNCA debe
 * romperse por esta columna nueva.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * GUARDA DEL PASADO (J8 · invariante F3) — el motor no reescribe lo vivido
 * ─────────────────────────────────────────────────────────────────────────────
 * Cazado POR PANTALLA (2026-08-22): «Regenerar» reescribió las 24 semanas
 * VIVIDAS de un plan enteramente en el pasado (IM ancla batería, feb→jul). El
 * criterio de PROPIEDAD de arriba no protege de esto a propósito: una fila
 * sembrada por el motor en febrero sigue siendo del motor en agosto, así que
 * el borrado se la llevaba — y con ella el histórico real del atleta, justo lo
 * que la progresión adaptativa necesita. `status` responde «¿lo hizo?»;
 * `week_start` responde «¿pasó?» — son preguntas distintas y hacían falta las
 * dos (mismo hallazgo que la guarda del duplicado, actions.ts ·
 * duplicateMicrocycleAssignments, commit a973788).
 *
 * La guarda, SIN opt-out (fuente única: plan-temporal-state.ts):
 *   · semana VIVIDA (`isWeekLived`) → fuera del alcance SIEMPRE, aunque venga
 *     en `options.microcycleIds`. Ni se borra, ni se crea, ni se cuenta.
 *   · semana EN CURSO → los días ya vividos (`isDateLived`: ayer historia,
 *     HOY todavía plan) ni se borran —aunque sigan `planned`: el atleta pudo
 *     entrenar sin registrar— ni reciben filas nuevas.
 * Lo excluido se CUENTA (`semanasVividasExcluidas` / `diasVividosExcluidos`,
 * ver AssignResult) para que el toast pueda decirlo. `options.today` inyecta
 * el reloj SOLO para tests; en producción vale `todayIso()`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SEMANAS DEL ENTRENADOR — el motor no se suma encima de lo suyo
 * ─────────────────────────────────────────────────────────────────────────────
 * El criterio de PROPIEDAD de arriba protege las FILAS del entrenador, pero no
 * bastaba: el motor no las CONTABA y, en una semana que él había llenado a
 * mano, añadía su semana entera alrededor (6 entrenos suyos → 15 filas, medido
 * en foto-fill-semanas-del-entrenador.test.ts). Ahora, justo después de la
 * guarda del pasado, toda semana con algún entreno suyo (`is_manual_override`,
 * salvo la fuerza que siembra el propio motor — semanas-del-entrenador.ts) sale
 * del alcance ENTERA y se cuenta en `semanasDelEntrenadorExcluidas`. Sin
 * opt-out y sin depender del caller, igual que la guarda del pasado.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA ESCALERA DE PROGRESIÓN, Y POR QUÉ NO SE PERSISTE
 * ─────────────────────────────────────────────────────────────────────────────
 * El entrenador sube UN PELDAÑO POR SEMANA dentro de una familia y BAJA en la
 * semana de descarga (R1-R5, docs/specs/importacion-historico-coach/
 * progresiones.md). Hasta este fix el sembrado ni siquiera PEDÍA los datos:
 * `loadCatalogIndex` no traía `variation_index` ni `family_id`, así que la
 * elección se reducía a `pickRotating` (`seed % n` ordenando por `workoutId`),
 * un paseo cíclico que volvía al peldaño 1 cada n semanas y no bajaba nunca en
 * la descarga. Ahora el índice trae ambos y la escalera da el paso de verdad.
 *
 * Y desde D4.3 el paso ya NO es "+1 de índice": lo decide
 * `selectRungByHardness` (select-rung-by-hardness.ts) por OBJETIVO DE DUREZA
 * (`workouts.hardness`, medida y persistida). El índice mentía porque no todos
 * los peldaños cuestan igual: en carrera Z3 (bl.8) del peldaño 3 al 4 hay +0,03
 * de dureza y del 7 al 8 hay +0,32, y el motor los trataba igual — por eso este
 * mismo plan real se pasaba 38 semanas entre los peldaños 1 y 4 (recorrido
 * entregado 0,064 de los 0,958 que la celda ofrece). El paso por índice sigue
 * existiendo (`stepLadderByIndex`, select-rung-by-hardness.ts) como red de
 * seguridad para las celdas sin dureza medible o planas. El razonamiento completo de por
 * qué nada de esto pasa por `selectPeldano` sigue abajo, intacto.
 *
 * El cursor de la escalera es de la PASADA, no de la BD. `athlete_family_
 * progress` NO se escribe desde aquí, a propósito:
 *
 *   1. IDEMPOTENCIA. Este módulo borra y recrea sus propias filas en cada
 *      pasada, y su contrato es que "regenerar media periodización dé
 *      exactamente los mismos entrenos que regenerarla entera". Si además
 *      escribiera el progreso, cada regeneración arrancaría donde la dejó la
 *      anterior: el MISMO plan daría entrenos distintos en la segunda pasada.
 *   2. SEMÁNTICA. `athlete_family_progress.current_level` significa "el peldaño
 *      que el atleta ha ALCANZADO" (tiene `inferred`, `last_assigned_at`,
 *      `last_microcycle_id`) y lo lee la ruta de IA como verdad de primer nivel
 *      (`resolveCurrentPeldano`). Aquí se planifica el FUTURO: sembrar hoy la
 *      semana 28 dejaría al atleta "en el peldaño 10" el primer día.
 *   3. NO HACE FALTA. El peldaño de una semana es función de las anteriores DEL
 *      MISMO PLAN, que están en `workout_assignments`: es recomputable, no un
 *      dato nuevo.
 * Por el mismo motivo tampoco se LEE: un plan nuevo es un mesociclo nuevo y la
 * escalera empieza abajo (mediana del histórico: 21 días / 3-5 peldaños — la
 * escalera ES el mesociclo, R5). Que un plan CONTINÚE la escalera real del
 * atleta es una decisión del coach, no algo que colar en silencio.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * NIVEL POR DISCIPLINA (no la media)
 * ─────────────────────────────────────────────────────────────────────────────
 * `fillFotoGridCore` ya resuelve el nivel REAL de cada disciplina
 * (`resolveDisciplineLevels`) y antes lo tiraba: esta función lo volvía a leer y
 * hacía la MEDIA REDONDEADA, así que un atleta N9 en nado y N3 en carrera
 * recibía N6 en las dos. Ahora llega por `options.levelByDiscipline` y cada
 * sesión resuelve su entreno con el nivel de SU disciplina; el representativo
 * queda solo para lo que es de la semana entera (el reparto por días) y como
 * fallback de una disciplina sin nivel declarado.
 *
 * Sin `server-only`: SupabaseLike para SSR (acción) y service-role (harness).
 */

import { deriveSessionObjective, type BaseFunction } from "./session-objective";
import {
  resolveOrGenerateAsync,
  zoneNum,
  type CatalogBlockRow,
  type GeneratedSession,
  type GenerateOnMissHook,
} from "./resolve-catalog-workout";
import { diasDelAtleta } from "./horas-del-bloque";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import {
  buildGeneratedSessionNote,
  GENERATED_NEW_MARKER,
} from "./generated-session-note";
import { PATH_B_MAX_GENERATED_SESSIONS, PATH_B_MIN_ZONE } from "./path-b-config";
import { ZONE_IF } from "./target-tss";
import { exponenteDelIf } from "@/lib/planning/doctrina-carga";
import { formatShortDate, shiftIso, todayIso } from "./utils";
import { isDateLived, isWeekLived } from "./plan-temporal-state";
import { cargarReservasDeCarrera } from "./reserva-dia-de-carrera";
import {
  cabeEnDiaDeTransicionSuave,
  esActivacionDeVispera,
  TRANSICION_ZONA_MAX,
  VISPERA_ACTIVACION_TOPE_MIN,
} from "./doctrina-dia-de-carrera";
import { planPhaseFromTrainingPhaseCode } from "./discipline-volume";
import { isDeloadMicrocycleType } from "./microcycle-type-factors";
import { resolveDeloadByMicrocycle } from "./deload-by-microcycle";
import { buildWeekSchedule, type ZoneCount } from "./build-week-schedule";
import { LEVEL_GAP_MIN, type LevelGapCoord } from "./plan-warnings";
import {
  countPlacementBreaches,
  isHardZone,
  DEFAULT_MAX_SESSIONS_PER_DAY,
  type PlacedSession,
  type PlacementBreaches,
  type ScheduledDay,
} from "./session-scheduler";
import type { LongSessionTarget } from "./seed-plan-volume-core";
import { toPinnedDays, type DayPreferenceRow } from "./day-preferences";
import { isMissingColumnError } from "./validation-queue";
import { cargarSemanasDelEntrenador } from "./semanas-del-entrenador";
import { descontarSesionesExistentes, diasOcupados } from "./completar-semana";
import { dayOffsetInWeek } from "./duplicate-week";
import { selectRungBySemantics, type RungPolicy } from "./select-rung-by-semantics";
import { parseProgressionSemantics } from "./progression-semantics";
import { esZonaSinEscaleraPorDiseno } from "./trayectoria-escalera";
import { repartirPresupuestoDeLaSemana, type SesionAlPresupuesto } from "./duracion-al-presupuesto";
import type { EngineConstraints, RestrictionDiscipline } from "@/lib/athletes/injuries";
import { bloqueNDeLosNiveles, nDelBloque, posicionEnElNivel } from "@/lib/library/segundo-bloque";
import { leerMiniSemanasDelPlan } from "./mini-semana-queries";
import { resumenDeLaMiniSemana, type SesionTipo } from "./mini-semana";
import { duracionesDeLaMiniSemana } from "./motor-de-la-mini-semana";
import { leerFactoresDeDescarga } from "./factor-de-descarga-queries";
import { factorDeDescarga } from "./factor-de-descarga";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Marcador de texto que este módulo escribe en `custom_description` de las
 * filas GENERADAS (zona adyacente adaptada). Duplicado a propósito del
 * privado de `validation-queue.ts`: aquí es el ÚNICO texto que el motor firma,
 * y por tanto parte del criterio de propiedad de abajo.
 */
export const GENERATED_MARKER = "⚙ GENERADO:";

/**
 * PATH B — marcador de las asignaciones cuya sesión se GENERÓ on-demand porque
 * el catálogo no tenía NADA en esa (disciplina, zona). Vive en
 * `generated-session-note.ts` (junto al texto que firma) y se reexporta aquí
 * porque es parte del criterio de propiedad de `isEngineSeededAssignment`:
 * es la ÚNICA señal que separa una fila del MOTOR sin `workout_id` de una fila
 * del COACH sin `workout_id`. Empieza por `GENERATED_MARKER`, así que todo lo
 * que ya reconocía lo generado (la cola "Por validar" y su fallback de texto)
 * reconoce esto también, sin tocar nada.
 */
export { GENERATED_NEW_MARKER };

/**
 * Marcador de texto para filas AJUSTADAS por un `tope_zona` de la ficha del
 * atleta (F1 · lesión — ver injuries.ts). DISTINTO de `GENERATED_MARKER` a
 * propósito: aquí el contenido SÍ es el dedicado del catálogo para la zona
 * entregada (no una adaptación por hueco de catálogo) — lo que cambió fue la
 * ZONA pedida, recortada por la lesión, no la disponibilidad de contenido.
 * Mismo criterio de propiedad que `GENERATED_MARKER`: `isEngineSeededAssignment`
 * (abajo) reconoce ambos prefijos como "esta fila es del motor".
 */
export const RESTRICTION_ADAPTED_MARKER = "⚙ AJUSTADO (ficha del atleta):";

/**
 * Lo mínimo que hay que leer de una `workout_assignments` para saber DE QUIÉN
 * es. Los campos opcionales son los que un despliegue viejo puede no servir
 * (`generated_status` antes de su migración) — `undefined` = "sin información",
 * nunca "no".
 */
export interface AssignmentOwnershipFields {
  workout_id: number | null;
  session_id?: string | null;
  scheduled_time?: string | null;
  custom_description: string | null;
  /** `numeric(6,1)`: PostgREST puede servirlo como number o como string. */
  planned_tss?: number | string | null;
  generated_status?: string | null;
  override_warmup_session_id?: string | null;
  override_cooldown_session_id?: string | null;
  /**
   * Migración 20260810142526_workout_assignments_manual_override.sql. `true`
   * = autoría/aceptación directa del coach, señal PRIMARIA de
   * `isEngineSeededAssignment` (más abajo). `undefined` = columna no leída
   * (SELECT contra una BD donde la migración aún no se aplicó) — se trata
   * como "sin información", nunca como protección ni como su ausencia.
   */
  is_manual_override?: boolean | null;
}

/**
 * ¿Esta asignación la sembró EL MOTOR (y por tanto puede regenerarla), o la
 * puso una persona (o la aceptó)?
 *
 * ── REGLA NO NEGOCIABLE: EL RIESGO ES ASIMÉTRICO ─────────────────────────────
 * Ante cualquier ambigüedad, la fila se lee PROTEGIDA. Que el motor no
 * regenere algo regenerable es una molestia; que borre algo que el coach
 * movió, aceptó, duplicó o clonó DESTRUYE su trabajo. Cada condición de abajo
 * está en OR (cualquiera que dispare protege) — nunca en AND — a propósito:
 * añadir una señal más solo puede AUMENTAR la protección, jamás reducirla.
 *
 * ── SEÑAL PRIMARIA: `is_manual_override` ─────────────────────────────────────
 * Columna (migración 20260810142526_workout_assignments_manual_override.sql),
 * mismo patrón que sus tres hermanas de la familia "foto"
 * (`microcycle_zone_targets`, `microcycle_plan_volume`,
 * `microcycle_zone_distribution`). Cada escritor de `workout_assignments` la
 * marca explícitamente:
 *   `true`  — assignWorkout / assignSession / moveAssignment (actions.ts),
 *             acceptAsCustom (chat/proposals-actions.ts),
 *             assignStrengthSessions, buildDuplicatedAssignmentRows
 *             (duplicate-week.ts), buildClonedAssignmentRows
 *             (clone-periodization.ts), y el RPC orchestrate_micro_commit
 *             (propuesta de IA que el coach ACEPTÓ — supabase/migrations/
 *             20260810110100_patch_micro_commit_manual_override.sql).
 *   `false` — SOLO el motor (assignCatalogWorkouts, más abajo).
 * Si viene `true`, esta función devuelve `false` de inmediato: fin de la
 * historia, ninguna otra columna importa. Si viene `undefined` (SELECT contra
 * una BD donde esa migración aún no se aplicó — mismo patrón defensivo
 * 42703/PGRST204 que ya usaba `generated_status`, ver `loadPlannedAssignments`
 * más abajo) o `false`, el predicado cae a las condiciones HEREDADAS de abajo.
 *
 * ── CONDICIONES HEREDADAS (inventario verificado contra los escritores
 *    reales, no supuesto) ────────────────────────────────────────────────────
 * El motor escribe SIEMPRE, y solo, este shape:
 *   `{microcycle_id, workout_id≠null, scheduled_date, status:'planned',
 *     planned_tss, planned_duration_s, custom_description: null|'⚙ GENERADO:…',
 *     generated_status: null|'pending', is_manual_override: false}`
 * y NUNCA toca `scheduled_time`, `session_id` ni los `override_*`.
 *
 *  - `workout_id == null`   → fuerza (assign-strength-sessions.ts), texto libre
 *                             del coach (assignWorkout) o propuesta de IA
 *                             aceptada como custom
 *                             (chat/proposals-actions.ts · acceptAsCustom).
 *  - `session_id != null`   → sesión de biblioteca (assignSession, y el
 *                             copiloto que asigna una pieza).
 *  - `scheduled_time != null` → alguien le puso hora; el motor no pone ninguna.
 *  - `override_*  != null`  → alguien le cambió el calentamiento/vuelta a la
 *                             calma (effective-segments).
 *  - `custom_description` con texto que NO es el marcador del motor → lo
 *                             escribió una persona o la IA.
 *  - `generated_status` 'accepted'/'rejected' → el coach YA pasó por la cola
 *                             "Por validar" y decidió (actions.ts ·
 *                             acceptGeneratedAssignment). 'pending' y null
 *                             siguen siendo del motor.
 *  - `planned_tss == null`  → ver el § siguiente: ya no hace falta, pero se
 *                             CONSERVA a propósito.
 *
 * ── POR QUÉ SE CONSERVA `planned_tss == null` (ya no hace falta, pero no
 *    estorba) ─────────────────────────────────────────────────────────────
 * Antes de `is_manual_override` esta era la ÚNICA señal que separaba una fila
 * sembrada por el motor de un entreno de catálogo asignado A MANO
 * (`assignWorkout` insertaba EXACTAMENTE `{microcycle_id, scheduled_date,
 * workout_id}` — byte a byte lo mismo que el motor salvo la carga por sesión,
 * que el coach nunca escribía) — y el único motivo por el que las semanas
 * duplicadas sobrevivían, porque entonces `buildDuplicatedAssignmentRows`
 * tampoco copiaba `planned_tss`. **YA NO**: desde 2026-08-20 el duplicado SÍ
 * copia `planned_tss`/`planned_duration_s` (son prescripción, no ejecución —
 * ver el docblock de `CopyableAssignmentFields` en duplicate-week.ts), así que
 * hoy lo ÚNICO que protege una semana duplicada es su `is_manual_override=true`.
 * Ahora TODOS esos escritores marcan
 * `is_manual_override=true` explícitamente, así que esta condición ya no
 * debería hacer falta para ningún caso real. Se conserva de todos modos como
 * red de seguridad adicional (regla no negociable de arriba: una condición
 * extra en OR solo puede AÑADIR protección, nunca quitarla — de más
 * protegido no se rompe nada). Si algún escritor futuro olvidara marcar
 * `is_manual_override`, una fila sin carga (`planned_tss == null`) queda
 * protegida igual que antes de esta migración.
 *
 * ── LÍMITE HISTÓRICO, YA CERRADO (abierto 24 jul, cerrado 10 ago 2026) ──────
 * Hasta la migración de `is_manual_override`, esta función no tenía forma de
 * distinguir dos casos que hoy sí distingue:
 *   a) una fila arrastrada con drag&drop (`moveAssignment`, actions.ts) —
 *      antes solo hacía UPDATE de `scheduled_date`/`microcycle_id`, así que
 *      una fila del motor movida a otro día seguía siendo indistinguible de
 *      una sin mover. Documentado como test "LÍMITE CONOCIDO" en
 *      assign-catalog-workouts.test.ts — ese test ahora afirma la conducta
 *      NUEVA (protegida).
 *   b) una fila de `orchestrate_micro_commit` (propuesta de IA que el coach
 *      ACEPTÓ) — la RPC escribía `workout_id + planned_tss` sin ninguna otra
 *      marca, indistinguible del motor byte a byte. Parcheada en
 *      supabase/migrations/20260810110100_patch_micro_commit_manual_override.sql.
 * Ambos casos marcan `is_manual_override=true` desde ahora y quedan
 * protegidos por la señal primaria de arriba.
 */
export function isEngineSeededAssignment(a: AssignmentOwnershipFields): boolean {
  if (a.is_manual_override) return false;
  // PATH B: la ÚNICA fila del motor sin `workout_id`. La excepción es
  // deliberadamente ESTRECHA —requiere la firma exacta que solo escribe este
  // módulo Y que nadie la haya marcado como trabajo del coach— porque
  // `workout_id == null` protege hoy la fuerza, el texto libre del coach y las
  // propuestas aceptadas como custom, y ninguna de las tres lleva ese texto.
  // Sin esta excepción, cada regeneración dejaría atrás la sesión generada de
  // la pasada anterior y las iría acumulando: el motor no sabría que es suya.
  if (a.workout_id == null && !isEngineGeneratedNewAssignment(a)) return false;
  if (a.session_id != null) return false;
  if (a.scheduled_time != null) return false;
  if (a.override_warmup_session_id != null) return false;
  if (a.override_cooldown_session_id != null) return false;
  // Amplía el set de prefijos "del motor" (nunca lo estrecha — regla no
  // negociable de arriba): RESTRICTION_ADAPTED_MARKER es tan del motor como
  // GENERATED_MARKER, solo que por un tope de zona de la ficha en vez de un
  // hueco de catálogo. Sin este reconocimiento, la SIGUIENTE regeneración
  // trataría estas filas como trabajo del coach y dejaría de poder
  // recalcularlas cuando la lesión cambie.
  if (
    a.custom_description != null &&
    !a.custom_description.startsWith(GENERATED_MARKER) &&
    !a.custom_description.startsWith(RESTRICTION_ADAPTED_MARKER)
  )
    return false;
  if (a.generated_status != null && a.generated_status !== "pending") return false;
  if (a.planned_tss == null) return false;
  return true;
}

/**
 * PATH B — ¿es esta fila SIN `workout_id` una sesión GENERADA on-demand por el
 * motor? Su firma es el texto `GENERATED_NEW_MARKER`, que solo escribe
 * `assignCatalogWorkouts`, MÁS la ausencia de la marca de trabajo del coach.
 * Es la única grieta que `isEngineSeededAssignment` abre en la regla
 * "`workout_id == null` ⇒ protegida", y se mantiene lo más estrecha posible: la
 * fuerza, el texto libre del coach y `acceptAsCustom` también van sin
 * `workout_id`, pero las tres marcan `is_manual_override: true` y ninguna
 * escribe este texto.
 */
export function isEngineGeneratedNewAssignment(a: AssignmentOwnershipFields): boolean {
  return (
    a.is_manual_override !== true &&
    typeof a.custom_description === "string" &&
    a.custom_description.startsWith(GENERATED_NEW_MARKER)
  );
}

export type AssignResult =
  | {
      ok: true;
      created: number;
      generated: number;
      unresolved: number;
      /**
       * F1 · LESIÓN: sesiones que NO se han generado porque su disciplina
       * está excluida por una restricción de la ficha (`sin:<disc>`). Hueco
       * DELIBERADO — NUNCA suma a `unresolved` (ese sigue significando "el
       * catálogo no tenía nada", una señal de calidad de catálogo distinta
       * de "el motor decidió no generar esto"). Ver
       * `restrictionContentAdjustedWarning` (plan-warnings.ts).
       */
      restrictedExcludedCount: number;
      /**
       * F1 · LESIÓN: sesiones servidas en una zona MÁS BAJA que la
       * prescrita por un `tope_zona` de la ficha. Contenido REAL del
       * catálogo (marcado con `RESTRICTION_ADAPTED_MARKER`, no
       * `GENERATED_MARKER`: no es un hueco de catálogo) — el coach debe
       * poder verlo y validarlo, por eso entra en la misma cola que
       * `generated` pero se cuenta aparte para no confundir las dos causas.
       */
      restrictedZoneCappedCount: number;
      /**
       * F1 · LESIÓN: sesiones que NI SIQUIERA al tope de zona permitido
       * encontraron contenido del catálogo. Hueco, no inventado — mismo
       * principio que `unresolved` pero con causa distinta (restricción,
       * no catálogo pobre).
       */
      restrictedZoneCapGapCount: number;
      /**
       * PATH B: sesiones GENERADAS on-demand en la zona CORRECTA (en vez de
       * degradadas a la vecina) porque el catálogo no tenía NADA en esa
       * (disciplina, zona). Siempre 0 con el interruptor apagado. NUNCA suma a
       * `generated`: aquel cuenta ADAPTACIONES de zona vecina y este cuenta
       * contenido nuevo — conflarlos volvería a mentir sobre cuál es el
       * problema del catálogo, que es justo lo que el resto de contadores de
       * esta lista evita.
       */
      generatedNew: number;
      schedWarningWeeks: number;
      /**
       * REGLAS DE SEPARACIÓN ROTAS en el reparto FINAL (el que se escribe),
       * agregadas del plan entero — ver `countPlacementBreaches`
       * (session-scheduler.ts). `schedWarningWeeks` cuenta cuántas SEMANAS le
       * costaron al scheduler; esto cuenta qué quedó ROTO de verdad al final,
       * que no es lo mismo: el scheduler podía negarse a colocar una sesión y
       * la capa de abajo colocarla igual, y el coach solo veía lo primero.
       */
      placementBreaches: PlacementBreaches;
      /** Filas del motor borradas para regenerarlas (0 = no había nada suyo). */
      deleted: number;
      /**
       * Asignaciones PLANIFICADAS del alcance que NO se tocaron: por no ser
       * del motor (trabajo del coach / de la IA — la métrica del P0: antes,
       * todas estas se perdían en cada pasada) o, desde la GUARDA DEL PASADO,
       * por caer en un día ya vivido de la semana en curso (historia).
       */
      preserved: number;
      /**
       * Filas nuevas que NO se insertaron porque su hueco (microciclo, fecha,
       * workout) ya estaba ocupado por una asignación preservada — el
       * anti-duplicado que sostiene la idempotencia.
       */
      skippedOccupied: number;
      /**
       * GUARDA DEL PASADO (§ de la cabecera): semanas del alcance PEDIDO que
       * quedaron fuera por VIVIDAS (`week_start` + 6 días < hoy). 0 = ninguna
       * (plan en curso o futuro). Es el número que el toast debe decir cuando
       * un «Regenerar» cae sobre historia.
       */
      semanasVividasExcluidas: number;
      /**
       * SEMANAS DEL ENTRENADOR (§ de la cabecera, semanas-del-entrenador.ts):
       * semanas del alcance que quedaron FUERA porque ya tenían algún entreno
       * suyo. Ni se borró ni se escribió nada en ellas. Es el «salté N semanas
       * tuyas» del toast.
       */
      semanasDelEntrenadorExcluidas: number;
      /** Los ids de esas semanas, en el orden del plan (para poder nombrarlas). */
      semanasDelEntrenadorIds: string[];
      /**
       * Las semanas que esta pasada SÍ ha podido escribir (alcance pedido −
       * vividas − del entrenador). La fuerza (`assignStrengthSessions`) se
       * acota a esto mismo para no ir por libre sobre el plan entero.
       */
      alcanceEscrito: string[];
      /**
       * GUARDA DEL PASADO: fechas DISTINTAS ya vividas de la semana EN CURSO
       * en las que esta pasada ni borró filas del motor ni escribió nuevas
       * (ayer historia, hoy plan). 0 = la semana en curso empezaba hoy o no
       * estaba en el alcance.
       */
      diasVividosExcluidos: number;
      /**
       * Semana de RESISTENCIA ya colocada en dias, por microciclo — el mismo
       * `buildWeekSchedule` que se usa aqui dentro, expuesto para que
       * `assignStrengthSessions` (fase 2b) coloque la fuerza esquivando los
       * dias duros REALES en vez de recalcular el reparto por su cuenta y
       * arriesgarse a que los dos no coincidan. Aditivo: nadie mas lo lee.
       */
      weekSchedules: Array<{ microcycle_id: string; days: ScheduledDay[] }>;
      /**
       * J1 · DÍA DE CARRERA RESERVADO (`reserva-dia-de-carrera.ts`). El
       * RASTRO del caso bueno es el hueco mismo (el evento ya se pinta en la
       * foto y su día sale sin entreno — no hace falta banner); lo que sí
       * viaja es lo accionable:
       *  · `semanasConDiaReservado` — semanas del alcance con algún día de
       *    evento quitado de los asignables (telemetría del fix).
       *  · `avisosVisperaIntermedia` — frases hechas: la víspera de un evento
       *    B/C llevó algo duro/largo. NO se bloquea (un B se corre a menudo
       *    como entreno) — se cuenta para que el coach decida. Hoy viven en
       *    el resultado (telemetría); cablearlas a `plan_warnings` es del
       *    llamador y queda fuera de este cierre.
       */
      reservaDeCarrera: {
        semanasConDiaReservado: number;
        avisosVisperaIntermedia: string[];
        /**
         * Días de transición «baja volumen e intensidad» en los que, aun así,
         * cayó algo por encima de Z2 (solo pasa si la semana no tenía otro
         * día donde ponerlo). Frases hechas, como las de la víspera.
         */
        avisosTransicionSuave: string[];
      };
      /**
       * F6 · MINI SEMANA (docs/specs/mini-semana-mesociclo/propuesta.md §5.1):
       * semanas del alcance cuyo bloque tiene mini semana PROPIA (van con pines
       * exactos, objetivo por tipo/carácter y duraciones de `repartirLasHoras`);
       * de ellas, las que entrenan más días de los que la doctrina deja sin
       * marcar (decisión 12: se respetan y se marcan), y las que se pasan de
       * las horas del mapa sin poder ceder más (`excesoS` > 0, §5.8).
       * Ausente = ninguna semana del alcance tenía mini semana.
       */
      miniSemana?: { semanas: number; semanasConDiasDeMas: number; semanasQueSePasanDelMapa: number };
      /**
       * BRECHA DE NIVEL, agregada por (disciplina, zona, nivel entregado): las
       * coordenadas del ALCANCE cuya biblioteca no tenía el nivel del atleta y
       * que `resolveCatalogWorkout` sirvió con otro (sus dos últimos tiers no
       * filtran por nivel — ver el § de plan-warnings.ts). El fallback es
       * CORRECTO y no se toca; lo que faltaba era la señal. `fillFotoGridCore`
       * la convierte en el aviso `brecha_nivel`. Vacío = todo clavado.
       */
      levelGaps: LevelGapCoord[];
      /**
       * Sesiones de semana de TRABAJO (CARGA/IMPACTO, no descarga) servidas por
       * un bloque SIN escalera utilizable (`collectFamilyRungs` ≤1: sin
       * familia, o familia de una única variación) — no pueden subir de
       * peldaño semana a semana. Ver `noLadderBlockWarning` (plan-warnings.ts).
       *
       * SOLO zonas que deberían tener escalera (Z3+). Las de Z1/Z2 van en
       * `noLadderByDesignCount`.
       */
      noLadderCount: number;
      /**
       * Lo mismo pero en Z1/Z2 (`ZONAS_SIN_ESCALERA_POR_DISENO`): rodajes, que
       * NO llevan escalera de catálogo POR DISEÑO. No es una carencia y nunca
       * levanta la alarma; se cuenta para poder nombrarlas en el aviso como el
       * contexto que son.
       */
      noLadderByDesignCount: number;
      /**
       * Sesiones que tuvieron que REPETIR un entreno ya usado esa MISMA
       * semana porque la exclusión (P0 "dos días el mismo entreno",
       * resolve-catalog-workout.ts) agotó todos los tiers, incluida la
       * degradación a zona vecina. Mejor repetir un entreno real que dejar un
       * hueco; este contador es lo que lo hace visible al coach.
       */
      repeatedCount: number;
      /**
       * LA ESCALERA POR DUREZA, en números (ver `selectRungByHardness`). Nunca
       * falla en silencio: si el catálogo no puede entregar la dureza que el
       * plan pide, se ve aquí en vez de quedarse dentro del bucle.
       *
       *  · `byHardness`  sesiones cuyo peldaño lo eligió la DUREZA medida.
       *  · `byIndex`     sesiones que cayeron al paso por índice (celda con
       *                  menos de 3 peldaños medidos, o plana).
       *  · `offTarget`   de las de dureza, cuántas se desviaron del objetivo
       *                  MÁS DE UN PASO semanal (la celda no tiene el peldaño
       *                  que tocaba).
       *  · `stalled`     semanas en las que la dureza NO se movió en la
       *                  dirección pedida (no subió en carga / no bajó en
       *                  descarga) aun habiendo dureza medida.
       *
       * Y desde que el motor LEE LA SEMÁNTICA del catálogo
       * (`workout_blocks.progression_semantics`), el desglose por POLÍTICA — sin
       * él, en los logs no se distingue "el motor rampó una rampa" de "el motor
       * rampó una rotación", que es exactamente el fallo que la semántica cierra:
       *
       *  · `byPolicy.rampa`      celdas `hacia_continuo` + volumen constante:
       *                          rampa por dureza (el comportamiento de siempre).
       *  · `byPolicy.rotacion`   celdas `rotacion`: se rotó forma por variedad,
       *                          sin escalar dureza.
       *  · `byPolicy.creciente`  celdas `volumen_zona: 'creciente'`: mandó el
       *                          índice, porque ahí el índice ES el volumen.
       *  · `byPolicy.fallback`   sin semántica utilizable (ausente, ilegible o
       *                          confianza baja) → rampa, como antes.
       *  · `rotationRepeats`     de las de rotación, cuántas tuvieron que repetir
       *                          una forma aún dentro de la ventana de
       *                          anti-repetición: la celda no tiene repertorio
       *                          para un ciclo completo.
       */
      hardnessLadder: {
        byHardness: number;
        byIndex: number;
        offTarget: number;
        stalled: number;
        byPolicy: Record<RungPolicy, number>;
        rotationRepeats: number;
      };
    }
  | { ok: false; error: string };

/**
 * IF representativo para PONDERAR el peso de una sesión en el reparto del TSS
 * semanal (`sessWeight`). La tabla es la FUENTE ÚNICA `ZONE_IF` de
 * target-tss.ts (Coggan); aquí solo vive la política de fallback de ESTE
 * consumidor, que se preserva tal cual era:
 *
 *  · `zoneCode === null` → Z2 (0.7): una celda sin zona se trata como
 *    endurance, el centro de gravedad del catálogo.
 *  · zona desconocida → 0.7 EN SILENCIO (el mismo número, pero por el `?? 0.7`
 *    final). Deliberado en cuanto a que la sesión debe pesar ALGO — si pesara
 *    0 desaparecería del reparto de TSS —, PERO ojo: si mañana entra una zona
 *    nueva al catálogo sin añadirla a ZONE_IF, sus sesiones pesarán como Z2
 *    sin que nadie lo vea. Su hermana `computeZoneWeightedTss` (target-tss.ts)
 *    eligió lo contrario: excluir la zona ilegible y renormalizar. Las dos
 *    políticas están pinneadas por test; si quieres cambiar esta, cambia el
 *    test a la vez.
 *
 * Exportada solo para poder pinnearla por test (assign-catalog-workouts.test.ts).
 */
export function zoneIfForSessionWeight(zoneCode: string | null): number {
  return ZONE_IF[zoneCode ?? "Z2"] ?? 0.7;
}

/** Ajustes del reparto de días. Ausentes = los mismos que usa `scheduleWeek`. */
export interface AssignDaysOptions {
  /** Tope de sesiones por día. Por defecto 2 (el de `scheduleWeek`). */
  maxSessionsPerDay?: number;
  /**
   * Días permitidos por sesión, alineado 1:1 con `sessions` (los días de
   * piscina de la ficha para natación). `null`/ausente = cualquier día
   * disponible.
   */
  allowedDaysBySession?: ReadonlyArray<readonly number[] | null | undefined>;
  /**
   * J1 · VÍSPERA DEL EVENTO OBJETIVO BLINDADA: el desborde tampoco puede
   * mandar ahí nada que no sea la activación (Z1/Z2 no larga), ni apilar por
   * encima de una sesión en ese día. Mismo contrato que
   * `ScheduleConstraints.shieldedDays` — sin él, el scheduler blindaba y el
   * desborde deshacía el blindaje en silencio, el patrón exacto que
   * `countPlacementBreaches` existe para no repetir.
   */
  shieldedDays?: readonly number[];
  /**
   * Días de TRANSICIÓN SUAVE (nada por encima de Z2): el desborde tampoco
   * manda ahí una sesión más intensa salvo que no quede ningún otro día —
   * mismo contrato que `ScheduleConstraints.softDays` y que la víspera
   * («una fila necesita fecha»); ese caso se AVISA aguas arriba.
   */
  softDays?: readonly number[];
}

/**
 * Reparte los DÍAS que el scheduler (`buildWeekSchedule`) asignó a cada sesión
 * de la semana, en el MISMO orden en que se crean las asignaciones. Consume por
 * (disciplina|zona). Puro y determinista — es la lógica donde vivía el P0 it11.
 * Devuelve un día (1..7) por cada `session`, alineado 1:1 con la entrada.
 *
 * ── EL DESBORDE, QUE ANTES ROMPÍA TODAS LAS REGLAS EN SILENCIO ──────────────
 * `scheduleWeek` puede NEGARSE a colocar una sesión (una dura sin hueco, una
 * larga que no cabe, un nado sin día de piscina libre): la deja fuera de
 * `days` y lo dice en `warnings`. Esas sesiones llegan aquí sin día.
 *
 * Hasta este fix el desborde era una ROTACIÓN CIEGA
 * (`fallback[fbIdx++ % fallback.length]`) que no miraba NADA: ni cuántas
 * sesiones tenía ya ese día, ni si ya había una dura, ni los días de piscina.
 * Medido sobre las 5 semanas reales del plan en BD: con el atleta de L-V, el
 * scheduler se negaba a colocar 6 sesiones y el calendario acababa con 14
 * violaciones (13 días por encima del tope, 1 con dos duras); con 3 duras que
 * no caben en 2 días, las 3 aterrizaban igualmente y dos de ellas el MISMO
 * día. El comentario original decía "nunca apila" y apilaba.
 *
 * Ahora el desborde elige el MEJOR día legal disponible, en este orden:
 *   1. día por debajo del tope de sesiones;
 *   2. si la sesión es DURA, día que no tenga ya otra dura;
 *   3. día con menos carga;
 *   4. lo más lejos posible de la misma disciplina;
 *   5. día más temprano (desempate determinista).
 * y respeta `allowedDays` (piscina) siempre que la intersección no sea vacía.
 *
 * Sigue SIN dejar ninguna sesión sin día —una fila necesita fecha, y hacerla
 * desaparecer sería una pérdida silenciosa peor que la que se arregla—, así
 * que cuando la semana está genuinamente llena la regla se rompe igual. La
 * diferencia es que ya no pasa desapercibido: `countPlacementBreaches`
 * (session-scheduler.ts) audita el resultado y el coach lo recibe por
 * `plan_warnings` con el día y el motivo.
 */
export function assignDays(
  scheduleDays: Array<{
    day: number;
    sessions: Array<{ discipline: string; zone: string; isLong?: boolean; sesionTipoId?: string }>;
  }>,
  sessions: Array<{ discipline: string; zone: string; isLong?: boolean; sesionTipoId?: string }>,
  availableDays: number[],
  options?: AssignDaysOptions,
): number[] {
  const maxPerDay = Math.max(1, options?.maxSessionsPerDay ?? DEFAULT_MAX_SESSIONS_PER_DAY);
  // J1 · víspera blindada (ver AssignDaysOptions.shieldedDays). Vacío = todo
  // igual que siempre.
  const shieldSet = new Set(options?.shieldedDays ?? []);
  const capForDay = (d: number): number => (shieldSet.has(d) ? 1 : maxPerDay);
  const softSet = new Set(options?.softDays ?? []);
  const queue = new Map<string, number[]>();
  const load = new Map<number, number>();
  const hardDays = new Set<number>();
  const daysByDisc = new Map<string, number[]>();
  // La clave lleva si es LA LARGA (y, con mini semana, QUÉ sesión tipo es):
  // sin eso, una larga y un rodaje de la misma disciplina y zona se cambiaban
  // el día por orden de aparición — la larga fijada el domingo acababa
  // escrita el martes con la duración de la larga, y el rodaje el domingo.
  const keyOf = (s: { discipline: string; zone: string; isLong?: boolean; sesionTipoId?: string }): string =>
    `${s.discipline}|${s.zone}|${s.isLong === true ? "L" : ""}|${s.sesionTipoId ?? ""}`;
  for (const d of scheduleDays) {
    for (const s of d.sessions) {
      const k = keyOf(s);
      const q = queue.get(k);
      if (q) q.push(d.day);
      else queue.set(k, [d.day]);
      load.set(d.day, (load.get(d.day) ?? 0) + 1);
      if (isHardZone(s.zone)) hardDays.add(d.day);
      const dd = daysByDisc.get(s.discipline);
      if (dd) dd.push(d.day);
      else daysByDisc.set(s.discipline, [d.day]);
    }
  }
  const pool =
    availableDays.length > 0 ? [...new Set(availableDays)].sort((a, b) => a - b) : [1];

  const minDistance = (day: number, disc: string): number => {
    const ds = daysByDisc.get(disc);
    if (!ds || ds.length === 0) return 99;
    return Math.min(...ds.map((d) => Math.abs(d - day)));
  };

  const out: number[] = [];
  sessions.forEach((s, i) => {
    const q = queue.get(keyOf(s));
    if (q && q.length > 0) {
      out.push(q.shift()!);
      return;
    }
    // DESBORDE: el scheduler no colocó esta sesión. Elige el mejor día LEGAL
    // en vez de rotar a ciegas (ver el § de arriba).
    const allowed = options?.allowedDaysBySession?.[i];
    const narrowed =
      allowed != null && allowed.length > 0 ? pool.filter((d) => allowed.includes(d)) : pool;
    // Intersección vacía (ningún día de piscina entre los disponibles): mejor
    // el día menos malo de los disponibles que ninguno — se audita después.
    let candidates = narrowed.length > 0 ? narrowed : pool;
    // J1 · víspera blindada: una sesión que NO es la activación (Z3+ o larga)
    // se queda sin ese día también en el desborde. Solo si literalmente no
    // queda ningún otro día se permite caer ahí ("una fila necesita fecha",
    // contrato de arriba) — y entonces el tope de duración de la víspera la
    // recorta aguas abajo.
    if (shieldSet.size > 0 && !esActivacionDeVispera(s.zone, s.isLong === true)) {
      const sinVispera = candidates.filter((d) => !shieldSet.has(d));
      if (sinVispera.length > 0) candidates = sinVispera;
      else {
        const poolSinVispera = pool.filter((d) => !shieldSet.has(d));
        if (poolSinVispera.length > 0) candidates = poolSinVispera;
      }
    }
    // Días de transición suave: igual que la víspera, solo si queda otro.
    if (softSet.size > 0 && !cabeEnDiaDeTransicionSuave(s.zone)) {
      const sinSuaves = candidates.filter((d) => !softSet.has(d));
      if (sinSuaves.length > 0) candidates = sinSuaves;
    }
    const hard = isHardZone(s.zone);
    let best = candidates[0]!;
    let bestKey: [number, number, number, number, number] | null = null;
    for (const d of candidates) {
      const key: [number, number, number, number, number] = [
        (load.get(d) ?? 0) < capForDay(d) ? 0 : 1,
        hard && hardDays.has(d) ? 1 : 0,
        load.get(d) ?? 0,
        -minDistance(d, s.discipline),
        d,
      ];
      if (bestKey === null || lexLessThan(key, bestKey)) {
        bestKey = key;
        best = d;
      }
    }
    out.push(best);
    load.set(best, (load.get(best) ?? 0) + 1);
    if (hard) hardDays.add(best);
    const dd = daysByDisc.get(s.discipline);
    if (dd) dd.push(best);
    else daysByDisc.set(s.discipline, [best]);
  });
  return out;
}

/** Comparación lexicográfica estricta de dos claves de ordenación. */
function lexLessThan(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/**
 * Índice (microciclo|disciplina) → duración objetivo del LARGO (segundos), de
 * los `longSessionTargets` que sembró seedPlanVolumeCore (fuente única:
 * discipline-volume.ts `resolveLongSessionDuration`, escalado a la DISTANCIA
 * del objetivo — no al nivel del catálogo). Puro: aísla el lookup del resto de
 * assignCatalogWorkouts para poder testearlo sin Supabase.
 */
export function buildLongTargetIndex(
  targets: readonly LongSessionTarget[] | undefined,
): Map<string, number> {
  const index = new Map<string, number>();
  for (const t of targets ?? []) {
    index.set(`${t.microcycle_id}|${t.discipline}`, t.duration_s);
  }
  return index;
}

/**
 * OBJETIVO del largo (segundos) para esta ocurrencia. SOLO la sesión LARGA
 * (isLong, marcada por buildWeekSchedule — una por disciplina-larga y semana)
 * tiene target. Ya no es la duración que se escribe tal cual: entra como
 * referencia en el reparto del presupuesto de la semana
 * (`repartirPresupuestoDeLaSemana`, duracion-al-presupuesto.ts), que la ajusta
 * junto con los rodajes para que la semana sume sus horas; sin horas
 * sembradas, se escribe tal cual (como antes). null = sin target:
 * o esta ocurrencia no es la larga, o no había target para (microciclo,
 * disciplina) — p.ej. sin coachId aguas arriba, fillFotoGridCore no siembra
 * horas y longSessionTargets llega vacío; el largo simplemente no escala, no
 * rompe nada. Raíz del veredicto de realismo it13 (largo plano al nivel).
 */
export function resolveLongDurationOverride(
  isLong: boolean,
  microcycleId: string,
  discipline: string,
  longTargetIndex: ReadonlyMap<string, number>,
): number | null {
  if (!isLong) return null;
  return longTargetIndex.get(`${microcycleId}|${discipline}`) ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────
// LA ESCALERA (docs/specs/importacion-historico-coach/progresiones.md, R1-R5)
// ─────────────────────────────────────────────────────────────────────────────
//
// El entrenador progresa UN PELDAÑO POR SEMANA dentro de una familia: mantiene
// la zona (R2) y sube la dosis ~+10-20 % (R3); la escalera termina BAJANDO, en
// la semana de descarga (R5). En el catálogo eso está modelado como
// `workouts.variation_index` 1..N dentro de `workout_blocks.family_id`.
//
// ── POR QUÉ ESTO NO PASA POR `selectPeldano` (lib/orchestrator/peldano-selection)
//
// `selectPeldano` es el motor de peldaños de la ruta de IA y su contrato es
// "¿qué peldaño encaja MEJOR con este objetivo de VOLUMEN?": ordena por
// `zone_volume_seconds/meters` (paso 3), usa `variation_index` solo como
// desempate/escalada entre candidatos de volumen equivalente (paso 4) y define
// la DESCARGA como "prefiere el peldaño de MENOS volumen" (`pickDeload`).
//
// Ese contrato no se cumple en este camino, y no por matices: VERIFICADO en BD
// (2026-07) `(family_id, level_id)` ↔ `workout_blocks` es 1:1 (338 bloques con
// familia = 338 pares), y `zone_volume_seconds`, `zone_volume_meters`,
// `target_duration_seconds`, `estimated_tss` y `level_id` son columnas de
// `workout_blocks` — o sea, IDÉNTICAS en los ≤10 peldaños de una escalera POR
// CONSTRUCCIÓN (1.402 pares consecutivos medidos: 0 suben, 0 bajan, 1.402
// iguales). Consecuencias exactas sobre la escalera de una familia:
//   · paso 1 (pool por nivel)  → no-op: el pool YA es un solo bloque, un nivel.
//   · paso 3 (volumen)         → degenerado: todos los peldaños empatan.
//   · paso 5 (descarga)        → degenerado y ADEMÁS erróneo: con los volúmenes
//     empatados `pickDeload` cae a `sorted[0]`, que es el peldaño MÁS BAJO de
//     la escalera — se desploma al 1 en vez de bajar UNO.
//   · paso 2 (continuidad)     → solo puede DESCARTAR el peldaño correcto, y
//     exigiría cargar `workouts.structure` (705 kB de JSON) en cada rellenado.
// Es decir: todo lo que `selectPeldano` discrimina aquí se reduce a
// "`variation_index` ascendente", y la descarga sale mal. Alimentarlo con
// `structure: null` para caer a propósito en su `unparsedFallback` sería peor
// ingeniería (depender de una rama de emergencia con entrada degradada
// adrede), y "arreglar" su descarga tocaría la ruta de IA, que sí opera con
// objetivos de volumen reales.
//
// Por eso aquí NO hay un tercer selector: `resolveOrGenerate` sigue eligiendo
// la COORDENADA (qué familia, con su rotación y su variedad) y lo único que se
// añade es el paso que falta —qué PELDAÑO de esa familia toca esta semana—,
// expresado como las dos funciones puras de abajo. Si el catálogo llega a
// diferenciar el volumen por peldaño, `selectPeldano` pasa a ser reutilizable
// aquí sin cambios de forma.

/**
 * Semanas en las que la escalera BAJA un peldaño (R5). Mismo criterio que
 * `composeMesocycle` (compose-mesocycle.ts, `isDeload`): REC/RECU son descarga
 * real y AJUSTE es la semana recortada del taper. Los tipos desconocidos y el
 * `null` NO son descarga — la derivación del tipo se hace aguas arriba (ver
 * `resolveDeloadByMicrocycle`), aquí solo se clasifica.
 *
 * Delega en `isDeloadMicrocycleType` (microcycle-type-factors.ts, FUENTE
 * ÚNICA de este criterio desde el audit motores-duplicados 2026-08-11) — se
 * conserva este nombre/export porque otros módulos ya lo importan de aquí
 * (p.ej. lib/ai/tools.ts, app/api/ai/generate-week-v2/route.ts).
 */
export function isDeloadWeekType(microcycleType: string | null | undefined): boolean {
  return isDeloadMicrocycleType(microcycleType);
}

/**
 * Todos los peldaños de LA MISMA escalera que `block`: misma familia Y mismo
 * nivel (que en BD es exactamente su bloque — ver el 1:1 de arriba). El filtro
 * por nivel es imprescindible: una familia ata los 10 niveles y cada uno
 * reinicia su `variation_index` en 1, así que sin él los números de peldaño
 * colisionarían entre niveles.
 */
export function collectFamilyRungs(
  index: readonly CatalogBlockRow[],
  block: CatalogBlockRow,
): CatalogBlockRow[] {
  if (block.familyId == null) return [];
  return index.filter(
    (r) => r.familyId === block.familyId && r.levelId === block.levelId && r.variationIndex != null,
  );
}

/**
 * Posición de una semana dentro de su mesociclo, y las SEMANAS DE CARGA DE SU
 * CICLO DE CARGA — el denominador del paso de dureza (`selectRungByHardness`
 * reparte el recorrido de la ventana entre ellas). Puro, y calculado del mismo
 * `deloadByMicro` que ya decide si la escalera sube o baja, así que las dos
 * cosas no pueden divergir.
 *
 * ── POR QUÉ EL CICLO DE CARGA Y NO EL MESOCICLO ENTERO ──────────────────────
 * `mesocycles` en este producto NO es el "mesociclo de 21 días" de la doctrina:
 * es un BLOQUE DE FASE, y en un plan real es larguísimo. Medido en el plan
 * `Ironman Vitoria 2027`: base = 16 semanas (13 de carga, patrón 4+1 ×3),
 * específico = 13 (10 de carga, 3+1 ×3), pico = 6, descarga = 3.
 *
 * Repartir el recorrido de dureza entre 13 semanas hace que el paso salga
 * ridículo (bl.8 en base: 0,12/13 = 0,009 por semana) y la escalera se arrastra
 * — MEDIDO: la primera versión de este cambio EMPEORABA el plan real, entregaba
 * 0,037 de recorrido donde el motor viejo daba 0,064. La escalera de la doctrina
 * es el CICLO DE CARGA (R5: mediana 21 días, 3-5 peldaños, y termina con freno),
 * o sea la racha de semanas de carga entre dos descargas: 4, 4 y 5 en la base de
 * este plan. Con ese denominador el paso vuelve a ser un paso.
 *
 * Una semana de DESCARGA hereda el ciclo que CIERRA (la racha inmediatamente
 * anterior): su bajada debe medirse con el mismo paso con el que subió. Si es la
 * primera semana del bloque, hereda la racha siguiente. Un bloque sin ninguna
 * semana de carga (taper de 3 AJUSTE) declara 1 en vez de 0: `minLoadWeeks` de
 * la doctrina ya protege el ÷0, pero es más honesto no emitir un 0.
 */
export function mesocycleWeekPositions(
  micros: ReadonlyArray<{ id: string; mesocycle_id: string; week_start: string }>,
  deloadByMicro: ReadonlyMap<string, boolean>,
): Map<string, { weekInBlock: number; weeksInBlock: number; loadWeeks: number }> {
  const byMeso = new Map<string, Array<{ id: string; week_start: string }>>();
  for (const m of micros) {
    const arr = byMeso.get(m.mesocycle_id);
    if (arr) arr.push({ id: m.id, week_start: m.week_start });
    else byMeso.set(m.mesocycle_id, [{ id: m.id, week_start: m.week_start }]);
  }
  const out = new Map<string, { weekInBlock: number; weeksInBlock: number; loadWeeks: number }>();
  for (const list of byMeso.values()) {
    const sorted = [...list].sort((a, b) => a.week_start.localeCompare(b.week_start));
    // Rachas de semanas de CARGA consecutivas; cada semana anota la suya.
    const cycleOf = new Array<number>(sorted.length).fill(0);
    let runStart = 0;
    for (let i = 0; i <= sorted.length; i++) {
      const isLoad = i < sorted.length && deloadByMicro.get(sorted[i]!.id) !== true;
      if (isLoad) continue;
      const len = i - runStart;
      for (let k = runStart; k < i; k++) cycleOf[k] = len;
      if (i < sorted.length) cycleOf[i] = -1; // descarga: se resuelve abajo
      runStart = i + 1;
    }
    // Cada descarga hereda la racha que CIERRA; si no hay anterior, la siguiente.
    for (let i = 0; i < sorted.length; i++) {
      if (cycleOf[i] !== -1) continue;
      let inherited = 0;
      for (let k = i - 1; k >= 0 && inherited === 0; k--) if (cycleOf[k] > 0) inherited = cycleOf[k]!;
      for (let k = i + 1; k < sorted.length && inherited === 0; k++) if (cycleOf[k] > 0) inherited = cycleOf[k]!;
      cycleOf[i] = inherited;
    }
    sorted.forEach((m, i) => {
      out.set(m.id, {
        weekInBlock: i + 1,
        weeksInBlock: sorted.length,
        loadWeeks: Math.max(1, cycleOf[i] ?? 1),
      });
    });
  }
  return out;
}

/**
 * `numeric` de Postgres → number. PostgREST puede servir un `numeric` como
 * STRING (misma razón por la que `AssignmentOwnershipFields.planned_tss` acepta
 * los dos): sin esta coerción, `hardness` llegaría como `"0.53"` y toda
 * comparación con un objetivo numérico saldría mal en silencio. Devuelve null
 * ante cualquier cosa que no sea un número finito — nunca un 0 inventado.
 */
function toFiniteNumber(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Columnas del índice SIN las de dureza (fallback si la migración no está). */
const CATALOG_SELECT_BASE =
  "id, block_id, variation_index, source, workout_blocks(discipline_id, zone_id, objective_id, level_id, estimated_tss, target_duration_seconds, family_id)";
/** Índice CON dureza: `workouts.hardness` + `workout_blocks.hardness_span` (D4.3). */
const CATALOG_SELECT_HARDNESS =
  "id, block_id, variation_index, source, hardness, workout_blocks(discipline_id, zone_id, objective_id, level_id, estimated_tss, target_duration_seconds, family_id, hardness_span)";
/**
 * Índice COMPLETO: lo anterior + `workout_blocks.progression_semantics`, que es
 * lo que le dice al motor QUÉ ES cada celda (rampa / rotación / creciente) y por
 * tanto qué política de peldaño aplicarle. Ver `select-rung-by-semantics.ts`.
 */
const CATALOG_SELECT_SEMANTICS =
  "id, block_id, variation_index, source, hardness, workout_blocks(discipline_id, zone_id, objective_id, level_id, estimated_tss, target_duration_seconds, family_id, hardness_span, progression_semantics)";

/**
 * La CASCADA defensiva del SELECT del catálogo, de más completa a más pobre.
 *
 * Son TRES escalones y no dos a propósito. El 42703 de PostgREST dice "falta una
 * columna", no CUÁL: si `progression_semantics` fuese solo un campo más pegado
 * al select de dureza, un despliegue sin esa migración tiraría de golpe TAMBIÉN
 * `hardness`/`hardness_span` y la escalera caería al paso por índice — una
 * regresión silenciosa de D4.3 causada por una columna que no tiene nada que ver.
 * Bajando de uno en uno, cada despliegue se queda exactamente con lo que tiene.
 */
const CATALOG_SELECTS = [
  CATALOG_SELECT_SEMANTICS,
  CATALOG_SELECT_HARDNESS,
  CATALOG_SELECT_BASE,
] as const;

/**
 * Carga el índice del catálogo (workouts × su bloque), paginado (Supabase corta
 * a 1000).
 *
 * Trae `variation_index` (de `workouts`) y `family_id` (de `workout_blocks`)
 * porque son los DOS datos que la escalera necesita y que hasta ahora se
 * descartaban en el SELECT: sin ellos no hay escalera y el sembrado se queda en
 * la rotación (paseo cíclico que vuelve al peldaño 1 cada n semanas y nunca baja
 * en la descarga). Y `block_id`, que el motor no usa: es el NIVEL con el que
 * «Duplicar y progresar» recorre sus peldaños en su orden
 * (progresion-por-orden.ts), también en los bloques sin familia.
 *
 * Y trae `hardness`/`hardness_span` (migración 20260802130000): lo que CUESTA
 * cada peldaño, que es lo que `selectRungByHardness` necesita para elegir por
 * dureza objetivo en vez de por índice. Todos son escalares — el coste de
 * traerlos es despreciable frente al `structure` que la escalera NO necesita.
 *
 * DEFENSIVO (mismo patrón que `loadPlannedAssignments` y que el INSERT de
 * `generated_status`): si esas columnas todavía no están desplegadas (42703), se
 * reintenta SIN ellas y la escalera cae al paso por índice de siempre. Generar
 * un plan NUNCA debe romperse por una columna nueva.
 */
/**
 * Exportada además de para `assignCatalogWorkouts`: la reutiliza
 * `lib/periodization/clone-level-adaptation.ts` (adaptación de nivel al clonar
 * un plan a otro atleta) para no reimplementar la cascada defensiva de SELECT
 * ni la paginación — "reutiliza, no reinventes" también aplica al índice.
 */
export async function loadCatalogIndex(
  supabase: SupabaseLike,
  zoneCodeById: Map<number, string>,
): Promise<CatalogBlockRow[]> {
  const index: CatalogBlockRow[] = [];
  let tier = 0;
  for (let page = 0; page < 20; page++) {
    const query = (sel: string) =>
      supabase
        .from("workouts")
        .select(sel)
        // LA ESPINA, nada mas: las alternativas COLGADAS (variation_index
        // NULL + parent_workout_id, migracion 20260804193000) jamas entran en
        // la seleccion del plan — ni en la escalera ni en la rotacion — hasta
        // que el coach las promociona (entonces tienen indice y entran solas).
        .not("variation_index", "is", null)
        .order("id")
        .range(page * 1000, page * 1000 + 999);
    let res = await query(CATALOG_SELECTS[tier]!);
    // Baja UN escalón por cada columna que este despliegue no tenga (ver
    // CATALOG_SELECTS). El tier aprendido se conserva entre páginas: un plan
    // grande no re-falla 20 veces.
    while (res.error && tier < CATALOG_SELECTS.length - 1 && isMissingColumnError(res.error)) {
      tier += 1;
      console.warn(
        `[assignCatalogWorkouts] columnas del catálogo no desplegadas todavía — reintentando con el select de nivel ${tier} (${tier === 1 ? "sin progression_semantics: la política de peldaño cae a la rampa por dureza" : "sin dureza: la escalera cae al paso por índice"})`,
      );
      res = await query(CATALOG_SELECTS[tier]!);
    }
    const batch = (res.data ?? []) as Array<{
      id: number;
      block_id?: number | null;
      variation_index?: number | null;
      source?: string | null;
      hardness?: number | string | null;
      workout_blocks: {
        discipline_id: number;
        zone_id: number;
        objective_id: number;
        level_id: number;
        estimated_tss: number | null;
        target_duration_seconds?: number | null;
        family_id?: string | null;
        hardness_span?: number | string | null;
        progression_semantics?: unknown;
      } | null;
    }>;
    for (const w of batch) {
      const b = w.workout_blocks;
      if (!b) continue;
      index.push({
        workoutId: w.id,
        disciplineId: b.discipline_id,
        zoneId: b.zone_id,
        zoneCode: zoneCodeById.get(b.zone_id) ?? "",
        objectiveId: b.objective_id,
        levelId: b.level_id,
        estimatedTss: b.estimated_tss,
        targetDurationS: toFiniteNumber(b.target_duration_seconds),
        variationIndex: w.variation_index ?? null,
        familyId: b.family_id ?? null,
        hardness: toFiniteNumber(w.hardness),
        hardnessSpan: toFiniteNumber(b.hardness_span),
        // Jsonb: llega como `unknown` y se lee con desconfianza (ante la duda,
        // null → el motor hace lo de siempre). Ver progression-semantics.ts.
        progressionSemantics: parseProgressionSemantics(b.progression_semantics),
        blockId: w.block_id ?? null,
        source: w.source ?? null,
      });
    }
    if (batch.length < 1000) break;
  }
  return numerarLosSegundosBloques(supabase, index);
}

/**
 * EL SEGUNDO BLOQUE (`lib/library/segundo-bloque.ts`): un nivel con dos bloques
 * es UNA escalera — los peldaños del 1 y luego los del 2 —, así que cada
 * peldaño lleva su número en el nivel (`posicionEnElNivel`: #11… el bloque 2)
 * como `variationIndex`. Sin eso, el #1 del bloque 2 se intercalaría con el #1
 * del bloque 1 en todo lo que ordena por `variationIndex` (la escalera de
 * «Progresar», el sugeridor, el selector). Sin niveles con dos bloques no se
 * consulta nada y el índice sale tal cual.
 */
async function numerarLosSegundosBloques(
  supabase: SupabaseLike,
  index: CatalogBlockRow[],
): Promise<CatalogBlockRow[]> {
  const bloques = new Map<number, string>();
  for (const r of index) {
    if (r.blockId != null) bloques.set(r.blockId, `${r.disciplineId}|${r.zoneId}|${r.objectiveId}|${r.levelId}`);
  }
  const bloqueN = await bloqueNDeLosNiveles(
    supabase,
    [...bloques].map(([id, nivel]) => ({ id, nivel })),
  );
  if (bloqueN.size === 0) return index;
  return index.map((r) => {
    const n = r.blockId != null ? nDelBloque(bloqueN, r.blockId) : 1;
    return n === 1 || r.variationIndex == null ? r : { ...r, variationIndex: posicionEnElNivel(n, r.variationIndex) };
  });
}

/** Fila existente, con lo justo para decidir propiedad y ocupación de hueco. */
interface ExistingAssignmentRow extends AssignmentOwnershipFields {
  id: string;
  microcycle_id: string;
  scheduled_date: string;
}

/** Columnas de propiedad SIN `generated_status`/`is_manual_override` (el fallback defensivo). */
const OWNERSHIP_SELECT_BASE =
  "id, microcycle_id, scheduled_date, workout_id, session_id, scheduled_time, custom_description, planned_tss, override_warmup_session_id, override_cooldown_session_id";

/**
 * Asignaciones PLANIFICADAS de los microciclos dados, con las columnas que
 * `isEngineSeededAssignment` necesita.
 *
 * DEFENSIVO (mismo patrón que `queries.ts` y que el INSERT de más abajo): si
 * `workout_assignments.generated_status` y/o `.is_manual_override` todavía no
 * están desplegadas (42703/PGRST204), reintenta sin ellas — AMBAS a la vez,
 * en un único reintento: da igual cuál de las dos falte, el resultado
 * correcto es el mismo (leer sin ninguna de las dos). Las filas llegan
 * entonces con esos campos AUSENTES (`undefined`, no `null`) y el predicado
 * los lee como "sin información" — cae a las condiciones heredadas (el
 * marcador de texto y `planned_tss`), que son las señales que existían antes
 * de esas dos columnas.
 *
 * Un fallo aquí NO se traga: sin saber de quién es cada fila no se puede
 * borrar nada, así que se propaga como error y el caller (no-fatal) deja el
 * calendario intacto.
 */
async function loadPlannedAssignments(
  supabase: SupabaseLike,
  microcycleIds: readonly string[],
): Promise<{ ok: true; rows: ExistingAssignmentRow[] } | { ok: false; error: string }> {
  const query = (select: string) =>
    supabase
      .from("workout_assignments")
      .select(select)
      .in("microcycle_id", microcycleIds)
      .eq("status", "planned");

  const { data, error } = await query(`${OWNERSHIP_SELECT_BASE}, generated_status, is_manual_override`);
  if (error && isMissingColumnError(error)) {
    console.warn(
      "[assignCatalogWorkouts] columna workout_assignments.generated_status o is_manual_override no existe todavía (migración sin aplicar) — leyendo la propiedad de las asignaciones sin esos campos",
    );
    const retry = await query(OWNERSHIP_SELECT_BASE);
    if (retry.error) return { ok: false, error: retry.error.message };
    return { ok: true, rows: (retry.data ?? []) as ExistingAssignmentRow[] };
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true, rows: (data ?? []) as ExistingAssignmentRow[] };
}

/**
 * Telemetría de la escalera a cero. Fuente ÚNICA: la usan la salida temprana de
 * alcance vacío y el acumulador del bucle, que TIENEN que tener la misma forma
 * (hay un test que compara `AssignResult` completo a propósito).
 */
/** Auditoría de separación a cero. Fuente ÚNICA, igual que `emptyHardnessLadder`. */
function emptyPlacementBreaches(): PlacementBreaches {
  return {
    twoHardSameDay: 0,
    overCapacity: 0,
    strengthWithHard: 0,
    sameSystemTooClose: 0,
    outsideAllowedDays: 0,
    details: [],
  };
}

/** La semana entera (1=lunes..7=domingo) — pool de emergencia del caso J1
 *  «todos los días declarados caen en carrera» (ver el bucle de semanas). */
const ALL_WEEK_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function emptyReservaDeCarrera(): (AssignResult & { ok: true })["reservaDeCarrera"] {
  return { semanasConDiaReservado: 0, avisosVisperaIntermedia: [], avisosTransicionSuave: [] };
}

function emptyHardnessLadder(): (AssignResult & { ok: true })["hardnessLadder"] {
  return {
    byHardness: 0,
    byIndex: 0,
    offTarget: 0,
    stalled: 0,
    byPolicy: { rampa: 0, rotacion: 0, creciente: 0, fallback: 0 },
    rotationRepeats: 0,
  };
}

/**
 * Diccionarios id→código que este módulo ya construye al arrancar y que el
 * hook del PATH B necesita para traducir la coordenada del hueco a los códigos
 * que esperan los generadores. Se le pasan a la fábrica
 * (`AssignCatalogOptions.makeGenerateOnMiss`) para no duplicar las consultas.
 */
export interface CatalogLookups {
  disciplineCodeById: ReadonlyMap<number, string>;
  objectiveCodeById: ReadonlyMap<number, string>;
  levelNById: ReadonlyMap<number, number>;
}

/** Opciones de ALCANCE — ver el §P0 de la cabecera del módulo. */
export interface AssignCatalogOptions {
  /**
   * Microciclos que esta ejecución puede regenerar (borrar lo suyo + recrear).
   * Ausente = todos los del plan (comportamiento histórico). Lista vacía = no
   * se toca NADA: ni se borra ni se crea.
   */
  microcycleIds?: readonly string[];
  /**
   * GUARDA DEL PASADO (§ de la cabecera): «hoy» en `YYYY-MM-DD`, inyectable
   * SOLO para testear sin congelar el reloj (mismo patrón que
   * `weekTemporalState`/`isDateLived`). En producción se omite y vale
   * `todayIso()`. NO es un opt-out: no existe ningún valor que desactive la
   * guarda — solo mueve el reloj contra el que se juzga qué es historia.
   */
  today?: string;
  /**
   * NIVEL REAL POR DISCIPLINA (código → `athlete_levels.n`), tal cual lo
   * devuelve `resolveDisciplineLevels` (seed-plan-volume-core.ts).
   *
   * Existe porque el nivel del atleta NO es un escalar: `fillFotoGridCore` ya
   * resuelve nado N9 / bici N8 / carrera N6 y hasta ahora lo tiraba, y esta
   * función volvía a leerlo y hacía la MEDIA REDONDEADA — un N9 en nado y N3
   * en carrera recibía N6 en las dos: demasiado fácil en su punto fuerte y
   * demasiado duro en su punto débil.
   *
   * Se usa por sesión, según su disciplina. Una disciplina AUSENTE de este mapa
   * cae al nivel representativo (`levelOverride`, o la media de los niveles
   * declarados, o 6) — que es el mismo fallback de antes, pero ahora solo para
   * la disciplina sin dato, no para todas.
   */
  levelByDiscipline?: Readonly<Partial<Record<string, number>>>;
  /**
   * F1 · LESIÓN (ver injuries.ts §6 `EngineConstraints`, `loadEngineConstraints`
   * en injuries-queries.ts): restricciones YA compiladas de la ficha del
   * atleta. Ausente = sin restricciones, comportamiento idéntico a siempre.
   * Lo que impone ESTA función:
   *   - `excludedDisciplines` → esas sesiones NO se generan (ni reservan día
   *     en el scheduler — se filtran antes de `buildWeekSchedule`). Hueco
   *     DELIBERADO, contado en `restrictedExcludedCount`.
   *   - `zoneCapByDiscipline` → ninguna sesión de esa disciplina se sirve
   *     por encima de la zona tope (`resolveOrGenerate` con
   *     `maxZoneNumber`); si no hay contenido ni al tope, hueco (no se
   *     inventa), contado en `restrictedZoneCapGapCount`.
   *   - `poolDays` → se traduce a `allowedDays` de las sesiones de
   *     natación en `buildWeekSchedule` (días de piscina de la ficha).
   * Lo que NO impone (sigue siendo F0, solo aviso — ver
   * `ENGINE_ENFORCED_RESTRICTION_KINDS` en injuries.ts):
   *   - `durationCapS` (`tope_duracion`) y `continuousBoutCapS`
   *     (`tope_bloque`): dimensionar/filtrar por duración exige decisiones
   *     de degradación que este cambio deja explícitamente sin tomar (ver
   *     el informe de la tarea). `noStrength` (`sin_fuerza`) lo aplica
   *     `assignStrengthSessions`, no el calendario de resistencia.
   */
  constraints?: EngineConstraints;
  /**
   * PATH B · EL INTERRUPTOR. Hook de GENERACIÓN on-demand
   * (`resolve-catalog-workout.ts` · `GenerateOnMissHook`). **AUSENTE POR
   * DEFECTO**, y ausente significa que este módulo llama a
   * `resolveOrGenerateAsync` sin hook, que a su vez DELEGA en el
   * `resolveOrGenerate` de siempre: el plan que sale es bit a bit el de hoy,
   * sin una sola llamada al LLM. Quien lo enciende es `fillFotoGridCore`
   * cuando `isPathBEnabled()` (path-b-config.ts) es true.
   *
   * Es una FÁBRICA y no un hook ya construido porque los diccionarios
   * id→código (disciplina, objetivo, nivel) que el hook necesita para traducir
   * la coordenada los arma ESTA función al arrancar: pedírselos al caller le
   * obligaría a repetir tres consultas que ya se hacen aquí.
   *
   * Con hook, y SOLO cuando la (disciplina, zona) no tiene NINGÚN bloque en el
   * catálogo y la zona llega al mínimo de doctrina, se genera la sesión en la
   * zona CORRECTA en vez de degradar a la vecina. El hook NUNCA lanza: si el
   * LLM falla, vence el timeout o la sesión sale vacía, DECLINA y se degrada
   * como siempre.
   */
  makeGenerateOnMiss?: (lookups: CatalogLookups) => GenerateOnMissHook;
  /**
   * PATH B · zona mínima para generar (parámetro de doctrina,
   * `PATH_B_MIN_ZONE`). Ausente = el default del resolver (Z4+).
   */
  generateOnMissMinZone?: number;
  /**
   * PATH B · presupuesto de generaciones de ESTA pasada (parámetro de
   * doctrina, `PATH_B_MAX_GENERATED_SESSIONS`). Agotado, el resto de huecos
   * DEGRADA como siempre — nunca se queda una sesión sin resolver por esto.
   * Solo tiene efecto si hay hook.
   */
  maxGeneratedSessions?: number;
  /**
   * «COMPLETAR ESTA SEMANA» (completar-semana.ts): la ÚNICA excepción a la
   * guarda de las semanas del entrenador, y solo para esta semana, a petición
   * suya. Con ella la pasada se acota a esta semana y:
   *   · no borra NADA (ni lo suyo ni lo que sembró el motor antes);
   *   · no escribe en los días que ya tienen algo;
   *   · descuenta de la rejilla de la semana las sesiones que ya hay, para no
   *     sumar carga encima de la suya.
   * Ausente = el comportamiento de siempre.
   */
  completarSemanaId?: string;
}

/**
 * EL SELLO (R2) · marca `microcycles.materialized_at` en las semanas que ESTA
 * pasada acaba de escribir.
 *
 * QUÉ ES Y QUÉ NO ES: es un HECHO del pasado («el motor pasó por aquí el 14 de
 * agosto»), inmutable, no un estado. El ESTADO de la semana
 * (sembrada/materializada/en_curso/vivida) NO se persiste nunca: se DERIVA con
 * `estadoDeSemana` (plan-temporal-state.ts) del cruce de `week_start` contra hoy
 * con el recuento de asignaciones. Un estado guardado sería verdad el domingo y
 * mentira el lunes.
 *
 * NO PUEDE TUMBAR LA PASADA, y por eso no devuelve nada ni propaga errores: el
 * calendario ya está escrito cuando esto corre. Un fallo aquí (la migración
 * 20260820214439_microcycles_materialized_at.sql sin aplicar, un cliente
 * recortado) deja el sello sin poner —una fecha de auditoría de menos—, jamás un
 * plan a medias. Mismo criterio defensivo que el resto del módulo con
 * `generated_status` / `is_manual_override`.
 */
async function sellarMicrociclosMaterializados(
  supabase: SupabaseLike,
  microcycleIds: readonly string[],
): Promise<void> {
  if (microcycleIds.length === 0) return;
  try {
    const tabla = supabase.from("microcycles") as { update?: unknown };
    // Un cliente sin `.update` no es un fallo de producción (los fakes de test
    // solo implementan lectura): no hay nada que sellar y no hay nada que
    // avisar.
    if (typeof tabla.update !== "function") return;
    const { error } = await (tabla as {
      update: (patch: Record<string, unknown>) => { in: (col: string, ids: readonly string[]) => Promise<{ error: { message: string } | null }> };
    })
      .update({ materialized_at: new Date().toISOString() })
      .in("id", microcycleIds);
    if (error) {
      console.warn("[assignCatalogWorkouts] no se pudo sellar materialized_at:", error.message);
    }
  } catch (err) {
    console.warn("[assignCatalogWorkouts] no se pudo sellar materialized_at:", err);
  }
}

/**
 * Enlaza cada sesión de la foto con un entreno del catálogo (o generado) y crea
 * las workout_assignments. `defaultLevelN` = nivel representativo del atleta.
 */
export async function assignCatalogWorkouts(
  supabase: SupabaseLike,
  periodizationId: string,
  /** Override del nivel representativo; si se omite se lee del atleta (o 6). */
  levelOverride?: number,
  /**
   * Objetivos de duración del LARGO por (microciclo, disciplina), del mismo
   * resultado de seedPlanVolumeCore que fillFotoGridCore ya invoca para
   * sembrar horas (F2 · Capa 3 wiring). Ausente/vacío → ninguna asignación
   * recibe override; el comportamiento es el de antes (duración = catálogo).
   */
  longSessionTargets?: LongSessionTarget[],
  options?: AssignCatalogOptions,
): Promise<AssignResult> {
  // Lookups.
  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const discCodeById = new Map<number, string>();
  for (const d of (discs ?? []) as Array<{ id: number; code: string }>) discCodeById.set(d.id, d.code);
  const { data: zonesRows } = await supabase.from("zones").select("id, code");
  const zoneCodeById = new Map<number, string>();
  for (const z of (zonesRows ?? []) as Array<{ id: number; code: string }>) zoneCodeById.set(z.id, z.code);
  const { data: lvlRows } = await supabase.from("athlete_levels").select("id, n");
  const levelIdByN = new Map<number, number>();
  const nByLevelId = new Map<number, number>();
  for (const l of (lvlRows ?? []) as Array<{ id: number; n: number }>) {
    levelIdByN.set(l.n, l.id);
    nByLevelId.set(l.id, l.n);
  }
  const { data: objRows } = await supabase.from("objectives").select("id, code");
  const objectiveIdByCode = new Map<string, number>();
  /** Inverso del anterior — lo consume la fábrica del hook del PATH B. */
  const objectiveCodeById = new Map<number, string>();
  for (const o of (objRows ?? []) as Array<{ id: number; code: string }>) {
    objectiveIdByCode.set(o.code, o.id);
    objectiveCodeById.set(o.id, o.code);
  }

  // Nivel representativo + DÍAS DISPONIBLES del atleta. El nivel representativo
  // gobierna lo que es de la SEMANA ENTERA (el reparto por días del scheduler);
  // el contenido de cada sesión usa el nivel de SU disciplina (ver
  // `levelNFor`/`levelIdFor` más abajo). Defaults: nivel 6, los 7 días.
  let repLevelN = levelOverride ?? 6;
  let availableDays: number[] = [1, 2, 3, 4, 5, 6, 7];
  // Hoisted fuera del bloque: además del nivel/días, lo necesita la RESERVA
  // del día de carrera (J1) para leer los eventos del atleta más abajo.
  let athleteId: string | null = null;
  {
    const { data: perRow } = await supabase.from("periodizations").select("athlete_id").eq("id", periodizationId).single();
    athleteId = (perRow as { athlete_id: string } | null)?.athlete_id ?? null;
    if (athleteId) {
      const { data: ath } = await supabase.from("athletes").select("available_days").eq("id", athleteId).single();
      // Días que MANDAN: los del grupo (salvo excepción) o los de la ficha —
      // `diasDelAtleta`, la misma regla que el sembrado y la foto.
      const ad = diasDelAtleta(
        (ath as { available_days: number[] | null } | null)?.available_days,
        await fetchPertenencia(supabase, athleteId),
      ).dias;
      if (ad) availableDays = ad.filter((d) => d >= 1 && d <= 7);
      if (levelOverride == null) {
        const { data: advl } = await supabase.from("athlete_discipline_levels").select("level_id").eq("athlete_id", athleteId);
        const ns = ((advl ?? []) as Array<{ level_id: number }>).map((r) => nByLevelId.get(r.level_id)).filter((n): n is number => n != null);
        if (ns.length > 0) repLevelN = Math.round(ns.reduce((a, b) => a + b, 0) / ns.length);
      }
    }
  }

  // PATRÓN SEMANAL DEL COACH (F1 autoría-directa-entrenador,
  // periodization_day_preferences): "la larga de bici va el domingo, la
  // calidad de carrera el martes". PLAN-WIDE (no por microciclo) — se lee UNA
  // vez aquí y se pasa igual a `buildWeekSchedule` en cada semana del bucle de
  // abajo. `toPinnedDays` traduce discipline_id → código con el MISMO mapa
  // (`discCodeById`) que ya resuelve todo lo demás de esta función.
  const { data: dayPrefRows } = await supabase
    .from("periodization_day_preferences")
    .select("discipline_id, slot_kind, day_of_week")
    .eq("periodization_id", periodizationId);
  const pinnedDays = toPinnedDays((dayPrefRows ?? []) as DayPreferenceRow[], discCodeById);

  // NIVEL POR DISCIPLINA (el fix del promediado). `options.levelByDiscipline`
  // trae el nivel REAL que `fillFotoGridCore` ya había resuelto con
  // `resolveDisciplineLevels`; solo las disciplinas que NO están ahí caen al
  // representativo de arriba. Sin la opción, el comportamiento es idéntico al
  // anterior (todo al representativo).
  const levelByDiscipline = options?.levelByDiscipline;
  const levelNFor = (disciplineCode: string): number => levelByDiscipline?.[disciplineCode] ?? repLevelN;
  const levelIdFor = (disciplineCode: string): number | null => levelIdByN.get(levelNFor(disciplineCode)) ?? null;

  // F1 · LESIÓN (ver injuries.ts): restricciones de la ficha del atleta, ya
  // compiladas. `undefined` en cualquiera de los tres = sin esa restricción,
  // comportamiento idéntico al de siempre (un atleta sin lesiones activas ni
  // material acotado no debe notar NINGÚN cambio).
  const constraints = options?.constraints;
  const excludedDisciplines = constraints?.excludedDisciplines;
  const zoneCapByDiscipline = constraints?.zoneCapByDiscipline;
  const poolDaysForSwim = constraints?.poolDays ?? null;

  const index = await loadCatalogIndex(supabase, zoneCodeById);
  if (index.length === 0) return { ok: false, error: "Catálogo vacío (sin workouts)." };

  // Lookup (microciclo|disciplina) → duración objetivo del largo, para aplicar
  // a la sesión LARGA de cada disciplina más abajo (ver resolveLongDurationOverride).
  const longTargetIndex = buildLongTargetIndex(longSessionTargets);
  // Y su TECHO por distancia (`max_s`): hasta dónde puede crecer el largo si el
  // reparto del presupuesto de la semana deja horas sin usar.
  const longCeilingIndex = new Map<string, number>();
  for (const t of longSessionTargets ?? []) {
    if (t.max_s != null) longCeilingIndex.set(`${t.microcycle_id}|${t.discipline}`, t.max_s);
  }

  // Estructura del plan.
  const { data: mesoRows } = await supabase.from("mesocycles").select("id, phase_id").eq("periodization_id", periodizationId);
  const mesos = (mesoRows ?? []) as Array<{ id: string; phase_id: number }>;
  if (mesos.length === 0) return { ok: false, error: "El plan no tiene mesociclos." };
  const { data: phaseRows } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]));
  const phaseByMeso = new Map(mesos.map((m) => [m.id, phaseCodeById.get(m.phase_id) ?? "base"] as const));

  // F6 · LA MINI SEMANA DE CADA BLOQUE (mini-semana-queries.ts): solo los
  // bloques con la suya PROPIA; los demás usan la semana tipo de la temporada
  // (`pinnedDays`, arriba) y todo lo de siempre (decisión 17). FAIL-SOFT: sin
  // la migración, o si no se puede leer, ningún bloque la tiene — se dice en
  // el log y el motor sigue como hasta hoy (nunca escribe con una mini semana
  // a medio leer). Con alguna, se lee también el ajuste de la descarga de esos
  // bloques: baja SUS duraciones en la semana de descarga (decisión 6).
  const miniPorMeso = new Map<string, SesionTipo[]>();
  {
    const r = await leerMiniSemanasDelPlan(supabase, periodizationId);
    if (r.estado === "error") {
      console.error("[assignCatalogWorkouts] mini semanas sin leer — el motor sigue con la semana tipo de la temporada", r.mensaje);
    } else {
      for (const b of r.bloques) if (b.propia && b.sesiones.length > 0) miniPorMeso.set(b.mesocicloId, b.sesiones);
    }
  }
  const ajusteDeDescargaPorMeso =
    miniPorMeso.size > 0 ? (await leerFactoresDeDescarga(supabase, [...miniPorMeso.keys()])).porBloque : new Map<string, number>();
  const discIdByCode = new Map<string, number>();
  for (const [id, code] of discCodeById) discIdByCode.set(code, id);
  let semanasConMiniSemana = 0;
  let semanasConDiasDeMas = 0;
  let semanasQueSePasanDelMapa = 0;

  const { data: microRows } = await supabase
    .from("microcycles")
    .select("id, week_start, microcycle_type, mesocycle_id, target_tss")
    .in("mesocycle_id", mesos.map((m) => m.id));
  const micros = (microRows ?? []) as Array<{ id: string; week_start: string; microcycle_type: string | null; mesocycle_id: string; target_tss: number | null }>;
  if (micros.length === 0) return { ok: false, error: "El plan no tiene microciclos." };
  const microById = new Map(micros.map((m) => [m.id, m] as const));
  const microIds = micros.map((m) => m.id);
  // ALCANCE (§P0 de la cabecera): los microciclos que ESTA ejecución regenera.
  // Se intersecta con los del plan para que un id ajeno/viejo no pueda colar un
  // borrado fuera de la periodización.
  const completarId = options?.completarSemanaId ?? null;
  const inScope = completarId != null
    ? new Set([completarId])
    : options?.microcycleIds != null ? new Set(options.microcycleIds) : null;
  const scopeRequested = inScope ? microIds.filter((id) => inScope.has(id)) : microIds;
  // GUARDA DEL PASADO (§ de la cabecera, J8): las semanas VIVIDAS salen del
  // alcance SIEMPRE — aunque el caller las pida por `microcycleIds`. Es
  // historia, no plan: ni se borran ni se reescriben. Va AQUÍ (y no solo en
  // los callers) porque este es el único punto por el que pasan TODOS los
  // caminos de escritura del calendario de resistencia.
  const today = options?.today ?? todayIso();
  const scopeVivos = scopeRequested.filter(
    (id) => !isWeekLived(microById.get(id)!.week_start, today),
  );
  const semanasVividasExcluidas = scopeRequested.length - scopeVivos.length;
  // SEMANAS DEL ENTRENADOR (§ de la cabecera): una semana con algún entreno
  // suyo sale del alcance ENTERA — ni se borra ni se escribe nada en ella. Va
  // aquí, junto a la guarda del pasado, por el mismo motivo: es el único punto
  // por el que pasan todos los caminos (Rellenar, diales, carácter de bloque,
  // objetivo de periodo, resync y horizonte). Si no se puede leer, no se
  // escribe: rellenar a ciegas sería volver a sumarse encima de lo suyo.
  const delEntrenador = await cargarSemanasDelEntrenador(supabase, scopeVivos);
  if (!delEntrenador.ok) {
    return { ok: false, error: `No he podido comprobar qué semanas tienen entrenos tuyos: ${delEntrenador.error}` };
  }
  // «Completar esta semana» es la excepción pedida por él: su semana entra.
  const scopeIds = scopeVivos.filter((id) => !delEntrenador.ids.has(id) || id === completarId);
  const semanasDelEntrenadorExcluidas = scopeVivos.length - scopeIds.length;
  if (scopeIds.length === 0) {
    // Nada que regenerar: NO se borra ni se crea (p.ej. "Rellenar" cuando todas
    // las semanas ya tenían rejilla, o un plan ENTERAMENTE vivido — J8).
    // Salida temprana explícita — sin ella, un `.in("microcycle_id", [])`
    // seguiría viajando a BD sin sentido.
    return { ok: true, created: 0, generated: 0, generatedNew: 0, unresolved: 0, restrictedExcludedCount: 0, restrictedZoneCappedCount: 0, restrictedZoneCapGapCount: 0, schedWarningWeeks: 0, placementBreaches: emptyPlacementBreaches(), deleted: 0, preserved: 0, skippedOccupied: 0, semanasVividasExcluidas, semanasDelEntrenadorExcluidas, semanasDelEntrenadorIds: scopeVivos.filter((id) => delEntrenador.ids.has(id)), alcanceEscrito: [], diasVividosExcluidos: 0, weekSchedules: [], levelGaps: [], noLadderCount: 0, noLadderByDesignCount: 0, repeatedCount: 0, hardnessLadder: emptyHardnessLadder(), reservaDeCarrera: emptyReservaDeCarrera() };
  }

  // J1 · DÍA DE CARRERA RESERVADO — el punto de cableado es AQUÍ, donde se
  // decide qué días de cada semana son asignables: el día de un evento del
  // atleta se QUITA de los `availableDays` de SU semana antes de que el
  // scheduler o el desborde los vean (nunca es un hueco que filtrar después),
  // y la víspera del evento OBJETIVO viaja como día BLINDADO
  // (`shieldedDays`). FAIL-SOFT: si los eventos no se pueden leer, el mapa
  // llega vacío y todo esto se comporta bit a bit como antes de J1.
  const reservasDeCarrera = await cargarReservasDeCarrera(
    supabase,
    athleteId,
    periodizationId,
    micros.map((m) => ({ id: m.id, week_start: m.week_start })),
  );

  // El índice de semana es GLOBAL (sobre TODO el plan, no sobre el alcance): es
  // la semilla determinista de la variación por semana, así que regenerar media
  // periodización debe dar exactamente los mismos entrenos que regenerarla
  // entera.
  const weekIndexByMicro = new Map<string, number>();
  [...micros].sort((a, b) => a.week_start.localeCompare(b.week_start)).forEach((m, i) => weekIndexByMicro.set(m.id, i));

  // ¿QUÉ SEMANAS SON DE DESCARGA? Una sola respuesta para todo el motor
  // (`resolveDeloadByMicrocycle`, deload-by-microcycle.ts): el tipo PERSISTIDO
  // manda y las semanas a NULL se derivan, fail-soft. Sin esa derivación la
  // escalera no bajaría nunca en los planes con el tipado a medias.
  const deloadByMicro = await resolveDeloadByMicrocycle(
    supabase,
    periodizationId,
    mesos.map((m) => ({ id: m.id, phaseCode: phaseByMeso.get(m.id) })),
    micros,
    "assignCatalogWorkouts",
  );
  // POSICIÓN EN EL MESOCICLO + SEMANAS DE CARGA del bloque: el denominador del
  // paso de dureza (`selectRungByHardness` reparte el recorrido de la ventana
  // entre las semanas de carga). Se deriva del MISMO `deloadByMicro` que decide
  // si la escalera sube o baja, así que no pueden divergir.
  const weekPositions = mesocycleWeekPositions(micros, deloadByMicro);

  // OJO — el reparto de zonas se lee del PLAN ENTERO, no solo del ALCANCE. La
  // escalera es ESTADO ACUMULADO (el peldaño de la semana n depende de las n-1
  // anteriores), así que para que "regenerar media periodización dé exactamente
  // los mismos entrenos que regenerarla entera" (el mismo contrato de
  // determinismo que ya cumplía `weekIndexByMicro`) el cursor tiene que
  // RECORRER todas las semanas en orden cronológico, aunque solo se EMITAN
  // filas para las del alcance.
  const { data: zdRows } = await supabase
    .from("microcycle_zone_distribution")
    .select("microcycle_id, zone_id, discipline_id, planned_sessions_count")
    .in("microcycle_id", microIds);
  const zd = (zdRows ?? []) as Array<{ microcycle_id: string; zone_id: number; discipline_id: number; planned_sessions_count: number }>;
  const scopeSet = new Set(scopeIds);

  // ── Asignaciones existentes del alcance: UNA carga, dos usos ──────────────
  // (a) SEMBRAR el anti-duplicado semanal con lo que va a SOBREVIVIR a esta
  //     pasada, y (b) la fase de escritura de más abajo (propiedad → borrar /
  //     preservar). Antes esta carga vivía solo en la fase de escritura y el
  //     resolutor elegía a ciegas: recolocaba el MISMO workout que una sesión
  //     ya COMPLETADA de esa semana (P0 observado en el plan real: fila
  //     completed + fila planned idénticas el mismo día).
  const existing = await loadPlannedAssignments(supabase, scopeIds);
  if (!existing.ok) return { ok: false, error: existing.error };
  const engineOwned: typeof existing.rows = [];
  const survivors: typeof existing.rows = [];
  /**
   * GUARDA DEL PASADO — grano de DÍA, para la semana EN CURSO (las vividas ya
   * están fuera del alcance): fechas distintas en las que la guarda impidió
   * borrar una fila del motor o escribir una nueva. Alimenta
   * `diasVividosExcluidos` del resultado.
   */
  const diasVividosSet = new Set<string>();
  for (const row of existing.rows) {
    // COMPLETAR: nada se borra, tampoco lo que sembró el motor en otra pasada.
    if (completarId != null || !isEngineSeededAssignment(row)) {
      survivors.push(row);
      continue;
    }
    // Día ya vivido de la semana en curso: historia, no plan. La fila NO se
    // borra aunque siga `planned` (el atleta pudo entrenar sin registrarlo) —
    // sobrevive como el trabajo del coach, y su hueco cuenta como ocupado.
    if (isDateLived(row.scheduled_date, today)) {
      diasVividosSet.add(row.scheduled_date);
      survivors.push(row);
      continue;
    }
    engineOwned.push(row);
  }
  // Filas NO planificadas (completed/skipped/…): loadPlannedAssignments las
  // excluye por diseño (solo se borran filas 'planned'), pero SOBREVIVEN
  // siempre — su workout también veta repeticiones esa semana y su hueco
  // (microciclo, fecha, workout) también cuenta como ocupado.
  const { data: nonPlannedData, error: nonPlannedErr } = await supabase
    .from("workout_assignments")
    .select("microcycle_id, workout_id, scheduled_date")
    .in("microcycle_id", scopeIds)
    .neq("status", "planned")
    .not("workout_id", "is", null);
  if (nonPlannedErr) return { ok: false, error: nonPlannedErr.message };
  const nonPlannedRows = (nonPlannedData ?? []) as Array<{ microcycle_id: string; workout_id: number | null; scheduled_date: string }>;
  // El VETO semanal se siembra SOLO con lo no-planificado. Las supervivientes
  // 'planned' (coach + filas del motor no reconocidas) se quedan con el
  // mecanismo de COLAPSO de siempre (el hueco ocupado de más abajo): vetarlas
  // aquí haría que una fila no-reconocida engendrara una hermana con OTRO
  // workout en vez de absorber su hueco — regresión cubierta por el test
  // "una fila del motor que no se pudo reconocer… NO se duplica".
  const survivorWorkoutIdsByMicro = new Map<string, Set<number>>();
  for (const r of nonPlannedRows) {
    if (r.workout_id == null) continue;
    let set = survivorWorkoutIdsByMicro.get(r.microcycle_id);
    if (!set) {
      set = new Set<number>();
      survivorWorkoutIdsByMicro.set(r.microcycle_id, set);
    }
    set.add(r.workout_id);
  }

  // COMPLETAR: lo que ya hay en la semana (cualquier estado) — qué días están
  // ocupados y qué sesiones descuentan de la rejilla. Si no se puede leer, no
  // se escribe: completar a ciegas sería sumarse encima de lo suyo.
  let completarOcupados: Set<number> | null = null;
  let completarExistentes: Array<{ discipline_id: number | null; zone_id: number | null; segundos: number | null }> = [];
  if (completarId != null && scopeIds.includes(completarId)) {
    const { data: ya, error: yaErr } = await supabase
      .from("workout_assignments")
      .select("scheduled_date, workout_id, planned_duration_s")
      .eq("microcycle_id", completarId);
    if (yaErr) return { ok: false, error: `No he podido leer lo que ya hay en la semana: ${yaErr.message}` };
    const filasYa = (ya ?? []) as Array<{ scheduled_date: string; workout_id: number | null; planned_duration_s?: number | null }>;
    completarOcupados = diasOcupados(microById.get(completarId)!.week_start, filasYa);
    const porWorkout = new Map(index.map((r) => [r.workoutId, r] as const));
    completarExistentes = filasYa
      .filter((f) => f.workout_id != null)
      .map((f) => {
        const b = porWorkout.get(f.workout_id!);
        return {
          discipline_id: b?.disciplineId ?? null,
          zone_id: b?.zoneId ?? null,
          // Lo que ya ocupa del presupuesto de la semana (la regla de
          // assignment-duration.ts: la del plan manda, si no la del catálogo).
          segundos: f.planned_duration_s ?? b?.targetDurationS ?? null,
        };
      });
  }

  // Duración/sesiones por (microciclo, disciplina) → peso por sesión.
  const { data: pvRows } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_duration_s, planned_sessions_count")
    .in("microcycle_id", scopeIds);
  const durHByMicroDisc = new Map<string, number>();
  const sessByMicroDisc = new Map<string, number>();
  /**
   * PRESUPUESTO de horas (segundos) por (microciclo|disciplina) — lo que la
   * Foto pinta como «PLAN (h:mm)». Solo las filas que lo traen: sin fila no
   * hay presupuesto y las sesiones conservan su dosis (paso 4).
   */
  const budgetSByMicroDisc = new Map<string, number>();
  for (const r of (pvRows ?? []) as Array<{ microcycle_id: string; discipline_id: number; planned_duration_s: number | null; planned_sessions_count: number | null }>) {
    const k = `${r.microcycle_id}|${r.discipline_id}`;
    durHByMicroDisc.set(k, (durHByMicroDisc.get(k) ?? 0) + (r.planned_duration_s ?? 0) / 3600);
    if (r.planned_duration_s != null) {
      budgetSByMicroDisc.set(k, (budgetSByMicroDisc.get(k) ?? 0) + r.planned_duration_s);
    }
    sessByMicroDisc.set(k, (sessByMicroDisc.get(k) ?? 0) + (r.planned_sessions_count ?? 0));
  }
  const sessionsByMicro = new Map<string, number>();
  for (const c of zd) sessionsByMicro.set(c.microcycle_id, (sessionsByMicro.get(c.microcycle_id) ?? 0) + c.planned_sessions_count);
  const sessWeight = (zoneCode: string | null, microId: string, discId: number): number => {
    const k = `${microId}|${discId}`;
    const nS = sessByMicroDisc.get(k) ?? sessionsByMicro.get(microId) ?? 1;
    const hPerSess = nS > 0 ? (durHByMicroDisc.get(k) ?? 0) / nS : 0;
    // El peso es el TSS relativo de la sesión: IF² y, en natación, IF³ (sTSS,
    // `exponenteDelIf`) — el mismo TSS con el que se cuenta lo hecho.
    const iff = zoneIfForSessionWeight(zoneCode);
    return Math.max(0.01, hPerSess * iff ** exponenteDelIf(discCodeById.get(discId)));
  };
  const rows: Array<{
    microcycle_id: string;
    /**
     * PATH B: `null` en las sesiones GENERADAS on-demand — no están en el
     * catálogo, así que no hay `workouts.id` que enlazar; la sesión entera va
     * en `custom_description` (ver `generated-session-note.ts` para el porqué
     * de NO sembrarla en el catálogo compartido).
     */
    workout_id: number | null;
    scheduled_date: string;
    status: string;
    planned_tss: number | null;
    planned_duration_s: number | null;
    custom_description: string | null;
    /**
     * Obj6 completo: true si esta fila viene de una zona ADAPTADA
     * (resolveOrGenerate.generated) — se traduce a `generated_status:'pending'`
     * SOLO al construir cada INSERT (ver `toInsertRow` más abajo). No es, en
     * sí, una columna real de `workout_assignments`.
     */
    isGeneratedRow: boolean;
  }> = [];
  let generated = 0;
  /** PATH B: sesiones generadas on-demand (ver AssignResult.generatedNew). */
  let generatedNew = 0;
  let unresolved = 0;
  /**
   * PATH B · PRESUPUESTO. El hook se envuelve para que no pueda dispararse más
   * de `maxGeneratedSessions` veces en una pasada: un plan de seis meses con
   * una zona sin catálogo pediría decenas de llamadas al LLM en serie, coste y
   * latencia que el coach no ha aceptado. Se descuenta por INTENTO (que es lo
   * que cuesta), no por acierto. Agotado, el envoltorio devuelve null y el
   * resolver degrada — el camino seguro de siempre.
   *
   * `undefined` cuando no hay hook: el interruptor apagado ni siquiera crea el
   * envoltorio, así que `resolveOrGenerateAsync` delega en `resolveOrGenerate`.
   */
  let generateBudgetLeft = options?.maxGeneratedSessions ?? PATH_B_MAX_GENERATED_SESSIONS;
  const rawGenerateOnMiss = options?.makeGenerateOnMiss?.({
    disciplineCodeById: discCodeById,
    objectiveCodeById,
    levelNById: nByLevelId,
  });
  const budgetedGenerateOnMiss: GenerateOnMissHook | undefined = rawGenerateOnMiss
    ? async (coord) => {
        if (generateBudgetLeft <= 0) return null;
        generateBudgetLeft -= 1;
        return rawGenerateOnMiss(coord);
      }
    : undefined;
  /** Ver AssignResult.restrictedExcludedCount / .restrictedZoneCappedCount / .restrictedZoneCapGapCount. */
  let restrictedExcludedCount = 0;
  let restrictedZoneCappedCount = 0;
  let restrictedZoneCapGapCount = 0;
  let schedWarningWeeks = 0;
  /** Reglas de separación ROTAS en el reparto final, agregadas del plan entero. */
  const placementBreaches: PlacementBreaches = {
    twoHardSameDay: 0,
    overCapacity: 0,
    strengthWithHard: 0,
    sameSystemTooClose: 0,
    outsideAllowedDays: 0,
    details: [],
  };
  /** Ver AssignResult.noLadderCount / .noLadderByDesignCount / .repeatedCount. */
  let noLadderCount = 0;
  let noLadderByDesignCount = 0;
  let repeatedCount = 0;
  /** J1 · Ver AssignResult.reservaDeCarrera. */
  let semanasConDiaReservado = 0;
  const avisosVisperaIntermedia: string[] = [];
  const avisosTransicionSuave: string[] = [];
  /**
   * BRECHA DE NIVEL, acumulada por (disciplina|zona|nivel entregado) — nunca por
   * asignación: 27 avisos de nado Z3 serían un muro. Ver el § de plan-warnings.ts.
   */
  const levelGapByKey = new Map<string, LevelGapCoord>();
  const weekSchedules: Array<{ microcycle_id: string; days: ScheduledDay[] }> = [];

  /**
   * CURSOR DE LA ESCALERA: familia → dónde se quedó la última semana que la usó.
   * Vive SOLO en esta pasada (no se persiste — ver la decisión sobre
   * `athlete_family_progress` en la cabecera del módulo) y se recorre en orden
   * cronológico, así que es reproducible al 100 %.
   *
   * Lleva DOS cosas, no una: el `variationIndex` entregado (el paso por índice
   * de siempre) y el OBJETIVO DE DUREZA al que apuntaba esa semana. El objetivo
   * se acumula aparte de lo entregado a propósito — si la rampa partiera de la
   * dureza ENTREGADA, una celda con meseta (varios peldaños de la misma dureza)
   * se quedaría clavada para siempre: entrega la meseta, vuelve a apuntar a
   * meseta+paso y nunca acumula lo suficiente para salir. Ver el § 3 de
   * select-rung-by-hardness.ts.
   */
  const ladderCursor = new Map<string, { variationIndex: number; targetHardness: number | null }>();
  /**
   * Veces que cada familia ya ha entregado su peldaño MÁS DURO en este plan. Lo
   * usa el cupo de la doctrina (`maxTopRungUses`): el histórico dice que lo más
   * duro de una coordenada sale una mediana de ~2,5 veces al AÑO.
   */
  const topRungUsesByFamily = new Map<string, number>();
  /**
   * EL LEDGER DE LA ROTACIÓN: familia → todos los peldaños que ha entregado en
   * este plan, en orden cronológico. Es lo que la política de rotación necesita
   * y el cursor NO puede dar: la pregunta de una rotación no es "¿dónde me
   * quedé?" (un número) sino "¿qué forma llevo más tiempo sin usar" (la historia
   * entera).
   *
   * Se escribe POR ENTREGA, no por semana — al revés que `ladderCursor`. Es
   * deliberado: dos sesiones de la misma familia la MISMA semana son dos formas
   * distintas del repertorio (no dos escalones), así que la segunda tiene que
   * ver la primera. Es el mismo papel que `usedWorkoutIdsThisWeek` hace dentro
   * de la semana, extendido a la escala del plan.
   *
   * Vive SOLO en esta pasada, igual que el cursor, y se recorre en orden
   * cronológico incluyendo las semanas FUERA del alcance: regenerar media
   * periodización tiene que dar exactamente las mismas formas que regenerarla
   * entera.
   */
  const rotationLedgerByFamily = new Map<string, number[]>();
  /** Telemetría de la escalera y de las políticas (ver AssignResult.hardnessLadder). */
  const hardnessLadder = emptyHardnessLadder();

  // Celdas agrupadas por microciclo: el reparto por días y la ponderación de la
  // carga se hacen POR SEMANA.
  const cellsByMicro = new Map<string, typeof zd>();
  for (const c of zd) {
    if (c.planned_sessions_count <= 0) continue;
    const arr = cellsByMicro.get(c.microcycle_id);
    if (arr) arr.push(c);
    else cellsByMicro.set(c.microcycle_id, [c]);
  }
  // ORDEN CRONOLÓGICO explícito: el cursor de la escalera es estado acumulado,
  // así que recorrer las semanas en el orden en que PostgREST devolvió las filas
  // haría que el peldaño dependiera del orden de la respuesta. Con esto, la
  // semana n siempre ve exactamente las n-1 anteriores.
  const microIdsChrono = [...cellsByMicro.keys()].sort(
    (a, b) => (weekIndexByMicro.get(a) ?? 0) - (weekIndexByMicro.get(b) ?? 0),
  );

  for (const microId of microIdsChrono) {
    let cells = cellsByMicro.get(microId)!;
    const completandoEsta = completarId === microId && completarOcupados != null;
    if (completandoEsta) {
      cells = descontarSesionesExistentes(cells, completarExistentes).casillas;
    }
    const micro = microById.get(microId);
    if (!micro) continue;
    // Fuera del ALCANCE la semana se RECORRE igual (para que el cursor de la
    // escalera vea el plan entero) pero no EMITE nada: ni filas, ni días para la
    // fuerza, ni avisos del scheduler.
    const inScopeWeek = scopeSet.has(microId);
    const isDeloadWeek = deloadByMicro.get(microId) === true;
    const phase = planPhaseFromTrainingPhaseCode(phaseByMeso.get(micro.mesocycle_id));
    // Posición en el mesociclo + semanas de carga del bloque: el paso de dureza
    // de la escalera. Un microciclo huérfano (sin mesociclo conocido) cae a un
    // bloque de una semana — el paso sale igual al recorrido entero, que es el
    // comportamiento más conservador posible: llegar al techo de la fase ya.
    const pos = weekPositions.get(microId) ?? { weekInBlock: 1, weeksInBlock: 1, loadWeeks: 1 };

    // F1 · LESIÓN: celdas de una disciplina EXCLUIDA (`sin:<disc>`) se
    // filtran ANTES de tocar el scheduler — así esas sesiones ni reservan
    // día (el hueco que dejan queda libre para las demás disciplinas, no
    // "ocupado" por una sesión que nunca se va a crear). Hueco DELIBERADO,
    // no un fallo: se cuenta aparte (nunca en `unresolved`) y se avisa.
    const effectiveCells =
      excludedDisciplines && excludedDisciplines.size > 0
        ? cells.filter((c) => {
            const disc = discCodeById.get(c.discipline_id);
            return !(disc != null && excludedDisciplines.has(disc as RestrictionDiscipline));
          })
        : cells;
    if (inScopeWeek && effectiveCells.length !== cells.length) {
      const excludedSet = new Set(effectiveCells);
      for (const c of cells) {
        if (!excludedSet.has(c)) restrictedExcludedCount += c.planned_sessions_count;
      }
    }

    // J1 · DÍA DE CARRERA RESERVADO: los días de evento de ESTA semana se
    // quitan de los asignables ANTES de que el scheduler los vea (nunca son un
    // hueco), y la víspera del evento objetivo viaja blindada (`shieldedDays`:
    // solo la activación corta). Semana sin eventos → `reserva` undefined y
    // los días son EXACTAMENTE los de siempre.
    const reserva = reservasDeCarrera.get(microId);
    const diasReservadosSemana =
      reserva && reserva.diasReservados.length > 0 ? new Set(reserva.diasReservados) : null;
    let weekAvailableDays = diasReservadosSemana
      ? availableDays.filter((d) => !diasReservadosSemana.has(d))
      : availableDays;
    // COMPLETAR: los días que ya tienen algo no reciben nada nuevo.
    if (completandoEsta) weekAvailableDays = weekAvailableDays.filter((d) => !completarOcupados!.has(d));
    if (diasReservadosSemana && weekAvailableDays.length === 0 && !completandoEsta) {
      // Caso extremo: TODOS los días declarados del atleta caen en carrera
      // (p.ej. solo entrena el domingo y el domingo compite). El innegociable
      // es no escribir encima del día del evento, así que la semana se abre a
      // los días no reservados aunque no estén declarados — mejor un día no
      // habitual que un entreno encima de la carrera. Se audita por el canal
      // de siempre (`countPlacementBreaches`/warnings), nunca en silencio.
      weekAvailableDays = ALL_WEEK_DAYS.filter((d) => !diasReservadosSemana.has(d));
    }
    const shieldedDaysSemana = reserva?.diasBlindados ?? [];
    // Días de transición de una carrera que el entrenador marcó «baja volumen
    // e intensidad» (lib/carreras/ventana-de-carrera.ts → reserva).
    const softDaysSemana = reserva?.diasSoloSuaves ?? [];
    const blindadosSemanaSet =
      shieldedDaysSemana.length > 0 ? new Set(shieldedDaysSemana) : null;
    if (inScopeWeek && diasReservadosSemana) semanasConDiaReservado += 1;

    // DÍA de cada sesión con el scheduler REAL (≤1 dura/día, ≥48h entre duras,
    // largas al finde, respeta available_days) — NO `i % 7` (P0 it11: apilaba toda
    // la semana en lunes e ignoraba la disponibilidad).
    const zoneCounts: ZoneCount[] = [];
    for (const c of effectiveCells) {
      const disc = discCodeById.get(c.discipline_id);
      const zone = zoneCodeById.get(c.zone_id);
      if (disc && zone) zoneCounts.push({ discipline: disc, zone, count: c.planned_sessions_count });
    }
    // F6 · la mini semana propia del bloque de esta semana (o ninguna).
    const miniSemana = miniPorMeso.get(micro.mesocycle_id) ?? null;
    const built = buildWeekSchedule({
      zoneCounts,
      phase,
      microcycleType: micro.microcycle_type,
      levelN: repLevelN,
      availableDays: weekAvailableDays,
      pinnedDays,
      miniSemana,
      // F1 · LESIÓN/MATERIAL: días de piscina de la ficha — solo afecta a la
      // colocación de las sesiones de natación (ver build-week-schedule.ts).
      poolDays: poolDaysForSwim,
      // J1: la víspera del evento objetivo, blindada (ver ScheduleConstraints).
      shieldedDays: shieldedDaysSemana,
      // Transición «baja volumen e intensidad»: nada por encima de Z2.
      softDays: softDaysSemana,
    });
    // La semana ya colocada se expone tal cual (ver AssignResult.weekSchedules):
    // es la fuente de "que dias son duros" para la fuerza (fase 2b).
    if (inScopeWeek) weekSchedules.push({ microcycle_id: microId, days: built.days });
    // Avisos del scheduler (dura sin hueco, largas que no caben…) que ANTES se
    // descartaban en silencio (P2 it12): cuéntalos para avisar al coach.
    if (inScopeWeek && built.warnings.length > 0) schedWarningWeeks += 1;

    // Orden canónico de sesiones (el mismo en que se crean) → coordenada + semilla.
    const weekIndex = weekIndexByMicro.get(microId) ?? 0;
    const order: Array<{ c: (typeof cells)[number]; zoneCode: string; discCode: string; objectiveId: number | null; seed: number; isLong: boolean; baseFunction: BaseFunction | null; sesionTipoId?: string }> = [];
    // Contador plano alineado con built.sessions: buildWeekSchedule expande
    // `zoneCounts` (que viene de este MISMO `cells`, mismo orden, mismo conteo
    // por celda — ver zoneCounts arriba) en sesiones 1:1, así que el índice
    // k-ésimo de esta expansión es EXACTAMENTE el k-ésimo de built.sessions.
    // Ahí (y solo ahí) vive el marcador `isLong` (una sesión larga por
    // disciplina-larga y semana) — se reusa aquí en vez de reimplementar la
    // regla de "cuál es la larga".
    let sessionIdx = 0;
    for (const c of effectiveCells) {
      const zoneCode = zoneCodeById.get(c.zone_id) ?? null;
      const discCode = discCodeById.get(c.discipline_id) ?? null;
      if (!zoneCode || !discCode) continue;
      // NIVEL DE SU DISCIPLINA (no la media del atleta): un N9 en nado y N3 en
      // carrera ya no recibe N6 en las dos.
      const obj = deriveSessionObjective({ discipline: discCode, zone: zoneCode, phase, microcycleType: micro.microcycle_type, levelN: levelNFor(discCode) });
      const objectiveId = objectiveIdByCode.get(obj.objectiveCode) ?? null;
      for (let i = 0; i < c.planned_sessions_count; i++) {
        // Salvaguarda: solo confía en el flag si la ocurrencia de built.sessions
        // coincide en (disciplina, zona) — si el alineamiento posicional se
        // rompiera alguna vez (refactor futuro), esto falla a "no es la larga"
        // en vez de aplicar el override a la sesión equivocada.
        const bs = built.sessions[sessionIdx];
        const isLong = bs?.isLong === true && bs.discipline === discCode && bs.zone === zoneCode;
        // SEMILLA ÚNICA POR SESIÓN DE LA SEMANA (P0 "dos días el mismo
        // entreno"): antes era `weekIndex + i*37` con `i` reiniciado a 0 en
        // CADA celda, así que la PRIMERA sesión de CADA celda de la semana
        // (Z1, Z2, Z4…) compartía semilla — con un tier de un único candidato,
        // o con degradeToNeighbor repitiendo la llamada exacta de la celda
        // vecina, dos celdas DISTINTAS podían resolver al MISMO workout.
        // `sessionIdx` es el contador GLOBAL de la semana (todas las celdas,
        // ver el comentario de más arriba sobre el alineamiento con
        // built.sessions), así que cada sesión de la semana pide una semilla
        // propia. Sigue siendo determinista (mismo plan ⇒ misma semilla).
        // LA FUNCIÓN DE LA BASE, tomada de `built.sessions` y no re-derivada:
        // allí es donde se sabe si ESTA sesión es la larga de la semana. El
        // `deriveSessionObjective` de arriba se llama una vez por CELDA, antes
        // de conocer `isLong`, así que nunca podía producir `salida_larga` — la
        // función se perdía aquí incluso antes de llegar al catálogo.
        const baseFunction = bs?.baseFunction ?? null;
        // F6 · una sesión de la mini semana trae SU objetivo (tipo + carácter,
        // derivado en `buildWeekSchedule`), no el de la celda; las demás, el
        // de siempre (decisión 17).
        const sesionTipoId = bs?.sesionTipoId != null && bs.discipline === discCode && bs.zone === zoneCode ? bs.sesionTipoId : undefined;
        const objectiveIdDeLaSesion =
          sesionTipoId != null && bs?.objectiveCode ? (objectiveIdByCode.get(bs.objectiveCode) ?? null) : objectiveId;
        order.push({ c, zoneCode, discCode, objectiveId: objectiveIdDeLaSesion, seed: weekIndex + sessionIdx * 37, isLong, baseFunction, sesionTipoId });
        sessionIdx++;
      }
    }
    // Resolver cada sesión → zona ENTREGADA (generado o no) para ponderar la carga
    // por lo REAL, no lo prescrito. Se resuelve ANTES de repartir días para que una
    // sesión SIN resolver no "gaste" el día de otra de la misma clave (consumo lazy,
    // no eager — P2 it13; dormido hoy porque unresolved=0, pero correcto).
    const placed: Array<{
      zoneCode: string;
      discCode: string;
      deliveredZone: string;
      discId: number;
      /** PATH B: `null` = sesión GENERADA, no está en el catálogo (no hay id que enlazar). */
      workoutId: number | null;
      estimatedTss: number | null;
      generated: boolean;
      restrictionCapped: boolean;
      day: number;
      isLong: boolean;
      /** F6 · la sesión tipo de la mini semana de la que sale (ausente = sin mini semana). */
      sesionTipoId?: string;
      /**
       * Dosis EN TIEMPO de la pieza servida (`workout_blocks.
       * target_duration_seconds`). `null` = se mide en metros o es generada.
       * La usa el reparto del presupuesto de la semana (paso 4).
       */
      catalogDurationS: number | null;
      /** PATH B: la sesión generada, para escribirla en `custom_description`. */
      generatedSession?: GeneratedSession;
      /**
       * J5 · nivel por ENCIMA del tope hacia arriba (`res.levelExceededUp`):
       * la nota debe decir la VERDAD («nivel N10 servido a un N3»), no el
       * genérico «adaptado de Zx para Zx». Solo camino catálogo/adaptado.
       */
      levelExceededUp?: boolean;
      /** Nivel N realmente entregado (del bloque) — para la nota de J5. */
      deliveredLevelN?: number | null;
      /** Nivel N pedido (el del atleta en esa disciplina) — para la nota. */
      requestedLevelN?: number;
    }> = [];
    // Cuántas veces ha salido ya cada familia ESTA semana → desplazamiento de
    // variedad dentro del peldaño de la semana (ver `stepLadderByIndex`).
    const familyOccurrenceThisWeek = new Map<string, number>();
    // Peldaño (y objetivo de dureza) que la semana fija para cada familia. Se
    // aplica al cursor UNA sola vez por semana (R1: un peldaño por semana), al
    // terminar la semana, para que la segunda sesión de la misma familia no
    // cuente como otro escalón.
    const weekRungByFamily = new Map<string, { variationIndex: number; targetHardness: number | null }>();
    /** Familias que esta semana han entregado su peldaño más duro (cupo anual). */
    const topRungThisWeek = new Set<string>();
    // GUARDA ANTI-DUPLICADO DE LA SEMANA (P0 "dos días el mismo entreno"):
    // workoutId FINALES (tras la escalera) ya entregados esta MISMA semana —
    // resolveOrGenerate ya filtra por disciplina/zona antes de mirar esta
    // lista, así que compartirla entre disciplinas es inofensivo y más simple
    // que una guarda por disciplina. Se reinicia en CADA semana (declarada
    // dentro de este `for microId`): solo protege colisiones DENTRO de la
    // semana, nunca entre semanas (ahí la variedad ya la dan `variationSeed` +
    // la escalera). ARRANCA con los workouts NO-PLANIFICADOS que sobreviven
    // en esta semana (completadas/skipped — invisibles para el resto del
    // flujo): el motor no debe volver a servir lo que el atleta ya hizo.
    const usedWorkoutIdsThisWeek = new Set<number>(survivorWorkoutIdsByMicro.get(microId) ?? []);
    for (const o of order) {
      // F1 · LESIÓN: tope de zona (`tope_zona`) para la disciplina de ESTA
      // sesión. `undefined` = sin tope, comportamiento idéntico a siempre.
      const zoneCap = zoneCapByDiscipline?.get(o.discCode as RestrictionDiscipline);
      const maxZoneNumber = zoneCap != null ? zoneNum(zoneCap) : undefined;
      const capExceeded = maxZoneNumber != null && zoneNum(o.zoneCode) > maxZoneNumber;
      // PATH B · el hook SOLO entra en las semanas del ALCANCE: las de fuera se
      // recorren para mover el cursor de la escalera y sus filas se tiran, así
      // que generar en ellas sería quemar llamadas de LLM para nada.
      const res = await resolveOrGenerateAsync(
        index,
        o.c.discipline_id,
        o.c.zone_id,
        o.zoneCode,
        levelIdFor(o.discCode),
        o.objectiveId,
        o.seed,
        {
          ...(inScopeWeek && budgetedGenerateOnMiss
            ? { generateOnMiss: budgetedGenerateOnMiss }
            : {}),
          minZone: options?.generateOnMissMinZone ?? PATH_B_MIN_ZONE,
          excludeWorkoutIds: usedWorkoutIdsThisWeek,
          // La función viaja con el encargo hasta el generador (ver
          // `GenerateOnMissCoord.baseFunction`): un encargo de Z1 llegaba sin
          // decir si era un regenerativo o una salida larga.
          ...(o.baseFunction != null ? { baseFunction: o.baseFunction } : {}),
          ...(maxZoneNumber != null ? { maxZoneNumber } : {}),
        },
      );
      // Los contadores que ve el coach cuentan SOLO su alcance: recorrer las
      // semanas de fuera es un detalle interno de la escalera, no puede cambiar
      // el informe de "he generado N / no he podido resolver M".
      if (!res) {
        if (inScopeWeek) {
          // Hueco por RESTRICCIÓN (ni al tope de zona permitido había
          // contenido) vs. hueco por CATÁLOGO POBRE (`unresolved`, ajeno a
          // la ficha): causas distintas, contadores distintos — el coach
          // necesita saber CUÁL es para saber qué arreglar.
          if (capExceeded) restrictedZoneCapGapCount += 1;
          else unresolved += 1;
        }
        continue;
      }
      // Contenido REAL servido por debajo del tope pedido: no es "generado"
      // en el sentido de contenido_generado (el hueco no es del catálogo,
      // es del tope de zona de la lesión) — se cuenta y marca aparte.
      const restrictionCapped = capExceeded;

      // ── PATH B · SESIÓN GENERADA ON-DEMAND ──────────────────────────────
      // No pasa por la escalera, y no es un olvido: una sesión generada no
      // está en el catálogo, así que no tiene familia, ni peldaños hermanos,
      // ni dureza medida contra la que escalar. Va directa al reparto de días
      // con la zona CORRECTA (la pedida), que es exactamente lo que este
      // camino compra: en vez de un Z3 haciendo de Z4, un Z4 de verdad.
      if (res.source === "generated" && res.generatedSession) {
        generatedNew += 1;
        placed.push({
          zoneCode: o.zoneCode,
          discCode: o.discCode,
          // La ENTREGADA es la PEDIDA: la carga por sesión se pondera por la
          // zona correcta, sin el descuento que se aplicaba al degradar.
          deliveredZone: res.generatedSession.zoneCode || o.zoneCode,
          discId: o.c.discipline_id,
          workoutId: null,
          estimatedTss: res.generatedSession.estimatedTss,
          generated: true,
          restrictionCapped: false,
          day: 0,
          isLong: o.isLong,
          sesionTipoId: o.sesionTipoId,
          catalogDurationS: null,
          generatedSession: res.generatedSession,
        });
        continue;
      }
      // Defensivo: fuera del caso 'generated', el resolver SIEMPRE trae bloque.
      if (!res.block) continue;

      // ── LA ESCALERA POR DUREZA ──────────────────────────────────────────
      // `resolveOrGenerate` ya decidió la COORDENADA (y con ella la familia,
      // rotando entre las disponibles: la variedad se conserva). Aquí solo se
      // corrige QUÉ PELDAÑO de esa familia toca — y desde D4.3 eso se decide por
      // OBJETIVO DE DUREZA (`workouts.hardness`), no avanzando un índice:
      //
      //   · cada semana de carga sube la dureza objetivo un PASO, y el paso es
      //     el recorrido que la fase permite dividido entre las semanas de carga
      //     del mesociclo (una celda con recorrido 0,05 no puede "subir" lo que
      //     una de 0,38, que es lo que el índice hacía);
      //   · la descarga BAJA de dureza de verdad, no solo de índice;
      //   · en base no se toca lo más duro (techo por fase) y el peldaño tope se
      //     reserva para pico, con cupo.
      //
      // Sin familia, con un solo peldaño, o con la celda sin dureza medida, se
      // respeta lo que eligió la rotación / el paso por índice de siempre —
      // `selectRungByHardness` lo declara en su `mode`/`reason`.
      let block = res.block;
      const familyId = block.familyId;
      // 0 = sin familia; 1 = familia de una única variación; >1 = escalera
      // utilizable. Se mide SIEMPRE (no solo cuando engancha la escalera) para
      // el aviso de "bloque sin escalera" de más abajo.
      let rungCount = 0;
      if (familyId != null) {
        const rungs = collectFamilyRungs(index, block);
        rungCount = rungs.length;
        if (rungs.length > 1) {
          const occurrence = familyOccurrenceThisWeek.get(familyId) ?? 0;
          const cursor = ladderCursor.get(familyId);
          // SIEMPRE se parte del cursor de la semana ANTERIOR (nunca del peldaño
          // que acaba de salir): así la 2ª sesión de la misma familia esta
          // semana calcula la MISMA base y solo se desplaza por `occurrence`.
          // Un peldaño por semana (R1), no uno por sesión.
          // …y desde que el catálogo declara QUÉ ES cada celda
          // (`progression_semantics`), el peldaño no lo elige siempre la rampa:
          // `selectRungBySemantics` bifurca por dirección y por volumen (rampa /
          // rotación / creciente), y sin semántica utilizable cae a la rampa de
          // siempre. La semántica viaja en el bloque que resolvió la coordenada,
          // que es el de ESTA celda (familia × nivel).
          let ledger = rotationLedgerByFamily.get(familyId);
          if (!ledger) {
            ledger = [];
            rotationLedgerByFamily.set(familyId, ledger);
          }
          const sel = selectRungBySemantics({
            rungs,
            deload: isDeloadWeek,
            phase,
            loadWeeksInBlock: pos.loadWeeks,
            weekInBlock: pos.weekInBlock,
            previousVariationIndex: cursor?.variationIndex ?? null,
            previousTargetHardness: cursor?.targetHardness ?? null,
            topRungUses: topRungUsesByFamily.get(familyId) ?? 0,
            occurrence,
            cellHardnessSpan: block.hardnessSpan ?? null,
            semantics: block.progressionSemantics ?? null,
            recentVariationIndexes: ledger,
            // LA MISMA semilla por ordinal de sesión que ya usa la rotación de
            // coordenada (`o.seed`): así dos celdas distintas de la misma semana
            // entran por formas distintas y regenerar el plan da lo mismo.
            seed: o.seed,
          });
          if (sel) {
            block = sel.rung;
            familyOccurrenceThisWeek.set(familyId, occurrence + 1);
            weekRungByFamily.set(familyId, {
              variationIndex: sel.weekVariationIndex,
              targetHardness: sel.weekTargetHardness,
            });
            if (sel.usedTopRung) topRungThisWeek.add(familyId);
            // El ledger se escribe SIEMPRE (no solo en política rotación): si el
            // coach re-etiqueta una celda a `rotacion` a mitad de plan, la
            // historia previa ya está ahí y la rotación arranca sabiendo qué se
            // usó. Cuesta un push por sesión.
            ledger.push(sel.rung.variationIndex!);
            // Telemetría honesta SOLO del alcance (recorrer las semanas de fuera
            // es un detalle interno de la escalera, igual que con `generated`).
            if (inScopeWeek) {
              hardnessLadder.byPolicy[sel.policy] += 1;
              if (sel.rotationRepeat) hardnessLadder.rotationRepeats += 1;
              if (sel.mode === "hardness") {
                hardnessLadder.byHardness += 1;
                if (sel.step != null && sel.deviation != null && Math.abs(sel.deviation) > sel.step) {
                  hardnessLadder.offTarget += 1;
                }
                if (sel.advancedHardness === false) hardnessLadder.stalled += 1;
              } else if (sel.mode === "index") {
                hardnessLadder.byIndex += 1;
              }
              // `mode:"rotacion"` no cuenta ni como dureza ni como índice: no es
              // una escalera. Su cuenta vive en `byPolicy.rotacion`.
            }
          }
        }
      }

      // `restrictionCapped` implica `res.generated` (degradeToNeighbor
      // SIEMPRE lo marca así), pero NUNCA debe sumar al contador
      // compartido `generated`/`contenido_generado`: son causas distintas
      // (tope de zona de una lesión vs. hueco real del catálogo) y
      // conflarlas mentiría sobre CUÁL es el problema.
      if (res.generated && !restrictionCapped && inScopeWeek) generated += 1;
      if (restrictionCapped && inScopeWeek) restrictedZoneCappedCount += 1;

      // ── AVISO: BLOQUE SIN ESCALERA / ENTRENO REPETIDO ───────────────────
      // Dos síntomas de la MISMA raíz (poca profundidad de catálogo en esta
      // coordenada): un bloque que no puede subir de peldaño en semana de
      // TRABAJO, y una sesión que tuvo que repetir un entreno ya usado esta
      // semana porque la exclusión de arriba agotó todos los tiers. Ver
      // `noLadderBlockWarning` / `repeatedWorkoutWarning` (plan-warnings.ts).
      //
      // La cuenta se PARTE por zona: en Z1/Z2 un solo peldaño NO es un hueco
      // (`ZONAS_SIN_ESCALERA_POR_DISENO`, doctrina-escalera.md §2.9 — son
      // rodajes y la dosis la pone la semana), y contarlas juntas hacía que la
      // cabecera del plan gritara por lo que la pestaña «Progresiones»
      // declara correcto tres líneas más allá.
      if (inScopeWeek) {
        if (!isDeloadWeek && rungCount <= 1) {
          if (esZonaSinEscaleraPorDiseno(block.zoneCode || o.zoneCode)) {
            noLadderByDesignCount += 1;
          } else {
            noLadderCount += 1;
          }
        }
        if (res.repeated) repeatedCount += 1;
      }

      // ── BRECHA DE NIVEL ─────────────────────────────────────────────────
      // `resolveCatalogWorkout` cae al nivel que HAYA cuando la biblioteca no
      // tiene esa (disciplina, zona) al nivel del atleta (sus tiers 3 y 4 no
      // filtran por nivel). Se anota la brecha para que el coach la vea; el
      // comportamiento NO cambia. Solo el fallback de NIVEL: el de ZONA
      // (`res.generated`) ya se cuenta arriba y tiene su aviso propio
      // (`contenido_generado`), y ahí el nivel es un efecto secundario del
      // hueco de zona, no un hueco de nivel de esa coordenada.
      if (inScopeWeek && !res.generated) {
        const requestedLevelN = levelNFor(o.discCode);
        const assignedLevelN = nByLevelId.get(block.levelId);
        if (assignedLevelN != null && Math.abs(assignedLevelN - requestedLevelN) >= LEVEL_GAP_MIN) {
          const key = `${o.discCode}|${o.zoneCode}|${assignedLevelN}`;
          const prev = levelGapByKey.get(key);
          if (prev) prev.count += 1;
          else
            levelGapByKey.set(key, {
              discipline: o.discCode,
              zone: o.zoneCode,
              requestedLevelN,
              assignedLevelN,
              count: 1,
              hasFamily: block.familyId != null,
            });
        }
      }

      placed.push({
        zoneCode: o.zoneCode,
        discCode: o.discCode,
        deliveredZone: block.zoneCode || o.zoneCode,
        discId: o.c.discipline_id,
        workoutId: block.workoutId,
        estimatedTss: block.estimatedTss,
        generated: res.generated,
        restrictionCapped,
        day: 0,
        isLong: o.isLong,
        sesionTipoId: o.sesionTipoId,
        catalogDurationS: block.targetDurationS ?? null,
        // J5: si el nivel entregado quedó por encima del tope, la nota de
        // abajo lo cuenta con el nivel REAL del bloque, no con la zona.
        levelExceededUp: res.levelExceededUp === true,
        deliveredLevelN: nByLevelId.get(block.levelId) ?? null,
        requestedLevelN: levelNFor(o.discCode),
      });
      // Marca el workout FINAL (post-escalera: si hubo peldaño, el de la
      // escalera; si no, el que devolvió resolveOrGenerate) como usado para
      // que la SIGUIENTE sesión de esta MISMA semana no pueda repetirlo salvo
      // que ya no quede ninguna otra opción (ver `resolveOrGenerate`).
      usedWorkoutIdsThisWeek.add(block.workoutId);
    }
    // Cierre de la semana: cada familia que salió avanza (o retrocede) UN
    // peldaño, y se contabiliza una sola vez si esa semana usó su peldaño más
    // duro (el cupo es por SEMANA, igual que el escalón: dos sesiones de la
    // misma familia la misma semana no gastan dos veces).
    for (const [familyId, rung] of weekRungByFamily) ladderCursor.set(familyId, rung);
    for (const familyId of topRungThisWeek) {
      topRungUsesByFamily.set(familyId, (topRungUsesByFamily.get(familyId) ?? 0) + 1);
    }
    // Semana fuera del alcance: ya ha cumplido su único papel (mover el cursor
    // de la escalera). No se le reparten días ni se le crean filas.
    if (!inScopeWeek) continue;
    // J1 · sin NINGÚN día asignable (imposible salvo plan de 7 días de
    // carrera): mejor una semana sin filas —con su aviso del scheduler ya
    // contado en schedWarningWeeks— que un entreno encima de un evento.
    if (weekAvailableDays.length === 0) continue;
    // Días del scheduler repartidos SOLO sobre las sesiones RESUELTAS (assignDays: puro/testeable).
    // `allowedDays` por sesión: los días de piscina de la ficha solo acotan la
    // NATACIÓN (mismo criterio que buildWeekSchedule). Sin esto, el desborde
    // podía mandar un nado a un día sin piscina.
    const allowedDaysBySession = placed.map((p) =>
      p.discCode === "natacion" && poolDaysForSwim && poolDaysForSwim.length > 0
        ? poolDaysForSwim
        : null,
    );
    const days = assignDays(
      built.days,
      placed.map((p) => ({ discipline: p.discCode, zone: p.zoneCode, isLong: p.isLong, sesionTipoId: p.sesionTipoId })),
      // J1: el pool del desborde son los días de la semana SIN los reservados
      // — el día del evento no existe ni para el desborde.
      weekAvailableDays,
      {
        maxSessionsPerDay: DEFAULT_MAX_SESSIONS_PER_DAY,
        allowedDaysBySession,
        shieldedDays: shieldedDaysSemana,
        softDays: softDaysSemana,
      },
    );
    placed.forEach((p, k) => { p.day = days[k]!; });

    // Transición «baja volumen e intensidad»: si aun así cayó algo por encima
    // de Z2 (la semana no tenía otro día), se dice — nunca en silencio.
    if (softDaysSemana.length > 0) {
      for (const d of softDaysSemana) {
        const sesiones = placed.filter((p) => p.day === d && !cabeEnDiaDeTransicionSuave(p.zoneCode));
        if (sesiones.length === 0) continue;
        if (avisosTransicionSuave.length >= 6) break;
        avisosTransicionSuave.push(
          `${formatShortDate(shiftIso(micro.week_start, d - 1))} es de transición «baja volumen e intensidad» y lleva ${sesiones
            .map((s) => `${s.discCode} ${s.zoneCode}`)
            .join(" + ")}: no quedaba otro día esa semana. Nada debería pasar de Z${TRANSICION_ZONA_MAX}.`,
        );
      }
    }

    // J1 · VÍSPERA DE EVENTO B/C: no se bloquea (un B se corre a menudo como
    // entreno), pero si aterrizó algo que no es una activación suave, se
    // cuenta para el coach — mismo espíritu que placementBreaches.details.
    if (reserva && reserva.visperasIntermedias.length > 0) {
      for (const v of reserva.visperasIntermedias) {
        const sesiones = placed.filter(
          (p) => p.day === v.day && !esActivacionDeVispera(p.zoneCode, p.isLong),
        );
        if (sesiones.length === 0) continue;
        if (avisosVisperaIntermedia.length >= 6) break;
        avisosVisperaIntermedia.push(
          `La víspera del evento ${v.priority} «${v.eventName}» (${formatShortDate(v.eventDate)}) lleva ${sesiones
            .map((s) => `${s.discCode} ${s.zoneCode}${s.isLong ? " (larga)" : ""}`)
            .join(" + ")} — revísala si quieres que llegue fresco.`,
        );
      }
    }

    // AUDITORÍA DEL RESULTADO (no de la intención): qué reglas quedan rotas en
    // los días que de verdad se van a escribir. Sustituye al recuento mudo de
    // "semanas con aviso": aquí ya se sabe el día y el motivo.
    // F6: lo que su mini semana puso en ese día (y allí quedó) no cuenta como
    // regla rota por juntar duras de deportes distintos ni por pasar del tope
    // de sesiones (decisiones 10 y 11); lo del mismo deporte, sí.
    const diaDeLaSesionTipo = new Map((miniSemana ?? []).map((s) => [s.id, s.dia] as const));
    const weekPlaced: PlacedSession[] = placed.map((p, k) => ({
      discipline: p.discCode,
      zone: p.zoneCode,
      day: p.day,
      allowedDays: allowedDaysBySession[k],
      fijadaPorLaMiniSemana: p.sesionTipoId != null && diaDeLaSesionTipo.get(p.sesionTipoId) === p.day,
    }));
    const weekBreaches = countPlacementBreaches(weekPlaced, {
      maxSessionsPerDay: DEFAULT_MAX_SESSIONS_PER_DAY,
    });
    placementBreaches.twoHardSameDay += weekBreaches.twoHardSameDay;
    placementBreaches.overCapacity += weekBreaches.overCapacity;
    placementBreaches.strengthWithHard += weekBreaches.strengthWithHard;
    placementBreaches.sameSystemTooClose += weekBreaches.sameSystemTooClose;
    placementBreaches.outsideAllowedDays += weekBreaches.outsideAllowedDays;
    for (const d of weekBreaches.details) {
      if (placementBreaches.details.length < 6) {
        placementBreaches.details.push(`semana del ${micro.week_start} — ${d}`);
      }
    }
    // La semana REAL (después del desborde), no la que el scheduler propuso:
    // es la que `assignStrengthSessions` usa para esquivar los días duros, y
    // usar la propuesta hacía que la fuerza esquivara días que no eran.
    if (inScopeWeek) {
      const finalByDay = new Map<number, ScheduledDay>();
      for (const p of placed) {
        const entry = finalByDay.get(p.day);
        const session = { discipline: p.discCode, zone: p.zoneCode };
        if (entry) entry.sessions.push(session);
        else finalByDay.set(p.day, { day: p.day, sessions: [session] });
      }
      const idx = weekSchedules.findIndex((w) => w.microcycle_id === microId);
      const finalDays = [...finalByDay.values()].sort((a, b) => a.day - b.day);
      if (idx >= 0) weekSchedules[idx] = { microcycle_id: microId, days: finalDays };
      else weekSchedules.push({ microcycle_id: microId, days: finalDays });
    }

    // (3) Carga por sesión ponderada por la zona ENTREGADA (un Z3 servido para un
    //     Z4 pesa como Z3, no como Z4 — el número no miente) sobre el target_tss.
    const totalW = placed.reduce((sum, p) => sum + sessWeight(p.deliveredZone, microId, p.discId), 0);

    // (4) LAS HORAS DE LA SEMANA LAS PONE EL PRESUPUESTO (duracion-al-
    //     presupuesto.ts, barrido funcional 13-oct): antes solo la larga se
    //     medía contra las horas de su disciplina; el resto heredaba la dosis
    //     del catálogo, indexada al NIVEL, y el calendario sumaba el doble que
    //     la Foto. Por disciplina: la calidad (Z3+), los metros y la víspera
    //     se quedan como están; los rodajes Z1/Z2 y la larga reparten lo que
    //     queda. Lo que el entrenador ya tenía en la semana (completar)
    //     también ocupa presupuesto.
    const plannedDurationByIdx = new Map<number, number | null>();
    // F6 · LAS DURACIONES DE LA MINI SEMANA (§5.8, `repartirLasHoras`): las
    // suyas mandan (bajadas por la descarga, decisión 6), las que no tienen las
    // reparte el sistema con las horas del mapa de esta semana. Entran como
    // FIJAS en el reparto de abajo: lo que la Foto traiga de más se ajusta a lo
    // que quede.
    const duracionMini = new Map<string, number>();
    if (miniSemana) {
      semanasConMiniSemana += 1;
      if (resumenDeLaMiniSemana(miniSemana).diasDeMas > 0) semanasConDiasDeMas += 1;
      const presupuestoPorDeporteS: Partial<Record<"natacion" | "ciclismo" | "carrera", number>> = {};
      const largaPorDeporteS: Partial<Record<"natacion" | "ciclismo" | "carrera", number>> = {};
      let presupuestoTotalS: number | undefined = 0;
      for (const d of ["natacion", "ciclismo", "carrera"] as const) {
        if (!miniSemana.some((s) => s.disciplina === d)) continue;
        const discId = discIdByCode.get(d);
        const b = discId != null ? budgetSByMicroDisc.get(`${microId}|${discId}`) : undefined;
        if (b != null) {
          presupuestoPorDeporteS[d] = b;
          if (presupuestoTotalS != null) presupuestoTotalS += b;
        } else presupuestoTotalS = undefined; // Sin horas de un deporte no se comprueba el tope.
        const larga = longTargetIndex.get(`${microId}|${d}`);
        if (larga != null && larga > 0) largaPorDeporteS[d] = larga;
      }
      const d = duracionesDeLaMiniSemana({
        sesiones: miniSemana,
        presupuestoTotalS: presupuestoTotalS != null && presupuestoTotalS > 0 ? presupuestoTotalS : undefined,
        presupuestoPorDeporteS,
        largaPorDeporteS,
        descarga: isDeloadWeek
          ? { factor: factorDeDescarga(pos.loadWeeks, ajusteDeDescargaPorMeso.get(micro.mesocycle_id) ?? null) }
          : null,
      });
      for (const [id, s] of d.porSesion) duracionMini.set(id, s);
      if (d.excesoS > 0) semanasQueSePasanDelMapa += 1;
    }
    {
      const idxByDisc = new Map<number, number[]>();
      placed.forEach((p, k) => {
        const arr = idxByDisc.get(p.discId);
        if (arr) arr.push(k);
        else idxByDisc.set(p.discId, [k]);
      });
      const existentesSemana = microId === completarId ? completarExistentes : [];
      for (const [discId, idxs] of idxByDisc) {
        const vispera = new Map<number, number>();
        const deLaMiniPorIdx = new Map<number, number>();
        const sesiones: SesionAlPresupuesto[] = idxs.map((k) => {
          const p = placed[k]!;
          const longS = resolveLongDurationOverride(p.isLong, microId, p.discCode, longTargetIndex);
          if (blindadosSemanaSet?.has(p.day)) {
            // J1 · lo que cae en la VÍSPERA BLINDADA es la activación: su
            // duración se TOPA por doctrina (`VISPERA_ACTIVACION_TOPE_MIN`, a
            // calibrar por el coach) — recorta el default del catálogo sin
            // tocar el contenido compartido. Fija: no entra en el reparto.
            const topeS = Math.min(longS ?? VISPERA_ACTIVACION_TOPE_MIN * 60, VISPERA_ACTIVACION_TOPE_MIN * 60);
            vispera.set(k, topeS);
            return { papel: "fija", segundos: topeS };
          }
          // F6: la de su mini semana es fija (la suya o la que repartió el sistema).
          const deLaMini = p.sesionTipoId != null ? duracionMini.get(p.sesionTipoId) : undefined;
          if (deLaMini != null) {
            deLaMiniPorIdx.set(k, deLaMini);
            return { papel: "fija", segundos: deLaMini };
          }
          if (longS != null) {
            return {
              papel: "larga",
              objetivoS: longS,
              techoS: longCeilingIndex.get(`${microId}|${p.discCode}`) ?? null,
            };
          }
          if (!p.generatedSession && esZonaSinEscaleraPorDiseno(p.deliveredZone)) {
            return { papel: "suave", segundos: p.catalogDurationS };
          }
          return { papel: "fija", segundos: p.catalogDurationS };
        });
        const yaPuestas: SesionAlPresupuesto[] = existentesSemana
          .filter((e) => e.discipline_id === discId)
          .map((e) => ({ papel: "fija", segundos: e.segundos }));
        const reparto = repartirPresupuestoDeLaSemana(
          budgetSByMicroDisc.get(`${microId}|${discId}`) ?? null,
          [...sesiones, ...yaPuestas],
        );
        idxs.forEach((k, j) => {
          plannedDurationByIdx.set(k, vispera.get(k) ?? deLaMiniPorIdx.get(k) ?? reparto[j] ?? null);
        });
      }
    }

    for (const [placedIdx, p] of placed.entries()) {
      const perSessionTss = micro.target_tss != null && totalW > 0
        ? Math.round((micro.target_tss * sessWeight(p.deliveredZone, microId, p.discId)) / totalW)
        : p.estimatedTss;
      // Duración del PLAN para esta sesión (paso 4): la larga escala con la
      // DISTANCIA del objetivo (it13), los rodajes reparten el presupuesto de
      // la semana, la víspera se topa. `null` = manda la del catálogo. Nunca
      // se toca el contenido compartido (workout_blocks es multi-atleta).
      const plannedDurationS = plannedDurationByIdx.get(placedIdx) ?? null;
      // F1 · LESIÓN: el tope de zona tiene su PROPIO marcador — el motivo es
      // la ficha del atleta, no un hueco de catálogo, y el coach necesita
      // distinguir los dos para saber qué acción tomar (ver
      // RESTRICTION_ADAPTED_MARKER más arriba).
      // J5 · NIVEL POR ENCIMA DEL TOPE: cuando el motivo real del marcado es
      // el NIVEL (`levelExceededUp` — p.ej. carrera Z5 que solo existe en
      // N10 para un N8), la nota dice ESO («nivel N10 servido a un N8»), no
      // el genérico «adaptado de Z5 para Z5» que era mentira. Si ADEMÁS hubo
      // cambio de zona, se cuentan las dos causas.
      const nivelNota =
        p.levelExceededUp && p.deliveredLevelN != null
          ? `nivel N${p.deliveredLevelN} servido a un N${p.requestedLevelN} (el catálogo no tiene esa coordenada en un nivel más cercano)`
          : null;
      const customDescription = p.generatedSession
        ? // PATH B: la sesión ENTERA, en la notación del coach, dentro de la
          // asignación. Empieza por `GENERATED_NEW_MARKER` (que a su vez
          // empieza por `GENERATED_MARKER`), así que entra en la cola "Por
          // validar" por el camino que ya existe y el motor la reconoce como
          // suya en la siguiente pasada.
          buildGeneratedSessionNote({
            session: p.generatedSession,
            disciplineCode: p.discCode,
            zoneCode: p.zoneCode,
          })
        : p.restrictionCapped
          ? `${RESTRICTION_ADAPTED_MARKER} pedía ${p.zoneCode} y se sirvió ${p.deliveredZone} — tope de zona de la ficha del atleta, pendiente de validación del coach`
          : p.generated
            ? nivelNota && p.deliveredZone === p.zoneCode
              ? `⚙ GENERADO: ${nivelNota} — pendiente de validación del coach`
              : nivelNota
                ? `⚙ GENERADO: adaptado de ${p.deliveredZone} para ${p.zoneCode} y ${nivelNota} — carga estimada según ${p.deliveredZone}, pendiente de validación del coach`
                : `⚙ GENERADO: adaptado de ${p.deliveredZone} para ${p.zoneCode} — carga estimada según ${p.deliveredZone}, pendiente de validación del coach`
            : null;
      rows.push({
        microcycle_id: microId,
        workout_id: p.workoutId,
        scheduled_date: shiftIso(micro.week_start, p.day - 1),
        status: "planned",
        planned_tss: perSessionTss,
        planned_duration_s: plannedDurationS,
        custom_description: customDescription,
        isGeneratedRow: p.generated,
      });
    }
  }

  // ── Idempotencia SIN pérdida de trabajo (§P0 de la cabecera) ───────────────
  // 1-2. `existing` (solo filas PLANIFICADAS: las completadas nunca entran —
  //    si el atleta ya lo hizo, no se pisa) ya se cargó y separó por PROPIEDAD
  //    al inicio (`engineOwned` / `survivors`), en la MISMA pasada que sembró
  //    el anti-duplicado semanal. Entre aquella carga y este punto no se
  //    escribe en workout_assignments, así que la foto sigue siendo válida.

  // 3. Borra lo del motor por ID (no por microciclo): lo que no está en la
  //    lista no se puede perder ni por un where mal escrito.
  for (let i = 0; i < engineOwned.length; i += 200) {
    const ids = engineOwned.slice(i, i + 200).map((r) => r.id);
    const { error: delErr } = await supabase.from("workout_assignments").delete().in("id", ids);
    if (delErr) return { ok: false, error: delErr.message };
  }

  // 4. ANTI-DUPLICADO: no siembres encima de un hueco (microciclo, fecha,
  //    workout) que ya ocupa una asignación preservada. Es lo que mantiene la
  //    idempotencia cuando el motor NO pudo reconocer una fila suya (ver el
  //    "límite conocido" de isEngineSeededAssignment) y lo que evita duplicar
  //    el mismo entreno el mismo día que el coach ya lo puso a mano.
  const occupied = new Set([
    ...survivors.map((r) => `${r.microcycle_id}|${r.scheduled_date}|${r.workout_id ?? ""}`),
    // Las filas NO planificadas (completed/skipped/…) también ocupan su hueco:
    // sin esto, una sesión COMPLETADA era invisible aquí y el motor podía
    // sembrar su mismo (fecha, workout) encima.
    ...nonPlannedRows.map((r) => `${r.microcycle_id}|${r.scheduled_date}|${r.workout_id ?? ""}`),
  ]);
  // GUARDA DEL PASADO — la otra mitad del grano de día: en la semana EN CURSO
  // no se ESCRIBE ninguna fila en un día ya vivido (hoy incluido como plan,
  // ayer historia — mismo criterio que el borrado de arriba y que el duplicado
  // de actions.ts). El scheduler reparte la semana entera; lo que caiga en
  // días vividos simplemente no se materializa, y se cuenta.
  const rowsDelPlan = rows.filter((r) => {
    // COMPLETAR: aunque el scheduler desborde a un día ocupado, ahí no se
    // escribe. Lo suyo manda; la sesión que no cabe, no entra.
    if (
      completarOcupados != null &&
      r.microcycle_id === completarId &&
      completarOcupados.has(dayOffsetInWeek(microById.get(r.microcycle_id)!.week_start, r.scheduled_date) + 1)
    ) {
      return false;
    }
    if (!isDateLived(r.scheduled_date, today)) return true;
    diasVividosSet.add(r.scheduled_date);
    return false;
  });
  const rowsToInsert = occupied.size === 0
    ? rowsDelPlan
    : rowsDelPlan.filter(
        (r) =>
          // PATH B: una sesión GENERADA no tiene `workout_id`, así que no puede
          // duplicar el (fecha, workout) de nadie — y compararla por la clave
          // vacía la haría chocar con CUALQUIER fila sin workout de ese día (la
          // fuerza, sin ir más lejos), que es una colisión falsa. Se exime.
          r.workout_id == null ||
          !occupied.has(`${r.microcycle_id}|${r.scheduled_date}|${r.workout_id}`),
      );
  // Solo los saltos por hueco OCUPADO — los días vividos tienen su propio
  // contador (`diasVividosExcluidos`) y mezclarlos mentiría sobre la causa.
  const skippedOccupied = rowsDelPlan.length - rowsToInsert.length;

  /**
   * Fila lista para el INSERT real. `includeNewColumns=false` omite
   * `generated_status` E `is_manual_override` por completo — usado tras
   * detectar 42703/PGRST204 (alguna de las dos columnas aún no desplegada),
   * para que el insert quede indistinguible del comportamiento previo a
   * ambos incrementos (Obj6 completo, y la migración
   * 20260810142526_workout_assignments_manual_override.sql). El motor
   * SIEMPRE marca `is_manual_override: false` — es el único escritor que
   * debe seguir siendo regenerable (ver isEngineSeededAssignment).
   */
  function toInsertRow(row: (typeof rows)[number], includeNewColumns: boolean) {
    const { isGeneratedRow, ...base } = row;
    return includeNewColumns
      ? { ...base, generated_status: isGeneratedRow ? "pending" : null, is_manual_override: false }
      : base;
  }

  let created = 0;
  // Obj6 completo: aprendido tras el PRIMER 42703/PGRST204 (alguna de las dos
  // columnas nuevas de workout_assignments sin desplegar/cachear todavía) —
  // evita reintentar (y volver a fallar) en cada chunk siguiente de un plan
  // grande.
  let newColumnsMissing = false;
  for (let i = 0; i < rowsToInsert.length; i += 500) {
    const batch = rowsToInsert.slice(i, i + 500);
    const { error } = await supabase
      .from("workout_assignments")
      .insert(batch.map((r) => toInsertRow(r, !newColumnsMissing)));

    if (error && !newColumnsMissing && isMissingColumnError(error)) {
      console.warn(
        "[assignCatalogWorkouts] columna workout_assignments.generated_status o is_manual_override no existe todavía (migración sin aplicar) — reintentando el insert sin esos campos",
      );
      newColumnsMissing = true;
      const { error: retryError } = await supabase
        .from("workout_assignments")
        .insert(batch.map((r) => toInsertRow(r, false)));
      if (retryError) return { ok: false, error: retryError.message };
      created += batch.length;
      continue;
    }

    if (error) return { ok: false, error: error.message };
    created += batch.length;
  }

  // 5. EL SELLO (R2). Quien materializa, sella: `microcycles.materialized_at`
  //    guarda CUÁNDO pasó el motor por cada semana escribiendo su calendario.
  //    Va aquí, y no en el caller, porque aquí es donde de verdad se escribe:
  //    `fillFotoGridCore`, `calendar-drift`, los modos de bloque y el objetivo
  //    de periodo lo heredan sin tocar nada.
  await sellarMicrociclosMaterializados(
    supabase,
    [...new Set(rowsToInsert.map((r) => r.microcycle_id))],
  );

  return {
    ok: true,
    created,
    generated,
    generatedNew,
    unresolved,
    restrictedExcludedCount,
    restrictedZoneCappedCount,
    restrictedZoneCapGapCount,
    schedWarningWeeks,
    reservaDeCarrera: { semanasConDiaReservado, avisosVisperaIntermedia, avisosTransicionSuave },
    ...(semanasConMiniSemana > 0
      ? { miniSemana: { semanas: semanasConMiniSemana, semanasConDiasDeMas, semanasQueSePasanDelMapa } }
      : {}),
    placementBreaches,
    deleted: engineOwned.length,
    preserved: survivors.length,
    skippedOccupied,
    semanasVividasExcluidas,
    semanasDelEntrenadorExcluidas,
    semanasDelEntrenadorIds: scopeVivos.filter((id) => delEntrenador.ids.has(id)),
    alcanceEscrito: scopeIds,
    diasVividosExcluidos: diasVividosSet.size,
    weekSchedules,
    levelGaps: [...levelGapByKey.values()],
    noLadderCount,
    noLadderByDesignCount,
    repeatedCount,
    hardnessLadder,
  };
}
