// @vitest-environment jsdom

/**
 * EL CARTEL DE CRECER LA REJILLA: que diga la verdad y que no escriba de más.
 *
 * Lo que estas pruebas vigilan no es el maquetado, es la CADENA de frenos:
 *   · abrir el cartel no llama al generador ni escribe nada;
 *   · no se ofrece pedir más casillas de las que caben en la celda (la espina
 *     está capada a diez y el 64% del catálogo ya está en el tope);
 *   · lo que no pasa la verificación no sale marcado para escribirse;
 *   · el texto que él ve antes de pulsar dice CUÁNTOS peldaños se escriben, con
 *     qué números y cómo se deshace.
 *
 * Las tres acciones son de servidor y van mockeadas: lo que se comprueba es CON
 * QUÉ se llaman y CUÁNDO, que es justamente lo que no se ve desde el servidor.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import type {
  CrecimientoPropuesto,
  PlanDeCrecimiento,
} from "@/app/(app)/library/cell-matrix-write-actions";

const planDeCrecimiento = vi.fn();
const proponerCrecimiento = vi.fn();
const escribirCrecimiento = vi.fn();
vi.mock("@/app/(app)/library/cell-matrix-write-actions", () => ({
  planDeCrecimiento: (...args: unknown[]) => planDeCrecimiento(...args),
  proponerCrecimiento: (...args: unknown[]) => proponerCrecimiento(...args),
  escribirCrecimiento: (...args: unknown[]) => escribirCrecimiento(...args),
}));

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { CrecerRejillaDialog } from "./crecer-rejilla-dialog";

/* -------------------------------------------------------------------------- */

const COORDENADA = {
  blockId: 215,
  disciplina: "ciclismo" as const,
  zona: "Z7",
  objetivo: "desarrollo_generico",
  objetivoNombre: "Genérico",
  nivel: 1,
};

/** Su ciclismo·Z7·N1 real (bloque 215): 9 peldaños, así que queda UN sitio. */
function plan(overrides: Partial<PlanDeCrecimiento> = {}): PlanDeCrecimiento {
  return {
    coordenada: COORDENADA,
    titulo: "Progresar la fila 2 a lo largo del eje de volumen",
    unidad: "s",
    casillas: [
      { fila: 2, col: 4, volumen: 360, notacion: '8x45"Z7' },
      { fila: 2, col: 5, volumen: 405, notacion: '8x50"Z7' },
      { fila: 2, col: 6, volumen: 450, notacion: '9x50"Z7' },
    ],
    fuera: [{ fila: 2, col: 1, motivo: 'pediría trozos de 20" y el más corto de esta celda son 40"' }],
    peldanosActuales: 9,
    plazasLibres: 1,
    procedenciaDelTope: "la espina de una celda son 10 peldaños",
    avisosDeLaDosis: [],
    ...overrides,
  };
}

function propuesta(overrides: Partial<CrecimientoPropuesto> = {}): CrecimientoPropuesto {
  return {
    coordenada: COORDENADA,
    titulo: "Progresar la fila 2 a lo largo del eje de volumen",
    unidad: "s",
    casillas: [
      {
        fila: 2,
        col: 4,
        volumen: 360,
        forma: '8x45"Z7',
        texto: '8x45"Z7 r=1\'Z1',
        violaciones: [],
        avisos: [],
      },
    ],
    fuera: [],
    avisos: [],
    peldanosActuales: 9,
    plazasLibres: 1,
    procedenciaDelTope: "la espina de una celda son 10 peldaños",
    faltantes: 0,
    rationale: "Recupero atado a la longitud de la pieza.",
    ...overrides,
  };
}

function montar(peticion: Parameters<typeof CrecerRejillaDialog>[0]["peticion"] = { modo: "fila", fila: 2 }) {
  const onCerrar = vi.fn();
  const onEscrito = vi.fn();
  render(
    <CrecerRejillaDialog
      workoutId={658}
      peticion={peticion}
      onCerrar={onCerrar}
      onEscrito={onEscrito}
    />,
  );
  return { onCerrar, onEscrito };
}

beforeEach(() => {
  planDeCrecimiento.mockReset();
  proponerCrecimiento.mockReset();
  escribirCrecimiento.mockReset();
  avisos.success.mockReset();
  avisos.error.mockReset();
});

/* ========================================================================== */

describe("CrecerRejillaDialog — el plan, antes de gastar un token", () => {
  it("abrir el cartel NO llama al generador ni escribe nada", async () => {
    planDeCrecimiento.mockResolvedValue({ ok: true, data: plan() });
    montar();
    await screen.findByText(/Se le van a pedir al generador/);

    expect(planDeCrecimiento).toHaveBeenCalledTimes(1);
    expect(proponerCrecimiento).not.toHaveBeenCalled();
    expect(escribirCrecimiento).not.toHaveBeenCalled();
  });

  it("NO SE OFRECE PEDIR MÁS DE LAS QUE CABEN: con un sitio libre sale una marcada", async () => {
    // Su ciclismo·Z7·N1 tiene 9 peldaños. La fila propone tres casillas y solo
    // cabe una: marcarlas las tres sería un botón que ya se sabe que falla.
    planDeCrecimiento.mockResolvedValue({ ok: true, data: plan() });
    montar();
    await screen.findByText(/Se le van a pedir al generador/);

    const marcadas = screen
      .getAllByRole("checkbox")
      .filter((c) => (c as HTMLInputElement).checked);
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(marcadas).toHaveLength(1);
    // Y se dice, con las dos cifras.
    expect(screen.getByText(/La rejilla propone 3/)).toBeTruthy();
    expect(screen.getByText(/queda 1 sitio/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Generar la casilla/ })).toBeTruthy();
  });

  it("marcar de más FRENA el botón y dice por qué, en vez de dejar que falle luego", async () => {
    planDeCrecimiento.mockResolvedValue({ ok: true, data: plan() });
    montar();
    await screen.findByText(/Se le van a pedir al generador/);

    const casillas = screen.getAllByRole("checkbox") as HTMLInputElement[];
    fireEvent.click(casillas.find((c) => !c.checked)!);

    await waitFor(() => expect(screen.getByText(/desmarca alguna/)).toBeTruthy());
    const generar = screen.getByRole("button", { name: /Generar/ }) as HTMLButtonElement;
    expect(generar.disabled).toBe(true);
    expect(proponerCrecimiento).not.toHaveBeenCalled();
  });

  it("generar manda SOLO las marcadas, no todas las que propone la rejilla", async () => {
    planDeCrecimiento.mockResolvedValue({ ok: true, data: plan() });
    proponerCrecimiento.mockResolvedValue({ ok: true, data: propuesta() });
    montar();
    await screen.findByText(/Se le van a pedir al generador/);

    fireEvent.click(screen.getByRole("button", { name: /Generar la casilla/ }));

    await waitFor(() => expect(proponerCrecimiento).toHaveBeenCalled());
    expect(proponerCrecimiento.mock.calls[0]![0]).toMatchObject({
      workout_id: 658,
      modo: "fila",
      fila: 2,
      solo: [{ fila: 2, col: 4 }],
    });
    // Generar sigue sin escribir.
    expect(escribirCrecimiento).not.toHaveBeenCalled();
  });

  it("cuando el plan dice que NO, se enseña el motivo entero y no hay botón de generar", async () => {
    planDeCrecimiento.mockResolvedValue({
      ok: false,
      error: "Esta celda ya tiene sus 10 peldaños y no cabe ninguno más.",
    });
    montar();

    await screen.findByText(/ya tiene sus 10 peldaños/);
    expect(screen.queryByRole("button", { name: /Generar/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Cerrar/ })).toBeTruthy();
  });
});

describe("CrecerRejillaDialog — la propuesta y el cartel de escribir", () => {
  async function llegarAPropuesta(p = propuesta()) {
    planDeCrecimiento.mockResolvedValue({ ok: true, data: plan() });
    proponerCrecimiento.mockResolvedValue({ ok: true, data: p });
    const r = montar();
    await screen.findByText(/Se le van a pedir al generador/);
    fireEvent.click(screen.getByRole("button", { name: /Generar la casilla/ }));
    await screen.findByText(/Todavía no se ha guardado nada/);
    return r;
  }

  it("EL CARTEL dice cuántos peldaños se escriben, con qué números y cómo se deshace", async () => {
    await llegarAPropuesta();
    // 9 peldaños hoy → el nuevo es el 10.
    expect(screen.getByText(/Se escriben/)).toBeTruthy();
    const cartel = screen.getByText(/Se escriben/).textContent ?? "";
    expect(cartel).toContain("10");
    expect(cartel).toContain("No se toca ninguno de los que ya tienes");
    expect(cartel).toContain("borrar esos peldaños uno a uno");
    expect(screen.getByRole("button", { name: /Sí, escribir el peldaño/ })).toBeTruthy();
  });

  it("una casilla con VIOLACIONES no sale marcada, se enseña aparte y no se puede escribir", async () => {
    await llegarAPropuesta(
      propuesta({
        casillas: [
          {
            fila: 2,
            col: 4,
            volumen: 360,
            forma: '8x45"Z7',
            texto: '10x25Z8 c/45"',
            violaciones: ["continuidad 0.100 fuera de su fila ≈0.083"],
            avisos: [],
          },
        ],
      }),
    );

    expect(screen.getByText(/no se puede escribir/)).toBeTruthy();
    expect(screen.getByText(/continuidad 0.100 fuera de su fila/)).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    const boton = screen.getByRole("button", { name: /escribir/i }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(screen.getByText(/No has marcado ninguna/)).toBeTruthy();
  });

  it("escribir manda EXACTAMENTE los textos que él acaba de ver", async () => {
    escribirCrecimiento.mockResolvedValue({
      ok: true,
      data: {
        escritas: 1,
        peldanos: [{ workout_id: 9001, variation_index: 10, texto: '8x45"Z7 r=1\'Z1' }],
        rechazadas: [],
      },
    });
    const { onEscrito } = await llegarAPropuesta();

    fireEvent.click(screen.getByRole("button", { name: /Sí, escribir el peldaño/ }));

    await waitFor(() => expect(escribirCrecimiento).toHaveBeenCalled());
    expect(escribirCrecimiento.mock.calls[0]![0]).toMatchObject({
      workout_id: 658,
      modo: "fila",
      fila: 2,
      casillas: [{ fila: 2, col: 4, texto: '8x45"Z7 r=1\'Z1' }],
    });
    await waitFor(() => expect(onEscrito).toHaveBeenCalled());
    // El aviso dice el índice del peldaño nuevo: es lo que hay que borrar para
    // deshacerlo.
    expect(avisos.success.mock.calls[0]![0]).toContain("10");
  });

  it("un fallo al escribir NO se cuenta como guardado", async () => {
    escribirCrecimiento.mockResolvedValue({
      ok: false,
      error: "La escritura del peldaño 10 no ha afectado a ninguna fila.",
    });
    const { onEscrito } = await llegarAPropuesta();

    fireEvent.click(screen.getByRole("button", { name: /Sí, escribir el peldaño/ }));

    await waitFor(() => expect(avisos.error).toHaveBeenCalled());
    expect(avisos.error.mock.calls[0]![0]).toContain("no ha afectado a ninguna fila");
    expect(avisos.success).not.toHaveBeenCalled();
    expect(onEscrito).not.toHaveBeenCalled();
  });
});
