/**
 * LAS FOTOS DE LA GUÍA DE CARRERA (GUIA-CARRERA.md §6 bis): cuáles lleva cada
 * carrera y su crédito, de `fotos-de-la-guia.json` (al lado; SOLO Wikimedia
 * Commons con licencia libre). La app las pinta desde Wikimedia (la miniatura
 * pública de 1280 px, `src`) con su atribución: ni se guardan en la base ni en
 * el almacenamiento, y no cuestan nada.
 *
 * LA REGLA (QA 29-nov: la portada de IRONMAN 70.3 Mallorca era un puente de
 * California, la «genérica» que se ponía a cualquier carrera sin foto): la
 * foto es DEL SITIO de la carrera (su ciudad o su isla) o no hay foto, y la
 * guía pinta su portada neutra (el degradado de Amanecer). Nunca la de otro
 * sitio. Por eso las fotos van por LUGAR (`lugares`: varias carreras de la
 * misma ciudad comparten las suyas) y cada carrera dice cuál es el suyo
 * (`carreras`); una carrera que no está, sin foto.
 *
 * Lo leen la guía de la app (`guia-de-la-version.ts`, para la vista previa y
 * la hoja para imprimir), el informe personal, el correo y los scripts
 * (`scripts/guia-carrera/fotos.ts` las descarga fuera del repo y rehace los
 * créditos; `generar.ts` las usa si no hay bajadas). Puro.
 */
import manifiesto from "./fotos-de-la-guia.json";

/** Una foto de banco libre (Wikimedia Commons…), con lo que pide su licencia. */
export interface FotoDeLaGuia {
  /** `data:` o ruta local; lo pone el script. */
  src: string;
  autor: string;
  licencia: string;
  licencia_url: string | null;
  /** La página de la foto en su banco. */
  origen_url: string;
  titulo: string | null;
}

export interface FotosDeLaGuia {
  portada: FotoDeLaGuia | null;
  /** Para las cabeceras de sección y la página de la frase (en orden). */
  secciones: FotoDeLaGuia[];
}

export interface LugarDeLasFotos {
  /** El sitio, en castellano («Alcúdia (Mallorca)»): lo que se revisa al elegir. */
  nombre: string;
  /** Títulos de Commons («File:…»), en orden: la primera, de portada. */
  fotos: string[];
}

export interface ManifiestoDeFotos {
  lugares: Record<string, LugarDeLasFotos>;
  /** La clave del catálogo → la clave de su lugar. */
  carreras: Record<string, string>;
  creditos: Record<string, FotoDeLaGuia>;
}

export const FOTOS_DE_LA_GUIA = manifiesto as unknown as ManifiestoDeFotos;

/** Los títulos de Commons de una carrera, en orden: los de SU lugar; ninguno si no tiene. */
export function titulosDeLaCarrera(clave: string, m: ManifiestoDeFotos = FOTOS_DE_LA_GUIA): string[] {
  const lugar = m.carreras[clave];
  return lugar ? [...(m.lugares[lugar]?.fotos ?? [])] : [];
}

/** Las fotos de una carrera con su crédito: la primera, de portada; el resto, para las cabeceras y la frase. Sin las suyas, ninguna. */
export function fotosDeLaCarrera(clave: string, m: ManifiestoDeFotos = FOTOS_DE_LA_GUIA): FotosDeLaGuia {
  const fotos = titulosDeLaCarrera(clave, m)
    .map((t) => m.creditos[t])
    .filter((f): f is FotoDeLaGuia => !!f && /^https:\/\//.test(f.src));
  return { portada: fotos[0] ?? null, secciones: fotos.slice(1) };
}
