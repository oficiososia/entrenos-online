/**
 * plan-warnings.ts — Avisos PERSISTIDOS del motor de periodización.
 *
 * P1 del veredicto it01: los casos degradados generaban planes pulidos EN
 * SILENCIO (IM a 8 semanas sin mención a la ventana; atleta sin datos con
 * 11h/N5 inventados sin marcar; plan sin evento con fases forzadas). Un motor
 * honesto degrada CON AVISO: este módulo computa los avisos (puro, testeable)
 * y los persiste en `plan_warnings` (delete+insert idempotente por plan).
 *
 * El escritor único es fillFotoGridCore (cada generación/regeneración de la
 * foto recalcula los avisos); la página de periodización los muestra.
 */

/**
 * Nº de zona de un código "Z3" → 3; NaN si no aplica (toda comparación con NaN
 * es false, que es lo que quieren los filtros de "propaga vs genera"). Era una
 * copia privada IDÉNTICA a `zoneNum` de resolve-catalog-workout.ts
 * (`zoneNumber(code) ?? NaN` sobre @/lib/zones, incluida la historia del
 * `replace(/\D/g,"")` que concatenaba dígitos y le daba 35 a "Z3-Z5");
 * unificada en la cirugía de duplicación 2026-08-21 — el porqué del `?? NaN`
 * vive en el docblock de `zoneNum`.
 */
import { zoneNum as zoneNumber } from "./resolve-catalog-workout";
import { formatShortDate, isoDayOfWeek, parseDate } from "./utils";
import { computeGapNormalizado, type Discipline } from "./discipline-volume";
import type { OrigenModalidad } from "./modalidad";
import { INTENT_DISCIPLINE_META } from "./discipline-intent";
import { resolveStartCtl, type StartCtlRespaldo } from "./coach-metrics";
import { MIN_DIAS_CON_CARGA_PARA_VEREDICTO } from "@/lib/planning/pmc";
import {
  INTENSIDAD_MINIMA_PCT_1RM,
  SEPARACION_MINIMA_H,
  SEPARACION_PREFERIDA_H,
} from "./doctrina-gimnasio";
import { RECORTE_HORAS_MAX_PCT } from "./reparto-gimnasio";
import { diasDelAtleta } from "./horas-del-bloque";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";

export interface PlanWarning {
  /**
   * Código estable (dedupe + estilado): sin_evento | ventana_insuficiente |
   * sin_taper_train_through | volumen_fuera_de_banda | horas_asumidas |
   * nivel_asumido | modalidad_asumida | modalidad_contradictoria |
   * limitador_sin_efecto | dial_fuera_doctrina |
   * contenido_generado | calendario_ajustado | ctl_desconocido |
   * brecha_nivel | bloque_sin_escalera | entreno_repetido | capa3_fallida |
   * dia_no_disponible_clonado | copia_incompleta | semanas_materializadas.
   *
   * REPARTO DEL GIMNASIO (doctrina del entrenador 2026-08-16, uno por cada
   * escalón del orden de cesión — ver `reparto-gimnasio.ts`):
   * gym_comparte_dia | gym_recortado | volumen_recortado | frecuencia_recortada.
   *
   * DÍAS DE ENTRENO (J3 «el plan no respira», veredicto 2026-08-21):
   * dias_entreno_recortados — el atleta ofrece más días que el techo de
   * doctrina (`MAX_DIAS_ENTRENO_SEMANA`) y el plan usa solo el techo. Lo emite
   * `seedPlanVolumeCore` por `appendPlanWarning` (una vez por plan) — ver
   * `trainingDaysCappedWarning`.
   *
   * Los de la FICHA DEPORTIVA (lesiones y material del atleta) los computa
   * `computeRestrictionWarnings` en `lib/athletes/injuries.ts` y los inyecta
   * `fillFotoGridCore` por este mismo canal: restriccion_lesion |
   * restriccion_material | restriccion_solo_aviso | restriccion_conflicto |
   * restriccion_ficha_no_disponible (este último, construido directamente en
   * `fillFotoGridCore` cuando `loadEngineConstraints` devuelve
   * `status: 'unknown'` — lectura de la ficha FALLIDA, no "sin restricciones").
   * restriccion_adaptada (F1, este módulo — `restrictionContentAdjustedWarning`
   * más abajo) es el resultado CONCRETO de aplicar esas restricciones al
   * generar ESTE plan: qué sesiones no se generaron y cuáles se sirvieron en
   * una zona distinta — complementa a restriccion_lesion (que dice QUÉ
   * restricción manda y POR QUÉ lesión) con el QUÉ pasó de verdad al
   * calendario.
   */
  code: string;
  message: string;
}

/** Código del aviso de CTL de partida ausente (dedupe entre el aviso PERSISTIDO
 * por el motor y el DERIVADO al leer la foto: ver `ctlUnknownWarning`). */
export const CTL_UNKNOWN_WARNING_CODE = "ctl_desconocido";

/**
 * Sustituye por código el aviso PERSISTIDO por el DERIVADO al leer el plan, y
 * lo BORRA si al derivarlo ya no procede. Pura: devuelve una lista nueva.
 *
 * Existe porque `plan_warnings` es una foto del momento de GENERAR y hay avisos
 * que dependen de datos que cambian después: el CTL del atleta (que se puede
 * rellenar desde su ficha) y la profundidad del catálogo (que crece cuando el
 * coach añade peldaños). Respetar el persistido hacía que el plan siguiera
 * gritando por algo ya resuelto —o mandando a una pantalla que entretanto se
 * había reescrito— hasta que alguien regenerase. Para los avisos que SÍ son un
 * hecho del momento de generar (`entreno_repetido`, `calendario_ajustado`…)
 * esto no se usa: ahí el persistido es la única fuente que existe.
 */
export function replaceWarning<T extends { code: string; message: string }>(
  warnings: readonly T[],
  code: string,
  derived: PlanWarning | null,
): Array<T | PlanWarning> {
  const rest = warnings.filter((w) => w.code !== code);
  if (!derived) return rest;
  const idx = warnings.findIndex((w) => w.code === code);
  if (idx < 0) return [...rest, derived];
  // Se conserva la POSICIÓN del persistido: el orden de los avisos es el que
  // el coach ya conoce y reordenarlos al recalcular sería ruido gratis.
  const out: Array<T | PlanWarning> = [...warnings];
  out[idx] = derived;
  return out;
}

/**
 * Aviso de CTL DE PARTIDA DESCONOCIDO: sin ancla no hay proyección de carga.
 *
 * Es el canal honesto del fix de `resolveStartCtl` (coach-metrics.ts): la Foto
 * deja vacías las celdas de TSB/forma y de rampa (ΔCTL) en vez de proyectarlas
 * desde un cero inventado, y este aviso explica POR QUÉ están vacías y QUÉ hacer
 * para llenarlas. Un "—" sin explicación es honesto pero inútil; el −167 era
 * útil pero falso.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LAS DOS SALIDAS QUE ESTE AVISO OFRECÍA ESTABAN CERRADAS
 * ─────────────────────────────────────────────────────────────────────────────
 * Decía «conecta al atleta con Strava… o introduce su CTL actual a mano en su
 * ficha», y se lee en las SEIS pestañas del plan. Comprobado en el repo y en la
 * base: no hay ni un control para conectar Strava en toda la app del coach
 * (`components/strava/` son gráficas y tablas, ni un botón de alta), y no
 * había ningún campo de «CTL actual» en la ficha — `athletes.current_ctl` solo
 * lo escribía `resolveAthleteCtl` (los dos, retirados el 2026-10-11). Empujar hacia Strava además es el camino
 * equivocado: su licencia §5.3 prohíbe usar sus datos con IA/RAG, que es medio
 * producto.
 *
 * La salida que SÍ existe es la CARGA del atleta: el CTL de partida se
 * calcula AL VUELO (`ctlAnclaDeHoy`, lib/periodization/ctl-de-hoy.ts) desde
 * sus actividades con TSS y las correcciones del entrenador. Hasta el
 * 2026-10-11 este aviso mandaba a pulsar «Recalcular PMC», que escribía
 * `athletes.current_ctl`; ese botón y esa columna están retirados (el número
 * guardado se quedó congelado el 29-ago y el motor lo leía como el de hoy).
 * Ahora basta con que haya carga: si el atleta no la tiene, el entrenador
 * puede escribir el TSS real de sus sesiones en «Análisis y carga» → «PMC» →
 * «TSS real» y el CTL sale solo, sin pulsar nada más.
 *
 * Un aviso que manda a un sitio que no existe no es un texto flojo: es una
 * pantalla que miente sobre lo que la app sabe hacer.
 *
 * Se expone como función independiente (y no solo dentro de `computePlanWarnings`)
 * porque hay dos momentos en que hace falta:
 *   1. al GENERAR/regenerar la foto → se persiste en `plan_warnings`;
 *   2. al LEER un plan ya generado → la página lo deriva del `current_ctl` que
 *      ya trae la foto (el CTL de hoy, calculado al vuelo), para que el coach
 *      no tenga que regenerar el plan para enterarse de por qué faltan esas
 *      dos filas.
 * Ambos usan el MISMO código, así que la página deduplica por `code`.
 *
 * Devuelve `null` cuando el CTL sí es conocido (nada que avisar). Pura.
 */
export function ctlUnknownWarning(
  currentCtl: number | null | undefined,
  respaldo?: StartCtlRespaldo | null,
): PlanWarning | null {
  const startCtl = resolveStartCtl(currentCtl, respaldo);
  if (startCtl.known) return null;
  // Un `switch` y no un ternario: son TRES razones desde 2026-09-21 y la
  // tercera («hay número, pero sale de casi nada») no se parece a las otras
  // dos. Con el ternario, un CTL de 0,254 habría dicho «el CTL registrado es
  // 0», que es mentira y además la mentira cómoda.
  let origen: string;
  switch (startCtl.reason) {
    case "sin_dato":
      origen = "no tiene carga registrada con la que calcularlo (ni actividades con TSS ni TSS corregidos)";
      break;
    case "cero_centinela":
      origen =
        "su CTL calculado es 0, que es lo que sale cuando no hay historial con el que calcularlo (no un CTL real: un atleta en activo nunca tiene CTL 0)";
      break;
    case "respaldo_insuficiente":
      origen = `su CTL sale de menos de ${MIN_DIAS_CON_CARGA_PARA_VEREDICTO} días con carga: es una media exponencial de 42 días alimentada con casi nada, así que describe el hueco, no al atleta`;
      break;
  }
  return {
    code: CTL_UNKNOWN_WARNING_CODE,
    message: `No se puede proyectar la carga de este plan (TSB/forma y rampa de CTL): falta el CTL de partida del atleta — ${origen}. Esas dos filas de la foto se quedan vacías A PROPÓSITO: proyectar desde cero daría números imposibles (TSB de −150, rampas de +30 CTL/semana) que parecerían medidos. Se llenan solas en cuanto el atleta tenga al menos ${MIN_DIAS_CON_CARGA_PARA_VEREDICTO} días con carga registrada; si sabes lo que costaron sus sesiones, escribe su TSS real en la ficha del atleta → «Análisis y carga» → pestaña «PMC» → «TSS real», y el CTL sale solo. El resto del plan (horas, zonas, ACWR) no se ve afectado.`,
  };
}

/**
 * Semanas mínimas RAZONABLES de preparación por distancia del evento.
 * [heuristica] Convención de entrenador (ningún RCT fija el mínimo): un IM
 * necesita ~20+ semanas de preparación específica; por debajo, el plan
 * comprime fases y el aviso lo hace explícito en vez de fingir que basta.
 */
const MIN_WEEKS_BY_DISTANCE: Partial<Record<string, number>> = {
  ironman: 20,
  ultra: 20,
  "70.3": 14,
  marathon: 14,
  half_marathon: 10,
  olympic: 10,
  sprint: 8,
  "10k": 8,
  "5k": 6,
};

/**
 * Banda TÍPICA de horas semanales por distancia del objetivo `[min, max]`.
 *
 * Sirve para detectar una incoherencia VOLUMEN ↔ DISTANCIA: 19 h/semana es
 * volumen de Ironman; puesto en un olímpico, el plan sale sobredimensionado y
 * hasta ahora nadie lo decía.
 *
 * [heuristica] No hay RCT que fije "las horas de un olímpico"; son convención de
 * entrenador. La DIRECCIÓN (monótona con la distancia) sí es doctrina de fondo,
 * y las magnitudes son coherentes con lo que el propio motor prescribe: el pico
 * del LARGO por distancia (TRI_LONG_PEAK_MIN, discipline-volume.ts) da 80'+330'
 * +150' = 9.3 h de IM solo en las tres sesiones largas, y 50'+120'+80' = 4.2 h
 * en olímpico. Con el largo rondando ~1/3 de la semana, salen ~14-25 h para IM
 * y ~8-14 h para olímpico. Sprint y 70.3 interpolan.
 *
 * Distancias FUERA de la tabla (carrera pura, 'custom', o sin distancia
 * declarada → banda "all" de distanceToBand) NO generan aviso: sin distancia no
 * hay incoherencia que detectar.
 */
const TYPICAL_WEEKLY_HOURS_BY_DISTANCE: Partial<Record<string, readonly [number, number]>> = {
  sprint: [4, 9],
  olympic: [8, 14],
  "70.3": [10, 18],
  ironman: [14, 25],
};

/**
 * Formatea un número sin decimales inútiles (19 → "19", 12.5 → "12.5"). Lo usan
 * tanto las horas semanales como los porcentajes de los avisos del reparto.
 */
function fmtNumero(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

export interface PlanWarningsInput {
  /** Nº de microciclos (semanas) del plan. */
  weeks: number;
  /** Distancia del evento vinculado (athlete_goal_events.distance) o null. */
  distance: string | null;
  /** ¿Hay evento objetivo vinculado a la periodización? */
  hasEvent: boolean;
  /** weekly_hours_target del atleta (null = el motor asume un fallback). */
  weeklyHoursTarget: number | null;
  /**
   * Horas EFECTIVAS de cada bloque del plan (`horasDelBloque`: las del bloque
   * o, si no las fija, las de la ficha). Son las que siembra el motor, así que
   * los avisos de horas se juzgan sobre ellas. Ausente o vacío = el caller no
   * las resolvió y se usa `weeklyHoursTarget` como única referencia.
   */
  horasPorBloque?: ReadonlyArray<number | null>;
  /**
   * `athletes.available_days` CRUDOS.
   *
   * `null` = el atleta NO los ha declarado → el motor asume la semana entera
   * (`ASSUMED_AVAILABLE_DAYS`) y lo AVISA (`dias_asumidos`). `undefined` = el
   * caller no pudo consultarlo (plan sin atleta resuelto) y no se avisa nada —
   * misma convención que `currentCtl`.
   *
   * Hasta la migración `20260815140000` la columna era `NOT NULL DEFAULT
   * '{1..7}'`, así que este aviso era IMPOSIBLE de escribir: "no me lo has
   * dicho" y "entreno los siete días" se guardaban idénticos.
   */
  availableDays?: number[] | null;
  /** Nº de niveles por disciplina declarados (0 = el motor asume N5). */
  declaredLevelsCount: number;
  /** El coach movió un dial de intensidad (volume_vs_intensity<0 o progresion>0). */
  hasIntensityDial?: boolean;
  /** Máximo % de TIEMPO en Z5-Z8 entre las semanas del plan (post-diales). */
  maxZ5PlusPct?: number;
  /** ¿El plan incluye un mesociclo de descarga/taper (afilamiento)? */
  hasTaperMeso?: boolean;
  /**
   * Disciplinas limitantes EFECTIVAS del plan: el override por mesociclo
   * (`mesocycles.coach_limiter_discipline`) cuando existe, y si no el limitador
   * declarado del atleta (`athletes.performance_limiter_*`) — es decir, lo que
   * `resolveEffectiveLimiterDiscipline` resuelve para cada bloque. Vacío o todo
   * `"none"`/`null` = el coach no ha priorizado ninguna disciplina y no hay nada
   * que avisar.
   */
  limiterDisciplines?: ReadonlyArray<Discipline | "none" | null | undefined>;
  /**
   * Niveles por disciplina del atleta (`athlete_discipline_levels` →
   * `athlete_levels.n`), tal cual los resuelve `resolveDisciplineLevels`. Es el
   * MISMO input que recibe el sesgo del limitador, para que el aviso no pueda
   * divergir del cálculo.
   */
  disciplineLevels?: Partial<Record<Discipline, number>> | null;
  /**
   * El CTL de hoy (calculado al vuelo, `ctlAnclaDeHoy`): ancla de la
   * proyección de carga. `null`/`0` = sin dato → aviso `ctl_desconocido` (ver
   * `ctlUnknownWarning`). `undefined` = el caller no pudo consultarlo (p.ej.
   * plan sin atleta resuelto) y no se avisa nada.
   */
  currentCtl?: number | null;
  /**
   * `origen` de `resolverModalidad` (modalidad.ts): quién dictó la modalidad
   * con la que se sembró el plan. `"asumida"` = ni la ficha ni el evento la
   * decían → aviso `modalidad_asumida`. `undefined` = el caller no la resolvió
   * (no hay nada que avisar), misma convención que `currentCtl`.
   */
  modalidadOrigen?: OrigenModalidad;
  /**
   * `contradiccion` de `resolverModalidad`: la ficha dice un deporte y el
   * evento otro (y no es el refinamiento legítimo del duatlón). `null`/ausente
   * = sin contradicción.
   */
  modalidadContradiccion?: { ficha: string; evento: string } | null;
}

/**
 * Techo doctrinal de tiempo ≥VT2 (Z5+): máximo medido en Cejuela = 11.3% élite
 * (docs/metodologias/cejuela.md); 13 deja margen de redondeo. Por encima, aunque
 * sea por decisión del coach vía diales, el motor lo señala.
 */
const Z5_DOCTRINE_CEILING_PCT = 13;

/** Computa los avisos del plan. Puro y determinista. */
/** Presupuestos que el plan siembra: los de cada bloque o, sin ellos, el de la ficha. */
function horasEfectivas(input: PlanWarningsInput): ReadonlyArray<number | null> {
  return input.horasPorBloque && input.horasPorBloque.length > 0
    ? input.horasPorBloque
    : [input.weeklyHoursTarget];
}

/** Cuánto se sale `h` de la banda `[lo, hi]` (0 si está dentro). */
function distanciaABanda(h: number, [lo, hi]: readonly [number, number]): number {
  return h > hi ? h - hi : h < lo ? lo - h : 0;
}

export function computePlanWarnings(input: PlanWarningsInput): PlanWarning[] {
  const out: PlanWarning[] = [];

  if (!input.hasEvent) {
    out.push({
      code: "sin_evento",
      message:
        "La periodización no tiene evento objetivo vinculado: se planifica con banda de distancia genérica y sin especificidad de carrera. Vincula un evento A para que el motor pueda especializar zonas y taper.",
    });
  } else {
    const min = input.distance ? MIN_WEEKS_BY_DISTANCE[input.distance] : undefined;
    if (min != null && input.weeks > 0 && input.weeks < min) {
      out.push({
        code: "ventana_insuficiente",
        message: `El plan tiene ${input.weeks} semanas para un objetivo de tipo "${input.distance}", por debajo del mínimo razonable (~${min}). Las fases van comprimidas: ajusta la fecha del evento o las expectativas de rendimiento.`,
      });
    }
    // Evento vinculado pero SIN mesociclo de descarga: el plan no afila. Es lo
    // correcto para un evento de prioridad C (train-through: se compite
    // entrenando), pero debe COMUNICARSE — un coach no debe descubrir por su
    // cuenta que su 10k llega sin taper (P2 it03, diez-k tier C).
    if (input.hasTaperMeso === false) {
      out.push({
        code: "sin_taper_train_through",
        message:
          "El plan no incluye fase de afilamiento (taper): se llega al evento entrenando (train-through), habitual en eventos de prioridad C o de preparación. Si es un objetivo principal, añade una fase de descarga antes de la fecha.",
      });
    }
    // COHERENCIA VOLUMEN ↔ DISTANCIA. El motor AVISA, nunca bloquea: el
    // entrenador manda siempre (puede ser un profesional, un atleta multideporte
    // o una decisión deliberada). Es informativo, no un error.
    const band = input.distance
      ? TYPICAL_WEEKLY_HOURS_BY_DISTANCE[input.distance]
      : undefined;
    // Se juzga cada presupuesto DISTINTO que el plan siembra (uno por bloque,
    // o el de la ficha si el caller no los resolvió) y se avisa del más
    // alejado de la banda — un aviso por plan, no uno por bloque.
    const hours = band
      ? [...new Set(horasEfectivas(input).filter((h): h is number => h != null && Number.isFinite(h) && h > 0))]
          .sort((a, b) => distanciaABanda(b, band) - distanciaABanda(a, band))[0]
      : undefined;
    if (band && hours != null) {
      const [lo, hi] = band;
      if (hours > hi || hours < lo) {
        const sentido =
          hours > hi
            ? "por ENCIMA: el plan sale sobredimensionado para ese objetivo"
            : "por DEBAJO: el plan puede quedarse corto para ese objetivo";
        out.push({
          code: "volumen_fuera_de_banda",
          message: `El plan usa ${fmtNumero(hours)} h/semana objetivo para una distancia "${input.distance}", fuera de la banda típica de esa distancia (~${lo}-${hi} h/semana) — ${sentido}. Es solo un aviso: el motor respeta la decisión del entrenador y puedes ignorarlo.`,
        });
      }
    }
  }

  if (horasEfectivas(input).some((h) => h == null)) {
    out.push({
      code: "horas_asumidas",
      message:
        "El atleta no tiene horas semanales objetivo declaradas: el volumen se ha sembrado con un valor asumido por el motor. Declara weekly_hours_target para que el plan use SU presupuesto real.",
    });
  }

  // DÍAS ENTRENABLES ASUMIDOS. Hermano de `horas_asumidas`, y hasta la
  // migración `20260815140000_athletes_available_days_nullable.sql` era
  // imposible de escribir: `available_days` era NOT NULL DEFAULT '{1..7}', así
  // que "aún no me lo ha dicho" y "entrena los siete días" eran la MISMA fila.
  //
  // No es una suposición inocente. De los días cuelgan las dos cosas que
  // dimensionan la semana — el tope de sesiones (`capSessionsByDays`: días × 2)
  // y el techo de duras (`hardCap`, foto-fill.ts) — así que asumir 7 le da al
  // atleta el plan de alguien que entrena todos los días.
  //
  // `undefined` (el caller no consultó al atleta) NO avisa: solo el `null`
  // explícito, que es "consultado y sin declarar". Misma convención que
  // `currentCtl`, y la razón por la que un plan sin atleta resuelto no se
  // llena de avisos que nadie puede accionar.
  if (input.availableDays === null) {
    out.push({
      code: "dias_asumidos",
      message:
        "El atleta no tiene días entrenables declarados: el motor ha asumido que puede entrenar los 7 días de la semana. Eso ensancha el tope de sesiones y el techo de sesiones duras, así que el plan puede ir más cargado de lo que su semana real admite. Declara sus días disponibles en la ficha del atleta y vuelve a generar.",
    });
  }

  // CTL DE PARTIDA AUSENTE: la foto no proyectará TSB ni rampa (fetch-foto-core.ts).
  // `undefined` = el caller no lo consultó → no se inventa un aviso tampoco.
  if (input.currentCtl !== undefined) {
    const ctlWarn = ctlUnknownWarning(input.currentCtl);
    if (ctlWarn) out.push(ctlWarn);
  }

  // MODALIDAD — precedencia ficha → evento → aviso (decisión del entrenador
  // 2026-08-29; `resolverModalidad`, modalidad.ts). Tercer hermano de
  // `horas_asumidas` y `dias_asumidos`: el motor NECESITA una modalidad para
  // repartir, así que cuando ni la ficha ni el evento la dicen asume triatlón —
  // y a partir de hoy lo DICE. Es la suposición más cara de las tres: decide
  // qué DISCIPLINAS existen en el plan, no cuánto se entrena de ellas.
  if (input.modalidadOrigen === "asumida") {
    out.push({
      code: "modalidad_asumida",
      message:
        "Ni la ficha del atleta ni el evento objetivo dicen su modalidad: el motor ha asumido TRIATLÓN y reparte horas entre natación, ciclismo y carrera. Si es un corredor, ciclista o nadador puro, el plan le está sembrando disciplinas que no entrena. Declara la modalidad en su ficha y vuelve a generar.",
    });
  }
  // La ficha dice un deporte y el evento otro. Manda la FICHA (él lo decidió
  // así), pero el motor no elige por el coach a sus espaldas: se lo enseña.
  if (input.modalidadContradiccion) {
    const { ficha, evento } = input.modalidadContradiccion;
    out.push({
      code: "modalidad_contradictoria",
      message: `La ficha del atleta dice "${ficha}" y el evento objetivo es de "${evento}". Manda la FICHA: el plan se ha sembrado como "${ficha}". Si de verdad prepara ese evento, cambia su modalidad en la ficha; si el evento está mal vinculado, corrígelo.`,
    });
  }

  if (input.declaredLevelsCount === 0) {
    out.push({
      code: "nivel_asumido",
      message:
        "El atleta no tiene niveles por disciplina declarados: el motor ha asumido un nivel medio (N5). Declara los niveles para individualizar sesiones, volumen y complejidad.",
    });
  }

  // LIMITADOR ELEGIDO PERO INERTE. El coach prioriza una disciplina (toggle del
  // bloque o limitador declarado del atleta) y el motor la lee… pero
  // `computeGapNormalizado` necesita el nivel de ESA disciplina Y el de al menos
  // otra para medir la brecha; sin ellos devuelve `hasEnoughData: false` y el
  // bonus queda en 0. El comportamiento es correcto (sin datos, sin sesgo), pero
  // hasta ahora era MUDO: el coach creía haber priorizado natación y el reparto
  // salía idéntico. Se consume aquí la señal que ya existía.
  const chosenLimiters = [
    ...new Set(
      (input.limiterDisciplines ?? []).filter(
        (d): d is Discipline => d != null && d !== "none",
      ),
    ),
  ];
  const inertLimiters = chosenLimiters.filter(
    (d) => !computeGapNormalizado(d, input.disciplineLevels ?? null).hasEnoughData,
  );
  if (inertLimiters.length > 0) {
    const one = inertLimiters.length === 1;
    const labels = inertLimiters.map((d) => INTENT_DISCIPLINE_META[d].label).join(", ");
    out.push({
      code: "limitador_sin_efecto",
      message: `Has priorizado ${labels} como ${one ? "disciplina limitante" : "disciplinas limitantes"}, pero el atleta no tiene niveles por disciplina suficientes para medir la brecha: hace falta el nivel de ${one ? "esa disciplina" : "esas disciplinas"} Y el de al menos otra. Sin esos datos el sesgo del limitador vale 0, así que esa prioridad NO está moviendo el reparto (ni horas ni zonas). Declara los niveles en la ficha del atleta, en «Niveles por disciplina».`,
    });
  }

  // TECHO DOCTRINAL Z5+. El techo es del PLAN, no de los diales: hasta ahora la
  // condición exigía `hasIntensityDial`, así que un plan cuya metodología ya
  // prescribía >13% en Z5+ sin que el coach tocara nada NO podía disparar el
  // aviso nunca — un guardarraíl que solo mira una de las dos formas de
  // romperlo. Sigue habiendo DOS mensajes porque la acción es distinta: con
  // dial, el coach baja el dial; sin dial, es la metodología la que se pasa.
  const maxZ5Plus = input.maxZ5PlusPct ?? 0;
  if (maxZ5Plus > Z5_DOCTRINE_CEILING_PCT) {
    out.push(
      input.hasIntensityDial
        ? {
            code: "dial_fuera_doctrina",
            message: `Los diales de intensidad del coach llevan el tiempo en Z5+ hasta ${maxZ5Plus.toFixed(1)}% en la semana más dura, por encima del techo doctrinal (~11% élite, Cejuela). El motor respeta la decisión del coach, pero la señala: es un plan más agresivo que la doctrina por defecto.`,
          }
        : {
            code: "z5_fuera_doctrina",
            message: `La semana más dura del plan llega al ${maxZ5Plus.toFixed(1)}% del tiempo en Z5+, por encima del techo doctrinal (~11% élite, Cejuela) — y aquí NO hay diales del coach de por medio: sale de la distribución de la metodología elegida. Revisa la metodología del plan o baja la intensidad de esas semanas.`,
          },
    );
  }

  return out;
}

/**
 * Aviso de CONTENIDO GENERADO (Capa 3): N sesiones se enlazaron con un entreno
 * adaptado de una zona adyacente porque la biblioteca no tenía uno dedicado para
 * la coordenada. Se computa TARDE (tras enlazar el catálogo, cuando ya se conoce
 * el conteo), por eso vive fuera de computePlanWarnings. Honestidad: el coach ve
 * que ese contenido es provisional y debe validarlo (docs/specs/planificacion-
 * 3-capas). null si no hubo generación. Puro y determinista.
 */
export function generatedContentWarning(count: number): PlanWarning | null {
  if (count <= 0) return null;
  return {
    code: "contenido_generado",
    message: `Este plan incluye ${count} ${count === 1 ? "sesión" : "sesiones"} con contenido GENERADO: adaptado de una zona adyacente de tu biblioteca porque no había un entreno dedicado para esa coordenada (disciplina × zona). ${count === 1 ? "Es provisional" : "Son provisionales"} — revísal${count === 1 ? "a" : "as"} y valídal${count === 1 ? "a" : "as"} para incorporarl${count === 1 ? "a" : "as"} a tu biblioteca.`,
  };
}

/**
 * HORIZONTE (R2 · paso 3) — EL RASTRO de la MATERIALIZACIÓN AUTOMÁTICA.
 *
 * Con el horizonte encendido, abrir el plan puede ESCRIBIR entrenos que el
 * coach no ha pedido en ese gesto (`materializacion-automatica.ts`). Eso es
 * exactamente lo que el núcleo evita en todo lo demás («propone, no pisa»), y
 * lo único que lo hace admisible es que se DIGA: automático sin rastro es una
 * sorpresa; automático con rastro es un ayudante.
 *
 * Por eso el mensaje nombra las FECHAS —no "se materializaron 2 semanas"— y
 * dice que no se ha tocado nada de lo que ya había: las dos cosas que el coach
 * necesita para no tener que ir a comprobarlo.
 *
 * `null` si no se materializó ninguna semana (el caso normal, y el único con el
 * interruptor apagado). Puro y determinista: las fechas se formatean con el
 * mismo `formatShortDate` que el resto de la pantalla.
 */
export function semanasMaterializadasWarning(
  weekStarts: readonly string[],
): PlanWarning | null {
  if (weekStarts.length === 0) return null;
  const fechas = [...weekStarts].sort().map((w) => formatShortDate(w));
  const una = fechas.length === 1;
  return {
    code: "semanas_materializadas",
    message:
      `Se han puesto los entrenos de la ${una ? "semana" : "semanas"} del ` +
      `${fechas.join(", ")} al abrir el plan: ${una ? "entró" : "entraron"} en el ` +
      `horizonte de materialización. Solo se ha escrito donde no había nada — ` +
      `lo que ya estaba puesto, editado o validado sigue intacto.`,
  };
}

/**
 * PATH B — aviso de SESIONES GENERADAS ON-DEMAND. HERMANO de
 * `generatedContentWarning`, no una ampliación suya, y por eso tiene código
 * propio: aquel avisa de contenido ADAPTADO de una zona vecina (el estímulo
 * NO es el prescrito) y este de contenido NUEVO en la zona CORRECTA (el
 * estímulo sí lo es, pero no lo ha escrito el coach). Conflarlos borraría
 * justo la distinción que el coach necesita para decidir qué revisar antes.
 * `null` si no hubo ninguna (el caso normal: el interruptor está apagado).
 */
export function generatedNewSessionsWarning(count: number): PlanWarning | null {
  if (count <= 0) return null;
  const una = count === 1;
  return {
    code: "sesion_generada_nueva",
    message: `Este plan incluye ${count} ${una ? "sesión GENERADA entera" : "sesiones GENERADAS enteras"} porque tu biblioteca no tiene ningún entreno de esa disciplina en esa zona: en vez de servirte la zona vecina, se ${una ? "ha escrito la sesión" : "han escrito las sesiones"} en la zona CORRECTA. ${una ? "No está" : "No están"} en tu biblioteca y ${una ? "es provisional" : "son provisionales"}: ${una ? "la tienes" : "las tienes"} en "Por validar" con el entreno completo escrito en la propia sesión.`,
  };
}

/**
 * Aviso de RESTRICCIÓN APLICADA AL CALENDARIO (F1 · lesión, ver injuries.ts):
 * el resultado CONCRETO de imponer las restricciones DURAS de la ficha del
 * atleta (disciplina excluida, tope de zona) al generar ESTE plan. Se
 * computa TARDE, igual que `generatedContentWarning`/`levelGapWarning`
 * (necesita los contadores de `assignCatalogWorkouts`), y complementa —
 * nunca sustituye— a `restriccion_lesion` (`computeRestrictionWarnings`,
 * injuries.ts): aquel dice QUÉ restricción manda y POR QUÉ lesión; este dice
 * QUÉ pasó de verdad con las sesiones — "qué se cambió y qué se puso en su
 * lugar" (o que no se puso nada, y por qué). Puro y determinista; `null` si
 * las tres cuentas son 0 (atleta sin restricciones activas, o restricciones
 * que no llegaron a afectar ninguna sesión de este plan).
 */
export interface RestrictionContentAdjustments {
  /**
   * Sesiones que NO se han generado porque su disciplina está excluida por
   * una restricción de la ficha (`sin:<disc>`). Hueco DELIBERADO.
   */
  excludedCount: number;
  /**
   * Sesiones servidas en una zona MÁS BAJA que la prescrita por un
   * `tope_zona` de la ficha. Contenido REAL del catálogo, adaptado.
   */
  zoneCappedCount: number;
  /**
   * Sesiones que NI SIQUIERA al tope de zona permitido encontraron
   * contenido del catálogo. Hueco, no inventado.
   */
  zoneCapGapCount: number;
}

export function restrictionContentAdjustedWarning(
  a: RestrictionContentAdjustments,
): PlanWarning | null {
  if (a.excludedCount <= 0 && a.zoneCappedCount <= 0 && a.zoneCapGapCount <= 0) return null;
  const parts: string[] = [];
  if (a.excludedCount > 0) {
    const plural = a.excludedCount !== 1;
    parts.push(
      `${a.excludedCount} ${plural ? "sesiones no se han generado" : "sesión no se ha generado"} porque su disciplina está excluida por una lesión de la ficha`,
    );
  }
  if (a.zoneCappedCount > 0) {
    const plural = a.zoneCappedCount !== 1;
    parts.push(
      `${a.zoneCappedCount} ${plural ? "sesiones se han servido" : "sesión se ha servido"} en una zona más baja que la prescrita, por el tope de zona de una lesión (contenido real del catálogo, marcado para tu validación)`,
    );
  }
  if (a.zoneCapGapCount > 0) {
    const plural = a.zoneCapGapCount !== 1;
    parts.push(
      `${a.zoneCapGapCount} ${plural ? "sesiones se han quedado" : "sesión se ha quedado"} sin entreno: ni siquiera al tope de zona permitido había contenido en el catálogo`,
    );
  }
  return {
    code: "restriccion_adaptada",
    message: `Este plan se ha adaptado a las restricciones de la ficha del atleta: ${parts.join("; ")}. Son huecos y ajustes deliberados por seguridad, no un fallo del motor — revísalos en el calendario (cola «Por validar» para los servidos en otra zona).`,
  };
}

/**
 * Aviso de CALENDARIO AJUSTADO: el reparto por días no pudo cumplir todas las
 * reglas de separación y recuperación. Antes estos avisos se computaban y se
 * DESCARTABAN en silencio (P2 it12); ahora llegan al coach. Puro.
 *
 * ── QUÉ CAMBIÓ, Y POR QUÉ EL RECUENTO SOLO NO BASTABA ───────────────────────
 * Este aviso nació contando SEMANAS EN LAS QUE AL SCHEDULER LE COSTÓ
 * (`schedWarningWeeks`), que no es lo mismo que "qué quedó roto". El scheduler
 * podía negarse a colocar una sesión —y avisar— mientras la capa de abajo
 * (`assignDays`) la colocaba igual con una rotación ciega: dos duras el mismo
 * día, tres sesiones en un día, un nado sin piscina. El coach leía "en 3
 * semanas el reparto no pudo cumplir todas las reglas" y no tenía forma de
 * saber que la regla se había roto de verdad, ni dónde.
 *
 * Ahora el aviso lleva las DOS cosas: cuántas semanas le costaron, y qué
 * quedó ROTO en el calendario final, medido sobre las asignaciones que se
 * escriben (`countPlacementBreaches`, session-scheduler.ts) con el día y el
 * motivo. `null` si no hubo ni lo uno ni lo otro.
 *
 * NIVEL DE EVIDENCIA de cada regla, para que el texto no mienta:
 *  · fuerza junto a resistencia dura → EVIDENCIA (Hickson 1980; meta Wilson
 *    2012; Robineau 2016 mide la separación: <6 h degrada, ≥6 h preserva).
 *  · ≥48-72 h entre duras del MISMO sistema → EVIDENCIA (glucógeno/DOMS).
 *  · dos duras de DISTINTA disciplina de resistencia el mismo día →
 *    HEURÍSTICA declarada, no medida (ver cabecera de session-scheduler.ts).
 *    Se avisa igual, pero se nombra como lo que es.
 */
export interface SchedulerAdjustments {
  /** Semanas en las que `scheduleWeek` no pudo cumplir todas las reglas. */
  weeksWithWarnings: number;
  /** Dos o más duras (Z4+) el mismo día, en el reparto FINAL. [heurística] */
  twoHardSameDay: number;
  /** Días por encima del tope de sesiones/día, en el reparto FINAL. */
  overCapacity: number;
  /** Fuerza el mismo día que una dura de resistencia. [evidencia] */
  strengthWithHard: number;
  /** Duras del MISMO sistema a <48 h. [evidencia] */
  sameSystemTooClose: number;
  /** Sesiones fuera de sus días permitidos (piscina/material de la ficha). */
  outsideAllowedDays: number;
  /** Ejemplos concretos («semana del 2026-08-18 — martes: …»). */
  details: readonly string[];
}

export function schedulerAdjustedWarning(
  input: number | SchedulerAdjustments,
): PlanWarning | null {
  // Compat: el recuento pelado sigue valiendo (tests y llamadas antiguas).
  const a: SchedulerAdjustments =
    typeof input === "number"
      ? {
          weeksWithWarnings: input,
          twoHardSameDay: 0,
          overCapacity: 0,
          strengthWithHard: 0,
          sameSystemTooClose: 0,
          outsideAllowedDays: 0,
          details: [],
        }
      : input;

  const broken =
    a.twoHardSameDay + a.overCapacity + a.strengthWithHard + a.sameSystemTooClose + a.outsideAllowedDays;
  if (a.weeksWithWarnings <= 0 && broken <= 0) return null;

  const parts: string[] = [];
  if (a.strengthWithHard > 0) {
    parts.push(
      `${a.strengthWithHard} ${a.strengthWithHard === 1 ? "día junta" : "días juntan"} fuerza con una sesión dura de resistencia (interferencia demostrada: conviene separarlas ≥6 h o cambiarlas de día)`,
    );
  }
  if (a.sameSystemTooClose > 0) {
    parts.push(
      `${a.sameSystemTooClose} ${a.sameSystemTooClose === 1 ? "par de sesiones duras de la misma disciplina queda" : "pares de sesiones duras de la misma disciplina quedan"} a menos de 48 h (recuperación del mismo sistema)`,
    );
  }
  if (a.twoHardSameDay > 0) {
    parts.push(
      `${a.twoHardSameDay} ${a.twoHardSameDay === 1 ? "día lleva" : "días llevan"} dos sesiones duras (criterio del entrenador, no medido en la literatura para resistencia+resistencia)`,
    );
  }
  if (a.overCapacity > 0) {
    parts.push(
      `${a.overCapacity} ${a.overCapacity === 1 ? "día supera" : "días superan"} el tope de sesiones por día`,
    );
  }
  if (a.outsideAllowedDays > 0) {
    parts.push(
      `${a.outsideAllowedDays} ${a.outsideAllowedDays === 1 ? "sesión cae" : "sesiones caen"} fuera de los días permitidos en la ficha (p.ej. días con piscina)`,
    );
  }

  if (parts.length === 0) {
    // Al scheduler le costó, pero el reparto final cumple: el mensaje de siempre.
    return {
      code: "calendario_ajustado",
      message: `En ${a.weeksWithWarnings} ${a.weeksWithWarnings === 1 ? "semana" : "semanas"} el reparto por días no pudo cumplir todas las reglas de recuperación (p.ej. una sesión dura o una larga sin hueco ideal en los días disponibles del atleta). El motor las colocó lo mejor posible; revisa esas semanas o añade un día de entrenamiento.`,
    };
  }

  const ejemplos = a.details.length > 0 ? ` Por ejemplo: ${a.details.slice(0, 4).join("; ")}.` : "";
  return {
    code: "calendario_ajustado",
    message: `Las sesiones de este plan NO caben en los días disponibles del atleta sin romper alguna regla de separación: ${parts.join("; ")}.${ejemplos} El motor las ha colocado lo mejor posible en vez de hacerlas desaparecer, pero esto NO está resuelto: añade un día de entrenamiento, reduce las sesiones duras de la semana, o mueve alguna a mano.`,
  };
}

/* ────────────────────────────────────────────────────────────────────────────
 * REPARTO DEL GIMNASIO — un aviso por cada CESIÓN aplicada
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Cuando la resistencia y el gimnasio no caben en los días del atleta, algo
 * cede. QUÉ cede y en qué ORDEN es doctrina del entrenador (2026-08-16, ver
 * `reparto-gimnasio.ts`); estos cuatro avisos dicen QUÉ se cedió de verdad en
 * ESTE plan y POR QUÉ, con la cita de la regla que lo autoriza.
 *
 * Los cuatro comparten una propiedad que este proyecto exige: **su condición
 * puede ser falsa**. Con una agenda holgada `seedPlanVolumeCore` no acumula
 * ninguna cesión, `cesionesGimnasio` llega `undefined` y no se emite ninguno —
 * a diferencia de un aviso que salta en todo plan generado, que no informa de
 * nada (mismo criterio que `rampaExcedeElTope`, doctrina-carga.ts).
 *
 * Los cuatro son PUROS y devuelven `null` cuando su contador está a 0. Se
 * computan TARDE (después de la siembra de horas, paso 3b de fillFotoGridCore),
 * así que viajan por `appendPlanWarning` como `contenido_generado` y compañía.
 */

/** Sesiones de fuerza que comparten día con una de resistencia SUAVE. */
export function gymSharedDayWarning(counts: {
  semanas: number;
  sesiones: number;
}): PlanWarning | null {
  if (counts.semanas <= 0 || counts.sesiones <= 0) return null;
  const s = counts.sesiones !== 1;
  const w = counts.semanas !== 1;
  return {
    code: "gym_comparte_dia",
    message: `Para que la semana cupiera en los días disponibles del atleta sin quitarle sesiones de resistencia, ${counts.sesiones} ${s ? "sesiones de fuerza comparten" : "sesión de fuerza comparte"} día con una sesión de resistencia SUAVE (Z1/Z2), en ${counts.semanas} ${w ? "semanas" : "semana"}. Es la primera cesión de la doctrina, y está medida: 6 h después de fuerza pesada, una sesión por debajo del umbral sale intacta; una de umbral o VO₂máx sale comprometida (Doma & Deakin 2014, n=15 corredores entrenados). CÓMO HACERLO: sepáralas al menos ${SEPARACION_MINIMA_H} h —idealmente ${SEPARACION_PREFERIDA_H}— y haz PRIMERO la sesión de resistencia, que es la prioritaria del triatleta. El calendario no guarda hora del día, así que esa parte la pones tú.`,
  };
}

/** Sesiones de gimnasio recortadas para que la semana quepa. */
export function gymTrimmedWarning(counts: {
  semanas: number;
  sesionesRecortadas: number;
}): PlanWarning | null {
  if (counts.semanas <= 0 || counts.sesionesRecortadas <= 0) return null;
  const s = counts.sesionesRecortadas !== 1;
  const w = counts.semanas !== 1;
  return {
    code: "gym_recortado",
    message: `Compartir día no bastó: se ${s ? "han quitado" : "ha quitado"} ${counts.sesionesRecortadas} ${s ? "sesiones" : "sesión"} de gimnasio en ${counts.semanas} ${w ? "semanas" : "semana"} para que la resistencia no cediera. Es la segunda cesión de la doctrina y NO borra el estímulo: en los dos metaanálisis mayores (n=652 y n=894) las sesiones/semana NO fueron moderador del efecto, y 1 sesión/semana conserva fuerza y masa hasta 32 semanas si se mantiene la carga relativa (Spiering 2021). QUÉ HACER: **redistribuye el volumen** de la sesión que falta entre las que quedan (más series), y NO bajes la carga — por debajo del ${INTENSIDAD_MINIMA_PCT_1RM}% de 1RM el efecto desaparece (Llanos-Lagos 2024: 40-79% 1RM no da efecto significativo). El motor no reparte solo ese volumen: la dosis por sesión sale de tu escalera de fuerza y no se toca sin que tú lo digas.`,
  };
}

/** Horas de resistencia recortadas para que la sesión no se alargue. */
export function volumeTrimmedWarning(counts: {
  semanas: number;
  recortePctMax: number;
  crecimientoSesionPctMax: number;
}): PlanWarning | null {
  if (counts.semanas <= 0) return null;
  const w = counts.semanas !== 1;
  const cola =
    counts.crecimientoSesionPctMax > 0
      ? ` AUN ASÍ la duración media por sesión sube hasta un ${fmtNumero(counts.crecimientoSesionPctMax)}% en la peor semana: el recorte topa en el ${RECORTE_HORAS_MAX_PCT}% que fija la doctrina y el motor NO puede añadir un día para arreglarlo (menos de 2 días de descanso a la semana multiplica por 5,2 el riesgo de lesión, Ristolainen 2014). Si ese crecimiento no te vale, hay que quitar carga del objetivo o revisar los días disponibles del atleta.`
      : " Con eso la duración media por sesión se queda plana: ninguna sesión se alarga por haber quitado otras.";
  return {
    code: "volumen_recortado",
    message: `En ${counts.semanas} ${w ? "semanas" : "semana"} se han recortado horas de resistencia (hasta un ${fmtNumero(counts.recortePctMax)}%) MANTENIENDO la intensidad. Es deliberado: la premisa de "mantener las horas a toda costa" está retirada — en 44 estudios el volumen semanal no se asoció con el VO₂máx ni con la contrarreloj en ciclistas entrenados (Cove 2025) — y sin este recorte, quitar sesiones alarga las que quedan, que es justo lo que dispara el riesgo (superar en +10% la sesión más larga de los últimos 30 días: HR 1,64, Frandsen 2025, n=5.205).${cola}`,
  };
}

/** Frecuencia de resistencia recortada: la ÚLTIMA cesión, la que más duele. */
export function frequencyTrimmedWarning(counts: {
  semanas: number;
  sesionesPerdidas: number;
}): PlanWarning | null {
  if (counts.semanas <= 0 || counts.sesionesPerdidas <= 0) return null;
  const s = counts.sesionesPerdidas !== 1;
  const w = counts.semanas !== 1;
  return {
    code: "frecuencia_recortada",
    message: `ÚLTIMO recurso agotado: en ${counts.semanas} ${w ? "semanas" : "semana"} ${s ? "se han quitado" : "se ha quitado"} ${counts.sesionesPerdidas} ${s ? "sesiones" : "sesión"} de resistencia porque no cabían en los días disponibles del atleta ni compartiendo día con la fuerza, ni recortando el gimnasio, ni recortando horas. El motor NO resuelve esto añadiendo un día de entreno (menos de 2 días de descanso a la semana multiplica por 5,2 el riesgo de lesión, Ristolainen 2014) ni alargando las sesiones que quedan. Lo que sí puedes hacer tú: ampliar los días disponibles del atleta en su ficha si de verdad los tiene, o bajar el objetivo de horas semanales para que el plan sea coherente con su semana real.`,
  };
}

/**
 * Código del aviso de DÍAS DE ENTRENO RECORTADOS POR DOCTRINA. Exportado para
 * que `seedPlanVolumeCore` pueda además RETIRARLO cuando el recorte desaparece
 * (el atleta pasa a declarar ≤ techo) — mismo patrón de limpieza que
 * `syncDayAvailabilityWarning` con `dias_disponibles_cambiados`.
 */
export const DIAS_ENTRENO_RECORTADOS_CODE = "dias_entreno_recortados";

/**
 * Aviso de DÍAS DE ENTRENO RECORTADOS (J3 · «el plan no respira»): el atleta
 * tiene más días disponibles que el techo de doctrina y el plan usa SOLO el
 * techo, dejando el resto como descanso.
 *
 * El hallazgo que cierra: el motor leía «días disponibles» como «días que hay
 * que llenar» — 7,0 días de 7 ocupados en cinco planes, también en semanas
 * REC, cero días libres en 24 semanas de Ironman. La regla (≥2 días de
 * descanso, ≤5 de entreno; Ristolainen 2014) existía escrita en
 * `doctrina-gimnasio.ts` y nadie la llamaba. Ahora que se llama, el recorte
 * NUNCA es mudo: este aviso dice cuántos días se usan y por qué.
 *
 * `declarados` distingue la ficha real («declaró 7») de la suposición del
 * motor (`available_days` null → asume 7 y ya avisa `dias_asumidos`): el
 * mensaje no puede atribuirle al atleta una declaración que no hizo.
 *
 * Puro y determinista; `null` cuando no hubo recorte (atleta con ≤ techo días
 * — la condición PUEDE ser falsa, como todo aviso de este canal).
 */
export function trainingDaysCappedWarning(input: {
  /** Días disponibles con los que trabajó el seed (declarados o asumidos). */
  diasDisponibles: number;
  /** Días de entreno que el plan usa de verdad (el techo de doctrina). */
  diasUsados: number;
  /** ¿Los días salen de la ficha del atleta (true) o los asumió el motor? */
  declarados: boolean;
}): PlanWarning | null {
  if (!Number.isFinite(input.diasDisponibles) || !Number.isFinite(input.diasUsados)) return null;
  if (input.diasUsados >= input.diasDisponibles) return null;
  const libres = 7 - input.diasUsados;
  const origen = input.declarados
    ? `El atleta declara ${input.diasDisponibles} días disponibles`
    : `El atleta no tiene días declarados y el motor asume ${input.diasDisponibles}`;
  return {
    code: DIAS_ENTRENO_RECORTADOS_CODE,
    message: `${origen}, pero cada semana del plan se dimensiona para un máximo de ${input.diasUsados} días de entreno, con ${libres} pensados para descanso completo — también en las semanas de descarga. «Disponible» es un techo que el atleta ofrece, no una cuota que llenar: con menos de 2 días de descanso semanales el riesgo de lesión se multiplica por 5,2 (Ristolainen 2014). No hay nada que arreglar; si quieres que este atleta entrene más días por semana, ese techo es un parámetro de doctrina (MAX_DIAS_ENTRENO_SEMANA) que se calibra contigo, no plan a plan.`,
  };
}

/**
 * Aviso de DÍAS DISPONIBLES CAMBIADOS: el plan se generó con unos días
 * entrenables y la ficha del atleta ya tiene otros, así que `count` sesiones
 * están programadas en días en los que el atleta ya NO puede entrenar.
 *
 * Por qué hace falta, y por qué NO se recoloca solo: cambiar
 * `athletes.available_days` es hoy una escritura de columna y dos
 * `revalidatePath` (`upsertAthleteField`, lib/athletes/field-actions.ts) — el
 * plan ya generado conserva sus fechas indefinidamente, el banner de drift no
 * lo ve (`loadCalendarDrift` solo compara la rejilla contra el calendario, y
 * un cambio de días no toca ninguna de las dos tablas) y no había ningún
 * aviso. El atleta puede además cambiarlos él mismo desde `/perfil`.
 *
 * Recolocar automáticamente NO se hace aquí a propósito: cuando las sesiones
 * no caben en los días nuevos, la salida correcta es decidir entre romper una
 * regla de separación o mover una sesión a otra semana, y eso es DOCTRINA del
 * entrenador, no del motor. Se avisa y se deja la decisión — misma postura
 * que `clonedDayAvailabilityWarning`, del que este aviso es el hermano para
 * el MISMO atleta (aquel solo se calcula al clonar a otro).
 */
export function dayAvailabilityChangedWarning(
  count: number,
  availableDays?: readonly number[],
): PlanWarning | null {
  if (count <= 0) return null;
  const plural = count !== 1;
  const dias =
    availableDays && availableDays.length > 0
      ? ` Días entrenables actuales de la ficha: ${availableDays
          .map((d) => DAY_NAMES_SHORT[d - 1] ?? String(d))
          .join(", ")}.`
      : "";
  return {
    code: "dias_disponibles_cambiados",
    message: `${count} ${plural ? "sesiones de este plan están programadas" : "sesión de este plan está programada"} en días en los que el atleta ya NO puede entrenar (la ficha se ha cambiado después de generar el plan).${dias} El motor no las recoloca solo: recolocarlas puede obligar a juntar dos sesiones duras o a mover una sesión de semana, y esa decisión es tuya. Pulsa «Regenerar» para que el motor reparta con los días nuevos, o ${plural ? "muévelas" : "muévela"} a mano.`,
  };
}

/** Nombres cortos de día para los avisos (índice 0 = lunes). */
const DAY_NAMES_SHORT = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/**
 * Aviso de DÍA NO DISPONIBLE TRAS CLONAR: `clonePeriodizationToAthlete`
 * (clone-periodization-actions.ts) conserva el DÍA DE LA SEMANA de cada
 * asignación del plan origen (mismo criterio que `remapPlanDates`: lunes→
 * lunes, sábado→sábado…), pero eso no comprueba si el atleta DESTINO puede
 * entrenar ese día (`athletes.available_days`) — antes esto era una pérdida
 * SILENCIOSA (docblock de clone-level-adaptation.ts). No se corrige moviendo
 * asignaciones (eso es recolocar el calendario, la complejidad de scheduler
 * que la estrategia in-place de la adaptación de nivel decidió NO
 * re-ejecutar): solo se cuenta y se avisa, para que el coach decida —
 * moverlas a mano (drag&drop ya existe) o ajustar los días disponibles del
 * atleta. `count` lo calcula `countUnavailableDayAssignments`
 * (clone-periodization.ts). `null` si `count` es 0. Puro.
 */
export function clonedDayAvailabilityWarning(count: number): PlanWarning | null {
  if (count <= 0) return null;
  const plural = count !== 1;
  return {
    code: "dia_no_disponible_clonado",
    message: `Este plan es una copia: ${count} ${plural ? "sesiones cayeron" : "sesión cayó"} en el mismo día de la semana que en el plan origen, pero el atleta destino no está disponible ese día (ficha del atleta → días disponibles). El contenido y el nivel SÍ están adaptados; ${plural ? "muévelas" : "muévela"} a mano al día que corresponda, o amplía los días disponibles del atleta.`,
  };
}

/**
 * Aviso de CAPA 3 FALLIDA (docs/specs/planificacion-3-capas): enlazar el
 * calendario de sesiones con el catálogo (`assignCatalogWorkouts`) y/o
 * colocar la fuerza (`assignStrengthSessions`) no se completó.
 *
 * EL BUG QUE ESTO CIERRA: `fillFotoGridCore` sigue devolviendo `ok: true` en
 * este caso a propósito (rejilla + horas — Capas 1-2 — SÍ se escribieron y
 * son un producto válido por sí solas), así que el toast de "Rellenar foto"
 * ("N semanas · M celdas") sigue anunciando éxito. Sin este aviso, un fallo
 * total de Capa 3 antes desaparecía en un `catch` mudo (ni `console.error`) y
 * un `ok: false` de `assignCatalogWorkouts` no dejaba NINGÚN rastro visible —
 * el coach leía éxito mientras el calendario se quedaba exactamente como
 * estaba (o a medias). Puro; puede combinar 1 o 2 motivos. `null` si no hubo
 * ninguno.
 */
export function catalogAssignmentFailedWarning(
  reasons: ReadonlyArray<{ step: "calendario" | "fuerza"; detail: string }>,
): PlanWarning | null {
  if (reasons.length === 0) return null;
  const parts = reasons.map((r) =>
    r.step === "calendario"
      ? `el calendario de sesiones (enlazar cada celda de la rejilla con un entreno del catálogo) no se pudo completar: ${r.detail}`
      : `las sesiones de fuerza no se pudieron colocar en el calendario: ${r.detail}`,
  );
  return {
    code: "capa3_fallida",
    message: `La rejilla y las horas SÍ se guardaron, pero ${parts.join("; y ")}. El calendario de este plan puede tener menos entrenos concretos de los que esperas (o los mismos de antes de "Rellenar foto"). Revísalo y vuelve a pulsar "Rellenar foto" o "Regenerar" para reintentarlo.`,
  };
}

/* -------------------------------------------------------------------------- */
/* COPIA INCOMPLETA (clonar a otro atleta · instanciar una plantilla)          */
/* -------------------------------------------------------------------------- */

/**
 * Una parte del plan que NO llegó a la copia, con el porqué ya traducido.
 *
 * `parte` se escribe en el idioma del entrenador y nombra lo que él ve en
 * pantalla ("la semana tipo", "las zonas que habías fijado a mano"), no la
 * tabla. `motivo` sale SIEMPRE de la puerta única (`registrarError`), así que
 * nunca lleva SQLSTATE ni inglés.
 */
export interface ParteNoCopiada {
  parte: string;
  motivo: string;
}

/**
 * Aviso de COPIA INCOMPLETA — hermano exacto de `capa3_fallida` y con la misma
 * razón de existir.
 *
 * EL BUG QUE ESTO CIERRA: `clonePeriodizationToAthlete` y
 * `applyTemplateToAthlete` declaran NO FATAL todo lo que viene después de la
 * estructura ("el plan ya es usable con lo insertado") y devuelven `ok: true`
 * a secas. El criterio no es falso —el plan clonado con su estructura SÍ se
 * puede abrir y editar— pero la conclusión sí lo era: el diálogo pintaba un
 * toast VERDE ("Plan clonado a Marta.") mientras la semana tipo, las zonas que
 * el entrenador había fijado A MANO, las horas, el detalle de gimnasio o la
 * adaptación al nivel del atleta destino se habían quedado por el camino, cada
 * una con su `console.error(... "(non-fatal)")` que solo existe en los logs de
 * Vercel. Es la familia del «Listo: 116» sobre 30 escrituras que no ocurrieron.
 *
 * Un toast se va en cuatro segundos y el entrenador abre el plan DESPUÉS, así
 * que la señal no puede vivir solo ahí: este aviso va a `plan_warnings` y sigue
 * en la página del plan hasta que él lo resuelve — el mismo canal que ya usan
 * `capa3_fallida`, `brecha_nivel` y `dia_no_disponible_clonado`.
 *
 * Puro. `null` si no faltó nada (el camino normal, que sigue siendo un toast
 * verde y ninguna fila en `plan_warnings`).
 */
export function partialCopyWarning(
  partes: readonly ParteNoCopiada[],
  origen: "clon" | "plantilla",
): PlanWarning | null {
  if (partes.length === 0) return null;
  const queSeHizo =
    origen === "clon"
      ? "La estructura del plan (mesociclos, semanas y sesiones) SÍ se copió"
      : "El plan SÍ se creó desde la plantilla (mesociclos, semanas y sesiones)";
  const lista = partes.map((p) => `${p.parte} (${p.motivo})`).join("; ");
  const plural = partes.length !== 1;
  return {
    code: "copia_incompleta",
    message: `${queSeHizo}, pero ${partes.length} ${plural ? "partes no llegaron" : "parte no llegó"}: ${lista}. Revisa ${plural ? "esas partes" : "esa parte"} antes de dar el plan por bueno: lo que falta NO se rellena solo. Las HORAS se recuperan con "Rellenar foto"; el % de ZONA no, porque ese botón necesita las zonas ya puestas y se niega sin ellas ("No hay objetivos de zona") — si es eso lo que falta, borra esta copia y vuelve a hacerla. La semana tipo y el detalle de gimnasio se ponen a mano.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// BRECHA DE NIVEL (el fallback de NIVEL, que hasta ahora era mudo)
// ─────────────────────────────────────────────────────────────────────────────
//
// `resolveCatalogWorkout` (resolve-catalog-workout.ts) resuelve una coordenada
// por TIERS: (disc, zona, nivel, objetivo) → (disc, zona, nivel) → (disc, zona,
// objetivo) → (disc, zona). Los DOS ÚLTIMOS tiers NO filtran por nivel: cuando
// la biblioteca no tiene esa (disciplina, zona) al nivel del atleta, el motor
// entrega igualmente un entreno REAL de la intensidad correcta… pero del nivel
// que haya. Eso es lo correcto —mejor un entreno de verdad que un hueco— y por
// eso NO se toca el comportamiento; lo que faltaba era DECIRLO.
//
// Medido en un plan real (decdbf61, atleta ~N8): 27 asignaciones de nado Z3
// servidas con una pieza N3 (brecha −5: todo el tempo de nado del plan era una
// dosis de un tercio), 11 de bici Z5 con pieza N10 y 2 de bici Z4 con N10
// (brecha +2 justo donde pasarse es caro). Las otras 164 clavaban el nivel. El
// coach no tenía NINGUNA señal.
//
// Se avisa AGREGADO POR COORDENADA, nunca por asignación: 27 avisos de nado Z3
// serían otro muro de ruido. Y solo cuenta el fallback de NIVEL — el de ZONA
// (degradar a la adyacente) ya tiene su propio aviso, `contenido_generado`.

/**
 * Brecha |nivel_pedido − nivel_asignado| a partir de la cual se avisa. Un
 * peldaño de diferencia entra dentro del ruido normal de un catálogo (y de la
 * propia estimación del nivel del atleta); dos ya cambian la dosis de verdad.
 */
export const LEVEL_GAP_MIN = 2;

/**
 * Zona a partir de la cual el tier del atleta está MEDIDO (umbral y arriba): ahí
 * hay datos propios con los que proponer el escalado, así que la acción es
 * PROPAGAR la familia. Por debajo (Z1-Z3) el reparto es por función y volumen,
 * no por un test, y la acción es generar los niveles o crear la familia.
 */
const MEASURED_TIER_MIN_ZONE = 4;

/**
 * Una coordenada (disciplina × zona) servida con un nivel distinto al pedido.
 * La produce `assignCatalogWorkouts` mientras siembra el calendario (es el único
 * sitio donde se conocen a la vez el nivel PEDIDO y el ENTREGADO) y la consume
 * `levelGapWarning`, que agrupa por coordenada y redacta.
 */
export interface LevelGapCoord {
  /** Código de disciplina (`disciplines.code`: natacion | ciclismo | carrera…). */
  discipline: string;
  /** Código de la zona PRESCRITA ("Z3"). */
  zone: string;
  /** Nivel N que pidió el motor = el del atleta EN ESA disciplina. */
  requestedLevelN: number;
  /** Nivel N del entreno que la biblioteca pudo dar. */
  assignedLevelN: number;
  /** Nº de asignaciones de esa coordenada servidas con ese nivel. */
  count: number;
  /** ¿El bloque entregado pertenece a una familia (escalera propagable)? */
  hasFamily: boolean;
}

/** Etiqueta de coach para una disciplina; el código crudo si no se conoce. */
function disciplineLabel(code: string): string {
  const meta = (INTENT_DISCIPLINE_META as Record<string, { label: string } | undefined>)[code];
  return meta?.label ?? code;
}

/** "N3" | "N3 y N5" | "N3, N5 y N7". */
function joinLevels(levels: readonly number[]): string {
  const ns = levels.map((n) => `N${n}`);
  if (ns.length <= 1) return ns[0] ?? "";
  return `${ns.slice(0, -1).join(", ")} y ${ns[ns.length - 1]}`;
}

/** "Natación Z3" | "Bici Z5 y Bici Z4". */
function joinCoords(coords: readonly string[]): string {
  if (coords.length <= 1) return coords[0] ?? "";
  return `${coords.slice(0, -1).join(", ")} y ${coords[coords.length - 1]}`;
}

/**
 * Aviso de BRECHA DE NIVEL: coordenadas cuya biblioteca no tiene el nivel del
 * atleta y que el motor sirvió con el peldaño más cercano. Puro y determinista.
 *
 * Agrega por COORDENADA (disciplina × zona) sumando las asignaciones y juntando
 * los niveles servidos, filtra las brechas < `LEVEL_GAP_MIN` (defensivo: el
 * caller ya lo hace) y ordena por impacto (nº de sesiones) para que la primera
 * frase sea la que más duele. `null` si no hay ninguna brecha.
 *
 * La ACCIÓN depende del caso: en zonas de tier MEDIDO (Z4+) con familia se
 * propaga la escalera desde los datos del propio atleta; sin familia, o en
 * Z1-Z3, hay que generar los niveles con el copiloto de biblioteca (o crear la
 * familia primero).
 */
export function levelGapWarning(gaps: readonly LevelGapCoord[]): PlanWarning | null {
  const merged = new Map<
    string,
    { discipline: string; zone: string; requestedLevelN: number; levels: Set<number>; count: number; hasFamily: boolean }
  >();
  for (const g of gaps) {
    if (!Number.isFinite(g.requestedLevelN) || !Number.isFinite(g.assignedLevelN)) continue;
    if (Math.abs(g.assignedLevelN - g.requestedLevelN) < LEVEL_GAP_MIN) continue;
    if (g.count <= 0) continue;
    const key = `${g.discipline}|${g.zone}`;
    const prev = merged.get(key);
    if (prev) {
      prev.levels.add(g.assignedLevelN);
      prev.count += g.count;
      // Conservador: basta que UNA de las piezas servidas no tenga familia para
      // que la acción sea "crea la familia" en vez de "propágala".
      prev.hasFamily = prev.hasFamily && g.hasFamily;
    } else {
      merged.set(key, {
        discipline: g.discipline,
        zone: g.zone,
        requestedLevelN: g.requestedLevelN,
        levels: new Set([g.assignedLevelN]),
        count: g.count,
        hasFamily: g.hasFamily,
      });
    }
  }
  if (merged.size === 0) return null;

  const rows = [...merged.values()].sort(
    (a, b) => b.count - a.count || a.discipline.localeCompare(b.discipline) || a.zone.localeCompare(b.zone),
  );
  const label = (r: (typeof rows)[number]) => `${disciplineLabel(r.discipline)} ${r.zone}`;
  const detalle = rows
    .map((r) => {
      const niveles = joinLevels([...r.levels].sort((x, y) => x - y));
      const verbo = r.levels.size === 1 ? "se asignó" : "se asignaron";
      return `${label(r)} pedía N${r.requestedLevelN} y ${verbo} ${niveles} (${r.count} ${r.count === 1 ? "sesión" : "sesiones"})`;
    })
    .join("; ");

  const propaga = rows.filter((r) => zoneNumber(r.zone) >= MEASURED_TIER_MIN_ZONE && r.hasFamily);
  const genera = rows.filter((r) => !(zoneNumber(r.zone) >= MEASURED_TIER_MIN_ZONE && r.hasFamily));
  const acciones = [
    propaga.length > 0
      ? ` En ${joinCoords(propaga.map(label))}, propaga la familia con la propuesta desde tus datos (biblioteca → bloque → escalado).`
      : "",
    genera.length > 0
      ? ` En ${joinCoords(genera.map(label))}, genera los niveles con el copiloto de biblioteca o crea la familia.`
      : "",
  ].join("");

  const n = rows.length;
  return {
    code: "brecha_nivel",
    message: `En ${n} ${n === 1 ? "coordenada" : "coordenadas"} (disciplina × zona) la biblioteca no tiene el nivel del atleta y el motor sirvió el entreno más cercano: ${detalle}. Por debajo la dosis se queda corta; por encima, y más en las zonas de calidad, se pasa.${acciones}`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// COBERTURA DE CALENDARIO (el hueco que `capa3_fallida` NO cubría)
// ─────────────────────────────────────────────────────────────────────────────
//
// EL BUG QUE ESTO CIERRA (plan real "Ironman Vitoria 2027", periodización
// 00d6cfc5): los mesociclos Específico y Pico (19 semanas) tenían la rejilla
// (`microcycle_zone_distribution`) perfectamente sembrada — 8 sesiones/semana,
// igual que el resto del plan — pero CERO asignaciones de catálogo en
// `workout_assignments` en las 19 semanas, sin que `capa3_fallida` saltara.
//
// POR QUÉ NO SALTABA: `capa3_fallida` (más abajo, `catalogAssignmentFailedWarning`)
// solo se dispara cuando `assignCatalogWorkouts`/`assignStrengthSessions`
// devuelven `ok:false` o lanzan. Pero hay un tercer camino, mudo del todo:
// `assignCatalogWorkouts` puede terminar con `ok:true` habiendo escrito CERO
// filas para una semana concreta, sin que ESO cuente como fallo — por diseño,
// cuando una semana queda fuera de `options.microcycleIds`
// (`calendarMicrocycleIds` de `fillFotoGridCore`) el bucle la recorre para
// mantener el cursor de la escalera pero hace `continue` antes de emitir nada
// (assign-catalog-workouts.ts, comentario "Semana fuera del alcance: ya ha
// cumplido su único papel"). Ese `continue` es CORRECTO cuando la semana ya
// tenía calendario de antes (no hay razón para tocarla); es un
// AGUJERO NEGRO cuando nunca lo tuvo: la rejilla promete N sesiones y nada,
// ni un `unresolved`, ni un `ok:false`, se entera de que el calendario se
// quedó vacío.
//
// LA SEÑAL: no "¿falló la llamada?" sino "¿el calendario de esta semana tiene
// de verdad lo que la rejilla acaba de prometer?" — un chequeo de COBERTURA,
// no de excepción. Ortogonal a `calendar-drift.ts` (que compara SELLOS DE
// TIEMPO para detectar ediciones posteriores): una semana que NUNCA tuvo
// calendario tiene `newestEngineMs == null`, y si además tiene fuerza
// (`workout_id` null pero `is_manual_override:true`, ver
// `assign-strength-sessions.ts`) `classifyMicrocycleDrift` la cuenta como
// "protegida" (`protectedCount > 0`) y la declara `stale:false` — exactamente
// el plan real de arriba, donde 1-2 sesiones de gimnasio por semana hacían
// que el desfase de calendario tampoco la señalara. Este chequeo no mira
// sellos de tiempo ni propiedad: mira CUÁNTO hay contra cuánto se prometió.

/**
 * Fracción MÍNIMA de cobertura real (asignaciones que NO son fuerza) frente a
 * lo que pide la rejilla antes de considerar la semana un HUECO DE
 * CALENDARIO. 0,34 deja margen a una semana con un par de sesiones sin
 * resolver (fallo parcial normal de catálogo, ya cubierto por
 * `brecha_nivel`/`contenido_generado`) y solo dispara ante un vacío CASI
 * TOTAL — el caso que este chequeo existe para cazar es "0 de 8", no "6 de 8".
 */
export const CALENDAR_COVERAGE_MIN_RATIO = 0.34;

export interface CalendarCoverageWeek {
  microcycleId: string;
  /** Suma de `microcycle_zone_distribution.planned_sessions_count` de la semana. */
  gridSessions: number;
  /**
   * `workout_assignments` 'planned' de la semana que SÍ cubren una sesión de
   * la rejilla: catálogo (`workout_id`), biblioteca (`session_id`) o texto
   * real del coach — la fuerza (dosis `N x M … 1RM`, `workout_id`/`session_id`
   * nulos) NO cuenta: no vive en la rejilla, que no tiene zonas de gimnasio.
   */
  realAssignments: number;
}

/** Semanas con rejilla pero cuyo calendario real está MUY por debajo. Pura. */
export function findCalendarCoverageGapWeeks(
  weeks: readonly CalendarCoverageWeek[],
): CalendarCoverageWeek[] {
  return weeks.filter(
    (w) => w.gridSessions > 0 && w.realAssignments < w.gridSessions * CALENDAR_COVERAGE_MIN_RATIO,
  );
}

/**
 * Traduce las semanas con hueco a un `detail` para `catalogAssignmentFailedWarning`
 * (mismo aviso `capa3_fallida`: para el coach es la MISMA señal —"el
 * calendario no tiene lo que la rejilla promete"— tanto si la llamada falló
 * como si corrió entera y aun así dejó el hueco). `null` si no hay ninguna.
 * Pura y determinista.
 */
export function calendarCoverageGapDetail(weeks: readonly CalendarCoverageWeek[]): string | null {
  const gaps = findCalendarCoverageGapWeeks(weeks);
  if (gaps.length === 0) return null;
  const totalGrid = gaps.reduce((sum, w) => sum + w.gridSessions, 0);
  const totalReal = gaps.reduce((sum, w) => sum + w.realAssignments, 0);
  const n = gaps.length;
  return `${n} ${n === 1 ? "semana tiene" : "semanas tienen"} muchas menos sesiones reales en el calendario de las que pide la rejilla (${totalReal} de ${totalGrid} sesiones esperadas en ${n === 1 ? "esa semana" : "esas semanas"}): puede ser un desajuste de alcance entre el relleno de la rejilla y el del calendario, o contenido que no se pudo resolver sin que quedara registrado. Pulsa "Regenerar" para reintentar sobre todo el plan.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE SIN ESCALERA / ENTRENO REPETIDO EN LA SEMANA
// ─────────────────────────────────────────────────────────────────────────────
//
// La escalera (R1-R5, ver la cabecera de assign-catalog-workouts.ts) sube UN
// peldaño por semana DENTRO de una familia; `collectFamilyRungs` ≤1 significa
// que el bloque elegido NO tiene con qué progresar (sin familia, o familia de
// una única variación) — la sesión se queda en el mismo peldaño semana a
// semana, en silencio, salvo por este aviso.
//
// El síntoma más visible de esa misma escasez es la guarda anti-duplicado
// semanal de `resolveOrGenerate` (P0 "dos días el mismo entreno",
// resolve-catalog-workout.ts): cuando TODOS los candidatos de una coordenada
// (y su degradación a zona vecina) ya están usados esta semana, el motor
// prefiere REPETIR un entreno real a dejar un hueco, y lo marca `repeated`.
// Ambos cuentan la MISMA raíz (poca profundidad de catálogo en esa
// coordenada) desde dos ángulos distintos, pero se avisan POR SEPARADO —
// igual que `contenido_generado`/`brecha_nivel`, que comparten raíz (el
// fallback de zona vs. el de nivel) y tienen aviso propio cada uno. Compartir
// mensaje ataba el aviso de escalera al momento de GENERAR, y ese es
// justamente el que hay que poder recalcular al LEER el plan para que no se
// desalinee de la pestaña «Progresiones».

// ─────────────────────────────────────────────────────────────────────────────
// EL AVISO CONTABA EN BRUTO LO QUE LA PESTAÑA DE AL LADO DECLARA CORRECTO
// ─────────────────────────────────────────────────────────────────────────────
// Medido en pantalla sobre un plan real: la cabecera avisaba de «30 sesiones de
// carga usan bloques SIN escalera» y la pestaña «Progresiones» del MISMO plan,
// a un clic, declaraba 28 de esas mismas sesiones «Un peldaño (por diseño) —
// Z1 y Z2 no llevan escalera: son rodajes, la dosis la pone la semana». Una
// alarma que la pantalla de al lado desmiente enseña al coach a ignorar las
// alarmas, que es el daño caro.
//
// La distinción ya existía —`estadoDeLaCelda` en trayectoria-escalera.ts,
// `plana_por_diseno` vs `plana_por_carencia`, con su fuente en
// `doctrina-escalera.md` §2.9—; el aviso simplemente no la usaba. Ahora la
// alarma cuenta SOLO las de Z3 para arriba, y las de rodaje se nombran aparte
// como lo que son: contexto, no deuda.
//
// Además, la repetición se separa a su PROPIO código (`entreno_repetido`).
// Compartían aviso por compartir raíz (poca profundidad de catálogo), pero
// pedían acciones distintas y el mensaje conjunto obligaba a que el aviso de
// escalera se pudiera recalcular al LEER el plan (que es lo que lo mantiene
// alineado con Progresiones) sin perder por el camino la parte de repetición.

/** Cuentas que alimentan `noLadderBlockWarning`. Ver `AssignResult` en assign-catalog-workouts.ts. */
export interface NoLadderGapCounts {
  /**
   * Sesiones de semana de TRABAJO (CARGA/IMPACTO — nunca descarga) servidas
   * por un bloque sin escalera utilizable (`collectFamilyRungs` ≤1) EN UNA
   * ZONA QUE SÍ DEBERÍA TENERLA (Z3+): no pueden subir de peldaño semana a
   * semana. Este es el hueco de biblioteca de verdad.
   */
  noLadderCount: number;
  /**
   * Ídem pero en Z1/Z2 (`ZONAS_SIN_ESCALERA_POR_DISENO`): rodajes. NO es una
   * carencia — se definen por función y la dosis la pone la semana. Se cuentan
   * para poder decir "y otras N son rodajes", nunca para la alarma.
   */
  noLadderByDesignCount: number;
}

/** Cuenta que alimenta `repeatedWorkoutWarning`. */
export interface RepeatedWorkoutCounts {
  /**
   * Sesiones que tuvieron que REPETIR un entreno ya usado esa MISMA semana
   * porque la exclusión (assign-catalog-workouts.ts) agotó todos los tiers,
   * incluida la degradación a zona vecina.
   */
  repeatedCount: number;
}

/** Código del aviso de bloque sin escalera (dedupe entre el PERSISTIDO por el
 * motor y el DERIVADO al leer el plan desde la trayectoria: ver la cabecera). */
export const NO_LADDER_WARNING_CODE = "bloque_sin_escalera";

/**
 * Aviso de BLOQUE SIN ESCALERA. El comportamiento NO cambia (mejor un entreno
 * real —aunque no pueda progresar— que un hueco); lo que faltaba era decirlo
 * SIN contar como defecto lo que es doctrina. Puro y determinista.
 *
 * `null` cuando no hay ninguna sesión de Z3+ sin escalera: los rodajes solos
 * no levantan aviso, porque no hay nada que arreglar.
 */
export function noLadderBlockWarning(counts: NoLadderGapCounts): PlanWarning | null {
  const { noLadderCount, noLadderByDesignCount } = counts;
  if (noLadderCount <= 0) return null;
  const plural = noLadderCount !== 1;
  const rodajes =
    noLadderByDesignCount > 0
      ? ` (otras ${noLadderByDesignCount} son rodajes de Z1/Z2: esos no llevan escalera por diseño y la dosis se la pone la semana, así que no cuentan como hueco)`
      : "";
  return {
    code: NO_LADDER_WARNING_CODE,
    message: `${noLadderCount} ${plural ? "sesiones de carga usan bloques" : "sesión de carga usa un bloque"} SIN escalera (una única variación, o ninguna): no puede${plural ? "n" : ""} subir de peldaño semana a semana${rodajes}. Añade variaciones (peldaños) a esos bloques en la biblioteca para que el atleta progrese.`,
  };
}

/** Código del aviso de entreno repetido dentro de la misma semana. */
export const REPEATED_WORKOUT_WARNING_CODE = "entreno_repetido";

/**
 * Aviso de ENTRENO REPETIDO en la misma semana. Comparte raíz con el de
 * escalera (poca profundidad de catálogo en esa coordenada) pero es un hecho
 * distinto y con su propia acción, así que va en su propio código. `null` si
 * no hubo ninguna repetición.
 */
export function repeatedWorkoutWarning(
  counts: RepeatedWorkoutCounts,
): PlanWarning | null {
  const { repeatedCount } = counts;
  if (repeatedCount <= 0) return null;
  const plural = repeatedCount !== 1;
  return {
    code: REPEATED_WORKOUT_WARNING_CODE,
    message: `${repeatedCount} ${plural ? "sesiones repitieron" : "sesión repitió"} un entreno ya usado esa misma semana porque no había otro candidato disponible en su coordenada. Añade variaciones (peldaños) a esos bloques en la biblioteca para que el atleta no repita contenido.`,
  };
}

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Persiste los avisos del plan (delete+insert → regeneración idempotente).
 * No lanza: devuelve el error como string para que el caller lo loguee sin
 * bloquear la generación (contrato no-fatal de fillFotoGridCore).
 */
export async function persistPlanWarnings(
  supabase: SupabaseLike,
  periodizationId: string,
  warnings: PlanWarning[],
): Promise<string | null> {
  const { error: delErr } = await supabase
    .from("plan_warnings")
    .delete()
    .eq("periodization_id", periodizationId);
  if (delErr) return delErr.message as string;
  if (warnings.length === 0) return null;
  const { error: insErr } = await supabase.from("plan_warnings").insert(
    warnings.map((w) => ({ periodization_id: periodizationId, code: w.code, message: w.message })),
  );
  return insErr ? (insErr.message as string) : null;
}

/**
 * Añade UN aviso sin borrar los existentes (append). Idempotente en la práctica:
 * cada fillFotoGridCore llama antes a persistPlanWarnings (delete+insert de los
 * base), así que el siguiente fill limpia también este. Para avisos que se
 * computan tarde (p.ej. contenido_generado, que necesita el conteo de enlaces).
 *
 * UPSERT por (periodization_id, code) — la tabla tiene un unique constraint en
 * ese par (20260711130000_plan_warnings.sql). Un INSERT plano puede chocar con
 * ese constraint (dos regeneraciones solapadas por doble clic en "Guardar
 * diales") y el error quedaba silenciado por el contrato no-fatal de este
 * módulo; el coach se quedaba con el aviso de la regeneración vieja. El upsert
 * es atómico (INSERT ... ON CONFLICT DO UPDATE) y sustituye el mensaje por el
 * de la última regeneración en vez de fallar o duplicar la fila.
 */
export async function appendPlanWarning(
  supabase: SupabaseLike,
  periodizationId: string,
  warning: PlanWarning,
): Promise<string | null> {
  const { error } = await supabase
    .from("plan_warnings")
    .upsert(
      { periodization_id: periodizationId, code: warning.code, message: warning.message },
      { onConflict: "periodization_id,code" },
    );
  return error ? (error.message as string) : null;
}

/* -------------------------------------------------------------------------- */
/* DÍAS DISPONIBLES CAMBIADOS — recálculo del aviso para un atleta             */
/* -------------------------------------------------------------------------- */

/**
 * ISO date → 1 (lunes) .. 7 (domingo). Delgado sobre los helpers canónicos de
 * utils.ts (cirugía de duplicación 2026-08-21): la copia local parseaba con
 * `split("-")` y ante una fecha ilegible devolvía NaN en silencio — con lo que
 * `!allowed.includes(NaN)` la contaba como "fuera de los días permitidos" y el
 * aviso salía inflado sin que nadie lo viera. Ahora `parseDate` lanza; para
 * toda fecha bien formada (lo único que puede venir de `scheduled_date`,
 * columna `date`) el resultado es idéntico.
 */
function isoDayOfWeekFromDate(iso: string): number {
  return isoDayOfWeek(parseDate(iso));
}

/**
 * Recalcula el aviso `dias_disponibles_cambiados` de TODOS los planes de un
 * atleta: cuántas sesiones futuras siguen programadas en días en los que ya no
 * puede entrenar.
 *
 * POR QUÉ EXISTE: cambiar `athletes.available_days` era hasta ahora una
 * escritura de columna y dos `revalidatePath` — el plan ya generado conservaba
 * sus fechas para siempre, el banner de desfase no podía verlo
 * (`loadCalendarDrift` compara la rejilla contra el calendario, y un cambio de
 * días no toca ninguna de las dos tablas) y NADIE se enteraba. El atleta puede
 * además cambiarlos él mismo desde `/perfil`, así que el coach podía
 * encontrarse el plan desalineado sin haber tocado nada.
 *
 * Detecta y AVISA; no recoloca. Recolocar puede obligar a juntar dos duras o a
 * mover una sesión de semana, y esa es una decisión de doctrina del entrenador
 * (ver `dayAvailabilityChangedWarning`). Cuando el conflicto desaparece —el
 * coach regenera, mueve las sesiones o vuelve a ampliar los días— el aviso se
 * BORRA solo, para que no quede un aviso fantasma de algo ya resuelto.
 *
 * No-fatal por contrato: un fallo aquí NUNCA debe impedir guardar el campo del
 * atleta (es un aviso, no el dato). Devuelve el motivo para poder registrarlo.
 */
export async function syncDayAvailabilityWarning(
  supabase: SupabaseLike,
  athleteId: string,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<{ ok: true; plansFlagged: number } | { ok: false; error: string }> {
  const { data: athRow, error: athErr } = await supabase
    .from("athletes")
    .select("available_days")
    .eq("id", athleteId)
    .single();
  if (athErr) return { ok: false, error: athErr.message as string };
  // Los días que MANDAN (grupo salvo excepción → ficha): `diasDelAtleta`.
  const availableDays = diasDelAtleta(
    (athRow as { available_days: number[] | null } | null)?.available_days,
    await fetchPertenencia(supabase, athleteId),
  ).dias;
  // Sin días declarados = sin restricción: nada que avisar (y se limpia lo que
  // hubiera de antes).
  const allowed =
    Array.isArray(availableDays) && availableDays.length > 0
      ? availableDays.filter((d) => d >= 1 && d <= 7)
      : [];

  const { data: perRows, error: perErr } = await supabase
    .from("periodizations")
    .select("id")
    .eq("athlete_id", athleteId);
  if (perErr) return { ok: false, error: perErr.message as string };
  const planIds = ((perRows ?? []) as Array<{ id: string }>).map((p) => p.id);
  if (planIds.length === 0) return { ok: true, plansFlagged: 0 };

  let plansFlagged = 0;
  for (const planId of planIds) {
    const { data: mesoRows } = await supabase
      .from("mesocycles")
      .select("id")
      .eq("periodization_id", planId);
    const mesoIds = ((mesoRows ?? []) as Array<{ id: string }>).map((m) => m.id);
    let count = 0;
    if (allowed.length > 0 && mesoIds.length > 0) {
      const { data: microRows } = await supabase
        .from("microcycles")
        .select("id")
        .in("mesocycle_id", mesoIds);
      const microIds = ((microRows ?? []) as Array<{ id: string }>).map((m) => m.id);
      if (microIds.length > 0) {
        const { data: asgRows } = await supabase
          .from("workout_assignments")
          .select("scheduled_date")
          .in("microcycle_id", microIds)
          .eq("status", "planned")
          .gte("scheduled_date", today);
        for (const a of (asgRows ?? []) as Array<{ scheduled_date: string }>) {
          if (!allowed.includes(isoDayOfWeekFromDate(a.scheduled_date))) count += 1;
        }
      }
    }
    const warning = dayAvailabilityChangedWarning(count, allowed);
    if (warning) {
      plansFlagged += 1;
      const err = await appendPlanWarning(supabase, planId, warning);
      if (err) return { ok: false, error: err };
    } else {
      // Ya no hay conflicto: retira el aviso si lo había (nunca toca otros códigos).
      await supabase
        .from("plan_warnings")
        .delete()
        .eq("periodization_id", planId)
        .eq("code", "dias_disponibles_cambiados");
    }
  }
  return { ok: true, plansFlagged };
}
