// @vitest-environment jsdom

/**
 * EL MES debajo del mapa de UN atleta (`MesDelAtleta`): una fila por semana del
 * mes —la de siempre, `MicrocycleGrid`— con lo que la página leyó de una vez;
 * las semanas que el plan no tiene, apagadas; y si el mes que se ve no es el
 * leído, se le pide a la página con `?mes=` (y mientras, el hueco de cada
 * semana, nunca «0 sesiones» que parezcan medidas).
 */

import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import type { SemanasDelAtleta } from "@/lib/periodization/mapa-temporada/semanas-del-atleta";
import type { MesAbierto } from "./mapa-de-temporada";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }) }));
// El mapa no participa: aquí se prueban las filas del mes.
vi.mock("./mapa-de-temporada", () => ({ MapaDeTemporada: () => null }));
vi.mock("@/components/periodization/semana-editable", () => ({
  SemanaEditable: ({ children }: { children: React.ReactNode }) => <div data-testid="semana-editable">{children}</div>,
}));
vi.mock("@/components/periodization/periodization-data-issues-banner", () => ({ PeriodizationDataIssuesBanner: () => null }));
vi.mock("@/components/periodization/microcycle-grid", async (original) => {
  const real = await original<typeof import("@/components/periodization/microcycle-grid")>();
  return {
    ...real,
    MicrocycleGrid: (p: { microcycle: { id: string }; mes: string; resaltada: boolean; salto: number; horasObjetivo: number | null; numero: number }) => (
      <div
        data-testid="fila"
        data-id={p.microcycle.id}
        data-mes={p.mes}
        data-resaltada={String(p.resaltada)}
        data-salto={p.salto}
        data-horas={String(p.horasObjetivo)}
        data-numero={p.numero}
      />
    ),
  };
});
// Lo que `microcycle-grid` arrastra y aquí no se pinta.
vi.mock("@/app/(app)/periodization/actions", () => ({ updateMicrocycleTargetTss: vi.fn() }));
vi.mock("@/components/publish/publish-week-button", () => ({ PublishWeekButton: () => null }));
vi.mock("@/components/export/export-buttons", () => ({ CsvExportButton: () => null, ZwoExportButton: () => null }));
vi.mock("@/components/periodization/completar-semana-button", () => ({ CompletarSemanaButton: () => null }));
vi.mock("@/components/periodization/duplicate-week-dialog", () => ({ DuplicateWeekDialog: () => null }));

const { MesDelAtleta, urlDelMes } = await import("./mapa-del-atleta");

const OCTUBRE = ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"];

function semana(id: string, week_start: string) {
  return { id, week_start, notes: null, target_tss: null, microcycle_type: null, assignments: [] };
}

/** Plan del 19-oct al 15-nov: tres semanas en dos bloques. */
function leidas(mes: string): SemanasDelAtleta {
  return {
    estado: "ok",
    planId: "p1",
    mes,
    bloques: [
      { id: "b1", start_date: "2026-10-19", end_date: "2026-11-01", microcycles: [semana("s1", "2026-10-19"), semana("s2", "2026-10-26")] },
      { id: "b2", start_date: "2026-11-02", end_date: "2026-11-15", microcycles: [semana("s3", "2026-11-02"), semana("s4", "2026-11-09")] },
    ],
    semanasQueSePuedenCompletar: [],
    dataIssues: [],
    athleteLevels: {},
    hecho: { estado: "ok", porLunes: {} },
    hoy: "2026-10-23",
    contexto: {
      userSessions: [],
      athleteZones: [],
      warmupOptions: [],
      cooldownOptions: [],
      escaleras: new Map(),
      hechoPorAsignacion: {},
      unreadByAssignment: {},
      grupoPorAsignacion: undefined,
    },
  };
}

function abierto(over: Partial<MesAbierto> = {}): MesAbierto {
  return { mes: "2026-10", lunes: OCTUBRE, resaltada: null, salto: 0, horasDe: () => null, ...over };
}

beforeEach(() => replace.mockReset());
afterEach(cleanup);

describe("MesDelAtleta — las semanas del mes leído", () => {
  it("una fila de siempre por semana del plan; las que no tiene, apagadas; en el orden del calendario", () => {
    const { container } = render(<MesDelAtleta abierto={abierto()} semanas={leidas("2026-10")} />);
    const filas = [...container.querySelectorAll("[data-testid=fila], [data-semana-fuera-del-plan]")];
    expect(filas.map((f) => f.getAttribute("data-id") ?? f.getAttribute("data-semana-fuera-del-plan"))).toEqual([
      "2026-09-28",
      "2026-10-05",
      "2026-10-12",
      "s1",
      "s2",
    ]);
    // Todas dentro de UN contenedor editable (un arrastre, unas hojas) y bajo UNA cabecera de días.
    expect(screen.getAllByTestId("semana-editable")).toHaveLength(1);
    expect(screen.getAllByText("Lun")).toHaveLength(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it("cada fila lleva el mes (días de al lado apagados), su nº en el plan y sus horas del mapa", () => {
    render(<MesDelAtleta abierto={abierto({ horasDe: (l) => (l === "2026-10-26" ? 9.5 : null) })} semanas={leidas("2026-10")} />);
    const [s1, s2] = screen.getAllByTestId("fila");
    expect(s1!.dataset).toMatchObject({ mes: "2026-10", numero: "1", horas: "null" });
    expect(s2!.dataset).toMatchObject({ mes: "2026-10", numero: "2", horas: "9.5" });
  });

  it("la semana tocada en el mapa va resaltada, con su salto", () => {
    render(<MesDelAtleta abierto={abierto({ resaltada: "2026-10-26", salto: 3 })} semanas={leidas("2026-10")} />);
    const [s1, s2] = screen.getAllByTestId("fila");
    expect(s1!.dataset.resaltada).toBe("false");
    expect(s2!.dataset).toMatchObject({ resaltada: "true", salto: "3" });
  });
});

describe("MesDelAtleta — otro mes: se le pide a la página", () => {
  const NOVIEMBRE = ["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];

  it("con semanas del plan y sin leer: `?mes=` (y la resaltada, si es suya), y mientras el hueco de cada una", () => {
    window.history.replaceState(null, "", "/athletes/a1/temporada?plan=p1");
    const { container } = render(
      <MesDelAtleta abierto={abierto({ mes: "2026-11", lunes: NOVIEMBRE, resaltada: "2026-11-09" })} semanas={leidas("2026-10")} />,
    );
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/athletes/a1/temporada?plan=p1&mes=2026-11&semana=2026-11-09", { scroll: false });
    // Las tres del plan (26-oct, 2 y 9-nov) esperan; las de fuera del plan se pintan ya.
    expect([...container.querySelectorAll("[data-semana-cargando]")].map((e) => e.getAttribute("data-semana-cargando"))).toEqual([
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
    ]);
    expect(container.querySelectorAll("[data-semana-fuera-del-plan]")).toHaveLength(3);
    expect(screen.queryAllByTestId("fila")).toHaveLength(0);
  });

  it("un mes sin semanas del plan no se pide: todo apagado", () => {
    const { container } = render(
      <MesDelAtleta abierto={abierto({ mes: "2027-03", lunes: ["2027-03-01", "2027-03-08"] })} semanas={leidas("2026-10")} />,
    );
    expect(replace).not.toHaveBeenCalled();
    expect(container.querySelectorAll("[data-semana-fuera-del-plan]")).toHaveLength(2);
  });

  it("si no se pudo leer, lo dice (y no pide nada)", () => {
    render(<MesDelAtleta abierto={abierto()} semanas={{ estado: "error", mensaje: "timeout" }} />);
    expect(screen.getByRole("alert").textContent).toContain("timeout");
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("urlDelMes", () => {
  it("pone el mes, conserva el resto y pone o quita la semana", () => {
    expect(urlDelMes("https://x.app/athletes/a1/temporada?plan=p1&semana=2026-10-19", "2026-12", null)).toBe(
      "/athletes/a1/temporada?plan=p1&mes=2026-12",
    );
    expect(urlDelMes("https://x.app/athletes/a1/temporada?mes=2026-10", "2026-11", "2026-11-02")).toBe(
      "/athletes/a1/temporada?mes=2026-11&semana=2026-11-02",
    );
  });
});
