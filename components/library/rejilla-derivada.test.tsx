// @vitest-environment jsdom

/**
 * LA PANTALLA DE UN NIVEL (P6), pintada desde sus peldaños reales (fixture del
 * SELECT del 15-oct) con el motor de verdad: las casillas del §4 de
 * `docs/specs/rejilla-derivada/propuesta.md` tal como se ven, una casilla vacía
 * que no dice nada, y tocar una casilla abre la única puerta de escribir con su
 * texto, su origen y las demás de su columna.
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
import { RejillaDerivada, TablaDerivada } from "./rejilla-derivada";

const carreraN10 = rejillaDeNivel(celdaFija("carrera", "Z4", "desarrollo_progresion"), 10);
const nadoN10 = rejillaDeNivel(celdaFija("natacion", "Z6", "desarrollo_habilidad"), 10);

function fila(n: number): HTMLElement {
  const tr = document.querySelector(`tr[data-peldano="${n}"]`);
  if (!tr) throw new Error(`no hay fila #${n}`);
  return tr as HTMLElement;
}
function casilla(n: number, columna: string): HTMLElement {
  const td = fila(n).querySelector(`td[data-columna="${columna}"]`);
  if (!td) throw new Error(`no hay casilla #${n} ${columna}`);
  return td as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("carrera · Z4 · desarrollo_progresion · N10 — la tabla del §4", () => {
  it("las filas son SUS peldaños en SU orden, y las columnas −vol · −dens · tuyo · +dens · +vol", () => {
    render(<TablaDerivada vista={carreraN10} onTocar={vi.fn()} />);
    const filas = [...document.querySelectorAll("tbody tr")].map((tr) => tr.getAttribute("data-peldano"));
    expect(filas).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    const cabeceras = within(screen.getByTestId("rejilla-derivada"))
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(cabeceras).toEqual(["#", "−vol", "−dens", "tuyo", "+dens", "+vol"]);
    // Todos son suyos en esta celda: ninguna marca «máquina».
    expect(screen.queryByText("máquina")).toBeNull();
  });

  it("#1, casilla a casilla", () => {
    render(<TablaDerivada vista={carreraN10} onTocar={vi.fn()} />);
    expect(casilla(1, "menos_vol").textContent).toBe("5x4’Z4 r=2’Z1N8·#2");
    expect(casilla(1, "menos_dens").textContent).toBe("7x3’30Z4 r=1’45Z1nueva");
    expect(casilla(1, "tuyo").textContent).toBe("6x4’Z4 r=2’Z1");
    // El descanso va al compás de la pieza (17-oct): sus escaleras lo dejaban
    // fijo, así que estas ya no coinciden con un peldaño suyo.
    expect(casilla(1, "mas_dens").textContent).toBe("5x5’Z4 r=2’30Z1nueva");
    expect(casilla(1, "mas_vol").textContent).toBe("6x5’Z4 r=2’30Z1nueva");
    // Coincide con un peldaño suyo DEL MISMO nivel: se pinta «#4», no «nueva».
    expect(casilla(3, "mas_dens").textContent).toBe("3x10’Z4 r=3’Z1#4");
  });

  it("cada casilla con algo es un botón (la diana táctil la pone la clase min-h-11)", () => {
    render(<TablaDerivada vista={carreraN10} onTocar={vi.fn()} />);
    for (const col of ["menos_vol", "menos_dens", "tuyo", "mas_dens", "mas_vol"]) {
      const b = within(casilla(1, col)).getByRole("button");
      expect(b.className).toContain("min-h-11");
    }
  });
});

describe("una casilla sin derivada queda VACÍA y MUDA", () => {
  it("natación · Z6 · N10 #1 +dens: ni texto ni botón", () => {
    render(<TablaDerivada vista={nadoN10} onTocar={vi.fn()} />);
    const td = casilla(1, "mas_dens");
    expect(td.textContent).toBe("");
    expect(td.querySelector("button")).toBeNull();
    // Y la fila no se queda vacía: el resto sí está.
    expect(casilla(1, "menos_vol").textContent).toContain("N9·#1");
  });
});

describe("los de máquina llevan su marca corta", () => {
  it("una fila de máquina dice «máquina» y una suya no", () => {
    const vista = rejillaDeNivel(celdaFija("carrera", "Z3", "desarrollo_activar"), 1);
    render(<TablaDerivada vista={vista} onTocar={vi.fn()} />);
    expect(within(fila(1)).getByText("máquina")).toBeTruthy();
    expect(within(fila(10)).queryByText("máquina")).toBeNull();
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
    await waitFor(() => expect(screen.getByTestId("rejilla-derivada")).toBeTruthy());
    expect(leerRejillaDerivada).toHaveBeenCalledWith({
      discipline_code: "carrera",
      zone_code: "Z4",
      objective_code: "desarrollo_progresion",
      nivel: 10,
    });

    fireEvent.click(within(casilla(1, "menos_dens")).getByRole("button"));
    expect(abrir).toHaveBeenCalledTimes(1);
    const peticion = abrir.mock.calls[0]![0];
    expect(peticion.texto).toBe("7x3’30Z4 r=1’45Z1");
    expect(peticion.origen).toBe("propuesta");
    expect(peticion.coordenada).toMatchObject({ disciplina: "carrera", zona: "Z4", nivel: 10, blockId: 30 });
    expect(peticion.casilla.eje).toBe("−dens");
    expect(peticion.casilla.de).toEqual({ indice: 1, texto: "6x4’Z4 r=2’Z1" });
    expect(peticion.casilla.delEje[0]).toBe("7x3’30Z4 r=1’45Z1");
    expect(peticion.casilla.delEje).toEqual(carreraN10.filas[0]!.derivadas.menos_dens.map((d) => d.texto));
    // Las «nuevas» (sin referencia) viajan aparte: solo ésas se pueden descartar.
    expect(peticion.casilla.nuevas).toContain("7x3’30Z4 r=1’45Z1");
  });

  it("tocar «tuyo» abre SU texto para editarlo, firmado como suyo", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: true, data: carreraN10 });
    render(<RejillaDerivada coordenada={coordenada} />);
    await waitFor(() => expect(screen.getByTestId("rejilla-derivada")).toBeTruthy());
    fireEvent.click(within(casilla(3, "tuyo")).getByRole("button"));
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
    await waitFor(() => expect(screen.getByTestId("rejilla-derivada")).toBeTruthy());
    // +dens de #3 es su N10·#4: se encadena ESE peldaño, con su nivel.
    fireEvent.click(within(casilla(3, "mas_dens")).getByRole("button"));
    expect(onEncadenar).toHaveBeenCalledTimes(1);
    expect(onEncadenar.mock.calls[0]![0]).toMatchObject({ nivel: 10, texto: "3x10’Z4 r=3’Z1" });
    expect(abrir).not.toHaveBeenCalled();
    // Una «nueva» no es un peldaño: abre la puerta de escribir.
    fireEvent.click(within(casilla(1, "mas_vol")).getByRole("button"));
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("un fallo de lectura se dice; no se pinta como un nivel vacío", async () => {
    leerRejillaDerivada.mockResolvedValue({ ok: false, error: "No se ha podido leer la celda. La consulta falló." });
    render(<RejillaDerivada coordenada={coordenada} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(/La consulta falló/)).toBeTruthy();
    expect(screen.queryByTestId("rejilla-derivada")).toBeNull();
  });
});

describe("iPad apaisado con el copiloto acoplado: la tabla rueda en su caja con cabecera y «#» fijas", () => {
  it("la caja rueda en las dos direcciones; la cabecera es sticky arriba y la columna # sticky a la izquierda", () => {
    render(<TablaDerivada vista={carreraN10} onTocar={vi.fn()} />);
    const caja = screen.getByTestId("rejilla-scroll");
    expect(caja.className).toContain("overflow-auto");
    expect(caja.className).toMatch(/max-h-/);
    const cabeceras = within(screen.getByTestId("rejilla-derivada")).getAllByRole("columnheader");
    for (const th of cabeceras) expect(th.className).toMatch(/\bsticky\b.*\btop-0\b/);
    // La esquina (#) es fija en las dos direcciones y va por encima.
    expect(cabeceras[0]!.className).toContain("left-0");
    expect(cabeceras[0]!.className).toContain("z-30");
    const filaUno = within(fila(1)).getByRole("rowheader");
    expect(filaUno.className).toMatch(/\bsticky\b.*\bleft-0\b/);
    // Sin color de fondo, lo que rueda por debajo se transparentaría.
    expect(filaUno.className).toContain("bg-background");
  });
});

describe("«Rehacer» en las filas de máquina (P7)", () => {
  const activarN1 = rejillaDeNivel(celdaFija("carrera", "Z3", "desarrollo_activar"), 1);
  const maquinas = activarN1.filas.filter((f) => f.maquina);
  const [uno, dos] = maquinas;

  it("la de máquina rehacible lleva «Rehacer» (≥44 px); la que está en uso lleva «en uso» y ninguna acción", () => {
    const onPedir = vi.fn();
    render(
      <TablaDerivada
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
    expect(within(fila(dos!.variation_index)).getByText("en uso")).toBeTruthy();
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
    const previa = document.querySelector(`tr[data-rehacer="${uno!.variation_index}"]`) as HTMLElement;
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
    const previa = document.querySelector(`tr[data-rehacer="${uno!.variation_index}"]`) as HTMLElement;
    fireEvent.click(within(previa).getByRole("button", { name: "Rehacer" }));
    await waitFor(() => expect(avisos.error).toHaveBeenCalledWith(FALTA));
  });
});
