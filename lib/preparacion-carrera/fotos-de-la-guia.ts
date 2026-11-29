/**
 * LAS FOTOS DE LA GUÍA DE CARRERA (GUIA-CARRERA.md §6 bis): cuáles lleva cada
 * carrera y su crédito, de `fotos-de-la-guia.json` (al lado; SOLO Wikimedia
 * Commons con licencia libre). La app las pinta desde Wikimedia (la miniatura
 * pública de 1280 px, `src`) con su atribución: ni se guardan en la base ni en
 * el almacenamiento, y no cuestan nada. Sin foto, la guía pinta su degradado.
 *
 * Lo leen la guía de la app (`guia-de-la-version.ts`, para la vista previa y
 * la hoja para imprimir) y los scripts
 * (`scripts/guia-carrera/fotos.ts` las descarga fuera del repo y rehace los
 * créditos; `generar.ts` las usa si no hay bajadas). Puro.
 */
import manifiesto from "./fotos-de-la-guia.json";
import type { FotoDeLaGuia, FotosDeLaGuia } from "./guia-carrera";

export interface ManifiestoDeFotos {
  genericas: string[];
  carreras: Record<string, string[]>;
  creditos: Record<string, FotoDeLaGuia>;
}

export const FOTOS_DE_LA_GUIA = manifiesto as unknown as ManifiestoDeFotos;

/** Los títulos de Commons de una carrera, en orden: los suyos y luego las genéricas. */
export function titulosDeLaCarrera(clave: string, m: ManifiestoDeFotos = FOTOS_DE_LA_GUIA): string[] {
  return [...(m.carreras[clave] ?? []), ...m.genericas];
}

/** Las fotos de una carrera con su crédito: la primera, de portada; el resto, para las cabeceras y la frase. */
export function fotosDeLaCarrera(clave: string, m: ManifiestoDeFotos = FOTOS_DE_LA_GUIA): FotosDeLaGuia {
  const fotos = titulosDeLaCarrera(clave, m)
    .map((t) => m.creditos[t])
    .filter((f): f is FotoDeLaGuia => !!f && /^https:\/\//.test(f.src));
  return { portada: fotos[0] ?? null, secciones: fotos.slice(1) };
}
