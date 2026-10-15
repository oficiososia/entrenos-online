/**
 * vista-de-atletas.ts — LA VISTA de `/athletes` (`?vista=`): la lista de
 * siempre (con la sección de grupos) o la TEMPORADA del equipo (una fila por
 * atleta, una columna por semana: `components/periodization/equipo/`).
 *
 * La vista va en la URL para poder volver a ella y se resuelve en el servidor:
 * solo se lee la temporada del equipo cuando se pide. Sin `?vista=` (o con un
 * valor que no es de aquí) manda la lista. Puro, sin `server-only`: lo usan la
 * página y el conmutador (`components/athletes/vista-de-atletas.tsx`).
 */

export const VISTA_PARAM = "vista";
export const VISTAS_DE_ATLETAS = ["lista", "temporada"] as const;
export type VistaDeAtletas = (typeof VISTAS_DE_ATLETAS)[number];

type Crudo = Record<string, string | string[] | undefined>;

export function esVistaDeAtletas(v: unknown): v is VistaDeAtletas {
  return typeof v === "string" && (VISTAS_DE_ATLETAS as readonly string[]).includes(v);
}

/** La vista pedida en `searchParams`; la lista si no hay o no es de aquí. */
export function parseVistaDeAtletas(raw: Crudo): VistaDeAtletas {
  const v = raw[VISTA_PARAM];
  const primero = Array.isArray(v) ? v[0] : v;
  return esVistaDeAtletas(primero) ? primero : "lista";
}

/**
 * El enlace a una vista, conservando los demás parámetros (`testAthletes`,
 * `q`, `active`, `grupo`…). La lista es la de por defecto: no lleva `?vista=`.
 */
export function hrefDeVista(raw: Crudo, vista: VistaDeAtletas): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) {
    if (k === VISTA_PARAM) continue;
    const valores = Array.isArray(v) ? v : v === undefined ? [] : [v];
    for (const x of valores) p.append(k, x);
  }
  if (vista !== "lista") p.set(VISTA_PARAM, vista);
  const q = p.toString();
  return q ? `/athletes?${q}` : "/athletes";
}
