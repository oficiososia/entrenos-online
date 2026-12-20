/**
 * viaje-de-celda.ts — El NOMBRE del elemento compartido entre la celda de la
 * matriz (`components/library/catalog-map.tsx`) y la cabecera de su pantalla
 * (`components/library/cell-levels-screen.tsx`): con el mismo nombre en los
 * dos `<ViewTransition>`, la celda viaja a su sitio al abrirla. Puro.
 */
export function nombreDeViajeDeCelda(disc: string, zone: string, objCode: string): string {
  return `celda-${disc}-${zone}-${objCode}`.replace(/[^A-Za-z0-9_-]/g, "_");
}
