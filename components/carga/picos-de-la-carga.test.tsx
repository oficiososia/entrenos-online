// @vitest-environment jsdom

/**
 * La tarjeta de picos con todos los periodos ya calculados: cambiar de
 * «Periodo» o de «Comparar con» cambia las curvas AL MOMENTO (sin navegar),
 * deja la URL como la del enlace, y «atrás» vuelve al periodo anterior.
 */
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { PicosDeLaCarga } from "./picos-de-la-carga";
import type { PicosDeUnPeriodo } from "@/lib/carga/coach-queries";
import { PRESETS_PICOS, type PresetPicos } from "@/lib/carga/periodo-picos";
import { VENTANAS_DE_PICOS_S } from "@/lib/actividades/mmp-guardada";
import { DISTANCIAS_DE_PICOS_M } from "@/lib/actividades/mejores-marcas";

const HOY = "2026-10-20";
const BASE = "/athletes/a1/carga";

/** Cada periodo con un vatio distinto a 20 min, para saber cuál se pinta. */
const VATIOS: Record<PresetPicos, number> = {
  todo: 301, ano: 271, "1a": 281, "6m": 261, "90d": 251, "30d": 241, temporada: 231, "temporada-anterior": 221,
};
function periodo(w: number): PicosDeUnPeriodo {
  return {
    potencia: {
      puntos: VENTANAS_DE_PICOS_S.map((s) => ({
        duration_s: s,
        max_watts: s === 1200 ? w : 0,
        achieved_in_activity_id: s === 1200 ? "r1" : null,
        achieved_at: s === 1200 ? "2026-09-20T08:00:00+00:00" : null,
        degraded: false,
      })),
      salidas: 3,
      conPotencia: 2,
      primera: "2025-03-01",
    },
    ritmo: {
      puntos: DISTANCIAS_DE_PICOS_M.map((d) => ({ distancia_m: d, segundos: null, actividad_id: null, dia: null })),
      carreras: 0,
      conRitmo: 0,
      primera: null,
    },
  };
}
const porPeriodo = Object.fromEntries(PRESETS_PICOS.map((p) => [p, periodo(VATIOS[p])])) as Record<PresetPicos, PicosDeUnPeriodo>;

const vatiosPintados = () => {
  const tabla = within(screen.getByText("Picos de potencia · Bici").closest("[data-slot=card]") as HTMLElement).getAllByRole("table")[0];
  return within(tabla).getAllByRole("row").map((r) => r.textContent);
};

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("PicosDeLaCarga", () => {
  it("pinta el periodo de la URL y cambia de periodo sin navegar", () => {
    window.history.replaceState(null, "", `${BASE}?curva=1a&picos=ano`);
    render(<PicosDeLaCarga base={BASE} sp={{ curva: "1a", picos: "ano" }} hoy={HOY} porPeriodo={porPeriodo} />);
    expect(vatiosPintados().join("|")).toContain("271");

    const periodoNav = screen.getByRole("navigation", { name: "Periodo (picos)" });
    fireEvent.click(within(periodoNav).getByRole("link", { name: "90 d" }));
    expect(vatiosPintados().join("|")).toContain("251");
    expect(vatiosPintados().join("|")).not.toContain("271");
    // La URL queda como la del enlace (conserva el periodo de la pestaña).
    expect(window.location.pathname + window.location.search).toBe(`${BASE}?curva=1a&picos=90d`);

    const comparar = screen.getByRole("navigation", { name: "Comparar con (picos)" });
    fireEvent.click(within(comparar).getByRole("link", { name: "Histórico" }));
    const filas = vatiosPintados().join("|");
    expect(filas).toContain("251");
    expect(filas).toContain("301");
    expect(window.location.search).toBe("?curva=1a&picos=90d&picosvs=todo");
    expect(within(comparar).getByRole("link", { name: "Histórico" }).getAttribute("aria-current")).toBe("page");
  });

  it("«atrás» vuelve al periodo anterior", () => {
    window.history.replaceState(null, "", `${BASE}?picos=todo`);
    render(<PicosDeLaCarga base={BASE} sp={{ picos: "todo" }} hoy={HOY} porPeriodo={porPeriodo} />);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Periodo (picos)" })).getByRole("link", { name: "6 m" }));
    expect(vatiosPintados().join("|")).toContain("261");
    act(() => {
      window.history.replaceState(null, "", `${BASE}?picos=todo`);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(vatiosPintados().join("|")).toContain("301");
  });
});
