/**
 * vocabulario-semanas.ts — LAS PALABRAS con las que la interfaz nombra el
 * estado de una semana y el horizonte de materialización. Nada más: ni cálculo,
 * ni React, ni Supabase.
 *
 * POR QUÉ UN MÓDULO SOLO PARA ESTO: el entrenador llama **«Prevista»** a lo que
 * el modelo llama `sembrada` (`plan-temporal-state.ts`), y esa palabra AÚN PUEDE
 * CAMBIAR — es suya, no del código. Si la cadena viviera repartida por los
 * componentes, cambiarla sería una cacería; aquí es UNA línea
 * (`PALABRA_SEMANA_PREVISTA`) y la interfaz entera la sigue.
 *
 * El nombre técnico (`sembrada`) NO se toca: es el que viaja por el motor, los
 * tests y los docs. Lo que se traduce es la superficie que el coach lee.
 *
 * Módulo plano a propósito (sin "use client" ni "server-only"), por el mismo
 * motivo documentado en `plan-temporal-state.ts`: lo consumen tanto la página
 * (Server Component) como el calendario ("use client").
 */

import type { Horizonte, OrigenHorizonte } from "./doctrina-horizonte";
import { ESTADOS_SEMANA_ANOMALOS, type EstadoSemana } from "./plan-temporal-state";

/**
 * **LA PALABRA.** Cómo llama el entrenador a una semana que ya tiene volumen y
 * zonas decididos pero todavía no tiene entrenos escritos (`sembrada`).
 * Cambiarla es cambiar esta línea; ningún componente la escribe a mano.
 */
export const PALABRA_SEMANA_PREVISTA = "Prevista";

/** Etiqueta corta de cada casilla — lo que se pinta en el distintivo. */
export const ETIQUETA_ESTADO_SEMANA: Record<EstadoSemana, string> = {
  sembrada: PALABRA_SEMANA_PREVISTA,
  // "Materializada" es la palabra del motor, no la del coach: en pantalla dice
  // lo que se ve (que ya hay entrenos escritos).
  materializada: "Con entrenos",
  en_curso: "En curso",
  vivida: "Vivida",
  hueco_en_curso: "Sin entrenos",
  hueco_vivido: "Pasó sin entrenos",
};

/**
 * Gravedad de cada casilla, para que el color no se decida en cada componente.
 * `previsto` NO es un aviso: una semana Prevista es el funcionamiento normal
 * del horizonte, y pintarla como problema es exactamente el riesgo de esta
 * pieza (el coach pensaría que su plan está roto).
 */
export type TonoEstadoSemana = "neutro" | "previsto" | "aviso" | "grave";

export const TONO_ESTADO_SEMANA: Record<EstadoSemana, TonoEstadoSemana> = {
  sembrada: "previsto",
  materializada: "neutro",
  en_curso: "neutro",
  vivida: "neutro",
  // La semana en curso sin entrenos es lo más grave que puede pasar con el
  // horizonte encendido: tu atleta no sabe qué hacer HOY.
  hueco_en_curso: "grave",
  hueco_vivido: "aviso",
};

/**
 * La frase que explica la casilla. Tutea al entrenador («tu atleta», «tu
 * plan») y habla del atleta en tercera persona — nunca el atleta en primera.
 * Solo se usan de verdad las tres que necesitan explicación (la prevista y las
 * dos anomalías); las otras están para que el diccionario sea exhaustivo y
 * nadie tenga que inventarse el texto si algún día se pintan.
 */
export const EXPLICACION_ESTADO_SEMANA: Record<EstadoSemana, string> = {
  sembrada:
    "El volumen y el reparto de zonas ya están decididos. Los entrenos concretos se ponen cuando la semana entra en el horizonte.",
  materializada: "Los entrenos de esta semana ya están escritos.",
  en_curso: "Es la semana que tu atleta está haciendo ahora.",
  vivida: "Esta semana ya pasó.",
  hueco_en_curso:
    "Es la semana en curso y no tiene ni un entreno: tu atleta no sabe qué hacer hoy. Ponle los entrenos ya.",
  hueco_vivido:
    "Esta semana pasó sin que se le pusieran entrenos. Queda un hueco en el histórico del que tira la progresión.",
};

/** ¿Esta casilla es una de las dos anomalías? Reexporta el juicio del modelo. */
export function esEstadoAnomalo(estado: EstadoSemana): boolean {
  return ESTADOS_SEMANA_ANOMALOS.has(estado);
}

/* -------------------------------------------------------------------------- */
/* El horizonte, dicho con su origen                                          */
/* -------------------------------------------------------------------------- */

/**
 * De dónde sale el número, en las palabras del coach. NUNCA se enseña el número
 * sin esto (`doctrina-horizonte.ts`): «2 semanas» certifica, «2 semanas
 * (doctrina)» informa.
 */
export const ETIQUETA_ORIGEN_HORIZONTE: Record<OrigenHorizonte, string> = {
  plan: "este plan",
  atleta: "este atleta",
  doctrina: "doctrina",
};

/** «2 semanas» / «1 semana». */
export function textoSemanas(n: number): string {
  return n === 1 ? "1 semana" : `${n} semanas`;
}

/**
 * La frase del horizonte, con su origen SIEMPRE pegado:
 * «Entrenos puestos con 2 semanas de antelación (doctrina)».
 */
export function describirHorizonte(horizonte: Horizonte): string {
  return `Entrenos puestos con ${textoSemanas(horizonte.semanas)} de antelación (${
    ETIQUETA_ORIGEN_HORIZONTE[horizonte.origen]
  })`;
}

/**
 * Cuántas semanas faltan para que la semana con este `offset` entre en el
 * horizonte (y por tanto se le escriban los entrenos). 0 = ya está dentro.
 *
 * El horizonte cubre `offset ∈ [0, semanas − 1]`, así que la espera es
 * `offset − (semanas − 1)`. Una semana ya vivida o en curso devuelve 0.
 */
export function semanasHastaElHorizonte(
  offset: number,
  horizonteSemanas: number,
): number {
  return Math.max(0, offset - (horizonteSemanas - 1));
}

/**
 * Cuándo le tocará a esta semana, dicho sin alarma. Devuelve `null` cuando ya
 * está dentro del horizonte: no hay nada que prometer.
 */
export function describirCuandoEntraEnHorizonte(
  offset: number,
  horizonteSemanas: number,
): string | null {
  const faltan = semanasHastaElHorizonte(offset, horizonteSemanas);
  if (faltan <= 0) return null;
  if (faltan === 1) return "Le toca la semana que viene";
  return `Le toca dentro de ${textoSemanas(faltan)}`;
}

/* -------------------------------------------------------------------------- */
/* El recuento de la cabecera del plan                                        */
/* -------------------------------------------------------------------------- */

export interface RecuentoSemanas {
  total: number;
  /** Materializadas + en curso + vividas: todo lo que tiene entrenos escritos. */
  conEntrenos: number;
  /** Las `sembrada`: volumen y zonas sí, entrenos todavía no. */
  previstas: number;
  /** `hueco_en_curso` + `hueco_vivido`. */
  anomalas: number;
}

export function contarEstadosDeSemana(
  estados: Iterable<EstadoSemana>,
): RecuentoSemanas {
  let total = 0;
  let conEntrenos = 0;
  let previstas = 0;
  let anomalas = 0;
  for (const e of estados) {
    total += 1;
    if (e === "sembrada") previstas += 1;
    else if (esEstadoAnomalo(e)) anomalas += 1;
    else conEntrenos += 1;
  }
  return { total, conEntrenos, previstas, anomalas };
}

/**
 * «38 semanas · 3 con entrenos · 35 previstas» — y el tramo de anomalías solo
 * si las hay, porque un «· 0 sin entrenos» permanente enseñaría a ignorarlo.
 */
export function describirRecuentoSemanas(r: RecuentoSemanas): string {
  const partes = [
    textoSemanas(r.total),
    `${r.conEntrenos} con entrenos`,
    `${r.previstas} ${r.previstas === 1 ? "prevista" : "previstas"}`,
  ];
  if (r.anomalas > 0) {
    partes.push(`${r.anomalas} sin entrenos`);
  }
  return partes.join(" · ");
}
