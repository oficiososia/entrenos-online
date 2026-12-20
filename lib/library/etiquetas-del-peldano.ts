/**
 * LAS ETIQUETAS DE UN PELDAÑO — un solo sistema para toda la biblioteca
 * (fase 7, 20-dic): Tuyo · De la máquina · En uso · Bloqueado · Nuevo, y
 * «No cabe» / «Este» para la bajada a otros niveles.
 *
 * Qué hace: dice qué etiquetas lleva un peldaño guardado
 * (`etiquetasDelPeldano`) y qué etiqueta lleva cada sitio de la bajada
 * (`ETIQUETA_DEL_SITIO`). Las palabras viven SOLO aquí. Puro: sin BD.
 *
 * Quién lo llama: la chapa `components/library/etiqueta-del-peldano.tsx`, que
 * pintan las tarjetas del bloque (`rejilla-derivada.tsx`) y la ventana
 * «Meter un entreno» (`ventana-entreno/bajar-a-otros-niveles.tsx`).
 */

import type { AccionDeNivel } from "@/lib/library/derivar/diez-niveles";

export type EtiquetaDelPeldano = "tuyo" | "maquina" | "en_uso" | "bloqueado" | "nuevo" | "no_cabe" | "este";

/** Las palabras, tal como se leen en pantalla. */
export const TEXTO_DE_ETIQUETA: Readonly<Record<EtiquetaDelPeldano, string>> = {
  tuyo: "Tuyo",
  maquina: "De la máquina",
  en_uso: "En uso",
  bloqueado: "Bloqueado",
  nuevo: "Nuevo",
  no_cabe: "No cabe",
  este: "Este",
};

/** Las etiquetas de un peldaño guardado, en el orden en que se pintan. */
export function etiquetasDelPeldano(p: { maquina: boolean; enUso: boolean; bloqueado: boolean }): EtiquetaDelPeldano[] {
  const out: EtiquetaDelPeldano[] = [p.maquina ? "maquina" : "tuyo"];
  if (p.enUso) out.push("en_uso");
  if (p.bloqueado) out.push("bloqueado");
  return out;
}

/** La etiqueta de cada sitio al bajar un peldaño a otros niveles. */
export const ETIQUETA_DEL_SITIO: Readonly<Record<AccionDeNivel, EtiquetaDelPeldano>> = {
  semilla: "este",
  escribir: "nuevo",
  sustituir: "nuevo",
  suyo: "tuyo",
  bloqueado: "bloqueado",
  ocupado_maquina: "maquina",
  sin_derivada: "no_cabe",
};
