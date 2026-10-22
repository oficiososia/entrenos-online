// @vitest-environment jsdom

/**
 * La vista previa de «Aplicar» con una sesión «por lesión» (gestión de
 * lesiones L2): lo del grupo y lo adaptado lado a lado con su porqué, las
 * cuatro salidas (Aceptar · Cambiar · Quitar · Como el grupo), «Cambiar» con
 * las otras opciones de su celda, «Aceptar todas las de Ana» y el aviso de
 * lo que está por decidir.
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/athletes/grupos/plan-del-grupo-actions", () => ({
  aplicarPlanDelGrupoAction: vi.fn(),
  deshacerAplicacionAction: vi.fn(),
  previsualizarAplicacionAction: vi.fn(),
}));

import { VistaPreviaContenido } from "./aplicar-dialogo";
import type { AccionVista, VistaPrevia } from "@/lib/grupos/plan-del-grupo-escritura";
import type { ResumenDeAtleta } from "@/lib/grupos/aplicar-plan";

const RESUMEN: ResumenDeAtleta = {
  entran: 0,
  cambian: 0,
  quitan: 0,
  tuyos: 0,
  conflictos: 0,
  decididos: 0,
  movidos: 0,
  sinDia: 0,
  pasados: 0,
  fueraDeSuPlan: 0,
  semanasSuyas: 0,
  noVa: 0,
  porLesion: 2,
  porLesionPorDecidir: 0,
};

function porLesion(huecoId: string, over: Partial<NonNullable<AccionVista["porLesion"]>> = {}): AccionVista {
  return {
    tipo: "por_lesion",
    huecoId,
    fechaDelGrupo: "2026-10-27",
    fecha: "2026-10-27",
    titulo: "6x1000 Z4",
    antes: null,
    aviso: null,
    movido: false,
    porque: "por lesión: rodilla derecho · aguda · series de carrera → series de bici en la misma zona (mantener la forma, bloque específico)",
    delGrupo: "6x1000 Z4",
    porLesion: {
      porque: "por lesión: rodilla derecho · aguda · series de carrera → series de bici en la misma zona (mantener la forma, bloque específico)",
      accion: "sustituir",
      propuesta: "5x8' Z4 bici",
      sinPlan: false,
      procedencia: "RESPALDO",
      avisos: [],
      alternativas: [
        { id: "suave_bici", texto: "bici suave, el mismo tiempo", titulo: "Rodaje bici Z1" },
        { id: "quitar", texto: "se quita", titulo: null },
      ],
      decision: { tipo: "aceptar" },
      elegida: false,
      seEscribe: "5x8' Z4 bici",
      ...over,
    },
  };
}

function vista(acciones: AccionVista[]): VistaPrevia {
  return {
    plan: { id: "p", nombre: "Temporada" },
    resumen: {
      atletas: 1,
      atletasAfectados: 1,
      entran: 0,
      cambian: 0,
      quitan: 0,
      tuyos: 0,
      conflictos: 0,
      movidos: 0,
      sinDia: 0,
      pasados: 0,
      fueraDeSuPlan: 0,
      semanasSuyas: 0,
      noVa: 0,
      porLesion: 2,
      porLesionPorDecidir: 0,
      frase: "Afecta a 1 atleta de 1 · 2 adaptadas por lesión",
    },
    atletas: [{ athleteId: "ana", nombre: "Ana Ruiz", destino: "En su plan «Plan»", resumen: RESUMEN, escribe: true, acciones }],
  };
}

describe("vista previa · por lesión", () => {
  it("lo del grupo y lo adaptado lado a lado, con su porqué y las cuatro salidas", () => {
    const decidir = vi.fn();
    render(<VistaPreviaContenido data={vista([porLesion("h1")])} decisiones={{}} onDecidir={vi.fn()} onDecidirTodos={vi.fn()} onDecidirPorLesion={decidir} />);
    const fila = screen.getByText(/series de carrera → series de bici/).closest("[data-por-lesion]") as HTMLElement;
    expect(within(fila).getByText("6x1000 Z4")).toBeTruthy();
    expect(within(fila).getByText("5x8' Z4 bici")).toBeTruthy();
    expect(within(fila).getByRole("button", { name: "Aceptar" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(fila).getByRole("button", { name: "Quitar" }));
    expect(decidir).toHaveBeenLastCalledWith(["ana:h1"], { tipo: "quitar" });
    fireEvent.click(within(fila).getByRole("button", { name: "Como el grupo" }));
    expect(decidir).toHaveBeenLastCalledWith(["ana:h1"], { tipo: "como_el_grupo" });
    fireEvent.click(within(fila).getByRole("button", { name: "Cambiar" }));
    fireEvent.click(within(fila).getByRole("button", { name: /Rodaje bici Z1 · bici suave/ }));
    expect(decidir).toHaveBeenLastCalledWith(["ana:h1"], { tipo: "alternativa", id: "suave_bici" });
  });

  it("«Aceptar todas las de Ana» decide todas sus sesiones por lesión de una vez", () => {
    const decidir = vi.fn();
    render(
      <VistaPreviaContenido
        data={vista([porLesion("h1"), porLesion("h2", { decision: null, sinPlan: true })])}
        decisiones={{}}
        onDecidir={vi.fn()}
        onDecidirTodos={vi.fn()}
        onDecidirPorLesion={decidir}
      />,
    );
    expect(screen.getByText("1 por lesión sin decidir")).toBeTruthy();
    expect(screen.getByText("Por decidir")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aceptar todas las de Ana" }));
    expect(decidir).toHaveBeenCalledWith(["ana:h1", "ana:h2"], { tipo: "aceptar" });
  });

  it("sin propuesta (no hay entreno suyo): no ofrece «Aceptar», sí Quitar y Como el grupo", () => {
    render(
      <VistaPreviaContenido
        data={vista([porLesion("h1", { accion: "sin_propuesta", propuesta: "Bici · series Z4 · 60′", decision: null, alternativas: [] })])}
        decisiones={{}}
        onDecidir={vi.fn()}
        onDecidirTodos={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Aceptar" })).toBeNull();
    expect(screen.getByText("Bici · series Z4 · 60′")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Quitar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Como el grupo" })).toBeTruthy();
  });
});
