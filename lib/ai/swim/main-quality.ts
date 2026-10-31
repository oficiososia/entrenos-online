/**
 * Lo que se le EXIGE a la serie principal de natación — bucle de mejora de
 * swim-pro, vuelta 1 (30-oct-2026, `docs/specs/swim-pro/referencias-y-rubrica.md`).
 * PURO: sin LLM, sin I/O; trabaja sobre los `Step` que da el parser
 * (`lib/workouts/parser.ts`), así que vale igual para la notación del
 * generador («3x(4x100Z4 r=15"+100Z1 ESP)R=20"») y para la suya de
 * TrainingPeaks («3x 4x100/15" Z4»).
 *
 * Quién lo llama:
 *  · `lib/ai/swim/main-patterns.ts` — solo ofrece las formas del catálogo que
 *    cumplen el mínimo estructural (y sus condiciones viajan en el patrón);
 *  · `lib/ai/swim-generator.ts` — comprueba la principal que no sale de una
 *    forma del catálogo (mínimo, zona y descanso) y el peso de la principal
 *    en la sesión, y reintenta con el motivo;
 *  · `lib/grupos/nado-en-su-notacion.ts` — tumba el nado de swim-pro de las
 *    Alternativas que no cumple el mínimo o la zona y el descanso, y el motivo
 *    vuelve al modelo en el reintento.
 *
 * Vuelta 2 (30-oct-2026): partir en rondas o repetir un par idéntico ya no
 * cuenta como anidado; y la SESIÓN alrededor de la principal — otros estilos
 * en la principal, el descanso escrito de trozos largos y rondas, el relleno
 * que se junta, el peso del calentamiento y el material — también vive aquí,
 * para `generateSwimSession`.
 *
 * Vuelta 3 (30-oct-2026): en Z6+, con descanso corto, como mucho 8
 * repeticiones seguidas (`MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO`, S08); y el
 * material con función (`materialConSentido`: fuera la tabla de la patada de
 * espalda, S05).
 *
 * Vuelta 4 (30-oct-2026): la zona que SUBE dentro de la serie cuenta como
 * progresión (se ve en la notación); en Z3-Z5 la progresión es obligatoria
 * (`ZONAS_CON_PROGRESION_OBLIGATORIA`); y la zona media de la principal, la
 * pedida ±1 (`motivoDeLaZonaMedia`).
 *
 * Por qué existe: en la vuelta 1 el juez a ciegas puso las principales
 * generadas por debajo de las suyas por PLANAS («N x D a una sola zona, todo
 * crol a nado») y el entrenador pidió expresamente el mínimo de 2 de las 4
 * condiciones de la rúbrica, con reintento y motivo.
 */

import type { Step } from "@/lib/workouts/structure";
import { restSecondsForRep } from "@/lib/ai/swim/session-validity";
import { continuousCapFor } from "@/lib/workouts/tope-continuo";

/* ========================================================================== */
/* Mínimo estructural (2 de 4)                                                 */
/* ========================================================================== */

/** Las cuatro condiciones estructurales de la rúbrica (§«Mínimo estructural de la principal»). */
export type CondicionEstructural = "progresion" | "alternancia" | "anidado" | "cambio_de_distancia";

export const CONDICIONES_ESTRUCTURALES: readonly CondicionEstructural[] = [
  "progresion",
  "alternancia",
  "anidado",
  "cambio_de_distancia",
];

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — cuántas de las cuatro condiciones tiene que
 * cumplir la principal. Procedencia: rúbrica del juez
 * (`docs/specs/swim-pro/referencias-y-rubrica.md`) y petición EXPRESA del
 * entrenador en la vuelta 1 del bucle (30-oct-2026).
 */
export const MINIMO_DE_CONDICIONES = 2;

/** Cómo se dice cada condición en el motivo que se le devuelve al modelo. */
const NOMBRE_DE_LA_CONDICION: Record<CondicionEstructural, string> = {
  progresion: "progresión o build (PROG, descendente, negativo)",
  alternancia: "alternancia de estilo, material o modo",
  anidado: "bloque anidado N x (A + B)",
  cambio_de_distancia: "cambio de distancia entre repeticiones (escalera o pirámide)",
};

interface Hoja {
  step: Step;
  /** ¿Vive dentro de un bloque anidado (repetición con ≥2 trozos o con otra repetición dentro)? */
  enAnidado: boolean;
}

/**
 * La firma de un trozo de trabajo para decidir si dos son EL MISMO: distancia,
 * zona, estilo, modo y material (el descanso no cuenta: «25Z1 r=10" + 25Z1
 * r=15"» son el mismo trozo). Una repetición, por su número y sus hijos.
 */
function firmaDelTrabajo(s: Step): string {
  if (s.type === "repeat") return `${s.reps ?? 1}x(${(s.children ?? []).filter(esTrabajo).map(firmaDelTrabajo).join("+")})`;
  return `${s.distance_m ?? s.duration_s ?? ""}|${s.target?.zone ?? ""}|${modoDelTrozo(s)}|${s.target?.modifier ?? ""}`;
}

function esTrabajo(s: Step): boolean {
  return s.type === "interval" || s.type === "repeat";
}

/**
 * ¿Es este `repeat` un bloque anidado DE VERDAD: N≥2 repeticiones de (A + B…)
 * con A y B DISTINTOS (en distancia, zona, estilo, modo o material)?
 *
 * Vuelta 2 del bucle (30-oct-2026, backlog P0 del juez): partir en rondas NO
 * es anidar — «3x(3x200Z3)» son 9x200 iguales (S04) — y un par de trozos
 * idénticos tampoco — «4x(25Z2 + 25Z2)» son 8x25 (S10), «3x(25Z1 r=10" + 25Z1
 * r=15")» son 6x25 (S03). Antes contaban las dos cosas.
 */
function esAnidado(step: Step): boolean {
  if (step.type !== "repeat" || !step.children || (step.reps ?? 1) < 2) return false;
  return new Set(step.children.filter(esTrabajo).map(firmaDelTrabajo)).size >= 2;
}

function hojasDe(steps: readonly Step[], enAnidado = false, out: Hoja[] = []): Hoja[] {
  for (const s of steps) {
    if (s.type === "repeat" && s.children) hojasDe(s.children, enAnidado || esAnidado(s), out);
    else if (s.type === "interval") out.push({ step: s, enAnidado });
  }
  return out;
}

/** Estilo · modo · material de un trozo (lo que no dice es crol a nado sin material). */
function modoDelTrozo(s: Step): string {
  const eq = [...(s.equipment ?? [])].sort().join(",");
  return `${s.stroke ?? "crol"}|${s.mode ?? "nado"}|${eq}`;
}

/**
 * Las condiciones estructurales que cumple un bloque principal en `zona`.
 *
 * - progresión: algún trozo en la zona lleva el modificador PROG (su «25prog
 *   Z6», «PROG 1-3»), o la forma la DECLARA (`progresionDeclarada`: el
 *   descendente por series, la pirámide que baja, el negativo de las pares;
 *   el parser no tiene notación para «cada serie más rápida»);
 * - alternancia: dentro del bloque hay trozos con distinto estilo, modo o
 *   material (impares BR PA / pares a nado, 4x100 + 100 ESP);
 * - anidado: el trabajo en la zona vive dentro de un N x (A + B) o N x (M x D);
 * - cambio de distancia: hay al menos dos distancias distintas EN LA ZONA
 *   (un 100Z4 + 50Z1 no es una escalera: el suave no cuenta).
 */
export function condicionesDeLaSerie(
  steps: readonly Step[],
  zona: string,
  opts: { progresionDeclarada?: boolean } = {},
): CondicionEstructural[] {
  const hojas = hojasDe(steps);
  const enZona = hojas.filter((h) => h.step.target?.zone === zona);
  const out: CondicionEstructural[] = [];
  if (
    opts.progresionDeclarada ||
    enZona.some((h) => h.step.target?.modifier === "PROG") ||
    conProgresionAutorregulada(steps) ||
    conZonaQueSube(steps, zona)
  ) {
    out.push("progresion");
  }
  if (new Set(hojas.map((h) => modoDelTrozo(h.step))).size > 1) out.push("alternancia");
  if (enZona.some((h) => h.enAnidado)) out.push("anidado");
  if (new Set(enZona.map((h) => h.step.distance_m).filter((d): d is number => typeof d === "number")).size > 1) {
    out.push("cambio_de_distancia");
  }
  return out;
}

/**
 * La zona de un paso de trabajo: la suya si es un trozo; si es una repetición,
 * la más alta de lo que lleva dentro. 0 si no tiene.
 */
function zonaDelPaso(s: Step): number {
  if (s.type === "interval") return numeroDeZona(s.target?.zone);
  if (s.type === "repeat") return Math.max(0, ...(s.children ?? []).map(zonaDelPaso));
  return 0;
}

/**
 * ¿La ZONA SUBE dentro de una secuencia del bloque (vuelta 4 del bucle,
 * 30-oct-2026, backlog P1 del juez: «zona que sube entre rondas,
 * 3x(100Z2-200Z2-300Z3)»)? En alguna secuencia de pasos de trabajo (la del
 * bloque o la de dentro de una repetición), los que van en `zona` o por
 * encima nunca bajan y el último acaba más alto que el primero: el pico de
 * la escalera, el 100 más rápido al final de cada bloque de CSS. Lo suave de
 * recuperación (por debajo de la zona) no cuenta: «50Z6 + 50Z1 + 100Z6» no
 * sube. Se VE en la notación, a diferencia de la progresión declarada. PURA.
 */
function conZonaQueSube(steps: readonly Step[], zona: string): boolean {
  const z = numeroDeZona(zona);
  if (z <= 0) return false;
  const sube = (ss: readonly Step[]): boolean => {
    const zonas = ss.filter(esTrabajo).map(zonaDelPaso).filter((n) => n >= z);
    if (zonas.length >= 2 && zonas.every((n, i) => i === 0 || n >= zonas[i - 1]!) && zonas[zonas.length - 1]! > zonas[0]!) return true;
    return ss.some((s) => s.type === "repeat" && sube(s.children ?? []));
  };
  return sube(steps);
}

/** ¿Hay un «prog 1-4» (la progresión repartida sobre las repeticiones, `Step.progression`) en el bloque? */
function conProgresionAutorregulada(steps: readonly Step[]): boolean {
  return steps.some((s) => s.type === "repeat" && (!!s.progression || conProgresionAutorregulada(s.children ?? [])));
}

/** ¿Cumple el mínimo? */
export function cumpleElMinimo(condiciones: readonly CondicionEstructural[]): boolean {
  return new Set(condiciones).size >= MINIMO_DE_CONDICIONES;
}

/**
 * El motivo CONCRETO para el reintento (null = cumple): qué tiene y qué le
 * falta, para que el modelo sepa qué cambiar y no lo repita.
 */
export function motivoDelMinimo(condiciones: readonly CondicionEstructural[], zona: string): string | null {
  if (cumpleElMinimo(condiciones)) return null;
  const tiene = CONDICIONES_ESTRUCTURALES.filter((c) => condiciones.includes(c));
  const faltan = CONDICIONES_ESTRUCTURALES.filter((c) => !condiciones.includes(c));
  return (
    `la principal en ${zona} es plana: cumple ${tiene.length} de las 4 condiciones` +
    `${tiene.length > 0 ? ` (${tiene.map((c) => NOMBRE_DE_LA_CONDICION[c]).join(", ")})` : ""}` +
    ` y tienen que ser al menos ${MINIMO_DE_CONDICIONES}; añade ${faltan.map((c) => NOMBRE_DE_LA_CONDICION[c]).join(" o ")}`
  );
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — zonas en las que el trabajo en la zona no puede
 * ser una sola repetición IDÉNTICA: lleva progresión (la condición 1) o, al
 * menos, cambio de distancia (la 4), además de las 2 de 4. Procedencia:
 * backlog P1 del juez de la vuelta 4 del bucle (30-oct-2026, S07: «los 100 Z4
 * son idénticos, sin descendente ni broken que lleve a un pico»).
 *
 * El juez pedía la progresión OBLIGATORIA en Z3 o más; NO se aplica tal cual:
 * medido en el catálogo, deja Z4-Z5 con 2-4 formas (fuera el roto, el mixto,
 * las palas y las pirámides, que cambian de distancia pero no «descienden») y
 * la rotación de formas entre sesiones (`avoidSignatures`) se queda sin
 * variedad. Lo que el juez señalaba —el mismo trozo en la misma zona una y
 * otra vez— sí se tumba. Se para en Z5: en Z6 o más cada trozo va al máximo
 * de la zona (velocidad: sus «6x50/30" Z6», «6x25/30" Z8») y no hay ritmo que
 * descender.
 */
export const ZONAS_CON_PROGRESION_OBLIGATORIA = { desde: 3, hasta: 5 } as const;

/** Motivo si en `zona` el trabajo de la principal es el mismo trozo repetido, sin progresión ni cambio de distancia (null = bien). PURA. */
export function motivoDeLaProgresion(condiciones: readonly CondicionEstructural[], zona: string): string | null {
  const n = numeroDeZona(zona);
  if (n < ZONAS_CON_PROGRESION_OBLIGATORIA.desde || n > ZONAS_CON_PROGRESION_OBLIGATORIA.hasta) return null;
  if (condiciones.includes("progresion") || condiciones.includes("cambio_de_distancia")) return null;
  return (
    `la principal en ${zona} no tiene pico ni progresión: en Z${ZONAS_CON_PROGRESION_OBLIGATORIA.desde}-Z${ZONAS_CON_PROGRESION_OBLIGATORIA.hasta} lleva al menos una marca ` +
    `(descendente, PROG, negativo, o la zona que sube al final de cada ronda: «3x(100${zona}+200${zona}+300Z${Math.min(8, n + 1)})»)`
  );
}

/* ========================================================================== */
/* Zona media de la principal (vuelta 4)                                       */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETRO — cuánto puede apartarse la zona MEDIA de la principal
 * (ponderada por metros, sin lo suave de recuperación —Z1-Z2— cuando la zona
 * pedida es Z3 o más) de la pedida. Procedencia: backlog P1 del juez de la
 * vuelta 4 del bucle (30-oct-2026, S05: «zona de la principal desalineada con
 * la pedida»; pedía «la pedida ±1»).
 */
export const ZONA_MEDIA_TOLERANCIA = 1;

/** Zona media (ponderada por metros) del trabajo de unos pasos; lo de zona ≤ `ignorarHasta` no cuenta. null si no hay metros con zona. PURA. */
export function zonaMediaPonderada(steps: readonly Step[], ignorarHasta = 0): number | null {
  let m = 0;
  let mz = 0;
  const visitar = (ss: readonly Step[], k: number) => {
    for (const s of ss) {
      if (s.type === "repeat" && s.children) visitar(s.children, k * (s.reps ?? 1));
      else if (s.type === "interval" && typeof s.distance_m === "number") {
        const z = numeroDeZona(s.target?.zone);
        if (z <= 0 || z <= ignorarHasta) continue;
        m += s.distance_m * k;
        mz += s.distance_m * k * z;
      }
    }
  };
  visitar(steps, 1);
  return m > 0 ? mz / m : null;
}

/** Motivo si la zona media del trabajo de la principal se aparta más de `ZONA_MEDIA_TOLERANCIA` de la pedida (null = bien). PURA. */
export function motivoDeLaZonaMedia(steps: readonly Step[], zona: string): string | null {
  const n = numeroDeZona(zona);
  if (n <= 0) return null;
  const media = zonaMediaPonderada(steps, n >= 3 ? 2 : 0);
  if (media == null || Math.abs(media - n) <= ZONA_MEDIA_TOLERANCIA + 1e-9) return null;
  return `la principal va de media en Z${media.toFixed(1).replace(".", ",")} y se pidió ${zona} (±${ZONA_MEDIA_TOLERANCIA}): el trabajo de la serie va en la zona pedida`;
}

/* ========================================================================== */
/* Peso de la principal en la sesión                                           */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETROS DE DOCTRINA — la principal ocupa de 1/3 a 2/3 del volumen de
 * la sesión. Procedencia: USMS («How to write a swimming workout», en
 * `docs/specs/swim-pro/referencias-y-rubrica.md`) y petición expresa del
 * entrenador en la vuelta 1.
 */
export const PESO_MINIMO_DE_LA_PRINCIPAL = 1 / 3;
export const PESO_MAXIMO_DE_LA_PRINCIPAL = 2 / 3;

/**
 * ⚠️ PARÁMETRO — en Z4 o más la DOSIS de la zona por nivel manda sobre el
 * peso (`mainVolumeForLevel` de `main-patterns.ts`: 1300 m de Z6 en un N5 son
 * inejecutables con calidad, juicio de S08): el suelo del peso baja al 20 %.
 * Procedencia: backlog del juez de la vuelta 1 («en Z6-Z8, mínimo 20 %») y
 * sus propias sesiones de Z4 y Z6, que rondan el 19-20 % (S01, S03 de la ronda 1).
 */
export const PESO_MINIMO_EN_ZONA_DURA = 0.2;

/**
 * ⚠️ PARÁMETRO — zona desde la que manda `PESO_MINIMO_EN_ZONA_DURA`. Era Z4;
 * en la vuelta 2 (30-oct-2026) el juez pidió el 1/3 para todas, contando en
 * Z5+ «los metros de calidad más sus recuperaciones»: el peso se mide ya sobre
 * el BLOQUE principal entero (con sus suaves de dentro), y en Z4-Z5 la
 * principal se dimensiona hasta el 1/3 (`volumenDeLaPrincipalParaLaSesion`).
 * En Z6 o más la dosis del nivel no da para 1/3 ni con sus recuperaciones
 * (575 m de Z6 en un N5: 1150 de bloque en 3000) y el suelo sigue en el 20 %.
 */
export const ZONA_DEL_PESO_REDUCIDO = 6;

/** Número de la zona («Z6» → 6; 0 si no se lee). */
export function numeroDeZona(zona: string | null | undefined): number {
  return Number(/Z(\d)/i.exec(zona ?? "")?.[1] ?? 0);
}

/** Suelo del peso de la principal para `zona`. */
export function pesoMinimoParaZona(zona: string): number {
  return numeroDeZona(zona) >= ZONA_DEL_PESO_REDUCIDO ? PESO_MINIMO_EN_ZONA_DURA : PESO_MINIMO_DE_LA_PRINCIPAL;
}

/** Motivo si la principal (m) no pesa lo que debe en la sesión (m); null = bien. */
export function motivoDelPeso(principalM: number, totalM: number, zona: string): string | null {
  if (totalM <= 0) return null;
  const peso = principalM / totalM;
  const min = pesoMinimoParaZona(zona);
  if (peso < min) {
    return `la principal pesa el ${Math.round(peso * 100)} % de la sesión y en ${zona} tiene que pesar al menos el ${Math.round(min * 100)} %`;
  }
  if (peso > PESO_MAXIMO_DE_LA_PRINCIPAL) {
    return `la principal pesa el ${Math.round(peso * 100)} % de la sesión: como mucho ${Math.round(PESO_MAXIMO_DE_LA_PRINCIPAL * 100)} %`;
  }
  return null;
}

/* ========================================================================== */
/* Zona y descanso de la principal                                             */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — en Z6 o más, el descanso tras un trozo en la zona
 * no baja de esta parte del de la tabla (`restSecondsForRep`). Procedencia: SU
 * densidad más apretada en Z6, «3x 8x50/10" Z6» (corpus, 10-jul-2026): 10″
 * frente a los 30″ de la tabla para un 50 en Z6, o sea 1/3. Por debajo es un
 * umbral rotulado como Z6 (juicio S11 de la vuelta 1: «12x100/10" Z6»).
 *
 * El backlog del juez pedía «r ≥ 1:1,5 trabajo:descanso» en Z6 (vuelta 1) y
 * «descanso:trabajo ≥ 1:1 en Z5-Z6» (vuelta 3); NO se aplica: tumbaría su
 * propio 8x50/10″ (su doctrina manda sobre la de fuera). Lo que sí se tumba es
 * su densidad sin la pausa de la serie: `MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO`.
 */
export const DESCANSO_MINIMO_EN_Z6_FRACCION_DE_LA_TABLA = 1 / 3;

/** ⚠️ Zona a partir de la que manda `DESCANSO_MINIMO_EN_Z6_FRACCION_DE_LA_TABLA` (Z5 no tiene datos suyos todavía). */
export const ZONA_DEL_DESCANSO_MINIMO = 6;

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — cuánto pueden pasarse los metros en la zona (Z4
 * o más) de la dosis del nivel (`mainVolumeForLevel`). Procedencia: SU techo
 * medido, los 1200 m de Z6 de «3x 8x50/10" Z6» en un N8 frente a 825 de la
 * dosis (×1,45). Los 1300 m de Z6 en un N5 (dosis 575, ×2,3; juicio S08) no pasan.
 */
export const DOSIS_TOPE_FACTOR = 1.5;

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — en Z6 o más, con un descanso por debajo del de la
 * tabla (`restSecondsForRep`), cuántas repeticiones en la zona van SEGUIDAS
 * antes de una pausa larga (la de la serie). Procedencia: SU densidad más
 * apretada en Z6, «3x 8x50/10" Z6» (corpus, 10-jul-2026): series de 8 con 10″.
 * Vuelta 3 del bucle (30-oct-2026, juicio S08): swim-pro la copió como
 * «24x50/10" Z6» — mismo descanso, mismos metros, pero 24 seguidos sin la
 * pausa de la serie: un umbral, no Z6. La regla de Maglischo (más intensa →
 * más corta y más descanso relativo) se cumple así sin tumbar su 8x50/10″.
 */
export const MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO = 8;

/**
 * Repeticiones SEGUIDAS en `zona` con descanso corto (por debajo de la tabla)
 * del bloque más largo: en un `Nx(…)` cuyos trozos de la zona descansan menos
 * que la tabla, son N × los trozos de la zona que lleva dentro. Un bloque con
 * nado suave dentro («6x(50Z6 r=10" + 50Z1)») no cuenta: recupera nadando; ni
 * las rondas de fuera («3x 8x50/10"»: cada serie de 8 es la suya). PURA.
 */
export function seguidosConDescansoCorto(steps: readonly Step[], zona: string): { seguidos: number; distancia: number; descansoS: number } | null {
  let peor: { seguidos: number; distancia: number; descansoS: number } | null = null;
  const visitar = (ss: readonly Step[]) => {
    for (const s of ss) {
      if (s.type !== "repeat" || !s.children) continue;
      visitar(s.children);
      const hijos = s.children;
      const trabajo = hijos.filter((c) => c.type === "interval");
      if (trabajo.length === 0 || hijos.some((c) => c.type === "repeat")) continue;
      if (trabajo.some((c) => c.target?.zone !== zona)) continue;
      let corto: { distancia: number; descansoS: number } | null = null;
      for (let i = 0; i < hijos.length && !corto; i++) {
        const c = hijos[i]!;
        const sig = hijos[i + 1];
        if (c.type !== "interval" || typeof c.distance_m !== "number" || sig?.type !== "rest" || !sig.duration_s) continue;
        if (sig.duration_s < restSecondsForRep(c.distance_m, zona) - 0.5) corto = { distancia: c.distance_m, descansoS: sig.duration_s };
      }
      if (!corto) continue;
      const seguidos = (s.reps ?? 1) * trabajo.length;
      if (!peor || seguidos > peor.seguidos) peor = { seguidos, ...corto };
    }
  };
  visitar(steps);
  return peor;
}

/** Un trozo en la zona y el descanso que lo sigue (si lo hay). */
interface TrozoConDescanso {
  distancia: number;
  descansoS: number | null;
}

function trozosEnZona(steps: readonly Step[], zona: string, out: TrozoConDescanso[] = []): TrozoConDescanso[] {
  steps.forEach((s, i) => {
    if (s.type === "repeat" && s.children) return void trozosEnZona(s.children, zona, out);
    if (s.type !== "interval" || s.target?.zone !== zona || typeof s.distance_m !== "number") return;
    const sig = steps[i + 1];
    out.push({ distancia: s.distance_m, descansoS: sig?.type === "rest" && sig.duration_s ? sig.duration_s : null });
  });
  return out;
}

/** Metros EN `zona` de unos pasos (con las repeticiones). PURA. */
export function metrosEnZonaDeLosPasos(steps: readonly Step[], zona: string, k = 1): number {
  let m = 0;
  for (const s of steps) {
    if (s.type === "repeat" && s.children) m += metrosEnZonaDeLosPasos(s.children, zona, k * (s.reps ?? 1));
    else if (s.type === "interval" && s.target?.zone === zona) m += (s.distance_m ?? 0) * k;
  }
  return m;
}

/**
 * Si la principal casa zona, trozo y descanso (null = casa; si no, el motivo):
 *  · en Z4 o más, ningún trozo en la zona pasa del tope de continuo de la ley
 *    dura (`continuousCapFor`: Z4 800 · Z5 400 · Z6-Z7 100 · Z8 75);
 *  · en Z6 o más, el descanso tras cada trozo en la zona llega a
 *    `DESCANSO_MINIMO_EN_Z6_FRACCION_DE_LA_TABLA` del de la tabla (un trozo
 *    seguido de suave, «25prog Z6 - 75Z1», no se mide: recupera nadando), y
 *    con un descanso por debajo de la tabla no van más de
 *    `MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO` seguidos (vuelta 3);
 *  · con `dosisM` (la del nivel en la zona), los metros en la zona no pasan
 *    de `DOSIS_TOPE_FACTOR` veces la dosis.
 * PURA.
 */
export function motivoDeZonaYDescanso(steps: readonly Step[], zona: string, opts: { dosisM?: number | null; nivel?: number | null } = {}): string | null {
  const n = numeroDeZona(zona);
  if (n < 4) return null;
  const trozos = trozosEnZona(steps, zona);
  const tope = continuousCapFor("natacion", `Z${n}`, "m")?.cap ?? null;
  const largo = tope != null ? trozos.find((t) => t.distancia > tope) : undefined;
  if (largo) return `un trozo de ${largo.distancia} m en ${zona}: en ${zona} el trozo llega como mucho a ${tope} m`;
  if (n >= ZONA_DEL_DESCANSO_MINIMO) {
    for (const t of trozos) {
      if (t.descansoS == null) continue;
      const minimo = restSecondsForRep(t.distancia, zona) * DESCANSO_MINIMO_EN_Z6_FRACCION_DE_LA_TABLA;
      if (t.descansoS < minimo - 0.5) {
        return `${t.distancia} m en ${zona} con ${t.descansoS}" de descanso es un umbral, no ${zona}: necesita al menos ${Math.ceil(minimo / 5) * 5}" (o trozos más cortos)`;
      }
    }
    const seguidos = seguidosConDescansoCorto(steps, zona);
    if (seguidos && seguidos.seguidos > MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO) {
      const k = Math.max(2, Math.round(seguidos.seguidos / MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO));
      return (
        `${seguidos.seguidos}x${seguidos.distancia} en ${zona} con ${seguidos.descansoS}" seguidos es un umbral, no ${zona}: ` +
        `con ese descanso, como mucho ${MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO} seguidos y una pausa larga entre series (${k}x ${MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO}x${seguidos.distancia}), ` +
        `o el descanso de la zona (${restSecondsForRep(seguidos.distancia, zona)}" tras cada ${seguidos.distancia})`
      );
    }
  }
  if (opts.dosisM && opts.dosisM > 0) {
    const enZona = metrosEnZonaDeLosPasos(steps, zona);
    if (enZona > opts.dosisM * DOSIS_TOPE_FACTOR) {
      return `${enZona} m en ${zona} son demasiados${opts.nivel ? ` para un N${opts.nivel}` : ""}: como mucho unos ${Math.round((opts.dosisM * DOSIS_TOPE_FACTOR) / 50) * 50} m`;
    }
  }
  return null;
}

/* ========================================================================== */
/* Otros estilos en la principal (vuelta 2)                                    */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — parte de la principal que puede ir a un estilo
 * que no es crol cuando el entrenador no pidió ese estilo. Procedencia:
 * backlog P1 del juez de la vuelta 2 del bucle (30-oct-2026, S10: 900 m de
 * espalda dentro de una principal de Z2 «sin función para un triatleta»;
 * criterio 7 de la rúbrica: otros estilos solo con función).
 */
export const OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO = 0.25;

/** Parte (0-1) de los metros de unos pasos que va a un estilo que no es crol. PURA. */
export function proporcionDeOtrosEstilos(steps: readonly Step[]): number {
  let todo = 0;
  let otros = 0;
  const visitar = (ss: readonly Step[], k: number) => {
    for (const s of ss) {
      if (s.type === "repeat" && s.children) visitar(s.children, k * (s.reps ?? 1));
      else if (s.type === "interval" && typeof s.distance_m === "number") {
        todo += s.distance_m * k;
        if (s.stroke && s.stroke !== "crol") otros += s.distance_m * k;
      }
    }
  };
  visitar(steps, 1);
  return todo > 0 ? otros / todo : 0;
}

/** Motivo si la principal lleva más de `OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO` en otro estilo sin que se pidiera (null = bien). PURA. */
export function motivoDeOtrosEstilos(steps: readonly Step[], opts: { estiloPedido?: string | null } = {}): string | null {
  if (opts.estiloPedido && opts.estiloPedido !== "crol") return null;
  const p = proporcionDeOtrosEstilos(steps);
  if (p <= OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO + 1e-9) return null;
  return `el ${Math.round(p * 100)} % de la principal no es crol: para un triatleta, como mucho el ${Math.round(OTROS_ESTILOS_EN_LA_PRINCIPAL_MAXIMO * 100)} % y con función (descarga o técnica); la espalda va al calentamiento o a la vuelta a la calma`;
}

/* ========================================================================== */
/* El descanso escrito (vuelta 2)                                               */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETRO — desde estos metros, un trozo que se repite lleva su descanso
 * escrito. Procedencia: backlog P0 del juez de la vuelta 2 («todo trozo de 400
 * o más y toda ronda lleve su descanso»; S04, S08).
 */
export const TROZO_QUE_PIDE_DESCANSO_M = 400;

function metrosDe(steps: readonly Step[], k = 1): number {
  let m = 0;
  for (const s of steps) {
    if (s.type === "repeat" && s.children) m += metrosDe(s.children, k * (s.reps ?? 1));
    else if (s.type === "interval") m += (s.distance_m ?? 0) * k;
  }
  return m;
}

function zonaMasAltaDe(steps: readonly Step[]): string {
  let n = 1;
  const visitar = (ss: readonly Step[]) => {
    for (const s of ss) {
      if (s.type === "repeat" && s.children) visitar(s.children);
      else if (s.type === "interval") n = Math.max(n, numeroDeZona(s.target?.zone) || 1);
    }
  };
  visitar(steps);
  return `Z${n}`;
}

/** ¿Es este `repeat` una RONDA (N≥2 de un bloque con más de un trozo o con otra repetición dentro)? */
function esRonda(s: Step): boolean {
  if (s.type !== "repeat" || (s.reps ?? 1) < 2 || !s.children) return false;
  const trabajo = s.children.filter(esTrabajo);
  return trabajo.length >= 2 || trabajo.some((c) => c.type === "repeat");
}

/**
 * Pone el descanso que FALTA, con la tabla de siempre (`restSecondsForRep`):
 * tras cada trozo de `TROZO_QUE_PIDE_DESCANSO_M` o más que se repite, y al
 * final de cada ronda (el del bloque entero, en su zona más alta). Lo que sale
 * con «c/» ya lleva su descanso en la salida. Devuelve pasos NUEVOS solo donde
 * cambia algo (los demás, la misma referencia); `puestos` vacío = no faltaba
 * ninguno. PURA.
 */
export function conElDescansoEscrito(steps: readonly Step[]): { steps: Step[]; puestos: string[] } {
  const puestos: string[] = [];
  const reescribir = (ss: readonly Step[], dentro: boolean): { steps: Step[]; cambia: boolean } => {
    let cambia = false;
    const out: Step[] = [];
    ss.forEach((s, i) => {
      if (s.type === "repeat" && s.children) {
        const r = reescribir(s.children, dentro || (s.reps ?? 1) >= 2);
        let hijos = r.steps;
        let hijoCambia = r.cambia;
        const ultimo = hijos[hijos.length - 1];
        if (esRonda(s) && ultimo && ultimo.type !== "rest" && !(ultimo.type === "interval" && ultimo.send_off_s != null)) {
          const segundos = restSecondsForRep(metrosDe(hijos), zonaMasAltaDe(hijos));
          hijos = [...hijos, { type: "rest", duration_s: segundos }];
          hijoCambia = true;
          puestos.push(`${segundos}" al final de cada ronda de ${s.reps}x`);
        }
        if (hijoCambia) cambia = true;
        out.push(hijoCambia ? { ...s, children: hijos } : s);
        return;
      }
      out.push(s);
      const sig = ss[i + 1];
      if (
        dentro &&
        s.type === "interval" &&
        (s.distance_m ?? 0) >= TROZO_QUE_PIDE_DESCANSO_M &&
        s.send_off_s == null &&
        sig?.type !== "rest"
      ) {
        const segundos = restSecondsForRep(s.distance_m!, s.target?.zone ?? "Z1");
        out.push({ type: "rest", duration_s: segundos });
        cambia = true;
        puestos.push(`${segundos}" tras cada ${s.distance_m}`);
      }
    });
    return { steps: out, cambia };
  };
  const r = reescribir(steps, false);
  return { steps: r.cambia ? r.steps : [...steps], puestos };
}

/* ========================================================================== */
/* Bloques de relleno (vuelta 2)                                                */
/* ========================================================================== */

/**
 * Junta lo que se escribe dos veces sin hacer nada distinto:
 *  · dos trozos seguidos IDÉNTICOS sin pausa entre ellos («200 Z1» + «200 Z1»
 *    → «400 Z1», S10);
 *  · un N x (A + B) con A y B idénticos (misma distancia, zona, estilo, modo
 *    y material: «4x(25Z2 + 25Z2)» → «8x25Z2», «3x(25Z1 r=10" + 25Z1 r=15")»
 *    → «6x25Z1 r=10"», S03 y S10), con la primera pausa que llevaba.
 * Un N x (A + B) con la MISMA zona pero distinta distancia («4x(200Z4 r=20" +
 * 100Z4)») es un broken y se queda: el juez pedía tumbar todo par con la misma
 * zona, modo y material, y eso se llevaba por delante el broken de la rúbrica.
 * `intocables`: pasos de primer nivel que no se tocan (la principal ya
 * construida). `juntados` vacío = no había nada que juntar. PURA.
 */
export function juntarElRelleno(
  steps: readonly Step[],
  intocables: ReadonlySet<Step> = new Set(),
): { steps: Step[]; juntados: string[] } {
  const juntados: string[] = [];
  const out: Step[] = [];
  for (const s0 of steps) {
    let s = s0;
    if (!intocables.has(s0) && s0.type === "repeat" && s0.children && (s0.reps ?? 1) >= 2) {
      const trabajo = s0.children.filter(esTrabajo);
      if (trabajo.length >= 2 && trabajo.every((t) => t.type === "interval") && new Set(trabajo.map(firmaDelTrabajo)).size === 1) {
        const pausa = s0.children.find((c) => c.type === "rest");
        const reps = (s0.reps ?? 1) * trabajo.length;
        const t0 = trabajo[0]!;
        s = { ...s0, reps, children: [{ ...t0 }, ...(pausa ? [{ ...pausa }] : [])] };
        juntados.push(`${s0.reps}x(${trabajo.map((t) => `${t.distance_m}${t.target?.zone ?? ""}`).join(" + ")}) → ${reps}x${t0.distance_m}${t0.target?.zone ?? ""}`);
      }
    }
    const previo = out[out.length - 1];
    if (
      previo &&
      !intocables.has(s0) &&
      !intocables.has(previo) &&
      previo.type === "interval" &&
      s.type === "interval" &&
      typeof previo.distance_m === "number" &&
      typeof s.distance_m === "number" &&
      previo.send_off_s == null &&
      s.send_off_s == null &&
      !previo.note &&
      !s.note &&
      firmaDelTrabajo({ ...previo, distance_m: 0 }) === firmaDelTrabajo({ ...s, distance_m: 0 })
    ) {
      juntados.push(`${previo.distance_m} + ${s.distance_m} ${s.target?.zone ?? ""} → ${previo.distance_m + s.distance_m}`.trim());
      out[out.length - 1] = { ...previo, distance_m: previo.distance_m + s.distance_m };
      continue;
    }
    out.push(s);
  }
  return { steps: out, juntados };
}

/* ========================================================================== */
/* La sesión alrededor de la principal (vuelta 2)                               */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETRO — el calentamiento (todo lo de antes de la principal) como
 * mucho pesa esto de la sesión. Procedencia: backlog P0 del juez de la vuelta
 * 2 («calentamiento como mucho un 35 %»). Es más laxo que el techo del 25 %
 * que ya guiaba el prompt (`WARMUP_VOLUME_SHARE_CEILING`, Neiva et al. 2015):
 * ese sigue de guía y este es la comprobación dura. No es la banda de
 * 1300-2100 m de `lib/library/warmup-doctrine.ts`: esa es la de las piezas de
 * calentamiento de la biblioteca, no la de la sesión que genera swim-pro.
 */
export const CALENTAMIENTO_MAXIMO_DE_LA_SESION = 0.35;

/** Motivo si lo de antes de la principal pesa más de `CALENTAMIENTO_MAXIMO_DE_LA_SESION` (null = bien). PURA. */
export function motivoDelCalentamiento(calentamientoM: number, totalM: number): string | null {
  if (totalM <= 0 || calentamientoM / totalM <= CALENTAMIENTO_MAXIMO_DE_LA_SESION + 1e-9) return null;
  return `el calentamiento se come el ${Math.round((100 * calentamientoM) / totalM)} % de la sesión (como mucho el ${Math.round(CALENTAMIENTO_MAXIMO_DE_LA_SESION * 100)} %): acórtalo y lleva esos metros a una serie complementaria aeróbica DESPUÉS de la principal (Z2, pull o patada)`;
}

/**
 * ⚠️ PARÁMETRO — zona de la principal desde la que el calentamiento no lleva
 * palas. Procedencia: backlog P1 del juez de la vuelta 2 (cargar hombro y
 * dorsal con palas antes de trabajo intenso). Ojo: los tres ejemplos del juez
 * (S05, S07, S08) son sesiones DEL ENTRENADOR («800/20" AL PA Z1» antes de
 * Z4); se aplica a lo que genera swim-pro por su decisión del 30-oct («rúbrica
 * externa, Borja incluido»), NO al nado de las Alternativas, que copia el suyo.
 */
export const ZONA_SIN_PALAS_EN_EL_CALENTAMIENTO = 4;

function conMaterial(steps: readonly Step[], cumple: (eq: readonly string[]) => boolean): boolean {
  return steps.some((s) =>
    s.type === "repeat" && s.children ? conMaterial(s.children, cumple) : s.type === "interval" && cumple(s.equipment ?? []),
  );
}

/**
 * El material de la sesión (null = bien): aletas y palas a la vez en el mismo
 * trozo, nunca; y palas en el calentamiento, no cuando la principal es
 * `ZONA_SIN_PALAS_EN_EL_CALENTAMIENTO` o más. PURA.
 */
export function motivoDelMaterial(calentamiento: readonly Step[], sesion: readonly Step[], zona: string): string | null {
  if (conMaterial(sesion, (eq) => eq.includes("aletas") && eq.includes("palas"))) {
    return "aletas y palas a la vez en el mismo trozo: o una o la otra";
  }
  if (numeroDeZona(zona) >= ZONA_SIN_PALAS_EN_EL_CALENTAMIENTO && conMaterial(calentamiento, (eq) => eq.includes("palas"))) {
    return `palas en el calentamiento antes de una principal en ${zona}: en el calentamiento, como mucho aletas en trozos de técnica de 25-50`;
  }
  return null;
}

/**
 * Lo que `motivoDelMaterial` tumba, ARREGLADO sin otra llamada al modelo
 * (vuelta 5 del bucle, 30-oct-2026): en el trozo con aletas y palas a la vez
 * se quitan las palas (las aletas son las de la técnica), y en lo de antes de
 * la principal (`inicioDeLaPrincipal`, índice de primer nivel) se quitan las
 * palas cuando la principal es `ZONA_SIN_PALAS_EN_EL_CALENTAMIENTO` o más. El
 * trozo se queda. Devuelve pasos NUEVOS solo donde cambia algo; `quitados`
 * vacío = no sobraba nada. PURA.
 */
export function sinElMaterialQueSobra(
  steps: readonly Step[],
  inicioDeLaPrincipal: number,
  zona: string,
): { steps: Step[]; quitados: string[] } {
  const quitados: string[] = [];
  const sinPalasDelante = numeroDeZona(zona) >= ZONA_SIN_PALAS_EN_EL_CALENTAMIENTO;
  const limpiar = (s: Step, delante: boolean): Step => {
    if (s.type === "repeat" && s.children) {
      const hijos = s.children.map((c) => limpiar(c, delante));
      return hijos.some((h, i) => h !== s.children![i]) ? { ...s, children: hijos } : s;
    }
    const eq = s.type === "interval" ? s.equipment ?? [] : [];
    if (!eq.includes("palas")) return s;
    const juntas = eq.includes("aletas");
    if (!juntas && !(delante && sinPalasDelante)) return s;
    quitados.push(juntas ? `palas con aletas en ${s.distance_m ?? "?"} m` : `palas en el calentamiento (${s.distance_m ?? "?"} m)`);
    return { ...s, equipment: eq.filter((e) => e !== "palas") };
  };
  const out = steps.map((s, i) => limpiar(s, inicioDeLaPrincipal >= 0 && i < inicioDeLaPrincipal));
  return { steps: quitados.length > 0 ? out : [...steps], quitados };
}

/* ========================================================================== */
/* Material con función (vuelta 3)                                             */
/* ========================================================================== */

/** Lo que dice un trozo o un segmento de su estilo, su modo y su material. */
export interface EstiloModoMaterial {
  stroke?: string | null;
  mode?: string | null;
  equipment?: readonly string[] | null;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — estilos en los que la patada NO lleva tabla: la
 * tabla es de la patada VENTRAL (crol, braza, mariposa). Procedencia: backlog
 * P1 del juez de la vuelta 3 del bucle (30-oct-2026, S05: «PN ESP TABLA», una
 * patada de espalda con tabla, no tiene sentido como material).
 */
export const ESTILOS_SIN_TABLA_EN_LA_PATADA: readonly string[] = ["espalda"];

/**
 * El material que sobra en un trozo (vacío = tiene sentido): la tabla en una
 * patada de espalda (`ESTILOS_SIN_TABLA_EN_LA_PATADA`). Se QUITA, no se
 * regenera: el resto del trozo vale y regenerar cuesta otra llamada. Las demás
 * combinaciones sin sentido ya las tumba `motivoDelMaterial` (aletas y palas
 * a la vez) o las prohíbe el prompt (pull y tabla). PURA.
 */
export function materialQueSobra(t: EstiloModoMaterial): string[] {
  if (!(t.equipment ?? []).includes("tabla") || t.mode !== "patada") return [];
  return ESTILOS_SIN_TABLA_EN_LA_PATADA.includes(t.stroke ?? "crol") ? ["tabla"] : [];
}

/**
 * Los trozos (o segmentos) con el material que tiene sentido
 * (`materialQueSobra` fuera). Devuelve objetos NUEVOS solo donde cambia algo;
 * `quitados` vacío = no sobraba nada. PURA.
 */
export function materialConSentido<T extends EstiloModoMaterial>(trozos: readonly T[]): { trozos: T[]; quitados: string[] } {
  const quitados: string[] = [];
  const out = trozos.map((t) => {
    const sobra = materialQueSobra(t);
    if (sobra.length === 0) return t;
    quitados.push(`${sobra.join(" y ")} en la patada de ${t.stroke}`);
    return { ...t, equipment: (t.equipment ?? []).filter((e) => !sobra.includes(e)) } as T;
  });
  return { trozos: out, quitados };
}
