/**
 * LO QUE LA GUÍA DE CARRERA LEE DEL DISCO: la letra de Nexo (Schibsted
 * Grotesk, OFL; copia en `components/preparacion-carrera/fuentes/`) como
 * `@font-face` en `data:`, y su CSS (`guia-carrera.css`, al lado del pintor).
 * Los usan la ruta `/competiciones/[id]/guia` (que se los da al navegador;
 * `next.config.ts` los mete en su traza) y el script de la guía. El HTML lo
 * arma `guia-html.ts`. El informe personal en papel (`recursosDelInforme`)
 * lleva la misma letra y SOLO su CSS (`informe-carrera.css`). Solo servidor o
 * script (lee ficheros).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { RecursosDeLaGuia } from "./guia-html";

const PINTOR = join(process.cwd(), "components", "preparacion-carrera");

export function letraDeLaGuia(): string {
  const f = (n: string) => join(PINTOR, "fuentes", n);
  const latin = f("schibsted-grotesk-latin.woff2");
  const ext = f("schibsted-grotesk-latin-ext.woff2");
  if (!existsSync(latin)) return "";
  const cara = (ruta: string, rango: string) =>
    `@font-face{font-family:"Nexo";src:url(data:font/woff2;base64,${readFileSync(ruta).toString("base64")}) format("woff2");font-weight:400 900;font-style:normal;unicode-range:${rango};}`;
  return [
    cara(latin, "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"),
    existsSync(ext) ? cara(ext, "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+A720-A7FF") : "",
  ].join("\n");
}

export function estiloDeLaGuia(): string {
  return readFileSync(join(PINTOR, "guia-carrera.css"), "utf8");
}

export const recursosDeLaGuia = (): RecursosDeLaGuia => ({ letra: letraDeLaGuia(), estilo: estiloDeLaGuia() });

/** El informe personal en papel: la letra y SOLO su CSS (`informe-carrera.css`, autocontenido y acotado a `.informe`; nada de la guía). */
export const recursosDelInforme = (): RecursosDeLaGuia => ({
  letra: letraDeLaGuia(),
  estilo: readFileSync(join(PINTOR, "informe-carrera.css"), "utf8"),
});
