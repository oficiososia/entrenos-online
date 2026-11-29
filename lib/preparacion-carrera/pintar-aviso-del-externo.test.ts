import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { adultoDeLaEdad, avisoParaCopiar, codigoCortoDelInforme, esEdadAdmitida, recuadroDePrivacidadDelExterno, VERSION_AVISO_DEL_EXTERNO } from "./pintar-aviso-del-externo";

/** LA PERSONA EXTERNA (VALIDACION-DATOS §2 y §6): edad en tramos, la casilla con versión y las dos capas del aviso. */
const SQL = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261129150000_d7_revisar.sql"), "utf8");
const D = { responsable: "Ana Entrenadora", contacto: "datos@ejemplo.es", politicaUrl: "https://nexo.ejemplo.es/privacidad#preparar-carrera" };

describe("aviso del externo", () => {
  it("la versión de la casilla es la de la base; con menos de 14 no hay externo", () => {
    expect(SQL).toContain(`select '${VERSION_AVISO_DEL_EXTERNO}'::text`);
    expect(esEdadAdmitida("18_o_mas")).toBe(true);
    expect(esEdadAdmitida("14_a_17")).toBe(true);
    expect(esEdadAdmitida("menos_de_14")).toBe(false);
    expect(adultoDeLaEdad("18_o_mas")).toBe(true);
    expect(adultoDeLaEdad("14_a_17")).toBe(false);
  });

  it("la segunda capa (el recuadro del PDF): responsable, base, IA sin identidad, plazo, derechos con el código y la URL absoluta", () => {
    const codigo = codigoCortoDelInforme("0b8f5a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b");
    expect(codigo).toBe("0B8F5A3E");
    const r = recuadroDePrivacidadDelExterno({ ...D, codigo }).join("\n");
    for (const t of ["Ana Entrenadora", "6.1.b", "sin tu nombre", "30 días", "12 meses", "datos@ejemplo.es", codigo, "AEPD", D.politicaUrl]) expect(r).toContain(t);
    // DU-13: nada de «Nexo» en lo que recibe un externo.
    expect(r).not.toMatch(/Nexo/);
  });

  it("la primera capa (para copiar) cabe en un mensaje y dice lo esencial; ninguna frase prohibida", () => {
    const a = avisoParaCopiar(D);
    expect(a.length).toBeLessThan(600);
    for (const t of ["porque me lo pides", "IA", "30 días", "Ana Entrenadora", D.politicaUrl]) expect(a).toContain(t);
    for (const t of [a, ...recuadroDePrivacidadDelExterno({ ...D, codigo: "X" })]) expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false })).toEqual([]);
  });
});
