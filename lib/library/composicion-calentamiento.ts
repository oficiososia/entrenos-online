/**
 * COMPONER UN CALENTAMIENTO DE VARIAS PARTES — las cuentas, en puro.
 *
 * Su encargo, literal: *«poder añadir un calentamiento de 10 min Z1, luego
 * técnica por ejemplo, y luego activaciones —como natación, por ejemplo— que
 * pueda tener varias cosas, y que luego esto sea compatible con los relojes»*.
 *
 * ── EL DIAGNÓSTICO: LA COMPOSICIÓN YA EXISTE, EL CAMINO NO ──────────────────
 * Una pieza es un conjunto ORDENADO de partes (`session_segments.position`) y
 * cada parte lleva su papel (`swim_role`). Eso está sembrado y se usa: 51 de
 * las 99 piezas del catálogo tienen dos partes o más, y alguna llega a cinco.
 * Lo que faltaba era el camino desde el bloque, que ofrecía un desplegable de
 * UN valor con una pieza terminada — y por eso **350 de los 432 bloques con
 * calentamiento (el 81%) reciben una pieza de UNA sola parte**.
 *
 * Este módulo NO inventa un modelo nuevo. Son las cuentas que el panel de
 * composición necesita decir en voz alta, y ninguna es mía:
 *
 *  · cuántas partes le tocan a un calentamiento de este tamaño
 *    (`seriesDeCalentamiento`, calibrada sobre 74 calentamientos suyos);
 *  · si el total que se enseña ES el total o le falta media medida;
 *  · qué sobrevive al aplanarlo para el reloj.
 *
 * ── LA RAYA QUE NO SE CRUZA ─────────────────────────────────────────────────
 * **Cada parte es su texto más su medida. Nunca un árbol parseado.** Es la
 * misma raya que dibujó la importación de TrainingPeaks, y la que hace que
 * encadenar partes NO rompa el escalado por nivel: si un segmento referenciara
 * un `workout` con su `structure`, `resolveScaledWarmupSegments` se rendiría
 * entero. Encadenar añade FILAS, no ÁRBOLES.
 *
 * PURO (sin IO, sin React): lo usan el panel de composición en cliente y sus
 * tests. Nada de aquí toca la base.
 */

import { seriesDeCalentamiento } from "@/lib/ai/swim/warmup-series";
import {
  SWIM_ROLE_LABELS,
  type SwimRole,
} from "@/lib/library/piece-series-order";
import type { WarmupMeasureUnit } from "@/lib/library/warmup-doctrine";

/* -------------------------------------------------------------------------- */
/* Una parte                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * UNA PARTE del calentamiento: su texto, su medida y su papel. Es exactamente
 * una fila de `session_segments` vista desde el panel — ni un campo más.
 */
export interface ParteDeCalentamiento {
  /** `custom_description`. Lo que él escribió, tal cual. */
  texto: string;
  /**
   * `volume_meters` (natación) o `duration_seconds` (bici y carrera), según la
   * unidad de la disciplina. `null` = **sin medida**, que no es lo mismo que
   * cero: ver `estadoDeLaMedida`.
   */
  medida: number | null;
  /** `swim_role`. `null` = sin papel puesto — el 42,5% de las series de hoy. */
  papel: SwimRole | null;
}

/* -------------------------------------------------------------------------- */
/* ¿El total es el total?                                                      */
/* -------------------------------------------------------------------------- */

export type EstadoDeLaMedida =
  /** No hay ninguna parte. */
  | "vacia"
  /** Todas las partes están medidas: el total es el total. */
  | "sanas"
  /** Unas sí y otras no. **Éste es el hueco que abre encadenar.** */
  | "parcial"
  /** Ninguna parte tiene medida. */
  | "ninguna";

export interface MedidaDeLaComposicion {
  estado: EstadoDeLaMedida;
  /** Suma de lo que SÍ está medido. Nunca se sirve como si fuera el total. */
  medido: number;
  /** Posiciones (1-based) de las partes sin medida, para poder nombrarlas. */
  sinMedir: number[];
  /** Cuántas partes hay en total. */
  partes: number;
}

/**
 * ¿El total que se está enseñando es el total?
 *
 * ── EL HUECO QUE ESTO CIERRA, Y POR QUÉ LO ABRE JUSTO ESTE CAMBIO ───────────
 * Hoy hay DOS reglas de la medida y **no casan**:
 *
 *  · el panel del bloque avisa solo si **todas** las partes están sin medir
 *    (`every(amount == null)`);
 *  · el escalado por nivel se rinde en cuanto falta **una**
 *    (`any(amount == null || !(amount > 0))`).
 *
 * Una pieza con MEDIA MEDIDA no dispara aviso **y** no escala: el panel sirve
 * el total de lo medido como si fuera el total. Medido el 2026-08-24: hoy no
 * pasa, y por una razón estructural — **las 13 piezas sin medida son todas de
 * UNA sola parte**, y con una parte las dos reglas coinciden. **Encadenar es
 * exactamente lo que lo abre**, así que se cierra antes de abrirlo.
 *
 * Un cero también cuenta como sin medida: es la misma condición que hace
 * rendirse al escalado (`!(amount > 0)`), y un cero en la columna no es una
 * parte que mida cero, es una parte que nadie midió.
 */
export function estadoDeLaMedida(
  partes: readonly ParteDeCalentamiento[],
): MedidaDeLaComposicion {
  if (partes.length === 0) {
    return { estado: "vacia", medido: 0, sinMedir: [], partes: 0 };
  }
  const sinMedir: number[] = [];
  let medido = 0;
  partes.forEach((p, i) => {
    if (p.medida == null || !(p.medida > 0)) sinMedir.push(i + 1);
    else medido += p.medida;
  });
  const estado: EstadoDeLaMedida =
    sinMedir.length === 0
      ? "sanas"
      : sinMedir.length === partes.length
        ? "ninguna"
        : "parcial";
  return { estado, medido, sinMedir, partes: partes.length };
}

/**
 * La frase del total, con el hueco DICHO en vez de callado.
 *
 * `formatear` la pone en la unidad de la disciplina (metros o tiempo): este
 * módulo no sabe formatear y no debe — hay una sola función de formato en la
 * app y duplicarla aquí sería la enésima copia.
 */
export function frasesDelTotal(
  medida: MedidaDeLaComposicion,
  formatear: (n: number) => string,
): string {
  if (medida.estado === "vacia") return "Sin partes";
  if (medida.estado === "ninguna") {
    return medida.partes === 1
      ? "Sin medida"
      : `${medida.partes} partes, ninguna medida`;
  }
  if (medida.estado === "parcial") {
    const n = medida.sinMedir.length;
    return `${formatear(medida.medido)} + ${n} ${n === 1 ? "parte" : "partes"} sin medir`;
  }
  return formatear(medida.medido);
}

/* -------------------------------------------------------------------------- */
/* Cuántas partes le tocan                                                     */
/* -------------------------------------------------------------------------- */

export interface PartesQueTocan {
  /** El número central que da su corpus para ese tamaño. */
  objetivo: number;
  /** Techo del rango. Su reparto está genuinamente repartido; ver abajo. */
  maximo: number;
  /** Cuántas lleva ahora mismo la composición. */
  llevas: number;
}

/**
 * Cuántas partes le tocan a un calentamiento de este tamaño.
 *
 * **ES UN DATO, NO UN VETO.** Su reparto está genuinamente repartido —en su
 * banda de 1.300-2.100 m escribió 13 calentamientos de 2 partes, 11 de 3 y 6 de
 * 4—, así que dar un número exacto sería precisión falsa. Si lleva cuatro, se
 * queda con cuatro.
 *
 * **SOLO EN NATACIÓN, y esto no es una limitación: es honestidad.** La ley es
 * `clamp(round(metros/675), 2, 5)` y está calibrada en METROS sobre 74
 * calentamientos suyos de nado. En bici y carrera la medida son SEGUNDOS, y
 * dividir segundos entre 675 no da un número de partes: da un número
 * inventado. Devuelve `null` y el panel no dice la frase — un hueco es mejor
 * que una cifra que no se sostiene.
 */
export function partesQueTocan(
  total: number | null,
  measure: WarmupMeasureUnit,
  llevas: number,
): PartesQueTocan | null {
  if (measure !== "meters") return null;
  if (total == null || !(total > 0)) return null;
  const { objetivo, maximo } = seriesDeCalentamiento(total);
  return { objetivo, maximo, llevas };
}

/** La frase, en su idioma. `null` cuando no hay ley que aplicar. */
export function fraseDePartesQueTocan(p: PartesQueTocan | null): string | null {
  if (!p) return null;
  const cuantas =
    p.objetivo === p.maximo ? `${p.objetivo}` : `${p.objetivo} o ${p.maximo}`;
  return `A este tamaño le tocan ${cuantas} ${p.objetivo === 1 && p.maximo === 1 ? "parte" : "partes"}; llevas ${p.llevas}.`;
}

/* -------------------------------------------------------------------------- */
/* El camino al reloj                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Papeles que SÍ tienen un estado equivalente en los formatos por los que se
 * publica. Acotado a los dos por los que publica esta app —el mini-lenguaje de
 * intervals.icu y el `.zwo`—, no es una afirmación sobre todo el mercado.
 *
 * FIT recogió cuatro valores de intensidad (`active`, `rest`, `warmup`,
 * `cooldown`) y los perfiles actuales añaden alguno más (`recovery`,
 * `interval`, `other`), pero **ninguno es «técnica» ni «activación»**.
 */
const PAPELES_QUE_VIAJAN: ReadonlySet<SwimRole> = new Set<SwimRole>([
  "warmup",
  "cooldown",
]);

export interface ResumenDelReloj {
  /** Cuántos pasos verá el reloj: uno por parte. */
  pasos: number;
  /**
   * Papeles puestos que NO tienen equivalente en ningún formato, con su
   * etiqueta en su idioma. Lo que se pierde al aplanar.
   */
  papelesQueSePierden: string[];
  /**
   * Partes cuyo texto lleva repeticiones dentro de repeticiones (`2X 6x25`,
   * `3x(100 + 6x25)`). El mini-lenguaje **no las admite**: hay que desdoblarlas
   * duplicando. Posiciones 1-based.
   */
  conRepeticionesAnidadas: number[];
}

/**
 * Repeticiones dentro de repeticiones, LEÍDAS DE SU TEXTO — no parseadas.
 *
 * OJO a la distinción, que es la raya de este módulo: esto **mira el texto** en
 * busca de una forma (`2X 6x25`, `3x(100…`), no construye un árbol de pasos ni
 * lo guarda en ninguna parte. Sirve solo para decir en pantalla que esa parte
 * hay que desdoblarla al exportar.
 */
export function llevaRepeticionesAnidadas(texto: string): boolean {
  const t = texto.trim();
  if (t.length === 0) return false;
  // `N x ( …` — el paréntesis ya es el anidamiento explícito que él escribe.
  if (/\d+\s*[xX]\s*\(/.test(t)) return true;
  // `N X  M x …` — dos multiplicadores seguidos sin paréntesis (su `2X 6x25`).
  // Se exige separación para no cazar un `4x100` suelto.
  return /\d+\s*[xX]\s+\d+\s*[xX]\s*\d/.test(t);
}

/**
 * Qué va a ver el reloj. **Se dice mientras compone, no en un diálogo el día de
 * exportar**: para entonces la decisión ya está tomada.
 *
 * Lo que se pierde: los papeles (ningún formato los tiene), dónde empieza la
 * parte de verdad (en `.zwo` la etiqueta `<Warmup>` es posicional y solo para
 * rampas) y las repeticiones anidadas.
 *
 * Lo que se salva: **su texto entero, siempre** — la descripción viaja haya
 * `.zwo` o no—, la estructura por distancia, y los papeles si van escritos
 * dentro del texto (`Técnica: 2x100/15"`), que el atleta lee en el reloj aunque
 * el formato no los entienda.
 */
export function resumenDelReloj(
  partes: readonly ParteDeCalentamiento[],
): ResumenDelReloj {
  const papeles = new Set<string>();
  const conRepeticionesAnidadas: number[] = [];
  partes.forEach((p, i) => {
    if (p.papel && !PAPELES_QUE_VIAJAN.has(p.papel)) {
      papeles.add(SWIM_ROLE_LABELS[p.papel]);
    }
    if (llevaRepeticionesAnidadas(p.texto)) conRepeticionesAnidadas.push(i + 1);
  });
  return {
    pasos: partes.length,
    papelesQueSePierden: [...papeles],
    conRepeticionesAnidadas,
  };
}
