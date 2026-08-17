// @vitest-environment jsdom

/**
 * Que la casilla se pueda LLEVAR de verdad: que los botones estén, que lo que
 * cae en el portapapeles sea el texto de cada destino, y que el aviso de «sin
 * descanso» se vea ANTES de copiar.
 *
 * La casilla de referencia es la del bloque 21 (`6x8' PZ4, subiendo puerto`):
 * ciclismo por tiempo y con potencia, que es donde la zona pelada mentiría.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { CopiarCasilla } from "./copiar-casilla";

const escribir = vi.fn<(texto: string) => Promise<void>>();

beforeEach(() => {
  escribir.mockReset();
  escribir.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: escribir },
    configurable: true,
    writable: true,
  });
});

/** Su `6x8'` del bloque 21, con la métrica que trae su semilla. */
function pintarSeisPorOcho(metrica: "power" | null = "power") {
  render(
    <CopiarCasilla
      casilla={{ reps: 6, piece: 480, volume: 2880, volumeDeviation: 0 }}
      zona="Z4"
      unidad="s"
      disciplina="ciclismo"
      metrica={metrica}
    />,
  );
}

describe("CopiarCasilla", () => {
  it("ofrece las DOS vías, con su nombre", () => {
    pintarSeisPorOcho();
    expect(screen.getByRole("button", { name: "TrainingPeaks" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "intervals.icu" })).toBeTruthy();
  });

  it("copia a TrainingPeaks el texto exacto de su casilla, con PZ4 y su % de FTP", async () => {
    pintarSeisPorOcho();
    fireEvent.click(screen.getByRole("button", { name: "TrainingPeaks" }));

    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledWith("6x 8' @ PZ4 (94-105% FTP)");
  });

  it("copia a intervals.icu su mini-lenguaje (`m` son minutos allí)", async () => {
    pintarSeisPorOcho();
    fireEvent.click(screen.getByRole("button", { name: "intervals.icu" }));

    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledWith("6x\n- 8m 94-105%");
  });

  it("sin métrica en la semilla NO inventa una: copia `Z4` pelado", async () => {
    pintarSeisPorOcho(null);
    fireEvent.click(screen.getByRole("button", { name: "TrainingPeaks" }));

    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledWith("6x 8' @ Z4");
  });

  /* ------------------------------------------------------------------------ */
  /* EL AVISO — se ve antes de copiar, y no veta                              */
  /* ------------------------------------------------------------------------ */

  it("avisa de que la casilla no lleva descanso, con la cifra y en su notación", () => {
    pintarSeisPorOcho();
    // El aviso se colapsó a un símbolo para no ocupar más alto que el propio
    // entreno en las 13 casillas (su corrección: «hay demasiados avisos»). La
    // frase entera sigue ahí, en el nombre accesible y en el `title`.
    const aviso = screen.getByLabelText(/sin descanso/);
    const frase = aviso.getAttribute("aria-label") ?? "";
    expect(frase).toContain("sale como 48' seguidos en Z4");
    // Su notación, no segundos crudos.
    expect(frase).not.toContain("2880");
    // Y la explicación entera sigue a un palmo, en el `title`.
    expect(aviso.getAttribute("title")).toContain("el descanso lo pones tú");
  });

  it("avisa pero NO veta: los botones siguen habilitados", () => {
    pintarSeisPorOcho();
    expect(screen.getByLabelText(/sin descanso/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "TrainingPeaks" }).hasAttribute("disabled")).toBe(
      false,
    );
    expect(screen.getByRole("button", { name: "intervals.icu" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("con UNA sola repetición no avisa: ahí no falta ningún descanso", () => {
    render(
      <CopiarCasilla
        casilla={{ reps: 1, piece: 2880, volume: 2880, volumeDeviation: 0 }}
        zona="Z4"
        unidad="s"
        disciplina="ciclismo"
        metrica="power"
      />,
    );
    expect(screen.queryByLabelText(/sin descanso/)).toBeNull();
    expect(screen.getByRole("button", { name: "TrainingPeaks" })).toBeTruthy();
  });

  /* ------------------------------------------------------------------------ */

  it("una celda de METROS copia distancias, no minutos", async () => {
    render(
      <CopiarCasilla
        casilla={{ reps: 7, piece: 200, volume: 1400, volumeDeviation: 0 }}
        zona="Z4"
        unidad="m"
        disciplina="natacion"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "intervals.icu" }));

    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledWith("7x\n- 200 mtr 94-105% Pace");
  });

  it("si el portapapeles falla SE DICE: un error no se enseña como si no pasara nada", async () => {
    const enLaConsola = vi.spyOn(console, "error").mockImplementation(() => {});
    escribir.mockRejectedValue(new Error("sin permiso"));
    pintarSeisPorOcho();

    fireEvent.click(screen.getByRole("button", { name: "TrainingPeaks" }));

    await screen.findByRole("button", { name: "No se pudo copiar" });
    expect(screen.queryByRole("button", { name: "Copiado ✓" })).toBeNull();
    enLaConsola.mockRestore();
  });

  it("una casilla imposible no deja un botón muerto: dice por qué no se puede copiar", () => {
    render(
      <CopiarCasilla
        casilla={{ reps: 0, piece: 480, volume: 0, volumeDeviation: 0 }}
        zona="Z4"
        unidad="s"
        disciplina="ciclismo"
      />,
    );
    expect(screen.getByText(/No se puede copiar esta casilla/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
