// @vitest-environment jsdom

/** Varios entrenos pegados: se marca lo que se guarda y viaja con su destino y sus piezas. */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const planearVariosEntrenos = vi.fn();
vi.mock("@/app/(app)/library/ventana-entreno-actions", () => ({
  planearVariosEntrenos: (...a: unknown[]) => planearVariosEntrenos(...a),
}));
const escribirVariosEntrenos = vi.fn();
vi.mock("@/app/(app)/library/escribir-entreno-actions", () => ({
  escribirVariosEntrenos: (...a: unknown[]) => escribirVariosEntrenos(...a),
  deshacerEscribirVarios: vi.fn(),
}));
const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { VariosEntrenos } from "./varios-entrenos";

const e = (indice: number, que: string, destino: number | "nuevo" | null, extra = {}) => ({
  indice,
  titulo: `10N.${indice + 1}-Z6.D.A`,
  texto: `texto ${indice}`,
  disciplina: "ciclismo",
  zona: "Z6",
  objetivo: "desarrollo_activar",
  nivel: 10,
  peldano: null,
  principal: `${indice + 4}x1’ PZ6`,
  calentamiento: [] as string[],
  vuelta: [] as string[],
  falta: [] as string[],
  plan: { que, motivo: `motivo ${indice}`, destino },
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  planearVariosEntrenos.mockResolvedValue({
    ok: true,
    data: [
      e(0, "nuevo", "nuevo", { calentamiento: ["15’ Z1"] }),
      e(1, "sustituye", 3),
      e(2, "duplicado", null),
      e(3, "por_revisar", null),
    ],
  });
  escribirVariosEntrenos.mockResolvedValue({ ok: true, data: { escritos: [{}, {}], deshacer: { pasos: [] } } });
});

describe("VariosEntrenos", () => {
  it("marca lo nuevo y lo que sustituye; guarda con su destino y sus piezas", async () => {
    const onGuardado = vi.fn();
    render(
      <VariosEntrenos texto="x" disciplina={null} onAbrirUno={vi.fn()} onGuardado={onGuardado} onLlevarAlImportador={vi.fn()} />,
    );
    const guardar = await screen.findByRole("button", { name: "Guardar 2" });
    expect((screen.getByLabelText("Guardar el 3.º") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("Por revisar")).toBeTruthy();
    fireEvent.click(guardar);
    await waitFor(() => expect(onGuardado).toHaveBeenCalled());
    const lote = escribirVariosEntrenos.mock.calls[0]![0] as Array<Record<string, unknown>>;
    expect(lote).toHaveLength(2);
    expect(lote[0]).toMatchObject({ destino: "nuevo", origen: "pegado", piezas: { calentamiento: ["15’ Z1"] }, level_n: 10 });
    expect(lote[1]).toMatchObject({ destino: 3 });
  });

  it("desmarcar uno lo deja fuera; «Abrir» lo lleva solo a la ventana", async () => {
    const onAbrirUno = vi.fn();
    render(
      <VariosEntrenos texto="x" disciplina={null} onAbrirUno={onAbrirUno} onGuardado={vi.fn()} onLlevarAlImportador={vi.fn()} />,
    );
    fireEvent.click(await screen.findByLabelText("Guardar el 2.º"));
    expect(screen.getByRole("button", { name: "Guardar 1" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Abrir" })[3]!);
    expect(onAbrirUno).toHaveBeenCalledWith("texto 3");
  });
});
