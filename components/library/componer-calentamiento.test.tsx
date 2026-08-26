/**
 * LA ZONA DE CALENTAMIENTO Y VUELTA A LA CALMA — componerlo en varias partes.
 *
 * Lo que se prueba aquí es lo que decide si su composición llega entera a la
 * base y con la medida en la columna correcta:
 *
 *   - el nombre con el que se guarda sale de SU primera parte, no de una
 *     plantilla nuestra, y dice cuántas más hay;
 *   - metros en natación y SEGUNDOS en bici/carrera, con lo que él teclea en
 *     minutos — meter minutos en la columna de segundos corrompe el número con
 *     el que el selector ordena las piezas candidatas;
 *   - y la vuelta: lo guardado se le devuelve para editar en la unidad que él
 *     teclea, o la caja se abriría con «900» donde escribió «15».
 *
 * Estas tres vivían en el picker cuando la caja era de UN texto y UNA medida
 * (`nombreDesdeElTexto`, `cantidadAGuardar`). Se mudaron con el panel de
 * composición, que es quien las usa ahora. El aviso de «sin ninguna medida»
 * se fue a `lib/library/composicion-calentamiento.ts` (`estadoDeLaMedida`),
 * porque allí cubre además el caso que encadenar abre: la MEDIA MEDIDA.
 */

import { describe, it, expect } from "vitest";

import {
  medidaAGuardar,
  medidaATeclear,
  nombreDeLaComposicion,
  type ParteEditable,
} from "./componer-calentamiento";

function parte(texto: string): ParteEditable {
  return { key: texto, texto, cuanto: "", papel: null };
}

describe("El nombre con el que se guarda sale de SU texto", () => {
  it("toma la primera parte con contenido", () => {
    expect(
      nombreDeLaComposicion([parte("400 suave + 4x50 progresivos c/1'")], true),
    ).toBe("400 suave + 4x50 progresivos c/1'");
  });

  it("con varias partes dice cuántas más hay", () => {
    expect(
      nombreDeLaComposicion([parte("8x50/10\""), parte("2x100/15\""), parte("4x50 prog")], true),
    ).toBe('8x50/10" +2');
  });

  it("se salta las partes vacías de arriba", () => {
    expect(nombreDeLaComposicion([parte("   "), parte("10' Z1 + 3' Z2")], true)).toBe(
      "10' Z1 + 3' Z2 +1",
    );
  });

  it("sin texto, un respaldo que dice el acto — la action exige nombre", () => {
    expect(nombreDeLaComposicion([parte("   ")], true)).toBe("Calentamiento");
    expect(nombreDeLaComposicion([parte("")], false)).toBe("Vuelta a la calma");
  });

  it("no se pasa del límite de la columna", () => {
    expect(nombreDeLaComposicion([parte("x".repeat(400))], true).length).toBeLessThanOrEqual(
      120,
    );
  });
});

describe("La medida va a la columna de su disciplina", () => {
  it("natación escribe metros y se guardan metros", () => {
    expect(medidaAGuardar("1300", "meters")).toBe(1300);
  });

  it("bici y carrera escriben MINUTOS y se guardan segundos", () => {
    // 15 minutos son 900 s. Guardar «15» en la columna de segundos habría hecho
    // que la rampa de 15' compitiera en el selector como si durara 15 segundos.
    expect(medidaAGuardar("15", "seconds")).toBe(900);
    expect(medidaAGuardar("12,5", "seconds")).toBe(750);
  });

  it("lo que no es un número no se inventa: null y la parte se guarda sin medida", () => {
    expect(medidaAGuardar("", "meters")).toBeNull();
    expect(medidaAGuardar("   ", "seconds")).toBeNull();
    expect(medidaAGuardar("un rato", "meters")).toBeNull();
    expect(medidaAGuardar("0", "meters")).toBeNull();
    expect(medidaAGuardar("-100", "meters")).toBeNull();
  });
});

describe("Y la vuelta: lo guardado se edita en la unidad que él teclea", () => {
  it("los metros vuelven como metros", () => {
    expect(medidaATeclear(1300, "meters")).toBe("1300");
  });

  it("los segundos vuelven como MINUTOS — o abriría con 900 donde escribió 15", () => {
    expect(medidaATeclear(900, "seconds")).toBe("15");
    expect(medidaATeclear(750, "seconds")).toBe("12.5");
  });

  it("sin medida, la caja se abre vacía en vez de con un cero", () => {
    expect(medidaATeclear(null, "meters")).toBe("");
    expect(medidaATeclear(0, "seconds")).toBe("");
  });

  it("ida y vuelta no pierde el número", () => {
    for (const min of ["15", "12.5", "3"]) {
      expect(medidaATeclear(medidaAGuardar(min, "seconds"), "seconds")).toBe(min);
    }
  });
});
