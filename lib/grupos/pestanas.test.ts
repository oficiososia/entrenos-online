import { describe, expect, it } from "vitest";

import { esPestanaDelGrupo, pestanaInicial } from "./pestanas";

describe("pestañas de la ficha del grupo", () => {
  it("solo valen Grupo, Carreras, Temporada y Comunidad", () => {
    expect(esPestanaDelGrupo("grupo")).toBe(true);
    expect(esPestanaDelGrupo("carreras")).toBe(true);
    expect(esPestanaDelGrupo("temporada")).toBe(true);
    expect(esPestanaDelGrupo("comunidad")).toBe(true);
    expect(esPestanaDelGrupo("plan")).toBe(false);
    expect(esPestanaDelGrupo(null)).toBe(false);
  });

  it("manda ?tab=; sin él, Temporada si se llega a un plan o a un alta, y si no Grupo", () => {
    expect(pestanaInicial({ tab: "carreras", alta: true, plan: true, nuevo: false })).toBe("carreras");
    expect(pestanaInicial({ tab: "comunidad", alta: false, plan: false, nuevo: false })).toBe("comunidad");
    expect(pestanaInicial({ tab: "x", alta: false, plan: false, nuevo: false })).toBe("grupo");
    expect(pestanaInicial({ alta: true, plan: false, nuevo: false })).toBe("temporada");
    expect(pestanaInicial({ alta: false, plan: true, nuevo: false })).toBe("temporada");
    expect(pestanaInicial({ alta: false, plan: false, nuevo: true })).toBe("temporada");
    expect(pestanaInicial({ alta: false, plan: false, nuevo: false })).toBe("grupo");
  });
});
