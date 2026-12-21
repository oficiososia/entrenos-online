// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const anclar = vi.fn();
const dejar = vi.fn();
const mover = vi.fn();
vi.mock("@/app/(app)/temporada/ancla-actions", () => ({
  anclarTemporadaAction: (...a: unknown[]) => anclar(...a),
  dejarBloquesDondeEstanAction: (...a: unknown[]) => dejar(...a),
  moverBloquesAction: (...a: unknown[]) => mover(...a),
}));

import { planDeMover } from "@/lib/temporada/ancla";
import type { AnclaDeLaTemporada as Ancla } from "@/lib/temporada/ancla-queries";
import { AnclaDeLaTemporada } from "./ancla-de-la-temporada";

const vista = planDeMover({
  semanas: 2,
  bloques: [{ id: "B1", nombre: "Específico", inicio: "2026-12-28", fin: "2027-01-10" }],
  semanasDelPlan: [
    { id: "s1", bloqueId: "B1", lunes: "2026-12-28" },
    { id: "s2", bloqueId: "B1", lunes: "2027-01-04" },
  ],
  protegidas: new Set(),
  conSesiones: new Set(),
  plan: { inicio: "2026-11-30", fin: "2027-01-10" },
  hoy: "2026-12-20",
});

const base: Ancla = {
  planId: "p1",
  ancla: { carreraId: "c1", nombre: "Vitoria", fechaAnclada: "2027-01-10", fechaActual: "2027-01-24" },
  elegibles: [
    { carreraId: "c1", nombre: "Vitoria", fecha: "2027-01-24", prioridad: "A" },
    { carreraId: "c3", nombre: "Roth", fecha: "2027-07-04", prioridad: "A" },
  ],
  movida: { semanas: 2, vista, error: null },
  afinamientos: [{ carreraId: "c2", nombre: "Logroño", fecha: "2027-01-10", prioridad: "B", lunes: "2027-01-04" }],
};

describe("AnclaDeLaTemporada", () => {
  beforeEach(() => {
    for (const f of [anclar, dejar, mover, refresh]) f.mockReset();
  });

  it("propone mover con vista previa, y «Mover» mueve las semanas vistas", async () => {
    mover.mockResolvedValue({ ok: true, data: {} });
    render(<AnclaDeLaTemporada ancla={base} ruta="/temporada/atleta/a1" />);
    expect(screen.getByRole("status").textContent).toMatch(/La carrera A se movió 2 semanas más tarde/);
    fireEvent.click(screen.getByRole("button", { name: "Mover los bloques 2 semanas" }));
    expect(await screen.findByText(/Vitoria pasa del 10 ene al 24 ene/)).toBeTruthy();
    expect(screen.getByText("Específico")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(mover).toHaveBeenCalledWith("p1", 2));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("«Dejarlos donde están» re-ancla sin mover", async () => {
    dejar.mockResolvedValue({ ok: true, data: { fecha: "2027-01-24" } });
    render(<AnclaDeLaTemporada ancla={base} ruta="/temporada/atleta/a1" />);
    fireEvent.click(screen.getByRole("button", { name: "Dejarlos donde están" }));
    await waitFor(() => expect(dejar).toHaveBeenCalledWith("p1"));
    expect(mover).not.toHaveBeenCalled();
  });

  it("con un choque, «Mover» no se puede pulsar", async () => {
    const conChoque = { ...base, movida: { semanas: 2, vista: { ...vista, choques: ["«A» y «B» se pisarían."], puedeMover: false }, error: null } };
    render(<AnclaDeLaTemporada ancla={conChoque} ruta="/temporada/atleta/a1" />);
    fireEvent.click(screen.getByRole("button", { name: "Mover los bloques 2 semanas" }));
    expect(await screen.findByText("«A» y «B» se pisarían.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mover" }).hasAttribute("disabled")).toBe(true);
  });

  it("la B lleva su aviso de afinamiento a su semana; sin movimiento no hay propuesta", () => {
    render(<AnclaDeLaTemporada ancla={{ ...base, movida: null }} ruta="/temporada/atleta/a1" />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("link", { name: "Añadir afinamiento" }).getAttribute("href")).toBe("/temporada/atleta/a1?plan=p1&semana=2027-01-04");
    expect(screen.getByRole("button", { name: /Carrera A:/ }).textContent).toMatch(/Vitoria · 24 ene/);
  });

  it("«Carrera A» cambia el ancla a otra A", async () => {
    anclar.mockResolvedValue({ ok: true, data: { carreraId: "c3", fecha: "2027-07-04" } });
    render(<AnclaDeLaTemporada ancla={{ ...base, movida: null }} ruta="/temporada/atleta/a1" />);
    fireEvent.click(screen.getByRole("button", { name: /Carrera A:/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Roth/ }));
    await waitFor(() => expect(anclar).toHaveBeenCalledWith("p1", "c3"));
  });

  it("sin ancla pero con una A por delante no dice «sin elegir»: invita a anclar (no contradice la A del mapa)", () => {
    render(<AnclaDeLaTemporada ancla={{ ...base, ancla: null, movida: null }} ruta="/temporada/atleta/a1" />);
    const boton = screen.getByRole("button", { name: /Anclar bloques a la carrera A/ });
    expect(boton.textContent).not.toMatch(/sin elegir/);
  });

  it("sin ninguna A por delante lo dice", () => {
    render(<AnclaDeLaTemporada ancla={{ ...base, ancla: null, movida: null, elegibles: [] }} ruta="/temporada/atleta/a1" />);
    expect(screen.getByRole("button", { name: /Sin carrera A por delante/ })).toBeTruthy();
  });
});
