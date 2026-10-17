/**
 * El modelo de la técnica de natación guardada (`tecnica-natacion.ts`): el
 * vocabulario es el del repertorio de Swim Pro, lo vacío es `null`, y la regla
 * «lo que dice el coach manda; si no dice, lo guardado».
 */

import { describe, expect, it } from "vitest";

import { SWIM_CARENCIA_CODES } from "@/lib/ai/swim/technique-drills";
import {
  carenciaConGuardadas,
  carenciasDe,
  leerTecnica,
  tecnicaParaElCopiloto,
  tecnicaParaGuardar,
  textoDeTecnica,
} from "./tecnica-natacion";

describe("leerTecnica", () => {
  it("lee las claves del repertorio, sin repetir y en su orden", () => {
    expect(leerTecnica({ carencias: ["patada", "agarre_codo_caido", "patada"], nota: " bilateral " })).toEqual({
      carencias: ["agarre_codo_caido", "patada"],
      nota: "bilateral",
    });
  });

  it("descarta claves que ya no existen sin romper", () => {
    expect(leerTecnica({ carencias: ["vuelta_ciega", "rolido_cadera"] })).toEqual({
      carencias: ["rolido_cadera"],
      nota: null,
    });
  });

  it("vacío, nulo o basura ⇒ null", () => {
    expect(leerTecnica(null)).toBeNull();
    expect(leerTecnica({ carencias: [], nota: "  " })).toBeNull();
    expect(leerTecnica("patada")).toBeNull();
  });

  it("el vocabulario es EL del repertorio (ninguna clave nueva)", () => {
    const todas = leerTecnica({ carencias: [...SWIM_CARENCIA_CODES] });
    expect(todas?.carencias).toEqual([...SWIM_CARENCIA_CODES]);
  });
});

describe("tecnicaParaGuardar", () => {
  it("una clave desconocida es un error", () => {
    const r = tecnicaParaGuardar({ carencias: ["patada", "inventada"], nota: "" });
    expect(r.ok).toBe(false);
  });

  it("nada marcado ni escrito ⇒ guarda null (borra)", () => {
    expect(tecnicaParaGuardar({ carencias: [], nota: "" })).toEqual({ ok: true, valor: null });
  });

  it("una nota demasiado larga es un error", () => {
    expect(tecnicaParaGuardar({ carencias: [], nota: "x".repeat(501) }).ok).toBe(false);
  });
});

describe("carenciasDe", () => {
  it("de una fila de atleta o de grupo con la columna", () => {
    expect(carenciasDe({ tecnica_natacion: { carencias: ["respiracion"] } })).toEqual(["respiracion"]);
    expect(carenciasDe({ tecnica_natacion: null })).toEqual([]);
  });

  it("de lo ya leído, y de nada", () => {
    expect(carenciasDe({ carencias: ["patada"], nota: null })).toEqual(["patada"]);
    expect(carenciasDe(null)).toEqual([]);
  });
});

describe("para el copiloto", () => {
  it("texto y forma con etiquetas", () => {
    const t = { carencias: ["agarre_codo_caido" as const], nota: "sobre todo al respirar" };
    expect(textoDeTecnica(t)).toBe("Agarre / codo caído · nota: sobre todo al respirar");
    expect(tecnicaParaElCopiloto(t)).toEqual({
      carencias: [{ code: "agarre_codo_caido", label: "Agarre / codo caído" }],
      nota: "sobre todo al respirar",
    });
    expect(textoDeTecnica(null)).toBeNull();
  });
});

describe("carenciaConGuardadas", () => {
  const guardada = { carencias: ["rolido_cadera" as const], nota: null };

  it("lo que dice el coach manda", () => {
    const r = carenciaConGuardadas("patada floja", guardada, "Ana");
    expect(r.origen).toBe("dicha");
    expect(r.match.all).toEqual(["patada"]);
    expect(r.aviso).toBeNull();
  });

  it("si no dice cuál, lo guardado, y lo dice", () => {
    const r = carenciaConGuardadas("hazle técnica", guardada, "Ana");
    expect(r.origen).toBe("guardada");
    expect(r.match.code).toBe("rolido_cadera");
    expect(r.aviso).toMatch(/de Ana/);
    expect(r.textoParaPrompt).toMatch(/Rolido \/ cadera/);
  });

  it("sin nada guardado, ninguna", () => {
    const r = carenciaConGuardadas("", null);
    expect(r.origen).toBe("ninguna");
    expect(r.match.code).toBeNull();
  });
});
