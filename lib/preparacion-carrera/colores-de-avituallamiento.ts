/**
 * LOS COLORES DE LOS AVITUALLAMIENTOS, en UN sitio: el perfil de desnivel, la regla de
 * km, la leyenda y el mapa del recorrido (MAPA-RECORRIDO.md §3) pintan cada puesto
 * con el mismo color. Un puesto con geles es latón; uno con sólido (y sin geles), azul
 * del entrenador; uno con solo agua o isotónica, el agua.
 *
 * Lo usan `components/preparacion-carrera/guia-carrera.tsx` y
 * `lib/preparacion-carrera/mapa/plano.ts`. ESPEJO idéntico en entrenos-atleta.
 */

export const COLORES_DEL_PUESTO = {
  /** Agua o isotónica (el `--agua` de la guía). */
  agua: "#0891b2",
  /** Con sólido (el `--coach`). */
  solido: "#2a4a7a",
  /** Con geles (el `--laton`). */
  gel: "#b08a4a",
} as const;

export type ColorDelPuesto = keyof typeof COLORES_DEL_PUESTO;

/** La clase de color de un puesto por lo que da (los geles mandan sobre el sólido). */
export const claseDeColorDelPuesto = (clases: readonly string[]): ColorDelPuesto => (clases.includes("gel") ? "gel" : clases.includes("solido") ? "solido" : "agua");

export const colorDelPuesto = (clases: readonly string[]): string => COLORES_DEL_PUESTO[claseDeColorDelPuesto(clases)];
