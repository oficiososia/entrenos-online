import { describe, expect, it } from "vitest";

import { hrefDeVistaDelAtleta } from "./mapa-temporada/vista-del-atleta";
import { RUTA_TEMPORADA_DEL_EQUIPO, rutaDePlanNuevo, rutaDelPlan } from "./ruta-del-plan";

const PLAN = "deea0d1f-7942-480f-a626-a2452b8d1fe2";
const ATLETA = "f9c80290-70b2-4c30-8bfd-158a38746fd5";
const GRUPO = "a5832b89-4346-489d-bf33-c3caddb63a68";

describe("rutaDelPlan", () => {
  it("el plan de un atleta abre su mapa; con vista foto, su Foto — el mismo enlace que su conmutador", () => {
    expect(rutaDelPlan({ id: PLAN, athleteId: ATLETA })).toBe(`/athletes/${ATLETA}/temporada?plan=${PLAN}`);
    expect(rutaDelPlan({ id: PLAN, athleteId: ATLETA }, { vista: "foto" })).toBe(
      `/athletes/${ATLETA}/temporada?vista=foto&plan=${PLAN}`,
    );
    expect(rutaDelPlan({ id: PLAN, athleteId: ATLETA }, { vista: "foto" })).toBe(hrefDeVistaDelAtleta(ATLETA, PLAN, "foto"));
  });

  it("el plan de un grupo abre la pestaña Temporada de su ficha", () => {
    expect(rutaDelPlan({ id: PLAN, groupId: GRUPO })).toBe(`/athletes/grupos/${GRUPO}?tab=temporada&plan=${PLAN}`);
    // La vista solo existe para el atleta: en el grupo no cambia nada.
    expect(rutaDelPlan({ id: PLAN, groupId: GRUPO }, { vista: "foto" })).toBe(
      `/athletes/grupos/${GRUPO}?tab=temporada&plan=${PLAN}`,
    );
  });

  it("si tiene atleta manda el atleta; sin dueño, la temporada del equipo", () => {
    expect(rutaDelPlan({ id: PLAN, athleteId: ATLETA, groupId: GRUPO })).toBe(`/athletes/${ATLETA}/temporada?plan=${PLAN}`);
    expect(rutaDelPlan({ id: PLAN })).toBe("/athletes?vista=temporada");
    expect(rutaDelPlan({ id: PLAN, athleteId: null, groupId: null })).toBe(RUTA_TEMPORADA_DEL_EQUIPO);
  });

  it("un plan nuevo se empieza en el borrador del mapa del atleta", () => {
    expect(rutaDePlanNuevo(ATLETA)).toBe(`/athletes/${ATLETA}/temporada?nuevo=1`);
    expect(rutaDePlanNuevo(null)).toBe("/athletes?vista=temporada");
  });
});
