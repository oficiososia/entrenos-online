import { describe, expect, it } from "vitest";

import { carrerasDelGrupoParaElAtleta, type FilaParaFicha } from "./carreras-del-atleta";
import { carrerasEfectivas } from "./carreras-efectivas";

const g = (id: string, carrera: string, fecha: string, priority = "A"): FilaParaFicha => ({
  id,
  carrera_id: carrera,
  name: carrera,
  event_date: fecha,
  priority,
});

const liga = g("g-liga", "Liga", "2027-01-30");
const copa = g("g-copa", "Copa", "2027-05-15");
const tri = g("g-tri", "Triatlón", "2027-03-01", "B");

describe("carrerasDelGrupoParaElAtleta — cada carrera del grupo, cambiable una a una", () => {
  it("hereda, apuntado él con otra prioridad, y baja: cada una con lo que vale PARA ÉL, por fecha", () => {
    const suyaB: FilaParaFicha = { id: "p-copa", carrera_id: "Copa", name: "Copa", event_date: "2027-05-15", priority: "B" };
    const baja: FilaParaFicha = { id: "b-tri", carrera_id: "Triatlón", name: "Triatlón", event_date: "2027-03-01", priority: "C", participa: false };
    const r = carrerasDelGrupoParaElAtleta([copa, liga, tri], [suyaB, baja]);
    expect(r.map((c) => [c.nombre, c.estado, c.prioridad, c.prioridadDelGrupo])).toEqual([
      ["Liga", "va_con_el_grupo", "A", "A"],
      ["Triatlón", "no_va", null, "B"],
      ["Copa", "va_con_la_suya", "B", "A"],
    ]);
    expect(r.find((c) => c.nombre === "Copa")?.suParticipacionId).toBe("p-copa");
  });

  it("dice lo MISMO que el resolvedor del motor (una sola regla)", () => {
    const suyaB: FilaParaFicha = { id: "p-copa", carrera_id: "Copa", name: "Copa", event_date: "2027-05-15", priority: "B" };
    const baja: FilaParaFicha = { id: "b-tri", carrera_id: "Triatlón", name: "Triatlón", event_date: "2027-03-01", priority: "C", participa: false };
    const ficha = carrerasDelGrupoParaElAtleta([copa, liga, tri], [suyaB, baja]);
    const motor = carrerasEfectivas({ grupo: { id: "g", nombre: "G", color: "" }, propias: [suyaB, baja], delGrupo: [copa, liga, tri] });
    const vaSegunFicha = ficha.filter((c) => c.estado !== "no_va").map((c) => [c.carreraId, c.prioridad]);
    const vaSegunMotor = motor.eventos.map((e) => [e.carrera_id, e.priority]);
    expect(vaSegunFicha.sort()).toEqual(vaSegunMotor.sort());
  });

  it("su participación con plan se marca (no se le da de baja desde aquí)", () => {
    const dePlan: FilaParaFicha = { id: "p", carrera_id: "Liga", name: "Liga", event_date: "2027-01-30", priority: "A", periodization_id: "P1" };
    expect(carrerasDelGrupoParaElAtleta([liga], [dePlan])[0]).toMatchObject({ estado: "va_con_la_suya", conPlan: true });
  });
});
