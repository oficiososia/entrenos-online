import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { nombreConDatoDeSalud, nombreLibreValido, TERMINOS_DE_SALUD_EN_EL_NOMBRE, TILDES, validarProductosElegidos } from "./productos";

/**
 * EL NOMBRE LIBRE SIN SALUD NI DIETA (VALIDACION-DATOS.md §5, art. 9 RGPD): el
 * código lo deja en null y la cifra sigue; la base (`private.producto_nombre_libre_valido`,
 * migración 20261129150000) lo rechaza con la MISMA lista y las MISMAS tildes.
 * La paridad de verdad, sobre PGlite: `migracion-d7-revisar.test.ts`.
 */
const SQL = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261129150000_d7_revisar.sql"), "utf8");

describe("nombre libre: salud y dieta", () => {
  it("encuentra el término con mayúsculas y tildes; no se inventa nada en nombres normales", () => {
    for (const n of ["Gel sin gluten", "GEL SIN GLÚTEN", "Barrita apta celíacos", "Isotónica sin lactosa", "Gel para diabéticos", "Gominola vegana", "Gel sin azúcar", "Bebida para hipertensos", "Barrita halal"]) {
      expect(nombreConDatoDeSalud(n), n).toBe(true);
    }
    for (const n of ["Gel cola 40", "Barrita de avena", "Isotónica limón", "Gel cafeína 100", "Maurten 320"]) expect(nombreConDatoDeSalud(n), n).toBe(false);
  });

  it("la entrada libre con un nombre así se queda sin nombre, con su tipo y sus cifras", () => {
    expect(validarProductosElegidos([{ libre: { tipo: "gel", nombre: "Gel sin gluten", hidratos_g: 25, cafeina_mg: null, sodio_mg: 50 } }])).toEqual([
      { libre: { tipo: "gel", nombre: null, hidratos_g: 25, cafeina_mg: null, sodio_mg: 50 } },
    ]);
    expect(validarProductosElegidos([{ libre: { tipo: "gel", nombre: "Gel cola", hidratos_g: 25 } }])![0]).toMatchObject({ libre: { nombre: "Gel cola" } });
    // El formato sigue mandando: un nombre que no vale tumba la respuesta, como antes.
    expect(validarProductosElegidos([{ libre: { tipo: "gel", nombre: "gel@x.es", hidratos_g: 25 } }])).toBeNull();
    expect(nombreLibreValido("Gel sin gluten")).toBe(true);
  });

  it("la base tiene la MISMA lista y las MISMAS tildes", () => {
    const lista = /!~ '\(([^)]+)\)'/.exec(SQL)?.[1]?.split("|");
    expect(lista).toEqual([...TERMINOS_DE_SALUD_EN_EL_NOMBRE]);
    const tr = /translate\(p, '([^']+)', '([^']+)'\)/.exec(SQL);
    expect(tr?.[1]).toBe(TILDES.con);
    expect(tr?.[2]).toBe(TILDES.sin);
    expect([...TILDES.con].length).toBe([...TILDES.sin].length);
  });
});
