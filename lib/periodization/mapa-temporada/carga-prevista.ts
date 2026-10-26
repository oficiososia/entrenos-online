/**
 * carga-prevista.ts — De los bloques del entrenador a la CARGA DIARIA prevista
 * por deporte (horas y TSS), con el afinamiento y la recuperación de cada
 * carrera aplicados encima.
 *
 * Lo llama `mapa-temporada.ts`. Puro, sin BD ni IA.
 *
 * ── LA CUENTA, Y DE DÓNDE SALE CADA FACTOR ──────────────────────────────────
 * Es la misma fórmula del motor (`resolveDisciplineHours`, discipline-volume.ts):
 *
 *   horas_d(semana) = H × phaseVolumeFactor(fase_d) × reparto_d × factor_semana_d
 *
 *   · H — horas del bloque, o la referencia del atleta/grupo (cascada de
 *     `horas-del-bloque.ts`, resuelta por el llamante);
 *   · fase_d — el tipo que el entrenador eligió para ESE deporte en el bloque
 *     (`planPhaseFromTrainingPhaseCode`). Lo nuevo del mapa es que cada deporte
 *     puede estar en una fase distinta dentro del mismo bloque, y que puede
 *     dejarla EN BLANCO: entonces es `fase_si_en_blanco` (casillas.ts);
 *   · reparto_d — `timeShareFor(modalidad, distancia, fase_d)`, RENORMALIZADO
 *     entre los deportes que entran en el bloque: si el entrenador saca la
 *     natación de un bloque de duatlón, sus horas van a bici y carrera — el
 *     presupuesto lo pone la semana («presupuesto + relleno»,
 *     duracion-al-presupuesto.ts), no la suma de lo que entra;
 *   · factor_semana_d — `mesocycleWeekPlan(semanas, fase_d, {ciclo, endsInImpact,
 *     factorDescarga, subidaPorSemana})`: la ondulación carga/descarga con el ciclo N+1 del
 *     atleta, la profundidad de la descarga que él ajustó en el bloque
 *     (`factor_descarga`; sin ajuste, la de `factor-de-descarga.ts`), y la última
 *     semana en IMPACTO si el bloque siguiente es descarga/transición para ese
 *     deporte (el mismo criterio que `resolveWeekPlansByMicrocycle`).
 *
 * Lo que el motor tiene y aquí NO entra: el sesgo del limitador (D-A) — es del
 * atleta, no de la temporada — y la sobrecarga ±5% entre mesos de la misma
 * fase, que el entrenador expresa en el mapa con las horas de cada bloque.
 *
 * Casilla `sin_carga`: horas × `factor_volumen_sin_carga` (y no se reparten).
 *
 * HORAS A MANO de una semana (`bloque.horas_a_mano`, la celda «Horas» del
 * mapa; `horas-a-mano.ts`): mandan sobre todo lo de arriba — la semana suma
 * ESAS horas, repartidas entre los deportes en la proporción que traía lo
 * calculado (`horasALaSemana`) — y sobre el afinamiento y la recuperación de
 * las carreras (el entrenador ya decidió esa semana). El tipo de semana no
 * cambia. El TSS sale de esas horas, y con él CTL/ATL/TSB.
 *
 * TSS = `computeZoneWeightedTss(horas, mezcla de la metodología)` (target-tss.ts,
 * la vía principal del «TSS PLANEADO» de la Foto); sin mezcla, horas × IF² × 100 (IF³ en natación, `exponenteDelIf`)
 * con `if_sin_mezcla`. Si la casilla trae zona de foco o «sin carga», la
 * mezcla es la suya (`mezclaDeCasilla`, casillas.ts). La semana se reparte uniforme en sus 7 días: es
 * la ESTIMACIÓN; una semana con sesiones puestas proyecta la forma con ellas
 * (`cargaDiariaDelPlan`, carga-del-plan.ts).
 *
 * ── CARRERAS ENCIMA DE LOS BLOQUES ──────────────────────────────────────────
 *   · afinamiento: los `dias_afinamiento` previos a `fecha`, carga ×
 *     (1 − `volume_reduction` de `computeEventWindow`);
 *   · días de prueba: `tss_carrera` repartido si se da; si no, como afinamiento;
 *   · recuperación: los `dias_transicion` tras `fin`, carga ×
 *     `factor_carga_transicion`.
 * Si dos ventanas pisan el mismo día, gana el factor más bajo. Un deporte cuyo
 * bloque YA es `descarga` (o `transicion`) no se recorta otra vez en el
 * afinamiento (o la recuperación): el entrenador ya lo planificó.
 */

import { factorDeCargaPorLesion } from "@/lib/athletes/lesiones/carga-por-etapa";
import { computeEventWindow, type EventWindow } from "@/lib/planning/event-windows";
import { mesocycleWeekPlan, type WeekPlan } from "@/lib/periodization/mesocycle-progression";
import { aplicarSemanasAMano, cicloDelPatron } from "./descargas";
import {
  fallbackWeeklyHours,
  phaseVolumeFactor,
  planPhaseFromTrainingPhaseCode,
  timeShareFor,
  type PlanPhase,
} from "@/lib/periodization/discipline-volume";
import {
  fourPhaseFromMotorPhase,
  motorPhaseFromTrainingPhaseCode,
  type FourPhase,
  type TrainingPhaseCode,
} from "@/lib/periodization/phase-map";
import { computeZoneWeightedTss } from "@/lib/periodization/target-tss";
import { exponenteDelIf } from "@/lib/planning/doctrina-carga";
import { addDays, formatDate, parseDate } from "@/lib/periodization/utils";
import { mezclaDeCasilla, resolverCasilla, resolverCasillaDeFuerza } from "./casillas";
import { mezclaDeLaMiniSemana } from "./mini-semana-del-mapa";
import { esHorasAMano, horasALaSemana } from "@/lib/periodization/horas-a-mano";
import type { ParametrosMapaTemporada } from "./parametros";
import type {
  BloqueMapa,
  CarreraMapa,
  CasillaDeFuerzaEnMapa,
  CasillaEnMapa,
  DeporteDeResistencia,
  EntradaMapaTemporada,
  ModificadorDia,
  Procedencia,
} from "./tipos";

export const DEPORTES_DE_RESISTENCIA: readonly DeporteDeResistencia[] = [
  "natacion",
  "ciclismo",
  "carrera",
];

const MS_DIA = 86_400_000;

/** Días entre dos ISO (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / MS_DIA);
}

export function sumarDias(iso: string, n: number): string {
  return formatDate(addDays(parseDate(iso), n));
}

function ceros(): Record<DeporteDeResistencia, number> {
  return { natacion: 0, ciclismo: 0, carrera: 0 };
}

/* -------------------------------------------------------------------------- */
/* Bloques                                                                     */
/* -------------------------------------------------------------------------- */

/** Lo que el mapa sabe de un bloque válido, ya calculado. */
export interface BloqueCalculado {
  indice: number;
  bloque: BloqueMapa;
  semanas: number;
  horas: number;
  horas_asumidas: boolean;
  fases: Partial<Record<DeporteDeResistencia, PlanPhase>>;
  /** Plan semana a semana de cada deporte que entra. */
  planes: Partial<Record<DeporteDeResistencia, WeekPlan[]>>;
  /** Fracción del tiempo de cada deporte, renormalizada entre los que entran. */
  reparto: Record<DeporteDeResistencia, number>;
  /** Lo escrito en cada casilla y lo supuesto (casillas.ts). */
  casillas: Record<DeporteDeResistencia, CasillaEnMapa>;
  gimnasio: CasillaDeFuerzaEnMapa;
}

function esFechaIso(v: unknown): v is string {
  if (typeof v !== "string") return false;
  try {
    parseDate(v);
    return true;
  } catch {
    return false;
  }
}

/** Un bloque es usable si sus fechas parsean y `fin >= inicio`. */
export function bloqueValido(b: BloqueMapa): boolean {
  return esFechaIso(b.inicio) && esFechaIso(b.fin) && diasEntre(b.inicio, b.fin) >= 0;
}

function esDescargaOTransicion(code: TrainingPhaseCode | null | undefined): boolean {
  if (code == null) return false;
  const f = planPhaseFromTrainingPhaseCode(code);
  return f === "taper" || f === "transition";
}

export function calcularBloques(
  entrada: EntradaMapaTemporada,
  params: ParametrosMapaTemporada,
): { bloques: BloqueCalculado[]; horasReferencia: number; referenciaAsumida: boolean } {
  const referenciaUsable =
    entrada.horas_semana_referencia != null &&
    Number.isFinite(entrada.horas_semana_referencia) &&
    entrada.horas_semana_referencia >= 0;
  const horasReferencia = referenciaUsable
    ? (entrada.horas_semana_referencia as number)
    : fallbackWeeklyHours(entrada.modalidad);

  const validos = entrada.bloques
    .map((bloque, indice) => ({ bloque, indice }))
    .filter(({ bloque }) => bloqueValido(bloque))
    .sort((a, b) => a.bloque.inicio.localeCompare(b.bloque.inicio));

  const bloques = validos.map(({ bloque, indice }, k) => {
    const siguiente = validos[k + 1]?.bloque ?? null;
    const semanas = Math.ceil((diasEntre(bloque.inicio, bloque.fin) + 1) / 7);
    const propias =
      bloque.horas_semana != null && Number.isFinite(bloque.horas_semana) && bloque.horas_semana >= 0;
    const horas = propias ? (bloque.horas_semana as number) : horasReferencia;

    const casillas: Record<DeporteDeResistencia, CasillaEnMapa> = {
      natacion: resolverCasilla(bloque, "natacion", params),
      ciclismo: resolverCasilla(bloque, "ciclismo", params),
      carrera: resolverCasilla(bloque, "carrera", params),
    };
    const fases: Partial<Record<DeporteDeResistencia, PlanPhase>> = {};
    const planes: Partial<Record<DeporteDeResistencia, WeekPlan[]>> = {};
    const crudo = ceros();
    for (const d of DEPORTES_DE_RESISTENCIA) {
      // `null` solo si el deporte NO entra; en blanco ya trae la fase supuesta.
      const code = casillas[d].fase;
      if (code == null) continue;
      const fase = planPhaseFromTrainingPhaseCode(code);
      fases[d] = fase;
      const esCarga = fase !== "taper" && fase !== "transition";
      // Contiguo y con descarga/transición detrás para ESTE deporte → cierra en
      // IMPACTO y el bloque siguiente absorbe la recuperación.
      const pegadoAlSiguiente = siguiente != null && diasEntre(bloque.fin, siguiente.inicio) === 1;
      // El patrón de descarga del bloque (o el ciclo del grupo) y las semanas
      // que él puso a mano en carga o descarga (`descargas.ts`).
      const ciclo = cicloDelPatron(bloque.patron_de_descarga, entrada.ciclo_semanas_de_carga);
      planes[d] = aplicarSemanasAMano(
        mesocycleWeekPlan(semanas, fase, {
          endsInImpact:
            esCarga &&
            pegadoAlSiguiente &&
            esDescargaOTransicion(resolverCasilla(siguiente, d, params).fase),
          cicloSemanasDeCarga: ciclo.cicloSemanasDeCarga,
          sinDescarga: ciclo.sinDescarga,
          factorDescarga: bloque.factor_descarga ?? null,
          subidaPorSemana: entrada.subida_por_semana ?? null,
        }),
        bloque.semanas_a_mano ?? [],
        bloque.factor_descarga ?? null,
      );
      crudo[d] = timeShareFor(entrada.modalidad, entrada.distancia_referencia, fase)[d];
    }
    const activos = DEPORTES_DE_RESISTENCIA.filter((d) => fases[d] != null);
    const suma = activos.reduce((s, d) => s + crudo[d], 0);
    const reparto = ceros();
    for (const d of activos) {
      // Modalidad que no reparte tiempo a ninguno de los que entran (p.ej.
      // «carrera» con solo natación en el bloque): a partes iguales.
      reparto[d] = suma > 0 ? crudo[d] / suma : 1 / activos.length;
    }

    return {
      indice,
      bloque,
      semanas,
      horas,
      horas_asumidas: !propias && !referenciaUsable,
      fases,
      planes,
      reparto,
      casillas,
      gimnasio: resolverCasillaDeFuerza(bloque),
    } satisfies BloqueCalculado;
  });

  return { bloques, horasReferencia, referenciaAsumida: !referenciaUsable };
}

/* -------------------------------------------------------------------------- */
/* Carreras                                                                    */
/* -------------------------------------------------------------------------- */

export interface VentanaDeCarrera {
  indice: number;
  carrera: CarreraMapa;
  fin: string;
  ventana: EventWindow;
  dias_afinamiento: number;
  origen_afinamiento: Procedencia;
  dias_transicion: number;
  origen_transicion: Procedencia;
}

function diasUsables(v: number | null | undefined): v is number {
  return v != null && Number.isFinite(v) && v >= 0;
}

export function ventanasDeCarreras(entrada: EntradaMapaTemporada): VentanaDeCarrera[] {
  return entrada.carreras
    .map((carrera, indice) => ({ carrera, indice }))
    .filter(({ carrera }) => esFechaIso(carrera.fecha))
    .map(({ carrera, indice }) => {
      const ventana = computeEventWindow({
        priority: carrera.prioridad,
        distance: carrera.distancia ?? "custom",
        athlete_age: entrada.edad_atleta ?? null,
      });
      const fin =
        esFechaIso(carrera.fin) && diasEntre(carrera.fecha, carrera.fin) >= 0
          ? carrera.fin
          : carrera.fecha;
      const afinPropio = diasUsables(carrera.dias_afinamiento);
      const tranPropia = diasUsables(carrera.dias_transicion);
      return {
        indice,
        carrera,
        fin,
        ventana,
        dias_afinamiento: afinPropio ? Math.round(carrera.dias_afinamiento as number) : ventana.taper_days,
        origen_afinamiento: afinPropio ? "carrera" : "doctrina",
        dias_transicion: tranPropia ? Math.round(carrera.dias_transicion as number) : ventana.recovery_days,
        origen_transicion: tranPropia ? "carrera" : "doctrina",
      } satisfies VentanaDeCarrera;
    })
    .sort((a, b) => a.carrera.fecha.localeCompare(b.carrera.fecha));
}

/* -------------------------------------------------------------------------- */
/* Días                                                                        */
/* -------------------------------------------------------------------------- */

export interface DiaCarga {
  fecha: string;
  /** Posición en `BloqueCalculado[]` (no el índice de la entrada). */
  bloque: number | null;
  /** Bloques que reclaman el día además del que gana (solape). */
  solapados: number[];
  horas: Record<DeporteDeResistencia, number>;
  tss: Record<DeporteDeResistencia, number>;
  modificador: ModificadorDia | null;
  /** ¿Su semana tiene las horas puestas a mano? (las carreras no la recortan). */
  horas_a_mano?: boolean;
  /** La carga de la etapa de una lesión recortó algún deporte ese día. */
  por_lesion?: boolean;
}

/** La carga del mapa día a día, y las fases (de 4) que se estimaron sin mezcla. */
export interface ResultadoCarga {
  inicio: string;
  fin: string;
  dias: DiaCarga[];
  fasesSinMezcla: Set<FourPhase>;
}

function tssDeHoras(
  horas: number,
  deporte: DeporteDeResistencia,
  casilla: CasillaEnMapa,
  code: TrainingPhaseCode,
  entrada: EntradaMapaTemporada,
  params: ParametrosMapaTemporada,
  sinMezcla: Set<FourPhase>,
): number {
  if (horas <= 0) return 0;
  // La casilla escrita a mano (zona de foco, sin carga) manda sobre la mezcla
  // de la metodología para ESE deporte. Con mini semana en el bloque, la mezcla
  // sale de sus sesiones (§5.7) y `mezclaDeCasilla` no se llama.
  const propia = casilla.mini_semana ? mezclaDeLaMiniSemana(casilla.mini_semana, params) : mezclaDeCasilla(casilla, params);
  const conPropia = propia ? computeZoneWeightedTss(horas, propia, deporte) : null;
  if (conPropia != null) return conPropia;
  const fase4 = fourPhaseFromMotorPhase(motorPhaseFromTrainingPhaseCode(code));
  const mezcla = entrada.mezclas_de_zonas?.[fase4];
  const conMezcla = mezcla ? computeZoneWeightedTss(horas, mezcla, deporte) : null;
  if (conMezcla != null) return conMezcla;
  sinMezcla.add(fase4);
  return horas * params.if_sin_mezcla ** exponenteDelIf(deporte) * 100;
}

export function cargaPrevista(
  entrada: EntradaMapaTemporada,
  bloques: BloqueCalculado[],
  carreras: VentanaDeCarrera[],
  params: ParametrosMapaTemporada,
): ResultadoCarga | null {
  if (bloques.length === 0) return null;
  const inicio = bloques.reduce((m, b) => (b.bloque.inicio < m ? b.bloque.inicio : m), bloques[0]!.bloque.inicio);
  const fin = bloques.reduce((m, b) => (b.bloque.fin > m ? b.bloque.fin : m), bloques[0]!.bloque.fin);
  const total = diasEntre(inicio, fin) + 1;
  const sinMezcla = new Set<FourPhase>();

  /** Las horas a mano de la semana `semana` del bloque `k` (null = las calculadas). */
  const horasAManoDe = (k: number, semana: number): number | null => {
    const h = bloques[k]!.bloque.horas_a_mano?.[semana];
    return esHorasAMano(h) ? h : null;
  };

  // Horas de la semana por deporte: lo calculado o, si él las puso a mano,
  // esas repartidas en la misma proporción.
  const memoHoras = new Map<string, Record<DeporteDeResistencia, number>>();
  const horasDe = (k: number, semana: number) => {
    const clave = `${k}|${semana}`;
    const hit = memoHoras.get(clave);
    if (hit) return hit;
    const b = bloques[k]!;
    const calculado = ceros();
    for (const d of DEPORTES_DE_RESISTENCIA) {
      const fase = b.fases[d];
      const plan = b.planes[d];
      const casilla = b.casillas[d];
      if (fase == null || !plan || casilla.fase == null) continue;
      const factor = plan[Math.min(semana, plan.length - 1)]?.hoursFactor ?? 1;
      const sinCarga = casilla.carga === "sin_carga" ? params.factor_volumen_sin_carga : 1;
      calculado[d] = b.horas * phaseVolumeFactor(fase) * b.reparto[d] * factor * sinCarga;
    }
    const aMano = horasAManoDe(k, semana);
    const valor = aMano == null ? calculado : horasALaSemana(calculado, aMano, b.reparto);
    memoHoras.set(clave, valor);
    return valor;
  };

  // TSS semanal por (bloque, semana, deporte), memorizado: la mezcla es por
  // semana, no por día (`computeZoneWeightedTss` redondea la semana).
  const memo = new Map<string, { horas: number; tss: number }>();
  const semanaDe = (k: number, semana: number, d: DeporteDeResistencia) => {
    const clave = `${k}|${semana}|${d}`;
    const hit = memo.get(clave);
    if (hit) return hit;
    const b = bloques[k]!;
    const casilla = b.casillas[d];
    const code = casilla.fase;
    let valor = { horas: 0, tss: 0 };
    if (b.fases[d] != null && b.planes[d] && code != null) {
      const horas = horasDe(k, semana)[d];
      valor = { horas, tss: tssDeHoras(horas, d, casilla, code, entrada, params, sinMezcla) };
    }
    memo.set(clave, valor);
    return valor;
  };

  const dias: DiaCarga[] = [];
  for (let i = 0; i < total; i++) {
    const fecha = sumarDias(inicio, i);
    const duenos = bloques
      .map((b, k) => ({ b, k }))
      .filter(({ b }) => b.bloque.inicio <= fecha && fecha <= b.bloque.fin)
      .map(({ k }) => k);
    const k = duenos[0] ?? null;
    const horas = ceros();
    const tss = ceros();
    let aMano = false;
    if (k != null) {
      const semana = Math.floor(diasEntre(bloques[k]!.bloque.inicio, fecha) / 7);
      aMano = horasAManoDe(k, semana) != null;
      for (const d of DEPORTES_DE_RESISTENCIA) {
        const s = semanaDe(k, semana, d);
        horas[d] = s.horas / 7;
        tss[d] = s.tss / 7;
      }
    }
    dias.push({ fecha, bloque: k, solapados: duenos.slice(1), horas, tss, modificador: null, ...(aMano ? { horas_a_mano: true } : {}) });
  }

  aplicarCarreras(dias, inicio, bloques, carreras, params);
  aplicarLesiones(dias, entrada.ajuste_por_lesion ?? null);
  return { inicio, fin, dias, fasesSinMezcla: sinMezcla };
}

/**
 * La carga de la ETAPA de sus lesiones (carga-por-etapa.ts) sobre la
 * estimación: desde hoy, cada deporte que carga la lesión × su factor de ese
 * día. Lo pasado no se toca (es lo real).
 */
function aplicarLesiones(dias: DiaCarga[], ajuste: EntradaMapaTemporada["ajuste_por_lesion"] | null): void {
  if (!ajuste || ajuste.lesiones.length === 0) return;
  for (const d of dias) {
    if (d.fecha < ajuste.hoy) continue;
    const f = factorDeCargaPorLesion(ajuste.lesiones, d.fecha, ajuste.hoy);
    let toca = false;
    for (const dep of DEPORTES_DE_RESISTENCIA) {
      const x = f[dep];
      if (x == null || x >= 1) continue;
      d.horas[dep] *= x;
      d.tss[dep] *= x;
      toca = true;
    }
    if (toca) d.por_lesion = true;
  }
}

const PRECEDENCIA: Record<ModificadorDia, number> = { carrera: 3, afinamiento: 2, transicion: 1 };

function aplicarCarreras(
  dias: DiaCarga[],
  inicio: string,
  bloques: BloqueCalculado[],
  carreras: VentanaDeCarrera[],
  params: ParametrosMapaTemporada,
): void {
  // Factor más bajo por (día, deporte) y el modificador que se enseña.
  const factores = dias.map(() => ({ natacion: 1, ciclismo: 1, carrera: 1 }));
  const tssFijo: Array<number | null> = dias.map(() => null);

  const marca = (i: number, m: ModificadorDia) => {
    const actual = dias[i]!.modificador;
    if (actual == null || PRECEDENCIA[m] > PRECEDENCIA[actual]) dias[i]!.modificador = m;
  };
  const recorta = (i: number, factor: number, protege: "taper" | "transition") => {
    if (dias[i]!.horas_a_mano) return; // sus horas las puso él a mano
    const k = dias[i]!.bloque;
    for (const d of DEPORTES_DE_RESISTENCIA) {
      const fase = k != null ? bloques[k]!.fases[d] : undefined;
      if (fase === protege) continue; // el entrenador ya lo bajó en su bloque
      factores[i]![d] = Math.min(factores[i]![d], factor);
    }
  };

  for (const c of carreras) {
    const iFecha = diasEntre(inicio, c.carrera.fecha);
    const iFin = diasEntre(inicio, c.fin);
    const factorAfin = 1 - c.ventana.volume_reduction;

    for (let i = iFecha - c.dias_afinamiento; i < iFecha; i++) {
      if (i < 0 || i >= dias.length) continue;
      recorta(i, factorAfin, "taper");
      marca(i, "afinamiento");
    }
    const diasDePrueba = iFin - iFecha + 1;
    for (let i = iFecha; i <= iFin; i++) {
      if (i < 0 || i >= dias.length) continue;
      marca(i, "carrera");
      if (c.carrera.tss_carrera != null && Number.isFinite(c.carrera.tss_carrera)) {
        tssFijo[i] = Math.max(0, c.carrera.tss_carrera) / diasDePrueba;
      } else {
        recorta(i, factorAfin, "taper");
      }
    }
    for (let i = iFin + 1; i <= iFin + c.dias_transicion; i++) {
      if (i < 0 || i >= dias.length) continue;
      recorta(i, params.factor_carga_transicion, "transition");
      marca(i, "transicion");
    }
  }

  dias.forEach((dia, i) => {
    for (const d of DEPORTES_DE_RESISTENCIA) {
      dia.horas[d] *= factores[i]![d];
      dia.tss[d] *= factores[i]![d];
    }
    const fijo = tssFijo[i];
    if (fijo != null) {
      // La prueba sustituye al entreno del día: su TSS se reparte entre los
      // deportes en la proporción que traía el día (o a partes iguales).
      const suma = DEPORTES_DE_RESISTENCIA.reduce((s, d) => s + dia.tss[d], 0);
      for (const d of DEPORTES_DE_RESISTENCIA) {
        dia.tss[d] = suma > 0 ? (dia.tss[d] / suma) * fijo : fijo / DEPORTES_DE_RESISTENCIA.length;
      }
    }
  });
}
