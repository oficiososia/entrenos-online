// @vitest-environment jsdom

/**
 * «Semana tipo» del grupo (pestaña Grupo): marcar la larga (hasta dos) y la calidad
 * (hasta el máximo), la diana de 44 px, la propuesta del entrenador cuando el
 * plan no tiene la suya (se guarda al primer toque), y los estados sin plan y
 * de error de lectura, que se dicen. (Por bloque ya no: es su mini semana,
 * components/periodization/mapa-temporada/mini-semana-del-bloque.tsx.)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { SemanaTipoDelGrupoLeida } from "@/lib/grupos/semana-tipo-del-grupo-queries";
import type { DayPreferenceItem } from "@/lib/periodization/day-preferences";

const cambiar = vi.fn();
vi.mock("@/app/(app)/athletes/grupos/semana-tipo-actions", () => ({
  cambiarDiaDeLaSemanaTipoAction: (...a: unknown[]) => cambiar(...a),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { SemanaTipoCard } = await import("@/components/grupos/semana-tipo-card");

const ok = (prefs: DayPreferenceItem[], propuesta = false): SemanaTipoDelGrupoLeida => ({
  estado: "ok",
  planId: "plan-g",
  prefs,
  propuesta,
  propuestaNoLeida: false,
});
const boton = (nombre: string) => screen.getByRole("button", { name: nombre });

beforeEach(() => {
  cambiar.mockReset();
  // La base devuelve lo que pidió la tarjeta (el estado optimista).
  cambiar.mockImplementation(async () => ({ ok: true, prefs: ultimoEstado }));
});
afterEach(() => cleanup());
let ultimoEstado: DayPreferenceItem[] = [];

describe("SemanaTipoCard", () => {
  it("tres deportes × larga y calidad × L-D, con diana de 44 px", () => {
    render(<SemanaTipoCard grupoId="g1" leida={ok([])} />);
    const chips = screen.getAllByRole("button");
    expect(chips).toHaveLength(42);
    for (const c of chips) expect(c.className).toContain("size-11");
    expect(boton("Larga de Ciclismo, domingo").textContent).toBe("D");
  });

  it("marcar la larga: otro día AÑADE una segunda; con dos, lleno", async () => {
    ultimoEstado = [
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
    ];
    render(<SemanaTipoCard grupoId="g1" leida={ok([{ disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 }])} />);
    fireEvent.click(boton("Larga de Ciclismo, domingo"));
    await waitFor(() => expect(boton("Larga de Ciclismo, domingo").getAttribute("aria-pressed")).toBe("true"));
    expect(boton("Larga de Ciclismo, sábado").getAttribute("aria-pressed")).toBe("true");
    expect((boton("Larga de Ciclismo, lunes") as HTMLButtonElement).disabled).toBe(true);
    expect((boton("Larga de Carrera, lunes") as HTMLButtonElement).disabled).toBe(false);
    expect(cambiar).toHaveBeenCalledWith({
      grupoId: "g1",
      planId: "plan-g",
      disciplina: "ciclismo",
      tipo: "larga",
      dia: 7,
      activar: true,
      propuesta: null,
    });
  });

  it("marcar calidad y el máximo: lleno, los demás días de ese deporte no se pueden marcar", async () => {
    const dos: DayPreferenceItem[] = [
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 },
    ];
    ultimoEstado = [...dos, { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 6 }];
    render(<SemanaTipoCard grupoId="g1" leida={ok(dos)} />);
    expect((boton("Calidad de Carrera, lunes") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(boton("Calidad de Carrera, sábado"));
    await waitFor(() => expect(boton("Calidad de Carrera, sábado").getAttribute("aria-pressed")).toBe("true"));
    expect((boton("Calidad de Carrera, lunes") as HTMLButtonElement).disabled).toBe(true);
    // Quitar uno marcado sigue pudiéndose; y la natación no se ve afectada.
    expect((boton("Calidad de Carrera, martes") as HTMLButtonElement).disabled).toBe(false);
    expect((boton("Calidad de Natación, lunes") as HTMLButtonElement).disabled).toBe(false);
  });

  it("sin semana tipo propia: la del entrenador como propuesta; el primer toque la guarda", async () => {
    const propuesta: DayPreferenceItem[] = [{ disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 }];
    ultimoEstado = [{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 }, ...propuesta];
    render(<SemanaTipoCard grupoId="g1" leida={ok(propuesta, true)} />);
    expect(screen.getByText("Propuesta")).toBeTruthy();
    expect(boton("Larga de Ciclismo, domingo").getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(boton("Calidad de Carrera, martes"));
    await waitFor(() => expect(screen.queryByText("Propuesta")).toBeNull());
    expect(cambiar.mock.calls[0]![0]).toMatchObject({ disciplina: "carrera", tipo: "calidad", dia: 2, propuesta });

    // Guardada: el siguiente gesto ya no lleva propuesta.
    fireEvent.click(boton("Calidad de Carrera, jueves"));
    await waitFor(() => expect(cambiar).toHaveBeenCalledTimes(2));
    expect(cambiar.mock.calls[1]![0]).toMatchObject({ propuesta: null });
  });

  it("si falla, se revierte y se dice", async () => {
    cambiar.mockImplementation(async () => ({ ok: false, error: "Falta aplicar un cambio" }));
    render(<SemanaTipoCard grupoId="g1" leida={ok([])} />);
    fireEvent.click(boton("Larga de Natación, sábado"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Falta aplicar un cambio"));
    expect(boton("Larga de Natación, sábado").getAttribute("aria-pressed")).toBe("false");
  });

  it("sin plan del grupo: lo dice y no hay nada que guardar", () => {
    render(<SemanaTipoCard grupoId="g1" leida={{ estado: "sin_plan" }} />);
    expect(screen.getByRole("status").textContent).toContain("El grupo aún no tiene plan");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("un fallo de lectura se dice, nunca se pinta como vacío", () => {
    render(<SemanaTipoCard grupoId="g1" leida={{ estado: "error", mensaje: "boom" }} />);
    expect(screen.getByRole("alert").textContent).toContain("No se pudo leer la semana tipo");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
