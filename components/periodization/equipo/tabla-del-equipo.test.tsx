// @vitest-environment jsdom

/**
 * La tabla del equipo (vista «Temporada» de /athletes): una fila por atleta
 * con su «Planificar», agrupada por grupo, la letra y las horas en cada
 * celda, los meses arriba, el nombre de SU bloque en la primera semana de
 * cada uno, y nada que escribir. Tocar al atleta
 * lleva a su Foto de solo lectura; «Planificar», a su mapa.
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import type { EstructuraGuardada } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { atletaDelMapa } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { filaDelEquipo, type PlanParaElEquipo } from "@/lib/periodization/equipo/semanas-del-equipo";
import { shiftIso } from "@/lib/periodization/utils";
import { TablaDelEquipo } from "./tabla-del-equipo";

const HOY = "2026-10-21";

function plan(id: string, semanas: number): PlanParaElEquipo {
  const lunes = Array.from({ length: semanas }, (_, i) => shiftIso("2026-10-19", 7 * i));
  const guardado: EstructuraGuardada = {
    inicio: "2026-10-19",
    fin: shiftIso("2026-10-19", 7 * semanas - 1),
    bloques: [{ id: `${id}-m1`, inicio: "2026-10-19", fin: shiftIso("2026-10-19", 7 * semanas - 1), phase_code: "base", objetivo: "Base aeróbica", horas: null, tipos: {} }],
    semanas: lunes.map((l) => ({ id: `${id}-${l}`, lunes: l, mesocycle_id: `${id}-m1`, microcycle_type: "CARGA", huecos: 0 })),
  };
  return {
    id,
    nombre: `Plan ${id}`,
    inicio: guardado.inicio,
    fin: guardado.fin,
    guardado,
    atleta: atletaDelMapa({
      id: "a1",
      ficha: { first_name: "Ana", last_name: "Ruiz", modality: "triathlon", weekly_hours_target: "10", recovery_cycle_weeks: 3 },
      pertenencia: null,
      cicloDelPlan: null,
      ctl: null,
      niveles: {},
      carreras: [],
      hoy: HOY,
    }),
  };
}

const ANA = filaDelEquipo({ id: "a1", nombre: "Ana Ruiz", grupo: { id: "g1", nombre: "Adarraga" }, planes: [plan("p1", 4)], hoy: HOY });
const LUIS = filaDelEquipo({ id: "a2", nombre: "Luis Vega", grupo: { id: "g1", nombre: "Adarraga" }, planes: [], hoy: HOY });
const BEA = filaDelEquipo({ id: "a3", nombre: "Bea Sanz", grupo: null, planes: [], hoy: HOY });

describe("TablaDelEquipo", () => {
  it("tocar al atleta con plan lleva a su Foto de solo lectura; «Planificar», a su mapa", () => {
    render(<TablaDelEquipo filas={[ANA, LUIS, BEA]} hoy={HOY} />);
    const nombre = screen.getByRole("link", { name: "Ana Ruiz" });
    expect(nombre.getAttribute("href")).toBe("/athletes/a1/temporada?vista=foto&plan=p1");
    const planificar = screen.getAllByText("Planificar").map((t) => t.closest("a"));
    expect(planificar.map((l) => l?.getAttribute("href"))).toEqual(["/athletes/a1/temporada", "/athletes/a2/temporada", "/athletes/a3/temporada"]);
  });

  it("el atleta sin plan aparece igual, sin enlace en su nombre y con la fila vacía", () => {
    render(<TablaDelEquipo filas={[ANA, LUIS, BEA]} hoy={HOY} />);
    expect(screen.queryByRole("link", { name: "Luis Vega" })).toBeNull();
    const fila = screen.getByText("Luis Vega").closest("tr")!;
    expect(within(fila).queryByText(/^C$/)).toBeNull();
    expect(within(fila).getAllByText("·").length).toBeGreaterThan(10);
  });

  it("cada semana con plan lleva la letra del tipo y las horas con una coma decimal", () => {
    render(<TablaDelEquipo filas={[ANA]} hoy={HOY} />);
    const fila = screen.getByText("Ana Ruiz").closest("tr")!;
    expect(within(fila).getAllByText("C").length).toBeGreaterThanOrEqual(2);
    expect(within(fila).getAllByText(/^\d+,\d$/).length).toBe(4);
  });

  it("agrupa por grupo y deja al final a los que no tienen", () => {
    const { container } = render(<TablaDelEquipo filas={[ANA, LUIS, BEA]} hoy={HOY} />);
    const nombres = [...container.querySelectorAll("tbody th, tbody td:first-child")].map((c) => c.textContent ?? "");
    const orden = nombres.map((t) => (t.includes("Adarraga") ? "Adarraga" : t.includes("Sin grupo") ? "Sin grupo" : t.replace("Planificar", "")));
    expect(orden).toEqual(["Adarraga", "Ana Ruiz", "Luis Vega", "Sin grupo", "Bea Sanz"]);
  });

  it("sin ningún grupo no hay filas de grupo", () => {
    render(<TablaDelEquipo filas={[{ ...BEA }]} hoy={HOY} />);
    expect(screen.queryByText("Sin grupo")).toBeNull();
  });

  it("arriba, los meses; y los controles de siempre (mes anterior/siguiente, Hoy)", () => {
    render(<TablaDelEquipo filas={[ANA]} hoy={HOY} />);
    // «oct 26» (`formatShortMonth`); la cabecera lo pinta en mayúsculas con CSS.
    expect(screen.getAllByText("oct 26").length).toBeGreaterThan(0);
    // Sin fila «Bloque» de la mayoría: cada atleta tiene sus bloques.
    expect(screen.queryByRole("columnheader", { name: "Bloque" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mes anterior" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mes siguiente" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hoy" })).toBeTruthy();
  });

  it("cada atleta lleva SU bloque en su fila: el nombre una vez, en la primera semana del bloque", () => {
    render(<TablaDelEquipo filas={[ANA]} hoy={HOY} />);
    const fila = screen.getByRole("rowheader", { name: /Ana Ruiz/ }).closest("tr") as HTMLElement;
    const nombres = fila.querySelectorAll("[data-nombre-de-bloque]");
    expect(nombres).toHaveLength(1);
    expect(nombres[0]!.textContent).toBe("Base aeróbica");
  });

  it("es solo para mirar: ni un campo de texto", () => {
    const { container } = render(<TablaDelEquipo filas={[ANA, LUIS]} hoy={HOY} />);
    expect(container.querySelectorAll("input, textarea")).toHaveLength(0);
  });

  it("nada solo con hover: ni el nombre ni las celdas llevan `title`, y el nombre se ve entero en dos líneas", () => {
    const larga = filaDelEquipo({ id: "a4", nombre: "Javi Campeonato (prueba)", grupo: null, planes: [plan("p2", 4)], hoy: HOY });
    const { container } = render(<TablaDelEquipo filas={[larga]} hoy={HOY} />);
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
    const nombre = screen.getByText("Javi Campeonato (prueba)");
    expect(nombre.className).toContain("line-clamp-2");
    expect(nombre.className).not.toContain("truncate");
  });

  it("la semana de hoy está aunque el plan empiece después, marcada; y ◀ se enciende si quedan semanas a la izquierda", () => {
    // Hoy, viernes 16-oct (lunes 12); el plan de Ana empieza el 19.
    const ana = filaDelEquipo({ id: "a1", nombre: "Ana Ruiz", grupo: null, planes: [plan("p1", 4)], hoy: "2026-10-16" });
    const { container } = render(<TablaDelEquipo filas={[ana]} hoy="2026-10-16" />);
    const lunesHoy = container.querySelector('th[data-lunes="2026-10-12"]') as HTMLElement;
    expect(lunesHoy).toBeTruthy();
    expect(lunesHoy.className).toContain("text-primary");
    // Al abrir, en la primera columna: nada a la izquierda.
    const anterior = screen.getByRole("button", { name: "Mes anterior" }) as HTMLButtonElement;
    expect(anterior.disabled).toBe(true);
    // Desplazada dos semanas (sigue en octubre): ya hay semanas antes.
    const scroller = lunesHoy.closest("div") as HTMLDivElement;
    scroller.scrollLeft = 128;
    fireEvent.scroll(scroller);
    expect(anterior.disabled).toBe(false);
  });
});
