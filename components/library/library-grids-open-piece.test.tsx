/**
 * QUÉ ABRE CADA TARJETA.
 *
 * Las cuatro pestañas de la biblioteca que pintan piezas —Calentamientos,
 * Vueltas a la calma, Sesiones y Transiciones— eran callejones sin salida: sus
 * tarjetas no llevaban `Link` ni `onClick`, y se les había quitado hasta el
 * hover para no prometer lo que no cumplían (engram
 * `ux/arreglos-superficie-muerta`).
 *
 * Este fichero fija el contrato: abren `/library/piezas/[sessionId]`. Una sola
 * ruta, porque las cuatro son filas de `workout_sessions`. Si alguien vuelve a
 * convertir una card en un `<div>` mudo, esto se cae.
 *
 * ── DÓNDE ESTÁN CALENTAMIENTOS Y VUELTAS A LA CALMA (2026-08-20) ────────────
 * Ya no las pinta `LibraryTemplatesGrid` —retirada— sino
 * `WarmupShelvesPanel`, que las reparte en dos estantes y enseña las series en
 * vez del nombre. Su contrato, incluido este mismo de «la tarjeta abre la
 * ficha», vive en `warmup-shelves-panel.test.tsx`.
 *
 * Y una regla de esta familia se INVIRTIÓ a propósito: aquí se probaba que una
 * pieza de una sola serie NO dijera cuántas tiene («sería ruido»). En el panel
 * nuevo la cuenta se ve siempre, porque «1 serie» es información — es
 * exactamente lo que distingue un ingrediente de un calentamiento entero.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { LibrarySessionsGrid } from "./library-sessions-grid";
import { LibraryTransitionsGrid } from "./library-transitions-grid";
import type {
  SessionsByDiscipline,
  TransitionCardData,
} from "@/lib/library/types";

const NATACION = { code: "natacion", name: "Natación", order: 1 };
const ID_SESION = "b5039cc9-09b6-41ad-a9c1-cfdd5c1a78ff";
const ID_BRICK = "ab9edea4-8177-48fc-93fe-762398c34e65";

afterEach(cleanup);

describe("las tarjetas abren la ficha de la pieza", () => {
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
