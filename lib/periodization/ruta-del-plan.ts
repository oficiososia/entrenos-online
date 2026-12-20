/**
 * ruta-del-plan.ts — EL ENLACE a un plan (una periodización), en UN sitio.
 *
 * Desde el 15-oct-2026 no hay pantalla de plan aparte: «Periodización» salió
 * del menú y todo vive en Atletas. Un plan se abre donde vive su dueño:
 *   · de un ATLETA → su Temporada propia, `/temporada/atleta/<a>?plan=<id>`,
 *     o la Foto (solo lectura) en la pestaña vieja,
 *     `/athletes/<a>/temporada?vista=foto&plan=<id>` (`hrefDeVistaDelAtleta`);
 *   · de un GRUPO → su Temporada propia, `/temporada/grupo/<g>?plan=<id>`;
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
  // El mapa abre la Temporada propia (rediseño 20-dic-2026, fase 1); la Foto
  // sigue en la pestaña vieja hasta la limpieza.
  if (plan.athleteId) {
    if ((opts.vista ?? "mapa") === "mapa") return `/temporada/atleta/${plan.athleteId}?plan=${plan.id}`;
    return hrefDeVistaDelAtleta(plan.athleteId, plan.id, opts.vista ?? "mapa");
  }
  if (plan.groupId) return `/temporada/grupo/${plan.groupId}?plan=${plan.id}`;
  return RUTA_TEMPORADA_DEL_EQUIPO;
}
