// @vitest-environment jsdom

/**
 * La tarjeta de un GRUPO en /athletes: tocarla abre su FICHA
 * (`/athletes/grupos/<id>`, petición del entrenador del 14-oct); el filtro de
 * la lista queda como acción secundaria VISIBLE dentro de la tarjeta (nada
 * escondido en el menú), hermana del enlace principal y no hija (sin enlaces
 * anidados); y el grupo filtrado por `?grupo=` se sigue viendo marcado.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import type { GrupoResumen } from "@/lib/grupos/grupos-queries";

let query = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/athletes",
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/app/(app)/athletes/grupos-actions", () => ({ borrarGrupoAction: vi.fn() }));
vi.mock("@/components/grupos/grupo-dialogo", () => ({ GrupoDialogo: () => null }));

const { GruposSeccion } = await import("@/components/grupos/grupos-seccion");

const ADARRAGA: GrupoResumen = {
  id: "g-adarraga",
  nombre: "Adarraga",
  color: "azul",
  recovery_cycle_weeks: null,
  available_days: null,
  weekly_hours_target: null,
  min_weekly_hours: null,
  max_weekly_hours: null,
  miembros: ["a1", "a2", "a3", "a4", "a5", "a6"],
};

function pintar(filtro: string | null) {
  query = filtro ? `grupo=${filtro}` : "";
  return render(
    <GruposSeccion datos={{ estado: "activo", grupos: [ADARRAGA], sinGrupo: 2 }} filtro={filtro} />,
  );
}

afterEach(() => cleanup());

describe("tarjeta de grupo", () => {
  it("el enlace principal abre la ficha del grupo", () => {
    pintar(null);
    const ficha = screen.getByTitle("Abrir la ficha de Adarraga");
    expect(ficha.getAttribute("href")).toBe("/athletes/grupos/g-adarraga");
    expect(ficha.textContent).toContain("Adarraga");
    expect(ficha.textContent).toContain("6 atletas");
  });

  it("el filtro es una acción visible y hermana, no anidada", () => {
    const { container } = pintar(null);
    const filtrar = screen.getByRole("link", { name: "Filtrar la lista por Adarraga" });
    expect(filtrar.getAttribute("href")).toBe("/athletes?grupo=g-adarraga");
    expect(filtrar.getAttribute("aria-current")).toBeNull();
    // Ningún enlace dentro de otro enlace.
    expect(container.querySelectorAll("a a")).toHaveLength(0);
    const tarjeta = container.querySelector('[data-grupo-tarjeta="g-adarraga"]')!;
    expect(tarjeta.querySelectorAll("a")).toHaveLength(2);
  });

  it("filtrado por ?grupo= se ve marcado y el mismo botón quita el filtro", () => {
    pintar("g-adarraga");
    const filtrar = screen.getByRole("link", { name: "Filtrando por Adarraga: quitar el filtro" });
    expect(filtrar.getAttribute("aria-current")).toBe("true");
    expect(filtrar.getAttribute("href")).toBe("/athletes");
    const todos = screen.getByRole("link", { name: /Todos los atletas/ });
    expect(todos.getAttribute("href")).toBe("/athletes");
    expect(todos.getAttribute("aria-current")).toBeNull();
  });

  it("el menú ⋯ sigue ahí (renombrar, borrar)", () => {
    pintar(null);
    expect(screen.getByRole("button", { name: "Acciones del grupo Adarraga" })).toBeTruthy();
  });
});
