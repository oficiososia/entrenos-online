/**
 * tipos.ts — EL VOCABULARIO de la retroalimentación del entrenador (fase 1,
 * docs/ia/retroalimentacion-fase1.md): dónde se le propone algo (`Punto`),
 * qué hizo con ello (`Desenlace`), por qué lo descartó (`MotivoCodigo`) y la
 * forma de lo propuesto y lo guardado de cada clase de propuesta.
 *
 * La lista de puntos y la de motivos son las MISMAS que los CHECK de
 * `decisiones_del_entrenador` (supabase/migrations/PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql):
 * un punto nuevo = ampliar las dos en el mismo paso.
 *
 * Lo usan `diferencia.ts`, `entrada.ts`, `registro-queries.ts`,
 * `caso-del-banco.ts`, los chips del descarte
 * (`components/ia/motivo-del-descarte.tsx`) y el script del banco. PURO.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";

/** Dónde se propuso (la clave del censo, §1 del diseño). */
export const PUNTOS = [
  "pedido_entreno",
  "revision_semana",
  "alternativa_hueco",
  "copiloto_biblioteca",
  "copiloto_natacion",
  "copiloto_calentamientos",
  "copiloto_plan",
  "objetivo_periodo",
  "componer_mesociclo",
  "relato_temporada",
  "lectura_ia",
  "borrador_mensaje",
  "sugeridor_hueco",
] as const;
export type Punto = (typeof PUNTOS)[number];

export type Origen = "ia" | "regla";

/**
 * Lo que hizo con la propuesta. `mostrada` = enseñada y aún sin decidir
 * (ignorar NO es rechazar: no entra en el banco y se purga a los 30 días).
 */
export const DESENLACES = ["mostrada", "aceptada", "editada", "descartada", "deshecha"] as const;
export type Desenlace = (typeof DESENLACES)[number];

/** Los botones opcionales del descarte (decisión D3 del dueño, 17-dic). */
export const MOTIVOS = [
  { codigo: "muy_duro", texto: "Muy duro" },
  { codigo: "muy_suave", texto: "Muy suave" },
  { codigo: "no_encaja", texto: "No encaja" },
  { codigo: "formato", texto: "Formato" },
  { codigo: "otro", texto: "Otro" },
] as const;
export type MotivoCodigo = (typeof MOTIVOS)[number]["codigo"];
export const CODIGOS_DE_MOTIVO = MOTIVOS.map((m) => m.codigo) as [MotivoCodigo, ...MotivoCodigo[]];

/** Tope del motivo escrito (el mismo que el CHECK). */
export const MAX_MOTIVO = 280;

/** «No usar para aprender» por fila. */
export type AlBanco = "pendiente" | "incluido" | "excluido";

/* -------------------------------------------------------------------------- */
/* Lo propuesto y lo guardado                                                  */
/* -------------------------------------------------------------------------- */

/** Un entreno en su notación, con lo que hace falta para leerlo. */
export interface EntrenoEscrito {
  texto: string;
  /** `null` o fuera de natación/ciclismo/carrera: se compara como texto. */
  disciplina: DisciplineCode | string | null;
  /** La zona de la casilla (la recuperación activa no suma trabajo). */
  zona: string | null;
}

/** Varios entrenos en orden (la escalera de «Pide un entreno», los calentamientos). */
export interface EntrenosEscritos {
  entrenos: EntrenoEscrito[];
}

/** Un hueco de una semana (`revision_semana`): su clave estable y lo que lleva. */
export interface HuecoEscrito extends EntrenoEscrito {
  clave: string;
}

/** Una semana: los huecos que la IA tocó (`revision_semana`). */
export interface SemanaEscrita {
  huecos: HuecoEscrito[];
}
