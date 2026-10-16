// @vitest-environment jsdom

/**
 * Los botones de exportar y «Al reloj» no esconden nada en un `title`: en el
 * iPad no hay hover (QA 16-oct: la explicación del CSV y la de «Al reloj»
 * solo se veían al pasar el ratón).
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/periodization/publish-icu-actions", () => ({ publishWeekToIntervalsIcu: vi.fn() }));

import { CsvExportButton, ZwoExportButton } from "./export-buttons";
import { PublishWeekButton } from "@/components/publish/publish-week-button";

describe("botones de la semana sin `title`", () => {
  it("CSV, .zwo y «Al reloj»: la etiqueta a la vista y nada al pasar el ratón", () => {
    const { container } = render(
      <>
        <CsvExportButton type="microcycle" periodizationId="p1" microcycleId="m1" label="CSV" />
        <ZwoExportButton type="microcycle" periodizationId="p1" microcycleId="m1" label=".zwo" />
        <PublishWeekButton periodizationId="p1" microcycleId="m1" />
      </>,
    );
    expect(screen.getByRole("button", { name: "CSV" })).toBeTruthy();
    expect(screen.getByRole("button", { name: ".zwo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Al reloj" })).toBeTruthy();
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });
});
