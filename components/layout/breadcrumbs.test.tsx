// @vitest-environment jsdom

/**
 * Tests para Breadcrumbs (Hallazgo P1 Review 2.0 — overflow horizontal móvil
 * + uuid crudo en la migaja de /periodization/[id]).
 *
 * Cubre:
 *  1. Sin override: un segmento dinámico opaco (uuid) cae al fallback "—"
 *     (`OPAQUE_ID` en breadcrumbs.tsx) — nunca al uuid crudo, que es justo el
 *     problema que resuelve `SetBreadcrumbLabel` (o, en producción, el layout
 *     de `/periodization/[id]` que lo registra de oficio).
 *  2. Con override (vía `SetBreadcrumbLabel`/`BreadcrumbLabelProvider`): la
 *     migaja muestra el nombre legible y NO el uuid ni el fallback "—".
 *  3. Los eslabones flex (`ol`, `li`) tienen `min-w-0` — sin esto, el `li`
 *     del segmento largo no se encoge y el `truncate` del `span`/`Link` no
 *     hace nada, desbordando el header en viewports estrechos.
 *  4. `labelFor` traduce los códigos internos que la ruta de la celda mete en
 *     la URL (`natacion`, `desarrollo_progresion`) y los segmentos de ruta que
 *     faltaban en `ROUTE_LABELS` (`sessions`, `celda`…) — y NO toca nada que
 *     no conozca.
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
// `OPAQUE_ID` en breadcrumbs.tsx detecta este uuid y pinta "—" — nunca el
// id crudo ni una versión "humanizada" con espacios.
const OPAQUE_FALLBACK = "—";

describe("Breadcrumbs", () => {
  beforeEach(() => {
    pathnameMock.mockReturnValue(PLAN_PATH);
  });

  it("sin override, cae al fallback opaco (\"—\") en vez del uuid crudo", () => {
    render(
      <BreadcrumbLabelProvider>
        <Breadcrumbs />
      </BreadcrumbLabelProvider>,
    );

    expect(screen.getByText(OPAQUE_FALLBACK)).toBeTruthy();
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
    expect(screen.queryByText(OPAQUE_FALLBACK)).toBeNull();
  });

  it("no registra nada cuando el label todavía es null (evita un hueco en blanco)", () => {
    render(
      <BreadcrumbLabelProvider>
        <SetBreadcrumbLabel label={null} />
        <Breadcrumbs />
      </BreadcrumbLabelProvider>,
    );

    // Sin label todavía disponible, mantiene el fallback opaco de siempre.
    expect(screen.getByText(OPAQUE_FALLBACK)).toBeTruthy();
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
    expect(screen.queryByText(OPAQUE_FALLBACK)).toBeNull();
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

  describe("labelFor — códigos internos fuera de la migaja", () => {
    function migajas(pathname: string): string[] {
      pathnameMock.mockReturnValue(pathname);
      const { container } = render(
        <BreadcrumbLabelProvider>
          <Breadcrumbs />
        </BreadcrumbLabelProvider>,
      );
      return Array.from(container.querySelectorAll("li")).map(
        (li) => li.textContent?.trim() ?? "",
      );
    }

    it("traduce el objetivo y la disciplina de la ruta de la celda", () => {
      // Antes se leía «Biblioteca > celda > natacion > Z4 > desarrollo_progresion».
      // Y el tramo se llamaba «Celda», que es una palabra SUYA con el sentido
      // del código: la suya es un cuadrito de la rejilla, no los diez niveles de
      // una zona × objetivo (`docs/biblioteca/VOCABULARIO.md`).
      expect(migajas("/library/celda/natacion/Z4/desarrollo_progresion")).toEqual(
        ["Biblioteca", "Coordenada", "Natación", "Z4", "Progresión"],
      );
    });

    it("traduce las otras dos disciplinas", () => {
      expect(migajas("/library/celda/ciclismo")).toContain("Ciclismo");
      expect(migajas("/library/celda/carrera")).toContain("Carrera");
    });

    it("nombra los segmentos de ruta que faltaban en ROUTE_LABELS", () => {
      expect(migajas("/sessions/new")).toEqual(["Sesiones", "Nuevo"]);
      expect(migajas("/library/families")).toEqual(["Biblioteca", "Familias"]);
      expect(migajas("/library/blocks")).toEqual(["Biblioteca", "Bloques"]);
    });

    it("un segmento desconocido conserva el comportamiento de siempre", () => {
      // Ni ruta conocida, ni objetivo, ni disciplina: solo el guion → espacio.
      expect(migajas("/library/pizarra-suelta")).toEqual([
        "Biblioteca",
        "pizarra suelta",
      ]);
      expect(migajas("/library/pizarra")).toEqual(["Biblioteca", "pizarra"]);
    });
  });
});
