import { describe, expect, it } from "vitest";

import { esDeGrupo } from "./bandeja-queries";

describe("el atleta de una invitación es de grupo", () => {
  const enGrupo = new Set(["ficha-del-grupo"]);

  it("si el enlace lleva grupo (el de grupo, sus hijas o uno suelto con grupo)", () => {
    expect(esDeGrupo({ grupo_id: "g", tipo: "grupo", athlete_id: null }, enGrupo)).toBe(true);
    expect(esDeGrupo({ grupo_id: "g", tipo: "individual", athlete_id: null }, enGrupo)).toBe(true);
  });

  it("si completa una ficha que ya es de un grupo", () => {
    expect(esDeGrupo({ grupo_id: null, tipo: "completar", athlete_id: "ficha-del-grupo" }, enGrupo)).toBe(true);
    expect(esDeGrupo({ grupo_id: null, tipo: "completar", athlete_id: "ficha-suelta" }, enGrupo)).toBe(false);
  });

  it("un enlace suelto sin grupo, no", () => {
    expect(esDeGrupo({ grupo_id: null, tipo: "individual", athlete_id: null }, enGrupo)).toBe(false);
  });
});
