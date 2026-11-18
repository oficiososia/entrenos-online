// ESPEJO de entrenos-atleta/lib/mapa/proveedores.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * DE DÓNDE SALE EL MAPA (decisión del dueño, 18-nov-2026): el dibujo base, de
 * OpenFreeMap; el relieve, de Mapterhorn. Los dos son gratis, permiten el uso
 * comercial y no piden clave; ninguno tiene SLA, así que cambiar de proveedor
 * tiene que ser cambiar ESTE fichero y nada más (plan B: PMTiles propios,
 * `docs/specs/mis-rutas/FASE2-MAPA-3D.md` §6.2 en entrenos-online).
 *
 * La atribución la trae cada fuente y MapLibre la pinta sola en el mapa: la de
 * OpenFreeMap / OpenMapTiles / OpenStreetMap siempre, y «© Mapterhorn» (enlace a
 * su página de fuentes: el MDT de España es CC BY 4.0 de scne.es; el resto,
 * Copernicus) mientras el relieve está encendido.
 *
 * Lo usa `components/mapa/mapa-base.tsx`, la única pieza que pinta un mapa.
 */

/** Los estilos de OpenFreeMap que usa la app. */
export const ESTILOS_DEL_MAPA = {
  /** Calles y caminos con todo su detalle: el mapa de UN recorrido. */
  calles: "https://tiles.openfreemap.org/styles/liberty",
  /** Gris claro, casi sin color: debajo de muchas trazas a la vez. */
  claro: "https://tiles.openfreemap.org/styles/positron",
} as const;

export type EstiloDelMapa = keyof typeof ESTILOS_DEL_MAPA;

/** El relieve (DEM en teselas WebP, codificación Terrarium): su TileJSON. */
export const RELIEVE_TILEJSON = "https://tiles.mapterhorn.com/tilejson.json";

/**
 * Cómo se ve el 3D. Valores nuestros, prudentes con la memoria de un móvil
 * (iOS mata pestañas con muchas texturas): poca exageración, inclinación
 * moderada y como mucho 2 píxeles de pantalla por píxel CSS.
 */
export const RELIEVE = {
  exageracion: 1.3,
  inclinacion: 55,
  inclinacionMax: 60,
  pixelRatioMax: 2,
} as const;

/** El zoom más cercano: más allá no hay más detalle en el dibujo base. */
export const ZOOM_MAXIMO = 17;
