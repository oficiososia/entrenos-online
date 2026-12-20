// @vitest-environment jsdom
/**
 * El mapa de la Temporada nueva: filas de serie siempre, capas solo si se
 * encienden, la semana abierta marcada y cada enlace con su `?semana=&capas=`.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { ColumnaDelMapa } from "@/lib/temporada/mapa";
import { MapaDeLaTemporada } from "./mapa-de-la-temporada";

afterEach(cleanup);

const col = (lunes: string, extra: Partial<ColumnaDelMapa> = {}): ColumnaDelMapa => ({
  lunes,
  bloque: { indice: 0, nombre: "Base", fase: "base", primeraSemana: lunes === "2027-01-04" },
  horas: { natacion: 2, ciclismo: 4, carrera: 2 },
  horasTotal: 8,
  tss: 420,
  ctl: 41,
  tsb: -6,
  zonas: "Z2",
  carreras: [],
  esLaDeHoy: false,
  ...extra,
});

const columnas = [col("2027-01-04"), col("2027-01-11", { carreras: [{ nombre: "70.3", fecha: "2027-01-17", prioridad: "A" }] })];

describe("MapaDeLaTemporada", () => {
  it("de serie: Carreras, Bloque, disciplinas y Horas; sin capas, ni TSS ni CTL ni Zonas", () => {
    const { container } = render(<MapaDeLaTemporada ruta="/temporada/atleta/x" columnas={columnas} abierta="2027-01-11" capas={[]} />);
    const filas = [...container.querySelectorAll("[aria-hidden='true'] > span")].map((e) => e.textContent);
    expect(filas).toEqual(["Carreras", "Bloque", "Natación", "Bici", "Carrera", "Horas"]);
    expect(screen.queryByText("420")).toBeNull();
    expect(screen.getByText("A")).toBeTruthy();
    expect(screen.getByText("Base")).toBeTruthy();
  });

  it("con capas, sus filas y sus valores (CTL/TSB con signo)", () => {
    const { container } = render(
      <MapaDeLaTemporada ruta="/temporada/atleta/x" columnas={columnas} abierta="2027-01-11" capas={["tss", "ctl", "zonas"]} />,
    );
    const filas = [...container.querySelectorAll("[aria-hidden='true'] > span")].map((e) => e.textContent);
    expect(filas.slice(-3)).toEqual(["TSS", "CTL / TSB", "Zonas"]);
    expect(screen.getAllByText("420")).toHaveLength(2);
    expect(screen.getAllByText("41/−6")).toHaveLength(2);
  });

  it("la semana abierta va marcada y los enlaces conservan las capas", () => {
    render(<MapaDeLaTemporada ruta="/temporada/atleta/x" columnas={columnas} abierta="2027-01-11" capas={["zonas"]} />);
    const abierta = screen.getByRole("link", { name: "Abrir la semana del 2027-01-11" });
    expect(abierta.getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("link", { name: "Abrir la semana del 2027-01-04" }).getAttribute("href")).toBe(
      "/temporada/atleta/x?semana=2027-01-04&capas=zonas",
    );
    // Encender TSS mantiene la semana y las otras capas.
    expect(screen.getByRole("link", { name: "TSS" }).getAttribute("href")).toBe("/temporada/atleta/x?semana=2027-01-11&capas=tss%2Czonas");
    expect(screen.getByRole("link", { name: "Zonas" }).getAttribute("aria-pressed")).toBe("true");
  });
});
