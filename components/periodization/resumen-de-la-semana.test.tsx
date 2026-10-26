// @vitest-environment jsdom

/**
 * El total de la semana (bajo su cabecera): números y nada más. Lo que importa es que
 * lo que no tiene duración no se lea como un cero (se cuenta aparte, con su
 * número) y que el total lleve las horas que el mapa prevé cuando las conoce.
 */

import * as React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { ResumenDeLaSemana } from "./resumen-de-la-semana";
import type { AssignmentRow, WorkoutSummary } from "@/lib/periodization/queries";

let n = 1;

function entreno(disc: string, opts: { duracion?: number; metros?: number } = {}): WorkoutSummary {
  const id = n++;
  return {
    id,
    description: `bloque ${id}`,
    block: {
      id,
      disc_code: disc,
      zone_code: "Z2",
      target_duration_seconds: opts.duracion ?? null,
      target_volume_meters: opts.metros ?? null,
    },
  } as unknown as WorkoutSummary;
}

function asignacion(workout: WorkoutSummary | null, extra: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    id: `a-${n++}`,
    microcycle_id: "mc-1",
    scheduled_date: "2026-10-26",
    status: "planned",
    workout,
    session: null,
    ...extra,
  } as AssignmentRow;
}

function fila(disciplina: string): HTMLElement {
  return document.querySelector(`[data-resumen-disciplina="${disciplina}"]`) as HTMLElement;
}

describe("ResumenDeLaSemana", () => {
  const semana = [
    asignacion(entreno("natacion", { metros: 3200 })),
    asignacion(entreno("natacion", { metros: 2800 })),
    asignacion(entreno("ciclismo", { duracion: 5400, metros: 42000 })),
    asignacion(entreno("carrera", { duracion: 2700 })),
    asignacion(null, { custom_description: "3 x 8 (20) ~65% 1RM. R:1m30" }),
  ];

  it("natación: km y nº de sesiones; sus sesiones sin duración se cuentan con su número, no suman 0:00", () => {
    render(<ResumenDeLaSemana asignaciones={semana} />);
    const nat = fila("natacion");
    expect(within(nat).getByText("6 km")).toBeTruthy();
    expect(within(nat).getByText("2 ses")).toBeTruthy();
    expect(within(nat).getByRole("button", { name: "2 sin duración" })).toBeTruthy();
    expect(nat.textContent).not.toContain("0:00");
  });

  it("bici: h:mm y, si el bloque los fija, km; carrera: h:mm", () => {
    render(<ResumenDeLaSemana asignaciones={semana} />);
    expect(within(fila("ciclismo")).getByText("1:30 · 42 km")).toBeTruthy();
    expect(within(fila("carrera")).getByText("0:45")).toBeTruthy();
  });

  it("fuerza: solo su nº de sesiones", () => {
    render(<ResumenDeLaSemana asignaciones={semana} />);
    expect(within(fila("fuerza")).getByText("1 ses")).toBeTruthy();
  });

  it("el total son las horas que SÍ traen duración, con las que no suman contadas aparte", () => {
    render(<ResumenDeLaSemana asignaciones={semana} />);
    const total = document.querySelector("[data-resumen-total]") as HTMLElement;
    expect(within(total).getByText("2:15")).toBeTruthy();
    // Las 2 de natación no suman horas; la fuerza nunca se mide en horas, así que no es un hueco.
    expect(within(total).getByRole("button", { name: "2 sin duración" })).toBeTruthy();
  });

  it("al TOCAR el cronómetro tachado se ven cuáles son: nombre y día", async () => {
    render(<ResumenDeLaSemana asignaciones={semana} />);
    fireEvent.click(within(fila("natacion")).getByRole("button", { name: "2 sin duración" }));
    const lista = await screen.findByRole("list");
    const items = within(lista).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain("Lun 26");
    expect(items[0]!.textContent).toMatch(/bloque \d+/);
  });

  it("en el iPad, el cronómetro tachado se acierta con el dedo (44 px de área táctil)", () => {
    render(<ResumenDeLaSemana asignaciones={semana} />);
    for (const boton of screen.getAllByRole("button", { name: "2 sin duración" })) {
      expect(boton.className).toContain("touch-target");
      expect(boton.getAttribute("title")).toBeNull();
    }
  });

  it("con sesiones y ni un segundo medido, las horas son «—», no «0:00»", () => {
    render(<ResumenDeLaSemana asignaciones={[asignacion(entreno("natacion", { metros: 3000 }))]} />);
    const total = document.querySelector("[data-resumen-total]") as HTMLElement;
    expect(total.textContent).not.toContain("0:00");
    expect(within(total).getByText("—")).toBeTruthy();
  });

  it("si las asignaciones no se pudieron leer, todo «—»: ni «0:00» ni «0 ses»", () => {
    render(<ResumenDeLaSemana asignaciones={[]} horasObjetivo={10} lecturaFallida />);
    const resumen = document.querySelector("[data-resumen-semana]") as HTMLElement;
    expect(resumen.textContent).not.toContain("0:00");
    expect(resumen.textContent).not.toContain("0 ses");
    expect(within(document.querySelector("[data-resumen-total]") as HTMLElement).getByText("—")).toBeTruthy();
  });

  it("con las horas del mapa, el total las lleva detrás: «2:15 / 10,5 h»", () => {
    render(<ResumenDeLaSemana asignaciones={semana} horasObjetivo={10.5} />);
    const total = document.querySelector("[data-resumen-total]") as HTMLElement;
    expect(total.textContent).toContain("2:15");
    expect(total.textContent).toContain("/ 10,5 h");
  });

  it("horas objetivo enteras sin decimales; sin ellas, solo el total", () => {
    const { rerender } = render(<ResumenDeLaSemana asignaciones={semana} horasObjetivo={10} />);
    expect((document.querySelector("[data-resumen-total]") as HTMLElement).textContent).toContain("/ 10 h");
    rerender(<ResumenDeLaSemana asignaciones={semana} />);
    expect((document.querySelector("[data-resumen-total]") as HTMLElement).textContent).not.toContain("/");
  });

  it("una semana vacía son ceros y guiones, sin avisos", () => {
    render(<ResumenDeLaSemana asignaciones={[]} />);
    expect(within(fila("natacion")).getByText("0 ses")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sin duración/ })).toBeNull();
    expect(within(document.querySelector("[data-resumen-total]") as HTMLElement).getByText("0:00")).toBeTruthy();
  });
});

describe("ResumenDeLaSemana — con lo hecho, como TrainingPeaks", () => {
  const libres = [
    asignacion(null, { custom_description: "Ciclismo · Rodaje\n120'Z1", planned_duration_s: 7200, scheduled_date: "2026-10-13" }),
    asignacion(null, { custom_description: "Fuerza · Core", planned_duration_s: 1800, scheduled_date: "2026-10-14" }),
  ];

  it("arriba CTL · ATL · TSB; por filas planificado / hecho con su barra; al pie la bici hecha", async () => {
    const { volumenesVacios } = await import("@/lib/carga/volumenes");
    const v = volumenesVacios();
    v.segundos = { valor: 5400, conDato: 1, sinDato: 0 };
    v.tss = { valor: 80, conDato: 1, sinDato: 0 };
    v.sesiones = 1;
    v.columnas.ciclismo = {
      sesiones: 1,
      segundos: { valor: 5400, conDato: 1, sinDato: 0 },
      metros: { valor: 45000, conDato: 1, sinDato: 0 },
      desnivel: { valor: 620, conDato: 1, sinDato: 0 },
      kj: { valor: 0, conDato: 0, sinDato: 1 },
      tss: { valor: 80, conDato: 1, sinDato: 0 },
      segunPlan: 0,
    };
    render(
      <ResumenDeLaSemana
        asignaciones={libres}
        hecho={{ estado: "ok", volumenes: v }}
        forma={{ ctl: 52, atl: 68, tsb: -21, prevista: false }}
      />,
    );
    const forma = document.querySelector("[data-resumen-forma]") as HTMLElement;
    expect(forma.textContent).toContain("52");
    expect(forma.textContent).toContain("68");
    expect(forma.textContent).toContain("−21");
    const bici = document.querySelector('[data-resumen-fila="ciclismo-duracion"]') as HTMLElement;
    expect(bici.querySelector("[data-plan]")?.textContent).toBe("2:00");
    expect(bici.querySelector("[data-hecho]")?.textContent).toBe("1:30");
    expect(within(bici).getByRole("meter").getAttribute("aria-valuenow")).toBe("75");
    const fuerza = document.querySelector('[data-resumen-fila="fuerza-sesiones"]') as HTMLElement;
    expect(fuerza.querySelector("[data-plan]")?.textContent).toBe("1");
    expect(fuerza.querySelector("[data-hecho]")?.textContent).toBe("0");
    // Sin kJ en ninguna: no se pinta.
    const pie = document.querySelector("[data-resumen-bici]") as HTMLElement;
    expect(pie.textContent).toContain("45 km");
    expect(pie.textContent).toContain("D+ 620 m");
    expect(pie.textContent).not.toContain("kJ");
  });

  it("lo hecho que no se pudo leer dice «—», sin barras", () => {
    render(<ResumenDeLaSemana asignaciones={libres} hecho={{ estado: "error" }} forma={null} />);
    const filas = [...document.querySelectorAll("[data-resumen-fila]")];
    expect(filas.length).toBeGreaterThan(0);
    for (const f of filas) expect(f.querySelector("[data-hecho]")?.textContent).toBe("—");
    expect(screen.queryAllByRole("meter")).toHaveLength(0);
    expect(document.querySelector("[data-resumen-forma]")?.textContent).toContain("—");
  });

  it("la semana futura: solo lo planificado; la forma prevista lleva «≈»", () => {
    render(
      <ResumenDeLaSemana
        asignaciones={libres}
        hecho={{ estado: "futura" }}
        forma={{ ctl: 55, atl: 50, tsb: 5, prevista: true }}
      />,
    );
    const total = document.querySelector('[data-resumen-fila="total-duracion"]') as HTMLElement;
    expect(total.querySelector("[data-plan]")?.textContent).toBe("2:00");
    expect(total.querySelector("[data-hecho]")).toBeNull();
    expect(document.querySelector('[data-forma="TSB"]')?.textContent).toBe("≈+5");
  });
});
