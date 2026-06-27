/**
 * Util compartido: convierte el texto de un heading (H2/H3) en un ancla URL
 * estable. Lo usan a la vez (1) el constructor de citas, que enlaza a
 * `/knowledge/{id}#{ancla}`, y (2) la página de lectura del documento, que
 * pinta `<h2 id={ancla}>`. DEBEN coincidir o el enlace no salta al sitio.
 *
 * Reglas: minúsculas, sin acentos (NFD + quita diacríticos), espacios y
 * cualquier no-alfanumérico → guion, guiones colapsados y recortados.
 */
export function headingToAnchor(heading: string): string {
  return heading
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // quita acentos/diacríticos (combining marks)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-") // todo lo demás → guion
    .replace(/^-+|-+$/g, "") // recorta guiones de los extremos
    .slice(0, 80); // ancla razonablemente corta
}
