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
    porque: "por lesión: rodilla derecha · aguda · series de carrera → series de bici en la misma zona (mantener la forma, bloque específico)",
    delGrupo: "6x1000 Z4",
    porLesion: {
      porque: "por lesión: rodilla derecha · aguda · series de carrera → series de bici en la misma zona (mantener la forma, bloque específico)",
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
    expect(decidir).toHaveBeenLastCalledWith(["ana:h1"], { tipo: "sin_adaptar" });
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

describe("vista previa · su sesión de texto (elegir)", () => {
  const BICI = "Ciclismo\n12' Z1\n4x30\" Progresivos\n2x(3x15\"Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";
  const RECORTADA = "Carrera\n12' Z1\n4x30\" Progresivos\n10' suaves";
  const elegir = (over: Partial<NonNullable<AccionVista["porLesion"]>> = {}) =>
    porLesion("h1", {
      accion: "elegir",
      propuesta: "Elige una",
      decision: null,
      sinPlan: true,
      seEscribe: null,
      alternativas: [
        { id: "trasladar", texto: "tu sesión en bici · los metros a su ritmo", titulo: BICI },
        { id: "recortar", texto: "tu carrera recortada · sin lo que pasa de Z2", titulo: RECORTADA },
        { id: "quitar", texto: "se quita", titulo: null },
      ],
      noCaben: [],
      ...over,
    });

  it("enseña las dos opciones sin ninguna marcada; elegir una es la decisión; no hay «Aceptar» ni «Aceptar todas»", () => {
    const decidir = vi.fn();
    render(<VistaPreviaContenido data={vista([elegir(), porLesion("h2"), porLesion("h3")])} decisiones={{}} onDecidir={vi.fn()} onDecidirTodos={vi.fn()} onDecidirPorLesion={decidir} />);
    const fila = document.querySelector("[data-opciones-de-su-sesion]")!.closest("[data-por-lesion]") as HTMLElement;
    const bici = within(fila).getByRole("button", { name: /tu sesión en bici/ });
    const recortada = within(fila).getByRole("button", { name: /tu carrera recortada/ });
    expect(bici.getAttribute("aria-pressed")).toBe("false");
    expect(recortada.getAttribute("aria-pressed")).toBe("false");
    expect(within(fila).queryByRole("button", { name: "Aceptar" })).toBeNull();
    expect(within(fila).queryByRole("button", { name: "Cambiar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Aceptar todas las de Ana" }));
    expect(decidir).toHaveBeenLastCalledWith(["ana:h2", "ana:h3"], { tipo: "aceptar" });
    fireEvent.click(bici);
    expect(decidir).toHaveBeenLastCalledWith(["ana:h1"], { tipo: "alternativa", id: "trasladar" });
    fireEvent.click(recortada);
    expect(decidir).toHaveBeenLastCalledWith(["ana:h1"], { tipo: "alternativa", id: "recortar" });
  });

  it("la que no cabe no sale, con su porqué", () => {
    render(
      <VistaPreviaContenido
        data={vista([elegir({ alternativas: [{ id: "trasladar", texto: "tu sesión en bici", titulo: BICI }], noCaben: [{ id: "recortar", texto: "tu carrera recortada", porque: "la etapa no permite carrera" }] })])}
        decisiones={{}}
        onDecidir={vi.fn()}
        onDecidirTodos={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /recortada/ })).toBeNull();
    expect(screen.getByText(/la etapa no permite carrera/)).toBeTruthy();
  });
});
