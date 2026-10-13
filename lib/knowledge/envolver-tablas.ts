/**
 * Envuelve cada `<table>` del HTML de un documento de la base de conocimiento
 * en un `<div class="md-tabla">` para que una tabla ancha tenga su PROPIO
 * scroll horizontal en vez de empujar toda la página (iPad vertical: 1024 px).
 *
 * El envoltorio no cambia nada con ratón en una tabla que cabe: la tabla sigue
 * al 100 % del ancho y el `overflow-x: auto` del envoltorio (en `globals.css`,
 * `.markdown-preview .md-tabla`) solo actúa cuando no cabe.
 *
 * Lo llaman las dos vistas del mismo markdown: leer un documento
 * (`app/(app)/knowledge/[id]/page.tsx`) y la vista previa del editor
 * (`app/(app)/knowledge/editor-client.tsx`). Va DESPUÉS de sanear: el HTML que
 * recibe ya es seguro y aquí solo se añade un `div` fijo.
 */
export function envolverTablas(html: string): string {
  return html
    .replace(/<table(\s|>)/g, '<div class="md-tabla"><table$1')
    .replace(/<\/table>/g, "</table></div>");
}
