// @vitest-environment jsdom

/**
 * LA PANTALLA de las bibliotecas de ideas de hidratos (PLAN-INTEGRACION-PABLO §4 A5): una fila
 * por momento cerrado, la vista previa con el motor, el validador marcando lo que no vale, la
 * vuelta a borrador al editar una aprobada, la firma oculta con el interruptor a 0 y ningún
 * texto del vocabulario prohibido. Las server actions, de mentira (arrastran server-only).
 */
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const acciones = vi.hoisted(() => ({
  guardar: vi.fn(),
  aprobar: vi.fn(),
  retirar: vi.fn(),
  recuperar: vi.fn(),
  porDefecto: vi.fn(),
  firma: vi.fn(),
  buscar: vi.fn(),
  crear: vi.fn(),
}));
vi.mock("@/app/(app)/competiciones/hidratos/actions", () => ({
  guardarBibliotecaAction: (...a: unknown[]) => acciones.guardar(...a),
  aprobarBibliotecaAction: (...a: unknown[]) => acciones.aprobar(...a),
  retirarBibliotecaAction: (...a: unknown[]) => acciones.retirar(...a),
  recuperarBibliotecaAction: (...a: unknown[]) => acciones.recuperar(...a),
  marcarPorDefectoAction: (...a: unknown[]) => acciones.porDefecto(...a),
  anotarFirmaAction: (...a: unknown[]) => acciones.firma(...a),
  buscarAlimentosAction: (...a: unknown[]) => acciones.buscar(...a),
  crearBibliotecaAction: (...a: unknown[]) => acciones.crear(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import { BIBLIOTECA_DEL_SISTEMA } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import type { BibliotecaGuardada } from "@/lib/preparacion-carrera/bibliotecas/queries";
import { buscarFrasesProhibidas } from "@/lib/preparacion-carrera/frases-prohibidas";

import { EditorDeBiblioteca } from "./editor-de-biblioteca";
import { ListaDeBibliotecas } from "./lista-de-bibliotecas";
import { NOMBRE_DEL_MOMENTO, ORDEN_DE_LOS_MOMENTOS } from "./modelo-del-editor";

const ID = "00000000-0000-4000-8000-0000000000b1";
const guardada = (o: Partial<BibliotecaGuardada> = {}): BibliotecaGuardada => ({
  id: ID,
  coach_id: "coach",
  nombre: "Ideas de Borja",
  version: 3,
  estado: "aprobada",
  por_defecto: true,
  firma: null,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-02T10:00:00Z",
  contenido: structuredClone(BIBLIOTECA_DEL_SISTEMA),
  ...o,
});

/** El vocabulario que la pantalla nunca usa (VALIDACION-BIBLIOTECAS CB9 y X11). */
const PROHIBIDO = /\b(?:men[uú]s?|dietas?|plan(?:es)? nutricional(?:es)?|pauta diet[eé]tica|nutricionistas?|consulta)\b/i;
const CTX = { hayCarga: true, hayPrevision: true, marcasPermitidas: [] as string[] };

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("el editor", () => {
  it("una fila por momento cerrado, con sus ideas y sus gramos", () => {
    render(<EditorDeBiblioteca inicial={guardada()} firmaActiva={false} />);
    const ideas = screen.getByRole("table", { name: "Ideas" });
    const filas = within(ideas).getAllByRole("row").slice(1);
    expect(filas.map((f) => within(f).getByRole("rowheader").textContent)).toEqual(ORDEN_DE_LOS_MOMENTOS.map((m) => NOMBRE_DEL_MOMENTO[m]));
    expect(within(filas[0]!).getAllByRole("button", { name: /^Editar Desayuno, idea/ })).toHaveLength(2);
    expect(within(filas[0]!).getAllByText(/^≈ \d+ g$/).length).toBeGreaterThanOrEqual(2);
  });

  it("la vista previa pinta la tabla de la carga con el motor", () => {
    render(<EditorDeBiblioteca inicial={guardada()} firmaActiva={false} />);
    const previa = screen.getByRole("table", { name: "Vista previa de la carga" });
    expect(within(previa).getAllByRole("row").length).toBeGreaterThan(3);
    expect(previa.textContent).toMatch(/\d+–\d+ g/);
  });

  it("lo que no vale se marca, sin vista previa y sin poder guardar", () => {
    render(<EditorDeBiblioteca inicial={guardada({ estado: "borrador", por_defecto: false })} firmaActiva={false} />);
    const texto = screen.getByLabelText("Texto de arroz blanco (peso en crudo)");
    fireEvent.change(texto, { target: { value: "{x} g de arroz del menú" } });
    expect(screen.getByRole("alert", { name: "Lo que no vale" }).textContent).toMatch(/menú/);
    expect(texto.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("button", { name: "Guardar" })).toHaveProperty("disabled", true);
    expect(screen.queryByRole("table", { name: "Vista previa de la carga" })).toBeNull();
  });

  it("editar una aprobada: «Guardar y volver a borrador»; sin aprobar ni por defecto hasta guardar", async () => {
    acciones.guardar.mockResolvedValue({ ok: true, datos: guardada({ estado: "borrador", version: 4, por_defecto: false }) });
    render(<EditorDeBiblioteca inicial={guardada()} firmaActiva={false} />);
    expect(screen.getByRole("button", { name: "Quitar por defecto" })).toHaveProperty("disabled", false);
    fireEvent.change(screen.getByLabelText("Ración fija de arroz blanco (peso en crudo)"), { target: { value: "90" } });
    expect(screen.getByRole("button", { name: "Quitar por defecto" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Guardar y volver a borrador" }));
    await waitFor(() => expect(acciones.guardar).toHaveBeenCalled());
    const [, enviado] = acciones.guardar.mock.calls[0]! as [string, { contenido: typeof BIBLIOTECA_DEL_SISTEMA }];
    expect(enviado.contenido.alimentos.find((a) => a.clave === "arroz")!.fija).toBe(90);
    await screen.findByRole("button", { name: "Aprobar" });
    expect(screen.getByText("Borrador")).toBeTruthy();
  });

  it("quitar una idea y añadir otra desde la biblioteca", () => {
    render(<EditorDeBiblioteca inicial={guardada({ estado: "borrador", por_defecto: false })} firmaActiva={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Quitar Cena, idea 2" }));
    expect(screen.queryByRole("button", { name: /^Editar Cena, idea 2/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Añadir idea a Cena" }));
    const dialogo = screen.getByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Ración de la biblioteca"), { target: { value: "patata" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: /Añadir/ }));
    expect(within(dialogo).getByRole("table", { name: "Raciones de la idea" }).textContent).toMatch(/patata cocida sin piel/);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Hecho" }));
    expect(screen.getByRole("button", { name: /^Editar Cena, idea 2: patata cocida sin piel/ })).toBeTruthy();
  });

  it("una idea con un alimento de USDA: lo busca, lo añade y calcula los gramos", async () => {
    acciones.buscar.mockResolvedValue({
      ok: true,
      alimentos: [{ fdc_id: 168877, conjunto: "SR Legacy 2018-04", nombre_es: "Arroz integral, crudo", nombre_en: "Rice, brown, long-grain, raw", categoria: "cereal", hidratos_100: 72.9, fibra_alta: true, unidad: "g" }],
    });
    render(<EditorDeBiblioteca inicial={guardada({ estado: "borrador", por_defecto: false })} firmaActiva={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Añadir idea a Comida" }));
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "USDA" }));
    fireEvent.change(within(dialogo).getByLabelText("Alimento de USDA"), { target: { value: "arroz" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: /Buscar/ }));
    fireEvent.click(await within(dialogo).findByRole("button", { name: "Añadir Arroz integral, crudo" }));
    expect(acciones.buscar).toHaveBeenCalledWith("arroz");
    expect(within(dialogo).getByRole("table", { name: "Raciones de la idea" }).textContent).toMatch(/arroz integral, crudo≈ \d+ g/);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Hecho" }));
    expect(screen.getByLabelText("Texto de arroz integral, crudo")).toHaveProperty("value", "{x} g de arroz integral, crudo");
    expect(screen.getByRole("table", { name: "Raciones" }).textContent).toMatch(/USDA168877/);
  });

  it("una ración «según etiqueta» sin marca", () => {
    render(<EditorDeBiblioteca inicial={guardada({ estado: "borrador", por_defecto: false })} firmaActiva={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Añadir idea a Merienda" }));
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Según etiqueta" }));
    fireEvent.change(within(dialogo).getByLabelText("Nombre"), { target: { value: "Barrita de cereales" } });
    fireEvent.change(within(dialogo).getByLabelText("Hidratos / 100"), { target: { value: "66" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: /Añadir/ }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Hecho" }));
    expect(screen.getByRole("table", { name: "Raciones" }).textContent).toMatch(/Etiqueta/);
    expect(screen.queryByRole("alert", { name: "Lo que no vale" })).toBeNull();
  });

  it("la firma, oculta con el interruptor a 0; visible a 1", () => {
    const { unmount } = render(<EditorDeBiblioteca inicial={guardada()} firmaActiva={false} />);
    expect(screen.queryByRole("heading", { name: "Firma" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/nutricionista/i);
    unmount();
    render(<EditorDeBiblioteca inicial={guardada()} firmaActiva />);
    expect(screen.getByRole("heading", { name: "Firma" })).toBeTruthy();
  });

  it("ningún texto de la pantalla usa el vocabulario prohibido; la atribución de USDA está", () => {
    render(<EditorDeBiblioteca inicial={guardada()} firmaActiva={false} />);
    const t = document.body.textContent ?? "";
    expect(t).not.toMatch(PROHIBIDO);
    expect(buscarFrasesProhibidas(t, CTX).map((r) => r.clave)).toEqual([]);
    expect(t).toMatch(/U\.S\. Department of Agriculture, Agricultural Research Service\. FoodData Central/);
  });

  it("una retirada: solo lectura y «Recuperar»", () => {
    render(<EditorDeBiblioteca inicial={guardada({ estado: "retirada", por_defecto: false })} firmaActiva={false} />);
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Recuperar" })).toBeTruthy();
    expect(screen.getByLabelText("Texto de arroz blanco (peso en crudo)").matches(":disabled")).toBe(true);
  });
});

describe("la lista", () => {
  const lista = [
    { ...guardada(), contenido: undefined },
    { ...guardada({ id: "00000000-0000-4000-8000-0000000000b2", nombre: "Borrador nuevo", estado: "borrador", por_defecto: false, version: 1 }), contenido: undefined },
  ];

  it("la del sistema siempre, la suya por defecto y sin firma con el interruptor a 0", () => {
    render(<ListaDeBibliotecas bibliotecas={lista} firmaActiva={false} />);
    const tabla = screen.getByRole("table", { name: "Ideas de hidratos" });
    const filas = within(tabla).getAllByRole("row");
    expect(filas.map((f) => within(f).queryByRole("rowheader")?.textContent ?? null)).toEqual([null, "Del sistema", "Ideas de Borja", "Borrador nuevo"]);
    expect(within(filas[1]!).getAllByRole("cell")[2]!.textContent).toBe("");
    expect(within(filas[2]!).getAllByRole("cell")[2]!.textContent).toBe("Sí");
    expect(within(tabla).queryByRole("columnheader", { name: "Firma" })).toBeNull();
    expect(screen.getByRole("link", { name: "Ideas de Borja" }).getAttribute("href")).toBe(`/competiciones/hidratos/${ID}`);
    expect(tabla.textContent).not.toMatch(PROHIBIDO);
  });

  it("sin ninguna suya: la del sistema va por defecto (nunca «no hay nada»)", () => {
    render(<ListaDeBibliotecas bibliotecas={[]} firmaActiva />);
    const filas = screen.getAllByRole("row");
    expect(filas).toHaveLength(2);
    expect(within(filas[1]!).getAllByRole("cell")[2]!.textContent).toBe("Sí");
    expect(screen.getByRole("columnheader", { name: "Firma" })).toBeTruthy();
  });
});
