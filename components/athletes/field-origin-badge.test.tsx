// @vitest-environment jsdom

import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import {
  FieldOriginBadge,
  formatRelative,
} from "./field-origin-badge";

describe("FieldOriginBadge", () => {
  it("no renderiza nada si origin es undefined", () => {
    const { container } = render(<FieldOriginBadge origin={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it("no renderiza nada si origin es null", () => {
    const { container } = render(<FieldOriginBadge origin={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("renderiza 'Rellenado por ti' cuando el rol es coach", () => {
    const now = new Date("2025-01-10T12:00:00Z");
    const origin = {
      updated_by_role: "coach" as const,
      updated_at: "2025-01-08T12:00:00Z",
      updated_by_name: "Miguel",
    };
    render(<FieldOriginBadge origin={origin} now={now} />);
    const badge = screen.getByTestId("field-origin-badge");
    expect(badge).toBeTruthy();
    expect(badge.textContent).toContain("Rellenado por ti");
    expect(badge.getAttribute("data-role")).toBe("coach");
  });

  it("renderiza nombre del atleta cuando el rol es athlete", () => {
    const now = new Date("2025-01-10T12:00:00Z");
    const origin = {
      updated_by_role: "athlete" as const,
      updated_at: "2025-01-09T12:00:00Z",
      updated_by_name: "Laura",
    };
    render(<FieldOriginBadge origin={origin} now={now} />);
    const badge = screen.getByTestId("field-origin-badge");
    expect(badge.textContent).toContain("Rellenado por Laura");
    expect(badge.getAttribute("data-role")).toBe("athlete");
  });

  it("usa 'el atleta' cuando updated_by_name es null", () => {
    const now = new Date("2025-01-10T12:00:00Z");
    const origin = {
      updated_by_role: "athlete" as const,
      updated_at: "2025-01-09T12:00:00Z",
      updated_by_name: null,
    };
    render(<FieldOriginBadge origin={origin} now={now} />);
    const badge = screen.getByTestId("field-origin-badge");
    expect(badge.textContent).toContain("Rellenado por el atleta");
  });
});

describe("formatRelative", () => {
  const now = new Date("2025-01-10T12:00:00Z");

  it("usa minutos cuando han pasado < 1h", () => {
    const iso = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
    const out = formatRelative(iso, now);
    expect(out.toLowerCase()).toMatch(/15|min/);
  });

  it("usa horas cuando han pasado varias horas", () => {
    const iso = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString();
    const out = formatRelative(iso, now);
    expect(out.toLowerCase()).toMatch(/3|hora/);
  });

  it("usa días cuando han pasado varios días", () => {
    const iso = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString();
    const out = formatRelative(iso, now);
    expect(out.toLowerCase()).toMatch(/5|d[íi]as/);
  });

  it("devuelve fallback ante ISO inválido", () => {
    expect(formatRelative("no-es-una-fecha", now)).toBe("hace un momento");
  });
});
