import { describe, expect, it } from "vitest";

import { filasPlanificadoYHecho, medidaPlanificada } from "./planificado-y-hecho";

const fila = (filas: ReturnType<typeof filasPlanificadoYHecho>, clave: string) => filas.find((f) => f.clave === clave)!;

describe("medidaPlanificada", () => {
  it("la del plan manda sobre la del bloque", () => {
    expect(medidaPlanificada({ disciplina: "carrera", duracionDelPlanS: 2400, duracionDelBloqueS: 3000, distanciaDelBloqueM: 8740 })).toEqual({
      duracionS: 2400,
      metros: 8740,
    });
  });
  it("sin nada, nada (no un cero)", () => {
    expect(medidaPlanificada({ disciplina: "carrera" })).toEqual({ duracionS: null, metros: null });
  });
});

describe("filasPlanificadoYHecho", () => {
  it("carrera de TP: 40' y 8,74 km planificados; lo hecho de la actividad", () => {
    const filas = filasPlanificadoYHecho(
      { disciplina: "carrera", duracionDelPlanS: 2400, distanciaDelPlanM: 8740, tss: 33 },
      { moving_time_s: 2459, distance_m: 8800, tss: 35 },
    );
    expect(fila(filas, "duracion").planificado).toBeTruthy();
    expect(fila(filas, "distancia")).toMatchObject({ planificado: "8,74 km", hecho: "8,8 km" });
    expect(fila(filas, "velocidad").planificado).toBe("13,1 km/h");
    expect(fila(filas, "ritmo").planificado).toBe("4:35 /km");
    expect(fila(filas, "tss")).toMatchObject({ planificado: "33", hecho: "35" });
  });
  it("natación: metros y ritmo por 100 m, sin inventar lo que falta", () => {
    const filas = filasPlanificadoYHecho({ disciplina: "natacion", distanciaDelBloqueM: 2000 }, null);
    expect(fila(filas, "distancia").planificado).toBe("2000 m");
    expect(fila(filas, "ritmo").planificado).toBeNull();
    expect(fila(filas, "duracion").hecho).toBeNull();
  });
  it("sin actividad, el TSS apuntado", () => {
    expect(fila(filasPlanificadoYHecho({ disciplina: "ciclismo" }, null, 61), "tss").hecho).toBe("61");
  });
});
