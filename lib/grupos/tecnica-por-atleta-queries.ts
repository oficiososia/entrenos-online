/**
 * tecnica-por-atleta-queries.ts — LEE lo que hace falta para adaptar la técnica
 * de un nado del grupo a cada atleta (lo puro en `tecnica-por-atleta.ts`): la
 * técnica de natación de cada miembro (`athletes.tecnica_natacion`) y la del
 * grupo (`athlete_groups.tecnica_natacion`, con la propia de cada mesociclo del
 * plan, que manda en sus fechas: `tecnicaQueRigeEnLaFecha`).
 *
 * FAIL-SOFT: sin la columna (migración 20261017220000) o si algo falla, sin
 * técnica: el nado del grupo llega tal cual, como hasta hoy. Nunca lanza.
 *
 * Lo llaman `reparto-del-hueco-queries.ts` (el modal) y
 * `plan-del-grupo-queries.ts` («Aplicar»).
 */

import { leerTecnica, type TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { COLUMNA_TECNICA_NATACION } from "@/lib/athletes/tecnica-natacion-queries";

import { tecnicaQueRigeEnLaFecha, type MesocicloDelGrupo } from "./por-mesociclo";
import { leerMesociclosDelPlan } from "./por-mesociclo-queries";
import type { SupabaseLike } from "./plan-del-grupo-queries";

/** Lo leído: la de cada atleta y la del grupo en cada fecha. */
export interface TecnicasDelGrupo {
  porAtleta: ReadonlyMap<string, TecnicaNatacion | null>;
  /** La técnica que rige en el grupo un día (la del mesociclo de esa fecha, o la del grupo). */
  delGrupoEn: (fecha: string | null) => TecnicaNatacion | null;
}

export const SIN_TECNICAS: TecnicasDelGrupo = { porAtleta: new Map(), delGrupoEn: () => null };

/** La técnica de los miembros y la del grupo (con sus mesociclos si se da el plan). */
export async function leerTecnicasDelGrupo(
  supabase: SupabaseLike,
  args: { grupoId: string; athleteIds: readonly string[]; planId?: string | null },
): Promise<TecnicasDelGrupo> {
  try {
    const ids = [...new Set(args.athleteIds)];
    const [aRes, gRes, mesos] = await Promise.all([
      ids.length > 0
        ? supabase.from("athletes").select(`id, ${COLUMNA_TECNICA_NATACION}`).in("id", ids)
        : Promise.resolve({ data: [], error: null }),
      supabase.from("athlete_groups").select(COLUMNA_TECNICA_NATACION).eq("id", args.grupoId).maybeSingle(),
      args.planId ? leerMesociclosDelPlan(supabase, args.planId) : Promise.resolve(null),
    ]);
    const porAtleta = new Map<string, TecnicaNatacion | null>();
    if (!aRes.error) {
      for (const f of (aRes.data ?? []) as Array<{ id: string; tecnica_natacion?: unknown }>) porAtleta.set(f.id, leerTecnica(f.tecnica_natacion));
    }
    const base = gRes.error ? null : leerTecnica((gRes.data as { tecnica_natacion?: unknown } | null)?.tecnica_natacion);
    const lista: readonly MesocicloDelGrupo[] = mesos && mesos.estado === "ok" ? mesos.mesos : [];
    return {
      porAtleta,
      delGrupoEn: (fecha) => (fecha ? tecnicaQueRigeEnLaFecha(base, lista, fecha).tecnica : base),
    };
  } catch (e) {
    console.warn("[técnica por atleta]", e instanceof Error ? e.message : e);
    return SIN_TECNICAS;
  }
}
