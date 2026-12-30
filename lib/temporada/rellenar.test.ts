import { describe, expect, it } from "vitest";

import { origenDeLaSemanaTipo, origenesDeRellenar } from "./rellenar";

const bloque = (propia: boolean, n: number) => ({
  mesocicloId: "m1",
  inicio: "2027-01-04",
  fin: "2027-01-31",
  propia,
  sesiones: Array.from({ length: n }, () => ({}) as never),
});

const sesiones = (n: number) => Array.from({ length: n }, () => ({}) as never);
const arriba = (dueno: "grupo" | "atleta_en_grupo" | "atleta", niveles: Record<string, number | null>) => ({
  ok: true as const,
  dueno,
  niveles: Object.fromEntries(Object.entries(niveles).map(([k, v]) => [k, v == null ? null : sesiones(v)])),
  noLeidos: [],
});

describe("origenDeLaSemanaTipo", () => {
  it("el bloque con la suya manda", () => {
    const o = origenDeLaSemanaTipo({
      bloqueId: "m1",
      bloqueNombre: "Base",
      miniSemanas: [bloque(true, 6)],
      arriba: arriba("atleta", { temporada: 3 }),
      dueno: "atleta",
    });
    expect(o).toEqual({ de: "bloque", texto: "La del bloque Base · 6 sesiones" });
  });

  it("sin la suya (o vacía), la de la temporada; sin nada, ninguna", () => {
    expect(
      origenDeLaSemanaTipo({ bloqueId: "m1", bloqueNombre: "B", miniSemanas: [bloque(true, 0)], arriba: arriba("grupo", { grupo: 2 }), dueno: "grupo" }),
    ).toEqual({ de: "grupo", texto: "La de la temporada del grupo (larga y calidad por día)" });
    expect(
      origenDeLaSemanaTipo({ bloqueId: "m1", bloqueNombre: "B", miniSemanas: [bloque(false, 0)], arriba: arriba("atleta", { temporada: 2 }), dueno: "atleta" }).texto,
    ).toContain("su temporada");
    expect(
      origenDeLaSemanaTipo({ bloqueId: null, bloqueNombre: null, miniSemanas: null, arriba: arriba("atleta", { temporada: null }), dueno: "atleta" }).de,
    ).toBe("ninguna");
  });

  it("hereda de arriba: la de su grupo y, sin ella, la del entrenador", () => {
    const sinBloque = { bloqueId: "m1", bloqueNombre: "B", miniSemanas: [bloque(false, 0)], dueno: "atleta" as const };
    expect(origenDeLaSemanaTipo({ ...sinBloque, arriba: arriba("atleta_en_grupo", { temporada: null, grupo: 3, entrenador: 2 }) })).toEqual({
      de: "grupo",
      texto: "La de su grupo (larga y calidad por día)",
    });
    expect(origenDeLaSemanaTipo({ ...sinBloque, arriba: arriba("atleta", { temporada: null, entrenador: 2 }) }).de).toBe("entrenador");
  });

  it("si no se pudo leer lo de arriba, lo dice (y el bloque sigue mandando)", () => {
    const fallo = { ok: false as const, error: "x" };
    expect(origenDeLaSemanaTipo({ bloqueId: "m1", bloqueNombre: "B", miniSemanas: [bloque(false, 0)], arriba: fallo, dueno: "atleta" })).toEqual({
      de: "ninguna",
      texto: "No he podido leer la semana tipo de la temporada",
    });
    expect(origenDeLaSemanaTipo({ bloqueId: "m1", bloqueNombre: "B", miniSemanas: [bloque(true, 2)], arriba: null, dueno: "atleta" }).de).toBe("bloque");
  });
});

describe("origenesDeRellenar", () => {
  const tipo = { de: "bloque" as const, texto: "" };
  it("atleta: los cuatro; grupo: sin Foto ni IA", () => {
    expect(origenesDeRellenar({ dueno: "atleta", semanaTipo: tipo, anteriorConSesiones: true, puedeCompletar: true })).toEqual(["semana_tipo", "copiar", "foto", "ia"]);
    expect(origenesDeRellenar({ dueno: "grupo", semanaTipo: tipo, anteriorConSesiones: false, puedeCompletar: true })).toEqual(["semana_tipo"]);
    expect(origenesDeRellenar({ dueno: "grupo", semanaTipo: { de: "ninguna", texto: "" }, anteriorConSesiones: false, puedeCompletar: true })).toEqual([]);
  });

  it("atleta sin objetivos de zona en la semana: sin Foto", () => {
    expect(origenesDeRellenar({ dueno: "atleta", semanaTipo: tipo, anteriorConSesiones: true, puedeCompletar: false })).toEqual(["semana_tipo", "copiar", "ia"]);
  });
});
