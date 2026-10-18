/**
 * La técnica que tiene en cuenta «Pide un entreno» (`tecnica.ts`): qué rige
 * (grupo, mesociclo, atleta), cómo se combina y la línea de la pantalla. Lo
 * que va al calentamiento, en `tecnica-en-el-calentamiento.test.ts`. Puro.
 */

import { describe, expect, it } from "vitest";

import { lineaDeLaTecnica, resolverTecnicaDelPedido } from "./tecnica";

const PATADA = { carencias: ["patada" as const], nota: null };
const AGARRE = { carencias: ["agarre_codo_caido" as const], nota: null };

describe("resolverTecnicaDelPedido", () => {
  it("sin nada leído (la biblioteca), nada", () => {
    expect(resolverTecnicaDelPedido(null)).toBeNull();
    expect(resolverTecnicaDelPedido({})).toBeNull();
    expect(resolverTecnicaDelPedido({ grupo: { nombre: "Máster", base: null, mesociclo: null }, atleta: { nombre: "Ana", tecnica: null } })).toBeNull();
  });

  it("grupo sin mesociclo propio: la del grupo", () => {
    expect(resolverTecnicaDelPedido({ grupo: { nombre: "Máster", base: PATADA, mesociclo: null } })).toEqual({
      grupo: { nombre: "Máster", tecnica: PATADA, delMesociclo: false },
      atleta: null,
    });
  });

  it("grupo con técnica propia en el mesociclo: manda la del mesociclo", () => {
    const r = resolverTecnicaDelPedido({ grupo: { nombre: "Máster", base: PATADA, mesociclo: { valor: AGARRE } } });
    expect(r?.grupo).toEqual({ nombre: "Máster", tecnica: AGARRE, delMesociclo: true });
  });

  it("mesociclo con propia VACÍA: ese día no hay foco del grupo (no vuelve a la base)", () => {
    expect(resolverTecnicaDelPedido({ grupo: { nombre: "Máster", base: PATADA, mesociclo: { valor: null } } })).toBeNull();
  });

  it("atleta en un grupo: foco del grupo + sus adaptaciones (sin repetir lo del foco)", () => {
    const r = resolverTecnicaDelPedido({
      grupo: { nombre: "Máster", base: PATADA, mesociclo: { valor: AGARRE } },
      atleta: { nombre: "Ana García", tecnica: { carencias: ["agarre_codo_caido", "respiracion"], nota: "respira solo a la derecha" } },
    });
    expect(r).toEqual({
      grupo: { nombre: "Máster", tecnica: AGARRE, delMesociclo: true },
      atleta: { nombre: "Ana García", tecnica: { carencias: ["respiracion"], nota: "respira solo a la derecha" } },
    });
  });

  it("si todo lo del atleta ya es foco del grupo y no tiene nota, no hay adaptaciones", () => {
    const r = resolverTecnicaDelPedido({ grupo: { nombre: "Máster", base: PATADA, mesociclo: null }, atleta: { nombre: "Ana", tecnica: PATADA } });
    expect(r?.atleta).toBeNull();
  });

  it("atleta sin grupo (o sin técnica en el grupo): lo suyo, solo", () => {
    const r = resolverTecnicaDelPedido({ grupo: null, atleta: { nombre: "Ana", tecnica: PATADA } });
    expect(r).toEqual({ grupo: null, atleta: { nombre: "Ana", tecnica: PATADA } });
  });
});

describe("lineaDeLaTecnica", () => {
  it("sin técnica, nada", () => {
    expect(lineaDeLaTecnica(null)).toBeNull();
  });

  it("dice de quién y qué carencias", () => {
    const r = resolverTecnicaDelPedido({
      grupo: { nombre: "Máster", base: null, mesociclo: { valor: PATADA } },
      atleta: { nombre: "Ana", tecnica: { carencias: ["respiracion"], nota: null } },
    });
    expect(lineaDeLaTecnica(r)).toBe("Técnica: grupo Máster, este mesociclo (Patada) · adaptaciones de Ana (Respiración)");
    expect(lineaDeLaTecnica({ grupo: null, atleta: { nombre: "Ana", tecnica: PATADA } })).toBe("Técnica: Ana (Patada)");
  });

  it("con el calentamiento que la lleva, dice que va en el calentamiento y con qué ejercicios", () => {
    const t = { grupo: { nombre: "Máster", tecnica: PATADA, delMesociclo: true }, atleta: null };
    const enElCalentamiento = {
      ejercicios: [
        { id: "patada_tabla", nombre: "patada con tabla", escritura: "PIES TABLA", repeticiones: 4 },
        { id: "patada_lado", nombre: "patada de lado", escritura: "PIES", repeticiones: 4 },
      ],
    };
    expect(lineaDeLaTecnica(t, enElCalentamiento)).toBe(
      "Técnica en el calentamiento: grupo Máster, este mesociclo (Patada) — patada con tabla, patada de lado",
    );
    // Sin calentamiento con técnica (no cupo, o no hay marco), la línea de antes.
    expect(lineaDeLaTecnica(t, null)).toBe("Técnica: grupo Máster, este mesociclo (Patada)");
  });
});
