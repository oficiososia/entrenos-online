/**
 * ¿EL NOMBRE GUARDADO DICE ALGO, O ES LA COORDENADA OTRA VEZ?
 *
 * El backfill dejó nombres con la forma `Z4 · desarrollo_habilidad · N3`. Eso
 * no es un título: es la coordenada, que la pantalla ya enseña en sus insignias
 * — y encima con el código interno del objetivo, con guion bajo, a la vista del
 * entrenador.
 *
 * La regla vivía solo en `catalog-map.tsx`, así que el mapa del catálogo la
 * descartaba y la pantalla de la celda la pintaba tal cual: dos sitios diciendo
 * cosas distintas del mismo bloque. Vive aquí para que sea una.
 *
 * (Los títulos de verdad están propuestos en `scripts/eval/_titulos-propuestos.md`
 * y esperan su visto bueno. Mientras tanto, mejor no enseñar un código que
 * enseñar un nombre inventado.)
 */

/** `Z4 · desarrollo_habilidad · N3` — la coordenada disfrazada de nombre. */
export function esNombreAutogenerado(
  nombre: string | null | undefined,
  zona: string,
  codigoObjetivo: string,
): boolean {
  if (!nombre) return false;
  const prefijo = `${zona} · ${codigoObjetivo} · N`;
  return nombre.startsWith(prefijo) && /^\d{1,2}$/.test(nombre.slice(prefijo.length));
}

/** El mismo backfill deja este vestigio incluso en nombres SÍ reales. */
const SUFIJO_DE_NIVEL = /\s+N\d{1,2}$/;

/**
 * El nombre que se enseña, y si es de verdad suyo.
 *
 * `esReal: false` = no hay nombre; el llamante decide si calla o pone la
 * coordenada en palabras. Nunca se devuelve el código con guiones bajos.
 */
export function nombreParaMostrar(
  nombre: string | null | undefined,
  zona: string,
  codigoObjetivo: string,
): { texto: string | null; esReal: boolean } {
  if (nombre && !esNombreAutogenerado(nombre, zona, codigoObjetivo)) {
    const limpio = nombre.replace(SUFIJO_DE_NIVEL, "").trim();
    return { texto: limpio || nombre, esReal: true };
  }
  return { texto: null, esReal: false };
}
