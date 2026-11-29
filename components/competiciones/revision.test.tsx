// @vitest-environment jsdom

/**
 * LA REVISIÓN (QA 29-nov, guía de IRONMAN 70.3 Mallorca): la tabla de
 * secciones no da por visible lo que la guía no pinta por falta de datos;
 * «Cambios frente a v1» dice qué textos y qué cifras cambiaron (antes,
 * «ninguno» con otra prosa); y «Descartar» pide confirmación en el diálogo de
 * la app. Las server actions, de mentira (arrastran server-only).
 */
import * as React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const cambiarRespuestaAction = vi.fn();
const cambiarRespuestasAction = vi.fn();
vi.mock("@/app/(app)/competiciones/actions", () => ({
  cambiarRespuestaAction: (...a: unknown[]) => cambiarRespuestaAction(...a),
  cambiarRespuestasAction: (...a: unknown[]) => cambiarRespuestasAction(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import type { ComparacionConLaEntregada } from "@/lib/preparacion-carrera/motor/ciclo";

import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import { CATALOGO_DE_MUESTRA, carreraConGeles, ID_GEL, RESPUESTAS_CON_TOMAS } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";

import { cambiosDeLaCafeina, Descartar, Revision, textoDeLosProductos, textoFrenteALaEntregada, visibilidadEnLaTabla, type DatosDeLaRevision } from "./revision";

const comparacion = (o: Partial<ComparacionConLaEntregada> = {}): ComparacionConLaEntregada => ({ cifras: { clima: "tipico", carrera_cambio: false }, bloques: [], textos: [], ...o });

describe("la columna «Visible»: lo que la guía no pinta por falta de datos no se da por visible", () => {
  it("visible, oculta y sin datos", () => {
    expect(visibilidadEnLaTabla({ clave: "entorno", visible: true }, [])).toBe("visible");
    expect(visibilidadEnLaTabla({ clave: "entorno", visible: true }, ["entorno"])).toBe("sin_datos");
    expect(visibilidadEnLaTabla({ clave: "entorno", visible: false }, ["entorno"])).toBe("oculta");
    expect(visibilidadEnLaTabla({ clave: "prueba" }, ["entorno"])).toBe("visible");
  });
});

describe("«Cambios frente a la entregada»: los textos y las cifras", () => {
  it("el caso de Mallorca: otra prosa en dos secciones y las mismas cifras ya no dice «ninguno»", () => {
    const t = textoFrenteALaEntregada(
      comparacion({
        textos: [
          { clave: "prueba", titulo: "La carrera", cambio: "texto" },
          { clave: "frase", titulo: "Frase", cambio: "texto" },
        ],
      }),
      { clima: "tipico", carrera_cambio: false },
    );
    expect(t).toBe("texto de «La carrera» y «Frase» · mismas cifras");
  });

  it("nada distinto: lo dice con todas las letras", () => {
    expect(textoFrenteALaEntregada(comparacion(), null)).toBe("ninguno: mismos textos y cifras");
  });

  it("las cifras: las de `cambios` y los bloques pintados; una sección oculta lo dice", () => {
    const t = textoFrenteALaEntregada(
      comparacion({ cifras: { clima: "prevision", carrera_cambio: true }, bloques: ["clima", "luz"], textos: [{ clave: "entorno", titulo: "Alrededores", cambio: "oculta" }] }),
      null,
    );
    expect(t).toBe("texto de «Alrededores» (ahora oculta) · cifras: la carrera cambió · el tiempo · la luz");
  });

  it("sin entregada distinta con la que comparar: lo de `cambios`, como antes", () => {
    expect(textoFrenteALaEntregada(null, { clima: "tipico", carrera_cambio: true })).toBe("la carrera cambió");
    expect(textoFrenteALaEntregada(null, null)).toBe("ninguno");
  });
});

describe("«Descartar» pide confirmación (con el diálogo de la app, no el del sistema)", () => {
  it("el primer toque solo pregunta; Cancelar no descarta; Descartar, sí", () => {
    const descartar = vi.fn();
    const confirmar = vi.spyOn(window, "confirm");
    render(<Descartar n={3} disabled={false} descartar={descartar} />);
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(descartar).not.toHaveBeenCalled();
    expect(screen.getByText("¿Descartar la v3?")).toBeTruthy();
    expect(screen.getByText("No se puede deshacer.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(descartar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    const enElDialogo = screen.getAllByRole("button", { name: "Descartar" }).at(-1)!;
    fireEvent.click(enElDialogo);
    expect(descartar).toHaveBeenCalledTimes(1);
    expect(confirmar).not.toHaveBeenCalled();
  });
});

/* ── Las tomas en la revisión (NUTRICION-TOMAS §5) ───────────────────────── */

describe("las tomas: «✎ resp» de Tomas y de Cafeína", () => {
  const e = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
  const datos = {
    informeId: "11111111-1111-4111-8111-111111111111",
    tipo: "personal",
    d7Aplica: true,
    correo: null,
    hoy: "2026-11-29",
    fase: "en_revision",
    para: "Carla",
    entrenador: "Club de Prueba",
    carrera: { id: "cat-valencia", nombre: "Maratón", fecha: "2026-12-06", ciudad: "Valencia" },
    dias: 7,
    versiones: [],
    version: { n: 1, estado: "en_revision", motivo: "solicitud", editable: true, foto: e.entradas.carrera!, cifras: e.cifras, respuestas: e.entradas.respuestas, cambios: null, comparacion: null, error: null },
    secciones: e.secciones,
    sinDatos: [],
    conflictos: [],
    rechazos: {},
    enmiendasVigentes: [],
    entregada: null,
    editables: [],
    ocultables: [],
    marcadores: [],
    solicitud: null,
    rechazo: null,
    canales: [],
    d7Defecto: "revisar",
    historial: [],
    nota: "",
    topes: { texto: 1200, nota: 600 },
    parametros: {},
    validador: null,
    material: null,
    imprimir: null,
    pdfEntregado: false,
    productos: CATALOGO_DE_MUESTRA,
  } as unknown as DatosDeLaRevision;

  it("la tabla de cifras lleva Tomas y Cafeína; las respuestas pintan los productos por su nombre", () => {
    render(<Revision datos={datos} />);
    const cifras = screen.getByRole("heading", { name: "Cifras" }).closest("section")!;
    expect(cifras.textContent).toContain("Tomas");
    expect(cifras.textContent).toContain("desde km 21");
    expect(cifras.textContent).toContain("Gel 100 · Maurten · Gel 100 CAF 100 · Maurten");
  });

  it("✎ en Tomas abre el selector y guarda `respuesta.productos` (versión nueva)", async () => {
    cambiarRespuestaAction.mockReset();
    cambiarRespuestaAction.mockResolvedValue({ ok: true, datos: { informeId: datos.informeId, n: 2, conIa: false } });
    render(<Revision datos={datos} />);
    const cifras = screen.getByRole("heading", { name: "Cifras" }).closest("section")!;
    const fila = within(cifras).getAllByRole("row").find((r) => r.textContent?.startsWith("Tomas"))!;
    fireEvent.click(within(fila).getByRole("button", { name: "✎ resp" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Quitar Gel 100 CAF 100 · Maurten" }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cambiar y regenerar" }));
    await vi.waitFor(() => expect(cambiarRespuestaAction).toHaveBeenCalledWith(datos.informeId, 1, "productos", [{ ref: ID_GEL }]));
  });

  it("✎ en Cafeína: solo lo que cambió, y las dos juntas en una versión", async () => {
    cambiarRespuestasAction.mockReset();
    cambiarRespuestaAction.mockReset();
    cambiarRespuestaAction.mockResolvedValue({ ok: true, datos: { informeId: datos.informeId, n: 2, conIa: false } });
    render(<Revision datos={datos} />);
    const cifras = screen.getByRole("heading", { name: "Cifras" }).closest("section")!;
    const fila = within(cifras).getAllByRole("row").find((r) => r.textContent?.startsWith("Cafeína"))!;
    fireEvent.click(within(fila).getByRole("button", { name: "✎ resp" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(within(dialogo).getByRole("radiogroup", { name: "Cafeína probada en entrenos" })).getByText("No"));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cambiar y regenerar" }));
    await vi.waitFor(() => expect(cambiarRespuestaAction).toHaveBeenCalledWith(datos.informeId, 1, "cafeina_probada", "no"));
    expect(cambiosDeLaCafeina({ cafeina_quiere: "no" }, { cafeina_quiere: "si", cafeina_probada: "si" })).toEqual({ cafeina_quiere: "si", cafeina_probada: "si" });
    expect(cambiosDeLaCafeina({ cafeina_quiere: "si", cafeina_probada: "si" }, { cafeina_quiere: "no", cafeina_probada: null })).toEqual({ cafeina_quiere: "no" });
  });

  it("los productos de la respuesta, en una línea", () => {
    expect(textoDeLosProductos([{ ref: ID_GEL }, { libre: { tipo: "gel", nombre: null, hidratos_g: 20, cafeina_mg: 0, sodio_mg: null } }], CATALOGO_DE_MUESTRA)).toBe("Gel 100 · Maurten · gel (20 g, de su envase)");
    expect(textoDeLosProductos([])).toBe("ninguno");
  });
});
