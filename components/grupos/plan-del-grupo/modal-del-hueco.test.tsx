// @vitest-environment jsdom

/**
 * El modal del hueco: lo que le toca a cada nivel sale en la tabla y cambia EN
 * VIVO con el borrador (duración, peldaño, texto libre), y «Guardar» manda
 * SOLO lo que cambió.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import type { HuecoVista } from "@/lib/grupos/plan-del-grupo-queries";
import type { DatosDeNiveles } from "@/lib/grupos/reparto-del-hueco";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const acciones = vi.hoisted(() => ({ niveles: vi.fn(), cambiar: vi.fn(), quitar: vi.fn() }));
vi.mock("@/app/(app)/athletes/grupos/plan-del-grupo-actions", () => ({
  nivelesDelHuecoAction: acciones.niveles,
  cambiarHuecoAction: acciones.cambiar,
  quitarHuecoAction: acciones.quitar,
}));
vi.mock("@/components/periodization/entreno-entero", () => ({ EntrenoEntero: () => <div data-testid="entreno-entero" /> }));

const { ModalDelHueco } = await import("./modal-del-hueco");

const FAM = "fam-1";
function rung(workoutId: number, n: number, vi: number): CatalogBlockRow {
  return { workoutId, disciplineId: 3, zoneId: 50, zoneCode: "Z5", objectiveId: 1, levelId: 100 + n, estimatedTss: 50, variationIndex: vi, familyId: FAM };
}
const INDICE = [...[1, 2, 3].map((v) => rung(500 + v, 5, v)), ...[1, 2, 3].map((v) => rung(800 + v, 8, v))];
const DATOS: DatosDeNiveles = {
  indice: INDICE,
  niveles: Array.from({ length: 10 }, (_, i) => [i + 1, 101 + i] as [number, number]),
  fichas: Object.fromEntries(INDICE.map((r) => [r.workoutId, { titulo: `w${r.workoutId}`, duracionS: 3000, metros: null }])),
  miembros: [
    { athleteId: "ana", nombre: "Ana", niveles: { carrera: 8 } },
    { athleteId: "luis", nombre: "Luis", niveles: { carrera: 5 } },
  ],
};

const HUECO: HuecoVista = {
  id: "h1",
  microcycleId: "s1",
  weekStart: "2026-11-02",
  dia: 2,
  orden: 0,
  hora: null,
  disciplina: "carrera",
  zona: "Z5",
  familyId: FAM,
  peldano: 2,
  workoutId: 502,
  nivelRef: 5,
  titulo: null,
  fijado: false,
  notas: null,
  revision: 1,
  borrado: false,
  carreraId: null,
  tituloVisible: "w502",
  escalera: "Series Z5",
  textoEscalera: "peldaño 2/3 · N5",
  duracionS: 3000,
  metros: null,
};

async function abrir() {
  acciones.niveles.mockResolvedValue({ ok: true, data: DATOS });
  render(<ModalDelHueco grupoId="g" hueco={HUECO} semanas={[{ id: "s1", weekStart: "2026-11-02" }]} carreras={[]} verComo={null} onCerrar={() => {}} />);
  return screen.findByTestId("niveles-del-hueco");
}

function sesiones(tabla: HTMLElement): string[] {
  return within(tabla)
    .getAllByRole("row")
    .slice(1)
    .map((r) => r.querySelectorAll("td")[2]!.querySelector("span")!.textContent ?? "");
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ModalDelHueco", () => {
  it("cada atleta, el mismo peldaño en su nivel; otro peldaño lo cambia en vivo", async () => {
    const tabla = await abrir();
    expect(sesiones(tabla)).toEqual(["w802", "w502"]);
    fireEvent.click(screen.getByRole("radio", { name: /Peldaño 3/ }));
    expect(sesiones(screen.getByTestId("niveles-del-hueco"))).toEqual(["w803", "w503"]);
  });

  it("la duración escrita le llega a todos, en vivo", async () => {
    const tabla = await abrir();
    fireEvent.change(screen.getByLabelText("Duración planificada"), { target: { value: "1:15:00" } });
    expect(within(tabla).getAllByText("1:15:00")).toHaveLength(2);
  });

  it("editar el texto lo deja libre: el mismo para todos", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Estructura"), { target: { value: "Test en pista" } });
    expect(sesiones(screen.getByTestId("niveles-del-hueco"))).toEqual(["Test en pista", "Test en pista"]);
  });

  it("«Guardar» manda solo lo que cambió", async () => {
    acciones.cambiar.mockResolvedValue({ ok: true, data: null });
    await abrir();
    fireEvent.click(screen.getByRole("radio", { name: /Peldaño 3/ }));
    fireEvent.change(screen.getByLabelText("Notas"), { target: { value: "ojo" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(acciones.cambiar).toHaveBeenCalledWith("g", "h1", { workoutId: 503, notas: "ojo" });
  });

  it("lo de UN nivel: tocar su fila, otro peldaño de SU escalera solo para él; se guarda con el hueco", async () => {
    acciones.cambiar.mockResolvedValue({ ok: true, data: null });
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: /Editar N8/ }));
    const editor = screen.getByTestId("editor-del-nivel");
    fireEvent.click(within(editor).getByRole("radio", { name: /N8 peldaño 1/ }));
    fireEvent.change(within(editor).getByLabelText("Duración de N8"), { target: { value: "0:40:00" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Hecho" }));
    const tabla = screen.getByTestId("niveles-del-hueco");
    expect(sesiones(tabla)).toEqual(["w801", "w502"]);
    expect(within(tabla).getByText("0:40:00")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(acciones.cambiar).toHaveBeenCalledWith("g", "h1", { ajustesPorNivel: { "8": { workoutId: 801, duracionS: 2400 } } });
  });

  it("«Como el grupo» quita lo de ese nivel", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: /Editar N8/ }));
    fireEvent.click(within(screen.getByTestId("editor-del-nivel")).getByRole("radio", { name: /N8 peldaño 3/ }));
    fireEvent.click(screen.getByRole("button", { name: "Como el grupo" }));
    fireEvent.click(screen.getByRole("button", { name: "Hecho" }));
    expect(sesiones(screen.getByTestId("niveles-del-hueco"))).toEqual(["w802", "w502"]);
  });
});
