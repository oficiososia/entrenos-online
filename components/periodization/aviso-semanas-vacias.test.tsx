// @vitest-environment jsdom

/**
 * El aviso de semanas vacías: avisa SIEMPRE (no solo con el horizonte), ofrece
 * duplicar la última semana con entrenos ya apuntando a las vacías, «Rellenar»
 * solo con el horizonte encendido, y no escribe nada por sí solo.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const semanasDelHorizontePorRellenar = vi.fn();
const rellenarSemanasDelHorizonte = vi.fn();
vi.mock("@/app/(app)/periodization/[id]/materializacion-actions", () => ({
  semanasDelHorizontePorRellenar: (...a: unknown[]) => semanasDelHorizontePorRellenar(...a),
  rellenarSemanasDelHorizonte: (...a: unknown[]) => rellenarSemanasDelHorizonte(...a),
}));

const dialogo = vi.fn();
vi.mock("./duplicate-week-dialog", () => ({
  DuplicateWeekDialog: (props: { triggerLabel: string; initialTargetId: string; initialCuantas: number; initialProgresar: boolean }) => {
    dialogo(props);
    return <button type="button">{props.triggerLabel}</button>;
  },
}));
vi.mock("./toast-con-deshacer", () => ({ toastConDeshacer: vi.fn() }));

import { AvisoSemanasVacias } from "./aviso-semanas-vacias";

const SEMANAS = [
  { id: "s1", week_start: "2026-09-28" },
  { id: "s2", week_start: "2026-10-05" },
  { id: "s3", week_start: "2026-10-12" },
  { id: "s4", week_start: "2026-10-19" },
];

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("AvisoSemanasVacias", () => {
  it("con el horizonte APAGADO avisa igual y ofrece duplicar la última semana sobre las vacías, progresando", () => {
    render(
      <AvisoSemanasVacias
        periodizationId="p1"
        horizonteActivo={false}
        vaciasLocales={{ ids: ["s3", "s4"], weekStarts: ["2026-10-12", "2026-10-19"] }}
        base={{ id: "s2", week_start: "2026-10-05", entrenos: 12 }}
        allMicrocycles={SEMANAS}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Las semanas del 12 oct y 19 oct están vacías.");
    expect(screen.getByText("Duplicar la del 5 oct (+1 peldaño)")).toBeTruthy();
    expect(dialogo).toHaveBeenCalledWith(
      expect.objectContaining({ initialTargetId: "s3", initialCuantas: 2, initialProgresar: true }),
    );
    // Sin horizonte no hay «Rellenar» aquí (cada semana vacía tiene el suyo en su fila).
    expect(screen.queryByText("Rellenar con la máquina")).toBeNull();
    expect(screen.getByText("Ahora no")).toBeTruthy();
    // Solo lee: no pregunta al servidor ni escribe.
    expect(semanasDelHorizontePorRellenar).not.toHaveBeenCalled();
    expect(rellenarSemanasDelHorizonte).not.toHaveBeenCalled();
  });

  it("sin semanas vacías no pinta nada", () => {
    const { container } = render(
      <AvisoSemanasVacias
        periodizationId="p1"
        horizonteActivo={false}
        vaciasLocales={{ ids: [], weekStarts: [] }}
        base={null}
        allMicrocycles={SEMANAS}
      />,
    );
    expect(container.textContent).toBe("");
  });

  it("«Ahora no» lo calla para ESAS semanas", () => {
    const props = {
      periodizationId: "p1",
      horizonteActivo: false,
      vaciasLocales: { ids: ["s3"], weekStarts: ["2026-10-12"] },
      base: null,
      allMicrocycles: SEMANAS,
    };
    const { unmount } = render(<AvisoSemanasVacias {...props} />);
    screen.getByText("Ahora no").click();
    unmount();
    const segundo = render(<AvisoSemanasVacias {...props} />);
    expect(segundo.container.textContent).toBe("");
  });
});
