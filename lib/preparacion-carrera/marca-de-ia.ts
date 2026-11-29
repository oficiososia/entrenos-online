/**
 * LA MARCA DE LA IA, legible por máquina (Reglamento de IA, art. 50.2;
 * docs/legal/preparar-carrera/VALIDACION-DATOS.md §7 y VALIDACION-SALUD-CONSUMO.md §8):
 * lo que redactó la IA va marcado en lo que se GUARDA y en lo que se EXPORTA.
 *
 *   · Lo guardado: cada sección lleva su `origen` (`ia` · `reglas` ·
 *     `entrenador`) y la versión su `modelo`; `marcaDeIa` lo resume en una
 *     forma fija (`ai_generated: partial | none`, las claves y el proveedor).
 *   · Lo exportado (el HTML del papel y su PDF): `<meta name="ai-generated">`
 *     y las palabras clave «Contiene texto generado por IA» cuando alguna
 *     sección visible es de la IA (`metasDeIa`, `conMarcaDeIa`). En pantalla,
 *     cada bloque lleva además `data-ai-generated` (lo pone el pintor).
 *
 * Puro. Lo usan `informe-html.ts` (el A4) y `guia-html.ts` (la guía, con `GuiaDeCarrera.secciones_ia`).
 */

import type { SeccionDelInforme } from "./modelo";

/** Quién redacta (el modelo exacto va en `informes_carrera_versiones.modelo`). */
export const PROVEEDOR_DE_LA_IA = "Anthropic Claude";

/** Las palabras clave del PDF (las ve quien mira sus propiedades). */
export const PALABRAS_DE_LA_IA = "Contiene texto generado por IA";

type SeccionConOrigen = Pick<SeccionDelInforme, "clave" | "texto" | "origen" | "visible">;

/** Las claves de las secciones VISIBLES con texto de la IA. */
export function seccionesDeLaIa(secciones: readonly SeccionConOrigen[] | null | undefined): string[] {
  return (secciones ?? []).filter((s) => s.origen === "ia" && s.visible !== false && s.texto.trim() !== "").map((s) => s.clave);
}

export interface MarcaDeIa {
  ai_generated: "partial" | "none";
  proveedor: string | null;
  secciones: string[];
}

/** La marca de una estructura (para exportar o registrar). */
export function marcaDeIa(secciones: readonly SeccionConOrigen[] | null | undefined): MarcaDeIa {
  const claves = seccionesDeLaIa(secciones);
  return claves.length > 0 ? { ai_generated: "partial", proveedor: PROVEEDOR_DE_LA_IA, secciones: claves } : { ai_generated: "none", proveedor: null, secciones: [] };
}

/**
 * Lo que marca un documento: sus secciones (con su `origen`) o, si el pintor ya
 * no las tiene (la guía guarda solo los textos), las claves de las de la IA
 * (`seccionesDeLaIa`, `GuiaDeCarrera.secciones_ia`).
 */
type LoQueMarca = readonly SeccionConOrigen[] | readonly string[] | null | undefined;

function clavesDeLaIa(x: LoQueMarca): string[] {
  const lista: ReadonlyArray<SeccionConOrigen | string> = x ?? [];
  return lista.flatMap((s) => (typeof s === "string" ? [s] : seccionesDeLaIa([s])));
}

/** Los `<meta>` del documento: vacío si no hay nada de la IA. */
export function metasDeIa(secciones: LoQueMarca): string {
  if (clavesDeLaIa(secciones).length === 0) return "";
  return `<meta name="ai-generated" content="partial; ${PROVEEDOR_DE_LA_IA}"><meta name="keywords" content="${PALABRAS_DE_LA_IA}">`;
}

/** El documento con los `<meta>` de la IA justo tras `<head>` (si no hay `<head>` o nada de la IA, igual). */
export function conMarcaDeIa(html: string, secciones: LoQueMarca): string {
  const metas = metasDeIa(secciones);
  if (!metas) return html;
  return html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${metas}`);
}
