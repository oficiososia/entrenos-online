/**
 * forma-del-plan-queries.ts — LA LECTURA de la forma del plan de un atleta:
 * `leerMapaDelAtleta` (la del mapa de temporada) y su composición pura
 * (`formaDelPlanLeido`, forma-del-plan.ts). Ninguna lectura propia.
 *
 * Lo llaman `fetch-foto-core.ts` (las filas TSB/CTL/rampa/ACWR de la Foto,
 * editable y de solo lectura), la página del análisis
 * (`app/(app)/athletes/[id]/analysis/page.tsx`, la carga del PMC previsto) y el
 * roster (`lib/athletes/roster-queries.ts`, el camino «previsto» de las señales).
 *
 * Estados explícitos: `ok` (con su mapa), `sin_plan` (el atleta no tiene plan
 * que proyectar) y `error` (la lectura falló: nunca se pinta como «sin forma»).
 */
import "server-only";

import { formaDelPlanLeido, type FormaDelPlanLeida } from "./forma-del-plan";
import type { SupabaseLike } from "./mapa-temporada/casillas-queries";
import { leerMapaDelAtleta } from "./mapa-temporada/fuente-del-atleta-queries";

export type { FormaDelPlanLeida } from "./forma-del-plan";

/**
 * La forma del plan `planId` del atleta (o, sin él, el que cubre hoy o el más
 * reciente: `planElegido`). Nunca lanza.
 */
export async function leerFormaDelPlan(
  supabase: SupabaseLike,
  athleteId: string,
  opts: { planId?: string | null; hoy?: string } = {},
): Promise<FormaDelPlanLeida> {
  try {
    const leido = await leerMapaDelAtleta(supabase, athleteId, opts);
    if (leido.estado === "error") return { estado: "error", mensaje: leido.mensaje };
    if (leido.estado === "no_existe") return { estado: "error", mensaje: "El atleta o el plan no existen" };
    return formaDelPlanLeido(leido);
  } catch (err) {
    console.error("[leerFormaDelPlan]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
