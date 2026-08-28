/**
 * Adaptador intervals.icu — construcción del payload. PURO (sin red, sin BD).
 *
 * Qué resuelve: publicar una semana del plan en el calendario de un atleta de
 * intervals.icu, que a su vez lo empuja a su reloj (Garmin, COROS, Wahoo,
 * Suunto, Zwift). Es la vía al dispositivo que NO depende de que ningún
 * fabricante nos apruebe: el programa de desarrolladores de Garmin lleva
 * cerrado a altas nuevas desde marzo de 2026.
 *
 * Contrato (verificado en su documentación y foro, agosto 2026):
 *   POST /api/v1/athlete/{id}/events/bulk?upsert=true
 *   Auth básica: usuario `API_KEY`, contraseña = la clave del entrenador.
 *
 * Tres decisiones que explican la forma del payload:
 *
 *  - **`external_id` estable por assignment**. Con `upsert=true`, republicar la
 *    misma semana ACTUALIZA en vez de duplicar. Sin esto, cada corrección del
 *    plan dejaría sesiones fantasma en el calendario del atleta.
 *  - **El `.zwo` viaja en base64**, en `file_contents_base64`. Es el campo que
 *    documentan y el único que su API lee: mandarlo en claro en `file_contents`
 *    se traga la petición sin error y el entreno aterriza SIN estructura. El
 *    contenido sigue siendo el generador que ya teníamos para TrainingPeaks
 *    (`lib/workouts/zwo.ts`) — un solo formato que mantener.
 *  - **La descripción viaja SIEMPRE**, haya `.zwo` o no. El fichero lleva la
 *    estructura al reloj; el texto lleva la voz del entrenador, que es lo que
 *    el atleta lee. Son las dos mitades y no se sustituyen.
 *
 * Nuestra BD sigue siendo la fuente de verdad: aquí solo se traduce. Si mañana
 * hay que cambiar de destino, se cambia este fichero y nada más.
 *
 * ── PENDIENTE, Y DICHO A PROPÓSITO (2026-08-28) ─────────────────────────────
 * El FICHERO que el entrenador se descarga ya no se compone aquí: lo hace
 * `lib/publish/fichero-entreno.ts`, y desde hoy lleva DOS cosas que esta vía
 * todavía no lleva:
 *
 *   · **su notación entera como descripción** («la notación tal cual»), en vez
 *     del texto que genera `sessionToPlainText`;
 *   · **el calentamiento y la vuelta a la calma UNIFICADOS** dentro del mismo
 *     entreno (los declaran 432 de sus 502 bloques y por aquí no viajan).
 *
 * O sea que hoy el fichero que él baja y lo que le llega al atleta por esta
 * puerta NO dicen exactamente lo mismo. **No se ha cambiado aquí a propósito**:
 * esto publica de verdad contra un tercero y no hay forma de comprobarlo en
 * vivo (el alta OAuth de intervals.icu sigue sin llegar, ver
 * `docs/specs/apis-integracion/conexion-nativa-icu.md` §7). Cambiar a ciegas el
 * texto que ya funciona en producción, para no poder mirarlo después, es
 * exactamente lo que esta casa no hace.
 *
 * Cuando haya cuenta con la que mirarlo, el cambio es corto y ya está hecho el
 * trabajo difícil: pasarle a `assignmentToIcuEvent` las notaciones de las
 * piezas (`cargarNotacionesDePiezas`) y componer con `entrenoDeAsignacion` +
 * `unificarEntreno` + `ficheroDeEntreno`, que es lo que hace `zwo-export.ts`.
 */

import {
  buildExportSessionFromAssignment,
  sessionToPlainText,
} from "@/lib/export/trainingpeaks";
import { assignmentToZwoInput } from "@/lib/workouts/zwo-assignment";
import { buildZwo, zwoFilename } from "@/lib/workouts/zwo";
import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import { contextoDeEjecucion } from "@/lib/workouts/contexto-ejecucion";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** Tipos de actividad de intervals.icu que usamos (nomenclatura suya). */
export type IcuActivityType = "Ride" | "Run" | "Swim" | "Other";

/** Un evento del calendario de intervals.icu (categoría WORKOUT). */
export interface IcuEvent {
  category: "WORKOUT";
  /** Idempotencia: con `upsert=true`, republicar actualiza en vez de duplicar. */
  external_id: string;
  /** `YYYY-MM-DDT00:00:00` — hora local del atleta, sin zona. */
  start_date_local: string;
  type: IcuActivityType;
  name: string;
  description?: string;
  /** Nombre del `.zwo` adjunto (solo cuando hay estructura). */
  filename?: string;
  /** XML del `.zwo` codificado en base64 (el campo que su API lee). */
  file_contents_base64?: string;
  /** Duración estimada en segundos, si la conocemos. */
  moving_time?: number;
}

/** Prefijo de nuestros `external_id`, para no chocar con los de otras apps. */
const EXTERNAL_ID_PREFIX = "eo";

/** Disciplina del dominio → tipo de actividad de intervals.icu. */
export function toIcuType(disciplineCode: string | null | undefined): IcuActivityType {
  switch (disciplineCode) {
    case "natacion":
      return "Swim";
    case "ciclismo":
      return "Ride";
    case "carrera":
      return "Run";
    default:
      // Fuerza y entrenos libres: no tienen disciplina en nuestro modelo, así
      // que no podemos afirmar que sean fuerza. "Other" y el texto lo explica.
      return "Other";
  }
}

/** `external_id` estable de un assignment. */
export function externalIdOf(assignmentId: string): string {
  return `${EXTERNAL_ID_PREFIX}-${assignmentId}`;
}

/**
 * Un assignment → evento de intervals.icu. `null` cuando no hay nada que
 * publicar (ni estructura, ni texto, ni descripción libre): un hueco del
 * calendario no debe convertirse en un evento vacío en el reloj del atleta.
 */
export function assignmentToIcuEvent(
  assignment: AssignmentRow,
  phaseName: string | null = null,
): IcuEvent | null {
  const meta = buildExportSessionFromAssignment(assignment, phaseName);
  if (!meta) return null;

  const input = assignmentToZwoInput(assignment);
  const zwo = input ? buildZwo(input) : null;

  // El texto va siempre: es lo que lee el atleta. En modo `library` porque la
  // fecha ya la lleva el propio evento.
  const description = sessionToPlainText({ session: meta, mode: "library" }).trim();

  const event: IcuEvent = {
    category: "WORKOUT",
    external_id: externalIdOf(assignment.id),
    start_date_local: `${assignment.scheduled_date}T00:00:00`,
    type: toIcuType(meta.disciplineCode),
    name: meta.name,
  };

  if (description) event.description = description;

  if (zwo?.ok && input) {
    // Camino probado para bici y carrera por tiempo: el `.zwo` tal cual.
    event.filename = zwoFilename(input.name);
    event.file_contents_base64 = Buffer.from(zwo.xml, "utf8").toString("base64");
  } else if (input && input.steps.length > 0) {
    // Natación y carrera POR DISTANCIA: el `.zwo` no puede con ellas, pero su
    // mini-lenguaje sí. Es lo único que esta vía hace y TrainingPeaks no.
    //
    // Ojo: su `description` ES el entreno — el parser lee ahí los pasos. Así
    // que la prosa del entrenador cede el sitio a la estructura, y viaja en el
    // `name`, que desde el cambio del título ya lleva la serie escrita.
    //
    // Y con ella se iba el CONTEXTO DE EJECUCIÓN («subiendo puerto»), que no
    // es prosa de adorno sino cómo se hace el entreno. Por eso viaja aparte,
    // dentro del propio texto del entreno: `stepsToIcuWorkoutText` lo pega al
    // primer paso, que es el único hueco de texto libre que su formato admite.
    const workoutText = stepsToIcuWorkoutText({
      steps: input.steps,
      discipline: input.discipline,
      contexto: contextoDeEjecucion({
        description: input.description,
        disciplineCode: input.discipline,
      }),
    });
    if (workoutText) event.description = workoutText;
  }

  const seconds = meta.totalDurationSeconds;
  if (seconds && seconds > 0) event.moving_time = seconds;

  return event;
}

/**
 * Los assignments de una semana → eventos, ordenados por fecha y listos para
 * el envío en bloque.
 *
 * Publicamos por SEMANAS a propósito, no el plan entero: es lo que el atleta
 * necesita ver por delante, es como funciona el propio sync de TrainingPeaks a
 * Garmin (15 días), y evita que un cambio en el plan obligue a reescribir nueve
 * meses de calendario. También deja el volumen muy por debajo de cualquier
 * límite de peticiones.
 */
export function weekToIcuEvents(
  assignments: ReadonlyArray<AssignmentRow>,
  phaseName: string | null = null,
): IcuEvent[] {
  return assignments
    .slice()
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
    .map((a) => assignmentToIcuEvent(a, phaseName))
    .filter((e): e is IcuEvent => e !== null);
}

/**
 * Ruta del envío en bloque. `athleteId` = `0` para el atleta autenticado.
 *
 * Los tres parámetros son deliberados y dos de ellos son OBLIGATORIOS en su
 * API (`upsertOnUid` y `updatePlanApplied`), aunque no los usemos:
 *  - `upsert=true` — actualiza por `external_id` en vez de duplicar. Es lo que
 *    hace que republicar una semana corregida no deje sesiones fantasma.
 *    Ojo: su upsert exige que el evento lo hubiera creado el MISMO cliente
 *    OAuth, así que un cambio de credencial rompe la idempotencia.
 *  - `upsertOnUid=false` — no usamos su `uid`, el nuestro es `external_id`.
 *  - `updatePlanApplied=false` — no estamos aplicando un plan de SU biblioteca.
 */
export function bulkEventsPath(athleteId: string | number): string {
  return `/api/v1/athlete/${athleteId}/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false`;
}

/** Scope OAuth necesario para escribir en el calendario del atleta. */
export const ICU_CALENDAR_WRITE_SCOPE = "CALENDAR:WRITE";
