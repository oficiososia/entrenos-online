/**
 * marco.ts — EL MARCO de una sesión pedida: calentamiento de su doctrina +
 * principal + vuelta a la calma, y el RESTO hasta la duración que pidió. Puro.
 *
 * Él escribe solo la principal y la duración aparte (su corpus: 19 bicis de
 * ~2 h con Z4, todas así). Lo demás lo pone el marco:
 *   · calentamiento: la banda de su doctrina por zona (`bandaPorZonaBiciCarrera`,
 *     `warmup-doctrine.ts`: Z3+ 10-20') × el factor de nivel, dentro de la banda;
 *     en el agua, la banda absoluta en metros (`SWIM_WARMUP_SCALING`);
 *   · vuelta a la calma: 10' Z1 en bici y carrera (la pieza de 310 niveles del
 *     catálogo); en el agua no se cuenta (no hay una medida suya);
 *   · PERO si el bloque trae sus piezas (`calentamientoMedido`, `vueltaMedida`),
 *     mandan ELLAS: la sesión puesta se compone, se copia, se publica y se
 *     cuenta con sus piezas reales (`componerElMarco`,
 *     lib/workouts/marco-compuesto.ts) y la doctrina de aquí es solo el
 *     RESPALDO de la pieza que falta — en UN sitio, éste;
 *   · el resto, por defecto en Z1-Z2 ANTES y DESPUÉS de la principal (su
 *     decisión del 16-oct): la mitad alarga el inicio, la otra mitad va antes
 *     de la vuelta. Si él dice otra zona («resto en Z2»), ésa.
 *
 * «Cabe» = calentamiento + principal + vuelta ≤ duración × 1,10: sus «2 h» van
 * de 1h48 a 2h12 (19 de 19). EN EL AGUA, en metros (17-oct, decisión del
 * entrenador): el total no pasa de lo pedido más que un grano de piscina
 * (`TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS` × 25 o 50 m), en vez del 10 %
 * —su `3x(6x50Z6 C/1’) R=200Z1` en 3.000 m daba 3.300 m—; y el resto se
 * redondea hacia abajo si al más cercano se pasaría de eso (`topeDelTotal`).
 * Todo número de aquí es parámetro.
 *
 * NÚMEROS REDONDOS (él, 16-oct: «19’ Z1-Z2» no; 20’ o 15’): en bici y carrera
 * cada pieza del marco —calentamiento, resto antes, resto después y vuelta—
 * es múltiplo de `GRANO_DEL_MARCO_S` (5’, y nunca menos de 5’ si la hay). El
 * resto se redondea ENTERO al grano más cercano a lo que falta y se parte en
 * dos trozos del grano: el total queda lo más cerca posible de lo pedido, y
 * puede pasarse o quedarse a unos minutos (la principal no es redonda). Por
 * eso `Marco.total` es la SUMA REAL y es lo que se enseña, nunca lo pedido.
 * En el agua el grano es 100 m (ya lo era): calentamiento y resto salen
 * múltiplos de 100, que lo son de 25 y de 50, así que con piscina de 50 ya
 * van de 50 en 50 (lo comprueba un test con `pasoDePiscina`, grano.ts).
 *
 * LA TÉCNICA EN EL CALENTAMIENTO (18-oct, decisión del entrenador; orden,
 * forma, fase y variación del 19-oct): en el agua, con técnica que rige
 * (`pedido.tecnica`), el calentamiento se escribe suave → técnica →
 * activación, «1000 Z1 + 4x100 25 TEC PUÑOS-75 Z1 + 3x50 PIES TABLA + 4x50
 * PROG 1-4» (`calentamientoConTecnica`, tecnica-en-el-calentamiento.ts, en
 * `Marco.tecnica`; la zona de la principal es el TIPO de sesión que mantiene
 * su foco). MIDE LO MISMO: la técnica sale del suave, así que calentamiento,
 * resto, total y «cabe» no cambian. Sin técnica, como estaba.
 *
 * Quién lo llama: `buscar.ts`, `verificar.ts`, `relleno.ts` (y por él la
 * composición única del marco, lib/workouts/marco-compuesto.ts) y la pantalla
 * (`components/library/pide-un-entreno.tsx`).
 */

import {
  BIKE_RUN_WARMUP_SCALING,
  SWIM_WARMUP_SCALING,
  bandaPorZonaBiciCarrera,
  factorNivelCalentamiento,
} from "@/lib/library/warmup-doctrine";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { calentamientoConTecnica, type CalentamientoConTecnica, type TecnicaEnElPedido } from "./tecnica-en-el-calentamiento";

/** ⚠️ PARÁMETRO — sus «2 h» van de 1h48 a 2h12 (corpus, 19/19). */
export const TOLERANCIA_DE_DURACION = 0.1;

/** ⚠️ PARÁMETRO — la vuelta a la calma de bici y carrera: 10' Z1 (pieza del catálogo, 310 niveles). */
export const VUELTA_A_LA_CALMA_S = 600;

/** ⚠️ PARÁMETRO — qué parte del resto va ANTES de la principal (el resto, después). */
export const PARTE_DEL_RESTO_ANTES = 0.5;

/**
 * ⚠️ PARÁMETRO — el grano de las piezas del marco en bici y carrera: 5’ (él,
 * 16-oct: «números redondos, múltiplos de 5»). Calentamiento, resto y vuelta
 * salen múltiplos de este grano.
 */
export const GRANO_DEL_MARCO_S = 300;

/** ⚠️ PARÁMETRO — el grano en el agua: 100 m. */
export const GRANO_DEL_MARCO_M = 100;

/**
 * ⚠️ PARÁMETRO — A CALIBRAR POR EL ENTRENADOR. En el agua el total se mide en
 * metros: no pasa de lo pedido más que este número de largos de SU piscina
 * (1 largo: 25 m en piscina de 25, 50 m en la de 50). Sustituye al 10 % de
 * bici y carrera (`TOLERANCIA_DE_DURACION`), que en 3.000 m dejaba pasar 300.
 */
export const TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS = 1;

/** La piscina si no se dice ninguna. */
const PISCINA_POR_DEFECTO_M = 25;

/**
 * Lo más que puede sumar la sesión para lo pedido: en bici y carrera,
 * pedido × (1 + `TOLERANCIA_DE_DURACION`); en el agua, pedido + un grano de
 * piscina (`TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS`). Una cuenta para el
 * marco, «no cabe» y el prompt (`lib/ai/pedido-de-entreno.ts`).
 */
export function topeDelTotal(disciplina: DisciplineCode, pedido: number, piscina?: 25 | 50 | null): number {
  if (disciplina === "natacion") return pedido + TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS * (piscina ?? PISCINA_POR_DEFECTO_M);
  return pedido * (1 + TOLERANCIA_DE_DURACION);
}

/** La zona del resto si él no dice otra. */
export const ZONA_DEL_RESTO_POR_DEFECTO = "Z1-Z2";

export interface Marco {
  /** Segundos (bici y carrera) o metros (nado) del calentamiento. */
  calentamiento: number;
  vuelta: number;
  principal: number;
  /** Lo que falta hasta lo pedido (0 si no falta nada). */
  resto: number;
  restoAntes: number;
  restoDespues: number;
  zonaDelResto: string;
  /** Lo pedido. */
  pedido: number;
  /**
   * La SUMA REAL: calentamiento + principal + vuelta + resto. Con las piezas
   * redondas puede diferir de lo pedido en unos minutos; es lo que se enseña.
   */
  total: number;
  unidad: "s" | "m";
  /** calentamiento + principal + vuelta ≤ `topeDelTotal` (el 10 %, o un largo en el agua). */
  cabe: boolean;
  /**
   * En el agua con técnica que rige: el calentamiento repartido en progresivo
   * + técnica (mide `calentamiento`, ni un metro más). `null`/ausente = «N progresivo».
   */
  tecnica?: CalentamientoConTecnica | null;
}

/** Calentamiento de su doctrina, en segundos (bici, carrera) o metros (nado). */
export function calentamientoDeDoctrina(disciplina: DisciplineCode, zona: string, nivel: number): number {
  const f = factorNivelCalentamiento(nivel);
  if (disciplina === "natacion") {
    const b = SWIM_WARMUP_SCALING.bandaAbsoluta!;
    return Math.round(Math.min(b.max, Math.max(b.min, b.objetivo * f)) / 100) * 100;
  }
  const banda = bandaPorZonaBiciCarrera(zona);
  if (!banda) return BIKE_RUN_WARMUP_SCALING.minAbsolute;
  const s = Math.min(banda.max, Math.max(banda.suelo ?? banda.min, banda.objetivo * f));
  return Math.max(GRANO_DEL_MARCO_S, redondo(s, "s"));
}

/** Al grano del marco más cercano: 5’ (bici, carrera) o 100 m (agua); nunca negativo. */
function redondo(v: number, unidad: "s" | "m"): number {
  const g = unidad === "s" ? GRANO_DEL_MARCO_S : GRANO_DEL_MARCO_M;
  return Math.max(0, Math.round(v / g) * g);
}

/**
 * El marco de una principal de `principal` (segundos, o metros en el agua)
 * para un pedido de `pedido` en la misma unidad.
 */
export function marcoDeLaSesion(args: {
  disciplina: DisciplineCode;
  zona: string;
  nivel: number;
  principal: number;
  pedido: number;
  zonaDelResto?: string | null;
  /** En el agua, la piscina (25 o 50 m) para la tolerancia del total; sin ella, 25. */
  piscina?: 25 | 50 | null;
  /** En el agua, la técnica que rige (`pedido.tecnica`): va dentro del calentamiento. */
  tecnica?: TecnicaEnElPedido | null;
  /**
   * Lo que MIDEN las piezas reales del bloque (en la unidad), si las tiene y
   * se miden (`componerElMarco`, lib/workouts/marco-compuesto.ts): mandan
   * sobre la doctrina. `null`/ausente = sin pieza que medir: la doctrina, el
   * RESPALDO —y éste es su único sitio—.
   */
  calentamientoMedido?: number | null;
  vueltaMedida?: number | null;
}): Marco {
  const unidad: "s" | "m" = args.disciplina === "natacion" ? "m" : "s";
  const calentamiento = args.calentamientoMedido ?? calentamientoDeDoctrina(args.disciplina, args.zona, args.nivel);
  const vuelta = args.vueltaMedida ?? (args.disciplina === "natacion" ? 0 : VUELTA_A_LA_CALMA_S);
  const ocupado = calentamiento + args.principal + vuelta;
  // El resto entero, al grano más cercano a lo que falta (el total queda lo
  // más cerca posible de lo pedido); partido en dos trozos del mismo grano.
  const tope = topeDelTotal(args.disciplina, args.pedido, args.piscina);
  let resto = redondo(Math.max(0, args.pedido - ocupado), unidad);
  // En el agua el total no pasa de lo pedido más que un largo: si el resto al
  // más cercano se pasa, un grano menos (bici y carrera, como estaban).
  if (unidad === "m" && resto > 0 && ocupado + resto > tope) resto = Math.max(0, resto - GRANO_DEL_MARCO_M);
  const restoAntes = redondo(resto * PARTE_DEL_RESTO_ANTES, unidad);
  return {
    calentamiento,
    vuelta,
    principal: args.principal,
    resto,
    restoAntes,
    restoDespues: resto - restoAntes,
    zonaDelResto: args.zonaDelResto ?? ZONA_DEL_RESTO_POR_DEFECTO,
    pedido: args.pedido,
    total: ocupado + resto,
    unidad,
    cabe: ocupado <= tope,
    tecnica:
      unidad === "m" ? calentamientoConTecnica({ calentamiento, tecnica: args.tecnica, piscina: args.piscina, zona: args.zona }) : null,
  };
}

function medida(v: number, unidad: "s" | "m"): string {
  if (unidad === "m") return `${v}`;
  const m = Math.round(v / 60);
  return m >= 60 && m % 60 === 0 ? `${m / 60}h` : `${m}’`;
}

/**
 * El RESTO en su notación: lo que va antes del calentamiento y lo que va
 * antes de la vuelta («28’ Z1-Z2»); `null` donde no hay. La misma línea en la
 * pantalla (`lineasDeLaSesion`) y en lo que se copia (`relleno.ts`).
 */
export function textoDelResto(marco: Marco): { antes: string | null; despues: string | null } {
  const linea = (v: number) => (v > 0 ? `${medida(v, marco.unidad)} ${marco.zonaDelResto}` : null);
  return { antes: linea(marco.restoAntes), despues: linea(marco.restoDespues) };
}

/**
 * La línea del calentamiento del marco («15’ progresivo»; en el agua con
 * técnica, la suya). La misma en la pantalla de «Pide un entreno» y en lo que
 * se copia de una sesión sin pieza de calentamiento (`componerElMarco`).
 */
export function lineaDelCalentamiento(marco: Marco): string {
  return marco.tecnica?.texto ?? `${medida(marco.calentamiento, marco.unidad)} progresivo`;
}

/** La línea de la vuelta a la calma del marco («10’ Z1»), o `null` si no lleva. */
export function lineaDeLaVuelta(marco: Marco): string | null {
  return marco.vuelta > 0 ? `${medida(marco.vuelta, marco.unidad)} Z1` : null;
}

/**
 * La sesión entera en TRES trozos: lo de antes de la principal (resto y
 * calentamiento), la línea de la principal (con el contexto) y lo de después
 * (resto y vuelta). Es lo que el cuadro editable parte y compara
 * (`sesion-editable.ts`): el marco calculado.
 */
export function partesDeLaSesion(
  marco: Marco,
  principal: string,
  contexto: string | null,
): { antes: string[]; principal: string; despues: string[] } {
  const resto = textoDelResto(marco);
  const antes: string[] = [];
  const despues: string[] = [];
  if (resto.antes) antes.push(resto.antes);
  antes.push(lineaDelCalentamiento(marco));
  if (resto.despues) despues.push(resto.despues);
  const vuelta = lineaDeLaVuelta(marco);
  if (vuelta) despues.push(vuelta);
  return { antes, principal: contexto ? `${principal} (${contexto})` : principal, despues };
}

/**
 * La sesión entera en su notación, una parte por línea: lo que se enseña al
 * desplegar una propuesta y lo que se copia. La principal va tal cual; el
 * contexto, aparte.
 */
export function lineasDeLaSesion(marco: Marco, principal: string, contexto: string | null): string[] {
  const p = partesDeLaSesion(marco, principal, contexto);
  return [...p.antes, p.principal, ...p.despues];
}
