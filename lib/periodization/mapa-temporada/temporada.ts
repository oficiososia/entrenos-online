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
 * Y EL MES DEBAJO DEL MAPA (16-oct, «como la interfaz de TP»): las semanas de
 * un mes del calendario (`lunesDelMes`), a qué mes salta al tocar una semana
 * (`mesParaLaSemana`) y con qué semana y mes se abre (`aperturaDelMes`, la
 * MISMA cuenta para la página del atleta —qué mes lee— y para el mapa —qué
 * mes enseña—).
 *
 * Puro (sin BD, sin reloj, sin React). Lo prueba `temporada.test.ts`.
 */

import { enumerateWeekStarts, formatDate, getISOWeekStart, parseDate, shiftIso } from "@/lib/periodization/utils";

/** El lunes de la semana ISO de una fecha. */
export function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/**
 * La semana que se resalta debajo del mapa si no se pide otra: la de hoy si
 * el plan la cubre; si no, la primera del plan. Su mes es el que se abre
 * (`aperturaDelMes`).
 */
export function semanaAbiertaPorDefecto(plan: { inicio: string; fin: string }, hoy: string): string {
  const lunes = lunesDe(hoy);
  return lunes >= plan.inicio && lunes <= plan.fin ? lunes : lunesDe(plan.inicio);
}

/* ------------------------- el MES debajo del mapa ------------------------- */

/** Un mes del calendario es `YYYY-MM` (lo que lleva `?mes=`). */
const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export function esMes(v: unknown): v is string {
  return typeof v === "string" && RE_MES.test(v);
}

/** El mes (`YYYY-MM`) de una fecha `YYYY-MM-DD`. */
export function mesDe(iso: string): string {
  return iso.slice(0, 7);
}

/** `mes` movido `n` meses (hacia atrás si es negativo). */
export function sumarMeses(mes: string, n: number): string {
  const total = Number(mes.slice(0, 4)) * 12 + (Number(mes.slice(5, 7)) - 1) + n;
  const ano = Math.floor(total / 12);
  return `${String(ano).padStart(4, "0")}-${String(total - ano * 12 + 1).padStart(2, "0")}`;
}

/**
 * LAS SEMANAS DE UN MES, como el calendario de TrainingPeaks: filas de lunes a
 * domingo, desde la que tiene el día 1 hasta la que tiene el último. Las de
 * los bordes son de dos meses (sus días del otro mes se pintan apagados), así
 * que una semana partida sale en los dos meses.
 */
export function lunesDelMes(mes: string): string[] {
  const ultimo = shiftIso(`${sumarMeses(mes, 1)}-01`, -1);
  return enumerateWeekStarts(parseDate(`${mes}-01`), parseDate(ultimo)).map(formatDate);
}

/**
 * LA TEMPORADA CRECE AL NAVEGAR (23-oct-2026, «la periodización ya no es
 * algo cerrado»): el fin del plan que hace falta para VER ENTERO ese mes —el
 * domingo de su última semana— si el plan acaba antes; `null` si ya lo cubre.
 * Solo alarga: un mes anterior al fin no acorta nada.
 */
export function finParaVerElMes(fin: string, mes: string): string | null {
  const lunes = lunesDelMes(mes);
  const domingo = shiftIso(lunes[lunes.length - 1]!, 6);
  return domingo > fin ? domingo : null;
}

/**
 * El mes al que salta el calendario al tocar una semana en el mapa: el que se
 * ve, si ya la tiene (una semana partida está en los dos: no se salta por
 * nada); si no, el de su lunes —el mismo mes bajo el que la pone la cabecera
 * del mapa—.
 */
export function mesParaLaSemana(lunes: string, mesVisible: string | null): string {
  return mesVisible && lunesDelMes(mesVisible).includes(lunes) ? mesVisible : mesDe(lunes);
}

/**
 * CON QUÉ SE ABRE el mes debajo del mapa: la semana resaltada y el mes que se
 * ve. `semana` es la pedida ya comprobada (del plan) o nada; `mes`, el de la
 * URL (`?mes=`), que manda si es válido. Sin mes pedido, el de la semana — y
 * si esa semana es la de hoy, el mes de HOY (el 1-oct cae en la semana del
 * 28-sep: se abre octubre, como en TP). Con un mes pedido y ninguna semana,
 * no se resalta ninguna.
 */
export function aperturaDelMes(args: {
  plan: { inicio: string; fin: string };
  hoy: string;
  semana?: string | null;
  mes?: string | null;
}): { semana: string | null; mes: string } {
  const mes = esMes(args.mes) ? args.mes : null;
  const semana = args.semana ?? (mes ? null : semanaAbiertaPorDefecto(args.plan, args.hoy));
  if (mes) return { semana, mes };
  if (!semana) return { semana, mes: mesDe(args.hoy) };
  return { semana, mes: semana === lunesDe(args.hoy) ? mesDe(args.hoy) : mesDe(semana) };
}

const MESES_LARGOS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

/** «Octubre 2026». */
export function etiquetaDelMes(mes: string): string {
  return `${MESES_LARGOS[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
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
 * `semanasMinimas` (un año) desde el inicio. `alcance`: lunes que también
 * tienen que salir (las semanas de las temporadas vecinas, que la tabla pinta
 * seguidas en solo lectura), sin bloque.
 */
export function semanasDeLaTemporada(args: {
  semanasDelPlan: ReadonlyArray<{ lunes: string; bloque: number }>;
  inicioDelPlan: string;
  carreras: ReadonlyArray<CarreraParaTemporada>;
  semanasMinimas?: number;
  alcance?: ReadonlyArray<string>;
}): SemanaDeTemporada[] {
  const { semanasDelPlan, inicioDelPlan, carreras, semanasMinimas = SEMANAS_DE_UNA_TEMPORADA, alcance = [] } = args;
  let desde = lunesDe(inicioDelPlan);
  const finPlan = semanasDelPlan.length > 0 ? semanasDelPlan[semanasDelPlan.length - 1]!.lunes : desde;
  let hasta = finPlan;
  for (const l of alcance) {
    const x = lunesDe(l);
    if (x < desde) desde = x;
    if (x > hasta) hasta = x;
  }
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
