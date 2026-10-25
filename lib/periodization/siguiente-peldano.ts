/**
 * siguiente-peldano.ts — EL CRITERIO ÚNICO de qué entreno toca la semana
 * siguiente de una sesión. Lo usan los cuatro que progresan:
 *
 *   · la progresión por orden (`peldanoDeLaSemana`, progresion-por-orden.ts):
 *     «Duplicar y progresar», el «＋» del sugeridor y «Poner la semana»;
 *   · su punto de partida en «Poner la semana» y el «＋»
 *     (`peldanoDePartida`, celda-a-su-nivel.ts);
 *   · el motor de Completar/Rellenar (`peldanoDelMotor`,
 *     assign-catalog-workouts.ts), que hasta el 23-oct-2026 subía por dureza
 *     (select-rung-by-hardness.ts y select-rung-by-semantics.ts, retirados);
 *   · «Pide un entreno», que GENERA el siguiente con su palanca cuando no hay
 *     peldaño suyo (`elegirSalto` y `PASO_DE_VOLUMEN`,
 *     lib/library/pedido/escalera-del-bloque.ts).
 *
 * ── SUS DECISIONES (encuesta del 22-oct y respuestas del 23-oct-2026,
 * docs/investigacion/progresion-historico-vs-app.md §6.4-§6.5) ──────────────
 *  · Lo que sube es el VOLUMEN EN ZONA (`workouts.zone_amount`, en su
 *    `measure_unit`). El siguiente sale de SUS peldaños: el que sube lo más
 *    cerca de +25 % (`PASO_DE_VOLUMEN.objetivo`), sin pasar del techo (+50 %).
 *  · Sus escaleras de DENSIDAD (mismo volumen, más dureza) se recorren igual:
 *    si ningún peldaño sube el volumen, el siguiente es el de menos dureza por
 *    encima de la actual. «Volumen y densidad, las dos».
 *  · Nunca se aprieta el descanso por fuera de sus peldaños: la densidad solo
 *    existe si ÉL la escribió en la escalera.
 *  · El punto de partida depende del mesociclo (`PARTIDA_POR_FASE`) y de la
 *    semana (en descarga, `peldanoEnDescarga`). El motor no reinicia el
 *    cursor entre bloques; la fase lo mete en su ventana (`VENTANA_POR_FASE`).
 *  · Las celdas de ROTACIÓN (volumen clavado, formas que rotan:
 *    `progression_semantics.direccion = rotacion`) rotan por su orden.
 *
 * ── QUÉ SE RECORRE SOLO: `cuentaParaProgresar` (aquí, la ÚNICA definición) ─
 * Sus peldaños (`esDelEntrenador`, version-lineage.ts) y —su decisión del
 * 25-oct-2026, encuesta: «también por los derivados»— en N1–N9 las derivadas
 * de máquina de SU escalera de N10: `machine_generated` con la semilla
 * (`parent_workout_id`, que escribe la cadena de los diez niveles,
 * generar-diez-niveles.ts) en un peldaño SUYO de N10 de la misma celda
 * (`DERIVADOS_PARA_PROGRESAR`). Los de máquina sueltos, sin semilla suya,
 * siguen entrando solo si él los elige. N10 no cambia: solo lo suyo. Si no
 * queda ninguno que suba, la sesión se queda (`eje: "ninguno"`) y quien llama
 * lo dice; nunca se inventa uno aquí. La propiedad (la etiqueta «máquina», el
 * tope de diez, los recuentos) sigue siendo `esDelEntrenador`: esto solo dice
 * por dónde puede avanzar la progresión.
 *
 * Todos los números son PARÁMETROS de doctrina (los calibra él). PURO: sin BD.
 */

import { asWorkoutSource, esDelEntrenador } from "@/lib/library/version-lineage";
import type { PlanPhase } from "./discipline-volume";
import type { ProgressionSemantics } from "./progression-semantics";
import { ordenarEscalera, type PeldanoEnOrden } from "./progresion-por-orden";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/** Lo que mide un paso de volumen en zona (fracciones de la semana anterior). */
export interface PasoDeVolumen {
  /** El salto al que se apunta al elegir entre sus peldaños: +25 % del bloque (§1.3, P50). */
  objetivo: number;
  /** Por debajo de esto, el volumen es «el mismo» (±5 %, el umbral de la clasificación de §1.1). */
  igual: number;
  /**
   * Lo que puede BAJAR el volumen en un paso de densidad, si sube la dureza:
   * su consolidación (`7x600`→`6x700`, menos piezas y más largas) y sus
   * escaleras que aprietan bajando un poco el volumen (−20 %; en BD, el 14-22 %
   * de sus pasos bajan el volumen, §6.5).
   */
  consolidacion: number;
  /** El salto máximo de una semana a la siguiente: +50 % del bloque (§1.3, P75). */
  techo: number;
  /**
   * Lo que puede subir la DUREZA en un paso de volumen sin que deje de ser «el
   * mismo entreno con más volumen» (+0,15): un `3x9’` no salta a un `35’`
   * continuo solo porque sube el volumen. Pasado esto, solo si no hay otro.
   */
  saltoDeDureza: number;
  /** Al GENERAR (palancas de «Pide un entreno»): la primera palanca que llega a esto, cuadra (20 %). */
  cuadra: number;
}

/** ⚠️ PARÁMETROS DE DOCTRINA — los calibra él. */
export const PASO_DE_VOLUMEN: Readonly<PasoDeVolumen> = Object.freeze({
  objetivo: 0.25,
  igual: 0.05,
  consolidacion: 0.2,
  techo: 0.5,
  saltoDeDureza: 0.15,
  cuadra: 0.2,
});

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — DESDE DÓNDE EMPIEZA un mesociclo en su escalera
 * (su respuesta 3 del 23-oct): la fracción de sus peldaños, contada en
 * su orden. Base empieza abajo; específico, un tercio arriba; pico, a media
 * escalera. Valores iniciales míos: los calibra él.
 */
export const PARTIDA_POR_FASE: Readonly<Record<PlanPhase, number>> = Object.freeze({
  base: 0,
  build: 0.3,
  peak: 0.5,
  maintenance: 0.2,
  taper: 0.3,
  transition: 0,
});

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — HASTA DÓNDE llega el motor en cada fase (la
 * fracción más alta de la escalera ordenada que puede entregar). Es el
 * `ceilingByPhase` que tenía la rampa por dureza (D4.3): en base no se toca lo
 * más duro; lo más duro queda para el pico.
 */
export const VENTANA_POR_FASE: Readonly<Record<PlanPhase, number>> = Object.freeze({
  base: 0.6,
  build: 0.85,
  peak: 1,
  taper: 0.7,
  maintenance: 0.7,
  transition: 0.4,
});

const EPS = 1e-9;

/** De qué derivadas de máquina puede avanzar la progresión sola. */
export interface DerivadosParaProgresar {
  /** Niveles (`athlete_levels.n`, 1..10) en los que cuentan sus derivadas. */
  niveles: readonly number[];
  /** Niveles en los que tiene que estar SU semilla (`parent_workout_id`): su escalera. */
  nivelesDeLaSemilla: readonly number[];
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — su decisión del 25-oct-2026 («también por los
 * derivados»): en N1–N9 cuenta lo derivado de su escalera de N10. Vaciar
 * `niveles` vuelve a «solo SUS peldaños» (la regla del 15-oct).
 */
export const DERIVADOS_PARA_PROGRESAR: Readonly<DerivadosParaProgresar> = Object.freeze({
  niveles: Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9]),
  nivelesDeLaSemilla: Object.freeze([10]),
});

/**
 * ¿PUEDE RECORRERLO SOLA LA PROGRESIÓN? (ver la cabecera). Lo suyo siempre; una
 * derivada `machine_generated` en un nivel de `niveles`, solo con su `semilla`
 * (resuelta por `conSusSemillas`, progresion-por-orden.ts) SUYA, en otro nivel
 * y en uno de `nivelesDeLaSemilla`. Lo compuesto, `unknown`/NULL, una variación
 * del mismo nivel o una derivada de una semilla de máquina: no.
 */
export function cuentaParaProgresar(
  p: Pick<PeldanoEnOrden, "source" | "nivel" | "semilla">,
  o?: Partial<DerivadosParaProgresar>,
): boolean {
  if (esDelEntrenador(p.source)) return true;
  if (asWorkoutSource(p.source) !== "machine_generated") return false;
  const d = { ...DERIVADOS_PARA_PROGRESAR, ...(o ?? {}) };
  const s = p.semilla;
  return (
    p.nivel != null &&
    d.niveles.includes(p.nivel) &&
    s != null &&
    esDelEntrenador(s.source) &&
    s.nivel != null &&
    s.nivel !== p.nivel &&
    d.nivelesDeLaSemilla.includes(s.nivel)
  );
}

/* -------------------------------------------------------------------------- */
/* El peldaño medido                                                           */
/* -------------------------------------------------------------------------- */

/** Un peldaño con lo que el criterio necesita (lo trae el índice del catálogo). */
export interface PeldanoMedido extends PeldanoEnOrden {
  /** `workouts.zone_amount`: volumen en zona del peldaño, en `measureUnit`. */
  zoneAmount?: number | null;
  /** `workouts.measure_unit` («s» o «m»). */
  measureUnit?: string | null;
  /** `workouts.hardness` ∈ [0,1]: lo que cuesta a volumen constante (la densidad). */
  hardness?: number | null;
}

/** Por dónde subió. Vocabulario cerrado. */
export type EjeDelPaso = "volumen" | "densidad" | "rotacion" | "orden" | "ninguno";

export interface PasoElegido {
  workoutId: number;
  eje: EjeDelPaso;
  /** Lo que sube el volumen en zona respecto del de partida; `null` si no se puede medir. */
  subida: number | null;
}

function volumen(p: PeldanoMedido): number | null {
  const v = p.zoneAmount;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

function dureza(p: PeldanoMedido): number | null {
  const h = p.hardness;
  return typeof h === "number" && Number.isFinite(h) ? h : null;
}

/** ¿Se comparan en la misma unidad? (un nivel con metros y segundos no se mezcla). */
function mismaUnidad(a: PeldanoMedido, b: PeldanoMedido): boolean {
  return (a.measureUnit ?? null) === (b.measureUnit ?? null);
}

function paso(o?: Partial<PasoDeVolumen>): PasoDeVolumen {
  return { ...PASO_DE_VOLUMEN, ...(o ?? {}) };
}

/**
 * ¿Es una celda de ROTACIÓN? `direccion: rotacion` con el volumen clavado y
 * semántica fiable. Con volumen creciente sube por volumen aunque rote formas.
 */
export function esCeldaDeRotacion(s: ProgressionSemantics | null | undefined): boolean {
  return s != null && s.confianza !== "baja" && s.direccion === "rotacion" && s.volumenZona === "constante";
}

/* -------------------------------------------------------------------------- */
/* Semana de carga: el siguiente                                               */
/* -------------------------------------------------------------------------- */

/**
 * El peldaño que sigue a `desde` en una semana de carga (ver cabecera):
 * Su ORDEN da la dirección (solo los suyos POR DELANTE de `desde`); el volumen
 * y la dureza deciden cuánto se salta:
 *  1. VOLUMEN: de los medibles en la misma unidad, los que suben entre `igual`
 *     y `techo` sin cambiar mucho la dureza (de −0,05 a +`saltoDeDureza`);
 *     gana el más cerca de `objetivo` — «teniendo en cuenta la dureza».
 *  2. DENSIDAD: si no, los de volumen entre −`consolidacion` e `igual` con más
 *     dureza; gana el de menos dureza por encima de la actual (sus escaleras
 *     de descanso y de consolidación). Si tampoco, volumen aunque la dureza
 *     salte más.
 *  3. ORDEN: si la dureza no distingue (igual o sin medir) entre los de esa
 *     banda de volumen, el siguiente suyo en su orden; y sin medida en
 *     `desde`, el siguiente suyo (`orden`).
 *  4. Nada: se queda (`ninguno`).
 * Con `rotacion`, el siguiente suyo en su orden, dando la vuelta.
 * Desempate: el más cercano en su orden.
 */
export function siguientePeldano(args: {
  escalera: readonly PeldanoMedido[];
  desde: number;
  rotacion?: boolean;
  paso?: Partial<PasoDeVolumen>;
  derivados?: Partial<DerivadosParaProgresar>;
}): PasoElegido {
  const p = paso(args.paso);
  const escalera = ordenarEscalera(args.escalera);
  const i0 = escalera.findIndex((x) => x.workoutId === args.desde);
  const quieto: PasoElegido = { workoutId: args.desde, eje: "ninguno", subida: null };
  if (i0 < 0) return quieto;
  const d = escalera[i0]!;
  const suyos = escalera
    .map((x, i) => ({ x, i }))
    .filter(({ x, i }) => i !== i0 && cuentaParaProgresar(x, args.derivados));
  if (suyos.length === 0) return quieto;
  // Distancia en SU orden, dando la vuelta: primero los de delante, luego desde el principio.
  const cercania = (i: number) => (i > i0 ? i - i0 : escalera.length - i0 + i);

  if (args.rotacion) {
    const sig = [...suyos].sort((a, b) => cercania(a.i) - cercania(b.i))[0]!;
    return { workoutId: sig.x.workoutId, eje: "rotacion", subida: subidaEntre(d, sig.x) };
  }

  const v0 = volumen(d);
  if (v0 == null) {
    const delante = suyos.filter(({ i }) => i > i0).sort((a, b) => a.i - b.i)[0];
    return delante ? { workoutId: delante.x.workoutId, eje: "orden", subida: null } : quieto;
  }
  const h0 = dureza(d);
  const medidos = suyos
    .filter(({ x, i }) => i > i0 && volumen(x) != null && mismaUnidad(x, d))
    .map(({ x, i }) => ({ x, i, r: volumen(x)! / v0 - 1, h: dureza(x) }));

  const masCerca = <T extends { r: number; i: number }>(pool: readonly T[]): T =>
    [...pool].sort((a, b) => Math.abs(a.r - p.objetivo) - Math.abs(b.r - p.objetivo) || cercania(a.i) - cercania(b.i))[0]!;
  const suben = medidos.filter((c) => c.r > p.igual + EPS && c.r <= p.techo + EPS);
  const enBanda = (c: (typeof medidos)[number]) =>
    h0 == null || c.h == null || (c.h >= h0 - 0.05 - EPS && c.h <= h0 + p.saltoDeDureza + EPS);

  // 1. Volumen, sin cambiar de entreno por dureza.
  const comoElSuyo = suben.filter(enBanda);
  if (comoElSuyo.length > 0) {
    const mejor = masCerca(comoElSuyo);
    return { workoutId: mejor.x.workoutId, eje: "volumen", subida: mejor.r };
  }

  // 2. Densidad: mismo volumen (o algo menos, si consolida), más dureza.
  if (h0 != null) {
    const masDensos = medidos.filter(
      (c) => c.r >= -p.consolidacion - EPS && c.r <= p.igual + EPS && c.h != null && c.h > h0 + EPS,
    );
    if (masDensos.length > 0) {
      const mejor = [...masDensos].sort((a, b) => a.h! - b.h! || cercania(a.i) - cercania(b.i))[0]!;
      return { workoutId: mejor.x.workoutId, eje: "densidad", subida: mejor.r };
    }
  }

  // Volumen aunque cambie mucho la dureza, si no hay nada más.
  if (suben.length > 0) {
    const mejor = masCerca(suben);
    return { workoutId: mejor.x.workoutId, eje: "volumen", subida: mejor.r };
  }

  // 3. Dureza que no distingue (saturada en 1, o sin medir) en una escalera
  //    que ni sube el volumen: el siguiente suyo en su orden dentro de esa
  //    banda (su consolidación `6x8’`→`4x12’`→`3x17’` del bloque 21, todo a 1,0).
  const sinDistinguir = medidos
    .filter((c) => c.r >= -p.consolidacion - EPS && c.r <= p.igual + EPS && (h0 == null || c.h == null || Math.abs(c.h - h0) <= EPS))
    .sort((a, b) => a.i - b.i)[0];
  if (sinDistinguir) return { workoutId: sinDistinguir.x.workoutId, eje: "orden", subida: sinDistinguir.r };
  return { ...quieto, subida: 0 };
}

function subidaEntre(a: PeldanoMedido, b: PeldanoMedido): number | null {
  const va = volumen(a);
  const vb = volumen(b);
  return va != null && vb != null && mismaUnidad(a, b) ? vb / va - 1 : null;
}

/* -------------------------------------------------------------------------- */
/* Semana de descarga                                                          */
/* -------------------------------------------------------------------------- */

/**
 * El peldaño de una semana de DESCARGA desde `desde`: de sus peldaños con
 * MENOS volumen en zona, el más cerca de `desde × factor` (el factor de la
 * descarga de su ciclo, `factorDeDescarga`: la misma profundidad que las
 * horas); prefiere los que no suben la dureza. En su escalera de densidad
 * (todo al mismo volumen), un escalón de dureza por debajo. Sin volumen
 * medible, el suyo anterior en su orden. Sin nada por debajo, `desde`
 * (`ninguno`).
 */
export function peldanoEnDescarga(args: {
  escalera: readonly PeldanoMedido[];
  desde: number;
  factor: number;
  paso?: Partial<PasoDeVolumen>;
  derivados?: Partial<DerivadosParaProgresar>;
}): PasoElegido {
  const p = paso(args.paso);
  const escalera = ordenarEscalera(args.escalera);
  const i0 = escalera.findIndex((x) => x.workoutId === args.desde);
  const quieto: PasoElegido = { workoutId: args.desde, eje: "ninguno", subida: null };
  if (i0 < 0) return quieto;
  const d = escalera[i0]!;
  const suyos = escalera
    .map((x, i) => ({ x, i }))
    .filter(({ x, i }) => i !== i0 && cuentaParaProgresar(x, args.derivados));
  const v0 = volumen(d);
  if (v0 == null) {
    const detras = suyos.filter(({ i }) => i < i0).sort((a, b) => b.i - a.i)[0];
    return detras ? { workoutId: detras.x.workoutId, eje: "orden", subida: null } : quieto;
  }
  const h0 = dureza(d);
  const objetivo = Number.isFinite(args.factor) && args.factor > 0 ? args.factor : 1;
  const bajan = suyos
    .filter(({ x }) => volumen(x) != null && mismaUnidad(x, d))
    .map(({ x, i }) => ({ x, i, ratio: volumen(x)! / v0, h: dureza(x) }))
    .filter((c) => c.ratio < 1 - p.igual - EPS);
  if (bajan.length === 0) {
    // Su escalera de densidad (todo al mismo volumen): baja UN escalón de
    // dureza — el más duro por debajo del actual.
    const menosDensos = suyos
      .filter(({ x }) => volumen(x) != null && mismaUnidad(x, d) && Math.abs(volumen(x)! / v0 - 1) <= p.igual + EPS)
      .map(({ x, i }) => ({ x, i, h: dureza(x) }))
      .filter((c) => h0 != null && c.h != null && c.h < h0 - EPS);
    if (menosDensos.length === 0) return { ...quieto, subida: 0 };
    const uno = [...menosDensos].sort((a, b) => b.h! - a.h! || Math.abs(a.i - i0) - Math.abs(b.i - i0))[0]!;
    return { workoutId: uno.x.workoutId, eje: "densidad", subida: subidaEntre(d, uno.x) };
  }
  const noMasDuro = (c: (typeof bajan)[number]) => h0 == null || c.h == null || c.h <= h0 + 0.05;
  const pool = bajan.some(noMasDuro) ? bajan.filter(noMasDuro) : bajan;
  const mejor = [...pool].sort(
    (a, b) => Math.abs(a.ratio - objetivo) - Math.abs(b.ratio - objetivo) || Math.abs(a.i - i0) - Math.abs(b.i - i0),
  )[0]!;
  return { workoutId: mejor.x.workoutId, eje: "volumen", subida: mejor.ratio - 1 };
}

/* -------------------------------------------------------------------------- */
/* Desde dónde empieza y hasta dónde llega (la fase)                           */
/* -------------------------------------------------------------------------- */

/**
 * Sus peldaños, en SU orden: la partida y la ventana de la fase se cuentan en
 * su orden (es la dirección en la que él progresa; ordenarlos por volumen
 * dejaba la partida en un peldaño sin nada suyo por delante).
 */
function escalonados(escalera: readonly PeldanoMedido[], derivados?: Partial<DerivadosParaProgresar>): PeldanoMedido[] {
  return ordenarEscalera(escalera).filter((x) => cuentaParaProgresar(x, derivados));
}

function enLaFraccion(lista: readonly PeldanoMedido[], f: number): number {
  return Math.round(Math.min(1, Math.max(0, f)) * (lista.length - 1));
}

/**
 * Por dónde EMPIEZA una sesión al entrar en un mesociclo de fase `fase`
 * (`PARTIDA_POR_FASE`): el peldaño suyo a esa altura de su escalera, en su
 * orden. `null` si no tiene ninguno suyo. La semana de descarga baja desde aquí con `peldanoEnDescarga`.
 */
export function peldanoDePartida(args: {
  escalera: readonly PeldanoMedido[];
  fase: PlanPhase;
  partida?: Partial<Record<PlanPhase, number>>;
  derivados?: Partial<DerivadosParaProgresar>;
}): number | null {
  const lista = escalonados(args.escalera, args.derivados);
  if (lista.length === 0) return null;
  const f = args.partida?.[args.fase] ?? PARTIDA_POR_FASE[args.fase] ?? 0;
  return lista[enLaFraccion(lista, f)]!.workoutId;
}

/**
 * Mete `workoutId` en la ventana de la fase: no por debajo de su partida ni
 * por encima de su techo (`VENTANA_POR_FASE`), contados en su orden. Un
 * peldaño que no cuenta para progresar (`cuentaParaProgresar`) se deja como está.
 */
export function dentroDeLaFase(args: {
  escalera: readonly PeldanoMedido[];
  workoutId: number;
  fase: PlanPhase;
  partida?: Partial<Record<PlanPhase, number>>;
  ventana?: Partial<Record<PlanPhase, number>>;
  derivados?: Partial<DerivadosParaProgresar>;
}): number {
  const lista = escalonados(args.escalera, args.derivados);
  const i = lista.findIndex((x) => x.workoutId === args.workoutId);
  if (i < 0) return args.workoutId;
  const suelo = enLaFraccion(lista, args.partida?.[args.fase] ?? PARTIDA_POR_FASE[args.fase] ?? 0);
  const techo = Math.max(suelo, enLaFraccion(lista, args.ventana?.[args.fase] ?? VENTANA_POR_FASE[args.fase] ?? 1));
  return lista[Math.min(techo, Math.max(suelo, i))]!.workoutId;
}

/* -------------------------------------------------------------------------- */
/* El motor (Completar / Rellenar)                                             */
/* -------------------------------------------------------------------------- */

export interface PeldanoDelMotor {
  /** El que se entrega en esta sesión. */
  workoutId: number;
  /** El de la SEMANA en carga (el que guarda el cursor); en descarga, el cursor sin tocar. */
  cursor: number;
  eje: EjeDelPaso | "partida" | "descarga";
}

/**
 * El peldaño del motor para una sesión de una familia (su respuesta 5: volumen
 * en zona y dureza, SIN reiniciar el cursor entre bloques; la partida y la
 * ventana las pone la fase):
 *  · sin cursor (primera vez en el plan) → `peldanoDePartida` de la fase;
 *  · carga → `siguientePeldano` desde el cursor, dentro de la fase;
 *  · descarga → `peldanoEnDescarga` desde el cursor, que NO se mueve: tras la
 *    descarga se sigue desde la última carga;
 *  · la 2.ª sesión de la misma familia en la semana (`ocurrencia` 1, 2…) da
 *    otros tantos pasos más, para no repetir el mismo entreno.
 * `null` si la familia no tiene ningún peldaño que cuente (`cuentaParaProgresar`).
 */
export function peldanoDelMotor(args: {
  escalera: readonly PeldanoMedido[];
  cursor: number | null;
  descarga: boolean;
  fase: PlanPhase;
  factorDescarga: number;
  ocurrencia?: number;
  rotacion?: boolean;
  paso?: Partial<PasoDeVolumen>;
  derivados?: Partial<DerivadosParaProgresar>;
}): PeldanoDelMotor | null {
  const der = args.derivados;
  const lista = escalonados(args.escalera, der);
  if (lista.length === 0) return null;
  const enLaEscalera = args.cursor != null && lista.some((x) => x.workoutId === args.cursor);
  const partida = peldanoDePartida({ escalera: args.escalera, fase: args.fase, derivados: der })!;

  let semana: number;
  let eje: PeldanoDelMotor["eje"];
  if (!enLaEscalera) {
    semana = partida;
    eje = "partida";
  } else {
    const s = siguientePeldano({ escalera: args.escalera, desde: args.cursor!, rotacion: args.rotacion, paso: args.paso, derivados: der });
    semana = args.rotacion
      ? s.workoutId
      : dentroDeLaFase({ escalera: args.escalera, workoutId: s.workoutId, fase: args.fase, derivados: der });
    eje = s.eje;
  }

  let entregado = semana;
  let cursor = semana;
  if (args.descarga) {
    const desde = enLaEscalera ? args.cursor! : partida;
    entregado = peldanoEnDescarga({ escalera: args.escalera, desde, factor: args.factorDescarga, paso: args.paso, derivados: der })
      .workoutId;
    cursor = enLaEscalera ? args.cursor! : partida;
    eje = "descarga";
  }
  const extra = Math.max(0, Math.floor(args.ocurrencia ?? 0));
  for (let k = 0; k < extra; k++) {
    const s = siguientePeldano({ escalera: args.escalera, desde: entregado, rotacion: true, paso: args.paso, derivados: der });
    entregado = s.workoutId;
  }
  return { workoutId: entregado, cursor, eje };
}

/* -------------------------------------------------------------------------- */
/* Generar: cuál de las palancas cuadra                                        */
/* -------------------------------------------------------------------------- */

/**
 * Entre los saltos que dan las palancas de su deporte (en SU orden), el que
 * vale para generar el siguiente cuando no hay peldaño suyo («Pide un
 * entreno»): el primero que llega a `cuadra` sin pasar del `techo`; si ninguno
 * llega, el mayor por debajo del techo. `null` si ninguno sube o todos pasan.
 * Lo que no quepa por otras razones (techo de zona, presupuesto) lo filtra
 * quien llama antes.
 */
export function elegirSalto<T extends { salto: number }>(candidatos: readonly T[], o?: Partial<PasoDeVolumen>): T | null {
  const p = paso(o);
  const validos = candidatos.filter((c) => c.salto > EPS && c.salto <= p.techo + EPS);
  return (
    validos.find((c) => c.salto >= p.cuadra - EPS) ??
    validos.reduce<T | null>((a, b) => (a == null || b.salto > a.salto ? b : a), null)
  );
}
