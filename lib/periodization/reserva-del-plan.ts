/**
 * reserva-del-plan.ts — DÓNDE SALEN las funciones en reserva de UN plan
 * (lib/ajustes/funciones-en-reserva.ts) cuando el entrenador las enciende.
 *
 * Desde el 15-oct-2026 no hay pantalla de plan: la temporada del atleta
 * (`/athletes/[id]/temporada`) lleva en su cabecera un menú «Más» con una
 * entrada por cada función encendida. Casi todas abren su sección de
 * `/athletes/[id]/temporada/reserva?plan=<id>` (una página que solo pinta las
 * encendidas); «Comparar atletas» abre `/periodization/comparar` con este
 * plan ya elegido. La fila «Test» no va aquí: sale en la propia Foto.
 *
 * Puro. Lo usan la página de la temporada (el menú), la de reserva (qué
 * secciones pinta) y sus tests.
 */

import {
  FUNCIONES_EN_RESERVA,
  type ClaveFuncionEnReserva,
} from "@/lib/ajustes/funciones-en-reserva";

/** Las secciones de la página de reserva de un plan, en el orden en que se pintan. */
export const SECCIONES_DE_RESERVA_DEL_PLAN = [
  "objetivos_bloques",
  "individualizacion",
  "cuentame_temporada",
  "por_validar",
  "motor_foto",
  "generar_semanas_ia",
  "avisos_por_semana",
  "plantillas",
  "clonar_plan",
] as const satisfies readonly ClaveFuncionEnReserva[];

export type SeccionDeReservaDelPlan = (typeof SECCIONES_DE_RESERVA_DEL_PLAN)[number];

export interface EntradaDeReserva {
  clave: ClaveFuncionEnReserva;
  etiqueta: string;
  href: string;
}

function nombre(clave: ClaveFuncionEnReserva): string {
  return FUNCIONES_EN_RESERVA.find((f) => f.clave === clave)?.nombre ?? clave;
}

/** La página de reserva del plan, o una de sus secciones. */
export function rutaDeReservaDelPlan(athleteId: string, planId: string, seccion?: SeccionDeReservaDelPlan): string {
  const p = new URLSearchParams({ plan: planId });
  return `/athletes/${athleteId}/temporada/reserva?${p.toString()}${seccion ? `#${seccion}` : ""}`;
}

/** Las secciones encendidas, en su orden. */
export function seccionesEncendidas(visibles: readonly ClaveFuncionEnReserva[]): SeccionDeReservaDelPlan[] {
  return SECCIONES_DE_RESERVA_DEL_PLAN.filter((c) => visibles.includes(c));
}

/** Las entradas del menú «Más» de la temporada de un atleta con el plan `planId` abierto. */
export function entradasDelMas(
  visibles: readonly ClaveFuncionEnReserva[],
  athleteId: string,
  planId: string,
): EntradaDeReserva[] {
  const entradas: EntradaDeReserva[] = seccionesEncendidas(visibles).map((clave) => ({
    clave,
    etiqueta: nombre(clave),
    href: rutaDeReservaDelPlan(athleteId, planId, clave),
  }));
  if (visibles.includes("comparar_atletas")) {
    entradas.push({
      clave: "comparar_atletas",
      etiqueta: nombre("comparar_atletas"),
      href: `/periodization/comparar?${new URLSearchParams({ ids: planId }).toString()}`,
    });
  }
  return entradas;
}
