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
 *   O `Bearer` con el token del atleta cuando lo ha dado (ver icu-client.ts).
 *
 * Tres decisiones que explican la forma del payload:
 *
 *  - **`external_id` estable por assignment**. Con `upsert=true`, republicar la
 *    misma semana ACTUALIZA en vez de duplicar. Sin esto, cada corrección del
 *    plan dejaría sesiones fantasma en el calendario del atleta.
 *  - **El `.zwo` viaja en base64**, en `file_contents_base64`. Es el campo que
 *    documentan y el único que su API lee: mandarlo en claro en `file_contents`
 *    se traga la petición sin error y el entreno aterriza SIN estructura.
 *  - **La descripción viaja SIEMPRE**, haya `.zwo` o no. El fichero lleva la
 *    estructura al reloj; el texto lleva la voz del entrenador, que es lo que
 *    el atleta lee. Son las dos mitades y no se sustituyen.
 *
 * Nuestra BD sigue siendo la fuente de verdad: aquí solo se traduce. Si mañana
 * hay que cambiar de destino, se cambia este fichero y nada más.
 *
 * ── EL ENVÍO Y EL FICHERO SON YA LA MISMA COMPOSICIÓN (2026-08-29) ──────────
 * Hasta el 2026-08-28 esta vía componía por su cuenta y mandaba DOS cosas
 * distintas de las que él se descarga:
 *
 *   · el texto GENERADO (`sessionToPlainText`) en vez de **su notación**, y
 *   · el principal a secas, **sin el calentamiento ni la vuelta a la calma**.
 *
 * Y no era un caso raro. Medido en su base el 2026-08-29 (solo lectura, sobre
 * las 2.716 asignaciones con disciplina): **2.150 declaran calentamiento**
 * (1.039 de carrera, 952 de bici y 159 de nado) y **2.171 vuelta a la calma**.
 * O sea que el 79% de lo que salía por esta puerta llegaba al atleta amputado
 * — y nada lo decía. Cero asignaciones usan override, así que la pieza sale
 * siempre del `default_*_session_id` del bloque.
 *
 * Ahora se compone con las MISMAS piezas que el fichero, en el mismo orden que
 * `lib/export/zwo-export.ts`:
 *
 *   `entrenoDeAsignacion` → `unificarEntreno` → `ficheroDeEntreno`
 *
 * y la `description` del evento sale de `fichero.cuerpo` — la misma cadena que
 * el fichero, sin recomponer nada aquí. Es a propósito: dos composiciones
 * paralelas para el mismo entreno son la divergencia silenciosa que esta casa
 * ya ha pagado antes.
 *
 * ── LO QUE HAY QUE PASARLE, Y POR QUÉ NO LO LEE ÉL ──────────────────────────
 * El calentamiento NO viaja dentro de la asignación: el bloque solo guarda un
 * `default_warmup_session_id`, y sus series viven en `session_segments`. Leerlas
 * es una consulta, y este módulo es PURO — así que entran por parámetro
 * (`notacionesPorSesion`), igual que en el export. Quien llama las pide todas
 * de una vez (`cargarNotacionesDePiezas`), no una por sesión.
 *
 * Y `medir` entra también por parámetro por la razón de siempre: sus piezas de
 * calentamiento no guardan árbol —son texto suelto— y medirlas es
 * `parseWorkoutDescription`, ~2.900 líneas que no tienen por qué cruzar a
 * ningún bundle que importe este módulo. Sin `medir`, el calentamiento sigue
 * viajando ENTERO en la descripción pero no dibuja pasos: se queda corto, nunca
 * miente.
 *
 * ── LA NATACIÓN, Y EL SEPARADOR ─────────────────────────────────────────────
 * En el formato de intervals.icu su notación y los pasos COMPARTEN UN SOLO
 * CAMPO (`description`), y una línea `Nx` justo antes de un grupo de pasos crea
 * una repetición. Medido sobre sus 3.648 textos: 0 empiezan por `- ` pero 3.116
 * (85%) acaban en una línea que se leería como `Nx`. Por eso entre su texto y
 * los bloques va el `SEPARADOR` de `fichero-entreno.ts` (encabezado markdown,
 * que su guía documenta como ignorado al parsear). **La misma solución que el
 * fichero, no una segunda.**
 */

import {
  buildExportSessionFromAssignment,
  sessionToPlainText,
} from "@/lib/export/trainingpeaks";
import {
  entrenoDeAsignacion,
  notacionPrincipalDe,
  type NotacionesPorSesion,
} from "@/lib/publish/piezas-de-asignacion";
import {
  unificarEntreno,
  type MedirNotacion,
} from "@/lib/publish/entreno-unificado";
import { ficheroDeEntreno } from "@/lib/publish/fichero-entreno";
import { lineaDeGomasDelDia } from "@/lib/publish/linea-de-gomas";
import { contextoDeEjecucion } from "@/lib/workouts/contexto-ejecucion";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import type { Step } from "@/lib/workouts/structure";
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

/**
 * Lo que hace falta para componer el entreno ENTERO y no solo el principal.
 * Ambas son opcionales: sin ellas el evento sale como salía antes (principal a
 * secas), que es lo correcto para un llamante que no tiene base de datos.
 */
export interface OpcionesDeEvento {
  /**
   * Series de las sesiones-pieza (calentamiento / vuelta a la calma) que el
   * bloque declara, ya leídas de `session_segments`. Ver
   * `lib/publish/notaciones-de-piezas.ts`.
   */
  notacionesPorSesion?: NotacionesPorSesion;
  /**
   * Cómo medir una notación suelta, por disciplina. En servidor es
   * `medirNotacion` (`lib/publish/medir-notacion.ts`).
   */
  medir?: (discipline: DisciplineCode) => MedirNotacion;
  /**
   * Las asignaciones entre las que se decide la línea de gomas de los días de
   * nado (`lineaDeGomasDelDia`): hacen falta las del MISMO día. Sin ellas no
   * hay línea (no se sabe si es la primera del día). `weekToIcuEvents` las
   * pasa solo: son las de la semana.
   */
  delDia?: ReadonlyArray<AssignmentRow>;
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
 * Segundos del entreno unificado, SOLO si se pueden saber sin inventarse nada.
 *
 * Devuelve `null` en cuanto un paso no tiene duración —una serie por distancia
 * (`800 mtr`, todo el nado) no se convierte a tiempo sin una velocidad, que es
 * el dato absoluto que por doctrina no exportamos. En ese caso el llamante se
 * queda con `target_duration_seconds` del bloque, que es lo que ya viajaba.
 *
 * Existe porque el evento ahora LLEVA el calentamiento: decir 76' de un entreno
 * cuya descripción enseña 76' más 15' de calentamiento es una cifra que
 * contradice a lo que el atleta está leyendo.
 *
 * Medido sobre sus 2.716 asignaciones el 2026-08-29: **1.665 eventos suben de
 * duración (25 min de media), 1.051 se quedan igual y NINGUNO baja.** Los que
 * se quedan igual son, en su mayoría, el nado — donde no hay tiempo que sumar.
 */
export function segundosDeLosPasos(pasos: ReadonlyArray<Step>): number | null {
  let total = 0;
  for (const paso of pasos) {
    if (paso.type === "repeat") {
      const hijos = segundosDeLosPasos(paso.children ?? []);
      if (hijos === null) return null;
      total += hijos * (paso.reps ?? 1);
      continue;
    }
    if (paso.duration_s == null || paso.duration_s <= 0) return null;
    total += paso.duration_s;
  }
  return total > 0 ? total : null;
}

/**
 * Un assignment → evento de intervals.icu. `null` cuando no hay nada que
 * publicar (ni estructura, ni texto, ni descripción libre): un hueco del
 * calendario no debe convertirse en un evento vacío en el reloj del atleta.
 *
 * Ver la cabecera para qué lleva la `description` en cada formato. En corto:
 * SIEMPRE su notación entera —calentamiento, principal y vuelta a la calma—, y
 * en natación y series por distancia, además, los bloques debajo del separador.
 */
export function assignmentToIcuEvent(
  assignment: AssignmentRow,
  phaseName: string | null = null,
  opciones: OpcionesDeEvento = {},
): IcuEvent | null {
  const { notacionesPorSesion, medir, delDia } = opciones;
  const lineaPrevia = delDia ? lineaDeGomasDelDia(assignment, delDia) : null;

  const meta = buildExportSessionFromAssignment(assignment, phaseName, lineaPrevia);
  if (!meta) return null;

  const evento: IcuEvent = {
    category: "WORKOUT",
    external_id: externalIdOf(assignment.id),
    start_date_local: `${assignment.scheduled_date}T00:00:00`,
    type: toIcuType(meta.disciplineCode),
    name: meta.name,
  };

  const entreno = entrenoDeAsignacion({ assignment, notacionesPorSesion, lineaPrevia });

  if (entreno) {
    const unificado = unificarEntreno({
      piezas: entreno.piezas,
      medir: medir?.(entreno.discipline),
    });

    const fichero = ficheroDeEntreno({
      titulo: entreno.titulo,
      descripcion: unificado.descripcion,
      discipline: entreno.discipline,
      pasos: unificado.pasos,
      // El contexto («subiendo puerto») solo cabe en el formato `icu`, pegado
      // al primer paso; `ficheroDeEntreno` lo ignora cuando sale `.zwo`, donde
      // su notación entera —contexto incluido— ya va en la `<description>`.
      contexto: contextoDeEjecucion({
        description: notacionPrincipalDe(entreno),
        disciplineCode: entreno.discipline,
      }),
    });

    if (fichero) {
      // La MISMA cadena que el fichero que él descarga. El título no se repite:
      // ya viaja en `name`.
      if (fichero.cuerpo.trim()) evento.description = fichero.cuerpo;

      if (fichero.formato === "zwo") {
        evento.filename = fichero.nombre;
        evento.file_contents_base64 = Buffer.from(fichero.contenido, "utf8").toString(
          "base64",
        );
      }

      const segundos = segundosDeLosPasos(unificado.pasos) ?? meta.totalDurationSeconds;
      if (segundos && segundos > 0) evento.moving_time = segundos;
      return evento;
    }
  }

  // Sin disciplina (fuerza, entrenos libres) o sin nada que componer: el texto
  // que ya se venía mandando. En modo `library` porque la fecha la lleva el
  // propio evento.
  const texto = sessionToPlainText({ session: meta, mode: "library" }).trim();
  if (texto) evento.description = texto;

  const seconds = meta.totalDurationSeconds;
  if (seconds && seconds > 0) evento.moving_time = seconds;

  return evento;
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
  opciones: OpcionesDeEvento = {},
): IcuEvent[] {
  return assignments
    .slice()
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
    .map((a) => assignmentToIcuEvent(a, phaseName, { delDia: assignments, ...opciones }))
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
