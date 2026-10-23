import { describe, expect, it } from "vitest";

import { borradorEnBlanco, finDelBorrador, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import {
  borradorDeContenedorNuevo,
  conSemanasEnBlanco,
  contenedorDeLaSemana,
  esBloqueEnBlanco,
  lunesDeLasFechas,
  nombreDelContenedor,
} from "./semanas-del-dueno";

/** Adarraga: del lunes 28-sep-2026 al domingo 31-ene-2027. */
const ADARRAGA = { id: "g26", inicio: "2026-09-28", fin: "2027-01-31" };

function plan(inicio: string, fin: string): BorradorDelMapa {
  const r = borradorEnBlanco(inicio, fin);
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

/** Un plan con un bloque «de verdad» (con nombre): no es un bloque en blanco. */
function planConNombre(inicio: string, fin: string): BorradorDelMapa {
  const b = plan(inicio, fin);
  return { ...b, bloques: b.bloques.map((x) => ({ ...x, objetivo: "Liga" })) };
}

describe("a qué contenedor va una semana", () => {
  it("la que ya está en un contenedor, a ése (cualquier día de la semana)", () => {
    expect(contenedorDeLaSemana([ADARRAGA], "2026-11-12")).toEqual({ tipo: "cubre", planId: "g26" });
    expect(contenedorDeLaSemana([ADARRAGA], "2027-01-31")).toEqual({ tipo: "cubre", planId: "g26" });
  });

  it("tras el fin, en la misma temporada: se alarga el de antes", () => {
    expect(contenedorDeLaSemana([ADARRAGA], "2027-02-03")).toEqual({ tipo: "alargar", planId: "g26" });
    expect(contenedorDeLaSemana([ADARRAGA], "2027-06-14")).toEqual({ tipo: "alargar", planId: "g26" });
  });

  it("antes del inicio, en la misma temporada: se alarga hacia atrás", () => {
    expect(contenedorDeLaSemana([ADARRAGA], "2026-09-21")).toEqual({ tipo: "alargar", planId: "g26" });
  });

  it("el 1-nov: la semana nueva de la temporada siguiente nace en un contenedor nuevo, sin tocar el de antes", () => {
    // 1-nov-2027 es lunes: su semana ya es de la 27/28.
    const r = contenedorDeLaSemana([{ id: "t", inicio: "2027-02-01", fin: "2027-10-31" }], "2027-11-03");
    expect(r).toMatchObject({ tipo: "crear", inicio: "2027-11-01", temporada: { etiqueta: "27/28" } });
    // La semana del 25-oct-2027 (su lunes es de octubre) sigue en la 26/27.
    expect(contenedorDeLaSemana([{ id: "t", inicio: "2027-02-01", fin: "2027-10-24" }], "2027-10-27")).toEqual({
      tipo: "alargar",
      planId: "t",
    });
  });

  it("sin pasar de 52 semanas: si alargar pasaría, nace otro contenedor en esa semana", () => {
    // Adarraga + 52 semanas: del 28-sep-2026, la 53.ª empieza el 27-sep-2027.
    expect(contenedorDeLaSemana([ADARRAGA], "2027-09-20")).toEqual({ tipo: "alargar", planId: "g26" });
    expect(contenedorDeLaSemana([ADARRAGA], "2027-09-27")).toMatchObject({ tipo: "crear", inicio: "2027-09-27" });
  });

  it("entre dos contenedores elige el de antes, y si no puede, el de después", () => {
    const a = { id: "a", inicio: "2026-11-02", fin: "2026-12-06" };
    const b = { id: "b", inicio: "2027-01-04", fin: "2027-02-28" };
    expect(contenedorDeLaSemana([b, a], "2026-12-14")).toEqual({ tipo: "alargar", planId: "a" });
    // Un «antes» de la temporada anterior no sirve: se alarga el de después.
    const viejo = { id: "v", inicio: "2026-06-01", fin: "2026-10-25" };
    expect(contenedorDeLaSemana([viejo, b], "2026-12-14")).toEqual({ tipo: "alargar", planId: "b" });
  });

  it("sin ningún contenedor: uno nuevo en esa semana, de su temporada", () => {
    expect(contenedorDeLaSemana([], "2026-10-23")).toMatchObject({ tipo: "crear", inicio: "2026-10-19", temporada: { etiqueta: "25/26" } });
  });
});

describe("las semanas que faltan, vacías y sin bloque", () => {
  it("tras el fin: un bloque en blanco nuevo detrás del último (que no se toca)", () => {
    const b = planConNombre("2026-09-28", "2027-01-31");
    const r = conSemanasEnBlanco(b, "2027-02-17");
    expect(finDelBorrador(r)).toBe("2027-02-21");
    expect(r.bloques).toHaveLength(2);
    expect(r.bloques[0]).toEqual(b.bloques[0]);
    expect(r.bloques[1]).toMatchObject({ id: null, semanas: 3, objetivo: null, horas_semana: null, tipos: {} });
    expect(esBloqueEnBlanco(r.bloques[1]!)).toBe(true);
  });

  it("si el último ya es un bloque en blanco, crece él (no se apilan bloques vacíos)", () => {
    const b = conSemanasEnBlanco(planConNombre("2026-09-28", "2027-01-31"), "2027-02-01");
    const r = conSemanasEnBlanco(b, "2027-02-15");
    expect(r.bloques).toHaveLength(2);
    expect(r.bloques[1]!.semanas).toBe(3);
  });

  it("antes del inicio: el inicio se adelanta con un bloque en blanco delante", () => {
    const b = planConNombre("2026-09-28", "2027-01-31");
    const r = conSemanasEnBlanco(b, "2026-09-16");
    expect(r.inicio).toBe("2026-09-14");
    expect(r.bloques[0]).toMatchObject({ semanas: 2, objetivo: null });
    expect(finDelBorrador(r)).toBe("2027-01-31");
  });

  it("una semana que ya tiene: el mismo borrador", () => {
    const b = plan("2026-09-28", "2027-01-31");
    expect(conSemanasEnBlanco(b, "2026-12-01")).toBe(b);
  });

  it("un bloque con nombre, horas, patrón o una casilla escrita no es «en blanco»", () => {
    const x = plan("2026-09-28", "2026-10-25").bloques[0]!;
    expect(esBloqueEnBlanco(x)).toBe(true);
    expect(esBloqueEnBlanco({ ...x, objetivo: "Base" })).toBe(false);
    expect(esBloqueEnBlanco({ ...x, horas_semana: 8 })).toBe(false);
    expect(esBloqueEnBlanco({ ...x, patron: "3+1" })).toBe(false);
    expect(esBloqueEnBlanco({ ...x, tipos: { natacion: null } })).toBe(false);
  });
});

describe("el contenedor que nace", () => {
  it("una semana, la de esa fecha, en blanco", () => {
    const b = borradorDeContenedorNuevo("2027-11-04");
    expect(b.inicio).toBe("2027-11-01");
    expect(finDelBorrador(b)).toBe("2027-11-07");
    expect(esBloqueEnBlanco(b.bloques[0]!)).toBe(true);
  });

  it("su nombre lleva la temporada", () => {
    expect(nombreDelContenedor("Adarraga", { inicio: "2027-11-01", fin: "2028-10-31", etiqueta: "27/28" })).toBe("Adarraga · temporada 27/28");
  });

  it("los lunes de unas fechas, sin repetir y en orden", () => {
    expect(lunesDeLasFechas(["2027-02-03", "2027-02-01", "2027-01-31"])).toEqual(["2027-01-25", "2027-02-01"]);
  });
});
