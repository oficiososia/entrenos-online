/**
 * LA CARGA ALREDEDOR DE CADA CARRERA — lo puro de la vista de periodos del PMC.
 *
 * Decisión del entrenador (20-oct-2026, `docs/investigacion/competiciones-y-carga-desde-tp.md`
 * §6 F4 y su decisión 5): la carga por periodos se ve EN EL PMC. Por cada
 * carrera del atleta (las que cuentan para él, `leerObjetivosEfectivos`), su
 * periodo: `SEMANAS_ANTES` semanas antes y `SEMANAS_DESPUES` después, contadas
 * desde el día de la carrera (la semana −1 son los 7 días antes; la +1, los 7
 * después), con el TSS de cada semana, la subida de CTL, el taper —cuánto
 * bajó la semana previa frente a la carga de antes y cuántos días seguidos
 * bajó— y la forma (CTL/ATL/TSB) la víspera.
 *
 * Sin cuentas propias: TODO sale de la serie del PMC (`pmcDesdeElArranque`
 * sobre `cargaDiaria`, `lib/actividades/metrics.ts`), la misma curva que se pinta.
 * Los umbrales de «taper» son PARÁMETROS con nombre, no verdades.
 *
 * Puro. Lo llaman `carga-alrededor-queries.ts` y su test.
 */
import type { PmcPoint } from "@/lib/actividades/metrics";

export const SEMANAS_ANTES = 8;
export const SEMANAS_DESPUES = 3;
/** La carga «de antes» con la que se compara la semana previa: las semanas −6..−3 (como en la medición del 20-oct). */
export const SEMANAS_BASE = { desde: -6, hasta: -3 } as const;
/** Un día es de taper si la media de 3 días centrada en él (sin el de la carrera) no pasa de esta fracción de la carga diaria de antes. */
export const FRACCION_TAPER = 0.6;

export interface CarreraDelPmc {
  id: string;
  fecha: string;
  nombre: string;
  prioridad: string | null;
}

export interface SemanaDelPeriodo {
  /** −8..−1, +1..+3. */
  n: number;
  desde: string;
  hasta: string;
  tss: number;
  /** CTL del último día de la semana. */
  ctl: number;
}

export interface PeriodoDeCarrera {
  carrera: CarreraDelPmc;
  semanas: SemanaDelPeriodo[];
  /** La forma la víspera; `null` si la serie no llega. */
  vispera: { ctl: number; atl: number; tsb: number } | null;
  /** CTL de la víspera − CTL del día antes de la semana −8. */
  subidaCtl: number | null;
  /** La semana de más TSS de las de antes. */
  pico: { n: number; tss: number } | null;
  /** % de la semana −1 frente a la media de las semanas base (−20 = bajó un 20 %). */
  semanaPreviaPct: number | null;
  /** Días seguidos antes de la carrera con la carga por debajo de `FRACCION_TAPER` de la de antes. */
  diasTaper: number;
  /** TSS del día de la carrera. */
  tssDelDia: number;
}

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const r0 = (x: number) => Math.round(x);
const r1 = (x: number) => Math.round(x * 10) / 10;

/** El día más viejo que hace falta en la serie para estas carreras (sin calentamiento). */
export function primerDiaNecesario(carreras: readonly CarreraDelPmc[]): string | null {
  if (carreras.length === 0) return null;
  const primera = carreras.reduce((m, c) => (c.fecha < m ? c.fecha : m), carreras[0].fecha);
  return sumarDias(primera, -7 * SEMANAS_ANTES - 1);
}

/** El periodo de una carrera sobre la serie del PMC (días consecutivos, como la da `pmcDesdeElArranque`). */
export function periodoDeCarrera(pmc: readonly PmcPoint[], carrera: CarreraDelPmc): PeriodoDeCarrera {
  const porDia = new Map(pmc.map((p) => [p.date, p]));
  const tss = (d: string) => porDia.get(d)?.tss ?? 0;
  const sumaTss = (desde: string, dias: number) => {
    let t = 0;
    for (let i = 0; i < dias; i++) t += tss(sumarDias(desde, i));
    return t;
  };

  const semanas: SemanaDelPeriodo[] = [];
  const semana = (n: number): SemanaDelPeriodo => {
    const desde = n < 0 ? sumarDias(carrera.fecha, 7 * n) : sumarDias(carrera.fecha, 1 + 7 * (n - 1));
    const hasta = sumarDias(desde, 6);
    return { n, desde, hasta, tss: r0(sumaTss(desde, 7)), ctl: r1(porDia.get(hasta)?.ctl ?? 0) };
  };
  for (let n = -SEMANAS_ANTES; n <= -1; n++) semanas.push(semana(n));
  for (let n = 1; n <= SEMANAS_DESPUES; n++) semanas.push(semana(n));

  const v = porDia.get(sumarDias(carrera.fecha, -1));
  const inicio = porDia.get(sumarDias(carrera.fecha, -7 * SEMANAS_ANTES - 1));
  const antes = semanas.filter((s) => s.n < 0);
  const pico = antes.reduce<{ n: number; tss: number } | null>((m, s) => (!m || s.tss > m.tss ? { n: s.n, tss: s.tss } : m), null);

  const base = semanas.filter((s) => s.n >= SEMANAS_BASE.desde && s.n <= SEMANAS_BASE.hasta);
  const mediaBase = base.reduce((t, s) => t + s.tss, 0) / Math.max(1, base.length);
  const previa = semanas.find((s) => s.n === -1)!;
  const semanaPreviaPct = mediaBase > 0 ? r0((previa.tss / mediaBase - 1) * 100) : null;

  const diaBase = mediaBase / 7;
  let diasTaper = 0;
  if (diaBase > 0) {
    for (let i = 1; i <= 21; i++) {
      const d = sumarDias(carrera.fecha, -i);
      // La media de 3 días centrada en él, sin el día de la carrera.
      const vecinos = [sumarDias(d, -1), d, sumarDias(d, 1)].filter((x) => x < carrera.fecha);
      const media3 = vecinos.reduce((t, x) => t + tss(x), 0) / vecinos.length;
      if (media3 <= FRACCION_TAPER * diaBase) diasTaper++;
      else break;
    }
  }

  return {
    carrera,
    semanas,
    vispera: v ? { ctl: r1(v.ctl), atl: r1(v.atl), tsb: r1(v.tsb) } : null,
    subidaCtl: v && inicio ? r1(v.ctl - inicio.ctl) : null,
    pico,
    semanaPreviaPct,
    diasTaper,
    tssDelDia: r0(tss(carrera.fecha)),
  };
}
