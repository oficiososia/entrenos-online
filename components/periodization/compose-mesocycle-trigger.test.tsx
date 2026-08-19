// @vitest-environment jsdom

/**
 * Tests del disparador «Componer un bloque nuevo».
 *
 * Dos cosas que importan:
 *
 *  1. LA FECHA DE ARRANQUE TIENE QUE SER LUNES. El materializador
 *     (`materialize-composed-mesocycle.ts`) deriva el lunes de CADA semana como
 *     `startDate + i*7`: si el arranque no cae en lunes, el bloque entero queda
 *     desalineado con el resto del plan y con el calendario semanal. Es la
 *     única cuenta de este trabajo que no venía ya hecha, así que va probada.
 *
 *  2. QUE LA PROPUESTA SEA MATERIALIZABLE. La card del chat solo podía ofrecer
 *     «Aceptar» si el modelo se acordaba de arrastrar el id del plan, el código
 *     de fase y la fecha; desde el botón los tres se saben. Se comprueba que el
 *     `proposal` viaja completo — y que sin código de fase el control lo dice
 *     con una frase en vez de ofrecer un botón que no podría materializar.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/app/(app)/periodization/[id]/compose-mesocycle-actions", () => ({
  acceptComposedMesocycle: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ComposeMesocycleTrigger, lunesDespuesDe } from "./compose-mesocycle-trigger";
import { composeMesocycle, compositionToProposal } from "@/lib/periodization/compose-mesocycle";

const PLAN = "d7ef68d1-30cb-47d9-bf32-1578c27c97a2";

/** 0=domingo, 1=lunes. */
function diaDeLaSemana(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

describe("el bloque nuevo arranca en lunes, siempre", () => {
  it("un plan que acaba en sábado arranca el lunes siguiente", () => {
    // 2026-09-05 es sábado.
    expect(diaDeLaSemana("2026-09-05")).toBe(6);
    const inicio = lunesDespuesDe("2026-09-05");
    expect(inicio).toBe("2026-09-07");
    expect(diaDeLaSemana(inicio)).toBe(1);
  });

  it("un plan que acaba en domingo arranca justo al día siguiente", () => {
    expect(diaDeLaSemana("2026-09-06")).toBe(0);
    expect(lunesDespuesDe("2026-09-06")).toBe("2026-09-07");
  });

  it("un plan que acaba en LUNES no arranca ese mismo día: se solaparían", () => {
    expect(diaDeLaSemana("2026-09-07")).toBe(1);
    const inicio = lunesDespuesDe("2026-09-07");
    expect(inicio).toBe("2026-09-14");
    expect(inicio > "2026-09-07").toBe(true);
  });

  it("cae en lunes empiece el plan el día que empiece", () => {
    for (let d = 1; d <= 28; d++) {
      const fin = `2026-02-${String(d).padStart(2, "0")}`;
      const inicio = lunesDespuesDe(fin);
      expect(diaDeLaSemana(inicio), `fin=${fin} → ${inicio}`).toBe(1);
      expect(inicio > fin, `fin=${fin} → ${inicio} debería ser posterior`).toBe(true);
    }
  });

  it("sin fecha de fin (plan sin bloques) sigue dando un lunes", () => {
    expect(diaDeLaSemana(lunesDespuesDe(null))).toBe(1);
  });

  it("una fecha corrupta no revienta ni devuelve basura: da un lunes", () => {
    expect(diaDeLaSemana(lunesDespuesDe("no-es-una-fecha"))).toBe(1);
  });
});

describe("cada semana del bloque cae también en lunes", () => {
  it("las 6 semanas van de 7 en 7 desde el arranque", () => {
    const inicio = lunesDespuesDe("2026-09-05");
    const propuesta = compositionToProposal(
      composeMesocycle({ weeks: 6, mode: "base", distanceBand: "all" }),
      { periodizationId: PLAN, phaseCode: "base", startDate: inicio },
    );
    expect(propuesta.proposed).toHaveLength(6);
    for (const [i, semana] of propuesta.proposed.entries()) {
      expect(diaDeLaSemana(semana.week_start), `semana ${i + 1}`).toBe(1);
    }
    expect(propuesta.proposed[0]!.week_start).toBe(inicio);
    expect(propuesta.start_date).toBe(inicio);
  });
});

describe("el control dice lo que hace, y no ofrece lo que no puede", () => {
  it("el botón habla de un bloque NUEVO, no de «este» bloque", () => {
    render(
      <ComposeMesocycleTrigger
        periodizationId={PLAN}
        phaseCode="base"
        phaseName="Preparatorio"
        modoDeReferencia={null}
        finDelPlan="2026-09-05"
      />,
    );
    const boton = screen.getByRole("button", { name: /Componer un bloque nuevo/u });
    expect(boton).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Componer este bloque/u })).toBeNull();
  });

  it("sin código de fase no hay botón: se explica con una frase", () => {
    render(
      <ComposeMesocycleTrigger
        periodizationId={PLAN}
        phaseCode={null}
        phaseName="Sin fase"
        modoDeReferencia={null}
        finDelPlan="2026-09-05"
      />,
    );
    expect(screen.queryByRole("button", { name: /Componer un bloque nuevo/u })).toBeNull();
    expect(screen.getByText(/este bloque no tiene una fase reconocida/u)).toBeTruthy();
  });
});
