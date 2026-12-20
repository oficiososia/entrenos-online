import { describe, expect, it } from "vitest";

import {
  barrasDeBloques,
  carrerasComunes,
  filasDeLaTemporadaDelEquipo,
  marcasDeCarreras,
  posicionEnElAno,
  ventanaDelAno,
  type AtletaParaElEquipo,
} from "./equipo";

const V = ventanaDelAno("2026-12-20");

describe("ventanaDelAno", () => {
  it("doce meses desde el día 1 del mes de hoy, con el año en el primero y en enero", () => {
    expect(V.inicio).toBe("2026-12-01");
    expect(V.fin).toBe("2027-11-30");
    expect(V.meses).toHaveLength(12);
    expect(V.meses[0]).toEqual({ clave: "2026-12", etiqueta: expect.stringContaining("26") });
    expect(V.meses[1].etiqueta).toContain("27");
    expect(V.meses[2].etiqueta).not.toMatch(/\d/);
  });

  it("la posición va de 0 a 100 y se recorta fuera", () => {
    expect(posicionEnElAno("2026-12-01", V)).toBe(0);
    expect(posicionEnElAno("2026-01-01", V)).toBe(0);
    expect(posicionEnElAno("2030-01-01", V)).toBe(100);
    const mitad = posicionEnElAno("2027-06-01", V);
    expect(mitad).toBeGreaterThan(45);
    expect(mitad).toBeLessThan(55);
  });
});

describe("barrasDeBloques", () => {
  it("ordena, recorta a la ventana, quita lo de fuera y nombra por objetivo o número", () => {
    const barras = barrasDeBloques(
      [
        { inicio: "2027-02-01", fin: "2027-03-28", phase_code: "especifico", objetivo: null },
        { inicio: "2026-11-02", fin: "2027-01-31", phase_code: "base", objetivo: "Base aeróbica" },
        { inicio: "2025-01-01", fin: "2025-02-01", phase_code: "base", objetivo: "Viejo" },
        { inicio: "2027-04-01", fin: "2027-04-07", phase_code: "rara", objetivo: " " },
      ],
      V,
    );
    expect(barras.map((b) => b.nombre)).toEqual(["Base aeróbica", "Bloque 3", "Bloque 4"]);
    expect(barras[0].izquierda).toBe(0);
    expect(barras[0].fase).toBe("base");
    expect(barras[1].izquierda).toBeCloseTo(barras[0].izquierda + barras[0].ancho, 5);
    expect(barras[2].fase).toBeNull();
  });
});

describe("marcasDeCarreras y carrerasComunes", () => {
  it("las marcas van por fecha, dentro de la ventana y sin repetir", () => {
    const m = marcasDeCarreras(
      [
        { nombre: "Tri Sevilla", fecha: "2027-05-10", prioridad: "A" },
        { nombre: "tri sevilla ", fecha: "2027-05-10", prioridad: "B" },
        { nombre: "Cross", fecha: "2027-01-15", prioridad: "C" },
        { nombre: "Pasada", fecha: "2026-10-01", prioridad: "B" },
      ],
      V,
    );
    expect(m.map((x) => x.nombre)).toEqual(["Cross", "Tri Sevilla"]);
  });

  it("las del grupo son las que tienen todos, con la prioridad más alta", () => {
    const c = carrerasComunes([
      [
        { nombre: "Tri", fecha: "2027-05-10", prioridad: "B" },
        { nombre: "Solo uno", fecha: "2027-06-01", prioridad: "A" },
      ],
      [{ nombre: "Tri", fecha: "2027-05-10", prioridad: "A" }],
    ]);
    expect(c).toEqual([{ nombre: "Tri", fecha: "2027-05-10", prioridad: "A" }]);
    expect(carrerasComunes([])).toEqual([]);
  });
});

describe("filasDeLaTemporadaDelEquipo", () => {
  const atleta = (p: Partial<AtletaParaElEquipo> & { id: string; nombre: string }): AtletaParaElEquipo => ({
    grupoId: null,
    bloques: [{ inicio: "2027-01-04", fin: "2027-02-28", phase_code: "base", objetivo: null }],
    conTemporada: true,
    sigueAlGrupo: false,
    carreras: [],
    ...p,
  });

  it("grupos por nombre con sus atletas debajo y después los individuales", () => {
    const filas = filasDeLaTemporadaDelEquipo({
      ventana: V,
      grupos: [
        { id: "g2", nombre: "Tri B", bloques: null },
        { id: "g1", nombre: "Tri A", bloques: [{ inicio: "2027-01-04", fin: "2027-03-28", phase_code: "base", objetivo: null }] },
      ],
      atletas: [
        atleta({ id: "a3", nombre: "Zoe" }),
        atleta({ id: "a2", nombre: "Luis", grupoId: "g1" }),
        atleta({ id: "a1", nombre: "Ana", grupoId: "g1", sigueAlGrupo: true }),
        atleta({ id: "a4", nombre: "Bea", grupoId: "g2", conTemporada: false, bloques: [] }),
        atleta({ id: "a5", nombre: "Carlos", conTemporada: false, bloques: [] }),
      ],
    });
    expect(filas.map((f) => `${f.tipo}:${f.nombre}:${f.detalle}`)).toEqual([
      "grupo:Tri A:2 atletas",
      "atleta:Ana:Sigue al grupo",
      "atleta:Luis:Temporada propia",
      "grupo:Tri B:1 atleta · sin temporada",
      "atleta:Bea:Sin temporada",
      "atleta:Carlos:Individual · sin temporada",
      "atleta:Zoe:Individual",
    ]);
    expect(filas[0].href).toBe("/temporada/grupo/g1");
    expect(filas[1].href).toBe("/temporada/atleta/a1");
    // Quien sigue al grupo no pinta barras propias; quien tiene la suya, sí.
    expect(filas[1].barras).toEqual([]);
    expect(filas[2].barras).toHaveLength(1);
    expect(filas[1].dentroDeGrupo).toBe(true);
    expect(filas[6].dentroDeGrupo).toBe(false);
  });

  it("el grupo marca las carreras que comparten todos sus atletas", () => {
    const tri = { nombre: "Tri", fecha: "2027-05-10", prioridad: "A" as const };
    const filas = filasDeLaTemporadaDelEquipo({
      ventana: V,
      grupos: [{ id: "g1", nombre: "G", bloques: null }],
      atletas: [
        atleta({ id: "a1", nombre: "A", grupoId: "g1", carreras: [tri] }),
        atleta({ id: "a2", nombre: "B", grupoId: "g1", carreras: [tri, { nombre: "Otra", fecha: "2027-06-01", prioridad: "C" }] }),
      ],
    });
    expect(filas[0].carreras.map((c) => c.nombre)).toEqual(["Tri"]);
    expect(filas[2].carreras.map((c) => c.nombre)).toEqual(["Tri", "Otra"]);
  });
});
