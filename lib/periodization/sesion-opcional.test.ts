import { describe, expect, it } from "vitest";

import {
  anotarSinOpcional,
  camposDeOpcional,
  faltaLaColumnaOpcional,
  leerOpcional,
  sinOpcional,
  sumaALoPrevisto,
} from "./sesion-opcional";

describe("la marca «Opcional» (decisión 15)", () => {
  it("se lee de la fila solo si la consulta trajo la columna", () => {
    expect(leerOpcional({ opcional: true })).toBe(true);
    expect(leerOpcional({ opcional: null })).toBe(false);
    expect(leerOpcional({ id: "x" })).toBeUndefined();
  });

  it("«Aplicar» la escribe tal cual; sin marca conocida, nada", () => {
    expect(camposDeOpcional({ opcional: true })).toEqual({ opcional: true });
    expect(camposDeOpcional({ opcional: false })).toEqual({ opcional: false });
    expect(camposDeOpcional({})).toEqual({});
  });

  it("no suma a lo previsto, salvo hecha", () => {
    expect(sumaALoPrevisto({ opcional: true, status: "planned" })).toBe(false);
    expect(sumaALoPrevisto({ opcional: true, status: "skipped" })).toBe(false);
    expect(sumaALoPrevisto({ opcional: true, status: "completed" })).toBe(true);
    expect(sumaALoPrevisto({ status: "planned" })).toBe(true);
  });

  it("detecta su columna que falta (42703 / PGRST204), no otra", () => {
    expect(faltaLaColumnaOpcional({ code: "42703", message: 'column workout_assignments.opcional does not exist' })).toBe(true);
    expect(faltaLaColumnaOpcional({ code: "PGRST204", message: "Could not find the 'opcional' column" })).toBe(true);
    expect(faltaLaColumnaOpcional({ code: "42703", message: "column marco_editado does not exist" })).toBe(false);
    expect(faltaLaColumnaOpcional(null)).toBe(false);
  });

  it("se anota por cliente", () => {
    const a = {};
    const b = {};
    anotarSinOpcional(a);
    expect(sinOpcional(a)).toBe(true);
    expect(sinOpcional(b)).toBe(false);
  });
});
