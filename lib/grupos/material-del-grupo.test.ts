import { describe, expect, it } from "vitest";

import { apartadoPuesto, materialQueRige } from "./material-del-grupo";

describe("materialQueRige", () => {
  const grupo = { rodillo: true, cinta: false, barra: true, mancuernas: true, pool_days: [2, 4], gym_dias: [1] };

  it("sin grupo, el del atleta tal cual", () => {
    const r = materialQueRige({ rodillo: true }, null);
    expect(r.perfil).toEqual({ rodillo: true });
    expect(Object.values(r.delGrupo).every((v) => !v)).toBe(true);
  });

  it("atleta sin nada: todos los apartados del grupo", () => {
    const r = materialQueRige(null, grupo);
    expect(r.perfil).toEqual(grupo);
    expect(r.delGrupo).toEqual({ material: true, gimnasio: true, piscina: true, diasGimnasio: true });
  });

  it("casillas todas a false cuentan como «no puesto»", () => {
    const r = materialQueRige({ rodillo: false, bici_exterior: false, barra: false }, grupo);
    expect(r.perfil.rodillo).toBe(true);
    expect(r.perfil.barra).toBe(true);
    expect(r.delGrupo.material).toBe(true);
    expect(r.delGrupo.gimnasio).toBe(true);
  });

  it("por apartado: lo suyo manda entero donde puso algo", () => {
    const atleta = { bici_exterior: true, rodillo: false, pool_days: [6] };
    const r = materialQueRige(atleta, grupo);
    // Material suyo: el rodillo del grupo NO entra.
    expect(r.perfil.rodillo).toBe(false);
    expect(r.perfil.bici_exterior).toBe(true);
    expect(r.perfil.pool_days).toEqual([6]);
    expect(r.delGrupo).toEqual({ material: false, gimnasio: true, piscina: false, diasGimnasio: true });
    expect(r.perfil.barra).toBe(true);
    expect(r.perfil.gym_dias).toEqual([1]);
  });

  it("el grupo sin un apartado no lo pone", () => {
    const r = materialQueRige({}, { rodillo: true });
    expect(r.delGrupo).toEqual({ material: true, gimnasio: false, piscina: false, diasGimnasio: false });
    expect(r.perfil).toEqual({ rodillo: true });
  });

  it("no muta las entradas", () => {
    const atleta = { rodillo: false };
    const g = { rodillo: true, pool_days: [1] };
    materialQueRige(atleta, g);
    expect(atleta).toEqual({ rodillo: false });
    expect(g).toEqual({ rodillo: true, pool_days: [1] });
  });
});

describe("apartadoPuesto", () => {
  it("lee cada apartado", () => {
    expect(apartadoPuesto({ cinta: true }, "material")).toBe(true);
    expect(apartadoPuesto({ cinta: false }, "material")).toBe(false);
    expect(apartadoPuesto({ comba: true }, "gimnasio")).toBe(true);
    expect(apartadoPuesto({ pool_days: [] }, "piscina")).toBe(false);
    expect(apartadoPuesto(null, "diasGimnasio")).toBe(false);
  });
});
