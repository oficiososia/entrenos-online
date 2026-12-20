// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { filasDeLaTemporadaDelEquipo, ventanaDelAno } from "@/lib/temporada/equipo";
import { TemporadaDelEquipo } from "./temporada-del-equipo";

describe("TemporadaDelEquipo", () => {
  const ventana = ventanaDelAno("2026-12-20");
  const filas = filasDeLaTemporadaDelEquipo({
    ventana,
    grupos: [{ id: "g1", nombre: "Tri A", bloques: [{ inicio: "2027-01-04", fin: "2027-03-28", phase_code: "base", objetivo: "Base" }] }],
    atletas: [
      {
        id: "a1",
        nombre: "Ana",
        grupoId: "g1",
        bloques: [],
        conTemporada: true,
        sigueAlGrupo: true,
        carreras: [{ nombre: "Tri Sevilla", fecha: "2027-05-10", prioridad: "A" }],
      },
    ],
  });

  it("una fila por grupo y atleta que abre su Temporada, los 12 meses y las carreras en texto", () => {
    render(<TemporadaDelEquipo filas={filas} ventana={ventana} hoy="2026-12-20" />);
    expect(screen.getByRole("link", { name: "Abrir la temporada de Tri A" }).getAttribute("href")).toBe("/temporada/grupo/g1");
    expect(screen.getByRole("link", { name: "Abrir la temporada de Ana" }).getAttribute("href")).toBe("/temporada/atleta/a1");
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(12 + 2);
    expect(screen.getAllByText(/A Tri Sevilla el 2027-05-10/)).toHaveLength(2);
    expect(screen.getByText("Sigue al grupo")).toBeTruthy();
  });

  it("sin filas lo dice", () => {
    render(<TemporadaDelEquipo filas={[]} ventana={ventana} hoy="2026-12-20" />);
    expect(screen.getByText("Sin grupos ni atletas activos.")).toBeTruthy();
  });
});

describe("TemporadaDelEquipo · cabecera", () => {
  it("«Añadir carrera a varios» abre el calendario de carreras (que apunta a grupos o a varios)", () => {
    render(<TemporadaDelEquipo filas={[]} ventana={ventanaDelAno("2026-12-20")} hoy="2026-12-20" acciones={<a href="/x">Nueva temporada</a>} />);
    expect(screen.getByRole("link", { name: "Añadir carrera a varios" }).getAttribute("href")).toBe("/competiciones/carreras");
    expect(screen.getByRole("link", { name: "Nueva temporada" })).toBeTruthy();
  });
});
