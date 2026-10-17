import { describe, expect, it } from "vitest";

import {
  editarLaSesion,
  leerLaSesion,
  partirLaEdicion,
  partirPorLaPrincipal,
  sesionEnPantalla,
  sinElContexto,
  textoDeLaSesion,
  type SesionPartida,
} from "@/lib/library/pedido/sesion-editable";

/** Su caso del 17-oct: lo que se copia de «2 h bici series Z4». */
const LINEAS = ["30’ Z1-Z2", "20’ progresivo", "3x6' PZ4 r=4' PZ1", "30’ Z1-Z2", "10’ Z1"];
const PRINCIPAL = "3x6' PZ4 r=4' PZ1";
const CALCULADA: SesionPartida = partirPorLaPrincipal(LINEAS, PRINCIPAL);

const cambiar = (lineas: string[], i: number, t: string) => lineas.map((l, k) => (k === i ? t : l)).join("\n");

describe("el cuadro de «lo que se copia» · los tres trozos", () => {
  it("parte la sesión por la línea de la principal: antes, principal y después", () => {
    expect(CALCULADA).toEqual({
      antes: ["30’ Z1-Z2", "20’ progresivo"],
      principal: PRINCIPAL,
      despues: ["30’ Z1-Z2", "10’ Z1"],
    });
    expect(textoDeLaSesion(CALCULADA)).toBe(LINEAS.join("\n"));
  });

  it("cambiar lo de antes o lo de después no toca la principal", () => {
    const p = partirLaEdicion(CALCULADA, cambiar(LINEAS, 0, "25’ Z1-Z2"), PRINCIPAL);
    expect(p).toEqual({ antes: ["25’ Z1-Z2", "20’ progresivo"], principal: PRINCIPAL, despues: ["30’ Z1-Z2", "10’ Z1"] });
    const q = partirLaEdicion(CALCULADA, [...LINEAS, "5’ Z1"].join("\n"), PRINCIPAL);
    expect(q.despues).toEqual(["30’ Z1-Z2", "10’ Z1", "5’ Z1"]);
    expect(q.principal).toBe(PRINCIPAL);
    // Añadir una línea delante: la principal baja una, sigue siendo ella.
    const r = partirLaEdicion(CALCULADA, ["10’ Z1", ...LINEAS].join("\n"), PRINCIPAL);
    expect(r.antes).toEqual(["10’ Z1", "30’ Z1-Z2", "20’ progresivo"]);
    expect(r.principal).toBe(PRINCIPAL);
  });

  it("la principal CAMBIADA es la línea que ocupa su sitio", () => {
    const p = partirLaEdicion(CALCULADA, cambiar(LINEAS, 2, "3x6' PZ4 r=3' PZ1"), PRINCIPAL);
    expect(p).toEqual({ antes: ["30’ Z1-Z2", "20’ progresivo"], principal: "3x6' PZ4 r=3' PZ1", despues: ["30’ Z1-Z2", "10’ Z1"] });
    expect(leerLaSesion(p, CALCULADA)).toMatchObject({ principalCambiada: true, sinPrincipal: false });
    // Un espacio de más o una comilla curva no es cambiarla.
    const q = partirLaEdicion(CALCULADA, cambiar(LINEAS, 2, "3x6’ PZ4  r=4’ PZ1"), PRINCIPAL);
    expect(leerLaSesion(q, CALCULADA).principalCambiada).toBe(false);
  });

  it("la principal BORRADA: no hay principal y no se puede poner; vuelve si una línea la dice otra vez", () => {
    const sin = [...LINEAS.slice(0, 2), ...LINEAS.slice(3)];
    const p = partirLaEdicion(CALCULADA, sin.join("\n"), PRINCIPAL);
    expect(p.principal).toBeNull();
    expect(p.antes).toEqual(["30’ Z1-Z2", "20’ progresivo"]);
    expect(p.despues).toEqual(["30’ Z1-Z2", "10’ Z1"]);
    expect(leerLaSesion(p, CALCULADA).sinPrincipal).toBe(true);
    // Vaciar la línea (sin quitarla) tampoco se pone.
    expect(leerLaSesion(partirLaEdicion(CALCULADA, cambiar(LINEAS, 2, ""), PRINCIPAL), CALCULADA).sinPrincipal).toBe(true);
    // La vuelve a escribir: vuelve.
    const otra = partirLaEdicion(p, LINEAS.join("\n"), PRINCIPAL);
    expect(otra).toEqual(CALCULADA);
  });

  it("partir la línea de la principal con un Intro: la principal es el primer trozo", () => {
    const p = partirLaEdicion(CALCULADA, cambiar(LINEAS, 2, "3x6' PZ4\nr=4' PZ1"), PRINCIPAL);
    expect(p.principal).toBe("3x6' PZ4");
    expect(p.despues[0]).toBe("r=4' PZ1");
  });

  it("el contexto que la pantalla añade a la principal se quita al corregirla", () => {
    expect(sinElContexto("5x8' Z4 (subiendo puerto)", "subiendo puerto")).toBe("5x8' Z4");
    expect(sinElContexto("5x8' Z4", "subiendo puerto")).toBe("5x8' Z4");
    expect(sinElContexto("5x8' Z4 (x)", null)).toBe("5x8' Z4 (x)");
  });
});

describe("el cuadro · lo que se guarda", () => {
  it("sin tocar el marco, nada que guardar; tocado, el marco limpio (antes y después)", () => {
    expect(leerLaSesion(CALCULADA, CALCULADA).marco).toBeNull();
    const p = partirLaEdicion(CALCULADA, ["30’ Z1-Z2", "  15’ progresivo ", "", PRINCIPAL, "20’ Z1-Z2", "10’ Z1"].join("\n"), PRINCIPAL);
    expect(leerLaSesion(p, CALCULADA).marco).toEqual({ antes: ["30’ Z1-Z2", "15’ progresivo"], despues: ["20’ Z1-Z2", "10’ Z1"] });
  });

  it("lo que no ha tocado sigue al marco calculado; lo tocado se queda como lo dejó", () => {
    const e = editarLaSesion(CALCULADA, null, cambiar(LINEAS, 4, "5’ Z1"));
    expect(e).toMatchObject({ antesTocado: false, despuesTocado: true });
    // Otra principal, otro marco calculado: lo de antes lo sigue; lo de después, no.
    const otra: SesionPartida = { antes: ["20’ Z1-Z2", "20’ progresivo"], principal: "4x6' PZ4 r=4' PZ1", despues: ["20’ Z1-Z2", "10’ Z1"] };
    const enPantalla = sesionEnPantalla(otra, e, false);
    expect(enPantalla).toEqual({ antes: ["20’ Z1-Z2", "20’ progresivo"], principal: "4x6' PZ4 r=4' PZ1", despues: ["30’ Z1-Z2", "5’ Z1"] });
    expect(leerLaSesion(enPantalla, otra).marco).toEqual({ antes: ["20’ Z1-Z2", "20’ progresivo"], despues: ["30’ Z1-Z2", "5’ Z1"] });
  });

  it("«Deshacer» (sin edición) es el marco calculado", () => {
    expect(sesionEnPantalla(CALCULADA, null)).toEqual(CALCULADA);
  });
});
