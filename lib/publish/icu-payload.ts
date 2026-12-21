/**
 * Adaptador intervals.icu — construcción del payload. PURO (sin red, sin BD).
 *
 * Qué resuelve: publicar una semana del plan en el calendario de un atleta de
 * intervals.icu, que a su vez lo empuja a su reloj (Garmin, COROS, Wahoo,
 * Suunto, Zwift). Es la vía al dispositivo que NO depende de que ningún
 * fabricante nos apruebe. Garmin directo (reabrió su programa el 21-oct-2026)
 * está diseñado en docs/specs/apis-integracion/garmin/ y saldrá del mismo
 * `EntrenoUnificado` que este payload.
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
 *  - **Los pasos viajan como TEXTO de su «workout builder»** dentro de
 *    `description`, en los tres deportes (21-oct). Hasta entonces bici y
 *    carrera llevaban un `.zwo` en `file_contents_base64`, y medido con la
 *    carrera «16'Z1 4x40" 3x(…) 10'Z1»: el `.zwo` se dejaba fuera los 4x40"
 *    (paso sin zona → 160 s que no llegaban al reloj), ponía cada zona en su
 *    punto medio y, en carrera, la escribía como `Power=` —potencia, no ritmo—.
 *    El texto es su formato documentado (guía de sintaxis del foro oficial:
 *    `- 1m 102-111% Pace`, `Nx` en su línea, `mtr` para metros, `m` minutos,
 *    «nested repeats are not supported», los encabezados markdown se ignoran),
 *    lleva el rango entero de SUS zonas por deporte y no pierde pasos. El
 *    `.zwo` sigue siendo la descarga para TrainingPeaks (`zwo-export.ts`).
 *  - **Su notación va SIEMPRE arriba**, y los pasos debajo del separador: los
 *    pasos llevan la estructura al reloj; su notación, la voz del entrenador,
 *    que es lo que el atleta lee. Son las dos mitades y no se sustituyen.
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
 * Ahora se compone con las MISMAS piezas que «Copiar» (21-oct): las partes
 * de `componer-sesion-core.ts` (`opciones.partes`) y la principal servida,
 * juntas por `piezasDeAsignacion` (`sesion-para-pegar.ts`) →
 * `unificarEntreno` → `cuerpoParaIntervals` (`fichero-entreno.ts`, el mismo
 * cuerpo que el `.txt` que se descarga). La notación de arriba es, byte a
 * byte, lo que él pega en TrainingPeaks. Es a propósito: dos composiciones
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
  entrenoDelLibre,
  notacionPrincipalDe,
  type NotacionesPorSesion,
} from "@/lib/publish/piezas-de-asignacion";
import {
  unificarEntreno,
  type MedirNotacion,
} from "@/lib/publish/entreno-unificado";
import { SEPARADOR, cuerpoParaIntervals } from "@/lib/publish/fichero-entreno";
import {
  disciplinaDeAsignacion,
  piezasDeAsignacion,
  seComponeEntera,
  vaEnRodillo,
  type PartesCompuestas,
} from "@/lib/publish/sesion-para-pegar";
import { lineaDeGomasDelDia } from "@/lib/publish/linea-de-gomas";
import { BAJO_TECHO, conLineaEnRodillo } from "@/lib/athletes/lesiones/en-rodillo";
import { PISCINA_POR_DEFECTO, type Piscina } from "@/lib/athletes/piscina-natacion";
import { contextoDeEjecucion } from "@/lib/workouts/contexto-ejecucion";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import type { Step } from "@/lib/workouts/structure";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { tramosDelBrick, type BricksPorSegmento } from "@/lib/publish/brick-en-tramos";

/** Tipos de actividad de intervals.icu que usamos (nomenclatura suya). */
export type IcuActivityType = "Ride" | "Run" | "Swim" | "WeightTraining" | "Other";

/** Un evento del calendario de intervals.icu (categoría WORKOUT). */
export interface IcuEvent {
  category: "WORKOUT";
  /** Idempotencia: con `upsert=true`, republicar actualiza en vez de duplicar. */
  external_id: string;
  /** `YYYY-MM-DDT00:00:00` — hora local del atleta, sin zona. */
  start_date_local: string;
  type: IcuActivityType;
  name: string;
  /**
   * SU notación y, debajo del separador, los pasos en el texto de su «workout
   * builder» (`cuerpoParaIntervals`): de ahí saca intervals.icu el entreno
   * estructurado que manda al reloj.
   */
  description?: string;
  /** Duración estimada en segundos, si la conocemos. */
  moving_time?: number;
  /** Distancia planificada en metros (su campo `distance`), si el plan la fija (`planned_distance_m`). */
  distance?: number;
  /** Bajo techo (rodillo, cinta): su campo `indoor`. Cuando su notación lo dice o una lesión deja la bici solo en rodillo. */
  indoor?: boolean;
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
   * El `medir` ESTRICTO (pasos solo si el lector lee el texto entero), para
   * un Libre sin marco: su texto es la sesión entera y unos pasos a medias se
   * leerían en el reloj como todo el entreno. En servidor es
   * `medirNotacionEntera`. Sin él, el Libre sale sin pasos (tipo, duración y
   * su texto): se queda corto, nunca miente.
   */
  medirEntera?: (discipline: DisciplineCode) => MedirNotacion;
  /**
   * Las asignaciones entre las que se decide la línea de gomas de los días de
   * nado (`lineaDeGomasDelDia`): hacen falta las del MISMO día. Sin ellas no
   * hay línea (no se sabe si es la primera del día). `weekToIcuEvents` las
   * pasa solo: son las de la semana.
   */
  delDia?: ReadonlyArray<AssignmentRow>;
  /**
   * Las partes de cada sesión ya compuestas por `componer-sesion-core.ts` (el
   * MISMO compositor de «Copiar»), por id de asignación. Con ellas, la sesión
   * sale con lo que él copia: el calentamiento escalado, el resto de una
   * sesión pedida, el marco del hueco del grupo y la línea de gomas. Sin ellas
   * (un llamante sin base), por las piezas leídas de `notacionesPorSesion`.
   */
  partes?: ReadonlyMap<string, PartesCompuestas | null>;
  /**
   * Fechas en las que una lesión deja la bici SOLO en rodillo
   * (`fechasConBiciEnRodillo`, `lib/athletes/lesiones/en-rodillo.ts`). Las
   * sesiones de bici de esos días salen `indoor` y con «En rodillo» arriba.
   */
  biciEnRodillo?: ReadonlySet<string>;
  /**
   * La piscina del atleta (`athletes.pool_length_m`). Garmin rechaza un nado
   * planificado sin longitud de piscina (revisión del 20-dic-2026, P0-5). Sin
   * ella, 25 m (`PISCINA_POR_DEFECTO`), la de siempre.
   */
  piscinaM?: Piscina | null;
  /**
   * Las columnas de brick (`brick_grupo`/`brick_vueltas`/`brick_descanso_s`)
   * de los segmentos de las sesiones multideporte, por id de segmento
   * (`bricks-de-las-sesiones-queries.ts`). Con ellas, un brick sale como un
   * evento por tramo (`eventosDelBrick`, P2-6). Sin ellas, como siempre.
   */
  bricks?: BricksPorSegmento;
}

/**
 * La línea de la piscina, arriba del nado, como «En rodillo» arriba de la bici.
 *
 * Por qué una línea y no un campo: la API de intervals.icu no documenta ningún
 * campo de piscina en sus eventos (`Event`/`EventEx` del OpenAPI, mirado el
 * 20-dic-2026; `pool_length` solo existe en las actividades hechas). Un campo
 * sin documentar podría tumbar el envío de la semana. La línea no empieza por
 * «-», así que su «workout builder» la deja como texto y no toca los pasos.
 * Queda por comprobar en una cuenta con Garmin si con ella el reloj acepta el
 * nado; si no, el sitio para el campo es este.
 */
/** ¿Esta asignación sale a intervals.icu como nado? La misma regla del tipo del evento. */
export function esNado(assignment: AssignmentRow): boolean {
  return toIcuType(disciplinaDeAsignacion(assignment)) === "Swim";
}

export function lineaDePiscina(piscina: Piscina | null | undefined): string {
  return `Piscina ${piscina ?? PISCINA_POR_DEFECTO} m`;
}

/**
 * Va DEBAJO del separador, al empezar los bloques: lo de encima es lo que el
 * entrenador copia byte a byte («Copiar» = lo publicado) y no se toca. Sin
 * bloques, al final del texto.
 */
function marcarPiscina(evento: IcuEvent, opciones: OpcionesDeEvento): IcuEvent {
  if (evento.type !== "Swim") return evento;
  const linea = lineaDePiscina(opciones.piscinaM);
  const d = evento.description ?? "";
  if (!d.trim()) return { ...evento, description: linea };
  const corte = `\n\n${SEPARADOR}\n\n`;
  const i = d.indexOf(corte);
  const description = i >= 0 ? `${d.slice(0, i + corte.length)}${linea}\n\n${d.slice(i + corte.length)}` : `${d}\n\n${linea}`;
  return { ...evento, description };
}

/**
 * La marca de la bici solo en rodillo por lesión (ver `en-rodillo.ts`). Bici =
 * la del entreno o la cabecera de un Libre (`vaEnRodillo`, la misma de «Copiar»).
 */
function marcarEnRodillo(evento: IcuEvent, assignment: AssignmentRow, opciones: OpcionesDeEvento): IcuEvent {
  if (!vaEnRodillo(assignment, opciones.biciEnRodillo)) return evento;
  return { ...evento, indoor: true, description: conLineaEnRodillo(evento.description) };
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
    case "gimnasio":
      // La fuerza: un Libre con cabecera «Fuerza · …» (`disciplinaDeUnLibre`).
      return "WeightTraining";
    default:
      // Sin disciplina que se pueda afirmar: "Other" y el texto lo explica.
      return "Other";
  }
}

/** `external_id` estable de un assignment. */
export function externalIdOf(assignmentId: string): string {
  return `${EXTERNAL_ID_PREFIX}-${assignmentId}`;
}

/** `external_id` del tramo `n` (1, 2…) de un brick: `eo-<id>-t<n>` (P2-6). */
export function externalIdDelTramo(assignmentId: string, n: number): string {
  return `${externalIdOf(assignmentId)}-t${n}`;
}

const EXTERNAL_ID_RE = new RegExp(`^${EXTERNAL_ID_PREFIX}-(.+?)(?:-t(\\d+))?$`);

/**
 * La asignación de uno de NUESTROS `external_id` (`eo-<id>` o el tramo
 * `eo-<id>-tN` de un brick), y el tramo si lo es. `null` si no es nuestro.
 * Los ids de asignación son uuid: no acaban en `-t<n>`, así que no hay duda.
 */
export function asignacionDeExternalId(externalId: string | null | undefined): { assignmentId: string; tramo: number | null } | null {
  const m = externalId ? EXTERNAL_ID_RE.exec(externalId) : null;
  if (!m) return null;
  return { assignmentId: m[1]!, tramo: m[2] ? Number(m[2]) : null };
}

/**
 * Cuántas SESIONES son estos eventos: los tramos de un brick (`eo-<id>-tN`)
 * cuentan una vez, por su asignación. Un `external_id` que no es nuestro
 * cuenta por sí mismo. Es lo que se le dice al entrenador («N sesiones
 * publicadas»): él planificó sesiones, no tramos.
 */
export function sesionesDeLosEventos(externalIds: Iterable<string>): number {
  const vistas = new Set<string>();
  for (const ext of externalIds) vistas.add(asignacionDeExternalId(ext)?.assignmentId ?? ext);
  return vistas.size;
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
  const { notacionesPorSesion, medir, medirEntera, delDia, partes } = opciones;
  const compuesta = partes?.has(assignment.id) && seComponeEntera(assignment) ? (partes.get(assignment.id) ?? null) : undefined;
  // Con las partes del compositor, la línea de gomas ya viene dentro.
  const lineaPrevia =
    compuesta !== undefined ? (compuesta?.lineaDeGomas ?? null) : delDia ? lineaDeGomasDelDia(assignment, delDia) : null;

  const meta = buildExportSessionFromAssignment(assignment, phaseName, lineaPrevia);
  if (!meta) return null;

  const evento: IcuEvent = {
    category: "WORKOUT",
    external_id: externalIdOf(assignment.id),
    start_date_local: `${assignment.scheduled_date}T00:00:00`,
    // La del entreno o, en un Libre, la suya o la de su cabecera: UNA regla.
    type: toIcuType(disciplinaDeAsignacion(assignment)),
    name: meta.name,
  };

  // Un LIBRE (sin entreno ni sesión: solo su texto). Su duración y su
  // distancia son las del plan (`planned_*`): no tiene catálogo del que salgan.
  const esLibre = !assignment.workout && !assignment.session;
  const distancia = Number(assignment.planned_distance_m ?? 0);
  if (Number.isFinite(distancia) && distancia > 0) evento.distance = distancia;
  const planificados = esLibre && assignment.planned_duration_s && assignment.planned_duration_s > 0 ? assignment.planned_duration_s : null;

  // El marco aceptado manda (lo trae `entrenoDeAsignacion`); un Libre sin marco
  // va con lo que él escribió, medido solo si el lector lo lee ENTERO.
  const conMarco = entrenoDeAsignacion({ assignment, notacionesPorSesion, lineaPrevia });
  const libreSinMarco = !conMarco && esLibre ? entrenoDelLibre(assignment, lineaPrevia) : null;
  const entreno = conMarco ?? libreSinMarco;

  if (entreno) {
    // Las piezas de «Copiar» cuando el compositor las trajo; si no, las leídas.
    const piezas = compuesta !== undefined ? piezasDeAsignacion(assignment, compuesta) : entreno.piezas;
    const medirAqui = libreSinMarco ? medirEntera : medir;
    const unificado = unificarEntreno({ piezas, medir: medirAqui?.(entreno.discipline) });

    // Su notación arriba (lo que él copia, byte a byte) y debajo los pasos en
    // el texto de su «workout builder», que es lo que intervals.icu convierte
    // en entreno estructurado y empuja al reloj. En los TRES deportes: el
    // `.zwo` adjunto que viajaba antes en bici y carrera se dejaba fuera los
    // pasos sin zona (los 4x40" de una carrera) y en carrera no dice ritmo
    // sino potencia (`Power=`); el texto lleva rangos de % del umbral de SUS
    // zonas por deporte (`ZONAS_POR_DEPORTE`) y la sintaxis documentada.
    const { cuerpo } = cuerpoParaIntervals({
      descripcion: unificado.descripcion,
      discipline: entreno.discipline,
      pasos: unificado.pasos,
      // El contexto («subiendo puerto») va pegado al primer paso.
      contexto: contextoDeEjecucion({
        description: notacionPrincipalDe({ ...entreno, piezas }),
        disciplineCode: entreno.discipline,
      }),
    });

    if (cuerpo.trim()) {
      // El título no se repite: ya viaja en `name`.
      evento.description = cuerpo;
      if (entreno.discipline !== "natacion" && piezas.some((p) => BAJO_TECHO.test(p.notacion ?? ""))) {
        evento.indoor = true;
      }
      const segundos = planificados ?? segundosDeLosPasos(unificado.pasos) ?? meta.totalDurationSeconds;
      if (segundos && segundos > 0) evento.moving_time = segundos;
      return marcarPiscina(marcarEnRodillo(evento, assignment, opciones), opciones);
    }
  }

  // Sin disciplina de resistencia (fuerza, un Libre sin cabecera) o sin nada
  // que componer: el texto que ya se venía mandando. En modo `library` porque la fecha la lleva el
  // propio evento.
  const texto = sessionToPlainText({ session: meta, mode: "library" }).trim();
  if (texto) evento.description = texto;

  const seconds = planificados ?? meta.totalDurationSeconds;
  if (seconds && seconds > 0) evento.moving_time = seconds;

  return marcarPiscina(marcarEnRodillo(evento, assignment, opciones), opciones);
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
    .flatMap((a) => eventosDeAsignacion(a, phaseName, { delDia: assignments, ...opciones }));
}

/**
 * Una asignación → sus eventos: uno (`assignmentToIcuEvent`) o, si su sesión
 * es un brick, uno por tramo (`eventosDelBrick`). Ninguno si no hay nada que
 * publicar. Es lo que usa `weekToIcuEvents`: las dos puertas (el envío
 * continuo/«Enviar ahora» y «Mandar a mi reloj») pasan por aquí.
 */
export function eventosDeAsignacion(
  assignment: AssignmentRow,
  phaseName: string | null = null,
  opciones: OpcionesDeEvento = {},
): IcuEvent[] {
  const base = assignmentToIcuEvent(assignment, phaseName, opciones);
  if (!base) return [];
  return eventosDelBrick(assignment, base, opciones) ?? [base];
}

/**
 * UN BRICK → un evento por tramo, el mismo día (P2-6; ver `brick-en-tramos.ts`).
 * `null` si la sesión no es un brick: entonces sale el evento de siempre.
 *
 * Cada tramo lleva su tipo (Ride/Run/Swim), su texto arriba y, debajo del
 * separador, sus pasos, medidos con el lector ESTRICTO (`medirEntera`): el
 * texto del tramo es todo lo que ese evento lleva, y unos pasos a medias se
 * leerían en el reloj como el tramo entero. Sin `medirEntera`, sin pasos. El
 * nombre es el de la sesión con «· Tramo N · Bici»; la duración, la de sus
 * pasos si se sabe (no se reparte la del bloque: sería inventarla). La piscina
 * va en el tramo de nado y «En rodillo» en el de bici, como en un evento suelto.
 */
export function eventosDelBrick(
  assignment: AssignmentRow,
  base: IcuEvent,
  opciones: OpcionesDeEvento = {},
): IcuEvent[] | null {
  const tramos = tramosDelBrick(assignment.session, opciones.bricks);
  if (!tramos) return null;
  return tramos.map((t, i) => {
    const pasos = opciones.medirEntera?.(t.disciplina)(t.texto) ?? [];
    const { cuerpo } = cuerpoParaIntervals({ descripcion: t.texto, discipline: t.disciplina, pasos });
    let evento: IcuEvent = {
      category: "WORKOUT",
      external_id: externalIdDelTramo(assignment.id, i + 1),
      start_date_local: base.start_date_local,
      type: toIcuType(t.disciplina),
      name: `${base.name} · ${t.nombre}`,
      description: cuerpo,
    };
    const segundos = segundosDeLosPasos(pasos);
    if (segundos) evento.moving_time = segundos;
    if (t.disciplina !== "natacion" && BAJO_TECHO.test(t.texto)) evento.indoor = true;
    if (t.disciplina === "ciclismo" && opciones.biciEnRodillo?.has(assignment.scheduled_date)) {
      evento = { ...evento, indoor: true, description: conLineaEnRodillo(evento.description) };
    }
    return marcarPiscina(evento, opciones);
  });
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
