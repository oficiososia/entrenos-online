/**
 * forma-del-plan-queries.ts — LA LECTURA de la forma del plan de uno o varios
 * atletas: `leerMapasDeAtletas` (la del mapa de temporada, en tanda) y su
 * composición pura (`formaDelPlanLeido`, forma-del-plan.ts). Ninguna lectura
 * propia, y solo lo que la forma necesita (`soloForma`).
 *
 * Lo llaman `fetch-foto-core.ts` (las filas TSB/CTL/rampa/ACWR de la Foto,
 * editable y de solo lectura), la página del análisis
 * (`app/(app)/athletes/[id]/analysis/page.tsx`, la carga del PMC previsto) y el
 * roster (`lib/athletes/roster-queries.ts`, el camino «previsto» de las
 * señales, en UNA tanda para todos los atletas que lo necesitan).
 *
 * Estados explícitos: `ok` (con su mapa), `sin_plan` (el atleta no tiene plan
 * que proyectar) y `error` (la lectura falló: nunca se pinta como «sin forma»).
 */
import "server-only";

import type { SerieGlobal } from "./ctl-de-hoy";
import { formaDelPlanLeido, type FormaDelPlanLeida } from "./forma-del-plan";
import type { SupabaseLike } from "./mapa-temporada/casillas-queries";
import { leerMapasDeAtletas, type OpcionesDeLectura } from "./mapa-temporada/fuente-del-atleta-queries";

export type { FormaDelPlanLeida } from "./forma-del-plan";

/**
 * La forma del plan `planId` del atleta (o, sin él, el que cubre hoy o el más
 * reciente: `planElegido`). Con `pmc`, no se vuelve a leer ni calcular su
 * PMC (`null` = su lectura ya falló). Nunca lanza.
 */
export async function leerFormaDelPlan(
  supabase: SupabaseLike,
  athleteId: string,
  opts: { planId?: string | null; hoy?: string; pmc?: SerieGlobal | null; puestoHasta?: string | null } = {},
): Promise<FormaDelPlanLeida> {
  const { pmc, planId, ...resto } = opts;
  return (
    (
      await leerFormasDePlanes(supabase, [{ athleteId, planId }], {
        ...resto,
        ...(pmc !== undefined ? { pmcPorAtleta: new Map([[athleteId, pmc]]) } : {}),
      })
    ).get(athleteId) ?? { estado: "error", mensaje: "Error de lectura" }
  );
}

/**
 * La forma del plan de VARIOS atletas en una tanda (el roster): las mismas
 * consultas para 1 que para 20. Nunca lanza.
 */
export async function leerFormasDePlanes(
  supabase: SupabaseLike,
  pedidos: ReadonlyArray<{ athleteId: string; planId?: string | null }>,
  opts: Omit<OpcionesDeLectura, "soloForma"> = {},
): Promise<Map<string, FormaDelPlanLeida>> {
  const out = new Map<string, FormaDelPlanLeida>();
  try {
    const leidos = await leerMapasDeAtletas(supabase, pedidos, { ...opts, soloForma: true });
    for (const p of pedidos) {
      const leido = leidos.get(p.athleteId);
      out.set(p.athleteId, leido ? formaDelPlanLeido(leido) : { estado: "error", mensaje: "Error de lectura" });
    }
  } catch (err) {
    console.error("[leerFormasDePlanes]", err);
    const mensaje = err instanceof Error ? err.message : "Error de lectura";
    for (const p of pedidos) out.set(p.athleteId, { estado: "error", mensaje });
  }
  return out;
}
