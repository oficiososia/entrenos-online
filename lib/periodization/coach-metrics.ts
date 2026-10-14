/**
 * coach-metrics.ts - Fase 7 (cierre): filas nuevas del coach en la foto.
 *
 * Funciones puras (sin DB, sin React) que derivan, semana a semana, las
 * metricas que un coach de Ironman mira cada semana y que `revision-mockup.md`
 * (P1.2) marca como ausentes: TSB/forma proyectada, tirada larga / rodaje
 * largo, ramp (delta CTL) con aviso, y ACWR con semaforo SEPARADO del
 * cumplimiento (P0.4: cumplimiento = real/plan es una cosa distinta, ver
 * `lib/methodologies/compliance.ts`).
 *
 * Todas las heuristicas estan documentadas inline con su fuente y su nivel de
 * confianza (nunca se presenta un numero heuristico como si fuera medido).
 * Fuente principal de los umbrales: `docs/specs/motor-distancia-ironman/evidencia.md`
 * bloques 5 y 6 (ya validados en el repo, confianza declarada baja/media).
 *
 * Test colocado: `coach-metrics.test.ts`.
 */

import { rampCapPerWeek, type RampDiscipline } from "@/lib/planning/ctl-objetivo";
import { ALPHA_ATL, ALPHA_CTL, pasoEwma } from "@/lib/planning/doctrina-carga";
import { MIN_DIAS_CON_CARGA_PARA_VEREDICTO } from "@/lib/planning/pmc";

/* -------------------------------------------------------------------------- */
/* CTL de partida: "desconocido" NO es "cero"                                 */
/* -------------------------------------------------------------------------- */

/**
 * Por que un CTL desconocido no puede tratarse como 0.
 *
 * Toda la proyeccion de carga (TSB/forma y rampa de CTL) parte de UN ancla: el
 * CTL de HOY del atleta. Desde 2026-10-11 se calcula al vuelo
 * (`ctlAnclaDeHoy`, ./ctl-de-hoy.ts); antes se leia de `athletes.current_ctl`,
 * columna retirada que se quedo congelada el 29-ago. Hay DOS valores que
 * significan "no lo se" y se consumian como si fueran un cero literal:
 *
 *   - `null` — sin dato (y lo que devuelve `ctlAnclaDeHoy` sin carga).
 *   - `0` — lo que sale de una serie sin carga: no un CTL medido.
 *
 * Un 0 literal no es un estado fisiologico posible en un atleta con un plan en
 * marcha: el CTL es una EWMA de 42 dias de la carga y decae hacia 0 sin llegar
 * nunca (haria falta no entrenar NADA durante meses, y aun asi el motor no
 * tendria como saberlo si no hay sincronizacion). En la practica `0` significa
 * "no hay datos", igual que `null`.
 *
 * Consumido como cero, el ancla envenena toda la serie: proyectar 15 h/semana
 * sobre CTL=0 da TSB de -110 a -167 (por debajo de -30 ya se considera
 * sobrecarga severa) y rampas de +26 a +38 CTL/semana (lo normal es +3 a +8).
 * Numeros imposibles que la interfaz presentaba como si fueran medidos.
 *
 * Criterio: mejor no mostrar un dato que mostrar uno inventado. Este resolver
 * es el UNICO sitio donde se decide si hay ancla, y los consumidores
 * (`fetch-foto-core.ts` para la Foto, `risk-signals.ts` para el roster) se
 * abstienen de proyectar cuando devuelve `known: false`.
 *
 * NOTA: no toca la FORMULA de PMC/TSB/CTL/ATL (`projectWeeklyPmc` abajo, EWMA
 * 42/7 estandar Coggan/Friel) — solo de donde parte y que se publica cuando no
 * se sabe.
 */
export type StartCtlUnknownReason =
  /** El CTL es NULL / no numerico: no hay con que calcularlo. */
  | "sin_dato"
  /** Es `<= 0`: el centinela de los caminos degradados, no un CTL real. */
  | "cero_centinela"
  /**
   * Hay un numero > 0, pero la serie de la que sale no tiene dias de carga
   * suficientes para sostenerlo (`MIN_DIAS_CON_CARGA_PARA_VEREDICTO`).
   * Ver `StartCtlRespaldo`.
   */
  | "respaldo_insuficiente";

export type StartCtl =
  | { known: true; ctl: number }
  | { known: false; reason: StartCtlUnknownReason };

/**
 * QUE HAY DETRAS del numero: la materia prima de la serie de PMC que lo
 * produjo. Sin esto, `resolveStartCtl` solo podia mirar el signo.
 *
 * ── POR QUE EL 0 NO ERA LA UNICA COMPUERTA QUE FALTABA (2026-09-21) ─────────
 * La guarda anterior rechazaba `null` y `<= 0`, asi que **cualquier hilo > 0
 * abria la compuerta entera**. Medido pulsando produccion: corregir UNA sesion
 * (TSS 52) de un atleta sin historial dejaba `current_ctl = 0,254174`, y con
 * ese hilo la Foto pasaba de 24 semanas de `·` a publicar `TSB PROYECTADO
 * −81,6 · −116,5 · −134,2 …` y `RAMP +27,7 · +29,4 · +26,1 …` — exactamente
 * los "numeros imposibles que pareceran medidos" que el propio aviso
 * `ctl_desconocido` dice estar evitando. Seguir sus instrucciones producia lo
 * que sus instrucciones prometian evitar, y encima el 0,254 APAGABA el aviso.
 *
 * No se arregla con un suelo sobre el valor: **el valor no dice de cuantos
 * dias sale**. Un CTL de 0,25 puede ser un hilo de una sesion o un atleta que
 * casi no entrena, y la aritmetica no los distingue. Lo que los distingue es
 * la materia prima, que es justo lo que esta interfaz ya sabe medir en otro
 * sitio: la tarjeta del PMC por disciplina se niega a dar un veredicto de
 * frescura por debajo de `MIN_DIAS_CON_CARGA_PARA_VEREDICTO` dias con carga
 * ("la curva existe pero no sostiene un veredicto"). Es el MISMO criterio, y
 * aqui se REUSA en vez de inventar un cuarto: proyectar 24 semanas es una
 * afirmacion mas fuerte que decir si hoy esta fresco.
 *
 * `null`/`undefined` = el caller NO tiene el respaldo a mano. Entonces manda
 * la INVARIANTE de `ctlAnclaDeHoy`, que aplica esta misma funcion CON su
 * respaldo y devuelve NULL cuando no llega: un caller que recibe su numero
 * hereda esa garantia; no la sustituye.
 */
export interface StartCtlRespaldo {
  /** Dias con carga (TSS > 0) de la serie GLOBAL que produjo el CTL. */
  diasConCarga: number;
}

/**
 * Resuelve el ancla de la proyeccion a partir del CTL de hoy y, si el caller
 * la tiene, de la materia prima que hay detras. Pura. Ver la nota de arriba para el porque de tratar el 0 como
 * "desconocido" y la de `StartCtlRespaldo` para el porque del respaldo.
 */
export function resolveStartCtl(
  raw: number | null | undefined,
  respaldo?: StartCtlRespaldo | null,
): StartCtl {
  if (raw == null || !Number.isFinite(raw)) return { known: false, reason: "sin_dato" };
  if (raw <= 0) return { known: false, reason: "cero_centinela" };
  if (
    respaldo != null &&
    (!Number.isFinite(respaldo.diasConCarga) ||
      respaldo.diasConCarga < MIN_DIAS_CON_CARGA_PARA_VEREDICTO)
  ) {
    return { known: false, reason: "respaldo_insuficiente" };
  }
  return { known: true, ctl: raw };
}

/* -------------------------------------------------------------------------- */
/* TSB / forma proyectada (PMC simple semanal)                                */
/* -------------------------------------------------------------------------- */

/**
 * Constantes de tiempo y alphas del EWMA: `@/lib/planning/doctrina-carga`
 * (FUENTE UNICA, compartida con `pmc.ts` y con el juez de calidad). Antes esto
 * era una copia local del 42/7 y de la exponencial.
 */

/**
 * PMC semanal aproximado: en vez de EWMA diaria (que exige el historial
 * dia-a-dia de TSS real, no disponible para semanas FUTURAS planeadas), se
 * aproxima cada semana como si su carga total (TSS o ECO planeado) se
 * repartiera uniformemente en sus 7 dias y se aplican los pasos EWMA diarios
 * siete veces con ese daily_load = weekly_load / 7.
 *
 * [heuristica] Esto es una aproximacion deliberada para PROYECTAR semanas que
 * aun no tienen entrenos reales dia a dia. No sustituye el PMC diario real
 * (`lib/planning/pmc.ts`) para el pasado/presente, que usa TSS real dia a dia.
 * Aqui el objetivo es responder "si el plan se cumple tal cual, ¿que forma
 * (TSB) tendre la semana de la carrera?": la pregunta #1 que un coach de IM
 * hace segun `revision-mockup.md` P1.2.
 */
export interface WeeklyPmcInput {
  /** Carga semanal (TSS o ECO, misma unidad en toda la serie) planeada. */
  weeklyLoad: number | null;
}

export interface WeeklyPmcPoint {
  /** CTL al FINAL de la semana (tras aplicar los 7 pasos EWMA). */
  ctl: number;
  /** ATL al FINAL de la semana. */
  atl: number;
  /** TSB al FINAL de la semana = ctl - atl. */
  tsb: number;
}

/**
 * Proyecta CTL/ATL/TSB semana a semana desde un `startCtl`/`startAtl` (el
 * estado actual real del atleta, el CTL de hoy: ver `./ctl-de-hoy.ts`) aplicando la carga PLANEADA
 * (TSS o ECO) de cada semana como si fuera TSS diario uniforme.
 *
 * Si `startAtl` no esta disponible (no existe `athletes.current_atl` en el
 * esquema hoy: ver `v2-fields.md`), se aproxima `startAtl = startCtl` (TSB=0,
 * "ni fresco ni fatigado"), documentado como heuristica de arranque neutra.
 *
 * Semanas sin carga planeada (`weeklyLoad == null`) se tratan como
 * `weeklyLoad = 0` para no romper la serie (la proyeccion sigue, refleja el
 * descanso), pero el caller puede decidir no pintar la celda si lo prefiere.
 *
 * CONTRATO DEL ANCLA: `startCtl` debe ser un CTL CONOCIDO. El caller resuelve
 * antes con `resolveStartCtl` y NO llama a esta funcion si devuelve
 * `known: false` — pasar el centinela 0 produce una serie tecnicamente
 * correcta pero fisiologicamente falsa (TSB de -150, rampas de +30). Esta
 * funcion es solo la formula; la decision de "hay o no hay dato" vive arriba.
 */
export function projectWeeklyPmc(
  startCtl: number,
  startAtl: number | null,
  weeks: WeeklyPmcInput[],
): WeeklyPmcPoint[] {
  // La semana es 7 días de carga uniforme sobre el MISMO proyector diario:
  // una sola recursión para las dos granularidades (bit a bit igual que la
  // versión con el bucle en línea que había aquí).
  const daily: number[] = [];
  for (const w of weeks) {
    const weeklyLoad = w.weeklyLoad != null && Number.isFinite(w.weeklyLoad) ? w.weeklyLoad : 0;
    for (let d = 0; d < 7; d += 1) daily.push(weeklyLoad / 7);
  }
  const points = projectDailyPmc(startCtl, startAtl, daily);
  return weeks.map((_, i) => points[i * 7 + 6]!);
}

/**
 * Proyecta CTL/ATL/TSB DÍA A DÍA desde un ancla conocida aplicando una carga
 * PLANEADA por día (TSS). Es la recursión de `pasoEwma` con las alphas de
 * `doctrina-carga.ts` — la misma que el PMC real (`computePMC`,
 * lib/strava/metrics.ts) — pero arrancando en el CTL de partida en vez de en 0.
 *
 * Existe para quien necesita el valor de UN DÍA (la frescura la mañana de una
 * carrera, `lib/periodization/mapa-temporada/`) y no el cierre de semana que da
 * `projectWeeklyPmc`, que ahora es un muestreo de esta.
 *
 * Mismo CONTRATO DEL ANCLA que `projectWeeklyPmc`: `startCtl` debe venir de
 * `resolveStartCtl` con `known: true`. `startAtl` null → `startCtl` (TSB 0,
 * arranque neutro). Cargas null/no finitas cuentan como 0 (descanso).
 * Cada punto es el estado al FINAL de ese día.
 */
export function projectDailyPmc(
  startCtl: number,
  startAtl: number | null,
  dailyLoads: ReadonlyArray<number | null>,
): WeeklyPmcPoint[] {
  let ctl = Number.isFinite(startCtl) ? startCtl : 0;
  let atl = startAtl != null && Number.isFinite(startAtl) ? startAtl : ctl;
  const out: WeeklyPmcPoint[] = [];
  for (const raw of dailyLoads) {
    const load = raw != null && Number.isFinite(raw) ? raw : 0;
    ctl = pasoEwma(ctl, load, ALPHA_CTL);
    atl = pasoEwma(atl, load, ALPHA_ATL);
    out.push({ ctl, atl, tsb: ctl - atl });
  }
  return out;
}

/**
 * Clasifica el TSB proyectado para colorear la celda "TSB / forma".
 *
 * Umbrales de practitioner (Coggan/Allen, sin RCT que fije el numero exacto,
 * `[heuristica]`): TSB muy negativo = fatiga acumulada (rojo); TSB positivo
 * cerca de una carrera A = forma (verde); TSB positivo lejos de una carrera
 * suele ser sub-entreno (ambar, salvo que sea semana de descarga).
 */
export type TsbStatus = "fatiga" | "carga" | "neutro" | "forma";

export function classifyTsb(tsb: number): TsbStatus {
  if (tsb <= -20) return "fatiga";
  if (tsb < -5) return "carga";
  if (tsb < 10) return "neutro";
  return "forma";
}

/* -------------------------------------------------------------------------- */
/* Ramp (delta CTL) por semana + aviso de tolerancia (cap hibrido D-B, F2)    */
/* -------------------------------------------------------------------------- */

export interface RampWeekResult {
  /** CTL semana actual - CTL semana anterior (null en la primera semana de la serie). */
  deltaCtl: number | null;
  /** Cap D-B para esa semana (`rampCapPerWeek`), en las mismas unidades que deltaCtl. */
  capCtl: number;
  /** true si deltaCtl supera el cap D-B (F2): aviso visual en la fila. */
  exceedsCap: boolean;
}

/**
 * Deriva el ramp rate semanal (delta CTL) a partir de la serie de PMC
 * proyectado y lo compara contra el MISMO cap hibrido D-B que ya gobierna la
 * rampa del motor (`rampCapPerWeek`, Fase 2): para no introducir un segundo
 * criterio de tolerancia que pueda divergir del que ya usa el motor.
 */
export function computeRampSeries(
  pmc: WeeklyPmcPoint[],
  discipline: RampDiscipline = "triathlon",
): RampWeekResult[] {
  return pmc.map((point, idx) => {
    const prev = idx > 0 ? pmc[idx - 1] : null;
    const deltaCtl = prev ? point.ctl - prev.ctl : null;
    const cap = rampCapPerWeek(prev ? prev.ctl : point.ctl, discipline);
    return {
      deltaCtl,
      capCtl: cap,
      exceedsCap: deltaCtl != null && deltaCtl > cap,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Tirada larga (h) / Rodaje largo (h): heuristica de sesion mas larga       */
/* -------------------------------------------------------------------------- */

/**
 * [heuristica] Share de la sesion larga sobre el volumen semanal de SU
 * disciplina. Fuente: `docs/specs/motor-distancia-ironman/evidencia.md`
 * bloque 5.1: "no hay RCT que fije el %; practica estandar de planes de IM
 * ~25-35% en fase de construccion". Confianza declarada BAJA en la fuente.
 * No hay dato de sesion individual persistido (no existe una tabla de
 * sesiones planeadas discretas, solo horas totales por disciplina y semana:
 * `microcycle_plan_volume`), asi que esta funcion estima la sesion mas larga
 * como una FRACCION del total semanal de esa disciplina, no como un dato
 * medido. Documentado tambien en `v2-fields.md` como limitacion a resolver
 * cuando exista modelo de sesion discreta en el plan (hoy solo en el
 * calendario ejecutado, no en la foto agregada).
 */
export const LONG_SESSION_SHARE_DEFAULT = 0.30;

/**
 * Estima la duracion (horas) de la sesion mas larga de la semana para una
 * disciplina, a partir de las horas TOTALES planeadas de esa disciplina esa
 * semana. Si `sessionsCount` esta disponible y es >= 1, se usa como techo
 * adicional de sentido comun: la sesion larga nunca puede ser mayor que el
 * total (obviamente) ni pretender ser mas precisa que "total / max(1, sesiones-1
 * repartidas uniformes, sesion larga concentra el resto)": se mantiene el
 * modelo simple de "share fijo del total" por ser el que la evidencia soporta
 * (no hay dato para repartir de forma no-uniforme con mas precision).
 */
export function estimateLongSessionHours(
  totalDisciplineHours: number | null | undefined,
  share: number = LONG_SESSION_SHARE_DEFAULT,
): number | null {
  if (totalDisciplineHours == null || !Number.isFinite(totalDisciplineHours) || totalDisciplineHours <= 0) {
    return null;
  }
  return Math.round(totalDisciplineHours * share * 100) / 100;
}

/* -------------------------------------------------------------------------- */
/* ACWR (ratio agudo:cronico): SEPARADO del cumplimiento (P0.4)              */
/* -------------------------------------------------------------------------- */

/**
 * ACWR = carga aguda (esta semana) / carga cronica (promedio de las N
 * semanas previas, tipicamente 4: aproxima la ventana 7d:28d de Hulin &
 * Gabbett 2016 a resolucion semanal porque la foto es semanal, no diaria).
 *
 * [heuristica, confianza baja-media segun la propia evidencia citada en
 * `docs/specs/motor-distancia-ironman/evidencia.md` bloque 6.1] "sweet spot"
 * 0.8-1.3 surge de datos categorizados y es correlacional, no causal (Hulin &
 * Gabbett 2016; criticas posteriores en BJSM). Se usa como guardarrail
 * operativo con semaforo, NUNCA como verdad fisiologica.
 *
 * Explicitamente DISTINTO de "cumplimiento" (real/plan, ver
 * `lib/methodologies/compliance.ts`): ACWR aqui compara carga PLANEADA de
 * esta semana contra carga PLANEADA cronica (mismo eje temporal del plan, no
 * real vs plan). Esto resuelve P0.4 de `revision-mockup.md`: antes "ratio
 * carga" mezclaba ambos conceptos bajo un nombre ambiguo.
 */
export type AcwrStatus = "verde" | "ambar" | "gris";

export interface AcwrWeekResult {
  /** null si no hay al menos 1 semana previa con carga > 0 para promediar. */
  acwr: number | null;
  status: AcwrStatus;
}

const ACWR_CHRONIC_WINDOW_WEEKS = 4;
const ACWR_GREEN_MIN = 0.8;
const ACWR_GREEN_MAX = 1.3;

/**
 * Calcula el ACWR semana a semana sobre una serie de cargas PLANEADAS
 * (TSS o ECO, la misma moneda que se este mostrando: ver toggle ECO/TSS de
 * la foto). Ventana cronica = media de las hasta 4 semanas previas
 * disponibles (menos si el plan tiene menos historial, p.ej. semana 2).
 *
 * Semaforo (coach, `revision-mockup.md` P0.4):
 *   - gris:  sin suficiente historial (< 1 semana previa con carga) o ACWR < 0.8
 *            (carga baja: no hay riesgo de sobrecarga, pero tampoco es la
 *            franja "verde" de referencia: se muestra neutro, no alarma).
 *   - verde: 0.8 <= ACWR <= 1.3 (franja de referencia Hulin & Gabbett).
 *   - ambar: ACWR > 1.3 (por encima de la franja de referencia; aviso, no
 *            bloqueo: la propia evidencia es correlacional).
 */
export function computeAcwrSeries(weeklyLoads: Array<number | null>): AcwrWeekResult[] {
  return weeklyLoads.map((_, idx) => {
    const priorStart = Math.max(0, idx - ACWR_CHRONIC_WINDOW_WEEKS);
    const priorWeeks = weeklyLoads.slice(priorStart, idx).filter(
      (v): v is number => v != null && Number.isFinite(v) && v > 0,
    );
    const acute = weeklyLoads[idx];
    if (acute == null || !Number.isFinite(acute) || priorWeeks.length === 0) {
      return { acwr: null, status: "gris" };
    }
    const chronic = priorWeeks.reduce((s, v) => s + v, 0) / priorWeeks.length;
    if (chronic <= 0) return { acwr: null, status: "gris" };
    const acwr = acute / chronic;
    let status: AcwrStatus;
    if (acwr < ACWR_GREEN_MIN) status = "gris";
    else if (acwr <= ACWR_GREEN_MAX) status = "verde";
    else status = "ambar";
    return { acwr, status };
  });
}
