/**
 * temporada.ts — LAS SEMANAS DE LA TEMPORADA que pinta la tabla del mapa
 * (`components/periodization/mapa-temporada/tabla-del-mapa.tsx`): no solo las
 * del plan, sino de su inicio a la última carrera (del grupo o de un
 * subgrupo) más su transición, para que ninguna carrera quede fuera. Las
 * semanas que el plan aún no cubre salen marcadas `enPlan: false`.
 *
 * Y los MESES de la cabecera: tramos de semanas consecutivas con el lunes en
 * el mismo mes.
 *
 * Puro (sin BD, sin reloj, sin React). Lo prueba `temporada.test.ts`.
 */

import { formatDate, getISOWeekStart, parseDate, shiftIso } from "@/lib/periodization/utils";

/** El lunes de la semana ISO de una fecha. */
export function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/**
 * La semana que se abre debajo del mapa si no se pide otra: la de hoy si el
 * plan la cubre; si no, la primera del plan. La usan el mapa (su estado
 * inicial) y la página del atleta (qué semana lee entera).
 */
export function semanaAbiertaPorDefecto(plan: { inicio: string; fin: string }, hoy: string): string {
  const lunes = lunesDe(hoy);
  return lunes >= plan.inicio && lunes <= plan.fin ? lunes : lunesDe(plan.inicio);
}

export interface SemanaDeTemporada {
  lunes: string;
  /** Índice del bloque del plan; `null` = fuera del plan («sin plan»). */
  bloque: number | null;
}

export interface CarreraParaTemporada {
  fecha: string;
  /** Días de transición tras la carrera (0 si no tiene). */
  diasTransicion: number;
}

/** Una temporada se ve entera: como poco un año desde el inicio. */
export const SEMANAS_DE_UNA_TEMPORADA = 52;

/**
 * Las semanas de la temporada: del lunes más temprano entre el inicio del plan
 * y la primera carrera, al domingo de la semana en que acaba la transición de
 * la última carrera (o el fin del plan, si va más lejos) — y como poco
 * `semanasMinimas` (un año) desde el inicio.
 */
export function semanasDeLaTemporada(args: {
  semanasDelPlan: ReadonlyArray<{ lunes: string; bloque: number }>;
  inicioDelPlan: string;
  carreras: ReadonlyArray<CarreraParaTemporada>;
  semanasMinimas?: number;
}): SemanaDeTemporada[] {
  const { semanasDelPlan, inicioDelPlan, carreras, semanasMinimas = SEMANAS_DE_UNA_TEMPORADA } = args;
  let desde = lunesDe(inicioDelPlan);
  const finPlan = semanasDelPlan.length > 0 ? semanasDelPlan[semanasDelPlan.length - 1]!.lunes : desde;
  let hasta = finPlan;
  for (const c of carreras) {
    const lunesCarrera = lunesDe(c.fecha);
    if (lunesCarrera < desde) desde = lunesCarrera;
    const ultimo = lunesDe(shiftIso(c.fecha, Math.max(0, c.diasTransicion)));
    if (ultimo > hasta) hasta = ultimo;
  }
  const minimo = shiftIso(desde, 7 * (Math.max(1, semanasMinimas) - 1));
  if (minimo > hasta) hasta = minimo;
  const delPlan = new Map(semanasDelPlan.map((s) => [s.lunes, s.bloque] as const));
  const out: SemanaDeTemporada[] = [];
  for (let l = desde; l <= hasta; l = shiftIso(l, 7)) out.push({ lunes: l, bloque: delPlan.get(l) ?? null });
  return out;
}

export interface MesDeTemporada {
  /** Primer día del mes, `YYYY-MM-01`. */
  mes: string;
  /** Semanas consecutivas con el lunes en ese mes. */
  semanas: number;
}

/** Los meses de la cabecera, en orden, con cuántas semanas abarca cada uno. */
export function mesesDeLasSemanas(lunes: ReadonlyArray<string>): MesDeTemporada[] {
  const out: MesDeTemporada[] = [];
  for (const l of lunes) {
    const mes = `${l.slice(0, 7)}-01`;
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.mes === mes) ultimo.semanas += 1;
    else out.push({ mes, semanas: 1 });
  }
  return out;
}

/**
 * Las CARRERAS en carriles, como banderas que empiezan en su semana: una
 * carrera va al primer carril donde la anterior ya no le pisa (`ancho`
 * semanas de su nombre). Las del grupo van primero; las de subgrupo, en
 * carriles propios debajo. `hasta` (exclusivo) es hasta dónde puede alargarse
 * su nombre: la siguiente de su carril, o `maxSemanas` más allá, o el final.
 */
export function carrilesDeCarreras<T>(
  items: ReadonlyArray<{ item: T; semana: number; ancho: number; delGrupo: boolean }>,
  n: number,
  maxSemanas = 12,
): Array<Array<{ item: T; semana: number; hasta: number }>> {
  const reparte = (lista: typeof items) => {
    const carriles: Array<Array<{ item: T; semana: number; ancho: number }>> = [];
    for (const x of [...lista].sort((a, b) => a.semana - b.semana)) {
      const libre = carriles.find((c) => {
        const u = c[c.length - 1]!;
        return u.semana + Math.max(1, u.ancho) <= x.semana;
      });
      if (libre) libre.push(x);
      else carriles.push([x]);
    }
    return carriles.map((c) =>
      c.map((x, k) => ({ item: x.item, semana: x.semana, hasta: Math.min(n, c[k + 1]?.semana ?? n, x.semana + maxSemanas) })),
    );
  };
  return [...reparte(items.filter((x) => x.delGrupo)), ...reparte(items.filter((x) => !x.delGrupo))];
}

/** La semana (índice) en la que cae una fecha, o `null` si no está. */
export function semanaDeFecha(lunes: ReadonlyArray<string>, fecha: string): number | null {
  const l = lunesDe(fecha);
  const i = lunes.indexOf(l);
  return i >= 0 ? i : null;
}
