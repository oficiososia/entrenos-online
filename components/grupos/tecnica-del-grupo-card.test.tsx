// @vitest-environment jsdom

/**
 * «Técnica de natación» del grupo por mesociclo: el selector («Temporada» +
 * un chip por mesociclo con su marca), el mesociclo que hereda enseña la del
 * grupo, guardar en él va a SU acción (no a la del grupo), y con la suya
 * «Usar la de la temporada» la quita. La piscina, solo en «Temporada».
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { MesocicloDelGrupo } from "@/lib/grupos/por-mesociclo";

const h = vi.hoisted(() => ({
  grupo: vi.fn(async () => ({ ok: true as const, tecnica: null })),
  piscinaGrupo: vi.fn(async (_id: string, p: 25 | 50 | null) => ({ ok: true as const, piscina: p })),
  meso: vi.fn(async (_d: unknown, e: { carencias: string[] }) => ({ ok: true as const, tecnica: { carencias: e.carencias, nota: null } })),
  usar: vi.fn(async () => ({ ok: true as const })),
}));
vi.mock("@/app/(app)/athletes/[id]/tecnica-natacion-actions", () => ({
  guardarTecnicaDelAtletaAction: vi.fn(),
  guardarPiscinaDelAtletaAction: vi.fn(),
}));
vi.mock("@/app/(app)/athletes/grupos-actions", () => ({
  guardarTecnicaDelGrupoAction: h.grupo,
  guardarPiscinaDelGrupoAction: h.piscinaGrupo,
  guardarTecnicaDelMesocicloAction: h.meso,
  usarLaTecnicaDeLaTemporadaAction: h.usar,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { TecnicaDelGrupoCard } = await import("@/components/grupos/tecnica-del-grupo-card");

const meso = (over: Partial<MesocicloDelGrupo>): MesocicloDelGrupo => ({
  id: "m1",
  orden: 0,
  nombre: null,
  inicio: "2026-10-05",
  fin: "2026-11-01",
  tecnica: null,
  ...over,
});
const MESOS = [meso({ id: "m1" }), meso({ id: "m2", orden: 1, inicio: "2026-11-02", fin: "2026-11-29", tecnica: { valor: null } })];
const boton = (n: string) => screen.getByRole("button", { name: n });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function pinta() {
  render(
    <TecnicaDelGrupoCard
      grupoId="g1"
      planId="plan-g"
      inicial={{ carencias: ["patada"], nota: null }}
      piscina={{ inicial: 25 }}
      mesociclos={MESOS}
    />,
  );
}

describe("TecnicaDelGrupoCard", () => {
  it("«Temporada» por defecto, con la del grupo y la piscina; la marca en el mesociclo con la suya", () => {
    pinta();
    expect(boton("Temporada").getAttribute("aria-pressed")).toBe("true");
    expect(boton("Patada").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("group", { name: "Piscina" })).toBeTruthy();
    expect(boton("Bloque 2, 2 nov – 29 nov, propia").querySelector("[data-propia]")).not.toBeNull();
    expect(boton("Bloque 1, 5 oct – 1 nov").querySelector("[data-propia]")).toBeNull();
  });

  it("un mesociclo que hereda enseña la del grupo; guardar va a SU acción y queda marcado", async () => {
    pinta();
    fireEvent.click(boton("Bloque 1, 5 oct – 1 nov"));
    expect(boton("Patada").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("group", { name: "Piscina" })).toBeNull();
    fireEvent.click(boton("Respiración"));
    await waitFor(() => expect(h.meso).toHaveBeenCalledTimes(1));
    expect(h.meso).toHaveBeenCalledWith(
      { grupoId: "g1", planId: "plan-g", mesocicloId: "m1" },
      { carencias: expect.arrayContaining(["patada", "respiracion"]), nota: "" },
    );
    expect(h.grupo).not.toHaveBeenCalled();
    await waitFor(() => expect(boton("Bloque 1, 5 oct – 1 nov, propia")).toBeTruthy());
  });

  it("cambiar de chip con la nota a medias la guarda en el mesociclo que se deja", async () => {
    pinta();
    fireEvent.click(boton("Bloque 1, 5 oct – 1 nov"));
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "bilateral" } });
    fireEvent.click(boton("Temporada"));
    await waitFor(() =>
      expect(h.meso).toHaveBeenCalledWith(
        { grupoId: "g1", planId: "plan-g", mesocicloId: "m1" },
        { carencias: ["patada"], nota: "bilateral" },
      ),
    );
    expect(h.grupo).not.toHaveBeenCalled();
  });

  it("propia vacía: nada marcado; «Usar la de la temporada» vuelve a la del grupo", async () => {
    pinta();
    fireEvent.click(boton("Bloque 2, 2 nov – 29 nov, propia"));
    expect(boton("Patada").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(boton("Usar la de la temporada"));
    await waitFor(() => expect(boton("Patada").getAttribute("aria-pressed")).toBe("true"));
    expect(h.usar).toHaveBeenCalledWith({ grupoId: "g1", planId: "plan-g", mesocicloId: "m2" });
    expect(screen.queryByRole("button", { name: "Usar la de la temporada" })).toBeNull();
  });

  it("sin plan: sin selector, solo la del grupo", () => {
    render(<TecnicaDelGrupoCard grupoId="g1" planId={null} inicial={null} mesociclos={MESOS} />);
    expect(screen.queryByRole("button", { name: "Temporada" })).toBeNull();
  });
});
