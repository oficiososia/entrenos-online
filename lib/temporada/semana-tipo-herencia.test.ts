import { describe, expect, it } from "vitest";

import { cadenaDeLaSemanaTipo, duenoDeLaCadena, propiaSiHayFilas, resolverSemanaTipo } from "./semana-tipo-herencia";

describe("duenoDeLaCadena", () => {
  it("grupo, atleta que sigue a un grupo y atleta suelto", () => {
    expect(duenoDeLaCadena({ group_id: "g", group_plan_id: null })).toBe("grupo");
    expect(duenoDeLaCadena({ group_id: null, group_plan_id: "pg" })).toBe("atleta_en_grupo");
    expect(duenoDeLaCadena({ group_id: null })).toBe("atleta");
  });
});

describe("cadenaDeLaSemanaTipo", () => {
  it("entrenador → grupo → temporada → bloque, según el dueño", () => {
    expect(cadenaDeLaSemanaTipo("grupo")).toEqual(["bloque", "grupo", "entrenador"]);
    expect(cadenaDeLaSemanaTipo("atleta_en_grupo")).toEqual(["bloque", "temporada", "grupo", "entrenador"]);
    expect(cadenaDeLaSemanaTipo("atleta")).toEqual(["bloque", "temporada", "entrenador"]);
  });
  it("desde un nivel intermedio, y un nivel que no está en la cadena", () => {
    expect(cadenaDeLaSemanaTipo("grupo", "grupo")).toEqual(["grupo", "entrenador"]);
    expect(cadenaDeLaSemanaTipo("atleta", "grupo")).toEqual([]);
  });
});

describe("resolverSemanaTipo", () => {
  it("el bloque con la suya manda, aunque arriba haya", () => {
    const r = resolverSemanaTipo({ dueno: "atleta_en_grupo", niveles: { bloque: ["b"], temporada: ["t"], grupo: ["g"], entrenador: ["e"] } });
    expect(r).toEqual({ nivel: "bloque", sesiones: ["b"], heredada: false });
  });

  it("la propia vacía es suya: no hereda", () => {
    const r = resolverSemanaTipo({ dueno: "atleta", niveles: { bloque: [], entrenador: ["e"] } });
    expect(r).toEqual({ nivel: "bloque", sesiones: [], heredada: false });
  });

  it("el atleta en grupo sin la suya hereda la del grupo; sin la del grupo, la del entrenador", () => {
    expect(resolverSemanaTipo({ dueno: "atleta_en_grupo", niveles: { bloque: null, temporada: null, grupo: ["g"], entrenador: ["e"] } })).toEqual({
      nivel: "grupo",
      sesiones: ["g"],
      heredada: true,
    });
    expect(resolverSemanaTipo({ dueno: "atleta_en_grupo", niveles: { grupo: null, entrenador: ["e"] } }).nivel).toBe("entrenador");
  });

  it("el atleta suelto no mira ningún grupo", () => {
    expect(resolverSemanaTipo({ dueno: "atleta", niveles: { grupo: ["g"], entrenador: ["e"] } }).nivel).toBe("entrenador");
  });

  it("desde el grupo: la suya o la del entrenador; nada → ninguna", () => {
    expect(resolverSemanaTipo({ dueno: "grupo", desde: "grupo", niveles: { grupo: ["g"] } })).toEqual({ nivel: "grupo", sesiones: ["g"], heredada: false });
    expect(resolverSemanaTipo({ dueno: "grupo", desde: "grupo", niveles: { grupo: null, entrenador: ["e"] } })).toEqual({
      nivel: "entrenador",
      sesiones: ["e"],
      heredada: true,
    });
    expect(resolverSemanaTipo({ dueno: "grupo", niveles: {} })).toEqual({ nivel: "ninguna", sesiones: [], heredada: false });
  });
});

describe("propiaSiHayFilas", () => {
  it("con filas, la suya; sin filas o sin leer, hereda", () => {
    expect(propiaSiHayFilas([1])).toEqual([1]);
    expect(propiaSiHayFilas([])).toBeNull();
    expect(propiaSiHayFilas(null)).toBeNull();
  });
});
