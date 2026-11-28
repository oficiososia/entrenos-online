/**
 * LO QUE LA GUÍA PONE DE SU CASA, no de la estructura (GUIA-CARRERA.md §6 bis
 * y §1): la letra de Nexo (Schibsted Grotesk, OFL, incrustada en el PDF) y las
 * fotos ya bajadas por `fotos.ts` (Wikimedia Commons, con su crédito). Solo
 * lee ficheros locales: ni base ni red.
 *
 * La carrera, el entorno y el tiempo ya no se leen aquí (ni JSON local, ni
 * Nominatim, ni Overpass en vivo): vienen en la versión aprobada que hizo el
 * motor (`leer.ts`).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { FotoDeLaGuia, FotosDeLaGuia } from "@/lib/preparacion-carrera/guia-carrera";

/* ── La letra de Nexo ─────────────────────────────────────────────────────── */

/** Las dos letras de Nexo (Schibsted Grotesk, OFL; copia en `scripts/guia-carrera/fuentes/`) como `@font-face` en `data:`. */
export function fuentesDeNexo(): string {
  const f = (n: string) => join(process.cwd(), "scripts", "guia-carrera", "fuentes", n);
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

/* ── Las fotos (ya bajadas por fotos.ts) ─────────────────────────────────── */

export function leerFotos(carpeta: string, clave: string): { fotos: FotosDeLaGuia; aviso: string | null } {
  const dir = join(carpeta, clave);
  const indice = join(dir, "fotos.json");
  if (!existsSync(indice)) return { fotos: { portada: null, secciones: [] }, aviso: `sin fotos (npx tsx scripts/guia-carrera/fotos.ts --clave=${clave} --carpeta=${carpeta})` };
  const d = JSON.parse(readFileSync(indice, "utf8")) as { fotos: Array<{ archivo: string; titulo: string; autor: string; licencia: string; licencia_url: string | null; origen_url: string }> };
  const fotos: FotoDeLaGuia[] = d.fotos
    .filter((x) => existsSync(join(dir, x.archivo)))
    .map((x) => ({
      src: `data:image/jpeg;base64,${readFileSync(join(dir, x.archivo)).toString("base64")}`,
      autor: x.autor,
      licencia: x.licencia,
      licencia_url: x.licencia_url,
      origen_url: x.origen_url,
      titulo: x.titulo,
    }));
  return { fotos: { portada: fotos[0] ?? null, secciones: fotos.slice(1) }, aviso: null };
}
