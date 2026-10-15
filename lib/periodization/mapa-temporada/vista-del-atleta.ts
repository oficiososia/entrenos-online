/**
 * vista-del-atleta.ts — LA VISTA de `/athletes/[id]/temporada` (`?vista=`): el
 * MAPA de temporada (por defecto: se planifica) o la FOTO del plan en solo
 * lectura (`?vista=foto`, la que abre tocar al atleta en la tabla del equipo).
 * La vista va en la URL y la resuelve el servidor: la Foto solo se lee cuando
 * se pide. Puro: lo usan la página y su conmutador «Mapa · Foto».
 */

export const VISTAS_DEL_ATLETA = ["mapa", "foto"] as const;
export type VistaDelAtleta = (typeof VISTAS_DEL_ATLETA)[number];

/** La vista pedida; el mapa si no hay o no es de aquí. */
export function parseVistaDelAtleta(v: string | string[] | undefined): VistaDelAtleta {
  const primero = Array.isArray(v) ? v[0] : v;
  return primero === "foto" ? "foto" : "mapa";
}

/** El enlace a una vista del plan `planId`: `?plan=<id>` o `?vista=foto&plan=<id>`. */
export function hrefDeVistaDelAtleta(athleteId: string, planId: string, vista: VistaDelAtleta): string {
  const p = new URLSearchParams();
  if (vista === "foto") p.set("vista", "foto");
  p.set("plan", planId);
  return `/athletes/${athleteId}/temporada?${p.toString()}`;
}
