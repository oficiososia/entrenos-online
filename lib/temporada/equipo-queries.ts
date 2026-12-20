/**
 * lib/temporada/equipo-queries.ts — Lo que la Temporada del equipo lee además
 * de la tabla del equipo (`leerEquipo`, lib/periodization/equipo/equipo-queries.ts):
 *   · las temporadas de los GRUPOS en marcha o por venir, con sus bloques
 *     (`leerEstructurasGuardadas`, la misma lectura en tanda);
 *   · qué atletas reciben la temporada de su grupo (`periodizations.group_plan_id`).
 * Fail-soft: lo que falla se dice en `lecturasCaidas` y la fila sale sin ello,
 * nunca como «sin temporada» callado. Solo lectura.
 *
 * Lo llama la página `/athletes?vista=temporada`.
 */

import type { SupabaseLike } from "@/lib/periodization/mapa-temporada/casillas-queries";
import { leerEstructurasGuardadas } from "@/lib/periodization/mapa-temporada/estructura-guardada-queries";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import type { BloqueParaElAno } from "./equipo";

export interface TemporadasDeLosGrupos {
  /** grupoId → los bloques de sus temporadas (ausente = sin temporada). */
  bloquesPorGrupo: Map<string, BloqueParaElAno[]>;
  /** grupoId → su temporada en marcha o la siguiente (la que se aplica a un atleta nuevo). */
  planPorGrupo: Map<string, { id: string; inicio: string; fin: string }>;
  /** Atletas cuya temporada recibe la de su grupo. */
  siguenAlGrupo: Set<string>;
  lecturasCaidas: string[];
}

export async function leerTemporadasDeLosGrupos(
  supabase: SupabaseLike,
  args: { grupoIds: readonly string[]; atletaIds: readonly string[]; hoy: string },
): Promise<TemporadasDeLosGrupos> {
  const out: TemporadasDeLosGrupos = { bloquesPorGrupo: new Map(), planPorGrupo: new Map(), siguenAlGrupo: new Set(), lecturasCaidas: [] };
  const desde = lunesDe(args.hoy);
  try {
    const [gRes, aRes] = await Promise.all([
      args.grupoIds.length > 0
        ? supabase
            .from("periodizations")
            .select("id, start_date, end_date, group_id")
            .in("group_id", [...args.grupoIds])
            .gte("end_date", desde)
        : Promise.resolve({ data: [], error: null }),
      args.atletaIds.length > 0
        ? supabase
            .from("periodizations")
            .select("athlete_id, group_plan_id")
            .in("athlete_id", [...args.atletaIds])
            .not("group_plan_id", "is", null)
            .gte("end_date", desde)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (aRes.error) out.lecturasCaidas.push("Qué atletas siguen a su grupo");
    for (const r of (aRes.data ?? []) as Array<{ athlete_id: string | null }>) if (r.athlete_id) out.siguenAlGrupo.add(r.athlete_id);
    if (gRes.error) {
      out.lecturasCaidas.push("Las temporadas de tus grupos");
      return out;
    }
    const planes = ((gRes.data ?? []) as Array<{ id: string; start_date: string; end_date: string; group_id: string | null }>).filter(
      (p) => p.group_id,
    );
    const estructuras = await leerEstructurasGuardadas(supabase, planes, async () => ({ porSemana: new Map<string, number>(), error: null }));
    for (const p of [...planes].sort((a, b) => a.start_date.localeCompare(b.start_date))) {
      if (!out.planPorGrupo.has(p.group_id!)) out.planPorGrupo.set(p.group_id!, { id: p.id, inicio: p.start_date, fin: p.end_date });
    }
    for (const p of planes) {
      const e = estructuras.get(p.id);
      if (!e) continue;
      if (!e.ok) {
        out.lecturasCaidas.push("Una temporada de grupo");
        continue;
      }
      const lista = out.bloquesPorGrupo.get(p.group_id!) ?? [];
      for (const b of e.data.guardado.bloques) lista.push({ inicio: b.inicio, fin: b.fin, phase_code: b.phase_code, objetivo: b.objetivo });
      out.bloquesPorGrupo.set(p.group_id!, lista);
    }
    return out;
  } catch (err) {
    console.error("[leerTemporadasDeLosGrupos]", err);
    return { ...out, lecturasCaidas: [...out.lecturasCaidas, "Las temporadas de tus grupos"] };
  }
}
