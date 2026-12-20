/**
 * El nombre viejo de la ventana «Meter un entreno».
 *
 * El panel lateral que vivía aquí se retiró en la fase 10 del rediseño
 * (20-dic): la única puerta para meter un entreno es la ventana centrada
 * (`components/library/ventana-entreno/ventana-de-entreno.tsx`), que hace lo
 * mismo, también desde la planificación (`onEscrito`).
 *
 * Este fichero solo queda porque «Escribir otro» de la planificación
 * (`components/periodization/escribir-otro-peldano.tsx`, de otra sesión) y los
 * `vi.mock` de sus tests importan este camino. Cuando esa pantalla importe la
 * ventana directamente, se borra.
 */

export { VentanaDeEntreno as EscribirEntrenoPanel } from "@/components/library/ventana-entreno/ventana-de-entreno";

export type {
  CasillaTocada,
  CoordenadaFija,
  OrigenDelTexto,
  PeldanoEscritoEnElPanel,
  PeticionDeEscribir,
} from "@/components/library/ventana-entreno/tipos";
