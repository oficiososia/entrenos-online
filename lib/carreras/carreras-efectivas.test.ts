import { describe, expect, it } from "vitest";

import {
  carrerasEfectivas,
  subgruposPorCarrera,
  type ParticipacionDeCalendario,
} from "./carreras-efectivas";

const ADARRAGA = { id: "g1", nombre: "Adarraga", color: "azul" };

type Fila = {
  id: string;
  carrera_id?: string | null;
  participa?: boolean;
  periodization_id?: string | null;
  event_date: string;
  name: string;
  priority?: string;
};

const liga1: Fila = { id: "gl1", carrera_id: "c-liga1", event_date: "2027-01-30", name: "Liga 1" };
const copa: Fila = { id: "gcopa", carrera_id: "c-copa", event_date: "2027-05-15", name: "Copa del Rey" };
const avilesJavi: Fila = { id: "pj", carrera_id: "c-aviles", event_date: "2027-04-03", name: "Cto. España Duatlón", priority: "A" };

describe("carrerasEfectivas — las del grupo ∪ las propias", () => {
  it("sin grupo: las suyas, en el orden de entrada", () => {
    const r = carrerasEfectivas({ grupo: null, propias: [avilesJavi], delGrupo: [] });
    expect(r.eventos).toEqual([avilesJavi]);
    expect(r.heredadas).toEqual([]);
  });

  it("en grupo: la liga del grupo MÁS su campeonato, por fecha", () => {
    const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [avilesJavi], delGrupo: [copa, liga1] });
    expect(r.eventos.map((e) => e.id)).toEqual(["gl1", "pj", "gcopa"]);
    expect(r.heredadas.map((e) => e.id)).toEqual(["gcopa", "gl1"]);
  });

  it("una carrera del grupo en la que él está apuntado no se duplica: cuenta la suya", () => {
    const suyaEnLaCopa: Fila = { id: "pcopa", carrera_id: "c-copa", event_date: "2027-05-15", name: "Copa del Rey", priority: "B" };
    const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [suyaEnLaCopa], delGrupo: [copa, liga1] });
    expect(r.eventos.map((e) => e.id)).toEqual(["gl1", "pcopa"]);
  });

  it("una baja en una carrera del grupo: no cuenta y se enseña en noVa", () => {
    const baja: Fila = { id: "bcopa", carrera_id: "c-copa", participa: false, event_date: "2027-05-15", name: "Copa del Rey" };
    const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [baja], delGrupo: [copa, liga1] });
    expect(r.eventos.map((e) => e.id)).toEqual(["gl1"]);
    expect(r.noVa.map((e) => e.id)).toEqual(["gcopa"]);
  });

  it("se cambian una a una: no va a la Copa (baja) y la Liga, para él, B (su participación manda)", () => {
    const baja: Fila = { id: "bcopa", carrera_id: "c-copa", participa: false, event_date: "2027-05-15", name: "Copa del Rey" };
    const ligaB: Fila = { id: "pliga", carrera_id: "c-liga1", event_date: "2027-01-30", name: "Liga 1", priority: "B" };
    const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [baja, ligaB, avilesJavi], delGrupo: [copa, liga1] });
    expect(r.eventos.map((e) => [e.id, e.priority ?? "del grupo"])).toEqual([
      ["pliga", "B"],
      ["pj", "A"],
    ]);
    expect(r.heredadas).toEqual([]);
    expect(r.noVa.map((e) => e.id)).toEqual(["gcopa"]);
  });

  it("grupo sin carreras: sus carreras, en su orden", () => {
    const otra: Fila = { id: "p2", carrera_id: "c2", event_date: "2027-01-01", name: "Otra" };
    const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [avilesJavi, otra], delGrupo: [] });
    expect(r.eventos.map((e) => e.id)).toEqual(["pj", "p2"]);
  });

  describe("sin el modelo de carrera (filas sin carrera_id)", () => {
    const sin = (f: Fila): Fila => ({ ...f, carrera_id: null });
    it("mismo día y mismo nombre = la misma carrera (no se duplica)", () => {
      const suya = { ...sin(copa), id: "p", name: "  copa del rey " };
      const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [suya], delGrupo: [sin(copa)] });
      expect(r.eventos.map((e) => e.id)).toEqual(["p"]);
    });
    it("la suya vinculada a un plan el mismo día gana aunque se llame distinto (la regla de antes)", () => {
      const dePlan: Fila = { id: "p", carrera_id: null, periodization_id: "P1", event_date: "2027-05-15", name: "Mi Copa" };
      const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [dePlan], delGrupo: [sin(copa), sin(liga1)] });
      expect(r.eventos.map((e) => e.id)).toEqual(["gl1", "p"]);
    });
    it("una suelta en otra fecha ya NO se queda sin uso: cuenta junto a las del grupo", () => {
      const r = carrerasEfectivas({ grupo: ADARRAGA, propias: [sin(avilesJavi)], delGrupo: [sin(copa)] });
      expect(r.eventos.map((e) => e.id)).toEqual(["pj", "gcopa"]);
    });
  });
});

describe("subgruposPorCarrera — quién va a cada carrera", () => {
  const p = (x: Partial<ParticipacionDeCalendario> & { id: string; carrera_id: string }): ParticipacionDeCalendario => ({
    athlete_id: null,
    group_id: null,
    priority: "A",
    event_date: "2027-01-01",
    name: x.carrera_id,
    participa: true,
    ...x,
  });
  const participaciones = [
    p({ id: "g-liga", carrera_id: "liga", group_id: "g1" }),
    p({ id: "g-copa", carrera_id: "copa", group_id: "g1" }),
    p({ id: "javi-aviles", carrera_id: "aviles", athlete_id: "javi" }),
    p({ id: "ana-aviles", carrera_id: "aviles", athlete_id: "ana", priority: "B" }),
    p({ id: "luis-baja-copa", carrera_id: "copa", athlete_id: "luis", participa: false }),
    p({ id: "ext-copa", carrera_id: "copa", athlete_id: "externo", priority: "C" }),
  ];
  const pertenencias = [
    { athleteId: "ana", groupId: "g1" },
    { athleteId: "luis", groupId: "g1" },
    { athleteId: "javi", groupId: "g1" },
    { athleteId: "carla", groupId: "g1" },
  ];
  const s = subgruposPorCarrera(participaciones, pertenencias);

  it("la carrera del grupo: van todos los del grupo que no tienen baja (Carla también)", () => {
    const liga = s.get("liga")!;
    expect(liga.van.map((v) => [v.athleteId, v.via]).sort()).toEqual([
      ["ana", "grupo"],
      ["carla", "grupo"],
      ["javi", "grupo"],
      ["luis", "grupo"],
    ]);
    expect(liga.noVan).toEqual([]);
    expect(liga.grupos).toEqual(["g1"]);
  });

  it("la Copa: Luis tiene baja, y un atleta de fuera del grupo va apuntado él", () => {
    const c = s.get("copa")!;
    expect(c.van.map((v) => v.athleteId).sort()).toEqual(["ana", "carla", "externo", "javi"]);
    expect(c.van.find((v) => v.athleteId === "externo")).toMatchObject({ via: "propia", prioridad: "C" });
    expect(c.noVan).toContainEqual({ athleteId: "luis", grupoId: "g1", motivo: "baja", participacionId: "luis-baja-copa" });
  });

  it("el Campeonato (subgrupo): solo los apuntados, con SU prioridad", () => {
    const a = s.get("aviles")!;
    expect(a.van.map((v) => [v.athleteId, v.prioridad]).sort()).toEqual([
      ["ana", "B"],
      ["javi", "A"],
    ]);
    expect(a.grupos).toEqual([]);
  });
});
