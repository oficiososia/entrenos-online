/**
 * RESOLUCIÓN Y AJUSTE DEL CALENTAMIENTO — qué pieza se sirve y con cuántas series.
 *
 * Dos responsabilidades, en este orden:
 *
 *   1. `resolveWarmupCooldown` — PRECEDENCIA: override de la asignación >
 *      default del bloque > ninguno.
 *   2. `ajustarCalentamiento` — AJUSTE AL PELDAÑO: cuántas de SUS series se
 *      sirven para el principal concreto que viene detrás.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ ESTE MÓDULO SE REESCRIBIÓ (2026-08-14)
 *
 * La versión anterior escalaba el calentamiento REESCRIBIENDO la notación: un
 * tokenizador propio partía el texto por " · " y multiplicaba las distancias de
 * cada tramo. Falla de dos maneras, y las dos son graves:
 *
 *  a) NO FUNCIONABA. Medido contra las 72 piezas reales de natación en BD:
 *     **se rendía en las 72 (100%)**. Su gramática (`300Z1 · 4x50Z2 r=15"`)
 *     describía piezas SINTÉTICAS que ya se han borrado. El entrenador escribe
 *     `12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa`, `2X 6x25/10" PN tabla`,
 *     `4x25/15" PROG 1-4` — nada de eso encaja. Con el escalado rendido, un N1
 *     de natación recibía un calentamiento del **1600% de su serie principal**
 *     (bloque 135: principal 75 m, calentamiento 1.200 m — verificado en BD).
 *
 *  b) AUNQUE HUBIERA FUNCIONADO, ERA EL MECANISMO EQUIVOCADO. Su doctrina,
 *     literal: *"un calentamiento grande se hace añadiendo series"*. El nº de
 *     series no es un eje aparte: es EL MECANISMO del tamaño (r=0,532 con el
 *     tamaño, misma carga en PC1, medido sobre 82 calentamientos suyos).
 *     Reescribir `8x100/10" AL M/ESP/BR pies ondulatorios/CR` como `8x75/…`
 *     no es escalar: es ponerle en la boca una prescripción que él no escribió.
 *
 * LO QUE HACE AHORA: aplica su doctrina de escalado de nivel, que son DOS
 * mecánicas y no una — (a) quitar series enteras y (b) bajar la dosis en
 * proporción. Una revisión anterior de hoy dejó solo la (a) por un error de
 * criterio mío; él lo corrigió: «por el ejemplo ese de 8x75 en vez de 8x100 es
 * una buena forma de reescalarlo».
 *
 * PERO ESAS DOS MECÁNICAS NO VIVEN AQUÍ: viven en
 * `lib/workouts/escalado-nivel.ts`, agnóstico del tipo de contenido, porque son
 * las mismas para un calentamiento que para un bloque fuerte (ampliación suya,
 * 2026-08-14). Este módulo solo aporta lo que SÍ es propio del calentamiento:
 * la precedencia de la pieza y la regla de zona (Z1 no lleva activación).
 *
 * Los PARÁMETROS de doctrina (ratio, suelo, techo, umbral de activación) NO
 * viven aquí: viven en `lib/library/warmup-doctrine.ts`, un solo sitio, y los
 * calibra el entrenador.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { ACTIVATION_ROLE } from "@/lib/library/piece-series-order";
import {
  escalarANivel,
  type Mecanica,
  type PreferenciaMecanica,
  type SerieEscalable,
} from "@/lib/workouts/escalado-nivel";
import type { DisciplineCode } from "@/lib/workouts/parser";
import {
  MAX_SERIES_ACTIVACION,
  PREFERENCIA_MECANICA_CALENTAMIENTO,
  pideActivacion,
  type WarmupMeasureUnit,
  type WarmupScalingConfig,
} from "@/lib/library/warmup-doctrine";

export {
  scalingConfigForDiscipline,
  SWIM_WARMUP_SCALING,
  BIKE_RUN_WARMUP_SCALING,
  type WarmupMeasureUnit,
  type WarmupScalingConfig,
} from "@/lib/library/warmup-doctrine";

/* ========================================================================== */
/* 1. Precedencia                                                             */
/* ========================================================================== */

/**
 * De dónde sale la pieza que se sirve — o por qué no se sirve ninguna.
 *
 * `"whole_workout"` y `"none"` producen **el mismo resultado** (no hay pieza) y
 * son **dos cosas distintas**, que es justo lo que este tipo existe para decir:
 *   · `whole_workout` — el bloque ES la sesión entera. Decisión del entrenador.
 *   · `none`          — no se le ha puesto ninguna, y nadie ha dicho por qué.
 * Confundirlas es lo que ponía «Puedes asignárselos arriba» delante de un
 * bloque que no los quiere. Ver `lib/library/entreno-completo.ts`.
 */
export type OrigenDePieza = "override" | "block_default" | "whole_workout" | "none";

export interface WarmupCooldownResolution {
  warmup_session_id: string | null;
  cooldown_session_id: string | null;
  warmup_source: OrigenDePieza;
  cooldown_source: OrigenDePieza;
}

/**
 * Resuelve el calentamiento y la vuelta a la calma efectivos de una asignación.
 *
 * @param overrideWarmupId   - de `workout_assignments.override_warmup_session_id`
 * @param overrideCooldownId - de `workout_assignments.override_cooldown_session_id`
 * @param blockWarmupId      - de `workout_blocks.default_warmup_session_id`
 * @param blockCooldownId    - de `workout_blocks.default_cooldown_session_id`
 * @param blockIsWholeWorkout - de `workout_blocks.is_whole_workout`
 *
 * EL OVERRIDE SIGUE MANDANDO SOBRE LA MARCA, y a propósito: que la familia sea
 * el entreno completo no impide que ESTE día concreto él quiera calentar antes.
 * La marca es el defecto del bloque, y un override es exactamente la excepción
 * a un defecto. Lo que sí cambia la marca es el nombre del estado cuando no hay
 * override: `whole_workout` en vez de `none`.
 */
export function resolveWarmupCooldown(
  overrideWarmupId: string | null | undefined,
  overrideCooldownId: string | null | undefined,
  blockWarmupId: string | null | undefined,
  blockCooldownId: string | null | undefined,
  blockIsWholeWorkout?: boolean | null,
): WarmupCooldownResolution {
  const warmupId = overrideWarmupId ?? blockWarmupId ?? null;
  const cooldownId = overrideCooldownId ?? blockCooldownId ?? null;
  const sinPieza: OrigenDePieza = blockIsWholeWorkout === true ? "whole_workout" : "none";

  const warmupSource: OrigenDePieza =
    overrideWarmupId != null
      ? "override"
      : blockWarmupId != null
        ? "block_default"
        : sinPieza;

  const cooldownSource: OrigenDePieza =
    overrideCooldownId != null
      ? "override"
      : blockCooldownId != null
        ? "block_default"
        : sinPieza;

  return {
    warmup_session_id: warmupId,
    cooldown_session_id: cooldownId,
    warmup_source: warmupSource,
    cooldown_source: cooldownSource,
  };
}

/* ========================================================================== */
/* 2. Ajuste al peldaño                                                       */
/* ========================================================================== */

/** Una serie de la pieza, tal y como está en `session_segments`. */
export interface WarmupSegmentInput {
  /** `custom_description` — el texto del entrenador. NUNCA se reescribe. */
  text: string;
  /** `volume_meters` o `duration_seconds`, según la unidad de la disciplina. */
  amount: number;
  /** `session_segments.swim_role`. `'preset'` = activación. */
  swimRole?: string | null;
}

/** Por qué se descartó una serie. */
export type MotivoDescarte =
  /** Sobraba tamaño: el calentamiento se pasaba del objetivo del peldaño. */
  | "tamano"
  /** El principal es Z1: su doctrina dice que Z1 no lleva activación. */
  | "zona_sin_activacion"
  /** Tercera activación o más: en dos temporadas nunca escribió tres. */
  | "exceso_de_activaciones";

export interface SerieServida {
  /** Índice de esta serie en el array de ENTRADA (para casar con las filas de BD). */
  index: number;
  /** El texto ORIGINAL del entrenador, intacto. */
  text: string;
  /** La cantidad ORIGINAL. */
  amount: number;
  /** true si esta serie es de activación (`swim_role === 'preset'`). */
  esActivacion: boolean;
}

export interface CalentamientoAjustado {
  /** Las series que se SIRVEN, en el orden de entrada. Texto y cantidad ORIGINALES. */
  series: SerieServida[];
  /** Las que NO se sirven, con el motivo. Vacío = se sirve la pieza entera. */
  descartadas: Array<{ index: number; motivo: MotivoDescarte }>;
  /** Suma de las cantidades de TODAS las series de entrada. */
  totalOriginal: number;
  /** Suma de las cantidades SERVIDAS. */
  totalServido: number;
  /** Cantidad que se buscaba para este peldaño. `null` si no se pudo calcular. */
  objetivo: number | null;
  /** true si se movió algo (se quitó una serie o se bajó la dosis). */
  ajustado: boolean;
  /** Cuál de sus dos mecánicas se aplicó. `"ninguna"` = se sirve tal cual. */
  mecanica?: Mecanica | "ninguna";
  /** Explicación corta de lo que se hizo, lista para pintar. */
  motivoEscalado?: string;
  /**
   * La pieza NO baja del objetivo ni quitándole series: su serie más pequeña ya
   * se pasa. Señal accionable: a este bloque le hace falta una pieza MÁS
   * PEQUEÑA del catálogo, no una recortada. Lo consume el selector de piezas.
   */
  piezaDemasiadoGrande: boolean;
  /** La pieza entera se queda corta frente al objetivo: hace falta una MAYOR. */
  piezaDemasiadoPequena: boolean;
}

/** ¿Es esta serie de activación? */
function esActivacion(seg: WarmupSegmentInput): boolean {
  return seg.swimRole === ACTIVATION_ROLE;
}

/**
 * Cantidad de calentamiento que busca este peldaño, en proporción al volumen de
 * SU principal. Clamp en dos capas: proporción primero (red de seguridad si
 * `targetRatio` se recalibra fuera de `[minRatio, maxRatio]`), absoluto después
 * (siempre gana — protege ante un principal degenerado).
 *
 * PURA: no sabe de dónde sale `mainAmount`; el llamante decide qué campo del
 * bloque pasar, con la misma precedencia que `lib/library/catalog-volume.ts`.
 */
export function objetivoDeCalentamiento(
  mainAmount: number | null | undefined,
  config: WarmupScalingConfig,
): number | null {
  return bandaDeCalentamiento(mainAmount, config)?.objetivo ?? null;
}

/**
 * La BANDA aceptable de tamaño para este peldaño, además del punto objetivo.
 *
 * Existe porque son dos preguntas distintas y confundirlas produce ruido:
 *  · «¿a qué tamaño APUNTO?» → `objetivo` (con `targetRatio`). Sirve para
 *    ORDENAR el catálogo por cercanía.
 *  · «¿esta pieza ENCAJA?» → la banda `[min, max]` (con `minRatio`/`maxRatio` y
 *    los topes absolutos). Sirve para AVISAR.
 *
 * Medido: usar el punto objetivo también para avisar marcaba 359 de los 432
 * bloques reales como "la pieza no encaja" — un aviso que sale en el 83% de los
 * casos no informa de nada, y además castigaba a la pieza por no estar clavada
 * en un ratio que el propio entrenador aún no ha calibrado. Con la banda, el
 * aviso solo salta cuando la pieza se sale del rango aceptado.
 */
export function bandaDeCalentamiento(
  mainAmount: number | null | undefined,
  config: WarmupScalingConfig,
): { min: number; max: number; objetivo: number } | null {
  if (mainAmount == null || !(mainAmount > 0)) return null;
  // La banda ABSOLUTA manda cuando existe (decisión del entrenador 2026-08-16:
  // la literatura desmontó el ratio — lo medido es un óptimo absoluto con
  // meseta, no una proporción del principal). El `mainAmount` se sigue
  // exigiendo: sin principal no hay contexto para juzgar nada.
  if (config.bandaAbsoluta) {
    const b = config.bandaAbsoluta;
    return { min: b.min, max: b.max, objetivo: b.objetivo };
  }
  const acotar = (x: number) =>
    Math.round(Math.min(Math.max(x, config.minAbsolute), config.maxAbsolute));
  const min = acotar(mainAmount * config.minRatio);
  const max = acotar(mainAmount * config.maxRatio);
  const objetivo = Math.min(Math.max(acotar(mainAmount * config.targetRatio), min), max);
  return { min, max, objetivo };
}

/**
 * Ajusta una pieza de calentamiento de N series al peldaño que viene detrás.
 *
 * DOS REGLAS, en este orden — la de zona manda sobre la de tamaño porque es
 * doctrina dictada por él, no una medida estadística:
 *
 *  1. **ZONA** (`Z1 no lleva activación; de Z2 para arriba sí`). Si el
 *     principal es Z1, las series de activación se caen. Si la zona del
 *     principal NO consta, no se toca nada: sin saber qué viene detrás no se le
 *     quita nada a lo que él escribió.
 *     También cae la tercera activación y siguientes (`MAX_SERIES_ACTIVACION`):
 *     en dos temporadas nunca escribió tres.
 *
 *  2. **TAMAÑO**. Se delega en `escalarANivel`
 *     (`lib/workouts/escalado-nivel.ts`), que aplica UNA de sus dos mecánicas:
 *     bajar la dosis de las series, o quitar series enteras. Este módulo solo
 *     marca qué NO se puede quitar: la primera serie (el "soltar", que no falta
 *     en ninguno de sus 82 calentamientos) y la activación (la gobierna la
 *     regla de zona, no el tamaño). Encoger una serie no es quitarla, así que
 *     la mecánica (b) sí puede tocarlas.
 *
 * Lo que NUNCA pasa es que se REIMPRIMA su texto: la mecánica (b) sustituye los
 * números dentro de la notación y deja el material, el estilo y el vocabulario
 * byte a byte como él los escribió.
 *
 * Si no hay `mainAmount` válido, se devuelve la pieza entera sin tocar el
 * tamaño (la regla de zona SÍ se aplica: no depende del volumen).
 */
export function ajustarCalentamiento(params: {
  segments: readonly WarmupSegmentInput[];
  /** Volumen/duración del principal DE ESTE PELDAÑO (no de la familia). */
  mainAmount: number | null | undefined;
  /** Zona del principal (`"Z4"`). Sin ella, la activación no se toca. */
  mainZone?: string | null;
  measure: WarmupMeasureUnit;
  config: WarmupScalingConfig;
  /** Disciplina para parsear la notación. Se deduce de `measure` si falta. */
  discipline?: DisciplineCode;
  /** Qué mecánica intentar primero. Parámetro de doctrina — ver `escalado-nivel.ts`. */
  preferencia?: PreferenciaMecanica;
}): CalentamientoAjustado {
  const { segments, mainAmount, mainZone, measure, config, discipline, preferencia } =
    params;

  const todas: SerieServida[] = segments.map((s, index) => ({
    index,
    text: s.text,
    amount: s.amount,
    esActivacion: esActivacion(s),
  }));
  const totalOriginal = todas.reduce(
    (acc, s) => acc + (s.amount > 0 ? s.amount : 0),
    0,
  );

  const sinAjustar = (): CalentamientoAjustado => ({
    series: todas,
    descartadas: [],
    totalOriginal,
    totalServido: totalOriginal,
    objetivo: null,
    ajustado: false,
    piezaDemasiadoGrande: false,
    piezaDemasiadoPequena: false,
  });

  if (todas.length === 0) return sinAjustar();

  const descartadas: Array<{ index: number; motivo: MotivoDescarte }> = [];
  let vivas = todas;

  /* ── Regla 1: ZONA ──────────────────────────────────────────────────────── */
  const activacion = pideActivacion(mainZone);
  if (activacion === false) {
    // Z1: su doctrina dice que no hay salto que preparar.
    const fuera = vivas.filter((s) => s.esActivacion);
    for (const s of fuera) {
      descartadas.push({ index: s.index, motivo: "zona_sin_activacion" });
    }
    vivas = vivas.filter((s) => !s.esActivacion);
  } else if (activacion === true) {
    // Techo de activaciones: se conservan las PRIMERAS, se caen las de más.
    let vistas = 0;
    const sobrantes = new Set<number>();
    for (const s of vivas) {
      if (!s.esActivacion) continue;
      vistas += 1;
      if (vistas > MAX_SERIES_ACTIVACION) sobrantes.add(s.index);
    }
    for (const index of sobrantes) {
      descartadas.push({ index, motivo: "exceso_de_activaciones" });
    }
    if (sobrantes.size > 0) vivas = vivas.filter((s) => !sobrantes.has(s.index));
  }
  // `activacion === null` (zona desconocida) ⇒ no se toca nada.

  // Quitar TODAS las series dejaría al bloque sin calentamiento: si la regla de
  // zona vació la pieza (una pieza que es SOLO activación ante un principal
  // Z1), se sirve entera. No calentar nada nunca es la respuesta correcta.
  if (vivas.length === 0) return sinAjustar();

  /* ── Regla 2: TAMAÑO ────────────────────────────────────────────────────── */
  const banda = bandaDeCalentamiento(mainAmount, config);
  const objetivo = banda?.objetivo ?? null;
  const suma = (xs: readonly SerieServida[]) =>
    xs.reduce((acc, s) => acc + (s.amount > 0 ? s.amount : 0), 0);

  if (banda == null || objetivo == null) {
    const totalServido = suma(vivas);
    return {
      series: vivas,
      descartadas,
      totalOriginal,
      totalServido,
      objetivo: null,
      ajustado: descartadas.length > 0,
      piezaDemasiadoGrande: false,
      piezaDemasiadoPequena: false,
    };
  }

  // ── Se delega en el motor de escalado de nivel ──────────────────────────
  // Las dos mecánicas (quitar series / bajar la dosis) son doctrina suya y
  // valen igual para un bloque fuerte, así que viven fuera de aquí. Lo único
  // que pone este módulo es QUÉ se puede quitar:
  //   · la PRIMERA serie (el "soltar") nunca se quita — no falta en ninguno de
  //     sus 82 calentamientos;
  //   · la ACTIVACIÓN tampoco: la gobierna la regla de zona de más arriba, no
  //     el tamaño. (La mecánica (b) sí puede encogerlas: encoger no es quitar.)
  const primeraPreparacion = vivas.find((s) => !s.esActivacion);
  const escalables: SerieEscalable[] = vivas.map((s) => ({
    texto: s.text,
    cantidad: s.amount,
    inamovible: s.esActivacion || s.index === primeraPreparacion?.index,
  }));

  const escalado = escalarANivel({
    series: escalables,
    objetivo,
    banda,
    measure,
    discipline: disciplineParaEscalado(measure, discipline),
    // Sin preferencia explícita manda la doctrina, en su único sitio.
    preferencia: preferencia ?? PREFERENCIA_MECANICA_CALENTAMIENTO,
  });

  // Los índices de `escalado` son POSICIONES dentro de `vivas`, no los índices
  // de entrada: se traducen antes de devolverlos.
  const actual: SerieServida[] = escalado.series.map((e) => {
    const base = vivas[e.index]!;
    return { ...base, text: e.texto, amount: e.cantidad };
  });
  for (const i of escalado.descartados) {
    descartadas.push({ index: vivas[i]!.index, motivo: "tamano" });
  }

  const totalServido = suma(actual);
  return {
    series: actual,
    descartadas,
    totalOriginal,
    totalServido,
    objetivo,
    mecanica: escalado.mecanica,
    motivoEscalado: escalado.motivo,
    ajustado: descartadas.length > 0 || escalado.mecanica === "bajar_dosis",
    // Se avisa contra la BANDA, no contra el punto objetivo (ver
    // `bandaDeCalentamiento`): "no encaja" significa fuera del rango aceptado.
    piezaDemasiadoGrande: totalServido > banda.max,
    piezaDemasiadoPequena: totalServido < banda.min,
  };
}

/**
 * El motor de escalado necesita saber en qué disciplina parsear la notación.
 * La unidad ya lo dice: metros ⇒ natación; segundos ⇒ bici/carrera (y entre
 * esas dos la gramática de la notación es la misma).
 */
function disciplineParaEscalado(
  measure: WarmupMeasureUnit,
  discipline: DisciplineCode | undefined,
): DisciplineCode {
  if (discipline) return discipline;
  return measure === "meters" ? "natacion" : "ciclismo";
}


/* ========================================================================== */
/* Compatibilidad con los dos llamantes                                       */
/* ========================================================================== */

export interface ScaledWarmupSegments {
  /** Series SERVIDAS (puede ser un subconjunto de la entrada), en orden. */
  segments: Array<{ index: number; text: string; amount: number }>;
  /** Índices de la entrada que NO se sirven. */
  descartados: number[];
  /**
   * Los mismos, CON SU MOTIVO. Los tres motivos existían desde el principio
   * (`MotivoDescarte`) y esta fachada los tiraba, así que la única forma de
   * saber POR QUÉ se caía una parte era leer el código: la pantalla la pintaba
   * tachada con un «No se sirve» que no explicaba nada. Se añade sin tocar
   * `descartados`, que sigue siendo el atajo para filtrar.
   */
  descartadasConMotivo: Array<{ index: number; motivo: MotivoDescarte }>;
  totalOriginal: number;
  totalAmount: number;
  /** true si se movió algo (se quitó una serie o se bajó la dosis). */
  wasScaled: boolean;
  /** Cuál de sus dos mecánicas se aplicó. */
  mecanica?: Mecanica | "ninguna";
  /** Explicación corta, lista para pintar. */
  motivoEscalado?: string;
  objetivo: number | null;
  piezaDemasiadoGrande: boolean;
  piezaDemasiadoPequena: boolean;
}

/**
 * Fachada con la forma que consumen la ficha del bloque
 * (`app/(app)/library/blocks/[blockId]/page.tsx`) y el detalle de la asignación
 * (`components/periodization/assignment-detail-sheet.tsx`).
 *
 * OJO al contrato: `segments` puede tener MENOS elementos que la entrada
 * (mecánica (a)) **y** puede traer el `text` con los NÚMEROS cambiados
 * (mecánica (b)). Cada elemento trae su `index` de entrada justo para eso — el
 * llamante casa por `index`, nunca por posición, y debe pintar el `text` que se
 * le devuelve, no el de la fila de BD.
 */
export function resolveScaledWarmupSegments(params: {
  segments: readonly WarmupSegmentInput[];
  mainAmount: number | null | undefined;
  mainZone?: string | null;
  measure: WarmupMeasureUnit;
  config: WarmupScalingConfig;
  discipline?: DisciplineCode;
  preferencia?: PreferenciaMecanica;
}): ScaledWarmupSegments {
  const r = ajustarCalentamiento(params);
  return {
    segments: r.series.map((s) => ({
      index: s.index,
      text: s.text,
      amount: s.amount,
    })),
    descartados: r.descartadas.map((d) => d.index),
    descartadasConMotivo: r.descartadas.map((d) => ({
      index: d.index,
      motivo: d.motivo,
    })),
    totalOriginal: r.totalOriginal,
    totalAmount: r.totalServido,
    wasScaled: r.ajustado,
    mecanica: r.mecanica,
    motivoEscalado: r.motivoEscalado,
    objetivo: r.objetivo,
    piezaDemasiadoGrande: r.piezaDemasiadoGrande,
    piezaDemasiadoPequena: r.piezaDemasiadoPequena,
  };
}
