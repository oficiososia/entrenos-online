// @vitest-environment jsdom

/**
 * La tabla de volúmenes pintada: la línea atenuada del plan solo donde hay
 * sesiones planificadas de ese deporte (o, en el grupo Total, alguna), y la
 * etiqueta «plan» de la fila solo si alguna celda la pinta. La misma regla en
 * las filas, el Total y la Media (`muestraPlan`, lib/strava/volumenes.ts).
 */
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import type { AsignacionConCarga } from "@/lib/periodization/carga-del-plan";
import { leerPeriodoCurva } from "@/lib/strava/periodo-curva";
import { tablaDeVolumenes, type ActividadDeVolumen } from "@/lib/strava/volumenes";
import { TablaVolumenes } from "./tabla-volumenes";

const HOY = "2026-10-16";

const carrera = (dia: string): ActividadDeVolumen => ({
  start_date_local: `${dia}T08:00:00Z`,
  sport_type: "Run",
  moving_time_s: 3600,
  elapsed_time_s: null,
  distance_m: 10000,
  total_elevation_gain: 50,
  tss: 60,
  matched_assignment_id: null,
});

const nadoPuesto = {
  scheduled_date: "2026-10-13",
  planned_tss: null,
  generated_status: null,
  session: null,
  workout: {
    id: 1,
    description: "nado",
    structure: null,
    block: { id: 1, disc_code: "natacion", zone_code: "Z2", target_duration_seconds: null, target_volume_meters: 3000 },
  },
} as unknown as AsignacionConCarga;

/** Las celdas (td) de un grupo en una fila: Nado 0-2, Bici 3-6, Carrera 7-10, Fuerza 11-12, Total 13-15. */
const GRUPOS = { nado: [0, 1, 2], bici: [3, 4, 5, 6], carrera: [7, 8, 9, 10], fuerza: [11, 12], total: [13, 14, 15] };

/** Cuántas líneas pinta cada celda del grupo (1 = solo lo hecho; 2 = hecho y plan; 0 = vacía). */
function lineas(fila: HTMLElement, grupo: keyof typeof GRUPOS): number[] {
  const tds = fila.querySelectorAll("td");
  return GRUPOS[grupo].map((i) => tds[i]!.querySelectorAll(":scope > div").length);
}

function filaDe(etiqueta: string): HTMLElement {
  const th = screen.getAllByRole("rowheader").find((h) => h.firstElementChild?.textContent === etiqueta);
  if (!th) throw new Error(`sin fila «${etiqueta}»`);
  return th.closest("tr")!;
}

afterEach(cleanup);

describe("TablaVolumenes — la línea del plan", () => {
  // Plan de nado en UNA semana (la del 12-oct) y carrera hecha en otras.
  const tabla = tablaDeVolumenes({
    periodo: leerPeriodoCurva({ curva: "90d" }, HOY),
    agrupacion: "semanas",
    hoy: HOY,
    actividades: [carrera("2026-10-06"), carrera("2026-09-29")],
    correcciones: [],
    asignaciones: [nadoPuesto],
  });

  it("plan solo de nado en una fila y carrera hecha en otras: ni el Total ni la Media llevan plan (no todas las filas lo tienen)", () => {
    render(<TablaVolumenes lectura={{ ok: true, tabla, errorDelPlan: null }} />);
    for (const agregado of ["Total", "Media"]) {
      const fila = filaDe(agregado);
      expect(lineas(fila, "carrera"), `${agregado}: carrera solo hecha`).toEqual([1, 1, 1, 1]);
      expect(lineas(fila, "nado"), `${agregado}: nado sin plan`).toEqual([0, 0, 0]);
      expect(lineas(fila, "total"), `${agregado}: total sin plan`).toEqual([1, 1, 1]);
      expect(lineas(fila, "fuerza"), `${agregado}: fuerza vacía`).toEqual([0, 0]);
      expect(within(fila).getByRole("rowheader").textContent).not.toContain("plan");
    }
  });

  it("con plan de nado en TODAS las filas: Total y Media lo llevan en Nado y en el Total, nunca en Carrera", () => {
    const dosSemanas = tablaDeVolumenes({
      periodo: leerPeriodoCurva({ curva: "fechas", desde: "2026-10-05", hasta: HOY }, HOY),
      agrupacion: "semanas",
      hoy: HOY,
      actividades: [carrera("2026-10-06"), carrera("2026-10-14")],
      correcciones: [],
      asignaciones: [{ ...nadoPuesto, scheduled_date: "2026-10-07" } as AsignacionConCarga, nadoPuesto],
    });
    render(<TablaVolumenes lectura={{ ok: true, tabla: dosSemanas, errorDelPlan: null }} />);
    for (const agregado of ["Total", "Media"]) {
      const fila = filaDe(agregado);
      expect(lineas(fila, "carrera"), `${agregado}: carrera solo hecha`).toEqual([1, 1, 1, 1]);
      expect(lineas(fila, "nado"), `${agregado}: nado con su plan`).toEqual([2, 2, 2]);
      expect(lineas(fila, "total"), `${agregado}: total con su plan`).toEqual([2, 2, 2]);
      expect(within(fila).getByRole("rowheader").textContent).toContain("plan");
    }
  });

  it("si la lectura falla, la tarjeta lo dice (nunca «sin datos»)", () => {
    render(<TablaVolumenes lectura={{ ok: false, error: "statement timeout" }} />);
    expect(screen.getByRole("alert").textContent).toBe("No se pudieron leer los volúmenes: statement timeout");
    expect(screen.queryByText(/Sin actividades/)).toBeNull();
  });

  it("la fila con plan lo dice en su etiqueta; las de solo lo hecho, no", () => {
    render(<TablaVolumenes lectura={{ ok: true, tabla, errorDelPlan: null }} />);
    const conPlan = filaDe("12 oct 2026");
    expect(within(conPlan).getByRole("rowheader").textContent).toBe("12 oct 2026plan");
    expect(lineas(conPlan, "nado")).toEqual([2, 2, 2]);
    const soloHecho = filaDe("5 oct 2026");
    expect(within(soloHecho).getByRole("rowheader").textContent).toBe("5 oct 2026");
    expect(lineas(soloHecho, "carrera")).toEqual([1, 1, 1, 1]);
  });
});
