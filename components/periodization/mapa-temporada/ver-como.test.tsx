// @vitest-environment jsdom
/**
 * «CTL de» (`VerComo`) con los datos que de verdad le llegan:
 *   · en el mapa de UN atleta, un solo chip, el suyo (16-oct: salía dos veces,
 *     porque su forma iba también como la del «grupo»);
 *   · en el del grupo, «el grupo» (la mediana) y cada atleta.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { atletaDelMapa, datosDelMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { opcionDelGrupo, VerComo } from "./ver-como";

afterEach(cleanup);

const HOY = "2026-10-16";
const ancla = { fecha: HOY, ctl: 7.4, atl: 0 };
const atleta = (id: string, nombre: string, forma = ancla) =>
  atletaDelMapa({
    id,
    ficha: { first_name: nombre, last_name: "", weekly_hours_target: 9.5 },
    pertenencia: null,
    cicloDelPlan: null,
    ctl: forma.ctl,
    forma,
    niveles: {},
    carreras: [],
    hoy: HOY,
  });

function chips() {
  return screen.getAllByRole("radio").map((b) => b.textContent);
}

describe("«CTL de»", () => {
  it("en el mapa de UN atleta hay un solo chip, el suyo, con su CTL nombrado", () => {
    const datos = datosDelMapaDelAtleta({
      estado: "ok",
      hoy: HOY,
      atleta: atleta("a1", "Miguel"),
      plan: null,
      otrosPlanes: [],
      carreras: [],
      mezclasPorBanda: { short: {}, long: {}, all: {} },
      metodologia: null,
      grupo: null,
      avisosDeLectura: [],
    });
    render(<VerComo atletas={datos.atletas} verComo="a1" onCambiar={() => {}} grupo={opcionDelGrupo(datos.dueno, datos.atletas)} />);
    expect(chips()).toEqual(["MiguelCTL 7"]);
  });

  it("aunque el dueño traiga forma, si ya es uno de los atletas no se repite", () => {
    const a = atleta("a1", "Miguel");
    expect(opcionDelGrupo({ nombre: "Miguel", forma: ancla }, [a])).toBeNull();
  });

  it("en el mapa del grupo: «el grupo» (su mediana) y cada atleta", () => {
    const atletas = [atleta("a1", "Ana", { fecha: HOY, ctl: 20, atl: 10 }), atleta("a2", "Luis", { fecha: HOY, ctl: 40, atl: 30 })];
    const grupo = opcionDelGrupo({ nombre: "Adarraga", forma: { fecha: HOY, ctl: 30, atl: 20 } }, atletas);
    render(<VerComo atletas={atletas} verComo={null} onCambiar={() => {}} grupo={grupo} />);
    expect(chips()).toEqual(["AdarragaCTL 30", "AnaCTL 20", "LuisCTL 40"]);
  });
});
