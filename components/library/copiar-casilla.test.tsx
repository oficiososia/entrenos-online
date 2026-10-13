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

/**
 * Abre el menú «Copiar ▾» y pulsa una de sus dos vías. Base UI abre el menú con
 * el ratón al BAJAR el botón (no al soltarlo), de ahí el `mouseDown`.
 */
function abrirMenu() {
  const disparador = screen.getByRole("button", { name: /^Copiar/ });
  fireEvent.pointerDown(disparador, { button: 0, pointerType: "mouse" });
  fireEvent.mouseDown(disparador, { button: 0 });
  fireEvent.click(disparador);
}

async function copiarPor(via: "TrainingPeaks" | "intervals.icu") {
  abrirMenu();
  fireEvent.click(await screen.findByRole("menuitem", { name: via }));
}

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
  it("ofrece UN solo botón «Copiar» que abre las DOS vías, con su nombre", async () => {
    pintarSeisPorOcho();
    // Un solo botón por casilla, no dos: las vías no están hasta abrir el menú.
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("menuitem")).toBeNull();
    abrirMenu();
    expect(await screen.findByRole("menuitem", { name: "TrainingPeaks" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "intervals.icu" })).toBeTruthy();
  });

  it("copia a TrainingPeaks el texto exacto de su casilla, con PZ4 y su % de FTP", async () => {
    pintarSeisPorOcho();
    await copiarPor("TrainingPeaks");

    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledWith("6x 8' @ PZ4 (94-105% FTP)");
  });

  it("copia a intervals.icu su mini-lenguaje (`m` son minutos allí)", async () => {
    pintarSeisPorOcho();
    await copiarPor("intervals.icu");

    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledWith("6x\n- 8m 94-105%");
  });

  it("sin métrica en la semilla NO inventa una: copia `Z4` pelado", async () => {
    pintarSeisPorOcho(null);
    await copiarPor("TrainingPeaks");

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

  it("avisa pero NO veta: el botón y las dos vías siguen habilitados", async () => {
    pintarSeisPorOcho();
    expect(screen.getByLabelText(/sin descanso/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar" }).hasAttribute("disabled")).toBe(false);
    abrirMenu();
    const tp = await screen.findByRole("menuitem", { name: "TrainingPeaks" });
    expect(tp.hasAttribute("data-disabled")).toBe(false);
    expect(
      screen.getByRole("menuitem", { name: "intervals.icu" }).hasAttribute("data-disabled"),
    ).toBe(false);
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
    expect(screen.getByRole("button", { name: "Copiar" })).toBeTruthy();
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
    await copiarPor("intervals.icu");

    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledWith("7x\n- 200 mtr 94-105% Pace");
  });

  it("si el portapapeles falla SE DICE: un error no se enseña como si no pasara nada", async () => {
    const enLaConsola = vi.spyOn(console, "error").mockImplementation(() => {});
    escribir.mockRejectedValue(new Error("sin permiso"));
    pintarSeisPorOcho();

    await copiarPor("TrainingPeaks");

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

/* ========================================================================== */
/* EL DESCANSO SE COPIA (2026-08-22) — y su procedencia se ve                 */
/*                                                                            */
/* Esto se llevaba la forma y tiraba el descanso. Era tolerable mientras la   */
/* casilla tampoco lo enseñara; dejó de serlo cuando la rejilla pasó a        */
/* escribir SU salida en vez de una interpolada — copiar y perderla es borrar */
/* un número suyo delante de él.                                              */
/* ========================================================================== */

/** Su `9x100Z6 C/1’45"` de natación·Z6·N10: la salida la escribe ÉL. */
function pintarConSalidaSuya() {
  render(
    <CopiarCasilla
      casilla={{
        reps: 9,
        piece: 100,
        volume: 900,
        volumeDeviation: 0,
        salidas: [105],
        salidasSuyas: [true],
      }}
      zona="Z6"
      unidad="m"
      disciplina="natacion"
    />,
  );
}

describe("CopiarCasilla · el descanso viaja, y se dice de quién es", () => {
  it("LO COPIADO LLEVA EL CICLO: `c/1'45\"` en el texto de TrainingPeaks", async () => {
    // Hasta hoy este texto salía sin reloj y él tenía que volver a teclearlo en
    // el destino — justo el número que la rejilla se acababa de molestar en
    // sacar de sus propios peldaños.
    pintarConSalidaSuya();
    await copiarPor("TrainingPeaks");
    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir).toHaveBeenCalledTimes(1);
    expect(escribir.mock.calls[0]![0]).toContain("c/1'45\"");
  });

  it("y en intervals.icu también", async () => {
    pintarConSalidaSuya();
    await copiarPor("intervals.icu");
    await screen.findByRole("button", { name: "Copiado ✓" });
    expect(escribir.mock.calls[0]![0]).toContain("c/1m45");
  });

  it("YA NO AVISA de «sin descanso»: sería mentir en la otra dirección", () => {
    // Seguir diciendo «el descanso lo pones tú en el destino» cuando el
    // descanso va dentro le haría escribirlo dos veces.
    pintarConSalidaSuya();
    expect(screen.queryByText("⚠")).toBeNull();
  });

  it("SI EL NÚMERO ES SUYO no lleva marca: lo suyo se reconoce por no llevarla", () => {
    pintarConSalidaSuya();
    expect(screen.queryByText("C/≈")).toBeNull();
    expect(screen.queryByText("r≈")).toBeNull();
    expect(screen.queryByText("r≥")).toBeNull();
  });

  it("SI SE DEDUJO, la marca `C/≈` se ve y dice de dónde sale", () => {
    // Un `C/1’45"` suyo y un `C/≈1’25"` deducido del ritmo del nivel valen lo
    // mismo en el reloj del atleta y no valen lo mismo para él.
    render(
      <CopiarCasilla
        casilla={{
          reps: 12,
          piece: 75,
          volume: 900,
          volumeDeviation: 0,
          salidas: [85],
          salidasSuyas: [false],
        }}
        zona="Z6"
        unidad="m"
        disciplina="natacion"
      />,
    );
    const marca = screen.getByText("C/≈");
    expect(marca.getAttribute("title")).toContain("no lo escribiste tú");
    expect(marca.getAttribute("title")).toContain("ritmo medio de la zona");
  });

  it("`r≥` avisa de que lo que se copia es un MÍNIMO, no el descanso entero", () => {
    render(
      <CopiarCasilla
        casilla={{ reps: 8, piece: 100, volume: 800, volumeDeviation: 0, descanso: 30 }}
        zona="Z6"
        unidad="m"
        disciplina="natacion"
        rasgos={{ descansoCompleto: false }}
      />,
    );
    expect(screen.getByText("r≥").getAttribute("title")).toContain("es un mínimo");
  });

  it("SIN descanso ninguno el ⚠ sigue saliendo: su celda de puerto no ha cambiado", () => {
    // Ciclismo·Z4·activar·N10, cinco peldaños sin una sola recuperación escrita.
    // Ahí el aviso es tan cierto hoy como ayer y por eso no se ha quitado.
    pintarSeisPorOcho();
    expect(screen.getByText("⚠")).toBeTruthy();
  });
})
