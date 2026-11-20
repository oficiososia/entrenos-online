/**
 * censo-fecha.ts — qué líneas de `docs/biblioteca/INVENTARIO.md` son «la fecha».
 *
 * El generador (`scripts/eval/inventario-biblioteca.ts`) sella el día en dos
 * sitios: «Última pasada: **AAAA-MM-DD**» y «cierto **el AAAA-MM-DD**». Esa
 * fecha NO es contenido: cambia cada medianoche aunque el código sea el mismo.
 * Si el `--check` la comparase, el censo «caducaría» solo cada día y la medida
 * de salud (`deriva-inventario.ts`, que llama a ese `--check`) saldría roja sin
 * que nadie hubiera tocado nada, tapando regresiones reales.
 *
 * Una única fuente de verdad: el generador estampa con `sellarFecha` y el
 * `--check` compara con `sinFechaDelCenso`; ambos usan el MISMO patrón, así que
 * no pueden desincronizarse. Lo usa solo el generador; puro, sin E/S.
 */

/** Las dos marcas de fecha del documento: «Última pasada: **…**» y «cierto **el …**». */
const MARCA_FECHA = /(Última pasada: |cierto )\*\*(el )?\d{4}-\d{2}-\d{2}\*\*/g;

/** Sustituye la fecha de cada marca por un marcador fijo, para comparar solo el contenido. */
export function sinFechaDelCenso(documento: string): string {
  return documento.replace(MARCA_FECHA, "$1**$2<fecha>**");
}

/** Texto de la marca de fecha que estampa el generador. `conEl` = variante «cierto **el …**». */
export function marcaFecha(hoy: string, conEl = false): string {
  return `**${conEl ? "el " : ""}${hoy}**`;
}
