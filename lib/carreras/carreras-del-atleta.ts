/**
 * carreras-del-atleta.ts — Cada carrera de SU GRUPO vista desde la ficha de un
 * atleta, para cambiarla UNA A UNA: ¿va o no va? y ¿con qué prioridad PARA ÉL?
 * Pura: sin BD. La usa `app/(app)/athletes/[id]/page.tsx` (que pinta
 * `components/carreras/carreras-del-grupo-del-atleta.tsx`).
 *
 * ── POR QUÉ ─────────────────────────────────────────────────────────────────
 * «Objetivos propios» era un interruptor de todo o nada («no heredar las
 * carreras del grupo»). El entrenador respondió (14-oct-2026) «pues se pueden
 * cambiar»: carrera a carrera. No hay un concepto nuevo: es la MISMA regla de
 * `carrerasEfectivas` (carreras-efectivas.ts), leída al revés para cada
 * carrera del grupo:
 *   · `va_con_el_grupo` — la hereda tal cual (la prioridad del grupo);
 *   · `va_con_la_suya`  — está apuntado él: su participación manda (su
 *     prioridad, sus días, su plan);
 *   · `no_va`           — su BAJA (`participa = false`).
 */

import { esLaMismaCarrera, type FilaDeParticipacion } from "./carreras-efectivas";

export type Prioridad = "A" | "B" | "C";

export interface FilaParaFicha extends FilaDeParticipacion {
  id: string;
  name: string;
  event_date: string;
  priority: string;
}

export interface CarreraDelGrupoParaElAtleta {
  /** La participación del GRUPO en esa carrera. */
  grupoParticipacionId: string;
  carreraId: string | null;
  nombre: string;
  fecha: string;
  prioridadDelGrupo: Prioridad;
  estado: "va_con_el_grupo" | "va_con_la_suya" | "no_va";
  /** Su participación (apuntado él o su baja), si la tiene. */
  suParticipacionId: string | null;
  /** La prioridad que cuenta PARA ÉL (null si no va). */
  prioridad: Prioridad | null;
  /** Su participación es la carrera de un plan suyo: no se le puede quitar ni dar de baja aquí. */
  conPlan: boolean;
}

function prioridad(p: string | null | undefined): Prioridad {
  return p === "A" || p === "B" ? p : "C";
}

/**
 * Las carreras de su grupo, cada una con lo que vale PARA ÉL, por fecha. PURA.
 * `delGrupo`: las participaciones del grupo; `propias`: las suyas, con bajas.
 */
export function carrerasDelGrupoParaElAtleta(
  delGrupo: readonly FilaParaFicha[],
  propias: readonly FilaParaFicha[],
): CarreraDelGrupoParaElAtleta[] {
  return delGrupo
    .filter((g) => g.participa !== false)
    .map((g) => {
      const suya = propias.find((p) => esLaMismaCarrera(p, g)) ?? null;
      const base = {
        grupoParticipacionId: g.id,
        carreraId: g.carrera_id ?? null,
        nombre: g.name,
        fecha: g.event_date,
        prioridadDelGrupo: prioridad(g.priority),
        suParticipacionId: suya?.id ?? null,
        conPlan: suya?.periodization_id != null,
      };
      if (!suya) return { ...base, estado: "va_con_el_grupo" as const, prioridad: prioridad(g.priority) };
      if (suya.participa === false) return { ...base, estado: "no_va" as const, prioridad: null };
      return { ...base, estado: "va_con_la_suya" as const, prioridad: prioridad(suya.priority) };
    })
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, "es"));
}
