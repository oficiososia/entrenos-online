// @vitest-environment jsdom

/**
 * Tests para Breadcrumbs (Hallazgo P1 Review 2.0 — overflow horizontal móvil
 * + uuid crudo en la migaja de /periodization/[id]).
 *
 * Cubre:
 *  1. Sin override: el segmento dinámico cae al fallback humanizado (el
 *     comportamiento de siempre) — sigue siendo básicamente el id crudo, que
 *     es justo el problema que resuelve `SetBreadcrumbLabel`.
 *  2. Con override (vía `SetBreadcrumbLabel`/`BreadcrumbLabelProvider`): la
 *     migaja muestra el nombre legible y NO el uuid.
 *  3. Los eslabones flex (`ol`, `li`) tienen `min-w-0` — sin esto, el `li`
 *     del segmento largo no se encoge y el `truncate` del `span`/`Link` no
 *     hace nada, desbordando el header en viewports estrechos.
 *
 * Mocks:
 *  - next/navigation usePathname → pathnameMock (vi.hoisted), mismo patrón
 *    que mesocycle-bar.test.tsx para useRouter.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { pathnameMock } = vi.hoisted(() => ({ pathnameMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameMock(),
}));

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { BreadcrumbLabelProvider } from "@/components/layout/breadcrumb-label-provider";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

const PLAN_ID = "71b033ed-1d44-48a5-8974-63aadc3b326d";
const PLAN_PATH = `/periodization/${PLAN_ID}`;
const HUMANIZED_UUID = "71b033ed 1d44 48a5 8974 63aadc3b326d";

describe("Breadcrumbs", () => {
  beforeEach(() => {
    pathnameMock.mockReturnValue(PLAN_PATH);
  });

  it("sin override, cae al segmento humanizado (sigue siendo el uuid)", () => {
    render(
      <BreadcrumbLabelProvider>
        <Breadcrumbs />
      </BreadcrumbLabelProvider>,
    );

    expect(screen.getByText(HUMANIZED_UUID)).toBeTruthy();
  });

  it("con SetBreadcrumbLabel, muestra el nombre del plan y no el uuid", () => {
    const planName = "10k (run) · tier C · batería it17";

    render(
      <BreadcrumbLabelProvider>
        <SetBreadcrumbLabel label={planName} />
        <Breadcrumbs />
      </BreadcrumbLabelProvider>,
    );

    expect(screen.getByText(planName)).toBeTruthy();
    expect(screen.queryByText(HUMANIZED_UUID)).toBeNull();
  });

  it("no registra nada cuando el label todavía es null (evita un hueco en blanco)", () => {
    render(
      <BreadcrumbLabelProvider>
        <SetBreadcrumbLabel label={null} />
        <Breadcrumbs />
      </BreadcrumbLabelProvider>,
    );

    // Sin label todavía disponible, mantiene el fallback humanizado de siempre.
    expect(screen.getByText(HUMANIZED_UUID)).toBeTruthy();
  });

  it("una migaja ancestra puede relabelizarse con un href explícito", () => {
    pathnameMock.mockReturnValue(`${PLAN_PATH}/algo-anidado`);
    const planName = "10k (run) · tier C · batería it17";

    render(
      <BreadcrumbLabelProvider>
        <SetBreadcrumbLabel label={planName} href={PLAN_PATH} />
        <Breadcrumbs />
      </BreadcrumbLabelProvider>,
    );

    expect(screen.getByText(planName)).toBeTruthy();
    expect(screen.queryByText(HUMANIZED_UUID)).toBeNull();
  });

  it("ol y li llevan min-w-0 para que el truncate funcione en móvil", () => {
    const { container } = render(
      <BreadcrumbLabelProvider>
        <Breadcrumbs />
      </BreadcrumbLabelProvider>,
    );

    const ol = container.querySelector("ol");
    const lis = container.querySelectorAll("li");

    expect(ol?.className).toContain("min-w-0");
    expect(lis.length).toBeGreaterThan(0);
    lis.forEach((li) => {
      expect(li.className).toContain("min-w-0");
    });
  });
});
