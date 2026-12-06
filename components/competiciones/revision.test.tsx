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
const cambiarBibliotecaAction = vi.fn();
const cambiarRespuestasAction = vi.fn();
const entregarAction = vi.fn();
const reintentarAction = vi.fn();
const refrescar = vi.fn();
vi.mock("@/app/(app)/competiciones/actions", () => ({
  reintentarAction: (...a: unknown[]) => reintentarAction(...a),
  cambiarBibliotecaAction: (...a: unknown[]) => cambiarBibliotecaAction(...a),
  cambiarRespuestaAction: (...a: unknown[]) => cambiarRespuestaAction(...a),
  cambiarRespuestasAction: (...a: unknown[]) => cambiarRespuestasAction(...a),
  entregarAction: (...a: unknown[]) => entregarAction(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: () => refrescar() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
// El A4 de verdad pide el papel por red: aquí, lo que le llega.
const datosDelA4 = vi.fn();
const datosDelTelefono = vi.fn();
vi.mock("./informe-a4", () => ({
  InformeA4: ({ datos }: { datos: unknown }) => {
    datosDelA4(datos);
    return <div data-testid="a4" />;
  },
  InformeEnElTelefono: ({ datos }: { datos: unknown }) => {
    datosDelTelefono(datos);
    return <div data-testid="telefono" />;
  },
  abrirElInforme: vi.fn(),
}));

import type { ComparacionConLaEntregada } from "@/lib/preparacion-carrera/motor/ciclo";

import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import { CATALOGO_DE_MUESTRA, carreraConGeles, ID_GEL, RESPUESTAS_CON_TOMAS } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";

import { parametrosEditables } from "@/lib/preparacion-carrera/motor/servidor";
import { IDS_DE_REGLA } from "@/lib/preparacion-carrera/reglas";

import { etiquetaDelParametro, PARAMETRO } from "./etiquetas";
import { CAFEINA_CON_CALOR } from "./informe-denso";
import { mailtoDelCorreo, ParaEnviarTu, textoParaCopiar } from "./para-enviar-tu";
import { CADA_CUANTO_MIRAR_MS, cambiosDeLaCafeina, COSTE_DE_REGENERAR, Descartar, entregaDicha, ORDEN_DE_LA_D7, Regenerar, Revision, textoDeLosProductos, textoFrenteALaEntregada, visibilidadEnLaTabla, type DatosDeLaRevision } from "./revision";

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

describe("«Regenerar» pide confirmación: gasta IA (juicio 29-nov #4)", () => {
  it("el primer toque solo pregunta, con lo que cuesta; Cancelar no genera; Generar, sí", () => {
    const regenerar = vi.fn();
    render(<Regenerar disabled={false} regenerar={regenerar} />);
    fireEvent.click(screen.getByRole("button", { name: "Regenerar" }));
    expect(regenerar).not.toHaveBeenCalled();
    expect(screen.getByText(`Generar una versión nueva con IA (${COSTE_DE_REGENERAR}).`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(regenerar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Regenerar" }));
    fireEvent.click(screen.getByRole("button", { name: "Generar" }));
    expect(regenerar).toHaveBeenCalledTimes(1);
  });
});

describe("la D-7 de la hoja de aprobar: «Revisar» primero (P-1)", () => {
  it("el orden de los modos", () => {
    expect(ORDEN_DE_LA_D7).toEqual(["revisar", "sola_si_no_cambia", "sin_d7"]);
  });
});

describe("«Para enviar tú» (sin envío automático: decisión del dueño, 29-nov)", () => {
  const correo = { de: "Club <x>", para: "{persona}", asunto: "Tu plan para la Maratón", html: "<p>x</p>", texto: "Hola.\n\nPauta orientativa general…" };

  it("lo que se copia y el mailto: asunto y texto, sin destinatario", () => {
    expect(textoParaCopiar(correo)).toBe("Asunto: Tu plan para la Maratón\n\nHola.\n\nPauta orientativa general…");
    const m = mailtoDelCorreo(correo);
    expect(m.startsWith("mailto:?subject=")).toBe(true);
    expect(decodeURIComponent(m.split("subject=")[1]!.split("&")[0]!)).toBe("Tu plan para la Maratón");
    expect(decodeURIComponent(m.split("body=")[1]!)).toBe(correo.texto);
  });

  it("enseña el asunto y el texto; «Marcar como enviado por correo» apunta la entrega con canal correo", async () => {
    entregarAction.mockReset().mockResolvedValue({ ok: true, datos: [{ canal: "correo", resultado: "ok" }] });
    const descargar = vi.fn();
    render(<ParaEnviarTu informeId="11111111-1111-4111-8111-111111111111" n={2} correo={correo} descargarPdf={descargar} />);
    expect(screen.getByRole("heading", { name: "Para enviar tú" })).toBeTruthy();
    expect(screen.getByText("Tu plan para la Maratón")).toBeTruthy();
    expect((screen.getByLabelText("Texto del correo") as HTMLTextAreaElement).value).toBe(correo.texto);
    expect(screen.getByText("Abrir en mi correo").closest("a")!.getAttribute("href")).toBe(mailtoDelCorreo(correo));
    fireEvent.click(screen.getByRole("button", { name: "Descargar PDF" }));
    expect(descargar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Marcar como enviado por correo" }));
    await vi.waitFor(() => expect(entregarAction).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111", 2, ["correo"]));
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

  it("«Aprobar»: enseña lo que firma (salida, ritmo, hidratos, tomas, cafeína) y los avisos; con avisos, espera a «Lo he visto» (juicio 29-nov #9)", () => {
    const conAvisos = { ...datos, canales: [{ canal: "pdf", disponible: true, motivo: null }], version: { ...datos.version!, cifras: { ...e.cifras, avisos: ["sin_clima", "duracion_generica"] } } } as DatosDeLaRevision;
    render(<Revision datos={conAvisos} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Aprobar ▸" })[0]!);
    const dialogo = screen.getByRole("dialog");
    const firma = within(dialogo).getByRole("table", { name: "Lo que apruebas" });
    for (const dato of ["Su salida", "Ritmo", "Hidratos", "Tomas", "Cafeína"]) expect(within(firma).getByText(dato)).toBeTruthy();
    expect(within(firma).getByText(/\d+ tomas · \d+ g/)).toBeTruthy();
    expect(within(dialogo).getByText("sin datos del tiempo")).toBeTruthy();
    expect(within(dialogo).getByText("duración típica (sin objetivo ni marca)")).toBeTruthy();
    const solo = within(dialogo).getByRole("button", { name: "Solo aprobar" }) as HTMLButtonElement;
    expect(solo.disabled).toBe(true);
    fireEvent.click(within(dialogo).getByRole("checkbox", { name: "Lo he visto" }));
    expect(solo.disabled).toBe(false);
    // La D-7 viene en «Revisar» (P-1) y es lo primero.
    const d7 = within(dialogo).getByRole("radiogroup", { name: "D-7" });
    const opciones = within(d7).getAllByRole("radio");
    expect(opciones[0]!.textContent).toBe("Revisar");
    expect(opciones[0]!.getAttribute("aria-checked")).toBe("true");
  });

  it("una petición pública: «Entregar por» ofrece «En su enlace» (marcado) y PDF; sin pestaña «Correo» ni «Para enviar tú»", async () => {
    const canales = [
      { canal: "nexo", disponible: true, motivo: null, rotulo: "En su enlace" },
      { canal: "pdf", disponible: true, motivo: null },
    ] as DatosDeLaRevision["canales"];
    const publica = { ...datos, para: null, destinatario: "Petición pública", canales, correo: null, porCorreo: false } as DatosDeLaRevision;
    const { unmount } = render(<Revision datos={publica} />);
    expect(screen.queryByRole("radio", { name: "Correo" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Para enviar tú" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Aprobar ▸" })[0]!);
    const dialogo = screen.getByRole("dialog");
    const enlace = within(dialogo).getByRole("checkbox", { name: "En su enlace" }) as HTMLInputElement;
    expect(enlace.checked).toBe(true);
    expect((within(dialogo).getByRole("checkbox", { name: "PDF" }) as HTMLInputElement).checked).toBe(false);
    expect(within(dialogo).queryByText(/Para enviar tú/)).toBeNull();
    unmount();

    // Aprobada: «Entregar ▸» entrega por `nexo` (el servidor no manda push: `sin_proveedor`).
    entregarAction.mockReset().mockResolvedValue({ ok: true, datos: [{ canal: "nexo", resultado: "sin_proveedor" }] });
    const aprobada = { ...publica, imprimir: 1, version: { ...publica.version!, estado: "aprobada", editable: false } } as DatosDeLaRevision;
    render(<Revision datos={aprobada} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Entregar ▸" })[0]!);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Entregar" }));
    await vi.waitFor(() => expect(entregarAction).toHaveBeenCalledWith(datos.informeId, 1, ["nexo"]));
  });

  it("el toast de la entrega dice el canal como se llama en ese expediente", () => {
    const canales = [{ canal: "nexo", disponible: true, motivo: null, rotulo: "En su enlace" }] as DatosDeLaRevision["canales"];
    expect(entregaDicha(canales, { canal: "nexo", resultado: "sin_proveedor" })).toBe("En su enlace: lista");
    expect(entregaDicha(canales, { canal: "nexo", resultado: "fallo" })).toBe("En su enlace: falló");
    expect(entregaDicha([], { canal: "nexo", resultado: "sin_suscripcion" })).toBe("Nexo: sin avisos activados");
    expect(entregaDicha(canales, { canal: "pdf", resultado: "ok" })).toBe("PDF: ok");
  });

  it("el A4 de la revisión lleva los mapas (como /imprimir) y, de un externo, lo de su aviso de privacidad", () => {
    datosDelA4.mockReset();
    const mapas = [{ clave: "plano-de-prueba" }] as unknown as DatosDeLaRevision["mapas"];
    render(<Revision datos={{ ...datos, mapas, esExterno: true, politicaPrivacidadUrl: "https://atleta.example/privacidad" }} />);
    fireEvent.click(screen.getByRole("radio", { name: "A4" }));
    expect(screen.getByTestId("a4")).toBeTruthy();
    expect(datosDelA4).toHaveBeenLastCalledWith(expect.objectContaining({ mapas, informeId: datos.informeId, esExterno: true, politicaPrivacidadUrl: "https://atleta.example/privacidad" }));
  });

  it("de un atleta, sin aviso de externo; sin mapas, ninguno", () => {
    datosDelA4.mockReset();
    render(<Revision datos={datos} />);
    fireEvent.click(screen.getByRole("radio", { name: "A4" }));
    expect(datosDelA4).toHaveBeenLastCalledWith(expect.objectContaining({ mapas: null, esExterno: false }));
  });

  it("la pestaña «Nexo» (le llega por Nexo) es el MISMO informe que el A4, a ancho de teléfono; sin Nexo, no sale", () => {
    const { unmount } = render(<Revision datos={datos} />);
    expect(screen.queryByRole("radio", { name: "Nexo" })).toBeNull();
    unmount();
    datosDelA4.mockReset();
    datosDelTelefono.mockReset();
    const parametros = { R1: { margen_cajon_min: 25 } } as unknown as NonNullable<NonNullable<DatosDeLaRevision["version"]>["parametrosDeLaVersion"]>;
    render(<Revision datos={{ ...datos, porNexo: true, version: { ...datos.version!, parametrosDeLaVersion: parametros } }} />);
    fireEvent.click(screen.getByRole("radio", { name: "Nexo" }));
    expect(screen.getByTestId("telefono")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "A4" }));
    // Los mismos datos (un objeto: `datosDelInformePersonal`), con los parámetros de la versión.
    expect(datosDelTelefono.mock.lastCall![0]).toBe(datosDelA4.mock.lastCall![0]);
    expect(datosDelA4).toHaveBeenLastCalledWith(expect.objectContaining({ parametros }));
  });

  it("con calor (banda alta), la fila de la Cafeína lleva «Cafeína con calor: confírmala», una sola vez", () => {
    const plan = { ...e.cifras.plan!, bebida: { ...e.cifras.plan!.bebida, banda: "alta" as const } };
    render(<Revision datos={{ ...datos, version: { ...datos.version!, cifras: { ...e.cifras, plan } } }} />);
    const cifras = screen.getByRole("heading", { name: "Cifras" }).closest("section")!;
    const fila = within(cifras).getAllByRole("row").find((r) => r.textContent?.startsWith("Cafeína"))!;
    expect(fila.textContent).toContain(CAFEINA_CON_CALOR);
    expect(cifras.textContent!.split("con calor").length - 1).toBe(1);
  });

  it("la pestaña «Chat» (decisión P-2) solo sale si la página le pasa el chat del atleta", () => {
    const { unmount } = render(<Revision datos={datos} />);
    expect(screen.queryByRole("radio", { name: "Chat" })).toBeNull();
    unmount();
    render(<Revision datos={datos} chat={<section aria-label="hilo">el hilo</section>} />);
    expect(screen.getByRole("radio", { name: "Chat" })).toBeTruthy();
    expect(screen.getByLabelText("hilo").textContent).toBe("el hilo");
  });

  it("la tabla de cifras lleva Tomas y Cafeína; las respuestas pintan los productos por su nombre", () => {
    render(<Revision datos={datos} />);
    const cifras = screen.getByRole("heading", { name: "Cifras" }).closest("section")!;
    expect(cifras.textContent).toContain("Tomas");
    expect(cifras.textContent).toContain("desde km 19,5");
    expect(cifras.textContent).toContain("Maurten · Gel 100; Maurten · Gel 100 CAF 100");
  });

  it("✎ en Tomas abre el selector y guarda `respuesta.productos` (versión nueva)", async () => {
    cambiarRespuestaAction.mockReset();
    cambiarRespuestaAction.mockResolvedValue({ ok: true, datos: { informeId: datos.informeId, n: 2, conIa: false } });
    render(<Revision datos={datos} />);
    const cifras = screen.getByRole("heading", { name: "Cifras" }).closest("section")!;
    const fila = within(cifras).getAllByRole("row").find((r) => r.textContent?.startsWith("Tomas"))!;
    fireEvent.click(within(fila).getByRole("button", { name: "✎ resp" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Quitar Maurten · Gel 100 CAF 100" }));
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

  it("«Ideas de hidratos» (A6): la del informe elegida; cambiarla confirma el gasto y abre otra versión", async () => {
    const MIA = "00000000-0000-4000-8000-0000000000b1";
    const OTRA = "00000000-0000-4000-8000-0000000000b2";
    cambiarBibliotecaAction.mockReset();
    cambiarBibliotecaAction.mockResolvedValue({ ok: true, datos: { informeId: datos.informeId, n: 2, conIa: false } });
    const bibliotecas = { opciones: [{ id: MIA, nombre: "Mía", version: 3, por_defecto: true }, { id: OTRA, nombre: "Otra", version: 1, por_defecto: false }], elegida: OTRA };
    render(<Revision datos={{ ...datos, bibliotecas }} />);
    const cifras = screen.getByRole("heading", { name: "Cifras" }).closest("section")!;
    const selector = within(cifras).getByLabelText("Ideas de hidratos") as HTMLSelectElement;
    expect(selector.value).toBe(OTRA);
    expect(within(cifras).queryByRole("button", { name: "Cambiar y regenerar" })).toBeNull();
    fireEvent.change(selector, { target: { value: "" } });
    fireEvent.click(within(cifras).getByRole("button", { name: "Cambiar y regenerar" }));
    expect(cambiarBibliotecaAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Generar" }));
    await vi.waitFor(() => expect(cambiarBibliotecaAction).toHaveBeenCalledWith(datos.informeId, null));
  });

  it("«Ideas de hidratos»: sin bibliotecas o sin poder editar, no sale", () => {
    const bibliotecas = { opciones: [{ id: "00000000-0000-4000-8000-0000000000b1", nombre: "Mía", version: 3, por_defecto: true }], elegida: null };
    const { unmount } = render(<Revision datos={datos} />);
    expect(screen.queryByLabelText("Ideas de hidratos")).toBeNull();
    unmount();
    render(<Revision datos={{ ...datos, bibliotecas, version: { ...datos.version!, editable: false, estado: "aprobada" } }} />);
    expect(screen.queryByLabelText("Ideas de hidratos")).toBeNull();
  });

  it("los productos de la respuesta, en una línea", () => {
    expect(textoDeLosProductos([{ ref: ID_GEL }, { libre: { tipo: "gel", nombre: null, hidratos_g: 20, cafeina_mg: 0, sodio_mg: null } }], CATALOGO_DE_MUESTRA)).toBe("Maurten · Gel 100; gel (20 g, de su envase)");
    expect(textoDeLosProductos([])).toBe("ninguno");
  });
});

describe("el ⚙ de los parámetros: cada editable con su rótulo (etiquetas.ts), nunca su clave en snake_case", () => {
  it("todos los de `parametrosEditables` tienen el suyo, y ninguno lleva «_»", () => {
    const todos = IDS_DE_REGLA.flatMap((r) => parametrosEditables(r, null));
    expect(todos.length).toBeGreaterThan(20);
    for (const p of todos) {
      expect(PARAMETRO[`${p.regla}.${p.clave}`], `${p.regla}.${p.clave}`).toBeTruthy();
      expect(etiquetaDelParametro(p.regla, p.clave)).not.toContain("_");
    }
    // Los nuevos de pc-reglas-1.2: los pasos, el plan B, el agua de las tomas y el calentamiento.
    expect(etiquetaDelParametro("R8", "pasos_cada_km")).toBe("Pasos cada (km)");
    expect(etiquetaDelParametro("TM", "acercar_al_agua_min")).toBe("Acercar la toma al agua (min)");
    expect(etiquetaDelParametro("CA", "calor_factor")).toBe("Calentamiento con calor (factor)");
  });
});

/* ── La generación colgada, «Reintentar» y «Nueva versión» (30-nov) ──────── */

describe("la versión que se genera, la fallida y la entregada", () => {
  const e = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-30", productos: CATALOGO_DE_MUESTRA });
  const ID = "0316f32f-55cb-4f2a-8c12-bfa98d4c3145";
  const base = {
    informeId: ID,
    tipo: "personal",
    d7Aplica: true,
    correo: null,
    hoy: "2026-11-30",
    fase: "generando",
    para: "Carla",
    entrenador: "Club de Prueba",
    carrera: { id: "cat-valencia", nombre: "Maratón", fecha: "2026-12-06", ciudad: "Valencia" },
    dias: 6,
    versiones: [],
    version: { n: 4, estado: "generando", motivo: "solicitud", editable: false, foto: null, cifras: null, respuestas: {}, cambios: null, comparacion: null, error: null, colgada: false },
    secciones: [],
    sinDatos: [],
    conflictos: [],
    rechazos: {},
    enmiendasVigentes: [],
    entregada: 3,
    editables: [],
    ocultables: [],
    marcadores: [],
    solicitud: null,
    rechazo: null,
    canales: [{ canal: "pdf", disponible: true, motivo: null }],
    d7Defecto: "revisar",
    historial: [],
    nota: "",
    topes: { texto: 1200, nota: 600 },
    parametros: {},
    validador: null,
    material: null,
    imprimir: 3,
    pdfEntregado: true,
    productos: CATALOGO_DE_MUESTRA,
  } as unknown as DatosDeLaRevision;
  const con = (version: Partial<NonNullable<DatosDeLaRevision["version"]>>, o: Partial<DatosDeLaRevision> = {}) => ({ ...base, ...o, version: { ...base.version!, ...version } }) as DatosDeLaRevision;

  it("mientras se genera: «Generando…», sin botones que gasten, y vuelve a mirar cada pocos segundos", () => {
    vi.useFakeTimers();
    refrescar.mockReset();
    try {
      const { unmount } = render(<Revision datos={base} />);
      expect(screen.getAllByText("Generando…").length).toBeGreaterThan(0);
      expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Regenerar" })).toBeNull();
      vi.advanceTimersByTime(CADA_CUANTO_MIRAR_MS * 2 + 10);
      expect(refrescar).toHaveBeenCalledTimes(2);
      unmount();
      vi.advanceTimersByTime(CADA_CUANTO_MIRAR_MS * 2);
      expect(refrescar).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("COLGADA (la v4 de Carla): dice por qué y ofrece «Reintentar», que confirma el gasto y reintenta esa versión", async () => {
    refrescar.mockReset();
    reintentarAction.mockReset().mockResolvedValue({ ok: true, datos: { informeId: ID, n: 5, conIa: true, enCurso: true } });
    render(<Revision datos={con({ colgada: true }, { fase: "error" })} />);
    expect(screen.getAllByText(/se dio por perdida/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Reintentar" })[0]!);
    expect(reintentarAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain(COSTE_DE_REGENERAR);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Generar" }));
    await vi.waitFor(() => expect(reintentarAction).toHaveBeenCalledWith(ID, 4));
    // Una colgada ya no se vuelve a pedir sola.
    expect(refrescar).not.toHaveBeenCalled();
  });

  it("en ERROR: el motivo en llano (no el código) y «Reintentar»", () => {
    render(<Revision datos={con({ estado: "error", error: "guardar:informes_carrera_versiones_cifras_check" }, { fase: "error" })} />);
    expect(screen.getAllByText("La base no la guardó (informes_carrera_versiones_cifras_check).").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Reintentar" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Descartar" })).toBeNull();
  });

  it("ENTREGADA y sin nada abierto encima: «Nueva versión» lleva al formulario con lo entregado; con algo abierto, no", () => {
    const entregada = con({ n: 3, estado: "entregada", foto: e.entradas.carrera!, cifras: e.cifras, respuestas: e.entradas.respuestas }, { fase: "entregado", secciones: e.secciones });
    const { unmount } = render(<Revision datos={entregada} />);
    expect(screen.getAllByText("Nueva versión")[0]!.closest("a")!.getAttribute("href")).toBe(`/competiciones/nuevo?desde=${ID}`);
    unmount();
    render(<Revision datos={{ ...entregada, fase: "borrador" } as DatosDeLaRevision} />);
    expect(screen.queryByText("Nueva versión")).toBeNull();
  });
});
