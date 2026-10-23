/**
 * ruta-del-plan.ts — EL ENLACE a un plan (una periodización), en UN sitio.
 *
 * Desde el 15-oct-2026 no hay pantalla de plan aparte: «Periodización» salió
 * del menú y todo vive en Atletas. Un plan se abre donde vive su dueño:
 *   · de un ATLETA → su temporada, `/athletes/<a>/temporada?plan=<id>` (el
 *     mapa, donde se edita) o `?vista=foto&plan=<id>` (la Foto, de solo
 *     lectura) — el mismo enlace que su conmutador «Mapa · Foto»
 *     (`hrefDeVistaDelAtleta`);
 *   · de un GRUPO → su ficha, pestaña Temporada:
 *     `/athletes/grupos/<g>?tab=temporada&plan=<id>`;
 *   · sin dueño conocido → la temporada del equipo (`/athletes?vista=temporada`).
 *
 * No hay alta de plan (23-oct-2026, la temporada continua): las semanas se
 * crean solas al abrir el calendario.
 *
 * Puro (cliente y servidor). Lo usan todos los enlaces a un plan (ficha del
 * atleta, inicio, buscador global, paleta de comandos, clonar, plantillas,
 * comparar) y las redirecciones de las rutas viejas `/periodization/*`
 * (`app/(app)/periodization/`).
 */

import { hrefDeVista } from "@/lib/athletes/vista-de-atletas";
import { hrefDeVistaDelAtleta, type VistaDelAtleta } from "./mapa-temporada/vista-del-atleta";

/** La temporada del equipo: la vista «Temporada» de `/athletes`. */
export const RUTA_TEMPORADA_DEL_EQUIPO = hrefDeVista({}, "temporada");

export interface PlanConDueno {
  id: string;
  athleteId?: string | null;
  groupId?: string | null;
}

/** El enlace a un plan, en la pantalla de su dueño. */
export function rutaDelPlan(plan: PlanConDueno, opts: { vista?: VistaDelAtleta } = {}): string {
  if (plan.athleteId) return hrefDeVistaDelAtleta(plan.athleteId, plan.id, opts.vista ?? "mapa");
  if (plan.groupId) {
    const p = new URLSearchParams({ tab: "temporada", plan: plan.id });
    return `/athletes/grupos/${plan.groupId}?${p.toString()}`;
  }
  return RUTA_TEMPORADA_DEL_EQUIPO;
}
