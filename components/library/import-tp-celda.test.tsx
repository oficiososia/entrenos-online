import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * QUE SE VEA EN PANTALLA que el título decía el objetivo DOS VECES.
 *
 * El caso que lo hace necesario son sus dos exports del 2026-08-24: 98 títulos
 * con `M.` delante y, en 66 de ellos, un `D.A` de copiar y pegar detrás.
 * Manda el prefijo — pero si eso pasa en silencio, él contesta el desplegable
 * sobre «M» sin enterarse de que el mismo título ponía «D.A», y el día que
 * alguien mire el diff no habrá forma de saber por qué fueron a esa celda.
 *
 * Se prueban los DOS sitios donde tiene que salir, porque son momentos
 * distintos y el primero es el que más importa:
 *
 *   · con el objetivo SIN confirmar → no hay celda que pintar, solo el
 *     desplegable. Es ANTES de decidir, así que es donde tiene que leerlo.
 *   · con el objetivo ya confirmado → en la celda, agrupado y con su recuento.
 */

const pasadaEnSecoPorTitulo = vi.fn();
const importarPorTitulo = vi.fn();

vi.mock("@/app/(app)/library/import-tp-actions", () => ({
  pasadaEnSecoPorTitulo: (...a: unknown[]) => pasadaEnSecoPorTitulo(...a),
  importarPorTitulo: (...a: unknown[]) => importarPorTitulo(...a),
}));

const { ImportTpCelda } = await import("@/components/library/import-tp-celda");

const AVISO = "el título trae «M.» delante y «D.A» detrás: se usa «M.», el de delante";

const filaBase = {
  title: "M.1N.3-Z6.D.A",
  texto: "4x2’ PZ6 r’=2’",
  textoGuardado: null,
  disciplineCode: "ciclismo" as const,
  zoneCode: "Z6",
  objectiveCode: "mantenimiento",
  level: 1,
  peldano: 3,
  estado: "nueva" as const,
  falta: [],
  notacionIlegible: false,
  avisoObjetivo: AVISO,
};

const planVacio = {
  celdas: [],
  sinSitio: [],
  sufijosPendientes: [],
  totales: {
    leidos: 0,
    nuevas: 0,
    pisan: 0,
    identicas: 0,
    chocan: 0,
    sinSitio: 0,
    notacionIlegible: 0,
    huecos: 0,
  },
};

async function pegarYMirar() {
  render(<ImportTpCelda />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "M.1N.3-Z6.D.A" } });
  fireEvent.click(screen.getByRole("button", { name: /ver qué pasaría/i }));
}

describe("<ImportTpCelda /> — el título que dice el objetivo dos veces", () => {
  beforeEach(() => {
    pasadaEnSecoPorTitulo.mockReset();
    importarPorTitulo.mockReset();
  });

  it("con el objetivo SIN confirmar, el aviso sale JUNTO AL DESPLEGABLE — antes de que él decida", async () => {
    pasadaEnSecoPorTitulo.mockResolvedValue({
      ok: true,
      data: {
        plan: {
          ...planVacio,
          sufijosPendientes: [{ suffix: "M", n: 98, ejemplo: "M.1N.3-Z6.D.A", aviso: AVISO }],
          totales: { ...planVacio.totales, leidos: 98, sinSitio: 98 },
        },
        descartadas: [],
        notas: [],
      },
    });

    await pegarYMirar();
    await waitFor(() => expect(screen.getByText(AVISO)).toBeDefined());
    // Y sigue diciendo que esos 98 no entran hasta que lo conteste.
    expect(screen.getAllByText(/98 entrenos/).length).toBeGreaterThan(0);
    expect(screen.getByText(/falta que digas qué objetivo/)).toBeDefined();
  });

  it("con el objetivo confirmado, el aviso sale en la celda AGRUPADO y con su recuento", async () => {
    pasadaEnSecoPorTitulo.mockResolvedValue({
      ok: true,
      data: {
        plan: {
          ...planVacio,
          celdas: [
            {
              disciplineCode: "ciclismo",
              zoneCode: "Z6",
              objectiveCode: "mantenimiento",
              filas: [filaBase, { ...filaBase, title: "M.1N.4-Z6.D.A", peldano: 4 }],
              nuevas: 2,
              pisan: 0,
              identicas: 0,
              chocan: 0,
              huecos: [],
            },
          ],
          totales: { ...planVacio.totales, leidos: 2, nuevas: 2 },
        },
        descartadas: [],
        notas: [],
      },
    });

    await pegarYMirar();
    // Una sola línea para los dos, no dos líneas iguales.
    await waitFor(() => expect(screen.getAllByText(new RegExp(AVISO))).toHaveLength(1));
    expect(screen.getByText(/En 2 entrenos/)).toBeDefined();
  });

  it("sin aviso no se pinta nada: no aparece un cartel vacío cuando el título dice el objetivo una sola vez", async () => {
    pasadaEnSecoPorTitulo.mockResolvedValue({
      ok: true,
      data: {
        plan: {
          ...planVacio,
          celdas: [
            {
              disciplineCode: "ciclismo",
              zoneCode: "Z6",
              objectiveCode: "desarrollo_activar",
              filas: [{ ...filaBase, title: "1N.3-Z6.D.A", avisoObjetivo: null }],
              nuevas: 1,
              pisan: 0,
              identicas: 0,
              chocan: 0,
              huecos: [],
            },
          ],
          totales: { ...planVacio.totales, leidos: 1, nuevas: 1 },
        },
        descartadas: [],
        notas: [],
      },
    });

    await pegarYMirar();
    await waitFor(() => expect(screen.getByText(/1 nuevas/)).toBeDefined());
    expect(screen.queryByText(/el título trae/)).toBeNull();
  });
});
