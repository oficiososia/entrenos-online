/**
 * horas-del-bloque.ts — LA regla de las horas semanales objetivo de un bloque.
 *
 * Hay UN concepto («cuántas horas a la semana entrena este atleta en este
 * bloque») con dos sitios que lo guardan a dos niveles distintos:
 *
 *   · `athletes.weekly_hours_target`   — el valor POR DEFECTO, de la ficha.
 *   · `mesocycles.weekly_hours_target` — el OVERRIDE de un bloque concreto.
 *     NULL = el bloque HEREDA el de la ficha.
 *
 * Es el mismo patrón que el limitador (`resolveEffectiveLimiterDiscipline`) y
 * que el modo de bloque (`resolveEffectiveBlockMode`). Hasta el 12-oct la
 * pantalla ya lo pintaba así —mesocycle-bar.tsx: «Ahora hereda las horas/semana
 * del atleta»— y la IA y la cabina también, pero el MOTOR (seedPlanVolumeCore)
 * leía solo la ficha: el entrenador fijaba 12 h en un bloque, la pantalla le
 * decía 12 h y el volumen sembrado salía con las 9 de la ficha. Se eligió
 * cablearlo y no retirarlo porque la doctrina lo pide —un bloque de base y uno
 * específico no tienen por qué tener el mismo presupuesto— y porque toda la
 * interfaz ya lo ofrecía.
 *
 * QUIÉN LA LLAMA (todos, nadie reescribe el `??`): el sembrado de volumen
 * (seed-plan-volume-core.ts), los avisos de la foto (foto-fill-core.ts →
 * plan-warnings.ts), la cabina del plan (plan-cockpit.ts), las listas de
 * planes (queries.ts), la barra del bloque (mesocycle-bar.tsx), las tools de
 * la IA (lib/ai/tools.ts) y el MCP (lib/mcp/plan.ts).
 *
 * Pura, sin BD y sin `"use client"`/`"server-only"`: la importan componentes de
 * cliente y código de servidor.
 */

/** Quién dictó las horas: el bloque (override) o la ficha del atleta (por defecto). */
export type OrigenHorasDelBloque = "bloque" | "atleta";

export interface HorasDelBloque {
  /** Horas semanales objetivo efectivas. `null` = no las dice nadie (el motor asumirá y avisará). */
  horas: number | null;
  /** `null` cuando `horas` es `null`. */
  origen: OrigenHorasDelBloque | null;
}

function esHoras(v: number | null | undefined): v is number {
  return v != null && Number.isFinite(v) && v >= 0;
}

/**
 * Horas efectivas de un bloque: las suyas si las fijó el entrenador y, si no,
 * las de la ficha del atleta. El 0 es un valor DECLARADO (las dos columnas lo
 * admiten: un bloque de parada); un negativo o un no finito cuenta como «no
 * fijado» — un dato roto no debe ganar.
 */
export function horasDelBloque(
  horasDelMesociclo: number | null | undefined,
  horasDeLaFicha: number | null | undefined,
): HorasDelBloque {
  if (esHoras(horasDelMesociclo)) return { horas: horasDelMesociclo, origen: "bloque" };
  if (esHoras(horasDeLaFicha)) return { horas: horasDeLaFicha, origen: "atleta" };
  return { horas: null, origen: null };
}
