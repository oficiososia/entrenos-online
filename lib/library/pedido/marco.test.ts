import { describe, expect, it } from "vitest";

import {
  calentamientoDeDoctrina,
  GRANO_DEL_MARCO_S,
  lineasDeLaSesion,
  marcoDeLaSesion,
  VUELTA_A_LA_CALMA_S,
} from "@/lib/library/pedido/marco";
import { marcoDelPedido, rellenoDelMarco, type EntradaDelPedido } from "@/lib/library/pedido/relleno";

/** El resto de una sesión puesta con su duración: el de su marco. */
const rellenoHastaLaDuracion = (e: EntradaDelPedido) => rellenoDelMarco(marcoDelPedido(e));

const NIVELES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe("el marco · números redondos (él, 16-oct: «19’ Z1-Z2» no)", () => {
  it("su caso: 2 h bici Z4 con una principal de 51’ ya no deja 20’ + 19’: deja 20’ + 20’", () => {
    const m = marcoDeLaSesion({ disciplina: "ciclismo", zona: "Z4", nivel: 10, principal: 51 * 60, pedido: 7200 });
    expect(lineasDeLaSesion(m, "3x5’ PZ4 r=2’ PZ2", null)).toEqual([
      "20’ Z1-Z2",
      "20’ progresivo",
      "3x5’ PZ4 r=2’ PZ2",
      "20’ Z1-Z2",
      "10’ Z1",
    ]);
    // El total es la suma real (2h01), no lo pedido.
    expect(m.total).toBe(121 * 60);
  });

  it("y lo que se copia (`relleno.ts`) dice lo mismo: 20’ y 20’", () => {
    // 3x(5’ r=2’ R=10’) = 51’: la principal que él vio.
    const r = rellenoHastaLaDuracion({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      principal: "3x(5'PZ4 r=2'PZ2)R=10'",
      duracionS: 7200,
      objetivoDelBloqueS: null,
    })!;
    expect(r.antes).toBe("20’ Z1-Z2");
    expect(r.despues).toBe("20’ Z1-Z2");
    expect(r.segundos).toBe(40 * 60);
  });

  it("toda pieza de bici y carrera es múltiplo de 5’ y el total queda a menos de 2’30” de lo pedido", () => {
    const fallos: string[] = [];
    for (const disciplina of ["ciclismo", "carrera"] as const) {
      for (const zona of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"]) {
        for (const nivel of [1, 4, 7, 10]) {
          for (let principal = 5 * 60; principal <= 70 * 60; principal += 7 * 60) {
            for (const pedido of [3600, 4500, 5400, 7200, 10800]) {
              const m = marcoDeLaSesion({ disciplina, zona, nivel, principal, pedido });
              const piezas = [m.calentamiento, m.restoAntes, m.restoDespues, m.vuelta];
              const mal =
                piezas.some((p) => p % GRANO_DEL_MARCO_S !== 0) ||
                m.calentamiento < GRANO_DEL_MARCO_S ||
                m.total !== m.calentamiento + m.principal + m.vuelta + m.resto ||
                m.restoAntes + m.restoDespues !== m.resto ||
                (m.resto > 0 && Math.abs(m.total - pedido) > GRANO_DEL_MARCO_S / 2);
              if (mal) fallos.push(`${disciplina} ${zona} N${nivel} ${principal}/${pedido}: ${JSON.stringify(m)}`);
            }
          }
        }
      }
    }
    expect(fallos).toEqual([]);
  });

  it("un resto de 5’ no se parte en trozos de 2’30”: va entero antes", () => {
    const m = marcoDeLaSesion({ disciplina: "ciclismo", zona: "Z4", nivel: 10, principal: 3600 - 1200 - VUELTA_A_LA_CALMA_S - 300, pedido: 3600 });
    expect(m.resto).toBe(300);
    expect([m.restoAntes, m.restoDespues].sort()).toEqual([0, 300]);
  });

  it("el calentamiento de su doctrina sale redondo en todos los niveles", () => {
    for (const nivel of NIVELES) {
      for (const zona of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"]) {
        expect(calentamientoDeDoctrina("ciclismo", zona, nivel) % GRANO_DEL_MARCO_S).toBe(0);
      }
    }
  });

  it("el agua sigue en metros, a 100 m", () => {
    const m = marcoDeLaSesion({ disciplina: "natacion", zona: "Z4", nivel: 10, principal: 1650, pedido: 4000 });
    for (const pieza of [m.calentamiento, m.restoAntes, m.restoDespues]) expect(pieza % 100).toBe(0);
    expect(m.total).toBe(m.calentamiento + m.principal + m.resto);
  });
});
