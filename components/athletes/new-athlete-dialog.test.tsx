// @vitest-environment jsdom

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/athletes/actions", () => ({ createAthlete: vi.fn() }));
vi.mock("./athlete-form", () => ({ AthleteForm: () => null }));

import { NewAthleteDialog } from "./new-athlete-dialog";

describe("NewAthleteDialog", () => {
  it("el botón que lo abre acepta la altura de sus vecinos (QA iPad 16-oct: 32 px junto a uno de 44)", () => {
    render(<NewAthleteDialog triggerClassName="min-h-11 px-3 text-sm" />);
    expect(screen.getByRole("button", { name: "Nuevo atleta" }).className).toContain("min-h-11");
  });
});
