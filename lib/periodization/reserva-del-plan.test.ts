import { describe, expect, it } from "vitest";

import { FUNCIONES_EN_RESERVA } from "@/lib/ajustes/funciones-en-reserva";
import {
  SECCIONES_DE_RESERVA_DEL_PLAN,
  entradasDelMas,
  rutaDeReservaDelPlan,
  seccionesEncendidas,
} from "./reserva-del-plan";

const A = "f9c80290-70b2-4c30-8bfd-158a38746fd5";
const P = "deea0d1f-7942-480f-a626-a2452b8d1fe2";

describe("las funciones en reserva de un plan", () => {
  it("todo apagado (lo de por defecto): el menú «Más» no tiene entradas", () => {
    expect(entradasDelMas([], A, P)).toEqual([]);
    expect(seccionesEncendidas([])).toEqual([]);
  });

  it("cada encendida es una entrada, con el nombre del catálogo y su sección", () => {
    expect(entradasDelMas(["clonar_plan", "individualizacion"], A, P)).toEqual([
      {
        clave: "individualizacion",
        etiqueta: "Individualización",
        href: `/athletes/${A}/temporada/reserva?plan=${P}#individualizacion`,
      },
      {
        clave: "clonar_plan",
        etiqueta: "Clonar a otro atleta",
        href: `/athletes/${A}/temporada/reserva?plan=${P}#clonar_plan`,
      },
    ]);
  });

  it("«Comparar atletas» abre la comparación con este plan ya elegido", () => {
    expect(entradasDelMas(["comparar_atletas"], A, P)).toEqual([
      { clave: "comparar_atletas", etiqueta: "Comparar atletas", href: `/periodization/comparar?ids=${P}` },
    ]);
  });

  it("la fila «Test» y los objetivos por periodo no son entradas: salen en la Foto y dentro de otras secciones", () => {
    expect(entradasDelMas(["semana_test", "objetivos_periodo"], A, P)).toEqual([]);
  });

  it("todas las funciones del catálogo tienen sitio: sección, comparar, Test u objetivos por periodo", () => {
    const conSitio = new Set<string>([...SECCIONES_DE_RESERVA_DEL_PLAN, "comparar_atletas", "semana_test", "objetivos_periodo"]);
    for (const f of FUNCIONES_EN_RESERVA) expect(conSitio.has(f.clave)).toBe(true);
  });

  it("la página de reserva, con y sin sección", () => {
    expect(rutaDeReservaDelPlan(A, P)).toBe(`/athletes/${A}/temporada/reserva?plan=${P}`);
    expect(rutaDeReservaDelPlan(A, P, "motor_foto")).toBe(`/athletes/${A}/temporada/reserva?plan=${P}#motor_foto`);
  });
});
