// @vitest-environment jsdom

/**
 * El botón «TrainingPeaks» del mapa del grupo: lee lo planificado de sus
 * atletas, PRECARGA el borrador (horas de las semanas leídas) sin guardar nada,
 * y «Deshacer» lo quita. Sin la acción (el plan de un atleta) no sale. Vive
 * en la cabecera del mapa (la barra de la tabla), no en una tarjeta del plan.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import type { LoLeidoParaElMapa } from "@/lib/corpus/mapa-de-temporada";
import { borradorEnBlanco, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import type { DatosDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import type { PropsDelMapa } from "./mapa-de-temporada";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }) }));
const avisos = vi.hoisted(() => ({ message: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: avisos.error, message: avisos.message }) }));

const tabla = vi.hoisted(() => ({ borrador: null as null | BorradorDelMapa }));
vi.mock("./tabla-del-mapa", () => ({
  // La barra de la tabla (su cabecera) sí se pinta: ahí vive «TrainingPeaks» desde el 23-oct.
  TablaDelMapa: (p: { borrador: BorradorDelMapa; barra?: unknown }) => {
    tabla.borrador = p.borrador;
    return p.barra ?? null;
  },
}));
vi.mock("./avisos-del-mapa", () => ({ AvisosDelMapa: () => null }));
vi.mock("./guardar-dialogo", () => ({ GuardarDialogo: () => null }));
vi.mock("./ver-como", () => ({ VerComo: () => null, opcionDelGrupo: () => null }));
vi.mock("@/lib/periodization/mapa-temporada/fuente", () => ({
  mapaDelBorrador: () => ({ semanas: [], avisos: [] }),
}));

function borrador(): BorradorDelMapa {
  const r = borradorEnBlanco("2026-09-28", "2026-11-15");
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}
vi.mock("@/lib/periodization/mapa-temporada/cambios-de-bloques", async (original) => ({
  ...(await original<typeof import("@/lib/periodization/mapa-temporada/cambios-de-bloques")>()),
  borradorDesdeGuardado: () => borrador(),
}));

const { MapaDeTemporada } = await import("./mapa-de-temporada");

function datos(): DatosDelMapa {
  return {
    hoy: "2026-10-22",
    dueno: { nombre: "Grupo", ciclo: 3, horas: 15 },
    plan: { id: "p1", nombre: "Temporada", inicio: "2026-09-28", fin: "2026-11-15", huecos: 0, aplicaciones: 0, guardado: {}, casillasCompletas: true },
    atletas: [],
    carrerasParaMotor: [],
    carreras: [],
    mezclasPorBanda: { short: {}, long: {}, all: {} },
    avisosDeLectura: [],
  } as unknown as DatosDelMapa;
}

const LEIDO: LoLeidoParaElMapa = {
  semanas: [
    { lunes: "2026-09-28", atleta: "g", horas: 8.9, sesiones: ["a"] },
    { lunes: "2026-10-05", atleta: "g", horas: 11.5, sesiones: ["b"] },
  ],
  porZona: {},
  calidad: [],
};

function pintar(acciones: Partial<PropsDelMapa["acciones"]>) {
  return render(
    <MapaDeTemporada
      datos={datos()}
      acciones={acciones as PropsDelMapa["acciones"]}
      nuevo={false}
      ruta="/athletes/grupos/g1"
      claveBorradorLocal="k"
      notaDeVistaPrevia={null}
    />,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("«TrainingPeaks» en el mapa", () => {
  it("precarga el borrador con las horas leídas, sin guardar, y «Deshacer» lo quita", async () => {
    const leerTrainingPeaks = vi.fn(async () => ({ ok: true as const, data: LEIDO }));
    const guardar = vi.fn();
    pintar({ leerTrainingPeaks, guardar });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "TrainingPeaks" }));
    });
    expect(leerTrainingPeaks).toHaveBeenCalledWith({ desde: "2026-09-28", hasta: "2026-11-15" });
    expect(tabla.borrador!.horas_a_mano).toEqual({ "2026-09-28": 8.9, "2026-10-05": 11.5 });
    expect(guardar).not.toHaveBeenCalled();
    expect(avisos.message).toHaveBeenCalledWith("TrainingPeaks · 2 cambios sin guardar");

    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(tabla.borrador!.horas_a_mano ?? {}).toEqual({});
  });

  it("si la lectura falla, lo dice y no toca el borrador", async () => {
    pintar({ leerTrainingPeaks: vi.fn(async () => ({ ok: false as const, error: "No se ha podido leer lo de TrainingPeaks." })) });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "TrainingPeaks" }));
    });
    expect(avisos.error).toHaveBeenCalledWith("No se ha podido leer lo de TrainingPeaks.");
    expect(tabla.borrador!.horas_a_mano ?? {}).toEqual({});
    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  });

  it("sin la acción (el plan de un atleta), no hay botón", () => {
    pintar({});
    expect(screen.queryByRole("button", { name: "TrainingPeaks" })).toBeNull();
  });
});
