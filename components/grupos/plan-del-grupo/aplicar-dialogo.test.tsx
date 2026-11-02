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

/**
 * Tiempo propio de las pruebas que en la suite ENTERA (165 ficheros en paralelo)
 * han pasado de los 5 s por defecto (5-8 s medidos el 2-nov-2026): solas tardan
 * 0,2-0,5 s. No es su render: es el arranque en frío del diálogo (la primera
 * del fichero carga Base UI, el lector de entrenos y las tarjetas) con los
 * hilos saturados. Solo estas; la configuración no se toca.
 */
const LENTO_EN_LA_SUITE = 15_000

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
  }, LENTO_EN_LA_SUITE);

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
    expect(document.querySelector("[data-por-lesion-por-decidir]")!.textContent).toBe("1 sin decidir");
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
    const bici = within(fila).getByRole("button", { name: /tu sesión en bici/i });
    const recortada = within(fila).getByRole("button", { name: /tu carrera recortada/i });
    // Cada opción es un entreno, con su deporte; la recortada enseña tachado lo que quita a la del grupo.
    expect(bici.getAttribute("data-deporte")).toBe("ciclismo");
    expect(recortada.getAttribute("data-deporte")).toBe("carrera");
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

describe("vista previa · se lee de un vistazo", () => {
  it("la recortada es un entreno con lo que quita a la del grupo tachado; el porqué, en marcas cortas", () => {
    const GRUPO = "Carrera\n16'Z1\n8x1'Z5/1'Z1\n10'Z1";
    const RECORTE = "Carrera\n16'Z1\n10'Z1";
    const accion: AccionVista = {
      ...porLesion("h1", {
        accion: "elegir",
        decision: null,
        porque:
          "por lesión: rodilla derecha · vuelta progresiva · series de carrera (leída como series) → tu sesión en bici o tu carrera recortada · sin lo que pasa de Z2 (mantener la forma, sin plan de gestión, bloque base)",
        alternativas: [
          { id: "recortar", texto: "tu carrera recortada · sin lo que pasa de Z2", titulo: RECORTE },
          { id: "quitar", texto: "se quita", titulo: null },
        ],
        noCaben: [],
      }),
      delGrupo: GRUPO,
    };
    render(<VistaPreviaContenido data={vista([accion])} decisiones={{}} onDecidir={vi.fn()} onDecidirTodos={vi.fn()} />);
    const recortada = screen.getByRole("button", { name: /tu carrera recortada/i });
    expect(within(recortada).getByTestId("filas-que-salen").textContent).toContain("8 ×");
    const marcas = [...document.querySelectorAll("[data-marca-del-porque]")].map((x) => x.textContent);
    expect(marcas).toEqual(["rodilla derecha", "vuelta progresiva", "≤Z2"]);
    // La frase entera no se pinta: queda para el lector de pantalla y el título.
    expect(screen.getByText(/mantener la forma/).className).toContain("sr-only");
  });

  it("el resumen, en contadores (la frase, en su título)", () => {
    const data = vista([porLesion("h1")]);
    data.resumen = { ...data.resumen, atletas: 4, cambian: 8, movidos: 2, tuyos: 1, pasados: 10, porLesionPorDecidir: 2 };
    render(<VistaPreviaContenido data={data} decisiones={{}} onDecidir={vi.fn()} onDecidirTodos={vi.fn()} />);
    const resumen = document.querySelector("[data-resumen-aplicar]") as HTMLElement;
    // La frase entera, al tocar los contadores (el iPad no tiene hover).
    expect(screen.queryByText(data.resumen.frase)?.className ?? "").toContain("sr-only");
    fireEvent.click(resumen);
    expect(screen.getByText(data.resumen.frase).tagName).toBe("P");
    expect(resumen.textContent).toContain("1 de 4 atletas");
    expect(resumen.textContent).toContain("8 cambian");
    expect(resumen.textContent).toContain("2 de día");
    expect(resumen.textContent).toContain("10 no se tocan");
  });
});

describe("vista previa · validador (2-nov-2026)", () => {
  it("el porqué entero y las notas enteras de cada opción, al TOCAR sus marcas (el iPad no tiene hover)", () => {
    const accion = porLesion("h1", {
      accion: "elegir",
      decision: null,
      alternativas: [
        { id: "recortar", texto: "tu carrera recortada · sin lo que pasa de Z2 · 32′ en Z1", titulo: "Carrera\n16'Z1\n10'Z1" },
        { id: "quitar", texto: "se quita", titulo: null },
      ],
      noCaben: [],
    });
    render(<VistaPreviaContenido data={vista([accion])} decisiones={{}} onDecidir={vi.fn()} onDecidirTodos={vi.fn()} />);
    const nota = document.querySelector("[data-nota-de-la-opcion]")!;
    expect(nota.textContent).toBe("Tu carrera recortada");
    fireEvent.click(document.querySelector("[data-marca-del-porque]")!.closest("button")!);
    expect(screen.getByText(/series de carrera → series de bici/).tagName).toBe("P");
    expect(document.querySelector("[data-nota-de-la-opcion]")!.textContent).toBe("Tu carrera recortada · sin lo que pasa de Z2 · 32′ en Z1");
  });

  it("un cambio en el mismo deporte que no se lee por bloques: lo de antes sigue a la vista, tachado, junto a lo nuevo", () => {
    const accion: AccionVista = {
      tipo: "reemplazar",
      huecoId: "h9",
      fechaDelGrupo: "2026-10-27",
      fecha: "2026-10-27",
      titulo: "Carrera\nfartlek libre a sensaciones",
      antes: "Carrera\n45'Z1",
      aviso: null,
      movido: false,
      porque: null,
    };
    render(<VistaPreviaContenido data={vista([accion])} decisiones={{}} onDecidir={vi.fn()} onDecidirTodos={vi.fn()} />);
    expect(screen.getByText(/fartlek libre a sensaciones/)).toBeTruthy();
    const antes = [...document.querySelectorAll("[data-tarjeta-de-entreno]")].find((t) => t.textContent?.includes("45′"));
    expect(antes).toBeTruthy();
    expect(antes!.className).toContain("line-through");
  });
});
