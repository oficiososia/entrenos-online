/**
 * FILTRO DE ORIGEN — «ver solo lo suyo» o «ver solo lo propuesto», en el mapa
 * del catálogo.
 *
 * ── De dónde sale ───────────────────────────────────────────────────────────
 * La columna «Origen» de la escalera (`components/library/block-ladder-view.tsx`)
 * se retiró el 2026-08-18 con una razón medida: *«3.064 de 3.416 peldaños
 * (89,7 %) tienen `source` NULL»*, o sea, una columna con la palabra «Sin
 * determinar» repetida fila tras fila. **Hoy los NULL son 0** (87,8 %
 * `coach_imported`, 11,6 % `machine_generated`, 0,6 % `unknown`): el número que
 * sostenía aquella decisión ya no existe.
 *
 * Preguntado si devolver la columna, el entrenador dijo que **no como columna**:
 * *«en vez de ocupar ancho en la tabla, un filtro para ver solo lo tuyo o solo
 * lo propuesto. Menos ruido visual y sirve para el mismo trabajo.»* Esto es ese
 * filtro.
 *
 * ── Las dos categorías son SUYAS, y son dos ─────────────────────────────────
 * «Tuyo» y «propuesto por la IA», con los `unknown` contados CON los propuestos.
 * Es la redacción que él aprobó el 2026-08-16 (*«que no haya dueños y tal; puede
 * estar si lo ha propuesto el agente o lo ha hecho el entrenador, y punto»*) y
 * la misma regla que ya aplican `catalog-map.tsx` y
 * `lib/library/procedencia-de-celda.ts`: para revisarlos, «no lo escribí yo» y
 * «no consta» son lo mismo. **No hay una tercera categoría.**
 *
 * ── Módulo PURO ─────────────────────────────────────────────────────────────
 * Sin React, sin BD, sin `server-only`. Importable desde cliente y desde
 * servidor. Es la lección de `procedencia-de-celda.ts`: un import de valor hacia
 * `matriz-celda.ts` arrastró `server-only` al bundle de cliente y la biblioteca
 * entera devolvió 500 con `tsc` limpio y los tests en verde.
 */

import type { CellProvenance } from "@/lib/library/catalog-map";

/* -------------------------------------------------------------------------- */
/* Vocabulario                                                                 */
/* -------------------------------------------------------------------------- */

/** Los tres estados del filtro. `todo` es el de partida: no oculta nada. */
export const ORIGENES = ["todo", "tuyo", "propuesto"] as const;

export type FiltroDeOrigen = (typeof ORIGENES)[number];

export const ORIGEN_POR_DEFECTO: FiltroDeOrigen = "todo";

/**
 * Lo que se lee en el botón. En sus palabras y tuteando, que es como la pantalla
 * le habla: «tuyo» y «propuesto por la IA» son las dos etiquetas que él aprobó.
 */
export const ORIGEN_ETIQUETAS: Readonly<Record<FiltroDeOrigen, string>> = {
  todo: "Todo",
  tuyo: "Tuyo",
  propuesto: "Propuesto por la IA",
};

/** La frase larga del `title` / `aria-label` de cada botón. */
export const ORIGEN_DESCRIPCIONES: Readonly<Record<FiltroDeOrigen, string>> = {
  todo: "Todas las celdas, las escribas tú o las haya propuesto la IA.",
  tuyo: "Solo las celdas donde hay algún peldaño escrito por ti.",
  propuesto:
    "Solo las celdas donde hay algún peldaño propuesto por la IA — lo que te queda por revisar.",
};

/**
 * Lee el parámetro de la URL. Cualquier cosa que no sea uno de los tres estados
 * cae en `todo`: un `?origen=` inventado no puede dejar la pantalla en blanco.
 */
export function parseFiltroDeOrigen(
  raw: string | string[] | undefined,
): FiltroDeOrigen {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (ORIGENES as readonly string[]).includes(value ?? "")
    ? (value as FiltroDeOrigen)
    : ORIGEN_POR_DEFECTO;
}

/* -------------------------------------------------------------------------- */
/* El criterio                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Cuántos peldaños de una celda son «propuestos»: los de máquina MÁS los que no
 * se pudieron determinar. Un solo sitio para esa suma, que es la regla del
 * entrenador y no una decisión de presentación.
 *
 * **`unknown` ES UN SUBCONJUNTO de `notCoach`, no un sumando.** `buildCatalogMap`
 * incrementa `notCoach` para todo lo que `isCoachOwn` niega —y un `unknown` no
 * es suyo—, así que `notCoach + unknown` cuenta dos veces lo que no consta.
 * `catalog-map.tsx` hacía justo esa suma y pintaba **«44 propuestos por la IA»
 * sobre los 22 peldaños** de natación·Z4, con un `title` que decía «44 de 22».
 * `procedencia-de-celda.ts` ya lo tenía bien (`propuestos = total − suyos`, y
 * `sinDeterminar` aparte); esto lo alinea, y la vista pasa a llamar aquí en vez
 * de rehacer la cuenta.
 */
export function propuestosDe(p: CellProvenance): number {
  return p.notCoach;
}

/** Cuántos peldaños de una celda los escribió él. */
export function suyosDe(p: CellProvenance): number {
  return p.total - propuestosDe(p);
}

/**
 * ¿Pasa esta celda el filtro?
 *
 * **El criterio es «tiene alguno», no «son todos»**, y la diferencia importa:
 * de las 475 rejillas del catálogo, 28 son MEZCLA. Con «son todos», esas 28
 * desaparecerían de las dos vistas —ni tuyas ni propuestas— y él tendría 28
 * celdas invisibles con trabajo pendiente dentro. Con «tiene alguno», una celda
 * mezclada sale en las dos, que es lo cierto: tiene material suyo *y* tiene
 * material por revisar.
 *
 * Una celda VACÍA (sin peldaños) no pasa ninguno de los dos filtros: no hay
 * material del que decir de quién es.
 */
export function celdaPasaElFiltro(
  p: CellProvenance,
  filtro: FiltroDeOrigen,
): boolean {
  if (filtro === "todo") return true;
  if (p.total === 0) return false;
  return filtro === "tuyo" ? suyosDe(p) > 0 : propuestosDe(p) > 0;
}

/* -------------------------------------------------------------------------- */
/* El contador de la cabecera                                                  */
/* -------------------------------------------------------------------------- */

export interface RecuentoDeOrigen {
  /** Coordenadas que pasan el filtro. */
  coordenadas: number;
  /** Peldaños que caen del lado del filtro dentro de las celdas que pasan. */
  peldanos: number;
  /** Peldaños totales del catálogo de esta disciplina. */
  peldanosTotales: number;
}

/**
 * Lo que la cabecera del mapa dice cuando el filtro está puesto: «110 de 768
 * peldaños en 6 coordenadas».
 *
 * El numerador de peldaños es el del LADO del filtro (los suyos si mira lo
 * suyo, los propuestos si mira lo propuesto), no «todos los peldaños de las
 * celdas que pasan»: en las 28 celdas mezcladas eso sumaría material del otro
 * lado y el número diría más de lo que hay. Verificado contra la base el
 * 2026-08-29: en natación, 658 suyos + 110 propuestos = los 768 del catálogo.
 *
 * Las coordenadas se dan SIN denominador a propósito. El honesto sería «las
 * que tienen algún peldaño» (15 en natación) y arriba, a dos centímetros, ya
 * hay otro que dice 17 —las que tienen algún BLOQUE, con peldaño o sin él—.
 * Dos denominadores parecidos y distintos en la misma línea es cómo se lee mal
 * un número que está bien.
 */
export function recuentoDeOrigen(
  provenances: readonly CellProvenance[],
  filtro: FiltroDeOrigen,
): RecuentoDeOrigen {
  let coordenadas = 0;
  let peldanos = 0;
  let peldanosTotales = 0;

  for (const p of provenances) {
    peldanosTotales += p.total;
    if (!celdaPasaElFiltro(p, filtro)) continue;
    coordenadas += 1;
    peldanos +=
      filtro === "tuyo"
        ? suyosDe(p)
        : filtro === "propuesto"
          ? propuestosDe(p)
          : p.total;
  }

  return { coordenadas, peldanos, peldanosTotales };
}
