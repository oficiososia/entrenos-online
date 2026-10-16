// @vitest-environment jsdom

import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { TrayectoriaDelPlanView } from "./trayectoria-del-plan";
import type {
  CoordenadaSinCelda,
  TrayectoriaDeCelda,
  TrayectoriaDelPlan,
} from "@/lib/periodization/trayectoria-escalera";

/**
 * La vista B: la trayectoria a lo largo del plan. LA CONDICIÓN DE DISEÑO que
 * estos tests protegen es que el caso PLANO se vea igual de bien que el que
 * progresa, y que los tres motivos de "plano" no se confundan entre sí:
 *
 *   · plana por DISEÑO   (Z1/Z2)  → nunca en el tono de aviso
 *   · plana por CARENCIA (Z3+)    → visible, con su etiqueta propia
 *   · SIN CELDA                   → lista aparte: no hay celda que arreglar
 */

function celda(over: Partial<TrayectoriaDeCelda>): TrayectoriaDeCelda {
  return {
    blockId: 1,
    disciplina: "carrera",
    zona: "Z4",
    objetivo: "Progresión",
    nivelN: 5,
    estado: "escalera",
    peldanos: [],
    paradas: [],
    peldanosUsados: 0,
    progresa: false,
    ...over,
  };
}

function peldano(id: number, vi: number, h: number) {
  return { workoutId: id, variationIndex: vi, hardness: h, description: `f${id}` };
}

function parada(semana: number, p: number | null, h: number | null) {
  return {
    assignmentId: `a${semana}`,
    microcycleId: `mc${semana}`,
    semana,
    scheduledDate: `2026-01-0${semana}`,
    workoutId: 100 + semana,
    peldano: p,
    hardness: h,
    esCopiaPropia: false,
  };
}

const CARRERA_CON_ESCALERA = celda({
  blockId: 10,
  disciplina: "carrera",
  zona: "Z4",
  estado: "escalera",
  peldanos: [peldano(1, 1, 0.1), peldano(2, 2, 0.25), peldano(3, 3, 0.36)],
  paradas: [parada(1, 1, 0.1), parada(3, 2, 0.25), parada(5, 3, 0.36)],
  peldanosUsados: 3,
  progresa: true,
});

const NADO_PLANO_Z4 = celda({
  blockId: 20,
  disciplina: "natacion",
  zona: "Z4",
  estado: "plana_por_carencia",
  peldanos: [peldano(4, 1, 0.3)],
  paradas: [parada(1, 1, 0.3), parada(2, 1, 0.3), parada(3, 1, 0.3)],
  peldanosUsados: 1,
  progresa: false,
});

const BICI_RODAJE_Z2 = celda({
  blockId: 30,
  disciplina: "ciclismo",
  zona: "Z2",
  estado: "plana_por_diseno",
  peldanos: [peldano(5, 1, 0.05)],
  paradas: [parada(1, 1, 0.05), parada(2, 1, 0.05)],
  peldanosUsados: 1,
  progresa: false,
});

const BICI_SIN_CELDA_Z5: CoordenadaSinCelda = {
  disciplina: "ciclismo",
  zona: "Z5",
  sesiones: 2,
  semanas: [2, 4],
  motivo: "generada",
};

const PLAN: TrayectoriaDelPlan = {
  celdas: [NADO_PLANO_Z4, BICI_RODAJE_Z2, CARRERA_CON_ESCALERA],
  sinCelda: [BICI_SIN_CELDA_Z5],
  semanas: 6,
};

describe("TrayectoriaDelPlanView", () => {
  it("enseña el recorrido de una celda con escalera: semana → peldaño", () => {
    render(<TrayectoriaDelPlanView trayectoria={PLAN} />);
    const conEscalera = document.querySelector(
      '[data-testid="trayectoria-celda"][data-estado="escalera"]',
    )!;
    const texto = conEscalera.textContent ?? "";
    expect(texto).toContain("S1");
    expect(texto).toContain("p1");
    expect(texto).toContain("S5");
    expect(texto).toContain("p3");
    expect(texto).toContain("4,2"); // la dureza del último peldaño servido
    expect(texto).toContain("progresa");
  });

  it("la celda de UN peldaño en Z4 SE VE, con todas sus paradas repetidas", () => {
    render(<TrayectoriaDelPlanView trayectoria={PLAN} />);
    const plana = document.querySelector(
      '[data-testid="trayectoria-celda"][data-estado="plana_por_carencia"]',
    )!;
    expect(plana).toBeTruthy();
    expect(plana.textContent).toContain("Sin escalera todavía");
    // Las tres paradas están: tres `p1` seguidos son la prueba de que no sube.
    const paradas = plana.querySelectorAll(
      '[data-testid="trayectoria-paradas"] > li',
    );
    expect(paradas).toHaveLength(3);
    expect([...paradas].every((li) => li.textContent?.includes("p1"))).toBe(true);
  });

  it("la celda de Z2 con un peldaño se dice POR DISEÑO y no como carencia", () => {
    render(<TrayectoriaDelPlanView trayectoria={PLAN} />);
    const porDiseno = document.querySelector(
      '[data-testid="trayectoria-celda"][data-estado="plana_por_diseno"]',
    )!;
    expect(porDiseno.textContent).toContain("1 peldaño");
    expect(porDiseno.textContent).not.toContain("por diseño");
    expect(porDiseno.textContent).not.toContain("Sin escalera todavía");
  });

  it("la coordenada SIN CELDA va aparte y no se confunde con una celda plana", () => {
    render(<TrayectoriaDelPlanView trayectoria={PLAN} />);
    const sinCelda = screen.getByTestId("trayectoria-sin-celda");
    expect(sinCelda.getAttribute("data-zona")).toBe("Z5");
    expect(sinCelda.textContent).toContain("Sin celda");
    expect(sinCelda.textContent).toContain("Generada, por validar");
    // No aparece como celda: no hay tarjeta de celda con esa zona.
    expect(
      document.querySelector(
        '[data-testid="trayectoria-celda"][data-zona="Z5"]',
      ),
    ).toBeNull();
  });

  it("agrupa por disciplina y resume cada estado por separado", () => {
    render(<TrayectoriaDelPlanView trayectoria={PLAN} />);
    const cuerpo = screen.getByTestId("trayectoria-del-plan").textContent ?? "";
    expect(cuerpo).toContain("Natación");
    expect(cuerpo).toContain("1 sin escalera");
    expect(cuerpo).toContain("1 de 1 peldaño");
    expect(cuerpo).toContain("1 sin celda");
    // Sin frases que expliquen la pantalla (dueño, 16-oct): los números, sí.
    expect(cuerpo).not.toMatch(/por diseño|de sus \d+ peldaños|Z1\/Z2 sin escalera|en tu biblioteca/);
    // Nada solo con hover (QA iPad 16-oct).
    expect(screen.getByTestId("trayectoria-del-plan").querySelectorAll("[title]")).toHaveLength(0);
    expect(cuerpo).toContain("1 con escalera");
  });

  it("plan sin entrenos: lo dice y no pinta una vista vacía", () => {
    render(
      <TrayectoriaDelPlanView
        trayectoria={{ celdas: [], sinCelda: [], semanas: 0 }}
      />,
    );
    expect(screen.queryByTestId("trayectoria-del-plan")).toBeNull();
    expect(
      screen.getByText(/Sin entrenos asignados/),
    ).toBeTruthy();
  });
});
