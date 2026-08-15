/**
 * QUÉ ABRE CADA TARJETA.
 *
 * Las cuatro pestañas de la biblioteca que pintan piezas —Calentamientos,
 * Vueltas a la calma, Sesiones y Transiciones— eran callejones sin salida: sus
 * tarjetas no llevaban `Link` ni `onClick`, y se les había quitado hasta el
 * hover para no prometer lo que no cumplían (engram
 * `ux/arreglos-superficie-muerta`).
 *
 * Este fichero fija el contrato nuevo: las cuatro abren
 * `/library/piezas/[sessionId]`. Una sola ruta, porque las cuatro son filas de
 * `workout_sessions`. Si alguien vuelve a convertir una card en un `<div>`
 * mudo, esto se cae.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { LibraryTemplatesGrid } from "./library-templates-grid";
import { LibrarySessionsGrid } from "./library-sessions-grid";
import { LibraryTransitionsGrid } from "./library-transitions-grid";
import type {
  SessionsByDiscipline,
  TemplatesByDiscipline,
  TransitionCardData,
} from "@/lib/library/types";

const NATACION = { code: "natacion", name: "Natación", order: 1 };
const ID_CALENT = "dace5969-f900-4f2d-8d57-d2bbec9de048";
const ID_SESION = "b5039cc9-09b6-41ad-a9c1-cfdd5c1a78ff";
const ID_BRICK = "ab9edea4-8177-48fc-93fe-762398c34e65";

afterEach(cleanup);

function templatesBucket(): TemplatesByDiscipline[] {
  return [
    {
      discipline: NATACION,
      total: 1,
      cards: [
        {
          session_id: ID_CALENT,
          name: "Calentamiento natacion · 2000 m en 4 series · 1000 VR",
          source: "system",
          segment_kind: "warmup",
          disc_code: "natacion",
          disc_name: "Natación",
          total_duration_estimate_s: null,
          custom_description: "1000 VR · 3x100 pull · 8x50 /1 50tec - 50 Prog",
          volume_meters: 2000,
          segment_count: 4,
        },
      ],
    },
  ];
}

describe("las tarjetas abren la ficha de la pieza", () => {
  it("Calentamientos → /library/piezas/[sessionId]", () => {
    render(
      <LibraryTemplatesGrid
        kind="warmup"
        byDiscipline={templatesBucket()}
        total={1}
        hasActiveFilters={false}
        clearHref="/library"
      />,
    );
    const link = screen.getByRole("link", {
      name: /Calentamiento natacion · 2000 m/,
    });
    expect(link.getAttribute("href")).toBe(`/library/piezas/${ID_CALENT}`);
  });

  it("la tarjeta avisa de que hay 4 series dentro (no una sola muy larga)", () => {
    render(
      <LibraryTemplatesGrid
        kind="warmup"
        byDiscipline={templatesBucket()}
        total={1}
        hasActiveFilters={false}
        clearHref="/library"
      />,
    );
    // Por `title`, no por texto: el NOMBRE de la pieza también dice "4 series".
    expect(screen.getByTitle("Series de la pieza").textContent).toContain(
      "4 series",
    );
  });

  it("una pieza de UNA serie no dice cuántas tiene (sería ruido)", () => {
    const one = templatesBucket();
    one[0]!.cards[0]!.segment_count = 1;
    render(
      <LibraryTemplatesGrid
        kind="warmup"
        byDiscipline={one}
        total={1}
        hasActiveFilters={false}
        clearHref="/library"
      />,
    );
    expect(screen.queryByTitle("Series de la pieza")).toBeNull();
  });

  it("Sesiones → /library/piezas/[sessionId]", () => {
    const byDiscipline: SessionsByDiscipline[] = [
      {
        discipline: NATACION,
        total: 1,
        cards: [
          {
            session_id: ID_SESION,
            name: "Sesión de natación · 2200 m",
            disc_code: "natacion",
            disc_name: "Natación",
            total_duration_estimate_s: 3600,
            segment_count: 9,
            notes: null,
            segments: [],
          },
        ],
      },
    ];
    render(
      <LibrarySessionsGrid
        byDiscipline={byDiscipline}
        total={1}
        hasActiveFilters={false}
        clearHref="/library"
      />,
    );
    const link = screen.getByRole("link", { name: /Sesión de natación/ });
    expect(link.getAttribute("href")).toBe(`/library/piezas/${ID_SESION}`);
    // El ancla `#session-<id>` que usan las confirmaciones de guardado sigue
    // apuntando a la tarjeta (components/chat/swim-session-card.tsx).
    expect(link.getAttribute("id")).toBe(`session-${ID_SESION}`);
  });

  it("Transiciones → /library/piezas/[sessionId]", () => {
    const cards: TransitionCardData[] = [
      {
        session_id: ID_BRICK,
        name: "Brick tempo 115 min N9",
        source: "system",
        lead_disc_code: "ciclismo",
        lead_disc_name: "Ciclismo",
        total_duration_estimate_s: 6900,
        segment_count: 3,
        notes: null,
        segments: [],
      },
    ];
    render(
      <LibraryTransitionsGrid
        cards={cards}
        total={1}
        hasActiveFilters={false}
        clearHref="/library"
      />,
    );
    const link = screen.getByRole("link", { name: /Brick tempo 115 min/ });
    expect(link.getAttribute("href")).toBe(`/library/piezas/${ID_BRICK}`);
    expect(link.getAttribute("id")).toBe(`transition-${ID_BRICK}`);
  });
});
