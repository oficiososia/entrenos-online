/**
 * `/athletes/[id]/actividades/[actividadId]` — el MAPA va lo primero tras la
 * cabecera, antes de las cifras, y el detalle del recorrido (altitud,
 * parciales…) no sale si la traza era lo único. Sin GPS no hay mapa ni hueco.
 *
 * La página es un Server Component async: se llama y se pinta a HTML estático.
 * El mapa (MapLibre, solo cliente) se finge; el detalle del recorrido es el de
 * verdad, porque es él quien decide si hay algo más que pintar.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ATLETA = "f9c80290-70b2-4c30-8bfd-158a38746fd5";
const ID = "i123456";

const { leerActividad, leerDetalleCompleto } = vi.hoisted(() => ({
  leerActividad: vi.fn(),
  leerDetalleCompleto: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "u1" })),
  requireCoachPage: vi.fn(async () => ({ id: "u1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "u1" })),
  requireUser: vi.fn(async () => ({ id: "u1" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));
vi.mock("@/lib/actividades/leer", () => ({ leerActividad }));
vi.mock("@/lib/actividades/detalle-queries", () => ({ leerDetalleCompleto }));
vi.mock("@/components/actividades/mapa-del-recorrido", () => ({
  MapaDelRecorrido: ({ disciplina }: { disciplina: string | null }) =>
    createElement("div", { "data-pieza": "mapa", "data-disciplina": disciplina ?? "" }),
}));

import Page from "./page";

function actividad(over: Record<string, unknown> = {}) {
  return {
    id: ID,
    athlete_id: ATLETA,
    name: "Fondo con rampas",
    sport_type: "Ride",
    start_date_local: "2026-10-20T08:00:00",
    start_date: "2026-10-20T06:00:00Z",
    trainer: false,
    fuentes: ["intervals"],
    origen: null,
    distance_m: 60000,
    moving_time_s: 7200,
    average_speed_ms: 8.33,
    total_elevation_gain: 800,
    average_heartrate: 140,
    average_watts: null,
    weighted_average_watts: null,
    tss: null,
    ...over,
  };
}

function detalle(over: Record<string, unknown> = {}) {
  return {
    v: 1,
    salida: { instante: null, lat: null, lng: null },
    traza: "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
    altitud: null,
    parciales: null,
    vueltas: null,
    largos: null,
    piscina_m: null,
    ...over,
  };
}

const SIN_MARCAS = { distancia: [], potencia: [] };

async function pintar() {
  const el = await Page({ params: Promise.resolve({ id: ATLETA, actividadId: ID }) });
  return renderToStaticMarkup(el);
}

beforeEach(() => {
  leerActividad.mockReset();
  leerDetalleCompleto.mockReset();
  leerActividad.mockResolvedValue({ ok: true, actividad: actividad() });
});

describe("el mapa del recorrido en el detalle de una actividad", () => {
  it("con GPS va lo primero tras la cabecera, antes de las cifras, en el color de su deporte", async () => {
    leerDetalleCompleto.mockResolvedValue({ detalle: detalle(), marcas: SIN_MARCAS, clima: null });

    const out = await pintar();

    expect(out).toContain('data-pieza="mapa"');
    expect(out).toContain('data-disciplina="ciclismo"');
    expect(out.indexOf('data-pieza="mapa"')).toBeGreaterThan(out.indexOf("Fondo con rampas"));
    expect(out.indexOf('data-pieza="mapa"')).toBeLessThan(out.indexOf("Distancia"));
  });

  it("si la traza es lo único, no hay detalle del recorrido vacío", async () => {
    leerDetalleCompleto.mockResolvedValue({ detalle: detalle(), marcas: SIN_MARCAS, clima: null });

    const out = await pintar();

    expect(out).not.toContain('data-testid="detalle-del-recorrido"');
  });

  it("con parciales, el detalle sigue con ellos debajo del mapa", async () => {
    const parciales = { cada_m: 5000, tramos: [] };
    leerDetalleCompleto.mockResolvedValue({ detalle: detalle({ parciales }), marcas: SIN_MARCAS, clima: null });

    const out = await pintar();

    expect(out).toContain('data-pieza="mapa"');
    expect(out).toContain('data-testid="detalle-del-recorrido"');
    expect(out.indexOf('data-pieza="mapa"')).toBeLessThan(out.indexOf('data-testid="detalle-del-recorrido"'));
  });

  it("sin GPS no hay mapa (ni hueco)", async () => {
    const parciales = { cada_m: 5000, tramos: [] };
    leerDetalleCompleto.mockResolvedValue({ detalle: detalle({ traza: null, parciales }), marcas: SIN_MARCAS, clima: null });

    const out = await pintar();

    expect(out).not.toContain('data-pieza="mapa"');
    expect(out).toContain('data-testid="detalle-del-recorrido"');
  });
});
