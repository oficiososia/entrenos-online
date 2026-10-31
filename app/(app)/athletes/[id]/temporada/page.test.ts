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
const cargarAnalisis = vi.fn();
const propuestasPendientes = vi.fn();
const reserva = vi.fn();
const leerVecinas = vi.fn();

vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "u1" })),
  requireCoachPage: vi.fn(async () => ({ id: "u1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "u1" })),
  requireUser: vi.fn(async () => ({ id: "u1" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));
vi.mock("@/lib/periodization/mapa-temporada/fuente-del-atleta-queries", () => ({
  leerMapaDelAtleta: (...a: unknown[]) => leerMapa(...a),
}));
vi.mock("@/lib/periodization/mapa-temporada/fuente-del-atleta", () => ({ datosDelMapaDelAtleta: () => ({}) }));
vi.mock("@/lib/periodization/mapa-temporada/semanas-del-atleta-queries", () => ({
  leerSemanasDelAtleta: (...a: unknown[]) => leerSemanas(...a),
}));
vi.mock("@/lib/periodization/mapa-temporada/temporadas-vecinas-queries", () => ({
  leerTemporadasVecinas: (...a: unknown[]) => leerVecinas(...a),
}));
vi.mock("@/lib/periodization/foto-del-plan", () => ({ cargarFotoDelPlan: (...a: unknown[]) => cargarFoto(...a) }));
vi.mock("@/lib/periodization/analisis-del-plan", () => ({ cargarAnalisisDelPlan: (...a: unknown[]) => cargarAnalisis(...a) }));
vi.mock("@/lib/periodization/queries", () => ({
  fetchPendingProposalsByPeriodization: (...a: unknown[]) => propuestasPendientes(...a),
}));
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({ leerFuncionesEnReserva: () => reserva() }));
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
vi.mock("@/components/periodization/trayectoria-del-plan", () => ({ TrayectoriaDelPlanView: () => null }));
vi.mock("@/components/periodization/methodology-compliance-panel", () => ({ MethodologyCompliancePanel: () => null }));
vi.mock("@/components/periodization/periodization-proposals-panel", () => ({ PeriodizationProposalsPanel: () => null }));
vi.mock("@/components/periodization/mas-del-plan", () => ({ MasDelPlan: () => null }));
vi.mock("@/components/export/export-buttons", () => ({ ZwoExportButton: () => null, CsvExportButton: () => null }));
vi.mock("@/lib/athletes/queries", () => ({ fetchAthleteById: async () => ({ intervals_icu_athlete_id: null }) }));
vi.mock("@/components/intervals/traer-al-momento", () => ({ BotonTraer: () => null }));

import TemporadaDelAtletaPage from "./page";
import { MapaDelAtleta } from "@/components/periodization/mapa-temporada/mapa-del-atleta";
import { FotoDelPlanSoloLectura } from "@/components/periodization/foto-del-plan-solo-lectura";
import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { TrayectoriaDelPlanView } from "@/components/periodization/trayectoria-del-plan";
import { MethodologyCompliancePanel } from "@/components/periodization/methodology-compliance-panel";
import { PeriodizationProposalsPanel } from "@/components/periodization/periodization-proposals-panel";
import { MasDelPlan } from "@/components/periodization/mas-del-plan";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";

/** Todos los elementos del árbol devuelto cuyo tipo es `tipo`. */
function buscar(nodo: React.ReactNode, tipo: unknown): React.ReactElement[] {
  const out: React.ReactElement[] = [];
  const visitar = (n: React.ReactNode) => {
    if (Array.isArray(n)) return n.forEach(visitar);
    if (!React.isValidElement(n)) return;
    if (n.type === tipo) out.push(n);
    const props = n.props as { children?: React.ReactNode; actions?: React.ReactNode };
    visitar(props.children);
    visitar(props.actions);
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
  cargarAnalisis.mockReset();
  propuestasPendientes.mockReset();
  reserva.mockReset();
  leerVecinas.mockReset();
  leerVecinas.mockImplementation(async (_sb: unknown, cs: Array<{ id: string; inicio: string; fin: string }>) => ({
    vecinas: cs.map((c) => ({ ...c, guardado: { bloques: [], semanas: [] } })),
    avisos: [],
  }));
  cargarAnalisis.mockResolvedValue({ estado: "ok", trayectoria: { celdas: [], sinCelda: [] }, cumplimiento: null });
  propuestasPendientes.mockResolvedValue([]);
  reserva.mockResolvedValue({ estado: "ok", visibles: [] });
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
    avisosDeLectura: [],
  });
  leerSemanas.mockResolvedValue({ estado: "ok" });
  cargarFoto.mockResolvedValue({ estado: "ok", foto: { weeks: [] }, mostrarTest: false });
});

describe("/athletes/[id]/temporada — Mapa · Foto", () => {
  it("?vista=foto&plan=<id>: la Foto de ESE plan en solo lectura, y no el mapa", async () => {
    const arbol = await render({ vista: "foto", plan: PLAN });
    // Con el mapa que la página ya leyó: la Foto saca de él su forma y lo puesto (no lo vuelve a leer).
    expect(cargarFoto).toHaveBeenCalledWith(PLAN, { mapa: expect.objectContaining({ estado: "ok", plan: expect.objectContaining({ id: PLAN }) }) });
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
      { clave: "mapa", etiqueta: "Mapa", href: `/athletes/${ATLETA}/temporada?plan=${PLAN}`, actual: false, ayuda: "temporada-mapa" },
      { clave: "foto", etiqueta: "Foto", href: `/athletes/${ATLETA}/temporada?vista=foto&plan=${PLAN}`, actual: true, ayuda: "temporada-foto" },
    ]);
  });

  it("el MES abierto: `?mes=` si vale; si no, el de la semana pedida (si es del plan); si no, el de hoy", async () => {
    const mapa = () => (buscar(arbol, MapaDelAtleta)[0]!.props as { mapa: { apertura: unknown } }).mapa.apertura;
    let arbol = await render({ plan: PLAN, mes: "2026-12" });
    expect(leerSemanas.mock.calls[0]![2]).toBe("2026-12");
    expect(mapa()).toEqual({ semana: null, mes: "2026-12" });
    leerSemanas.mockClear();
    arbol = await render({ plan: PLAN, semana: "2026-10-26" });
    expect(leerSemanas.mock.calls[0]![2]).toBe("2026-10");
    // La semana pedida va resaltada: el mapa abre el MISMO mes que la página leyó.
    expect(mapa()).toEqual({ semana: "2026-10-26", mes: "2026-10" });
    leerSemanas.mockClear();
    arbol = await render({ plan: PLAN, semana: "2030-01-07", mes: "trece" });
    expect(leerSemanas.mock.calls[0]![2]).toBe("2026-10");
    expect(mapa()).toEqual({ semana: "2026-10-19", mes: "2026-10" });
  });

  it("un borrador nuevo no tiene Foto: ?nuevo=1 ignora la vista", async () => {
    const arbol = await render({ vista: "foto", nuevo: "1" });
    expect(cargarFoto).not.toHaveBeenCalled();
    expect(buscar(arbol, ConmutadorDeEnlaces)).toHaveLength(0);
    expect(buscar(arbol, MapaDelAtleta)).toHaveLength(1);
  });
  it("Foto: debajo van sus progresiones", async () => {
    const arbol = await render({ vista: "foto", plan: PLAN });
    // Con el mapa ya leído: el plan y sus asignaciones no se leen otra vez.
    expect(cargarAnalisis).toHaveBeenCalledWith(expect.objectContaining({ estado: "ok", plan: expect.objectContaining({ id: PLAN }) }));
    const [trayectoria] = buscar(arbol, TrayectoriaDelPlanView);
    expect((trayectoria!.props as { trayectoria: unknown }).trayectoria).toEqual({ celdas: [], sinCelda: [] });
    // Sin metodología no hay cumplimiento que enseñar: ni rótulo.
    expect(buscar(arbol, MethodologyCompliancePanel)).toHaveLength(0);
  });

  it("Foto con metodología: una tarjeta de cumplimiento por semana, debajo de las progresiones", async () => {
    cargarAnalisis.mockResolvedValue({
      estado: "ok",
      trayectoria: { celdas: [], sinCelda: [] },
      cumplimiento: [
        { microcycleId: "s1", etiqueta: "Base — Sem. 19 oct (1/2)", compliance: { overall: "ok" } },
        { microcycleId: "s2", etiqueta: "Base — Sem. 26 oct (2/2)", compliance: { overall: "ok" } },
      ],
    });
    const arbol = await render({ vista: "foto", plan: PLAN });
    expect(buscar(arbol, MethodologyCompliancePanel)).toHaveLength(2);
  });

  it("el mapa no lee progresiones; las propuestas de IA pendientes van encima, solo si las hay", async () => {
    let arbol = await render({ plan: PLAN });
    expect(cargarAnalisis).not.toHaveBeenCalled();
    expect(propuestasPendientes).toHaveBeenCalledWith(PLAN);
    expect(buscar(arbol, PeriodizationProposalsPanel)).toHaveLength(0);
    propuestasPendientes.mockResolvedValue([{ id: "p1" }]);
    arbol = await render({ plan: PLAN });
    expect(buscar(arbol, PeriodizationProposalsPanel)).toHaveLength(1);
  });

  it("cabecera con plan: «Más» con las funciones en reserva encendidas, exportar (.zwo y CSV); sin su nombre ni borrar", async () => {
    reserva.mockResolvedValue({ estado: "ok", visibles: ["clonar_plan", "comparar_atletas"] });
    for (const vista of ["mapa", "foto"]) {
      const arbol = await render({ vista, plan: PLAN });
      expect(buscar(arbol, ZwoExportButton)).toHaveLength(1);
      expect(buscar(arbol, CsvExportButton)).toHaveLength(1);
      const [mas] = buscar(arbol, MasDelPlan);
      const entradas = (mas!.props as { entradas: Array<{ clave: string; href: string }> }).entradas;
      expect(entradas.map((e) => e.clave)).toEqual(["clonar_plan", "comparar_atletas"]);
      expect(entradas[0]!.href).toBe(`/athletes/${ATLETA}/temporada/reserva?plan=${PLAN}#clonar_plan`);
    }
  });

  it("sin plan guardado (borrador) no hay exportar ni «Más»", async () => {
    const arbol = await render({ nuevo: "1" });
    expect(buscar(arbol, ZwoExportButton)).toHaveLength(0);
    expect(buscar(arbol, MasDelPlan)).toHaveLength(0);
  });

  it("ningún enlace de la página lleva a /periodization", async () => {
    // Todos los `href` del árbol, también los de `render={<Link …/>}` y los de la cabecera.
    const hrefs = (nodo: React.ReactNode): string[] => {
      if (Array.isArray(nodo)) return nodo.flatMap(hrefs);
      if (!React.isValidElement(nodo)) return [];
      const p = nodo.props as Record<string, unknown>;
      const propios = typeof p.href === "string" ? [p.href] : [];
      const opciones = Array.isArray(p.opciones) ? (p.opciones as Array<{ href: string }>).map((o) => o.href) : [];
      return [...propios, ...opciones, ...hrefs(p.children as React.ReactNode), ...hrefs(p.actions as React.ReactNode), ...hrefs(p.render as React.ReactNode)];
    };
    for (const q of [{ plan: PLAN }, { vista: "foto", plan: PLAN }] as Array<Record<string, string>>) {
      const todos = hrefs(await render(q));
      expect(todos.length).toBeGreaterThanOrEqual(2);
      expect(todos.filter((h) => h.startsWith("/periodization"))).toEqual([]);
    }
  });

  it("es una pestaña de la ficha: ni título propio ni «volver a la ficha» (la cabecera es del layout)", async () => {
    const texto = (nodo: React.ReactNode): string => {
      if (Array.isArray(nodo)) return nodo.map(texto).join(" ");
      if (typeof nodo === "string") return nodo;
      if (!React.isValidElement(nodo)) return "";
      const p = nodo.props as Record<string, unknown>;
      return [typeof p.title === "string" ? p.title : "", texto(p.children as React.ReactNode), texto(p.render as React.ReactNode)].join(" ");
    };
    for (const q of [{ plan: PLAN }, { vista: "foto", plan: PLAN }] as Array<Record<string, string>>) {
      const arbol = await render(q);
      expect(texto(arbol)).not.toMatch(/Mapa de temporada|Ficha del atleta|Foto ·/);
      const enlaces = buscar(arbol, ConmutadorDeEnlaces).flatMap((c) => (c.props as { opciones: Array<{ href: string }> }).opciones.map((o) => o.href));
      expect(enlaces.every((h) => h.startsWith(`/athletes/${ATLETA}/temporada`))).toBe(true);
    }
  });
});

describe("/athletes/[id]/temporada — la temporada sin costura", () => {
  const ANTES = { id: "a5832b89-4346-489d-bf33-c3caddb63a68", nombre: "25/26", inicio: "2026-06-01", fin: "2026-10-18" };
  const MAS_ANTES = { id: "b5832b89-4346-489d-bf33-c3caddb63a68", nombre: "24/25", inicio: "2025-06-02", fin: "2025-10-26" };

  function conOtros(otrosPlanes: unknown[]) {
    leerMapa.mockResolvedValue({ ...base(), otrosPlanes });
  }
  function base() {
    return {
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
      avisosDeLectura: [],
    };
  }

  it("lee solo la vecina de justo antes, se la da a la tabla y, si toca el mes, lee sus semanas para él", async () => {
    conOtros([MAS_ANTES, ANTES]);
    const arbol = await render({ plan: PLAN, mes: "2026-10" });
    expect(leerVecinas.mock.calls[0]![1]).toEqual([ANTES]);
    const [mapa] = buscar(arbol, MapaDelAtleta);
    const props = mapa!.props as { mapa: { datos: { temporadasVecinas: Array<{ id: string }> } }; vecinas: unknown[] };
    expect(props.mapa.datos.temporadasVecinas.map((v) => v.id)).toEqual([ANTES.id]);
    // Octubre: la del plan abierto y la de la vecina, para el MISMO mes.
    expect(leerSemanas.mock.calls.map((c) => [(c[0] as { id: string }).id, c[2]])).toEqual([
      [PLAN, "2026-10"],
      [ANTES.id, "2026-10"],
    ]);
    expect(props.vecinas).toHaveLength(1);
  });

  it("un mes que la vecina no toca no lee sus semanas", async () => {
    conOtros([ANTES]);
    const arbol = await render({ plan: PLAN, mes: "2026-12" });
    expect(leerSemanas.mock.calls.map((c) => (c[0] as { id: string }).id)).toEqual([PLAN]);
    expect((buscar(arbol, MapaDelAtleta)[0]!.props as { vecinas: unknown[] }).vecinas).toEqual([]);
  });

  it("en la Foto no se leen vecinas", async () => {
    conOtros([ANTES]);
    await render({ vista: "foto", plan: PLAN });
    expect(leerVecinas.mock.calls[0]![1]).toEqual([]);
  });
});
