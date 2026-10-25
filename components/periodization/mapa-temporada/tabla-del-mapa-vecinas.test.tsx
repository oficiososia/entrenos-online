// @vitest-environment jsdom
/**
 * LA TEMPORADA SIN COSTURA en la tabla del mapa (23-oct-2026): las temporadas
 * vecinas del contenedor abierto salen seguidas, en SOLO LECTURA (sus bloques
 * y su tipo de semana, atenuados), y tocarlas pasa a esa temporada
 * (`?plan=` + `?mes=`). Lo del abierto se sigue editando igual.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { aBloquesDelMotor, borradorEnBlanco, type BorradorDelMapa, type Resultado } from "@/lib/periodization/mapa-temporada/borrador";
import type { EstructuraGuardada } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { calcularMapaTemporada } from "@/lib/periodization/mapa-temporada/mapa-temporada";
import type { TemporadaVecina } from "@/lib/periodization/mapa-temporada/temporadas-vecinas";
import type { FormaDeSemanaVecina } from "@/lib/periodization/mapa-temporada/forma-de-las-vecinas";
import { TablaDelMapa } from "./tabla-del-mapa";

afterEach(cleanup);

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

/** El abierto: la temporada 26/27, del 2-nov al 29-nov. */
const ABIERTO = ok(borradorEnBlanco("2026-11-02", "2026-11-29"));

/** La de antes: dos semanas del bloque «Base» que acaban el 1-nov. */
const ANTES: TemporadaVecina = {
  id: "p25",
  inicio: "2026-10-19",
  fin: "2026-11-01",
  guardado: {
    inicio: "2026-10-19",
    fin: "2026-11-01",
    bloques: [{ id: "m1", inicio: "2026-10-19", fin: "2026-11-01", phase_code: null, objetivo: "Base", horas: null, tipos: {} }],
    semanas: [
      { id: "w1", lunes: "2026-10-19", mesocycle_id: "m1", microcycle_type: "CARGA", huecos: 0 },
      { id: "w2", lunes: "2026-10-26", mesocycle_id: "m1", microcycle_type: "REC", huecos: 0 },
    ],
  } as unknown as EstructuraGuardada,
};

function pintar(borrador: BorradorDelMapa, vecinas: TemporadaVecina[], formaDeVecinas?: Map<string, FormaDeSemanaVecina>) {
  const mapa = calcularMapaTemporada({
    bloques: aBloquesDelMotor(borrador),
    carreras: [],
    horas_semana_referencia: 10,
    ciclo_semanas_de_carga: 3,
    ctl_inicial: 40,
    modalidad: "triathlon",
    distancia_referencia: "olympic",
  });
  const onCambio = vi.fn((r: Resultado<BorradorDelMapa>) => r.ok);
  render(
    <TablaDelMapa
      borrador={borrador}
      mapa={mapa}
      carreras={[]}
      seleccion={null}
      onSeleccionar={() => {}}
      onCambio={onCambio}
      horasDeReferencia={10}
      cicloPorDefecto={3}
      casillasCompletas
      verComoNombre={null}
      hoy="2026-10-23"
      semanaAbierta={null}
      vecinas={vecinas}
      formaDeVecinas={formaDeVecinas}
      enlaceAVecina={(planId, lunes) => `/athletes/a1/temporada?plan=${planId}&mes=${lunes.slice(0, 7)}`}
    />,
  );
  return { onCambio };
}

describe("TablaDelMapa · la temporada vecina, seguida y en solo lectura", () => {
  it("las semanas de la de antes salen delante de las del abierto, sin hueco", () => {
    pintar(ABIERTO, [ANTES]);
    const lunes = [...document.querySelectorAll("th[data-lunes]")].map((th) => th.getAttribute("data-lunes"));
    expect(lunes.slice(0, 3)).toEqual(["2026-10-19", "2026-10-26", "2026-11-02"]);
  });

  it("su bloque se ve con su nombre y sus semanas, y tocarlo lleva a su temporada; sin asa ni editor", () => {
    pintar(ABIERTO, [ANTES]);
    const base = screen.getByRole("link", { name: "Base" });
    expect(base.getAttribute("href")).toBe("/athletes/a1/temporada?plan=p25&mes=2026-10");
    expect(base.className).toMatch(/min-h-11/);
    expect(base.textContent).toBe("Base2");
    // Solo el bloque del abierto tiene asa de límite.
    expect(document.querySelectorAll("[data-asa-limite]")).toHaveLength(ABIERTO.bloques.length);
    // Las casillas de la vecina también llevan a su temporada (una por deporte).
    expect(document.querySelectorAll("[data-temporada-vecina='p25']").length).toBeGreaterThan(1);
  });

  it("su tipo de semana se ve (C, D), sin botón para cambiarlo", () => {
    pintar(ABIERTO, [ANTES]);
    const fila = screen.getByText("Tipo").closest("tr")!;
    const celdas = [...fila.querySelectorAll("td")].slice(1, 3);
    expect(celdas.map((c) => c.textContent)).toEqual(["C", "D"]);
    expect(celdas.every((c) => c.querySelector("button") == null)).toBe(true);
  });

  it("sus Horas salen (atenuadas, sin editor); su CTL y TSB solo si son reales, si no «·»", () => {
    pintar(
      ABIERTO,
      [ANTES],
      new Map([
        ["2026-10-19", { horas_total: 9.5, ctl: 52, tsb: -3 }],
        ["2026-10-26", { horas_total: 6, ctl: null, tsb: null }],
      ]),
    );
    const celdas = (fila: string) => [...screen.getByText(fila, { selector: "td" }).closest("tr")!.querySelectorAll("td")].slice(1, 3);
    expect(celdas("Horas").map((c) => c.textContent)).toEqual(["9,5", "6,0"]);
    expect(celdas("Horas").every((c) => c.querySelector("button") == null)).toBe(true);
    expect(celdas("CTL").map((c) => c.textContent)).toEqual(["52", "·"]);
    expect(celdas("TSB").map((c) => c.textContent)).toEqual(["-3", "·"]);
  });

  it("sin la forma de las vecinas, sus filas de forma siguen en «·»", () => {
    pintar(ABIERTO, [ANTES]);
    const fila = screen.getByText("Horas", { selector: "td" }).closest("tr")!;
    expect([...fila.querySelectorAll("td")].slice(1, 3).map((c) => c.textContent)).toEqual(["·", "·"]);
  });

  it("sin vecinas, la tabla empieza en el abierto", () => {
    pintar(ABIERTO, []);
    expect(document.querySelector("th[data-lunes]")!.getAttribute("data-lunes")).toBe("2026-11-02");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
