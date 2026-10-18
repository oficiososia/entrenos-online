/**
 * La técnica que tiene en cuenta «Pide un entreno» (`tecnica.ts`): qué rige
 * (grupo, mesociclo, atleta), cómo se combina, la línea de la pantalla y lo
 * que va al prompt. Puro.
 */

import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { instruccionDeTecnica, lineaDeLaTecnica, resolverTecnicaDelPedido, vocabularioParaLaCarencia } from "./tecnica";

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
});

describe("vocabularioParaLaCarencia", () => {
  it("sale de su vocabulario y el lector lo lee entero dentro de una serie", () => {
    const patada = vocabularioParaLaCarencia("patada");
    expect(patada.join(" ")).toMatch(/pies/);
    expect(patada.join(" ")).toMatch(/TABLA/);
    expect(vocabularioParaLaCarencia("respiracion").join(" ")).toMatch(/RESP C3/);
    for (const linea of [...patada, ...vocabularioParaLaCarencia("agarre_codo_caido")]) {
      const sigla = linea.replace(/`/g, "").split(/[ /(]/)[0]!;
      expect(parseWorkoutDescription(`6x200Z2 ${sigla}`, "natacion").status, sigla).toBe("parsed");
    }
  });
});

describe("instruccionDeTecnica", () => {
  it("sin técnica, nada", () => {
    expect(instruccionDeTecnica(null)).toBeNull();
  });

  it("foco del grupo en el mesociclo, adaptaciones del atleta y su vocabulario; nada inventado", () => {
    const t = resolverTecnicaDelPedido({
      grupo: { nombre: "Máster", base: null, mesociclo: { valor: PATADA } },
      atleta: { nombre: "Ana", tecnica: { carencias: ["respiracion"], nota: "respira solo a la derecha" } },
    });
    const s = instruccionDeTecnica(t)!;
    expect(s).toMatch(/el grupo Máster en este mesociclo \(el foco común\): Patada/);
    expect(s).toMatch(/Adaptaciones de Ana sobre ese foco: Respiración .*respira solo a la derecha/);
    expect(s).toMatch(/RESP C3/);
    expect(s).toMatch(/Nada fuera de ese vocabulario/);
    expect(s).not.toMatch(/serie que pide/);
    expect(instruccionDeTecnica(t, { serieDictada: true })).toMatch(/sin cambiar la serie que pide/);
  });
});
