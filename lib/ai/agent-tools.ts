/**
 * Conjuntos de NOMBRES de tools por categoría de agente.
 *
 * FUENTE ÚNICA de qué puede invocar cada agente. El único importador directo es
 * `lib/ai/agent-router.ts`, que los compone en `agentToolNames(id)`; de ahí
 * beben los dos consumidores reales, y por eso no pueden divergir:
 *   - `app/api/chat/route.ts` → `selectTools(agent)` filtra `chatTools` con ellos.
 *   - `app/(app)/agentes/page.tsx` → le enseña al coach esa MISMA lista.
 *
 * Un nombre que se añada aquí sin tool en `chatTools` (o al revés) deja la
 * pantalla `/agentes` mintiendo sobre lo que el agente sabe hacer: lo cubre
 * `lib/ai/agent-router.test.ts`, que cruza los conjuntos contra `chatTools`.
 *
 * Y `TOOLS_EN_RESERVA` (abajo) dice qué tools solo existen con una función en
 * reserva encendida (lib/ajustes/funciones-en-reserva.ts).
 */

import type { ClaveFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva";

export const PLANNING_ONLY_TOOLS = new Set([
  "get_active_methodology",
  "list_my_athletes",
  "get_athlete_profile",
  "get_active_periodization",
  "summarize_microcycle",
  "propose_assignment",
  "propose_session",
  "propose_microcycle_plan",
  "list_recent_assignments",
  "get_mesocycle_targets",
  "cancel_proposals_in_batch",
  "shape_foto_distribution",
  "adjust_plan_volume",
  "adjust_global_volume",
  "adjust_microcycle_load",
  "set_period_objective",
  "set_inverse",
  "compose_mesocycle",
]);

/**
 * Tools del copiloto que ESCRIBEN la estructura del plan —bloques, semanas,
 * tipo de semana, horas y % por zona— por fuera del mapa de temporada, que es
 * el único editor de bloques y semanas por defecto (`escribirCambiosDeBloques`,
 * lib/periodization/mapa-temporada/escribir-cambios.ts). Cada una va detrás
 * de la función en reserva de la pantalla que hace lo mismo; apagada (lo de
 * siempre): el agente no la tiene (`agentToolNames`), `/agentes` no la enseña
 * y la action que aplica su tarjeta la rechaza (`exigirFuncionEnReserva`,
 * también para las tarjetas viejas que quedan en el historial del chat).
 *
 * Las demás tools de planificación no tocan la estructura: leen, o dejan
 * PROPUESTAS de sesiones (`ai_workout_proposals`) que entran en las semanas
 * que ya existen.
 */
export const TOOLS_EN_RESERVA: Readonly<Record<string, ClaveFuncionEnReserva>> = {
  // Motor de la Foto: % por zona, horas por disciplina, ajuste global, tipo
  // de semana (AJUSTE/CARGA/REC/IMPACTO/RECU en `microcycles.microcycle_type`,
  // la misma columna que la fila «Tipo» del mapa) y periodización inversa.
  shape_foto_distribution: "motor_foto",
  adjust_plan_volume: "motor_foto",
  adjust_global_volume: "motor_foto",
  adjust_microcycle_load: "motor_foto",
  set_inverse: "motor_foto",
  // Un objetivo en texto libre por tramo de semanas (`period_objectives` y,
  // al aceptarlo, los % por zona del tramo).
  set_period_objective: "objetivos_periodo",
  // Crea un BLOQUE nuevo con sus semanas: el «¿Te falta un bloque?» de
  // Objetivos de los bloques.
  compose_mesocycle: "objetivos_bloques",
};

/** ¿Puede tener el agente esta tool con lo que el entrenador ha encendido? */
export function toolEncendida(
  nombre: string,
  encendidas: ReadonlySet<ClaveFuncionEnReserva>,
): boolean {
  const clave = TOOLS_EN_RESERVA[nombre];
  return clave === undefined || encendidas.has(clave);
}

export const LIBRARY_ONLY_TOOLS = new Set([
  // «CRÉAME ESTO» abre el panel de escribir YA RELLENO: el copiloto no escribe
  // el entreno principal por su cuenta (el entrenador, 2026-10-14).
  "abrir_escribir_entreno",
  "create_library_piece",
  "create_library_session",
  "edit_ladder",
  // CRECER LA REJILLA (columna nueva o fila progresada). Es del agente de
  // biblioteca y no del de natación a propósito: la rejilla es de CUALQUIER
  // disciplina —la que más columnas tiene hoy es carrera— y el motor al que
  // llama (`lib/ai/cell-matrix-generator.ts`) no sabe de piscinas.
  "grow_cell_matrix",
]);

/**
 * Subagente especializado en NATACIÓN (estilo OpenSwim): genera sesiones
 * completas y variadas. El orquestador (copiloto de Biblioteca) enruta a este
 * agente los turnos de creación de entrenos de natación. Tools: natación +
 * modificación + compartidas.
 */
export const NATACION_TOOLS = new Set([
  "generate_swim_session",
  "vary_swim_session",
  "generate_swim_block",
  "vary_swim_block",
  "generate_swim_ladder",
  // Transformar un entreno PEGADO por el coach preservando su contrato
  // (volumen, zona objetivo, arquitectura) y proponer calentamientos variados
  // que se guardan asociados al bloque.
  "transform_swim_workout",
  "propose_swim_warmups",
  // Swim Pro POR PARTES: montar un bloque de técnica a partir de una carencia
  // que el entrenador ha visto, y cambiar UNA parte de la sesión dejando el
  // resto verbatim.
  "generate_swim_technique_block",
  "edit_swim_part",
]);

export const MODIFICATION_TOOLS = new Set([
  "explain_workout",
  "progress_workout",
  "generate_variation",
  "modify_workout",
]);

export const SHARED_TOOLS = new Set(["search_workouts", "search_knowledge"]);

/**
 * Verbos sobre un entreno CONCRETO del catálogo (contexto `?about=`): generan
 * una alternativa que queda COLGADA de su peldaño (migración 20260804193000)
 * hasta que el coach la promociona o la descarta. Los llevan tanto el agente
 * de biblioteca como el de natación: el router puede mandar a cualquiera de
 * los dos el turno en el que el coach habla de un peldaño clicado.
 */
export const ALTERNATIVE_TOOLS = new Set([
  "generate_workout_alternative",
  "raise_workout_volume",
]);
