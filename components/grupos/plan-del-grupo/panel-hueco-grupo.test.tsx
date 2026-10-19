// @vitest-environment jsdom

/**
 * El «＋ Añadir» del plan del GRUPO: el mismo diálogo centrado que el del
 * atleta, con el selector de tres pasos; el detalle de un peldaño enseña una
 * fila por cada nivel que hay en el grupo (con los nombres de quien está en
 * él) y N10 de referencia, y «Poner» pone el hueco con el de N10 —su escalera
 * y su peldaño; cada atleta recibe el suyo al «Aplicar»— y cierra.
 */

import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/athletes/grupos/plan-del-grupo-actions", () => ({
  ponerHuecoAction: vi.fn(),
  quitarHuecoAction: vi.fn(),
  sugerenciasParaHuecoDelGrupoAction: vi.fn(),
}));
vi.mock("@/app/(app)/periodization/[id]/planificador-actions", () => ({
  descartarSugerencia: vi.fn(),
  deshacerPuesta: vi.fn(),
  ponerSugerencia: vi.fn(),
  sugerenciasParaElHueco: vi.fn(),
  celdaParaElHueco: vi.fn(),
}));
vi.mock("@/components/periodization/buscador-de-biblioteca", () => ({ BuscadorDeBiblioteca: () => null }));
vi.mock("@/components/periodization/entreno-entero", () => ({
  EntrenoEntero: (p: { workoutId: number | null }) => <div data-testid="entreno-entero">{p.workoutId}</div>,
}));

import type { SugerenciasDelGrupo } from "@/lib/grupos/sugeridor-del-grupo";
import type { CeldaDelHueco } from "@/lib/periodization/selector-del-hueco-datos";
import {
  ponerHuecoAction,
  sugerenciasParaHuecoDelGrupoAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { celdaParaElHueco } from "@/app/(app)/periodization/[id]/planificador-actions";
import { PanelHuecoDelGrupo } from "./panel-hueco-grupo";

// «Pide un entreno» tiene su propio test: aquí se mira QUÉ le pasa el diálogo.
const pide = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/components/library/pide-un-entreno", () => ({
  PideUnEntreno: (p: Record<string, unknown>) => {
    pide.props = p;
    return <input aria-label="Pide un entreno" />;
  },
}));

afterEach(cleanup);

const DATOS: SugerenciasDelGrupo = {
  porDisciplina: [],
  semana: { fase: "Base", weekInBlock: 1, loadWeeksInBlock: 3, weeksInBlock: 4, deload: false, diaNombre: "martes" },
  niveles: { natacion: 7, carrera: 6, ciclismo: 6 },
  copiables: {},
  pedidosDelDia: [{ disciplina: "natacion", texto: "natación continuo Z2 1h30" }],
  menu: { natacion: [{ zona: "Z2", tipos: [{ objetivo: "desarrollo_generico", nombre: "Desarrollo" }] }] },
  miembros: [
    { nombre: "Miguel", niveles: { natacion: 7 } },
    { nombre: "Javi", niveles: { natacion: 7 } },
    { nombre: "Ana", niveles: { natacion: 5 } },
    { nombre: "Eva", niveles: { carrera: 4 } },
  ],
};

const CELDA: CeldaDelHueco = {
  disciplina: "natacion",
  zona: "Z2",
  objetivo: "desarrollo_generico",
  niveles: [],
  peldanos: [
    { workout_id: 101, nivel: 10, variation_index: 1, texto: "10x200/10\" Z2", source: "coach_imported" },
    { workout_id: 103, nivel: 10, variation_index: 3, texto: "12x200/10\" Z2", source: "coach_imported" },
    { workout_id: 71, nivel: 7, variation_index: 1, texto: "7x200/10\" Z2", source: "coach_imported" },
    { workout_id: 73, nivel: 7, variation_index: 3, texto: "9x200/10\" Z2", source: "machine_generated" },
    { workout_id: 51, nivel: 5, variation_index: 1, texto: "5x200/15\" Z2", source: "coach_imported" },
  ],
  fichas: {},
};

const HUECO = { microcycleId: "11111111-1111-4111-8111-111111111111", dia: 2, fecha: "2026-10-20", etiquetaSemana: "Sem 1" };

describe("PanelHuecoDelGrupo — el mismo diálogo, con los niveles del grupo", () => {
  beforeEach(() => {
    vi.mocked(sugerenciasParaHuecoDelGrupoAction).mockResolvedValue({ ok: true, data: DATOS });
    vi.mocked(celdaParaElHueco).mockResolvedValue({ ok: true, data: CELDA });
    vi.mocked(ponerHuecoAction).mockResolvedValue({ ok: true, data: { id: "44444444-4444-4444-8444-444444444444" } });
  });

  it("se abre centrado, con las baldosas del deporte", async () => {
    render(<PanelHuecoDelGrupo hueco={HUECO} onClose={vi.fn()} grupoId="g" planId="p" />);
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText(/^Nueva sesión · /)).toBeTruthy();
    expect(within(within(dialogo).getByRole("group", { name: "Deporte" })).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Natación",
      "Bici",
      "Carrera",
      "Fuerza",
    ]);
  });

  it("el detalle: N10 y cada nivel del grupo con sus nombres («—» donde falta); «Poner» pone el de N10 y cierra", async () => {
    const onClose = vi.fn();
    render(<PanelHuecoDelGrupo hueco={HUECO} onClose={onClose} grupoId="g" planId="p" />);
    await screen.findByText("Sem 1 · Base · semana 1 de 3 de carga");
    // (el texto libre tiene también sus chips de disciplina: la baldosa es la del grupo «Deporte»)
    fireEvent.click(within(screen.getByRole("group", { name: "Deporte" })).getByRole("button", { name: "Natación" }));
    fireEvent.click(screen.getByRole("button", { name: "Z2" }));
    fireEvent.click(screen.getByRole("button", { name: "Desarrollo" }));

    const lista = await screen.findByRole("region", { name: "Peldaños N10" });
    fireEvent.click(within(lista).getAllByRole("button")[1]!);

    const filas = within(screen.getByRole("table", { name: "Niveles" })).getAllByRole("row");
    expect(filas.map((f) => within(f).getByRole("rowheader").textContent)).toEqual(["N10", "N7 · Javi, Miguel", "N5 · Ana"]);
    expect(filas.map((f) => within(f).getByRole("cell").textContent)).toEqual([
      "12x200/10\" Z2",
      "9x200/10\" Z2máquina",
      "—",
    ]);
    expect(screen.getByTestId("entreno-entero").textContent).toBe("103");

    fireEvent.click(within(screen.getByRole("region", { name: "Peldaño #3" })).getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(ponerHuecoAction).toHaveBeenCalledWith({
      grupoId: "g",
      planId: "p",
      microcycleId: HUECO.microcycleId,
      dia: 2,
      workoutId: 103,
    });
  });

  it("«Pide un entreno»: arriba, en N10 con los niveles del grupo, y su «Poner» pone el hueco", async () => {
    const onClose = vi.fn();
    render(<PanelHuecoDelGrupo hueco={HUECO} onClose={onClose} grupoId="g" planId="p" />);
    await screen.findByText("Sem 1 · Base · semana 1 de 3 de carga");
    expect(pide.props).toMatchObject({ disciplina: null, bloque: { semana: 1, semanas: 4, patron: "3+1" } });
    // H16: el día ya sabe qué pedir (la mini semana del bloque).
    expect(pide.props).toMatchObject({ textoInicial: "natación continuo Z2 1h30" });
    const paraQuien = pide.props!.paraQuien as (d: string) => unknown;
    expect(paraQuien("natacion")).toEqual({
      tipo: "grupo",
      niveles: [
        { nivel: 7, nombres: ["Javi", "Miguel"] },
        { nivel: 5, nombres: ["Ana"] },
      ],
    });
    const onPoner = pide.props!.onPoner as (e: Record<string, unknown>) => Promise<void>;
    // La duración que pidió viaja con el hueco (`duracion_pedida_s` → su `planned_duration_s` al «Aplicar»).
    await onPoner({ workout_id: 101, texto: "x", lineas: [], nivel: 10, duracion_s: 7200, origen: "tuyo" });
    expect(ponerHuecoAction).toHaveBeenLastCalledWith({
      grupoId: "g",
      planId: "p",
      microcycleId: HUECO.microcycleId,
      dia: 2,
      workoutId: 101,
      duracionPedidaS: 7200,
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
