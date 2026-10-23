/**
 * reparto-de-la-semana.ts — LA CUENTA ÚNICA del reparto de horas de una semana
 * del mapa entre las sesiones de su mini semana: presupuesto por deporte del
 * mapa + larga del motor + factor de descarga → `repartirLasHoras`
 * (`mini-semana-horas.ts`), que da `excesoS` / `holguraS`.
 *
 * Quién lo llama: `horas-de-poner-la-semana.ts` («Poner la semana», con las
 * horas del mapa recalculado desde BD) y la celda «Horas» de la tabla del mapa
 * (`tabla-del-mapa.tsx`, con la semana del mapa que ya tiene en pantalla).
 * La larga es la del motor (`resolveLongSessionDuration`, la misma función que
 * usa el sembrador de volumen): escala con la DISTANCIA de la carrera objetivo
 * (`distancia`; sin ella, `custom` = el neutro olímpico) y sube con SU paso
 * dentro del ciclo (`semana.factor_larga`, +7,5 % por semana de carga,
 * rampa-del-ciclo.ts; sin él, la rampa de la semana o 1).
 * PURO: sin BD ni reloj; usable desde cliente.
 */

import type { EventDistance } from "@/lib/planning/event-windows";
import { resolveLongSessionDuration, type Discipline, type PlanPhase } from "./discipline-volume";
import { factorDeDescarga } from "./factor-de-descarga";
import type { DisciplinaDeLaMiniSemana, SesionTipo } from "./mini-semana";
import { repartirLasHoras, type RepartoDeHoras } from "./mini-semana-horas";
import { resolveModality } from "./modalidad";

const DEPORTES: readonly Discipline[] = ["natacion", "ciclismo", "carrera"];

export interface EntradaRepartoDeLaSemana {
  /** Las sesiones tipo del bloque (sin gimnasio). */
  sesiones: readonly SesionTipo[];
  /** La semana del mapa: horas por deporte y total (lo que ya juntó `mapaDelBorrador`). */
  semana: {
    horas: Record<Discipline, number>;
    horas_total: number;
    /** Rampa intra-bloque por deporte (`SemanaMapa.factor_horas`); ausente = 1. */
    factor_horas?: Partial<Record<Discipline, number>>;
    /** El factor de la larga por deporte (`SemanaMapa.factor_larga`); ausente = `factor_horas`. */
    factor_larga?: Partial<Record<Discipline, number>>;
  };
  /**
   * Distancia de la carrera objetivo (`MapaTemporada.distancia_referencia`);
   * ausente/`null`/`custom` = sin carrera leída: el neutro olímpico de siempre.
   */
  distancia?: EventDistance | null;
  fase: PlanPhase;
  descarga: boolean;
  loadWeeksInBlock: number;
  /** `deload_factor` del bloque (el ajuste del entrenador), o `null`. */
  ajusteDeDescarga: number | null;
}

/**
 * La semana de carga MEDIA del bloque para cada deporte (factor de horas 1):
 * sus horas (las de esta semana ÷ su `factor_horas`) y su larga. Es donde las
 * sesiones que no crecen (`crecenConLaSemana`, mini-semana-horas.ts) toman su
 * duración, para que un regenerativo dure lo mismo todas las semanas del
 * bloque. Sin `factor_horas`, la propia semana (nada que corregir).
 */
function semanaDeReferencia(
  e: EntradaRepartoDeLaSemana,
  sesiones: readonly SesionTipo[],
  modality: ReturnType<typeof resolveModality>,
  distance: EventDistance,
): { presupuestoPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>>; largaPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> } {
  const presupuestoPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  const largaPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  for (const d of DEPORTES) {
    const h = e.semana.horas[d];
    if (!(h > 0)) continue;
    const f = e.semana.factor_horas?.[d];
    const hRef = f != null && Number.isFinite(f) && f > 0 ? h / f : h;
    presupuestoPorDeporteS[d] = Math.round(hRef * 3600);
    const delDeporte = sesiones.filter((s) => s.disciplina === d);
    if (!delDeporte.some((s) => s.tipo === "larga" && s.duracionS == null)) continue;
    const larga = resolveLongSessionDuration({
      modality,
      distance,
      discipline: d,
      phase: e.fase,
      weekly_discipline_hours: hRef,
      weekly_sessions: delDeporte.length,
      micro_type_factor: 1,
    });
    if (larga > 0) largaPorDeporteS[d] = larga;
  }
  return { presupuestoPorDeporteS, largaPorDeporteS };
}

/**
 * EL REPARTO de las horas de una semana del mapa entre las sesiones de la mini
 * semana (la cuenta única: la usan «Poner la semana» y la celda «Horas» del
 * mapa). `null` si no hay sesiones o el mapa no da horas.
 */
export function repartoDeLaSemana(e: EntradaRepartoDeLaSemana): RepartoDeHoras | null {
  const sesiones = e.sesiones.filter((s) => s.disciplina !== "gimnasio" && s.tipo !== "gym");
  if (sesiones.length === 0) return null;
  const distance: EventDistance = e.distancia ?? "custom";
  // Una carrera a pie (10k, maratón…) dimensiona su larga con la tabla de carrera pura.
  const modality = resolveModality(null, distance);
  const presupuestoPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  const largaPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  for (const d of DEPORTES) {
    const h = e.semana.horas[d];
    if (!(h > 0)) continue;
    presupuestoPorDeporteS[d] = Math.round(h * 3600);
    const delDeporte = sesiones.filter((s) => s.disciplina === d);
    if (!delDeporte.some((s) => s.tipo === "larga" && s.duracionS == null)) continue;
    const larga = resolveLongSessionDuration({
      modality,
      distance,
      discipline: d,
      phase: e.fase,
      weekly_discipline_hours: h,
      weekly_sessions: delDeporte.length,
      micro_type_factor: e.semana.factor_larga?.[d] ?? e.semana.factor_horas?.[d] ?? null,
    });
    if (larga > 0) largaPorDeporteS[d] = larga;
  }
  const presupuestoTotalS = Math.round(e.semana.horas_total * 3600);
  if (!(presupuestoTotalS > 0)) return null;
  return repartirLasHoras({
    sesiones,
    presupuestoTotalS,
    presupuestoPorDeporteS,
    largaPorDeporteS,
    referencia: semanaDeReferencia(e, sesiones, modality, distance),
    descarga: e.descarga ? { factor: factorDeDescarga(e.loadWeeksInBlock, e.ajusteDeDescarga) } : null,
  });
}
