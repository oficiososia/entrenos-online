/**
 * LA TABLA DE VOLÚMENES — lo HECHO frente a lo PLANIFICADO de un atleta, por
 * semana ISO o por mes natural: horas, distancia, desnivel y sesiones de cada
 * deporte, y en el total horas, sesiones y TSS. Cada deporte lleva además su
 * TSS (el del PMC por disciplina; lo planificado, en la columna de la
 * disciplina de la sesión): lo pinta la gráfica de barras por semana
 * (`barras-semanales.ts`), que es esta misma tabla leída del último año. Es la primera tarjeta de la
 * pestaña «Carga» de la ficha (`app/(app)/athletes/[id]/carga/page.tsx`)
 * y sigue el MISMO periodo que la curva de potencia (`periodo-curva.ts`). La
 * lee `volumenes-queries.ts` y la pinta `components/carga/tabla-volumenes.tsx`.
 *
 * Ninguna cuenta es nueva:
 *   · LO HECHO: las actividades ya fundidas (`lib/actividades/leer.ts`). Su
 *     columna sale de `sportToDiscipline`; lo que no tiene disciplina es
 *     fuerza si `esDeporteDeFuerza` (discipline.ts) y si no, «otros».
 *     Horas = `moving_time_s`, salvo la NATACIÓN: `elapsed_time_s` si lo trae
 *     (el plan cuenta los descansos de la piscina; el tiempo en movimiento no).
 *     Sesiones = actividades. El TSS es el del PMC: los días de `cargaDiaria`
 *     (metrics.ts) con las correcciones del entrenador, sumados; la tabla y el
 *     PMC no pueden dar otro TSS para los mismos días. «Sin TSS» = las
 *     actividades de natación, bici o carrera que no aportan carga al PMC (ni
 *     TSS > 0 ni una corrección que las sustituya); se pregunta a la propia
 *     `cargaDiaria`, sin copiar sus reglas. Lo MARCADO HECHO sin actividad
 *     (`hecho-del-dia.ts`, caso (b)) entra como una actividad con lo
 *     planificado (`segunLoPlanificadoDeLasMarcadas`), y `segunPlan` cuenta
 *     cuántas: la celda lo pinta con «≈».
 *   · LO PLANIFICADO: lo PUESTO al atleta en cualquier plan suyo, contado con
 *     la cuenta ÚNICA (`totalesDeAsignaciones`, totales-por-disciplina.ts):
 *     horas, metros creíbles y sesiones por disciplina, la fuerza solo como
 *     sesiones; y su TSS con `medidaDeCarga` (carga-del-plan.ts: `planned_tss`
 *     o el estimado). Nunca el presupuesto de la Foto.
 *   · EL PUENTE fuerza hecha ↔ `gimnasio` planificado: la columna «fuerza»
 *     (`columnaDeLoHecho` para lo hecho; el cubo `fuerza` de la cuenta única
 *     para el plan). Aquí y en ningún otro sitio.
 *
 * EL TOTAL, con la MISMA base a los dos lados (la de la Foto,
 * `totales-por-disciplina.ts`):
 *   · h:mm = natación + bici + carrera. Ni fuerza (la cuenta única no le da
 *     horas al plan) ni otros: si lo hecho las sumara y el plan no, «horas» no
 *     querría decir lo mismo arriba y abajo de la celda.
 *   · ses = natación + bici + carrera + fuerza.
 *   · «otros» se queda en su columna y no entra en el Total.
 *   · TSS: las reglas del PMC (solo las tres disciplinas, de por sí).
 * El Total y la Media llevan plan SOLO si TODAS las filas lo tienen: sumar el
 * plan de unas filas contra lo hecho de todas compara cosas distintas. La
 * Media no cuenta la fila en curso (la semana o el mes de hoy, a medias, la
 * bajaría); el Total sí.
 *
 * Filas: las semanas ISO (lunes) o los meses naturales que tocan el periodo,
 * ENTEROS. Lo planificado cubre la fila entera (también los días que faltan
 * de la semana o el mes en curso); lo hecho llega como mucho a hoy. Una fila
 * tiene plan si cuenta al menos una sesión puesta; sin plan, solo lo hecho.
 *
 * SIN DATO NO ES CERO: cada suma sabe cuántos sumandos no traían el dato (el
 * D+ de TrainingPeaks, una distancia que falta, un entreno sin duración). Si
 * ninguno lo traía, «—»; si unos sí y otros no, «≥» delante: es un mínimo.
 *
 * «Comparar»: lo hecho en `anteriorDelPeriodo` de los días que cubren las
 * filas (hasta hoy): los MISMOS días, justo antes de la primera fila (la
 * temporada en curso, el mismo tramo un año antes, ver `anteriorDelPeriodo`).
 * Así no pisa su primera fila ni compara un trozo más corto.
 *
 * Puro (sin BD ni React). Lo prueba `volumenes.test.ts`.
 */
import { formatHorasMinutos, formatNumber, formatNumberConSigno } from "@/lib/format";
import type { Actividad } from "@/lib/actividades/fusion";
import { lunesDe, medidaDeCarga, type AsignacionConCarga } from "@/lib/periodization/carga-del-plan";
import { medirAsignacion, positivo, totalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import { daysBetween, enumerateWeekStarts, formatDate, formatShortMonth, parseDate, shiftIso } from "@/lib/periodization/utils";
import { esDeporteDeFuerza, sportToDiscipline } from "@/lib/actividades/discipline";
import { cargaDiaria, type CorreccionDeCarga } from "@/lib/actividades/metrics";
import { esSegunLoPlanificado } from "@/lib/actividades/hecho-del-dia";
import {
  anteriorDelPeriodo,
  hrefDelPeriodo,
  textoDelRango,
  type PeriodoCurva,
  type RangoDeDias,
} from "./periodo-curva";

/* ------------------------------------------------------------ Agrupación */

export const AGRUPACIONES = ["semanas", "meses"] as const;
export type Agrupacion = (typeof AGRUPACIONES)[number];

/** El parámetro de la URL del conmutador Semanas | Meses. */
export const PARAM_AGRUPACION = "vol";

/** Un periodo de hasta tantas semanas se ve por semanas si la URL no dice otra cosa. */
export const SEMANAS_MAX_POR_DEFECTO = 26;

type ParametrosUrl = Record<string, string | string[] | undefined>;

/** Por semanas si el periodo cubre ≤ 26 semanas; si es más largo (o «todo»), por meses. */
export function agrupacionPorDefecto(periodo: Pick<PeriodoCurva, "desde" | "hasta">): Agrupacion {
  if (periodo.desde == null) return "meses";
  return daysBetween(parseDate(periodo.desde), parseDate(periodo.hasta)) <= SEMANAS_MAX_POR_DEFECTO * 7
    ? "semanas"
    : "meses";
}

/** La agrupación que la URL pide EXPLÍCITAMENTE (`?vol=…`), o `null`. */
export function agrupacionPedida(sp: ParametrosUrl): Agrupacion | null {
  const v = sp[PARAM_AGRUPACION];
  const pedido = Array.isArray(v) ? v[0] : v;
  return pedido === "semanas" || pedido === "meses" ? pedido : null;
}

/** La agrupación de la URL (`?vol=…`); sin ella, o si no se entiende, la de por defecto. */
export function leerAgrupacion(sp: ParametrosUrl, periodo: Pick<PeriodoCurva, "desde" | "hasta">): Agrupacion {
  return agrupacionPedida(sp) ?? agrupacionPorDefecto(periodo);
}

/**
 * Lo que «Comparar» conserva de la URL: la agrupación, si se pidió (poner o
 * quitar el anterior no cambia el periodo, así que no hay por qué volver a la
 * de por defecto). Cambiar de periodo sí la deja caer, a propósito: la de
 * por defecto depende de lo largo que sea.
 */
export function conservarAlComparar(sp: ParametrosUrl): Record<string, string> {
  const pedida = agrupacionPedida(sp);
  return pedida ? { [PARAM_AGRUPACION]: pedida } : {};
}

/**
 * El enlace del conmutador: el MISMO periodo (`hrefDelPeriodo`, que lleva
 * siempre `curva=` y así abre «Carga») con la agrupación pedida.
 */
export function hrefDeAgrupacion(
  base: string,
  periodo: Pick<PeriodoCurva, "preset" | "comparar" | "fechasPedidas">,
  agrupacion: Agrupacion,
): string {
  return hrefDelPeriodo(base, {
    preset: periodo.preset,
    comparar: periodo.comparar,
    desde: periodo.fechasPedidas?.desde,
    hasta: periodo.fechasPedidas?.hasta,
    extra: { [PARAM_AGRUPACION]: agrupacion },
  });
}

/* ----------------------------------------------------------------- Filas */

/** Los días de una fila, los dos incluidos. */
export interface PeriodoDeFila {
  inicio: string;
  fin: string;
}

/** La semana ISO (lunes a domingo) o el mes natural que contiene `dia`. */
export function periodoDe(dia: string, agrupacion: Agrupacion): PeriodoDeFila {
  if (agrupacion === "semanas") {
    const lunes = lunesDe(dia);
    return { inicio: lunes, fin: shiftIso(lunes, 6) };
  }
  const inicio = `${dia.slice(0, 7)}-01`;
  const d = parseDate(inicio);
  return { inicio, fin: formatDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12))) };
}

/**
 * Las semanas o los meses ENTEROS que tocan `[desde, hasta]`, del más antiguo
 * al más reciente. Las semanas, de `enumerateWeekStarts` (los lunes ISO del
 * dominio).
 */
export function periodosDelRango(desde: string, hasta: string, agrupacion: Agrupacion): PeriodoDeFila[] {
  if (agrupacion === "semanas") {
    return enumerateWeekStarts(parseDate(desde), parseDate(hasta)).map((l) => {
      const lunes = formatDate(l);
      return { inicio: lunes, fin: shiftIso(lunes, 6) };
    });
  }
  const out: PeriodoDeFila[] = [];
  for (let p = periodoDe(desde, agrupacion); p.inicio <= hasta; p = periodoDe(shiftIso(p.fin, 1), agrupacion)) {
    out.push(p);
  }
  return out;
}

/**
 * La etiqueta de una fila, con UN nombre de mes (`formatShortMonth`) para las
 * semanas y los meses: el mes, «oct 26»; la semana, el día de su lunes delante
 * del mismo mes, «12 oct», y el año solo si no es el de hoy, «13 oct 25» (el
 * año en cada fila era ruido y ensanchaba la columna). El rango del anterior
 * no va por aquí: es `textoDelRango`, el de la curva.
 */
export function etiquetaDeFila(p: PeriodoDeFila, agrupacion: Agrupacion, hoy: string): string {
  if (agrupacion === "meses") return formatShortMonth(p.inicio, true);
  return `${parseDate(p.inicio).getUTCDate()} ${formatShortMonth(p.inicio, p.inicio.slice(0, 4) !== hoy.slice(0, 4))}`;
}

const menor = (a: string, b: string) => (a < b ? a : b);

/** Lo que hay que leer para la tabla de un periodo. */
export interface VentanaDeVolumenes {
  /** Lo hecho: el anterior (si se compara) y las filas, hasta hoy. `desde: null` = desde el principio («todo»). */
  hecho: { desde: string | null; hasta: string };
  /** Lo planificado: las filas enteras. */
  plan: { desde: string | null; hasta: string };
  /** Con qué se compara: `anteriorDelPeriodo` de los días de las filas hasta hoy. */
  anterior: RangoDeDias | null;
}

/** La ventana de lectura de un periodo (`leerPeriodoCurva`) agrupado por semanas o meses. */
export function ventanaDeVolumenes(
  periodo: Pick<PeriodoCurva, "preset" | "desde" | "hasta" | "comparar">,
  agrupacion: Agrupacion,
  hoy: string,
): VentanaDeVolumenes {
  const fin = periodoDe(periodo.hasta, agrupacion).fin;
  const hechoHasta = menor(fin, hoy);
  if (periodo.desde == null) {
    return { hecho: { desde: null, hasta: hechoHasta }, plan: { desde: null, hasta: fin }, anterior: null };
  }
  const inicio = periodoDe(periodo.desde, agrupacion).inicio;
  const anterior =
    periodo.comparar && inicio <= hechoHasta
      ? anteriorDelPeriodo(periodo.preset, { desde: inicio, hasta: hechoHasta })
      : null;
  return {
    hecho: { desde: anterior ? menor(anterior.desde, inicio) : inicio, hasta: hechoHasta },
    plan: { desde: inicio, hasta: fin },
    anterior,
  };
}

/* ------------------------------------------------------------- Columnas */

export const COLUMNAS_DE_VOLUMEN = ["natacion", "ciclismo", "carrera", "fuerza", "otros"] as const;
export type ColumnaDeVolumen = (typeof COLUMNAS_DE_VOLUMEN)[number];

/**
 * EL PUENTE de lo hecho: la columna de una actividad por su deporte. La de
 * natación, bici y carrera es su disciplina; la fuerza hecha va a «fuerza», la
 * misma columna que el `gimnasio` planificado (`CODIGO_DE_FUERZA`, que la
 * cuenta única suma en su cubo `fuerza`); todo lo demás, a «otros».
 */
export function columnaDeLoHecho(sportType: string | null | undefined): ColumnaDeVolumen {
  switch (sportToDiscipline(sportType)) {
    case "natacion":
      return "natacion";
    case "ciclismo":
      return "ciclismo";
    case "carrera":
      return "carrera";
    default:
      return esDeporteDeFuerza(sportType) ? "fuerza" : "otros";
  }
}

/** Lo que la tabla lee de una actividad (ya fundida). */
export type ActividadDeVolumen = Pick<
  Actividad,
  | "start_date_local"
  | "sport_type"
  | "moving_time_s"
  | "elapsed_time_s"
  | "distance_m"
  | "total_elevation_gain"
  | "tss"
  | "matched_assignment_id"
> &
  /** El trabajo en kJ (potencia × tiempo): solo lo traen las de potencia. Opcional: quien no lo lee no lo pasa. */
  Partial<Pick<Actividad, "kilojoules">>;

/**
 * Los segundos de una actividad: el tiempo en movimiento; en natación, el
 * transcurrido si lo trae (incluye los descansos, como el plan). `null` = sin
 * dato.
 */
export function segundosDeLoHecho(a: Pick<ActividadDeVolumen, "sport_type" | "moving_time_s" | "elapsed_time_s">): number | null {
  if (columnaDeLoHecho(a.sport_type) === "natacion" && positivo(a.elapsed_time_s) != null) return a.elapsed_time_s;
  return positivo(a.moving_time_s);
}

/* ---------------------------------------------------------------- Sumas */

/** Una suma que sabe cuántos de sus sumandos traían el dato y cuántos no. */
export interface Suma {
  valor: number;
  conDato: number;
  sinDato: number;
}

export interface VolumenDeColumna {
  sesiones: number;
  segundos: Suma;
  /** Distancia en metros. */
  metros: Suma;
  /** Desnivel positivo en metros (solo lo hecho: el plan no lo tiene). */
  desnivel: Suma;
  /** Trabajo en kJ (solo lo hecho, y solo las actividades con potencia). */
  kj: Suma;
  /**
   * El TSS de ese deporte (solo natación, bici y carrera; en fuerza y otros,
   * vacío). Lo hecho: el del PMC por disciplina (`cargaDiaria`), y `sinDato`
   * las sesiones sin TSS. Lo planificado: el de cada sesión puesta
   * (`medidaDeCarga`) en la columna de su disciplina.
   */
  tss: Suma;
  /**
   * De sus sesiones hechas, las MARCADAS SIN DATOS: sin actividad, contadas con
   * lo planificado (`hecho-del-dia.ts`, caso (b)). Solo lo hecho; quien lo pinta
   * lo distingue de lo medido.
   */
  segunPlan: number;
}

/** Los volúmenes de una fila (lo hecho o lo planificado). */
export interface Volumenes {
  columnas: Record<ColumnaDeVolumen, VolumenDeColumna>;
  /** Sesiones del Total: natación + bici + carrera + fuerza («otros» no). */
  sesiones: number;
  /** Horas del Total: natación + bici + carrera (ni fuerza ni otros), en lo hecho y en el plan. */
  segundos: Suma;
  /** TSS: `valor` el TSS; `sinDato`, las sesiones que no lo tienen. */
  tss: Suma;
  /** Sesiones del Total contadas con lo planificado (marcadas sin datos, ver `VolumenDeColumna.segunPlan`). */
  segunPlan: number;
}

const sumaVacia = (): Suma => ({ valor: 0, conDato: 0, sinDato: 0 });

function anadir(s: Suma, v: number | null | undefined): void {
  if (v != null && Number.isFinite(v)) {
    s.valor += v;
    s.conDato += 1;
  } else {
    s.sinDato += 1;
  }
}

function columnaVacia(): VolumenDeColumna {
  return { sesiones: 0, segundos: sumaVacia(), metros: sumaVacia(), desnivel: sumaVacia(), kj: sumaVacia(), tss: sumaVacia(), segunPlan: 0 };
}

export function volumenesVacios(): Volumenes {
  return {
    columnas: {
      natacion: columnaVacia(),
      ciclismo: columnaVacia(),
      carrera: columnaVacia(),
      fuerza: columnaVacia(),
      otros: columnaVacia(),
    },
    sesiones: 0,
    segundos: sumaVacia(),
    tss: sumaVacia(),
    segunPlan: 0,
  };
}

function sumarSuma(a: Suma, b: Suma): Suma {
  return { valor: a.valor + b.valor, conDato: a.conDato + b.conDato, sinDato: a.sinDato + b.sinDato };
}

/** `a + b`, celda a celda. */
export function sumarVolumenes(a: Volumenes, b: Volumenes): Volumenes {
  const out = volumenesVacios();
  for (const c of COLUMNAS_DE_VOLUMEN) {
    const x = a.columnas[c];
    const y = b.columnas[c];
    out.columnas[c] = {
      sesiones: x.sesiones + y.sesiones,
      segundos: sumarSuma(x.segundos, y.segundos),
      metros: sumarSuma(x.metros, y.metros),
      desnivel: sumarSuma(x.desnivel, y.desnivel),
      kj: sumarSuma(x.kj, y.kj),
      tss: sumarSuma(x.tss, y.tss),
      segunPlan: x.segunPlan + y.segunPlan,
    };
  }
  out.segunPlan = a.segunPlan + b.segunPlan;
  out.sesiones = a.sesiones + b.sesiones;
  out.segundos = sumarSuma(a.segundos, b.segundos);
  out.tss = sumarSuma(a.tss, b.tss);
  return out;
}

/** Los valores entre `n` (la media por fila); los recuentos de dato se quedan. */
export function mediaDeVolumenes(v: Volumenes, n: number): Volumenes {
  if (n <= 0) return v;
  const div = (s: Suma): Suma => ({ ...s, valor: s.valor / n });
  const out = volumenesVacios();
  for (const c of COLUMNAS_DE_VOLUMEN) {
    const x = v.columnas[c];
    out.columnas[c] = {
      sesiones: x.sesiones / n,
      segundos: div(x.segundos),
      metros: div(x.metros),
      desnivel: div(x.desnivel),
      kj: div(x.kj),
      tss: div(x.tss),
      segunPlan: x.segunPlan,
    };
  }
  out.segunPlan = v.segunPlan;
  out.sesiones = v.sesiones / n;
  out.segundos = div(v.segundos);
  out.tss = div(v.tss);
  return out;
}

/** ¿Ningún sumando traía el dato? (Entonces no hay valor que dar: «—».) */
export function sinNingunDato(s: Suma): boolean {
  return s.sinDato > 0 && s.conDato === 0;
}

/**
 * La diferencia `actual − anterior`. `null` si a alguno de los dos le falta
 * TODO el dato; `aproximado` si a alguno le falta una PARTE (el que se pinta
 * con «≥» o con «(n sin)»): restar un mínimo no da una diferencia exacta.
 */
export function deltaDeSuma(actual: Suma, anterior: Suma): { valor: number; aproximado: boolean } | null {
  if (sinNingunDato(actual) || sinNingunDato(anterior)) return null;
  return { valor: actual.valor - anterior.valor, aproximado: actual.sinDato > 0 || anterior.sinDato > 0 };
}

/* ------------------------------------------------------------- Lo hecho */

/** ¿Qué aporta una actividad, y cuáles no aportan TSS al PMC? Pregunta a `cargaDiaria`. */
function reglasDelTss(actividades: readonly ActividadDeVolumen[], correcciones: readonly CorreccionDeCarga[]) {
  const carga = cargaDiaria(actividades, correcciones);
  const corregidas = new Set(correcciones.filter((c) => cargaDiaria([], [c]).size > 0).map((c) => c.assignment_id));
  const sinTss = (a: ActividadDeVolumen): boolean =>
    sportToDiscipline(a.sport_type) != null &&
    !(a.matched_assignment_id != null && corregidas.has(a.matched_assignment_id)) &&
    cargaDiaria([a], []).size === 0;
  const tssDelDia = (dia: string): number => {
    const d = carga.get(dia);
    return d ? (d[1] ?? 0) + (d[2] ?? 0) + (d[3] ?? 0) : 0;
  };
  /** El TSS del día por columna (natación, bici, carrera). */
  const tssDelDiaPorColumna = (dia: string): Array<[ColumnaDeVolumen, number]> => {
    const d = carga.get(dia);
    return d ? [["natacion", d[1] ?? 0], ["ciclismo", d[2] ?? 0], ["carrera", d[3] ?? 0]] : [];
  };
  return { carga, sinTss, tssDelDia, tssDelDiaPorColumna };
}

/** Las columnas cuyas horas suman al Total: las de resistencia (como en la Foto). */
const DE_RESISTENCIA: ReadonlySet<ColumnaDeVolumen> = new Set(["natacion", "ciclismo", "carrera"]);

/**
 * Suma una actividad a unos volúmenes (sin el TSS, que va por días). Al Total
 * van las horas de natación, bici y carrera y las sesiones de esas tres y de
 * fuerza; «otros» se queda en su columna (ver la cabecera). Muta `v`.
 */
function sumarActividad(v: Volumenes, a: ActividadDeVolumen, sinTss: boolean): void {
  const columna = columnaDeLoHecho(a.sport_type);
  const c = v.columnas[columna];
  const segundos = segundosDeLoHecho(a);
  c.sesiones += 1;
  anadir(c.segundos, segundos);
  anadir(c.metros, positivo(a.distance_m));
  // Lo planificado no tiene desnivel ni trabajo: ni suma ni le quita el dato a la celda.
  if (!esSegunLoPlanificado(a)) {
    anadir(c.desnivel, a.total_elevation_gain != null && Number.isFinite(a.total_elevation_gain) ? Math.max(0, a.total_elevation_gain) : null);
    anadir(c.kj, positivo(a.kilojoules));
  }
  if (columna !== "otros") v.sesiones += 1;
  if (DE_RESISTENCIA.has(columna)) anadir(v.segundos, segundos);
  if (esSegunLoPlanificado(a)) {
    c.segunPlan += 1;
    if (columna !== "otros") v.segunPlan += 1;
  }
  if (sinTss) {
    v.tss.sinDato += 1;
    c.tss.sinDato += 1;
  }
}

/** Suma el TSS de un día (el del PMC, total y por columna) a unos volúmenes; un día con carga cuenta como dato. Muta `v`. */
function sumarTssDelDia(v: Volumenes, tss: number, porColumna: ReadonlyArray<[ColumnaDeVolumen, number]>): void {
  v.tss.valor += tss;
  if (tss > 0) v.tss.conDato += 1;
  for (const [c, t] of porColumna) {
    v.columnas[c].tss.valor += t;
    if (t > 0) v.columnas[c].tss.conDato += 1;
  }
}

/**
 * LO HECHO de unas semanas ISO (sus lunes), con las MISMAS reglas que las
 * filas de la tabla: cada actividad en la semana de su día y el TSS del PMC
 * día a día, nada después de `hoy`. Lo pinta el resumen de cada semana del
 * calendario del atleta (`components/periodization/resumen-de-la-semana.tsx`)
 * frente a lo planificado (`volumenesDelPlan`). Una semana sin actividades
 * sale vacía (lo hecho se pudo leer: ese cero es de verdad).
 */
export function hechoDeLasSemanas(e: {
  lunes: readonly string[];
  hoy: string;
  actividades: readonly ActividadDeVolumen[];
  correcciones: readonly CorreccionDeCarga[];
}): Record<string, Volumenes> {
  const porLunes: Record<string, Volumenes> = {};
  for (const l of e.lunes) porLunes[l] = volumenesVacios();
  const de = (dia: string): Volumenes | undefined => (dia <= e.hoy ? porLunes[lunesDe(dia)] : undefined);
  const { sinTss, tssDelDia, tssDelDiaPorColumna, carga } = reglasDelTss(e.actividades, e.correcciones);
  for (const a of e.actividades) {
    const v = de(diaDe(a.start_date_local));
    if (v) sumarActividad(v, a, sinTss(a));
  }
  for (const dia of carga.keys()) {
    const v = de(dia);
    if (v) sumarTssDelDia(v, tssDelDia(dia), tssDelDiaPorColumna(dia));
  }
  return porLunes;
}

/* ------------------------------------------------------- Lo planificado */

/**
 * Los volúmenes de unas asignaciones, con la cuenta ÚNICA. Se cuenta cada
 * asignación por separado (`totalesDeAsignaciones([a])`, que es aditiva) para
 * saber CUÁLES no traen horas o metros: así una suma parcial lleva su «≥».
 * `null` = no cuenta ninguna sesión (la fila no tiene plan).
 */
export function volumenesDelPlan(asignaciones: Iterable<AsignacionConCarga>): Volumenes | null {
  const v = volumenesVacios();
  for (const a of asignaciones) {
    const t = totalesDeAsignaciones([a]);
    if (t.sesionesTotales === 0) continue;
    for (const c of ["natacion", "ciclismo", "carrera"] as const) {
      const d = t[c];
      const col = v.columnas[c];
      col.sesiones += d.sessions;
      if (d.duration > 0) anadir(col.segundos, d.duration);
      else if (d.sinDuracion > 0) col.segundos.sinDato += d.sinDuracion;
      if (d.volume > 0) anadir(col.metros, d.volume);
      else if (d.sessions > 0) col.metros.sinDato += d.sessions;
    }
    // La fuerza: solo sesiones. Sus horas no las cuenta la cuenta única: sin dato.
    v.columnas.fuerza.sesiones += t.fuerza.sessions;
    v.columnas.fuerza.segundos.sinDato += t.fuerza.sessions;
    v.sesiones += t.sesionesTotales;
    if (t.duracionTotal > 0) anadir(v.segundos, t.duracionTotal);
    else if (t.sinDuracionTotal > 0) v.segundos.sinDato += t.sinDuracionTotal;
    const m = medidaDeCarga(a);
    if (m !== undefined) {
      anadir(v.tss, m.tss);
      const code = medirAsignacion(a)?.code;
      if (code === "natacion" || code === "ciclismo" || code === "carrera") anadir(v.columnas[code].tss, m.tss);
    }
  }
  return v.sesiones > 0 ? v : null;
}

/* ------------------------------------------------------------- La tabla */

export interface FilaDeVolumenes extends PeriodoDeFila {
  etiqueta: string;
  hecho: Volumenes;
  /** `null` = sin plan en la app para esta fila: solo lo hecho. */
  plan: Volumenes | null;
}

export interface TablaDeVolumenes {
  agrupacion: Agrupacion;
  /** La más reciente arriba. */
  filas: FilaDeVolumenes[];
  /** La suma de las filas; el plan, solo si TODAS las filas tienen plan (si no, `null`). */
  total: { hecho: Volumenes; plan: Volumenes | null };
  /**
   * Por fila ACABADA (sin la de hoy, a medias); el plan, con la misma regla
   * que el Total. `null` si no hay ninguna fila acabada.
   */
  media: { hecho: Volumenes; plan: Volumenes | null } | null;
  /** Lo hecho en el periodo con que se compara (`null` sin «Comparar» o en «todo»), con sus días en corto. */
  anterior: { rango: RangoDeDias; etiqueta: string; hecho: Volumenes } | null;
  /** ¿Hay alguna actividad «otros» en las filas? (Si no, la columna no se pinta.) */
  hayOtros: boolean;
}

export interface EntradaDeVolumenes {
  periodo: Pick<PeriodoCurva, "preset" | "desde" | "hasta" | "comparar">;
  agrupacion: Agrupacion;
  hoy: string;
  /** Lo hecho de la ventana `ventanaDeVolumenes(...).hecho`. */
  actividades: readonly ActividadDeVolumen[];
  /** Las correcciones del entrenador de esa misma ventana. */
  correcciones: readonly CorreccionDeCarga[];
  /** Lo puesto al atleta en cualquier plan suyo; `null` = no se pudo leer (solo lo hecho). */
  asignaciones: readonly AsignacionConCarga[] | null;
}

const diaDe = (iso: string) => iso.slice(0, 10);

/** LA TABLA: filas, total, media y el anterior. */
export function tablaDeVolumenes(e: EntradaDeVolumenes): TablaDeVolumenes {
  const { agrupacion, hoy } = e;
  const ventana = ventanaDeVolumenes(e.periodo, agrupacion, hoy);
  const asignaciones = (e.asignaciones ?? []).filter((a) => a.scheduled_date && diaDe(a.scheduled_date) <= ventana.plan.hasta);

  // «Todo»: las filas empiezan con el primer dato que haya.
  let desde = e.periodo.desde;
  if (desde == null) {
    const dias = [
      ...e.actividades.map((a) => diaDe(a.start_date_local)),
      ...e.correcciones.map((c) => diaDe(c.scheduled_date)),
      ...asignaciones.map((a) => diaDe(a.scheduled_date)),
    ].filter((d) => d <= ventana.plan.hasta);
    desde = dias.length > 0 ? dias.reduce(menor) : null;
  }
  const periodos = desde != null ? periodosDelRango(desde, e.periodo.hasta, agrupacion) : [];

  const { sinTss, tssDelDia, tssDelDiaPorColumna, carga } = reglasDelTss(e.actividades, e.correcciones);
  const filaDe = new Map<string, FilaDeVolumenes>();
  const filas: FilaDeVolumenes[] = periodos.map((p) => {
    const fila: FilaDeVolumenes = { ...p, etiqueta: etiquetaDeFila(p, agrupacion, hoy), hecho: volumenesVacios(), plan: null };
    filaDe.set(p.inicio, fila);
    return fila;
  });
  const filaDelDia = (dia: string): FilaDeVolumenes | undefined =>
    dia <= ventana.hecho.hasta ? filaDe.get(periodoDe(dia, agrupacion).inicio) : undefined;

  // Lo hecho, actividad a actividad; el TSS, día a día (el del PMC).
  const anterior = ventana.anterior
    ? { rango: ventana.anterior, etiqueta: textoDelRango(ventana.anterior), hecho: volumenesVacios() }
    : null;
  const enAnterior = (dia: string) => anterior != null && dia >= anterior.rango.desde && dia <= anterior.rango.hasta;
  for (const a of e.actividades) {
    const dia = diaDe(a.start_date_local);
    const sin = sinTss(a);
    const fila = filaDelDia(dia);
    if (fila) sumarActividad(fila.hecho, a, sin);
    if (anterior && enAnterior(dia)) sumarActividad(anterior.hecho, a, sin);
  }
  for (const dia of carga.keys()) {
    const tss = tssDelDia(dia);
    const porColumna = tssDelDiaPorColumna(dia);
    const fila = filaDelDia(dia);
    if (fila) sumarTssDelDia(fila.hecho, tss, porColumna);
    if (anterior && enAnterior(dia)) sumarTssDelDia(anterior.hecho, tss, porColumna);
  }

  // Lo planificado, fila a fila, con la cuenta única.
  const porFila = new Map<string, AsignacionConCarga[]>();
  for (const a of asignaciones) {
    const fila = filaDe.get(periodoDe(diaDe(a.scheduled_date), agrupacion).inicio);
    if (!fila) continue;
    (porFila.get(fila.inicio) ?? porFila.set(fila.inicio, []).get(fila.inicio)!).push(a);
  }
  for (const fila of filas) fila.plan = volumenesDelPlan(porFila.get(fila.inicio) ?? []);

  // El Total y la Media llevan plan solo si TODAS las filas lo tienen: si no,
  // el plan sumaría unas filas y lo hecho todas (ver la cabecera).
  const todasConPlan = filas.length > 0 && filas.every((f) => f.plan != null);
  const total = sumaDeFilas(filas, todasConPlan);
  // La Media, sin la fila EN CURSO (la semana o el mes de hoy, a medias): la
  // bajaría. El Total sí la cuenta. Sin ninguna fila acabada, no hay Media.
  const acabadas = filas.filter((f) => !(f.inicio <= hoy && hoy <= f.fin));
  const sumaAcabadas = sumaDeFilas(acabadas, todasConPlan);

  return {
    agrupacion,
    filas: [...filas].reverse(),
    total,
    media:
      acabadas.length > 0
        ? {
            hecho: mediaDeVolumenes(sumaAcabadas.hecho, acabadas.length),
            plan: sumaAcabadas.plan ? mediaDeVolumenes(sumaAcabadas.plan, acabadas.length) : null,
          }
        : null,
    anterior,
    hayOtros: filas.some((f) => f.hecho.columnas.otros.sesiones > 0),
  };
}

/** Lo hecho y (si `conPlan`) lo planificado de unas filas, sumados. */
function sumaDeFilas(filas: readonly FilaDeVolumenes[], conPlan: boolean): { hecho: Volumenes; plan: Volumenes | null } {
  let hecho = volumenesVacios();
  let plan: Volumenes | null = conPlan ? volumenesVacios() : null;
  for (const f of filas) {
    hecho = sumarVolumenes(hecho, f.hecho);
    if (plan && f.plan) plan = sumarVolumenes(plan, f.plan);
  }
  return { hecho, plan };
}

/* ------------------------------------------------------- Lo que se pinta */

/**
 * ¿Hay algo de ese deporte? Sesiones, horas o distancia: en un brick, la
 * carrera de una sesión de bici no es una sesión de carrera pero sí son horas
 * de carrera.
 */
export function tieneVolumen(c: VolumenDeColumna): boolean {
  return c.sesiones > 0 || c.segundos.conDato > 0 || c.metros.conDato > 0;
}

/**
 * ¿Se pinta la línea del plan en un grupo de columnas? Solo si hay algo
 * planificado de ese deporte en esa fila o agregado (`deporte`: sesiones,
 * horas o distancia, `tieneVolumen`), o al menos una sesión en total
 * (`deporte: null`, el grupo Total). Un plan de nada no es un plan: debajo de
 * 214 h de carrera hechas, un «0:00» de plan se lee como un sobrecumplimiento
 * que no existe. La misma regla en las filas, el Total y la Media. La
 * etiqueta «plan» de la fila sale si algún grupo la pinta.
 */
export function muestraPlan(plan: Volumenes | null, deporte: ColumnaDeVolumen | null): boolean {
  if (!plan) return false;
  return deporte == null ? plan.sesiones > 0 : tieneVolumen(plan.columnas[deporte]);
}

/** ¿Va vacía la celda de un deporte? Nada de él (sesiones, horas ni distancia) ni hecho ni planificado. */
export function celdaVacia(hecho: Volumenes, plan: Volumenes | null, deporte: ColumnaDeVolumen): boolean {
  return !tieneVolumen(hecho.columnas[deporte]) && !muestraPlan(plan, deporte);
}

/** Una suma en texto: «—» si ningún sumando traía el dato, «≥» si solo algunos. */
export function textoDeSuma(s: Suma, formato: (v: number) => string): string {
  if (sinNingunDato(s)) return "—";
  return s.sinDato > 0 ? `≥${formato(s.valor)}` : formato(s.valor);
}

export const textoDeHoras = (s: Suma): string => textoDeSuma(s, (v) => formatHorasMinutos(v));
export const textoDeMetros = (s: Suma): string => textoDeSuma(s, (v) => formatNumber(v));
export const textoDeKm = (s: Suma): string => textoDeSuma(s, (v) => formatNumber(v / 1000));

/** Sesiones: enteras; en la media, con un decimal. */
export function textoDeSesiones(n: number, media = false): string {
  return formatNumber(n, media && !Number.isInteger(n) ? 1 : 0);
}

/**
 * El TSS: «412», y si hay sesiones sin TSS, «412 (3 sin)» (legible sin
 * pasar el dedo: es un iPad). Sin ningún TSS y con sesiones sin él, «—».
 * `conSin: false` lo quita (la media: un recuento no se promedia).
 */
export function textoDeTss(s: Suma, opts: { conSin?: boolean } = {}): string {
  const base = s.valor === 0 && s.sinDato > 0 ? "—" : formatNumber(s.valor);
  return (opts.conSin ?? true) && s.sinDato > 0 ? `${base} (${formatNumber(s.sinDato)} sin)` : base;
}

/** «~» delante si la diferencia sale de datos incompletos. */
const conAproximado = (d: { aproximado: boolean }, texto: string) => (d.aproximado ? `~${texto}` : texto);

/** Δ de horas: «+3:20», «-1:05»; «~+3:20» si algún lado está incompleto; «—» si falta del todo. */
export function textoDeDeltaHoras(actual: Suma, anterior: Suma): string {
  const d = deltaDeSuma(actual, anterior);
  return d == null ? "—" : conAproximado(d, formatHorasMinutos(d.valor, { conSigno: true }));
}

/**
 * Δ de una suma en su unidad: metros tal cual, km divididos («+45»); «~+45»
 * si algún lado está incompleto («≥» o «(n sin)»); «—» si falta del todo.
 */
export function textoDeDelta(actual: Suma, anterior: Suma, unidad: "m" | "km" = "m"): string {
  const d = deltaDeSuma(actual, anterior);
  if (d == null) return "—";
  return conAproximado(d, formatNumberConSigno(unidad === "km" ? d.valor / 1000 : d.valor));
}

/** Δ de sesiones: «+2». */
export function textoDeDeltaSesiones(actual: number, anterior: number): string {
  return formatNumberConSigno(actual - anterior);
}

/**
 * El Δ con su unidad («−17:28 h», «−80,3 km», «+2 ses»): la fila Δ va al pie
 * de la tabla, lejos de su cabecera, y un número suelto no se lee («−79.488»
 * eran metros de nado). «—» se queda solo.
 */
export function conUnidad(texto: string, unidad: string): string {
  return texto === "—" || texto === "" ? texto : `${texto} ${unidad}`;
}

/** El Δ en %, frente al anterior («−50 %»); «» si el anterior es 0 (no hay base). */
export function textoDePctDelta(actual: number, anterior: number): string {
  if (!Number.isFinite(actual) || !Number.isFinite(anterior) || anterior <= 0) return "";
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  return pct === 0 ? "0 %" : `${formatNumberConSigno(pct)} %`;
}
