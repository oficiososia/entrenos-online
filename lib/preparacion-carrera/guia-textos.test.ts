import { describe, expect, it } from "vitest";

import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { CONSULTA_ANTES, DESCARGO_CORTO, MAX_FRASES, PAUTAS_DE_COMER_Y_BEBER, PRUEBA_CORTA, SENALES_DE_ALARMA, textosDeLasSecciones } from "./guia-textos";
import type { SeccionDelInforme } from "./modelo";
import { SEPARADOR_DE_PIEZAS } from "./motor/secciones";

/*
 * Quién escribe cada texto (plantillas, IA, enmiendas) es del motor único y se
 * prueba en `motor/redaccion.test.ts` y `motor/enmiendas.test.ts`. Aquí, solo
 * cómo se reparten las secciones aprobadas en las hojas, y los textos fijos.
 */

const s = (clave: SeccionDelInforme["clave"], texto: string, visible?: boolean): Pick<SeccionDelInforme, "clave" | "texto" | "visible"> => ({ clave, texto, ...(visible === undefined ? {} : { visible }) });
const piezas = (...p: string[]) => p.join(SEPARADOR_DE_PIEZAS);

describe("textosDeLasSecciones", () => {
  it("parte los textos de varias piezas y funde las claves de la guía con las del informe", () => {
    const t = textosDeLasSecciones([
      s("portada", piezas("El titular", "El subtitular")),
      s("prueba", piezas("La entradilla", "Párrafo uno", "Párrafo  dos")),
      s("nutricion", "Comer y beber."),
      s("entorno", "Alrededores."),
      s("frase", piezas("Una", "Dos", "Tres", "Cuatro")),
    ]);
    expect(t.portada).toEqual({ titular: "El titular", subtitular: "El subtitular" });
    expect(t.carrera).toEqual({ entradilla: "La entradilla", parrafos: ["Párrafo uno", "Párrafo dos"] });
    expect(t.comer_y_beber).toBe("Comer y beber.");
    expect(t.alrededores).toBe("Alrededores.");
    expect(t.frases).toHaveLength(MAX_FRASES);
  });

  it("una sección oculta o que falta da texto vacío (la hoja la quita el pintor)", () => {
    const t = textosDeLasSecciones([s("logistica", "Dorsal en FIBES.", false), s("tiempo", "Fresco.", true)]);
    expect(t.logistica).toBe("");
    expect(t.tiempo).toBe("Fresco.");
    expect(t.cierre).toBe("");
    expect(textosDeLasSecciones(null).frases).toEqual([]);
  });
});

describe("los textos fijos de comer y beber", () => {
  it("pasan el validador y no llevan ninguna cifra", () => {
    for (const t of [...PAUTAS_DE_COMER_Y_BEBER, SENALES_DE_ALARMA, PRUEBA_CORTA, DESCARGO_CORTO, CONSULTA_ANTES]) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false }), t).toEqual([]);
      expect(t, t).not.toMatch(/\d/);
    }
  });
});
