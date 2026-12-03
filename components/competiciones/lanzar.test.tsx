// @vitest-environment jsdom

/**
 * LANZAR (QA de Competiciones, 3.4–3.6): el buscador de carrera (nombre,
 * edición y fecha en castellano, no un select de 83), las respuestas de una
 * petición de Nexo rellenas y marcadas «del atleta», y el error que dice QUÉ
 * campo no vale. La server action, de mentira (arrastra server-only).
 */
import * as React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const lanzarAction = vi.fn();
const nuevaVersionAction = vi.fn();
const ir = vi.fn();
vi.mock("@/app/(app)/competiciones/actions", () => ({
  lanzarAction: (...a: unknown[]) => lanzarAction(...a),
  nuevaVersionAction: (...a: unknown[]) => nuevaVersionAction(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (...a: unknown[]) => ir(...a) }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import { CATALOGO_DE_MUESTRA, ID_GEL, ID_GEL_CAFEINA } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";

import { Lanzar, campoQueNoVale, carrerasQueCasan } from "./lanzar";

const C26 = "00000000-0000-4000-8000-000000000026";
const C27 = "00000000-0000-4000-8000-000000000027";
const SEV = "00000000-0000-4000-8000-000000000099";
const CARRERAS = [
  { id: C26, nombre: "Valencia Trinidad Alfonso Maratón", edicion: 2026, fecha: "2026-12-06", ciudad: "Valencia", distancia: "marathon" },
  { id: C27, nombre: "Valencia Trinidad Alfonso Maratón", edicion: 2027, fecha: null, ciudad: "Valencia", distancia: "marathon" },
  { id: SEV, nombre: "Zurich Maratón de Sevilla", edicion: 2027, fecha: "2027-02-21", ciudad: "Sevilla", distancia: "marathon" },
];
const CARLA = "00000000-0000-4000-8000-0000000000ca";
const ATLETAS = [{ id: CARLA, nombre: "Carla Retorno (prueba)", adulto: true }];

describe("el buscador de carrera", () => {
  it("todas las palabras, sin tildes, también la edición y la fecha", () => {
    expect(carrerasQueCasan(CARRERAS, "valencia 2027").map((c) => c.id)).toEqual([C27]);
    expect(carrerasQueCasan(CARRERAS, "sevilla feb").map((c) => c.id)).toEqual([SEV]);
    expect(carrerasQueCasan(CARRERAS, "MARATON")).toHaveLength(3);
  });

  it("enseña nombre, edición y fecha en castellano; tocar una la elige", () => {
    render(<Lanzar para="guia" carreras={CARRERAS} atletas={[]} catalogoInicial={null} />);
    const lista = screen.getByRole("list", { name: "Carreras" });
    expect(within(lista).getAllByRole("button")).toHaveLength(3);
    expect(lista.textContent).toContain("6 dic 2026");
    expect(lista.textContent).toContain("por anunciar");
    expect(lista.textContent).not.toContain("2026-12-06");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "2027 valencia" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Carreras" })).getByRole("button"));
    expect(screen.queryByRole("list", { name: "Carreras" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cambiar" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Generar borrador" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("con una petición del atleta", () => {
  const solicitudes = [{ athleteId: CARLA, catalogoId: C26, respuestas: { objetivo: "mejorar" as const, tiempo_objetivo_min: 210, experiencia: "repite" as const } }];

  it("llegan rellenas y marcadas «del atleta» hasta que se cambian", () => {
    render(<Lanzar para="atleta" carreras={CARRERAS} atletas={ATLETAS} catalogoInicial={C26} atletaInicial={CARLA} solicitudes={solicitudes} />);
    expect(screen.getAllByText("del atleta")).toHaveLength(3);
    expect((screen.getByRole("textbox", { name: "Horas" }) as HTMLInputElement).value).toBe("3");
    expect((screen.getByRole("textbox", { name: "Minutos" }) as HTMLInputElement).value).toBe("30");
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Objetivo" })).getByText("Competir"));
    expect(screen.getAllByText("del atleta")).toHaveLength(2);
  });

  it("y llegan también al elegir el atleta después", () => {
    render(<Lanzar para="atleta" carreras={CARRERAS} atletas={ATLETAS} catalogoInicial={C26} solicitudes={solicitudes} />);
    expect(screen.queryAllByText("del atleta")).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Atleta"), { target: { value: CARLA } });
    expect(screen.getAllByText("del atleta")).toHaveLength(3);
  });
});

describe("QA 3.6: qué campo no vale", () => {
  it("el tiempo objetivo de 99 h, la marca fuera de rango y la distancia que falta", () => {
    const base = { tiempoObjetivoMin: null, objetivoEscrito: false, marcaS: null, marcaEscrita: false, marcaDistancia: null };
    expect(campoQueNoVale({ ...base, tiempoObjetivoMin: 99 * 60, objetivoEscrito: true })).toBe("Tiempo objetivo: entre 10 min y 50 h.");
    expect(campoQueNoVale({ ...base, marcaS: 120, marcaEscrita: true, marcaDistancia: "5k" })).toBe("Marca reciente: entre 10 min y 10 h.");
    expect(campoQueNoVale({ ...base, marcaS: 1500, marcaEscrita: true })).toBe("Falta la distancia de la marca.");
    expect(campoQueNoVale({ ...base, tiempoObjetivoMin: 210, objetivoEscrito: true })).toBeNull();
  });

  it("en pantalla, sin llamar al servidor", () => {
    lanzarAction.mockReset();
    render(<Lanzar para="externo" carreras={CARRERAS} atletas={[]} catalogoInicial={SEV} />);
    fireEvent.change(screen.getByLabelText("Etiqueta"), { target: { value: "Pedro" } });
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Edad" })).getByText("18 o más"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Esta persona me lo ha pedido y la he informado." }));
    fireEvent.change(screen.getByRole("textbox", { name: "Horas" }), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Generar borrador" }));
    expect(screen.getByRole("alert").textContent).toBe("Tiempo objetivo: entre 10 min y 50 h.");
    expect(lanzarAction).not.toHaveBeenCalled();
  });
});

describe("lo que va a tomar en carrera y la cafeína (NUTRICION-TOMAS §5)", () => {
  it("para el atleta y el externo, sí; la guía no lleva respuestas", () => {
    const { unmount } = render(<Lanzar para="guia" carreras={CARRERAS} atletas={[]} catalogoInicial={C26} productos={CATALOGO_DE_MUESTRA} />);
    expect(screen.queryByText("Productos")).toBeNull();
    unmount();
    render(<Lanzar para="externo" carreras={CARRERAS} atletas={[]} catalogoInicial={C26} productos={CATALOGO_DE_MUESTRA} />);
    expect(screen.getByText("Productos")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Cafeína en carrera" })).toBeTruthy();
  });

  it("los elegidos y la cafeína van en las respuestas", async () => {
    lanzarAction.mockReset();
    lanzarAction.mockResolvedValue({ ok: false, error: "parar aquí" });
    render(<Lanzar para="atleta" carreras={CARRERAS} atletas={ATLETAS} catalogoInicial={C26} atletaInicial={CARLA} productos={CATALOGO_DE_MUESTRA} />);
    // Marca → producto (cada uno con una sola variante: no se pregunta el sabor). Tras el
    // primero se queda en Maurten (30-nov): el segundo, sin volver a abrir la marca.
    const elegir = (producto: string) => fireEvent.click(within(screen.getByRole("list", { name: "Productos de Maurten" })).getByText(producto).closest("button")!);
    fireEvent.click(within(screen.getByRole("list", { name: "Marcas" })).getAllByText("Maurten")[0]!.closest("button")!);
    elegir("Gel 100");
    elegir("Gel 100 CAF 100");
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Cafeína en carrera" })).getByText("Sí"));
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Cafeína probada en entrenos" })).getByText("Sí"));
    fireEvent.click(screen.getByRole("button", { name: "Generar borrador" }));
    await screen.findByRole("alert");
    expect(lanzarAction.mock.calls[0]![0].respuestas).toMatchObject({ productos: [{ ref: ID_GEL }, { ref: ID_GEL_CAFEINA }], cafeina_quiere: "si", cafeina_probada: "si" });
  });

  it("lo que pidió el atleta llega marcado «del atleta» (productos y cafeína)", () => {
    const solicitudes = [{ athleteId: CARLA, catalogoId: C26, respuestas: { productos: [{ ref: ID_GEL }], cafeina_quiere: "si" as const, cafeina_probada: "si" as const } }];
    render(<Lanzar para="atleta" carreras={CARRERAS} atletas={ATLETAS} catalogoInicial={C26} atletaInicial={CARLA} solicitudes={solicitudes} productos={CATALOGO_DE_MUESTRA} />);
    expect(screen.getAllByText("del atleta")).toHaveLength(2);
    expect(screen.getByRole("table", { name: "Productos elegidos" }).textContent).toContain("Maurten · Gel 100");
  });
});

describe("el externo (VALIDACION-DATOS §2 y §6): edad en tramos y la casilla del entrenador", () => {
  const preparar = () => {
    lanzarAction.mockReset();
    lanzarAction.mockResolvedValue({ ok: false, error: "parar aquí" });
    render(<Lanzar para="externo" carreras={CARRERAS} atletas={[]} catalogoInicial={SEV} avisoDelExterno="Aviso corto" />);
    fireEvent.change(screen.getByLabelText("Etiqueta"), { target: { value: "Pedro" } });
  };
  const boton = () => screen.getByRole("button", { name: "Generar borrador" }) as HTMLButtonElement;

  it("sin la edad o sin la casilla no se puede generar; con menos de 14, tampoco y lo dice", () => {
    preparar();
    expect(boton().disabled).toBe(true);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Edad" })).getByText("De 14 a 17"));
    expect(boton().disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Esta persona me lo ha pedido y la he informado." }));
    expect(boton().disabled).toBe(false);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Edad" })).getByText("Menos de 14"));
    expect(boton().disabled).toBe(true);
    expect(screen.getByText(/Con menos de 14 años no se prepara como externo/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar el aviso de privacidad" })).toBeTruthy();
  });

  it("manda el tramo y el «sí» (la versión la pone el servidor), no un «adulto» suelto", async () => {
    preparar();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Edad" })).getByText("De 14 a 17"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Esta persona me lo ha pedido y la he informado." }));
    fireEvent.click(boton());
    await screen.findByRole("alert");
    expect(lanzarAction.mock.calls[0]![0]).toMatchObject({ destino: { tipo: "externo", etiqueta: "Pedro", edad: "14_a_17", informado: true }, adulto: null });
  });
});

/* ── «Nueva versión» de lo entregado (30-nov) ────────────────────────────── */

describe("«Nueva versión» (`desde`): lo entregado, cambiable, y confirmar el gasto", () => {
  const INFORME = "0316f32f-55cb-4f2a-8c12-bfa98d4c3145";
  const desde = { informeId: INFORME, para: "Carla Retorno (prueba)", carrera: "Valencia Trinidad Alfonso Maratón", respuestas: { objetivo: "terminar" as const, tiempo_objetivo_min: 240, productos: [{ ref: ID_GEL }] } };

  it("destinatario y carrera fijos, las respuestas entregadas rellenas y sin «del atleta»", () => {
    render(<Lanzar para="atleta" carreras={[]} atletas={[]} catalogoInicial={null} productos={CATALOGO_DE_MUESTRA} desde={desde} />);
    expect(screen.getByText("Carla Retorno (prueba)")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Carreras" })).toBeNull();
    expect(screen.queryByText("del atleta")).toBeNull();
    expect((screen.getByLabelText("Horas") as HTMLInputElement).value).toBe("4");
    expect(screen.getByRole("table", { name: "Productos elegidos" }).textContent).toContain("Maurten · Gel 100");
  });

  it("cambiar una respuesta, confirmar el gasto (AlertDialog) y generar la siguiente con las respuestas cambiadas", async () => {
    nuevaVersionAction.mockReset().mockResolvedValue({ ok: true, datos: { informeId: INFORME, n: 5, conIa: true, enCurso: true } });
    ir.mockReset();
    render(<Lanzar para="atleta" carreras={[]} atletas={[]} catalogoInicial={null} productos={CATALOGO_DE_MUESTRA} desde={desde} />);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Objetivo" })).getAllByRole("radio")[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Generar versión nueva" }));
    expect(nuevaVersionAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain("~0,06 $");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Generar" }));
    await vi.waitFor(() => expect(nuevaVersionAction).toHaveBeenCalled());
    expect(nuevaVersionAction.mock.calls[0]![0]).toBe(INFORME);
    expect(nuevaVersionAction.mock.calls[0]![1]).toMatchObject({ objetivo: "mejorar", tiempo_objetivo_min: 240, productos: [{ ref: ID_GEL }] });
    expect(lanzarAction).not.toHaveBeenCalledWith(expect.objectContaining({ catalogoId: "" }));
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith(`/competiciones/${INFORME}?v=5`));
  });
});

/* ── «Ideas de hidratos» (PLAN-INTEGRACION-PABLO §4 A6) ──────────────────── */

describe("«Ideas de hidratos»: la biblioteca de este informe", () => {
  const MIA = "00000000-0000-4000-8000-0000000000b1";
  const OTRA = "00000000-0000-4000-8000-0000000000b2";
  const BIBLIOTECAS = {
    opciones: [
      { id: MIA, nombre: "Mía", version: 3, por_defecto: true },
      { id: OTRA, nombre: "Otra", version: 1, por_defecto: false },
    ],
    elegida: null,
  };

  it("«por defecto» primero (con su nombre) y la elegida va al servidor; sin tocar, null", async () => {
    lanzarAction.mockReset();
    lanzarAction.mockResolvedValue({ ok: false, error: "parar aquí" });
    render(<Lanzar para="atleta" carreras={CARRERAS} atletas={ATLETAS} catalogoInicial={C26} atletaInicial={CARLA} bibliotecas={BIBLIOTECAS} />);
    const selector = screen.getByLabelText("Ideas de hidratos") as HTMLSelectElement;
    expect([...selector.options].map((o) => o.textContent)).toEqual(["Por defecto · Mía", "Mía · v3", "Otra · v1"]);
    fireEvent.click(screen.getByRole("button", { name: "Generar borrador" }));
    await screen.findByRole("alert");
    expect(lanzarAction.mock.calls[0]![0]).toMatchObject({ bibliotecaId: null });
    fireEvent.change(selector, { target: { value: OTRA } });
    fireEvent.click(screen.getByRole("button", { name: "Generar borrador" }));
    await vi.waitFor(() => expect(lanzarAction).toHaveBeenCalledTimes(2));
    expect(lanzarAction.mock.calls[1]![0]).toMatchObject({ bibliotecaId: OTRA });
  });

  it("sin la del entrenador, «por defecto» es la del sistema", () => {
    render(<Lanzar para="atleta" carreras={CARRERAS} atletas={ATLETAS} catalogoInicial={C26} atletaInicial={CARLA} bibliotecas={{ opciones: [{ ...BIBLIOTECAS.opciones[1]! }], elegida: null }} />);
    expect((screen.getByLabelText("Ideas de hidratos") as HTMLSelectElement).options[0]!.textContent).toBe("Por defecto · del sistema");
  });

  it("solo a quien consta adulto (X9): ni a un menor, ni sin constar, ni al externo de 14 a 17, ni en la guía", () => {
    const { unmount } = render(<Lanzar para="atleta" carreras={CARRERAS} atletas={[{ ...ATLETAS[0]!, adulto: false }]} catalogoInicial={C26} atletaInicial={CARLA} bibliotecas={BIBLIOTECAS} />);
    expect(screen.queryByLabelText("Ideas de hidratos")).toBeNull();
    unmount();
    const sinConstar = render(<Lanzar para="atleta" carreras={CARRERAS} atletas={[{ ...ATLETAS[0]!, adulto: null }]} catalogoInicial={C26} atletaInicial={CARLA} bibliotecas={BIBLIOTECAS} />);
    expect(screen.queryByLabelText("Ideas de hidratos")).toBeNull();
    sinConstar.unmount();
    const externo = render(<Lanzar para="externo" carreras={CARRERAS} atletas={[]} catalogoInicial={C26} bibliotecas={BIBLIOTECAS} />);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Edad" })).getByText("De 14 a 17"));
    expect(screen.queryByLabelText("Ideas de hidratos")).toBeNull();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Edad" })).getByText("18 o más"));
    expect(screen.getByLabelText("Ideas de hidratos")).toBeTruthy();
    externo.unmount();
    render(<Lanzar para="guia" carreras={CARRERAS} atletas={[]} catalogoInicial={C26} bibliotecas={BIBLIOTECAS} />);
    expect(screen.queryByLabelText("Ideas de hidratos")).toBeNull();
  });

  it("sin bibliotecas aprobadas (o sin la migración): no hay selector", () => {
    render(<Lanzar para="atleta" carreras={CARRERAS} atletas={ATLETAS} catalogoInicial={C26} atletaInicial={CARLA} bibliotecas={null} />);
    expect(screen.queryByLabelText("Ideas de hidratos")).toBeNull();
  });
});
