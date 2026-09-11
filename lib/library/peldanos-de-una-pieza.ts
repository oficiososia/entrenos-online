/**
 * CÓMO SE SIRVE UNA PIEZA EN CADA PELDAÑO — y por qué la respuesta cabe en una
 * o dos filas, no en diez.
 *
 * ── Para qué ────────────────────────────────────────────────────────────────
 * La ficha de una pieza (`/library/piezas/[sessionId]`) enseñaba SUS series y
 * a cuántos bloques cuelga, pero no decía nada de niveles: la misma fila de
 * `workout_sessions` la comparten los 10 peldaños de una familia, y lo que el
 * atleta recibe en el N1 no tiene por qué ser lo que recibe en el N10. Este
 * módulo contesta esa pregunta sin tocar la BD: recibe los peldaños ya leídos
 * y devuelve los TRAMOS en los que la pieza se sirve exactamente igual.
 *
 * ── Por qué TRAMOS y no una fila por nivel ──────────────────────────────────
 * Doctrina suya, literal: *«acuérdate que no tiene que ser uno para cada nivel,
 * sino igual tres o cuatro saltos solo»*. Y lo medido contra la BD viva el
 * 2026-08-29 se queda todavía más corto que su intuición:
 *
 *   · 145 combinaciones pieza×familia tienen los DIEZ peldaños completos.
 *   · Al recorrerlos salen **1 ó 2 tamaños distintos. Nunca tres. Nunca diez.**
 *       – 136 de 145 dan UN SOLO tamaño en los diez peldaños;
 *       – 9 dan dos, y saltan UNA sola vez.
 *   · Por disciplina: natación **86 de 86 → un solo tamaño** (el nivel no mueve
 *     nada); carrera 31 de 39; ciclismo 19 de 20. Las 9 que saltan son todas de
 *     bici/carrera.
 *   · El salto tipo, `carrera/Z4/desarrollo_progresion`:
 *       600 600 600 600 600 600 900 900 900 900   ⇒ N1–N6 y N7–N10. Dos filas.
 *
 * Diez filas casi idénticas esconderían justo lo que hay que ver. Una fila por
 * TRAMO dice la verdad entera y, cuando sale un tramo único, la vista puede
 * decirlo con todas las letras: «igual en los diez peldaños».
 *
 * ── POR QUÉ el nivel casi nunca mueve nada (no es un fallo de esta vista) ────
 * `ajustarCalentamiento` le pide la banda a `bandaDeCalentamiento(mainAmount,
 * config)`, y en natación `SWIM_WARMUP_SCALING.bandaAbsoluta`
 * (`{min:1300, objetivo:1600, max:2100}`, decisión suya del 2026-08-16)
 * **ignora `mainAmount` por completo**: la banda es la misma en los diez
 * peldaños, así que el resultado también. En bici/carrera
 * `BIKE_RUN_WARMUP_SCALING` no trae banda absoluta y ahí sí manda `mainAmount`
 * — por eso son las únicas que saltan.
 *
 * Y el factor de nivel que él calibró el 2026-08-16
 * (`factorNivelCalentamiento`, 0,80 en N1 → 1,10 en N10) vive en
 * `objetivoConNivel` y **no lo llama nadie en el camino de servir**: solo lo
 * usan las propuestas de IA. Si algún día entra en este camino, esta vista pasa
 * a enseñar varios tramos sin cambiar una línea — mide lo que hay, no lo que
 * debería haber.
 *
 * ⚠️ El `config` lo elige el LLAMANTE, y esa elección cambia el resultado. Las
 * cifras de arriba se midieron con la config CRUDA de la disciplina
 * (`scalingConfigForDiscipline`), que es la que usa hoy la ficha del bloque. Si
 * se pasara la de `configDelPeldano` para bici/carrera (banda POR ZONA), esa
 * banda también ignora `mainAmount` y los 9 saltos desaparecerían: saldría un
 * tramo único en las 145. Dos respuestas distintas para la misma pregunta, y la
 * diferencia está en qué banda manda — no en este módulo.
 *
 * ── Lo que este módulo NO hace ──────────────────────────────────────────────
 * No reimplementa el ajuste. Llama a `ajustarCalentamiento` una vez por
 * peldaño y AGRUPA sus respuestas. Copiar aquí la lógica de escalado sería
 * abrir una segunda versión de la misma regla, que es el defecto que
 * `warmup-doctrine.ts` cerró.
 */

import {
  ajustarCalentamiento,
  type MotivoDescarte,
  type WarmupMeasureUnit,
  type WarmupScalingConfig,
  type WarmupSegmentInput,
} from "@/lib/library/warmup-cooldown-resolver";
import type { Mecanica } from "@/lib/workouts/escalado-nivel";
import type { DisciplineCode } from "@/lib/workouts/parser";

/* ========================================================================== */
/* Entrada                                                                    */
/* ========================================================================== */

/** Un peldaño de una familia, tal y como lo necesita el cálculo. */
export interface PeldanoDeFamilia {
  /** Su peldaño: 1..10 (`workout_blocks.level_n`). */
  n: number;
  /** El bloque que ES ese peldaño, para poder enlazarlo. */
  blockId: number;
  /**
   * Volumen/duración del principal DE ESE PELDAÑO — no el de la familia. Es el
   * único dato que cambia de un peldaño a otro, así que es el único que puede
   * hacer que la pieza se sirva distinta.
   */
  mainAmount: number | null;
  /** Código de zona del bloque (`"Z4"`). `null` = no consta, y se nota. */
  zona: string | null;
}

/** Una serie de la pieza. Misma forma que `session_segments`, en su orden. */
export interface SerieDeLaPieza {
  /** `custom_description` — su notación. NUNCA se normaliza. */
  text: string;
  /**
   * Metros o segundos según la disciplina. `null` (sin medida guardada) cuenta
   * como cero para las cuentas, igual que en el resto del sistema: se acepta
   * aquí para que el llamante no tenga que traducirlo y equivocarse.
   */
  amount: number | null | undefined;
  /** `session_segments.swim_role`. `'preset'` = activación. */
  swimRole: string | null;
}

/* ========================================================================== */
/* Salida                                                                     */
/* ========================================================================== */

/** Una serie tal y como se SIRVE en este tramo. */
export interface SerieServidaEnTramo {
  /** Índice en el array de series de ENTRADA. El llamante casa por aquí. */
  index: number;
  /**
   * Su texto. Con la mecánica «bajar dosis» lleva los NÚMEROS cambiados dentro
   * de su notación (`8x100` → `8x75`); el material, el estilo y el vocabulario
   * salen byte a byte como él los escribió.
   */
  text: string;
  amount: number;
  swimRole: string | null;
}

/** Un TRAMO de peldaños que se sirven EXACTAMENTE IGUAL. */
export interface TramoDePeldanos {
  /** El peldaño más bajo del tramo. */
  desdeN: number;
  /** El más alto. Igual a `desdeN` cuando el tramo es de uno solo. */
  hastaN: number;
  /**
   * Los peldaños que forman el tramo, con su bloque. Va entero y no solo el
   * rango porque una familia puede tener HUECOS (menos de 10 peldaños): decir
   * «N2–N5» cuando solo existen el 2 y el 5 sería inventarse dos peldaños.
   * Ver `etiquetaDeTramo`.
   */
  peldanos: ReadonlyArray<{ n: number; blockId: number }>;
  /** Total servido, en la unidad de la disciplina. */
  servido: number;
  /** Total de la pieza entera, sin ajustar. Igual en todos los tramos. */
  original: number;
  /**
   * El tamaño que se buscaba. Es el del PRIMER peldaño del tramo: dentro de un
   * mismo tramo el objetivo puede variar sin que lo servido cambie (en
   * bici/carrera sale de `mainAmount`, y dos objetivos distintos pueden servir
   * lo mismo). Lo que agrupa es lo SERVIDO, no lo que se pedía.
   */
  objetivo: number | null;
  /** Las series que se sirven, en orden. */
  series: SerieServidaEnTramo[];
  /** Las que no, con su motivo. Vacío = se sirve la pieza entera. */
  descartadas: Array<{ index: number; motivo: MotivoDescarte }>;
  /** Cuál de sus dos mecánicas se aplicó. `"ninguna"` = tal cual. */
  mecanica: Mecanica | "ninguna";
  /** Ni quitándole series baja del techo: a este peldaño le pega otra pieza. */
  piezaDemasiadoGrande: boolean;
  /** La pieza entera se queda corta: hace falta una mayor. */
  piezaDemasiadoPequena: boolean;
}

/* ========================================================================== */
/* El agrupador                                                               */
/* ========================================================================== */

/**
 * La clave que decide si dos peldaños se sirven IGUAL.
 *
 * Comparar solo el total sería mentir: la mecánica «bajar dosis» reescribe los
 * NÚMEROS dentro de la notación, así que dos peldaños pueden sumar lo mismo con
 * textos distintos (`8x75 + 400` y `6x100 + 400` suman 1.000 los dos). La clave
 * lleva, por eso, el conjunto entero de lo servido: qué series, con qué texto,
 * con qué cantidad, y qué se cayó con qué motivo.
 *
 * NO lleva la mecánica ni el objetivo a propósito: son el CÓMO y el PARA QUÉ,
 * y lo que se agrupa es el QUÉ recibe el atleta. Dos peldaños que reciben lo
 * mismo por caminos distintos siguen recibiendo lo mismo, y partirlos en dos
 * filas idénticas en pantalla no informaría de nada.
 */
function claveDeLoServido(tramo: {
  series: readonly SerieServidaEnTramo[];
  descartadas: ReadonlyArray<{ index: number; motivo: MotivoDescarte }>;
}): string {
  return JSON.stringify([
    tramo.series.map((s) => [s.index, s.text, s.amount]),
    [...tramo.descartadas]
      .sort((a, b) => a.index - b.index)
      .map((d) => [d.index, d.motivo]),
  ]);
}

/**
 * Los tramos en los que una pieza se sirve igual a lo largo de los peldaños de
 * una familia.
 *
 * Ordena por peldaño ascendente, resuelve cada uno con `ajustarCalentamiento` y
 * junta los CONSECUTIVOS que dan el mismo resultado. Sin peldaños devuelve `[]`
 * — que es la respuesta correcta para las 84 de 112 piezas que hoy no cuelgan
 * de ningún bloque: no es que se sirvan igual, es que no se sirven.
 */
export function tramosDeUnaPieza(params: {
  /** Las series de la pieza, EN ORDEN (`session_segments.position`). */
  series: readonly SerieDeLaPieza[];
  /** Los peldaños de UNA familia. Pueden venir desordenados o incompletos. */
  peldanos: readonly PeldanoDeFamilia[];
  measure: WarmupMeasureUnit;
  config: WarmupScalingConfig;
  discipline: DisciplineCode;
}): TramoDePeldanos[] {
  const { series, peldanos, measure, config, discipline } = params;
  if (peldanos.length === 0) return [];

  const segments: WarmupSegmentInput[] = series.map((s) => ({
    text: s.text,
    amount: s.amount ?? 0,
    swimRole: s.swimRole,
  }));

  // `peldanos` se declara de solo lectura en la salida (nadie de fuera lo
  // muta), pero AQUÍ se va llenando peldaño a peldaño: el acumulador lo dice.
  type TramoEnConstruccion = Omit<TramoDePeldanos, "peldanos"> & {
    peldanos: Array<{ n: number; blockId: number }>;
  };

  const ordenados = [...peldanos].sort((a, b) => a.n - b.n);
  const tramos: TramoEnConstruccion[] = [];
  let claveAnterior: string | null = null;

  for (const peldano of ordenados) {
    const ajuste = ajustarCalentamiento({
      segments,
      mainAmount: peldano.mainAmount,
      mainZone: peldano.zona,
      measure,
      config,
      discipline,
    });

    const servidas: SerieServidaEnTramo[] = ajuste.series.map((s) => ({
      index: s.index,
      text: s.text,
      amount: s.amount,
      swimRole: series[s.index]?.swimRole ?? null,
    }));
    const clave = claveDeLoServido({
      series: servidas,
      descartadas: ajuste.descartadas,
    });

    // Mismo resultado que el peldaño anterior ⇒ se estira el tramo abierto.
    const abierto = tramos[tramos.length - 1];
    if (abierto && clave === claveAnterior) {
      abierto.hastaN = peldano.n;
      abierto.peldanos.push({ n: peldano.n, blockId: peldano.blockId });
      continue;
    }

    tramos.push({
      desdeN: peldano.n,
      hastaN: peldano.n,
      peldanos: [{ n: peldano.n, blockId: peldano.blockId }],
      servido: ajuste.totalServido,
      original: ajuste.totalOriginal,
      objetivo: ajuste.objetivo,
      series: servidas,
      descartadas: ajuste.descartadas,
      mecanica: ajuste.mecanica ?? "ninguna",
      piezaDemasiadoGrande: ajuste.piezaDemasiadoGrande,
      piezaDemasiadoPequena: ajuste.piezaDemasiadoPequena,
    });
    claveAnterior = clave;
  }

  return tramos;
}

/* ========================================================================== */
/* La pieza HUÉRFANA — la que no cuelga de ningún bloque                      */
/* ========================================================================== */

/** Dónde cae una pieza respecto de la banda de doctrina de su disciplina. */
export type EncajeEnLaBanda =
  | { estado: "cabe"; por: 0 }
  | { estado: "se_pasa"; por: number }
  | { estado: "se_queda_corta"; por: number };

/**
 * ¿Cabría esta pieza, si algún bloque la usara?
 *
 * Existe para las **84 de 112** piezas que hoy no cuelgan de ningún bloque. Ahí
 * no hay peldaños que recorrer, y un hueco vacío no dice nada: lo que sí se
 * puede decir es si la pieza entra en la banda de su disciplina. La de 2.110 m
 * —una de las suyas— se pasa del techo de 2.100 por 10 metros, y eso es
 * accionable: o se le quitan 10 m o se sabe que cruza la banda a propósito.
 *
 * `null` cuando no hay nada que juzgar (sin total o sin banda). No opinar es
 * una respuesta; inventarse un veredicto, no.
 */
export function encajeEnLaBanda(
  total: number | null | undefined,
  banda: { min: number; objetivo: number; max: number } | null | undefined,
): EncajeEnLaBanda | null {
  if (total == null || !(total > 0) || banda == null) return null;
  if (total > banda.max) return { estado: "se_pasa", por: total - banda.max };
  if (total < banda.min) return { estado: "se_queda_corta", por: banda.min - total };
  return { estado: "cabe", por: 0 };
}

/* ========================================================================== */
/* Etiqueta                                                                   */
/* ========================================================================== */

/**
 * Cómo se nombra un tramo en pantalla, con SU palabra: `N7`, `N1–N6`.
 *
 * Cuando los peldaños del tramo NO son contiguos —una familia a la que le
 * faltan peldaños— se listan uno a uno (`N2, N5`) en vez de dar un rango: un
 * «N2–N5» ahí se estaría inventando el N3 y el N4.
 */
export function etiquetaDeTramo(tramo: TramoDePeldanos): string {
  const ns = tramo.peldanos.map((p) => p.n);
  if (ns.length === 0) return "";
  if (ns.length === 1) return `N${ns[0]}`;
  const contiguo = ns.length === tramo.hastaN - tramo.desdeN + 1;
  if (contiguo) return `N${tramo.desdeN}–N${tramo.hastaN}`;
  return ns.map((n) => `N${n}`).join(", ");
}
