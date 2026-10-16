// @vitest-environment jsdom

/**
 * El pop-up de una carrera en el mapa: etiquetas y números, sin texto que
 * explique (QA del iPad, 16-oct: «(solo si es la carrera final del plan; a
 * mitad de plan, sin fijar, no recorta)» salía dos veces) y en castellano
 * («duathlon» → «Duatlón»).
 */

import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import type { CarreraDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import { DetalleDeCarrera } from "./detalle-de-carrera";

const CARRERA: CarreraDelMapa = {
  clave: "c1",
  carreraId: "c1",
  nombre: "Liga · Cto. España Duatlón SuperSprint",
  fecha: "2027-01-30",
  prioridad: "A",
  distancia: "sprint",
  deporte: "duathlon",
  delGrupo: true,
  van: [{ athleteId: "a1", nombre: "Miguel", prioridad: "A" }],
  noVan: [],
  afinamiento: { dias: 7, origen: "prioridad" },
  transicion: { dias: 7, origen: "prioridad" },
};

describe("DetalleDeCarrera", () => {
  it("el defecto es una etiqueta, sin la explicación entre paréntesis", () => {
    render(<DetalleDeCarrera carrera={CARRERA} delMotor={null} verComoNombre={null} />);
    expect(screen.getAllByText("7 días · por defecto")).toHaveLength(2);
    expect(screen.queryByText(/carrera final del plan/)).toBeNull();
    expect(screen.queryByText(/no recorta/)).toBeNull();
  });

  it("deporte y distancia en castellano", () => {
    render(<DetalleDeCarrera carrera={CARRERA} delMotor={null} verComoNombre={null} />);
    expect(screen.getByText(/· Sprint · Duatlón/)).toBeTruthy();
    expect(screen.queryByText(/duathlon/)).toBeNull();
  });
});
