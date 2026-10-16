/**
 * carga-del-plan.ts — LA CARGA DEL PLAN, día a día y en TSS: lo único que
 * alimenta la forma prevista (`formaPrevista`, lib/strava/metrics.ts) en la
 * Foto, el mapa de temporada (el del atleta y el del grupo), las señales de
 * riesgo del roster y el PMC del análisis. Una carga, una proyección: las
 * pantallas no pueden dar otro TSB para la misma semana.
 *
 * Dos pasos, los dos puros:
 *
 *   1. `cargaColocada(asignaciones)` — lo PUESTO. Cada sesión cuenta su TSS en
 *      su día (`medidaDeCarga`): `planned_tss` si lo tiene; si no, tramo a
 *      tramo (`tssDeTramo`: un brick suma cada segmento con su disciplina) la
 *      estimación por su estructura (`estimatePlannedTss`, la del PMC) o, sin
 *      estructura, por su duración y su zona (`computeZoneWeightedTss`, la
 *      misma cuenta horas × IF² × 100 con la que el mapa estima sus bloques).
 *      Y sus HORAS, las de la cuenta única (`medirAsignacion`,
 *      totales-por-disciplina.ts: la duración guardada, nunca inventada). Qué
 *      cuenta y qué no lo decide esa misma cuenta: las propuestas de IA
 *      pendientes o rechazadas no están puestas, y la fuerza no suma TSS. Es
 *      serializable: viaja al navegador para que el mapa recalcule a cada gesto.
 *
 *   2. `cargaDiariaDelPlan` — semana ISO a semana ISO: lo PUESTO más la
 *      estimación de las horas que AÚN NO están puestas:
 *
 *        carga(día) = puesto(día) + estimación(día) × max(0, 1 − h_puestas / h_semana)
 *
 *      con `h_semana` las horas que la estimación da a esa semana (sus 7 días)
 *      y `h_puestas` las de las sesiones puestas con TSS conocido. Una semana
 *      con dos sesiones de 9,5 h ya no se proyecta como si fueran toda la
 *      semana (antes bastaba UNA sesión con TSS para tirar la estimación
 *      entera). Y dice de dónde salió cada semana: «sesiones» (todo puesto y
 *      con TSS), «mixta» (puesto + estimación, o sesiones sin TSS) o
 *      «estimación» (nada puesto: la estimación, o descanso SUPUESTO si
 *      tampoco hay estimación). La pantalla marca «≈» todo lo que no es
 *      «sesiones» (`esEstimada`).
 *
 * La sesión puesta sin duración guardada no descuenta horas (la cuenta única
 * no las inventa): su semana sigue con la estimación entera y sale «≈».
 *
 * El ECO no entra aquí NUNCA: es otra moneda (la Foto lo enseña en su
 * toggle) y meterlo en una proyección anclada en TSS era la avería de la
 * Foto. Lo prueba `carga-del-plan.test.ts`.
 */

import { estimatePlannedTss, type PhysiologyThresholds } from "@/lib/strava/metrics";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import { computeZoneWeightedTss } from "./target-tss";
import { formatDate, getISOWeekStart, parseDate, shiftIso } from "./utils";
import {
  DISCIPLINAS_DE_RESISTENCIA,
  medirAsignacion,
  segundosPorZona,
  type AsignacionContable,
  type TramoMedido,
} from "./totales-por-disciplina";

/**
 * De dónde sale la carga de una semana: «sesiones» = todo lo puesto, con TSS;
 * «mixta» = lo puesto y la estimación de lo que falta (o sesiones sin TSS);
 * «estimación» = nada puesto (o un descanso supuesto).
 */
export type FuenteDeCarga = "sesiones" | "mixta" | "estimación";

/** ¿Lleva «≈»? Todo lo que no sale entero de sesiones con TSS. */
export function esEstimada(fuente: FuenteDeCarga | null | undefined): boolean {
  return fuente != null && fuente !== "sesiones";
}

/** Lo puesto de una semana: cuántas sesiones con y sin TSS, y las horas de las que lo tienen. */
export interface PuestoDeSemana {
  conTss: number;
  sinTss: number;
  /** Horas (natación + ciclismo + carrera, de la cuenta única) de las sesiones con TSS. */
  horas: number;
}

/** Lo puesto, en TSS. Serializable (viaja al navegador). */
export interface CargaColocada {
  /** TSS por día (`YYYY-MM-DD`) de las sesiones puestas que tienen TSS. */
  porDia: Record<string, number>;
  /** Por lunes ISO, solo las semanas con alguna sesión de resistencia puesta. */
  porSemana: Record<string, PuestoDeSemana>;
}

export const CARGA_COLOCADA_VACIA: CargaColocada = { porDia: {}, porSemana: {} };

/** Una asignación con lo que la carga necesita además de lo que mide la cuenta. */
export type AsignacionConCarga = AsignacionContable & {
  scheduled_date: string;
  planned_tss?: number | null;
};

/** La fórmula relativa (IF²) no lee los umbrales: `estimatePlannedTss` los pide por contrato. */
const SIN_UMBRALES: PhysiologyThresholds = {
  ftpWatts: null,
  thresholdHr: null,
  maxHr: null,
  thresholdPaceSPerKm: null,
  cssSwimSPer100m: null,
};

function esDeResistencia(code: string): code is DisciplineCode {
  return (DISCIPLINAS_DE_RESISTENCIA as readonly string[]).includes(code);
}

/** El lunes ISO de una fecha. */
export function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/**
 * El TSS de UN tramo de resistencia: por su estructura (`estimatePlannedTss`)
 * o, sin ella, por su duración y su zona (`computeZoneWeightedTss`: horas ×
 * IF² × 100, repartida por zonas como las cuenta `segundosPorZona`). `null` =
 * nada con qué estimarlo (ni estructura ni duración con zona): no es cero.
 * Lo usan las asignaciones de un atleta y los huecos del plan del grupo.
 */
export function tssDeTramo(t: Pick<TramoMedido, "code" | "segundos" | "estructura" | "zona">): number | null {
  if (!esDeResistencia(t.code)) return null;
  if (isValidStructure(t.estructura)) {
    const tss = estimatePlannedTss(t.estructura as WorkoutStructure, t.code, SIN_UMBRALES);
    if (tss != null && tss > 0) return tss;
  }
  if (t.segundos == null || t.segundos <= 0) return null;
  const zonas = segundosPorZona({ segundos: t.segundos, estructura: null, zona: t.zona })
    .filter((z): z is { zona: string; segundos: number } => z.zona != null && z.segundos > 0)
    .map((z) => ({ zone_code: z.zona, target_pct: (z.segundos / t.segundos!) * 100 }));
  return computeZoneWeightedTss(t.segundos / 3600, zonas);
}

/**
 * Lo que una asignación pone: su TSS y sus horas. `undefined` = no cuenta (no
 * está puesta, fuerza o sin disciplina de resistencia); `tss: null` = cuenta
 * pero nadie sabe su TSS (ni `planned_tss` ni nada que estimar) — no es cero.
 */
export function medidaDeCarga(a: AsignacionConCarga): { tss: number | null; horas: number } | undefined {
  const medida = medirAsignacion(a);
  if (!medida || medida.fuerza || !esDeResistencia(medida.code)) return undefined;
  const deResistencia = medida.tramos.filter((t) => esDeResistencia(t.code));
  const horas = deResistencia.reduce((s, t) => s + (t.segundos ?? 0), 0) / 3600;
  if (a.planned_tss != null && Number.isFinite(Number(a.planned_tss))) return { tss: Math.max(0, Number(a.planned_tss)), horas };
  let total: number | null = null;
  for (const t of deResistencia) {
    const tss = tssDeTramo(t);
    if (tss != null && tss > 0) total = (total ?? 0) + tss;
  }
  return { tss: total, horas };
}

/** El TSS de UNA asignación (ver `medidaDeCarga`). */
export function tssDeAsignacion(a: AsignacionConCarga): number | null | undefined {
  return medidaDeCarga(a)?.tss;
}

/** Suma una sesión (su fecha, su TSS y sus horas) a lo puesto. Muta `c`. */
export function sumarALoPuesto(c: CargaColocada, fecha: string, tss: number | null, horas: number): void {
  const dia = fecha.slice(0, 10);
  const semana = (c.porSemana[lunesDe(dia)] ??= { conTss: 0, sinTss: 0, horas: 0 });
  if (tss == null) {
    semana.sinTss += 1;
    return;
  }
  semana.conTss += 1;
  semana.horas += horas;
  c.porDia[dia] = (c.porDia[dia] ?? 0) + tss;
}

/** Lo puesto, día a día y en TSS (paso 1). `desde`/`hasta` acotan las fechas (incluidas). */
export function cargaColocada(
  asignaciones: Iterable<AsignacionConCarga>,
  ventana: { desde?: string; hasta?: string } = {},
): CargaColocada {
  const c: CargaColocada = { porDia: {}, porSemana: {} };
  for (const a of asignaciones) {
    if (!a.scheduled_date) continue;
    const fecha = a.scheduled_date.slice(0, 10);
    if ((ventana.desde && fecha < ventana.desde) || (ventana.hasta && fecha > ventana.hasta)) continue;
    const m = medidaDeCarga(a);
    if (m === undefined) continue;
    sumarALoPuesto(c, fecha, m.tss, m.horas);
  }
  return c;
}

/** La estimación de un día: su TSS y sus horas (las de resistencia). */
export interface EstimacionDelDia {
  tss: number;
  horas: number;
}

/** Lo que se proyecta en una semana y de dónde sale. */
export interface CargaDeSemana {
  fuente: FuenteDeCarga;
  /** TSS de la semana dentro de `[desde, hasta]`: lo puesto + la estimación de lo que falta. */
  tss: number;
  /** De ellos, los de la estimación. */
  estimado: number;
}

/** La carga del plan en TSS por día y la fuente de cada semana (paso 2). */
export interface CargaDelPlan {
  /** TSS por día de `[desde, hasta]` (los días sin carga no están). */
  porDia: Map<string, number>;
  /** Por lunes ISO de las semanas que tocan `[desde, hasta]`. */
  semanas: Map<string, CargaDeSemana>;
}

/**
 * La carga con la que se proyecta la forma, de `desde` a `hasta` (ambos
 * incluidos), semana ISO a semana ISO: lo puesto más la estimación de las
 * horas que no están puestas (la fórmula de la cabecera). Una semana partida
 * por `desde`/`hasta` decide con TODA su semana (sus 7 días de estimación y
 * todo lo puesto en ella), no con el trozo.
 */
export function cargaDiariaDelPlan(args: {
  colocada: CargaColocada | null | undefined;
  estimacion: ReadonlyMap<string, EstimacionDelDia>;
  desde: string;
  hasta: string;
}): CargaDelPlan {
  const { desde, hasta } = args;
  const colocada = args.colocada ?? CARGA_COLOCADA_VACIA;
  const porDia = new Map<string, number>();
  const semanas = new Map<string, CargaDeSemana>();
  if (!(desde <= hasta)) return { porDia, semanas };

  const factorDe = new Map<string, number>();
  const factor = (lunes: string): number => {
    let f = factorDe.get(lunes);
    if (f == null) {
      let horasSemana = 0;
      for (let i = 0; i < 7; i += 1) horasSemana += Math.max(0, args.estimacion.get(shiftIso(lunes, i))?.horas ?? 0);
      const puestas = colocada.porSemana[lunes]?.horas ?? 0;
      f = horasSemana > 0 ? Math.max(0, 1 - puestas / horasSemana) : 1;
      factorDe.set(lunes, f);
    }
    return f;
  };

  for (let fecha = desde; fecha <= hasta; fecha = shiftIso(fecha, 1)) {
    const lunes = lunesDe(fecha);
    const semana = semanas.get(lunes) ?? { fuente: "estimación" as FuenteDeCarga, tss: 0, estimado: 0 };
    semanas.set(lunes, semana);
    const puesto = positivo(colocada.porDia[fecha]);
    const estimado = positivo(args.estimacion.get(fecha)?.tss) * factor(lunes);
    const tss = puesto + estimado;
    if (tss > 0) porDia.set(fecha, tss);
    semana.tss += tss;
    semana.estimado += estimado;
  }

  for (const [lunes, s] of semanas) {
    const p = colocada.porSemana[lunes];
    const conTss = p?.conTss ?? 0;
    s.fuente = conTss === 0 ? "estimación" : s.estimado > 1e-9 || (p?.sinTss ?? 0) > 0 ? "mixta" : "sesiones";
  }
  return { porDia, semanas };
}

function positivo(v: number | null | undefined): number {
  return v != null && Number.isFinite(v) && v > 0 ? v : 0;
}
