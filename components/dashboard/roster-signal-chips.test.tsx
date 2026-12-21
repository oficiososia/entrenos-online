// @vitest-environment jsdom

/**
 * Los avisos de una fila de «Mis atletas» van en UNA línea: dos chips como
 * mucho (uno por debajo de xl) y el resto en «+N» (21-dic-2026; antes eran tres apilados y la fila
 * medía 160 px). El «+N» dice en su nombre accesible qué avisos esconde.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { AthleteRosterTable } from "./athlete-roster-table";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import type { RiskSignal } from "@/lib/periodization/risk-signals";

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
  TooltipContent: () => null,
}));

const SENALES: RiskSignal[] = [
  { kind: "tsb_very_negative", label: "TSB muy bajo", detail: "TSB -31", source: "real", priority: 1 },
  { kind: "ramp_high", label: "Rampa alta", detail: "+9 CTL/sem", source: "real", priority: 2 },
  { kind: "thresholds_stale", label: "Umbral antiguo", detail: "FTP de hace 14 sem", source: "n/a", priority: 3 },
  { kind: "no_sync", label: "Sin sync", detail: "9 días", source: "n/a", priority: 4 },
];

function fila(): AthleteRosterRow {
  return {
    id: "a1",
    name: "Ana",
    avatar_url: null,
    riskScore: 4,
    riskSignals: SENALES,
    complianceWeek: 80,
    tsbNow: -31,
    ctlNow: 50,
    daysSinceSync: 9,
    missedThisWeek: 0,
    nextAEvent: null,
  } as AthleteRosterRow;
}

describe("AthleteRosterTable — avisos en una línea", () => {
  it("enseña dos chips y agrupa el resto en «+N»", () => {
    render(<AthleteRosterTable rows={[fila()]} />);
    // La tabla (md+) y las tarjetas (móvil) se pintan las dos en jsdom.
    expect(screen.getAllByText("TSB muy bajo").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Rampa alta").length).toBeGreaterThan(0);
    expect(screen.queryByText("Umbral antiguo")).toBeNull();
    const mas = screen.getAllByRole("button", { name: /2 avisos más: Umbral antiguo, Sin sync/ });
    expect(mas.length).toBeGreaterThan(0);
    expect(mas[0].textContent).toBe("+2");
    // Por debajo de xl se ve un chip y su «+3» (el CSS esconde el otro par).
    expect(screen.getAllByRole("button", { name: /^3 avisos más: Rampa alta/ })[0].textContent).toBe("+3");
  });
});
