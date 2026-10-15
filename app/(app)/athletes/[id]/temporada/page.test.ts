/**
 * `/athletes/[id]/temporada` — «Mapa · Foto». Tocar al atleta en la tabla del
 * equipo lleva a `?vista=foto&plan=<id>`: la página tiene que enseñar la Foto
 * de ese plan en solo lectura, no el mapa. Si la ruta ignora `vista`, estos
 * tests fallan.
 *
 * La página es un Server Component async: no se renderiza con Testing Library;
 * se llama y se busca en el árbol devuelto (mismo patrón que /perfil).
 */
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const PLAN = "deea0d1f-7942-480f-a626-a2452b8d1fe2";
const ATLETA = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

const leerMapa = vi.fn();
const leerSemanas = vi.fn();
const cargarFoto = vi.fn();

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: "u1" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));
vi.mock("@/lib/periodization/mapa-temporada/fuente-del-atleta-queries", () => ({
  leerMapaDelAtleta: (...a: unknown[]) => leerMapa(...a),
}));
vi.mock("@/lib/periodization/mapa-temporada/fuente-del-atleta", () => ({ datosDelMapaDelAtleta: () => ({}) }));
vi.mock("@/lib/periodization/mapa-temporada/semanas-del-atleta-queries", () => ({
  leerSemanasDelAtleta: (...a: unknown[]) => leerSemanas(...a),
}));
vi.mock("@/lib/periodization/foto-del-plan", () => ({ cargarFotoDelPlan: (...a: unknown[]) => cargarFoto(...a) }));
vi.mock("@/app/(app)/periodization/temporada-actions", () => ({
  antesDeDeshacerCreacionDelAtletaAction: vi.fn(),
  crearPlanDelAtletaAction: vi.fn(),
  deshacerCreacionDelAtletaAction: vi.fn(),
  guardarBloquesDelAtletaAction: vi.fn(),
  vistaPreviaDeBloquesDelAtletaAction: vi.fn(),
  vistaPreviaDeCreacionAction: vi.fn(),
}));
// Los componentes de cliente, como marcas que se buscan en el árbol.
vi.mock("@/components/periodization/mapa-temporada/mapa-del-atleta", () => ({ MapaDelAtleta: () => null }));
vi.mock("@/components/periodization/foto-del-plan-solo-lectura", () => ({ FotoDelPlanSoloLectura: () => null }));
vi.mock("@/components/layout/page-header", () => ({ PageHeader: () => null }));

import TemporadaDelAtletaPage from "./page";
import { MapaDelAtleta } from "@/components/periodization/mapa-temporada/mapa-del-atleta";
import { FotoDelPlanSoloLectura } from "@/components/periodization/foto-del-plan-solo-lectura";
import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";

/** Todos los elementos del árbol devuelto cuyo tipo es `tipo`. */
function buscar(nodo: React.ReactNode, tipo: unknown): React.ReactElement[] {
  const out: React.ReactElement[] = [];
  const visitar = (n: React.ReactNode) => {
    if (Array.isArray(n)) return n.forEach(visitar);
    if (!React.isValidElement(n)) return;
    if (n.type === tipo) out.push(n);
    visitar((n.props as { children?: React.ReactNode }).children);
  };
  visitar(nodo);
  return out;
}

function render(searchParams: Record<string, string>) {
  return TemporadaDelAtletaPage({ params: Promise.resolve({ id: ATLETA }), searchParams: Promise.resolve(searchParams) });
}

beforeEach(() => {
  leerMapa.mockReset();
  leerSemanas.mockReset();
  cargarFoto.mockReset();
  leerMapa.mockResolvedValue({
    estado: "ok",
    atleta: { nombre: "Ana", niveles: {} },
    carreras: [],
    grupo: null,
    hoy: "2026-10-21",
    plan: {
      id: PLAN,
      nombre: "Ironman",
      inicio: "2026-10-19",
      fin: "2027-06-27",
      guardado: { bloques: [], semanas: [{ id: "s1", lunes: "2026-10-19" }, { id: "s2", lunes: "2026-10-26" }] },
    },
    otrosPlanes: [],
  });
  leerSemanas.mockResolvedValue({ estado: "ok" });
  cargarFoto.mockResolvedValue({ estado: "ok", foto: { weeks: [] }, mostrarTest: false });
});

describe("/athletes/[id]/temporada — Mapa · Foto", () => {
  it("?vista=foto&plan=<id>: la Foto de ESE plan en solo lectura, y no el mapa", async () => {
    const arbol = await render({ vista: "foto", plan: PLAN });
    expect(cargarFoto).toHaveBeenCalledWith(PLAN);
    expect(leerSemanas).not.toHaveBeenCalled();
    const foto = buscar(arbol, FotoDelPlanSoloLectura);
    expect(foto).toHaveLength(1);
    expect((foto[0]!.props as { leida: unknown }).leida).toEqual({ estado: "ok", foto: { weeks: [] }, mostrarTest: false });
    expect(buscar(arbol, MapaDelAtleta)).toHaveLength(0);
  });

  it("sin `vista` (o con otra), el mapa de siempre con su semana abierta", async () => {
    const arbol = await render({ plan: PLAN });
    expect(cargarFoto).not.toHaveBeenCalled();
    expect(buscar(arbol, MapaDelAtleta)).toHaveLength(1);
    expect(buscar(arbol, FotoDelPlanSoloLectura)).toHaveLength(0);
  });

  it("el conmutador «Mapa · Foto» enlaza a las dos vistas del MISMO plan, con la actual marcada", async () => {
    const arbol = await render({ vista: "foto", plan: PLAN });
    const [conmutador] = buscar(arbol, ConmutadorDeEnlaces);
    const opciones = (conmutador!.props as { opciones: Array<{ etiqueta: string; href: string; actual: boolean }> }).opciones;
    expect(opciones).toEqual([
      { clave: "mapa", etiqueta: "Mapa", href: `/athletes/${ATLETA}/temporada?plan=${PLAN}`, actual: false },
      { clave: "foto", etiqueta: "Foto", href: `/athletes/${ATLETA}/temporada?vista=foto&plan=${PLAN}`, actual: true },
    ]);
  });

  it("la semana abierta es la pedida (`?semana=`) si es del plan; si no, la de hoy", async () => {
    await render({ plan: PLAN, semana: "2026-10-26" });
    expect(leerSemanas.mock.calls[0]![2]).toBe("2026-10-26");
    leerSemanas.mockClear();
    await render({ plan: PLAN, semana: "2030-01-07" });
    expect(leerSemanas.mock.calls[0]![2]).toBe("2026-10-19");
  });

  it("un borrador nuevo no tiene Foto: ?nuevo=1 ignora la vista", async () => {
    const arbol = await render({ vista: "foto", nuevo: "1" });
    expect(cargarFoto).not.toHaveBeenCalled();
    expect(buscar(arbol, ConmutadorDeEnlaces)).toHaveLength(0);
    expect(buscar(arbol, MapaDelAtleta)).toHaveLength(1);
  });
});
