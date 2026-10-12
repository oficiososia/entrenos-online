/**
 * Estado del menú lateral de la app del entrenador — módulo puro (sin
 * "use client") para que lo lean a la vez el layout de servidor
 * (`app/(app)/layout.tsx`, que lee la cookie y pinta el primer render ya en su
 * estado) y el proveedor de cliente (`sidebar-collapse-provider.tsx`, que la
 * escribe al plegar/desplegar).
 *
 * Tres estados, no dos:
 *  - `auto` (por defecto, sin preferencia guardada): DESPLEGADO desde 1280 px
 *    de ancho y PLEGADO A ICONOS entre 1024 y 1279 px. Es el caso del iPad
 *    Pro de 13" en vertical (1024 px): con el lateral entero el contenido se
 *    quedaría en 784 px; con el carril, en 944 px. En horizontal (1366 px)
 *    cabe entero. Lo decide CSS (variante `riel:` de `app/globals.css`), así
 *    que no hay salto al hidratar.
 *  - `plegado` / `desplegado`: lo que el entrenador eligió con el botón, en
 *    cualquier ancho de escritorio.
 *
 * Por debajo de 1024 px el lateral no existe como columna: se abre como cajón
 * desde la barrita móvil (`mobile-sidebar.tsx`).
 *
 * Se guarda en COOKIE y no en localStorage a propósito: el servidor la lee y
 * el primer HTML ya sale con el lateral como lo dejó; con localStorage el
 * lateral se pintaba desplegado y saltaba a plegado al hidratar.
 */

export type EstadoLateral = "auto" | "plegado" | "desplegado";

export const COOKIE_LATERAL = "lateral";

/** Lo que venga de la cookie (o nada) convertido a un estado válido. */
export function leerEstadoLateral(valor: string | undefined | null): EstadoLateral {
  return valor === "plegado" || valor === "desplegado" ? valor : "auto";
}

/**
 * Media query del tramo en que `auto` pinta el carril. Tiene que coincidir con
 * la variante `riel:` de `app/globals.css` (64rem = lg, 80rem = xl).
 */
export const MEDIA_RIEL_AUTO = "(min-width: 64rem) and (max-width: 79.98rem)";

/** Media query del escritorio: por debajo, el lateral es un cajón. */
export const MEDIA_ESCRITORIO = "(min-width: 64rem)";

/**
 * Si el lateral se está viendo como carril de iconos, dados el estado y el
 * ancho. Pura para poder probarla sin navegador.
 */
export function seVeComoRiel(
  estado: EstadoLateral,
  esEscritorio: boolean,
  enTramoAuto: boolean,
): boolean {
  if (!esEscritorio) return false;
  if (estado === "plegado") return true;
  if (estado === "desplegado") return false;
  return enTramoAuto;
}
