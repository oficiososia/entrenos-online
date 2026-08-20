/**
 * EL PANEL DE CALENTAMIENTOS, EN PANTALLA.
 *
 * Fija los cuatro contratos que este panel viene a cumplir, y que la rejilla
 * anterior (`LibraryTemplatesGrid`, retirada) no cumplía:
 *
 *  1. **La ficha enseña LAS SERIES, no el nombre.** El nombre solo aparece si
 *     lo escribió él.
 *  2. **Dos estantes** — enteros y series sueltas —, y ninguna pieza se pierde
 *     por el camino.
 *  3. **«No llega al reloj»** donde falta la medida, no «Sin objetivo».
 *  4. **La cuenta de series se ve SIEMPRE**, también cuando es una. Es un
 *     cambio deliberado respecto del contrato viejo, que la escondía con
 *     `segment_count > 1`: «1 serie» es información, no un hueco.
 *
 * Y el que se hereda de aquella rejilla: la tarjeta ABRE
 * `/library/piezas/[sessionId]`. Si alguien la vuelve a dejar muda, esto se cae.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";

// Las actions son `"use server"`: se sustituyen enteras. Este fichero prueba
// la PANTALLA, no el camino a la base.
vi.mock("@/app/(app)/library/warmup-panel-actions", () => ({
  bloquesParaLaPieza: async () => ({ ok: true, bloques: [], fallosDeLectura: [] }),
  peldanosDeLaDisciplina: async () => ({ ok: true, peldanos: [], fallosDeLectura: [] }),
  construirLasTresVariantes: async () => ({ ok: false, error: "no procede" }),
}));
vi.mock("@/app/(app)/library/reparto-actions", () => ({
  aplicarReparto: async () => ({ ok: true, data: { aplicados: 0, fallos: [] } }),
}));
vi.mock("@/app/(app)/library/warmup-proposal-actions", () => ({
  proposeWarmupsForBlock: async () => ({ ok: false, error: "no procede" }),
}));
vi.mock("@/app/(app)/library/warmup-save-actions", () => ({
  saveWarmupsToLibrary: async () => ({ ok: false, error: "no procede" }),
}));
vi.mock("@/app/(app)/library/warmup-session-time-actions", () => ({
  comoQuedaLaSesion: async () => ({ ok: false, error: "no procede" }),
}));

import { WarmupShelvesPanel } from "./warmup-shelves-panel";
import type { PiezaDelEstante } from "@/lib/library/estantes-de-calentamiento";

const ID_ENTERO = "dace5969-f900-4f2d-8d57-d2bbec9de048";
const ID_SUELTA = "b5039cc9-09b6-41ad-a9c1-cfdd5c1a78ff";
const ID_SIN_MEDIDA = "0f2f2f6f-6b7a-4a2f-9c3d-2e2a5d1f9a10";

function pieza(over: Partial<PiezaDelEstante> = {}): PiezaDelEstante {
  return {
    id: ID_ENTERO,
    nombreGuardado: "Calentamiento natacion · 800 m en 2 series · 400 Z1",
    tipo: "warmup",
    discCode: "natacion",
    discNombre: "Natación",
    pieceKind: "warmup",
    series: [
      { texto: "400 Z1", metros: 400, segundos: null, rol: "warmup" },
      { texto: '4x100/15" técnica', metros: 400, segundos: null, rol: "drill" },
    ],
    metros: 800,
    segundos: null,
    duracionEstimadaS: null,
    bloquesQueLaUsan: 0,
    esDelSistema: true,
    ...over,
  };
}

function pintar(piezas: PiezaDelEstante[], over: Record<string, unknown> = {}) {
  return render(
    <WarmupShelvesPanel
      tipo="warmup"
      disciplina="natacion"
      piezas={piezas}
      fallosDeLectura={[]}
      banda={{ min: 1300, max: 2100, objetivo: 1600 }}
      unidad="m"
      {...over}
    />,
  );
}

afterEach(cleanup);

describe("la ficha enseña la pieza, no su nombre", () => {
  it("pinta las series con su notación", () => {
    pintar([pieza()]);
    expect(screen.getByText("400 Z1")).toBeTruthy();
    expect(screen.getByText('4x100/15" técnica')).toBeTruthy();
  });

  it("NO pinta el nombre que repite el texto de su propia serie", () => {
    pintar([pieza()]);
    expect(screen.queryByText(/Calentamiento natacion · 800 m/)).toBeNull();
  });

  it("SÍ pinta el nombre cuando lo escribió él", () => {
    pintar([pieza({ nombreGuardado: "El de los martes con palas" })]);
    expect(screen.getByText("El de los martes con palas")).toBeTruthy();
  });

  it("dice cuántas series tiene SIEMPRE, también cuando es una sola", () => {
    pintar([
      pieza({
        id: ID_SUELTA,
        series: [{ texto: "1000 VR", metros: 1000, segundos: null, rol: null }],
        metros: 1000,
      }),
    ]);
    // La insignia vieja solo salía con 2+ series (`segment_count > 1`). Aquí
    // «1 serie» se ve, porque es justo lo que distingue un ingrediente.
    const sueltas = screen.getByRole("region", { name: "Series sueltas" });
    const insignia = within(sueltas).getByText(
      (_, el) => el?.textContent?.trim() === "1 serie",
    );
    expect(insignia).toBeTruthy();
  });

  it("la tarjeta abre la ficha de la pieza", () => {
    pintar([pieza()]);
    const abrir = screen.getByRole("link", { name: /abrir/i });
    expect(abrir.getAttribute("href")).toBe(`/library/piezas/${ID_ENTERO}`);
  });
});

describe("los dos estantes", () => {
  it("separa los enteros de las series sueltas sin perder ninguna", () => {
    pintar([
      pieza(),
      pieza({
        id: ID_SUELTA,
        series: [{ texto: "1000 VR", metros: 1000, segundos: null, rol: null }],
        metros: 1000,
      }),
    ]);
    const enteros = screen.getByRole("region", { name: "Enteros" });
    const sueltas = screen.getByRole("region", { name: "Series sueltas" });
    expect(within(enteros).getByText("400 Z1")).toBeTruthy();
    expect(within(sueltas).getByText("1000 VR")).toBeTruthy();
  });

  it("cuando el estante de enteros está vacío, el vacío EXPLICA en vez de callar", () => {
    pintar(
      [
        pieza({
          id: ID_SUELTA,
          series: [{ texto: "10' Z1", metros: null, segundos: 600, rol: null }],
          metros: null,
          segundos: 600,
          discCode: "ciclismo",
        }),
      ],
      { disciplina: "ciclismo", banda: null, unidad: "s" },
    );
    expect(screen.getByText(/no tienes ningún calentamiento de varias series/i)).toBeTruthy();
    expect(screen.getByText(/tus piezas son mitades/i)).toBeTruthy();
  });

  it("marca la serie suelta que ya vive dentro de un entero, sin esconderla", () => {
    pintar([
      pieza(),
      pieza({
        id: ID_SUELTA,
        series: [{ texto: "400 Z1", metros: 400, segundos: null, rol: null }],
        metros: 400,
      }),
    ]);
    const sueltas = screen.getByRole("region", { name: "Series sueltas" });
    expect(
      within(sueltas).getByText(/ya vive dentro de un calentamiento entero/i),
    ).toBeTruthy();
  });
});

describe("lo que no se sostiene, se dice", () => {
  it("una pieza sin medida dice que NO LLEGA AL RELOJ, no «Sin objetivo»", () => {
    pintar([
      pieza({
        id: ID_SIN_MEDIDA,
        series: [
          { texto: '6x40" progresivos', metros: null, segundos: null, rol: null },
        ],
        metros: null,
        segundos: null,
      }),
    ]);
    expect(screen.getByText(/No llega al reloj/i)).toBeTruthy();
    expect(screen.queryByText(/Sin objetivo/i)).toBeNull();
  });

  it("un fallo de lectura se ve como fallo, nunca como «no hay piezas»", () => {
    pintar([], { fallosDeLectura: ["No se ha podido leer las piezas: timeout"] });
    const alerta = screen.getByRole("alert");
    expect(within(alerta).getByText(/timeout/)).toBeTruthy();
    expect(
      within(alerta).getByText(/No se ha podido leer todo el catálogo/i),
    ).toBeTruthy();
  });
});

describe("las cuatro lecturas de arriba salen de lo que hay delante", () => {
  it("cuenta enteros, sueltas, sin colgar y las que no llegan al reloj", () => {
    pintar([
      pieza({ bloquesQueLaUsan: 3 }),
      pieza({ id: "otro-entero", bloquesQueLaUsan: 0 }),
      pieza({
        id: ID_SUELTA,
        series: [{ texto: "1000 VR", metros: 1000, segundos: null, rol: null }],
        metros: 1000,
      }),
      pieza({
        id: ID_SIN_MEDIDA,
        series: [{ texto: '6x40"', metros: null, segundos: null, rol: null }],
        metros: null,
        segundos: null,
      }),
    ]);
    const lectura = (titulo: RegExp) =>
      screen
        .getByText((_, el) => (el?.textContent ?? "").trim().match(titulo) != null, {
          selector: "p",
        })
        .textContent?.trim();

    // 2 enteros · 2 sueltas · 3 sin colgar · 1 que no llega al reloj.
    expect(lectura(/^2\s*enteros$/)).toBeTruthy();
    expect(lectura(/^2\s*series sueltas$/)).toBeTruthy();
    expect(lectura(/^3\s*sin colgar$/)).toBeTruthy();
    expect(lectura(/^1\s*no llegan al reloj$/)).toBeTruthy();
  });
});

describe("se busca por la forma y el tamaño, no por el nombre", () => {
  it("dice por qué no se busca por nombre", () => {
    pintar([pieza()]);
    expect(
      screen.getByText(/95 de 112 nombres del catálogo repiten el texto de su propia serie/i),
    ).toBeTruthy();
  });

  it("el filtro de tamaño solo aparece cuando hay banda contra la que juzgar", () => {
    pintar([pieza()]);
    expect(screen.getByText(/En tu banda/i)).toBeTruthy();

    cleanup();
    pintar([pieza()], { banda: null, disciplina: "ciclismo", unidad: "s" });
    expect(screen.queryByText(/En tu banda/i)).toBeNull();
    // «Sin medir» no depende de la banda: sigue estando.
    expect(screen.getByText("Sin medir")).toBeTruthy();
  });
});
