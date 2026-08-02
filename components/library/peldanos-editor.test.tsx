// @vitest-environment jsdom

/**
 * Tests de integración para PeldanosEditor — el panel que se abre al clicar
 * una celda del catálogo con varios peldaños. Cubre la feature nueva (tabla
 * 4 columnas: Semana 1 · Semana 2 · Semana 3 · FINAL, eje PELDAÑO-SEMANA de
 * doctrina-escalera.md §1) por encima del componente REAL — la lógica pura
 * de mapeo fila↔semana ya está cubierta exhaustivamente en
 * lib/library/week-steps.test.ts; aquí solo se comprueba que el componente
 * la usa bien: pinta lo que corresponde y guarda lo que corresponde.
 *
 * PeldanosEditor vive dentro de catalog-sheet.tsx (no en un fichero propio),
 * así que importar el componente carga el módulo entero — de ahí que se
 * mockeen TODAS las server actions que ese módulo importa a nivel superior
 * (catalog-cell-actions y catalog-ai-actions), no solo las que usa
 * PeldanosEditor. Mismo patrón que
 * components/periodization/clone-periodization-dialog.test.tsx (next/navigation
 * + sonner + server actions mockeados con vi.hoisted).
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));

const { setCatalogLadderMock, togglePeldanoLockMock } = vi.hoisted(() => ({
  setCatalogLadderMock: vi.fn(),
  togglePeldanoLockMock: vi.fn(),
}));
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  upsertCatalogCell: vi.fn(),
  upsertCatalogCellsBatch: vi.fn(),
  clearCatalogCell: vi.fn(),
  clearCatalogCellsBatch: vi.fn(),
  setCatalogLadder: (...args: unknown[]) => setCatalogLadderMock(...args),
  toggleLevelLock: vi.fn(),
  togglePeldanoLock: (...args: unknown[]) => togglePeldanoLockMock(...args),
}));

vi.mock("@/app/(app)/library/catalog-ai-actions", () => ({
  proposeCatalogColumn: vi.fn(),
  proposeCatalogLadder: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { PeldanosEditor } from "./catalog-sheet";
import { toast } from "sonner";
import type { RawPeldano } from "@/lib/library/week-steps";

afterEach(cleanup);

const COORD = { zone: "Z4" as const, objCode: "desarrollo_activar", level: 3 };

const BASE_PROPS = {
  coord: COORD,
  disc: "carrera" as const,
  initialText: "",
  blockId: 555,
  derivationState: "standalone" as const,
  onClose: vi.fn(),
  onSavedAdvance: vi.fn(),
  onFillDown: vi.fn(),
  onGenerateColumn: vi.fn(),
  onGenerateLadder: vi.fn(),
  onRefresh: vi.fn(),
};

/** 3 peldaños: el 1º con rampa completa, el 2º con rampa parcial, el 3º sin rampa. */
const PELDANOS: RawPeldano[] = [
  {
    id: 101,
    idx: 1,
    text: "8x200Z4 r=30\"",
    peldano_locked: false,
    week_steps: [
      { id: 1, week_in_meso: 1, description: "5x200Z4 r=45\"" },
      { id: 2, week_in_meso: 2, description: "6x200Z4 r=40\"" },
      { id: 3, week_in_meso: 3, description: "7x200Z4 r=35\"" },
    ],
  },
  {
    id: 102,
    idx: 2,
    text: "4x400Z4 r=1'",
    peldano_locked: false,
    week_steps: [{ id: 4, week_in_meso: 2, description: "3x400Z4 r=1'15\"" }],
  },
  {
    id: 103,
    idx: 3,
    text: "1600Z4",
    peldano_locked: false,
    week_steps: [],
  },
];

describe("PeldanosEditor — tabla 4 columnas (Semana 1-3 + FINAL)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("pinta las 4 columnas de cabecera y una fila por peldaño", () => {
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} />);

    expect(screen.getByText("S1")).toBeDefined();
    expect(screen.getByText("S2")).toBeDefined();
    expect(screen.getByText("S3")).toBeDefined();
    expect(screen.getByText("Final")).toBeDefined();

    // 3 peldaños -> 3 filas -> 3 inputs FINAL con aria-label "Peldaño N".
    expect((screen.getByLabelText("Peldaño 1") as HTMLTextAreaElement).value).toBe("8x200Z4 r=30\"");
    expect((screen.getByLabelText("Peldaño 2") as HTMLTextAreaElement).value).toBe("4x400Z4 r=1'");
    expect((screen.getByLabelText("Peldaño 3") as HTMLTextAreaElement).value).toBe("1600Z4");
  });

  it("una semana con fila en workout_week_steps se precarga en su columna", () => {
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} />);

    expect((screen.getByLabelText("Semana 1 · Peldaño 1") as HTMLTextAreaElement).value).toBe(
      "5x200Z4 r=45\"",
    );
    expect((screen.getByLabelText("Semana 2 · Peldaño 1") as HTMLTextAreaElement).value).toBe(
      "6x200Z4 r=40\"",
    );
    expect((screen.getByLabelText("Semana 3 · Peldaño 1") as HTMLTextAreaElement).value).toBe(
      "7x200Z4 r=35\"",
    );
  });

  it("vacío ≠ error: una semana sin fila se ve vacía, no rota ni con placeholder de error", () => {
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} />);

    // Peldaño 2 solo tiene semana 2 -> semana 1 y 3 vacías.
    expect((screen.getByLabelText("Semana 1 · Peldaño 2") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText("Semana 3 · Peldaño 2") as HTMLTextAreaElement).value).toBe("");
    // Peldaño 3 no tiene ninguna semana -> las 3 vacías.
    expect((screen.getByLabelText("Semana 1 · Peldaño 3") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText("Semana 2 · Peldaño 3") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText("Semana 3 · Peldaño 3") as HTMLTextAreaElement).value).toBe("");
  });

  it("editar una celda de semana y guardar envía las 3 semanas de ESE peldaño en el payload", async () => {
    setCatalogLadderMock.mockResolvedValue({ ok: true, data: { block_id: 555, count: 3 } });
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} />);

    // El peldaño 3 no tenía ninguna rampa: rellenamos su semana 1.
    fireEvent.change(screen.getByLabelText("Semana 1 · Peldaño 3"), {
      target: { value: "1200Z4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar peldaños" }));

    await waitFor(() => expect(setCatalogLadderMock).toHaveBeenCalledTimes(1));
    const payload = setCatalogLadderMock.mock.calls[0]![0];
    expect(payload.discipline_code).toBe("carrera");
    expect(payload.zone_code).toBe("Z4");
    expect(payload.level_n).toBe(3);

    const p3 = payload.peldanos.find((p: { peldano: number }) => p.peldano === 3);
    expect(p3.text).toBe("1600Z4"); // FINAL sin tocar
    expect(p3.weeks).toEqual([
      { week_in_meso: 1, text: "1200Z4" },
      { week_in_meso: 2, text: "" },
      { week_in_meso: 3, text: "" },
    ]);

    // El peldaño 1 no se tocó pero viaja con su rampa completa intacta.
    const p1 = payload.peldanos.find((p: { peldano: number }) => p.peldano === 1);
    expect(p1.weeks).toEqual([
      { week_in_meso: 1, text: "5x200Z4 r=45\"" },
      { week_in_meso: 2, text: "6x200Z4 r=40\"" },
      { week_in_meso: 3, text: "7x200Z4 r=35\"" },
    ]);

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    expect(BASE_PROPS.onClose).toHaveBeenCalled();
  });

  it("borrar el texto de una semana que SÍ tenía fila la envía vacía (instrucción de borrado)", async () => {
    setCatalogLadderMock.mockResolvedValue({ ok: true, data: { block_id: 555, count: 3 } });
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} />);

    fireEvent.change(screen.getByLabelText("Semana 2 · Peldaño 1"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar peldaños" }));

    await waitFor(() => expect(setCatalogLadderMock).toHaveBeenCalledTimes(1));
    const payload = setCatalogLadderMock.mock.calls[0]![0];
    const p1 = payload.peldanos.find((p: { peldano: number }) => p.peldano === 1);
    expect(p1.weeks).toEqual([
      { week_in_meso: 1, text: "5x200Z4 r=45\"" },
      { week_in_meso: 2, text: "" }, // borrado explícito, no "sin cambios"
      { week_in_meso: 3, text: "7x200Z4 r=35\"" },
    ]);
  });

  it("la columna FINAL se sigue editando y guardando igual que antes (sin cambiar su comportamiento)", async () => {
    setCatalogLadderMock.mockResolvedValue({ ok: true, data: { block_id: 555, count: 3 } });
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} />);

    fireEvent.change(screen.getByLabelText("Peldaño 3"), { target: { value: "1800Z4" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar peldaños" }));

    await waitFor(() => expect(setCatalogLadderMock).toHaveBeenCalledTimes(1));
    const payload = setCatalogLadderMock.mock.calls[0]![0];
    const p3 = payload.peldanos.find((p: { peldano: number }) => p.peldano === 3);
    expect(p3.text).toBe("1800Z4");
  });

  it("muestra un error y NO navega/cierra cuando la action falla", async () => {
    setCatalogLadderMock.mockResolvedValue({ ok: false, error: "No tienes permisos para editar el catálogo." });
    const onClose = vi.fn();
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Guardar peldaños" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No tienes permisos para editar el catálogo."),
    );
    expect(refreshMock).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("el candado por peldaño sigue llamando a togglePeldanoLock con el workout_id del peldaño (no roto por el rename a workoutId)", async () => {
    togglePeldanoLockMock.mockResolvedValue({ ok: true });
    render(
      <PeldanosEditor
        {...BASE_PROPS}
        initialPeldanos={PELDANOS}
        derivationState="auto"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Fijar peldaño 2" }));

    await waitFor(() => expect(togglePeldanoLockMock).toHaveBeenCalledWith({ workout_id: 102, locked: true }));
  });

  it("Añadir peldaño crea una fila nueva con las 4 columnas vacías y el siguiente número", () => {
    render(<PeldanosEditor {...BASE_PROPS} initialPeldanos={PELDANOS} />);

    fireEvent.click(screen.getByRole("button", { name: /Añadir peldaño/i }));

    expect((screen.getByLabelText("Peldaño 4") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText("Semana 1 · Peldaño 4") as HTMLTextAreaElement).value).toBe("");
  });
});
