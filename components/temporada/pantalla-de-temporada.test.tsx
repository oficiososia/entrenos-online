// @vitest-environment jsdom

/**
 * La barra de pestañas de la ficha también en Temporada.
 *
 * El fallo (21-dic-2026): la pestaña «Temporada» de la ficha lleva a
 * `/temporada/atleta/[id]`, que vive FUERA del layout de la ficha
 * (`app/(app)/athletes/[id]/layout.tsx`), así que la barra desaparecía y el
 * entrenador perdía la navegación. Ahora la pinta `PantallaDeTemporada` con
 * «Temporada» marcada; aquí se fija que salen las ocho, con la activa bien y
 * con «Resumen» para volver a la ficha.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  // Fuera del layout de la ficha el segmento no dice nada: sin `activa`, marcaría «Resumen».
  useSelectedLayoutSegment: () => null,
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/temporada/atleta/x",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { PestanasDeLaFicha } from "@/components/athletes/pestanas-de-la-ficha";
import { PantallaDeTemporada } from "./pantalla-de-temporada";

const A = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

describe("Temporada del atleta: la barra de la ficha", () => {
  it("pinta las ocho pestañas con Temporada marcada y Resumen vuelve a la ficha", () => {
    render(
      <PantallaDeTemporada
        titulo="Ana · Temporada 2027"
        fichaHref={`/athletes/${A}`}
        editarBloquesHref={null}
        periodizationId={null}
        pestanas={<PestanasDeLaFicha athleteId={A} activa="temporada" />}
        mapa={null}
        semana={<p>semana</p>}
      />,
    );
    const barra = screen.getByRole("navigation", { name: "Pestañas de la ficha" });
    const enlaces = within(barra).getAllByRole("link");
    expect(enlaces.map((e) => e.textContent)).toEqual([
      "Resumen",
      "Zonas",
      "Carreras",
      "Temporada",
      "PMC",
      "Carga",
      "Actividades",
      "Segmentos",
    ]);
    const actuales = enlaces.filter((e) => e.getAttribute("aria-current") === "page");
    expect(actuales.map((e) => e.textContent)).toEqual(["Temporada"]);
    expect(within(barra).getByRole("link", { name: "Resumen" }).getAttribute("href")).toBe(`/athletes/${A}`);
    expect(within(barra).getByRole("link", { name: "PMC" }).getAttribute("href")).toBe(`/athletes/${A}/pmc`);
  });

  it("la página del atleta le pasa la cabecera de la ficha en TODOS sus estados (error, sin plan y con plan)", () => {
    const fuente = readFileSync(join(process.cwd(), "app/(app)/temporada/atleta/[id]/page.tsx"), "utf8");
    const pantallas = fuente.match(/<PantallaDeTemporada[\s\S]*?\/>\s*\);/g) ?? [];
    expect(pantallas.length).toBe(3);
    for (const p of pantallas) expect(p).toContain("cabecera={cabecera}");
    expect(fuente).toContain('<CabeceraDeLaFicha athleteId={id} activa="temporada" />');
  });
});
