import { describe, expect, it } from "vitest";

import { fraseDeHerencia, objetivosEfectivos, quienManda } from "./quien-manda";

const ELITE = { id: "g1", nombre: "Élite", color: "azul" };

describe("quienManda — excepción → grupo → ficha", () => {
  it("sin grupo manda la ficha", () => {
    expect(quienManda({ grupo: null, excepcion: false, delGrupo: 2, deLaFicha: 4 })).toEqual({
      valor: 4,
      origen: "ficha",
      grupo: null,
    });
  });

  it("en grupo manda el grupo aunque la ficha diga otra cosa", () => {
    expect(quienManda({ grupo: ELITE, excepcion: false, delGrupo: 3, deLaFicha: 4 })).toEqual({
      valor: 3,
      origen: "grupo",
      grupo: ELITE,
    });
  });

  it("la excepción explícita gana al grupo y se marca como tal", () => {
    expect(quienManda({ grupo: ELITE, excepcion: true, delGrupo: 3, deLaFicha: 4 })).toEqual({
      valor: 4,
      origen: "excepcion",
      grupo: ELITE,
    });
  });

  it("excepción con ficha vacía ⇒ null (no se cuela el del grupo)", () => {
    expect(quienManda({ grupo: ELITE, excepcion: true, delGrupo: 3, deLaFicha: null }).valor).toBeNull();
  });

  it("grupo que no lo decide ⇒ cae a la ficha", () => {
    expect(quienManda({ grupo: ELITE, excepcion: false, delGrupo: null, deLaFicha: 4 })).toEqual({
      valor: 4,
      origen: "ficha",
      grupo: ELITE,
    });
  });

  it("un valor del grupo NO usable cae a la ficha", () => {
    const r = quienManda({ grupo: ELITE, excepcion: false, delGrupo: 99, deLaFicha: 4, usable: (v) => v <= 8 });
    expect(r).toEqual({ valor: 4, origen: "ficha", grupo: ELITE });
  });
});

describe("objetivosEfectivos", () => {
  const propiaSuelta = { id: "p1", event_date: "2027-05-01", periodization_id: null };
  const propiaDePlan = { id: "p2", event_date: "2027-07-12", periodization_id: "plan-1" };
  const delGrupoA = { id: "g-a", event_date: "2027-07-12", periodization_id: null };
  const delGrupoB = { id: "g-b", event_date: "2027-06-01", periodization_id: null };

  it("sin grupo: las propias, en el orden en que llegaron", () => {
    const r = objetivosEfectivos({ grupo: null, excepcion: false, propias: [propiaDePlan, propiaSuelta], delGrupo: [] });
    expect(r.eventos.map((e) => e.id)).toEqual(["p2", "p1"]);
    expect(r.origen).toBe("ficha");
  });

  it("manda el grupo: sus carreras + las vinculadas a un plan; las sueltas quedan a la vista sin uso", () => {
    const r = objetivosEfectivos({
      grupo: ELITE,
      excepcion: false,
      propias: [propiaSuelta, propiaDePlan],
      delGrupo: [delGrupoA, delGrupoB],
    });
    expect(r.origen).toBe("grupo");
    // La del grupo del 12-jul NO se duplica: ese día ya es la carrera de un plan suyo.
    expect(r.eventos.map((e) => e.id)).toEqual(["g-b", "p2"]);
    expect(r.propiasSinUso.map((e) => e.id)).toEqual(["p1"]);
  });

  it("excepción de objetivos: las propias, origen excepcion", () => {
    const r = objetivosEfectivos({ grupo: ELITE, excepcion: true, propias: [propiaSuelta], delGrupo: [delGrupoA] });
    expect(r.origen).toBe("excepcion");
    expect(r.eventos.map((e) => e.id)).toEqual(["p1"]);
  });

  it("grupo sin carreras: cae a la ficha", () => {
    const r = objetivosEfectivos({ grupo: ELITE, excepcion: false, propias: [propiaSuelta], delGrupo: [] });
    expect(r.origen).toBe("ficha");
    expect(r.eventos.map((e) => e.id)).toEqual(["p1"]);
    expect(r.propiasSinUso).toEqual([]);
  });
});

describe("fraseDeHerencia — la herencia se ve", () => {
  it("dice quién manda y con qué valor", () => {
    expect(fraseDeHerencia({ origen: "grupo", grupo: ELITE }, "3+1")).toBe("En grupo Élite: manda el grupo (3+1)");
    expect(fraseDeHerencia({ origen: "excepcion", grupo: ELITE }, "4+1")).toBe(
      "En grupo Élite: excepción, manda su ficha (4+1)",
    );
    expect(fraseDeHerencia({ origen: "ficha", grupo: ELITE }, "4+1")).toBe(
      "En grupo Élite: el grupo no lo fija; manda su ficha (4+1)",
    );
    expect(fraseDeHerencia({ origen: "ficha", grupo: null }, "4+1")).toBeNull();
  });
});
