// @vitest-environment jsdom

/**
 * La Foto es SOLO LECTURA (su único modo desde el 16-oct-2026): lo que el
 * entrenador quiere de cada atleta, para mirar. Lo que se comprueba:
 *   · ni un campo de texto, ni la barra de relleno (Rellenar foto, «desde»,
 *     Regenerar, Ajustes del plan), ni el editor del ciclo, ni «Editar atleta»;
 *   · solo la «Nota de la semana» queda editable (un disparador por semana),
 *     y el «Test» cuando su función en reserva está encendida;
 *   · las filas PLAN y de zona salen de lo PUESTO en el calendario
 *     (`weeks[].plan_puesto`) y no de la rejilla del motor.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

// jsdom no trae IntersectionObserver (la tabla lo usa para saber qué semana se ve).
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/app/(app)/periodization/[id]/foto-actions", () => ({
  upsertMicrocycleTest: vi.fn(),
  deleteMicrocycleTest: vi.fn(),
  upsertMicrocycleNote: vi.fn(),
}));

import type { PeriodizationFoto } from "@/lib/periodization/fetch-foto-core";
import { PeriodizationFotoView } from "./periodization-foto";

function semana(n: number, over: Partial<PeriodizationFoto["weeks"][number]> = {}): PeriodizationFoto["weeks"][number] {
  return {
    microcycle_id: `mc-${n}`,
    week_number: n,
    week_start: n === 1 ? "2026-10-19" : "2026-10-26",
    mesocycle_id: "m-1",
    mesocycle_label: "1",
    coach_block_objective: "Base aeróbica",
    phase_code: "base",
    phase_label: "PREPARATORIO",
    microcycle_type: "CARGA",
    microcycle_type_is_derived: false,
    target_tss: 400,
    tss_real: null,
    eco_planned: null,
    planned_load_is_estimate: true,
    eco_real: null,
    notes: n === 1 ? "Viaje el jueves" : null,
    competition: null,
    test: null,
    // La rejilla del motor dice OTRA cosa: 99 h de bici y 9 sesiones.
    plan_volume_by_discipline: {
      ciclismo: { planned_distance_m: null, planned_duration_s: 356400, planned_sessions_count: 9, notes: null, is_manual_override: false },
    },
    zone_distribution: [
      { zone_code: "Z2", sessions_by_discipline: { ciclismo: 9 }, minutes_by_discipline: { ciclismo: 5940 } },
      { zone_code: "Z4", sessions_by_discipline: {}, minutes_by_discipline: {} },
    ],
    zone_targets: [],
    // Lo puesto en el calendario de la semana 1: 2 sesiones de bici (1:30) y 1 de nado (2,5 km).
    plan_puesto:
      n === 1
        ? {
            por_disciplina: {
              ciclismo: { planned_distance_m: null, planned_duration_s: 5400, planned_sessions_count: 2 },
              natacion: { planned_distance_m: 2500, planned_duration_s: null, planned_sessions_count: 1 },
            },
            por_zona: {
              Z2: { sessions_by_discipline: { ciclismo: 1, natacion: 1 }, minutes_by_discipline: { ciclismo: 60 } },
              Z4: { sessions_by_discipline: { ciclismo: 1 }, minutes_by_discipline: { ciclismo: 30 } },
            },
          }
        : { por_disciplina: {}, por_zona: {} },
    coach_metrics: {
      tsb_projected: null,
      tsb_status: null,
      ctl_projected: null,
      ramp_delta_ctl: null,
      ramp_cap_ctl: 0,
      ramp_exceeds_cap: false,
      long_run_hours: null,
      long_ride_hours: null,
      acwr: null,
      acwr_status: null,
      sessions_total: 9,
    },
    ...over,
  };
}

const FOTO: PeriodizationFoto = {
  periodization: {
    id: "p-1",
    name: "Ironman 2027",
    start_date: "2026-10-19",
    end_date: "2026-11-01",
    methodology_name: null,
    recovery_cycle_weeks_override: null,
    ciclo_de_recuperacion: { semanasDeCarga: 3, origen: "atleta" },
    athlete: {
      id: "a-1",
      first_name: "Ana",
      last_name: "Ruiz",
      horas: { horas: 10, minimo: null, maximo: null, origen: "atleta", grupo: null },
      recovery_cycle_weeks: 3,
      current_ctl: null,
    },
  },
  weeks: [semana(1), semana(2)],
  disciplines: [
    { id: 1, code: "natacion", name: "Natación", order_index: 1 },
    { id: 2, code: "ciclismo", name: "Ciclismo", order_index: 2 },
    { id: 3, code: "carrera", name: "Carrera", order_index: 3 },
    { id: 4, code: "gimnasio", name: "Gimnasio", order_index: 4 },
  ],
  zones: [
    { id: 1, code: "Z2", order_index: 2 },
    { id: 2, code: "Z4", order_index: 4 },
  ],
  data_issues: [],
};

/** La fila (tr) de una etiqueta. */
function fila(etiqueta: string | RegExp): HTMLElement {
  const celda = screen.getAllByText(etiqueta)[0]!.closest("tr");
  if (!celda) throw new Error(`sin fila para ${String(etiqueta)}`);
  return celda as HTMLElement;
}

describe("Foto de solo lectura", () => {
  it("no hay campos de texto ni selectores: nada que escribir salvo la nota", () => {
    const { container } = render(<PeriodizationFotoView data={FOTO} />);
    expect(container.querySelectorAll("input, textarea, select")).toHaveLength(0);
  });

  it("no hay barra de relleno, ajustes del plan, editor del ciclo ni «Editar atleta»", () => {
    render(<PeriodizationFotoView data={FOTO} />);
    expect(screen.queryByRole("button", { name: /Rellenar foto/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Regenerar/ })).toBeNull();
    expect(screen.queryByText(/Ajustes del plan/)).toBeNull();
    expect(screen.queryByText(/^desde$/)).toBeNull();
    expect(screen.queryByText(/Editar atleta/)).toBeNull();
    // El ciclo se enseña como texto, con su origen.
    expect(screen.getByText("3+1 · atleta")).toBeTruthy();
  });

  it("solo la nota de la semana se puede tocar: un disparador por semana y ninguno más", () => {
    const { container } = render(<PeriodizationFotoView data={FOTO} />);
    const disparadores = container.querySelectorAll("[aria-haspopup]");
    expect(disparadores).toHaveLength(2);
    const notas = within(fila("Nota de la semana")).getAllByRole("button");
    expect(notas).toHaveLength(2);
    expect(notas[0]!.textContent).toBe("Viaje el jueves");
  });

  it("las filas PLAN salen de lo puesto, no de la rejilla del motor", () => {
    render(<PeriodizationFotoView data={FOTO} />);
    // Bici: 1:30 y 2 sesiones (lo puesto), no 99:00 ni 9 (la rejilla).
    expect(within(fila("PLAN Cic (h:mm)")).getByText("1:30")).toBeTruthy();
    expect(within(fila("PLAN Cic (h:mm)")).queryByText("99:00")).toBeNull();
    expect(within(fila("Nº ses Cic")).getByText("2")).toBeTruthy();
    expect(within(fila("Nº ses Cic")).queryByText("9")).toBeNull();
    // Nado: 2,5 km y una sesión, sin hora inventada.
    expect(within(fila("PLAN Nat (km)")).getByText("2,5")).toBeTruthy();
    expect(within(fila("PLAN Nat (h:mm)")).queryByText(/\d:\d\d/)).toBeNull();
    expect(within(fila("Nº ses Nat")).getByText("1")).toBeTruthy();
    // Horas planeadas: la suma de lo puesto.
    expect(within(fila("Horas planeadas")).getByText("1:30")).toBeTruthy();
    // Sesiones totales: 3 puestas, no las 9 del presupuesto.
    expect(within(fila("Sesiones totales")).getByText("3")).toBeTruthy();
  });

  it("las filas de zona salen de lo puesto: sesiones por disciplina en cada zona", () => {
    render(<PeriodizationFotoView data={FOTO} />);
    // Z2: 1 de bici y 1 de nado (la rejilla decía 9 de bici).
    const z2 = fila(/^Z2$/);
    expect(within(z2).getByText("1N·1B")).toBeTruthy();
    expect(within(z2).queryByText("9B")).toBeNull();
    expect(within(fila(/^Z4$/)).getByText("1B")).toBeTruthy();
  });

  it("un fallo al leer los entrenos puestos se marca como no disponible, no como cero", () => {
    // Como lo deja `cargarFotoDelPlan` cuando la lectura cae: las semanas SIN
    // `plan_puesto` y el aviso `plan_puesto` en `data_issues`.
    const sinLeer: PeriodizationFoto = {
      ...FOTO,
      weeks: FOTO.weeks.map(({ plan_puesto: _omitido, ...w }) => w),
      data_issues: [{ query: "plan_puesto", message: "57014" }],
    };
    render(<PeriodizationFotoView data={sinLeer} />);
    // Todas las filas que salen de lo puesto: ni un número, ni un «·» de vacío.
    for (const etiqueta of ["Nº ses Cic", "PLAN Cic (h:mm)", "Horas planeadas", "Sesiones totales", "Tirada larga (h)", "Rodaje largo (h)"]) {
      const f = fila(etiqueta);
      expect(within(f).queryByText("·"), etiqueta).toBeNull();
      expect(f.querySelectorAll('[title*="entrenos puestos"]').length, etiqueta).toBe(2);
    }
  });

  it("con la fila «Test» encendida, también es tocable: nota y test, un disparador de cada por semana", () => {
    const { container } = render(<PeriodizationFotoView data={FOTO} mostrarTest />);
    expect(container.querySelectorAll("[aria-haspopup]")).toHaveLength(4);
    expect(within(fila(/^Test$/)).getAllByRole("button")).toHaveLength(2);
  });
});

describe("Foto de solo lectura · la cabecera enseña las horas que MANDAN (16-oct)", () => {
  /** El valor de un `ContextField` por su etiqueta. */
  function campo(etiqueta: string): string {
    const e = screen.getByText(etiqueta);
    return e.nextElementSibling?.textContent ?? "";
  }
  const conHoras = (horas: NonNullable<PeriodizationFoto["periodization"]["athlete"]["horas"]>): PeriodizationFoto => ({
    ...FOTO,
    periodization: { ...FOTO.periodization, athlete: { ...FOTO.periodization.athlete, horas } },
  });
  const ADARRAGA = { id: "g1", nombre: "Adarraga", color: "azul" };

  it("manda el grupo: sus 15 h con «grupo Adarraga», y su rango (no el 6–13 de la ficha)", () => {
    render(<PeriodizationFotoView data={conHoras({ horas: 15, minimo: null, maximo: null, origen: "grupo", grupo: ADARRAGA })} />);
    expect(campo("Horas/sem")).toBe("15 h · grupo Adarraga");
    expect(campo("Rango")).toBe("—");
  });

  it("con excepción o sin grupo: los de la ficha, y se dice", () => {
    render(<PeriodizationFotoView data={conHoras({ horas: 9.5, minimo: 6, maximo: 13, origen: "excepcion", grupo: ADARRAGA })} />);
    expect(campo("Horas/sem")).toBe("9,5 h · excepción del atleta");
    expect(campo("Rango")).toBe("6–13 h");
  });
});
