import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { TRAMOS_SIN_PANTALLA, esTramoSinPantalla } from "@/components/layout/nav-items";

/**
 * La migaja fabrica un `href` por cada segmento de la URL. Durante meses lo
 * hacía SIN comprobar que la ruta existiera, y siete tramos («Celda»,
 * «Natación», «Z1», «Bloques», «Piezas», «Admin», «Sesiones») eran enlaces a
 * «Página no encontrada».
 *
 * `TRAMOS_SIN_PANTALLA` arregla eso, pero es una lista escrita a mano contra un
 * árbol de ficheros que cambia. Este test es el guardarraíl: recorre
 * `app/(app)` de verdad y compara. Falla en los DOS sentidos —falta un tramo
 * nuevo, o sobra uno que ya tiene página— porque los dos fallos duelen: el
 * primero devuelve el 404 y el segundo mata un enlace que sí funcionaba.
 */

const APP_DIR = path.join(process.cwd(), "app", "(app)");

/** Un directorio entre paréntesis es un grupo de ruta: no consume segmento. */
function esGrupoDeRuta(nombre: string): boolean {
  return nombre.startsWith("(") && nombre.endsWith(")");
}

function tienePagina(dir: string): boolean {
  return ["page.tsx", "page.ts", "page.jsx", "page.js"].some((f) =>
    fs.existsSync(path.join(dir, f)),
  );
}

/** Recorre el árbol real y devuelve las URLs con página y todas las URLs. */
function recorrerRutas(): { conPagina: Set<string>; todas: Set<string> } {
  const conPagina = new Set<string>();
  const todas = new Set<string>();

  const visitar = (dir: string, url: string): void => {
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entrada.isDirectory()) continue;
      const nombre = entrada.name;
      if (nombre.startsWith("_") || nombre === "node_modules") continue;

      const hijo = path.join(dir, nombre);
      const urlHijo = esGrupoDeRuta(nombre) ? url : `${url}/${nombre}`;
      if (!esGrupoDeRuta(nombre)) {
        todas.add(urlHijo);
        if (tienePagina(hijo)) conPagina.add(urlHijo);
      }
      visitar(hijo, urlHijo);
    }
  };

  visitar(APP_DIR, "");
  return { conPagina, todas };
}

/** `/library/celda/[disc]` → `/library/celda/*`, que es como se escribe el patrón. */
function aPatron(url: string): string {
  return url
    .split("/")
    .map((s) => (s.startsWith("[") && s.endsWith("]") ? "*" : s))
    .join("/");
}

describe("TRAMOS_SIN_PANTALLA", () => {
  it("cubre EXACTAMENTE los tramos de `app/(app)` que no tienen page.tsx", () => {
    const { conPagina, todas } = recorrerRutas();

    // Catch-all (`[...notFound]`) fuera: no es un tramo que la migaja pinte.
    const sinPagina = [...todas]
      .filter((u) => !conPagina.has(u))
      .filter((u) => !u.includes("[..."))
      .map(aPatron)
      .sort();

    expect(sinPagina).toEqual([...TRAMOS_SIN_PANTALLA].sort());
  });

  it("no marca como sin-pantalla ninguna ruta que SÍ tenga page.tsx", () => {
    const { conPagina } = recorrerRutas();
    const falsosPositivos = [...conPagina]
      .filter((u) => !u.includes("["))
      .filter((u) => esTramoSinPantalla(u));

    expect(falsosPositivos).toEqual([]);
  });

  it("reconoce un tramo con segmento dinámico por posición, no por nombre", () => {
    // «natacion» y «Z1» no son listas abribles: son las coordenadas de UNA
    // celda. La página real es `/library/celda/[disc]/[zone]/[obj]`.
    expect(esTramoSinPantalla("/library/celda/natacion")).toBe(true);
    expect(esTramoSinPantalla("/library/celda/natacion/Z1")).toBe(true);
    expect(esTramoSinPantalla("/library/celda/natacion/Z1/desarrollo_activar")).toBe(false);
  });

  it("deja intactas las rutas que sí existen", () => {
    for (const ruta of [
      "/library",
      "/library/reparto",
      "/library/blocks/503",
      "/periodization",
      "/periodization/comparar",
      "/perfil",
      "/settings",
      "/sessions/new",
    ]) {
      expect(esTramoSinPantalla(ruta), ruta).toBe(false);
    }
  });
});
