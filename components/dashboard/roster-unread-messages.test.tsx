// @vitest-environment jsdom

/**
 * Tests del agregado "mensajes sin leer" en el roster (F0 de
 * docs/specs/comunicacion-coach-atleta/spec.md).
 *
 * El punto crítico es el FAIL-SOFT: la mensajería llega a producción antes de
 * aplicar la migración, y entonces `fetchUnreadByAthlete` devuelve un mapa
 * VACÍO. La jornada 1 del coach (ribbon + tabla) tiene que quedar exactamente
 * como estaba — mismo número de pills, misma tabla, cero errores. Por eso el
 * dato viaja como mapa lateral y no dentro de `AthleteRosterRow`.
 *
 * También se fija que el pill cuenta ATLETAS (no mensajes), igual que sus tres
 * hermanos, y que filtra la tabla al pulsarlo.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { RiskRibbon } from "./risk-ribbon";
import { AthleteRosterTable } from "./athlete-roster-table";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";

// Los menús de acciones de la tabla son de @base-ui y no aportan nada a este
// test: stub mínimo para no depender de portales/floating-ui en jsdom (mismo
// motivo por el que ai-phase-wizard.test.tsx mockea su Sheet).
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: () => null,
  DropdownMenuContent: () => null,
  DropdownMenuItem: () => null,
}));
vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Tooltip: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  TooltipTrigger: ({ render: r }: { render?: React.ReactNode }) => <>{r}</>,
  TooltipContent: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));

function row(over: Partial<AthleteRosterRow> = {}): AthleteRosterRow {
  return {
    id: "a1",
    name: "Ana",
    avatar_url: null,
    riskScore: 0,
    riskSignals: [],
    complianceWeek: 100,
    tsbNow: 5,
    ctlNow: 40,
    daysSinceSync: 1,
    missedThisWeek: 0,
    nextAEvent: null,
    ...over,
  } as AthleteRosterRow;
}

const ROWS = [row({ id: "a1", name: "Ana" }), row({ id: "a2", name: "Berta" })];

describe("RiskRibbon — pill de mensajes sin leer", () => {
  it("cuenta ATLETAS con mensajes sin leer, no mensajes", () => {
    render(<RiskRibbon rows={ROWS} unreadByAthlete={{ a1: 3, a2: 1 }} />);
    expect(screen.getByText(/2 atletas con mensajes sin leer/)).toBeTruthy();
  });

  it("singular con un solo atleta", () => {
    render(<RiskRibbon rows={ROWS} unreadByAthlete={{ a1: 5 }} />);
    expect(screen.getByText(/1 atleta con mensajes sin leer/)).toBeTruthy();
  });

  it("FAIL-SOFT: sin mapa (migración sin aplicar) el ribbon se comporta como antes", () => {
    // Sin ninguna otra condición de riesgo, el ribbon entero no se pinta —
    // exactamente el comportamiento previo a la feature.
    const { container } = render(<RiskRibbon rows={ROWS} />);
    expect(container.textContent).not.toContain("mensajes sin leer");
    expect(container.querySelector("[role='alert']")).toBeNull();
  });

  it("dispara el filtro 'unread-messages' al pulsarlo", () => {
    const onFilter = vi.fn();
    render(
      <RiskRibbon rows={ROWS} unreadByAthlete={{ a1: 2 }} onFilter={onFilter} />,
    );
    screen.getByText(/1 atleta con mensajes sin leer/).click();
    expect(onFilter).toHaveBeenCalledWith("unread-messages");
  });
});

// La tabla renderiza DOS árboles (tabla desktop + cards mobile, alternadas por
// CSS), así que cada nombre aparece dos veces en el DOM: se cuenta con
// `getAllByText`, nunca con `getByText`.
describe("AthleteRosterTable — columna de mensajes sin leer", () => {
  it("pinta el contador por atleta", () => {
    render(<AthleteRosterTable rows={ROWS} unreadByAthlete={{ a1: 3 }} />);
    expect(screen.getAllByText("Sin leer").length).toBeGreaterThan(0);
    // Badge de la tabla + línea de la card mobile.
    expect(screen.getAllByText("3").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("3 mensajes sin leer").length).toBe(1);
  });

  it("FAIL-SOFT: sin mapa la tabla se pinta entera y la columna queda a 0", () => {
    render(<AthleteRosterTable rows={ROWS} />);
    expect(screen.getAllByText("Ana").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Berta").length).toBeGreaterThan(0);
    // Dos ceros de "sin leer" (uno por fila) — nada roto, nada inventado.
    expect(screen.getAllByText("0").length).toBeGreaterThanOrEqual(2);
    // Y ninguna card mobile anuncia deuda que no existe.
    expect(screen.queryByText(/mensajes? sin leer/)).toBeNull();
  });

  it("el filtro 'unread-messages' deja solo a quien tiene deuda", () => {
    render(
      <AthleteRosterTable
        rows={ROWS}
        unreadByAthlete={{ a2: 1 }}
        filterCondition="unread-messages"
      />,
    );
    expect(screen.queryByText("Ana")).toBeNull();
    expect(screen.getAllByText("Berta").length).toBeGreaterThan(0);
  });

  it("filtrando con el mapa vacío no queda nadie, pero la tabla no rompe", () => {
    render(<AthleteRosterTable rows={ROWS} filterCondition="unread-messages" />);
    expect(screen.getByText("Ningún atleta cumple ese filtro.")).toBeTruthy();
  });
});
