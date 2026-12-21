// @vitest-environment jsdom

/**
 * LOS PELDAÑOS DE UN NIVEL, COMO TARJETAS (P6; tarjetas desde la fase 7),
 * pintados desde sus peldaños reales (fixture del SELECT del 15-oct) con el
 * motor de verdad: las variantes del §4 de `docs/specs/rejilla-derivada/
 * propuesta.md` al abrir una tarjeta, una variante vacía que dice por qué, las
 * etiquetas de un solo sistema, y tocar una variante abre la única puerta de
 * escribir con su texto, su origen y las demás de su columna.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const leerRejillaDerivada = vi.fn();
vi.mock("@/app/(app)/library/rejilla-derivada-actions", () => ({
  leerRejillaDerivada: (...a: unknown[]) => leerRejillaDerivada(...a),
}));
const abrir = vi.fn();
vi.mock("@/components/library/escribir-entreno-context", () => ({
  useEscribirEntreno: () => ({ abrir }),
}));
const previsualizarRehacerMaquina = vi.fn();
const rehacerPeldanosDeMaquina = vi.fn();
const deshacerRehacerMaquina = vi.fn();
vi.mock("@/app/(app)/library/rehacer-maquina-actions", () => ({
  previsualizarRehacerMaquina: (...a: unknown[]) => previsualizarRehacerMaquina(...a),
  rehacerPeldanosDeMaquina: (...a: unknown[]) => rehacerPeldanosDeMaquina(...a),
  deshacerRehacerMaquina: (...a: unknown[]) => deshacerRehacerMaquina(...a),
}));
const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { celdaFija } from "@/lib/library/derivar/oraculo-fixture";
import { rejillaDeNivel } from "@/lib/library/rejilla-derivada";
import { RejillaDerivada, TarjetasDelNivel } from "./rejilla-derivada";

const carreraN10 = rejillaDeNivel(celdaFija("carrera", "Z4", "desarrollo_progresion"), 10);
const nadoN10 = rejillaDeNivel(celdaFija("natacion", "Z6", "desarrollo_habilidad"), 10);

function fila(n: number): HTMLElement {
  const li = document.querySelector(`li[data-peldano="${n}"]`);
  if (!li) throw new Error(`no hay tarjeta #${n}`);
  return li as HTMLElement;
}
/** Abre la tarjeta #n (tocar su texto) si no está abierta. */
function abrirTarjeta(n: number): void {
  if (fila(n).querySelector('[data-testid="variantes"]')) return;
  const texto = [...fila(n).querySelectorAll("button")].find((b) => b.hasAttribute("aria-expanded") && b.textContent !== "Rehacer");
  if (!texto) throw new Error(`la tarjeta #${n} no se abre`);
  fireEvent.click(texto);
}
/** La variante de una columna de la tarjeta #n (la abre si hace falta). */
function casilla(n: number, columna: string): HTMLElement {
  abrirTarjeta(n);
  const el = fila(n).querySelector(`[data-columna="${columna}"]`);
  if (!el) throw new Error(`no hay variante #${n} ${columna}`);
  return el as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("carrera · Z4 · desarrollo_progresion · N10 — las tarjetas del §4", () => {
  it("una tarjeta por peldaño, en SU orden, con su etiqueta de un solo sistema", () => {
    render(<TarjetasDelNivel vista={carreraN10} onTocar={vi.fn()} />);
    const tarjetas = [...document.querySelectorAll("li[data-peldano]")].map((li) => li.getAttribute("data-peldano"));
    expect(tarjetas).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    // Todos son suyos en esta celda: todos «Tuyo», ninguno «De la máquina».
    expect(screen.getAllByText("Tuyo")).toHaveLength(10);
    expect(screen.queryByText("De la máquina")).toBeNull();
    // Las variantes no se ven hasta abrir la tarjeta.
    expect(screen.queryByTestId("variantes")).toBeNull();
    expect(within(fila(1)).getByText("6x4’Z4 r=2’Z1")).toBeTruthy();
  });

  it("al abrir #1 salen sus cuatro variantes, una a una", () => {
    render(<TarjetasDelNivel vista={carreraN10} onTocar={vi.fn()} />);
    // −vol y +vol con el generador nuevo (21-dic): `5x4’` sería −17 % (más del
    // 15 %) y `6x3’30` se queda por debajo de su N9, así que la −vol dice por qué.
    expect(casilla(1, "menos_vol").textContent).toContain("No cabe en N10");
    expect(casilla(1, "menos_dens").textContent).toBe("−densNuevo6x4’Z4 r=2’30Z1");
    // El descanso va al compás de la pieza (17-oct): sus escaleras lo dejaban
    // fijo, así que estas ya no coinciden con un peldaño suyo.
    expect(casilla(1, "mas_dens").textContent).toBe("+densNuevo6x4’Z4 r=1’30Z1");
    expect(casilla(1, "mas_vol").textContent).toBe("+volNuevo6x4’30Z4 r=2’15Z1");
    // Coincide con un peldaño suyo de otro nivel: se pinta su referencia, no «Nuevo».
    // (La +dens de #3 ya no es su #4 `3x10’ r=3’`: desde el 20-dic la densidad
    // no cambia el volumen; mueve el descanso: `4x7’ r=1’30`.)
    expect(casilla(3, "mas_dens").textContent).toBe("+densNuevo4x7’Z4 r=1’30Z1");
    expect(casilla(10, "menos_vol").textContent).toBe("−volN9·#1050’Z4");
  });

  it("cada variante y el texto de la tarjeta son botones de ≥44 px", () => {
    render(<TarjetasDelNivel vista={carreraN10} onTocar={vi.fn()} />);
    // #3 tiene las cuatro (la −vol de #1 está vacía y dice por qué).
    for (const col of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"]) {
      const b = casilla(3, col);
      expect(b.tagName).toBe("BUTTON");
      expect(b.className).toContain("min-h-11");
    }
    for (const b of within(fila(1)).getAllByRole("button")) expect(b.className).toContain("min-h-11");
  });
});

describe("una variante sin derivada queda vacía, pero dice por qué", () => {
  it("natación · Z6 · N10 #1 +dens: sin botón, con su porqué", () => {
    render(<TarjetasDelNivel vista={nadoN10} onTocar={vi.fn()} />);
    const vacia = casilla(1, "mas_dens");
    expect(vacia.querySelector("button")).toBeNull();
    expect(vacia.hasAttribute("data-vacia")).toBe(true);
    expect(vacia.textContent).toBe(`+dens${nadoN10.filas[0]!.porQueVacia.mas_dens}`);
    expect(nadoN10.filas[0]!.porQueVacia.mas_dens).toBeTruthy();
    // Y la tarjeta no se queda vacía: el resto sí está.
    expect(casilla(1, "menos_vol").textContent).toContain("N9·#1");
  });
});

describe("las etiquetas: de la máquina, en uso, bloqueado", () => {
  it("una de máquina dice «De la máquina» y una suya «Tuyo»", () => {
    const vista = rejillaDeNivel(celdaFija("carrera", "Z3", "desarrollo_activar"), 1);
    render(<TarjetasDelNivel vista={vista} onTocar={vi.fn()} />);
    expect(within(fila(1)).getByText("De la máquina")).toBeTruthy();
    expect(within(fila(10)).getByText("Tuyo")).toBeTruthy();
    expect(within(fila(10)).queryByText("De la máquina")).toBeNull();
  });

  it("en uso y con candado llevan su etiqueta", () => {
    const celda = celdaFija("carrera", "Z4", "desarrollo_progresion");
    const [uno, dos] = celda.peldanos.filter((p) => p.nivel === 10).sort((a, b) => a.variation_index - b.variation_index);
    const vista = rejillaDeNivel(celda, 10, { enUso: new Set([uno!.workout_id]), bloqueados: new Set([dos!.workout_id]) });
    render(<TarjetasDelNivel vista={vista} onTocar={vi.fn()} />);
    expect(within(fila(uno!.variation_index)).getByText("En uso")).toBeTruthy();
    expect(within(fila(dos!.variation_index)).getByText("Bloqueado")).toBeTruthy();
    expect(screen.getAllByText("En uso")).toHaveLength(1);
  });
});

describe("tocar abre «Escribir un entreno» — la única puerta", () => {
  const coordenada = {
    disciplina: "carrera" as const,
    zona: "Z4",
    objetivo: "desarrollo_progresion",
    objetivoNombre: "Progresión",
    nivel: 10,
    blockId: 30,
  };

  it("con el texto de la casilla, de qué peldaño sale y las demás de su columna", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: true, data: carreraN10 });
    render(<RejillaDerivada coordenada={coordenada} />);
    await waitFor(() => expect(screen.getByTestId("tarjetas-del-nivel")).toBeTruthy());
    expect(leerRejillaDerivada).toHaveBeenCalledWith({
      discipline_code: "carrera",
      zone_code: "Z4",
      objective_code: "desarrollo_progresion",
      nivel: 10,
    });

    fireEvent.click(casilla(1, "menos_dens"));
    expect(abrir).toHaveBeenCalledTimes(1);
    const peticion = abrir.mock.calls[0]![0];
    expect(peticion.texto).toBe("6x4’Z4 r=2’30Z1");
    expect(peticion.origen).toBe("propuesta");
    expect(peticion.coordenada).toMatchObject({ disciplina: "carrera", zona: "Z4", nivel: 10, blockId: 30 });
    expect(peticion.casilla.eje).toBe("−dens");
    expect(peticion.casilla.de).toEqual({ indice: 1, texto: "6x4’Z4 r=2’Z1" });
    expect(peticion.casilla.delEje[0]).toBe("6x4’Z4 r=2’30Z1");
    expect(peticion.casilla.delEje).toEqual(carreraN10.filas[0]!.derivadas.menos_dens.map((d) => d.texto));
    // Las «nuevas» (sin referencia) viajan aparte: solo ésas se pueden descartar.
    expect(peticion.casilla.nuevas).toContain("6x4’Z4 r=2’30Z1");
  });

  it("«Editar» abre SU texto para editarlo, firmado como suyo", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: true, data: carreraN10 });
    render(<RejillaDerivada coordenada={coordenada} />);
    await waitFor(() => expect(screen.getByTestId("tarjetas-del-nivel")).toBeTruthy());
    fireEvent.click(within(fila(3)).getByRole("button", { name: "Editar" }));
    const peticion = abrir.mock.calls[0]![0];
    expect(peticion.texto).toBe("4x7’Z4 r=2’Z1");
    expect(peticion.origen).toBe("escrito");
    expect(peticion.casilla).toMatchObject({ eje: "tuyo", de: { indice: 3 }, delEje: [] });
  });

  it("en el modo progresión, tocar un peldaño guardado lo ENCADENA en vez de abrir la puerta", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: true, data: carreraN10 });
    const onEncadenar = vi.fn();
    render(
      <RejillaDerivada
        coordenada={coordenada}
        modo={{ activo: true, orden: new Map(), huella: new Map(), onEncadenar }}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("tarjetas-del-nivel")).toBeTruthy());
    // −vol de #10 es su N9·#10: se encadena ESE peldaño, con su nivel.
    fireEvent.click(fila(10).querySelector('[data-columna="menos_vol"]')!);
    expect(onEncadenar).toHaveBeenCalledTimes(1);
    expect(onEncadenar.mock.calls[0]![0]).toMatchObject({ nivel: 9, texto: "50’Z4" });
    expect(abrir).not.toHaveBeenCalled();
    // Una «nueva» no es un peldaño: abre la puerta de escribir.
    fireEvent.click(fila(1).querySelector('[data-columna="mas_vol"]')!);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("un fallo de lectura se dice; no se pinta como un nivel vacío", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: false, error: "No se ha podido leer la celda. La consulta falló." });
    render(<RejillaDerivada coordenada={coordenada} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(/La consulta falló/)).toBeTruthy();
    expect(screen.queryByTestId("tarjetas-del-nivel")).toBeNull();
  });
});

describe("iPad: las tarjetas van en una columna y en dos a partir de 1024", () => {
  it("rejilla de tarjetas, y la abierta ocupa el ancho entero", () => {
    render(<TarjetasDelNivel vista={carreraN10} onTocar={vi.fn()} />);
    const lista = screen.getByTestId("tarjetas-del-nivel");
    expect(lista.className).toContain("grid-cols-1");
    expect(lista.className).toContain("lg:grid-cols-2");
    abrirTarjeta(2);
    expect(fila(2).className).toContain("lg:col-span-2");
    expect(fila(1).className).not.toContain("lg:col-span-2");
  });
});

describe("«Rehacer» en las filas de máquina (P7)", () => {
  const activarN1 = rejillaDeNivel(celdaFija("carrera", "Z3", "desarrollo_activar"), 1);
  const maquinas = activarN1.filas.filter((f) => f.maquina);
  const [uno, dos] = maquinas;

  it("la de máquina rehacible lleva «Rehacer» (≥44 px); la que está en uso no lleva acción", () => {
    const onPedir = vi.fn();
    render(
      <TarjetasDelNivel
        vista={activarN1}
        onTocar={vi.fn()}
        rehacer={{
          porFila: new Map([
            [uno!.workout_id, { estado: "rehacer" as const, despues: "6x1000Z3" }],
            [dos!.workout_id, { estado: "en_uso" as const, despues: "5x1000Z3" }],
          ]),
          confirmando: null,
          ocupado: false,
          onPedir,
          onConfirmar: vi.fn(),
        }}
      />,
    );
    const b = within(fila(uno!.variation_index)).getByRole("button", { name: "Rehacer" });
    expect(b.className).toContain("min-h-11");
    fireEvent.click(b);
    expect(onPedir).toHaveBeenCalledWith(uno!.workout_id);
    expect(within(fila(dos!.variation_index)).queryByRole("button", { name: "Rehacer" })).toBeNull();
  });

  it("de punta a punta: vista previa en la tabla → rehacer ese → «Deshacer»", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: true, data: activarN1 });
    previsualizarRehacerMaquina.mockResolvedValue({
      ok: true,
      data: { rehacer: [{ workout_id: uno!.workout_id, estado: "rehacer", despues: "6x1000Z3" }], esperan: [] },
    });
    const token = { zona: "Z3", hechas: [{ escrito: {}, sustituido_id: 1 }], saltados: [] };
    rehacerPeldanosDeMaquina.mockResolvedValue({ ok: true, data: token });
    deshacerRehacerMaquina.mockResolvedValue({ ok: true });
    render(
      <RejillaDerivada
        coordenada={{ disciplina: "carrera", zona: "Z3", objetivo: "desarrollo_activar", nivel: 1, blockId: 9 }}
      />,
    );
    const pedir = await within(await waitFor(() => fila(uno!.variation_index))).findByRole("button", { name: "Rehacer" });
    expect(previsualizarRehacerMaquina).toHaveBeenCalledWith({
      discipline_code: "carrera",
      zone_code: "Z3",
      objective_code: "desarrollo_activar",
    });
    fireEvent.click(pedir);
    // La vista previa: lo que hay → lo que saldría, en la misma tabla.
    const previa = document.querySelector(`[data-rehacer="${uno!.variation_index}"]`) as HTMLElement;
    expect(previa.textContent).toContain(uno!.texto);
    expect(previa.textContent).toContain("6x1000Z3");
    expect(rehacerPeldanosDeMaquina).not.toHaveBeenCalled();
    fireEvent.click(within(previa).getByRole("button", { name: "Rehacer" }));
    await waitFor(() =>
      expect(rehacerPeldanosDeMaquina).toHaveBeenCalledWith({
        coord: { discipline_code: "carrera", zone_code: "Z3", objective_code: "desarrollo_activar" },
        workout_ids: [uno!.workout_id],
      }),
    );
    await waitFor(() => expect(avisos.success).toHaveBeenCalled());
    const [, opciones] = avisos.success.mock.calls[0]!;
    opciones.action.onClick();
    await waitFor(() => expect(deshacerRehacerMaquina).toHaveBeenCalledWith(token));
  });

  it("sin la migración del archivo, el mensaje tal cual", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: true, data: activarN1 });
    previsualizarRehacerMaquina.mockResolvedValue({
      ok: true,
      data: { rehacer: [{ workout_id: uno!.workout_id, estado: "rehacer", despues: "6x1000Z3" }], esperan: [] },
    });
    const FALTA = "Falta aplicar la migración de peldaños sustituidos (supabase/migrations/20261015170000_peldanos_sustituidos.sql): sin ella no se puede guardar lo que se sustituye.";
    rehacerPeldanosDeMaquina.mockResolvedValue({ ok: false, error: FALTA });
    render(
      <RejillaDerivada
        coordenada={{ disciplina: "carrera", zona: "Z3", objetivo: "desarrollo_activar", nivel: 1, blockId: 9 }}
      />,
    );
    fireEvent.click(await within(await waitFor(() => fila(uno!.variation_index))).findByRole("button", { name: "Rehacer" }));
    const previa = document.querySelector(`[data-rehacer="${uno!.variation_index}"]`) as HTMLElement;
    fireEvent.click(within(previa).getByRole("button", { name: "Rehacer" }));
    await waitFor(() => expect(avisos.error).toHaveBeenCalledWith(FALTA));
  });
});
