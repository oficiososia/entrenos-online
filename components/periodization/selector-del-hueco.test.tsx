// @vitest-environment jsdom

/**
 * El diálogo del hueco, pieza a pieza: las baldosas del deporte y la cascada
 * zona → tipo (solo lo que existe, y cada cambio vacía lo de debajo); la celda
 * elegida en N10 en SU orden con «máquina»; y el detalle de un peldaño con la
 * tabla «nivel → texto» (atleta: N10 + su nivel; grupo: cada nivel con sus
 * nombres) y «Poner» con la versión que toca. Cero frases explicativas.
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/app/(app)/periodization/[id]/planificador-actions", () => ({ celdaParaElHueco: vi.fn() }));
vi.mock("./entreno-entero", () => ({
  EntrenoEntero: (p: { workoutId: number | null }) => <div data-testid="entreno-entero">{p.workoutId}</div>,
}));

import { formatDuration, formatVolume } from "@/lib/format";
import type { CeldaDelHueco } from "@/lib/periodization/selector-del-hueco-datos";
import { SIN_SELECCION, type MenuDeLaBiblioteca, type SeleccionDelHueco } from "@/lib/periodization/selector-del-hueco";
import { CeldaDelHuecoVista, SelectorDelHueco, type ModoDelHueco } from "./selector-del-hueco";

afterEach(cleanup);

const MENU: MenuDeLaBiblioteca = {
  natacion: [
    { zona: "Z1", tipos: [{ objetivo: "desarrollo_progresion", nombre: "Progresión a máximo volumen de zona" }] },
    {
      zona: "Z2",
      tipos: [
        { objetivo: "desarrollo_activar", nombre: "Activar y recuperar" },
        { objetivo: "desarrollo_generico", nombre: "Desarrollo" },
      ],
    },
  ],
  carrera: [{ zona: "Z5", tipos: [{ objetivo: "mantenimiento", nombre: "Mantenimiento" }] }],
};

function ConEstado({ inicial = SIN_SELECCION, onCambio }: { inicial?: SeleccionDelHueco; onCambio?: (s: SeleccionDelHueco) => void }) {
  const [sel, setSel] = React.useState(inicial);
  return (
    <SelectorDelHueco
      menu={MENU}
      seleccion={sel}
      onCambio={(s) => {
        setSel(s);
        onCambio?.(s);
      }}
    />
  );
}

const pulsados = (grupo: string) =>
  within(screen.getByRole("group", { name: grupo }))
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.textContent);

describe("el selector: deporte → zona → tipo", () => {
  it("cuatro baldosas de deporte y nada más hasta elegir", () => {
    render(<ConEstado />);
    const baldosas = within(screen.getByRole("group", { name: "Deporte" })).getAllByRole("button");
    expect(baldosas.map((b) => b.textContent)).toEqual(["Natación", "Bici", "Carrera", "Fuerza"]);
    expect(baldosas.every((b) => /min-h-\[52px\]/.test(b.className))).toBe(true);
    expect(screen.queryByRole("group", { name: "Zona" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Tipo" })).toBeNull();
  });

  it("las zonas dependen del deporte y los tipos de la zona", () => {
    render(<ConEstado />);
    fireEvent.click(screen.getByRole("button", { name: "Natación" }));
    const zonas = within(screen.getByRole("group", { name: "Zona" })).getAllByRole("button");
    expect(zonas.map((b) => b.textContent)).toEqual(["Z1", "Z2"]);
    expect(zonas.every((b) => b.className.includes("min-h-11"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Z2" }));
    expect(within(screen.getByRole("group", { name: "Tipo" })).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Activar y recuperar",
      "Desarrollo",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Carrera" }));
    expect(within(screen.getByRole("group", { name: "Zona" })).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Z5",
    ]);
  });

  it("cambiar un paso vacía los de debajo, y tocar el elegido lo quita", () => {
    const onCambio = vi.fn();
    render(<ConEstado onCambio={onCambio} />);
    fireEvent.click(screen.getByRole("button", { name: "Natación" }));
    fireEvent.click(screen.getByRole("button", { name: "Z2" }));
    fireEvent.click(screen.getByRole("button", { name: "Desarrollo" }));
    expect(pulsados("Tipo")).toEqual(["Desarrollo"]);

    fireEvent.click(screen.getByRole("button", { name: "Z1" }));
    expect(pulsados("Zona")).toEqual(["Z1"]);
    expect(pulsados("Tipo")).toEqual([]);
    expect(onCambio).toHaveBeenLastCalledWith({ deporte: "natacion", zona: "Z1", objetivo: null });

    fireEvent.click(screen.getByRole("button", { name: "Natación" }));
    expect(pulsados("Deporte")).toEqual([]);
    expect(screen.queryByRole("group", { name: "Zona" })).toBeNull();
  });

  it("la fuerza no tiene zonas", () => {
    render(<ConEstado />);
    fireEvent.click(screen.getByRole("button", { name: "Fuerza" }));
    expect(pulsados("Deporte")).toEqual(["Fuerza"]);
    expect(screen.queryByRole("group", { name: "Zona" })).toBeNull();
  });
});

/* -------------------------------------------------------------- la celda -- */

const peldano = (workout_id: number, nivel: number, variation_index: number, texto: string, source = "coach_imported") => ({
  workout_id,
  nivel,
  variation_index,
  texto,
  source,
});

const CELDA: CeldaDelHueco = {
  disciplina: "natacion",
  zona: "Z2",
  objetivo: "desarrollo_generico",
  niveles: [],
  peldanos: [
    peldano(103, 10, 3, "12x200/10\" Z2 BR PA"),
    peldano(101, 10, 1, "10x200/10\" Z2"),
    peldano(102, 10, 2, "11x200/10\" Z2", "machine_generated"),
    peldano(71, 7, 1, "7x200/10\" Z2"),
    peldano(72, 7, 2, "8x200/10\" Z2"),
    peldano(51, 5, 1, "5x200/15\" Z2"),
    peldano(52, 5, 2, "6x200/15\" Z2"),
    peldano(53, 5, 3, "7x200/15\" Z2"),
  ],
  fichas: {
    103: { duracionS: 3000, volumenM: 2400, tss: 61.4 },
    72: { duracionS: 2400, volumenM: 1600, tss: 40 },
  },
};

const COORD = { disciplina: "natacion" as const, zona: "Z2", objetivo: "desarrollo_generico" };

function montar(modo: ModoDelHueco, celda: CeldaDelHueco = CELDA) {
  const alPoner = vi.fn(async () => true);
  const cargar = vi.fn(async () => ({ ok: true as const, data: celda }));
  const r = render(<CeldaDelHuecoVista coord={COORD} nombre="Desarrollo" modo={modo} cargar={cargar} alPoner={alPoner} />);
  return { alPoner, cargar, ...r };
}

async function filasDeLaLista() {
  const lista = await screen.findByRole("region", { name: "Peldaños N10" });
  return within(lista).getAllByRole("button");
}

describe("la celda elegida: sus peldaños en N10, en SU orden", () => {
  it("N10 por variation_index, con «máquina» donde no lo escribió él", async () => {
    montar({ tipo: "atleta", nivel: 7 });
    const filas = await filasDeLaLista();
    expect(filas.map((b) => b.textContent?.slice(0, 2))).toEqual(["#1", "#2", "#3"]);
    expect(filas.map((b) => /máquina/.test(b.textContent ?? ""))).toEqual([false, true, false]);
    expect(filas.every((b) => b.className.includes("min-h-11"))).toBe(true);
  });

  it("sin peldaños en N10, nada (ni un texto)", async () => {
    const { container, cargar } = montar(
      { tipo: "atleta", nivel: 7 },
      { ...CELDA, peldanos: CELDA.peldanos.filter((p) => p.nivel !== 10) },
    );
    await waitFor(() => expect(cargar).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent).toBe(""));
  });
});

describe("el detalle de un peldaño", () => {
  it("atleta: N10 de referencia + su nivel, «—» donde falta, y «Poner» pone el de SU nivel", async () => {
    const { alPoner } = montar({ tipo: "atleta", nivel: 7 });
    fireEvent.click((await filasDeLaLista())[1]!);

    const detalle = screen.getByRole("region", { name: "Peldaño #2" });
    expect(within(detalle).getByText("Desarrollo")).toBeTruthy();
    // Lo que se pone es el N7 #2: su entreno entero y su medida.
    expect(screen.getByTestId("entreno-entero").textContent).toBe("72");
    expect(within(detalle).getByText(`${formatDuration(2400)} · ${formatVolume(1600)} · TSS 40`)).toBeTruthy();
    const filas = within(screen.getByRole("table", { name: "Niveles" })).getAllByRole("row");
    expect(filas.map((f) => within(f).getByRole("rowheader").textContent)).toEqual(["N10", "N7"]);
    expect(filas.map((f) => within(f).getByRole("cell").textContent)).toEqual([
      "11x200/10\" Z2máquina",
      "8x200/10\" Z2",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(alPoner).toHaveBeenCalledWith(72));
  });

  it("atleta sin el #k en su nivel: «—» y «Poner» no se puede", async () => {
    const { alPoner } = montar({ tipo: "atleta", nivel: 7 });
    fireEvent.click((await filasDeLaLista())[2]!);
    const filas = within(screen.getByRole("table", { name: "Niveles" })).getAllByRole("row");
    expect(filas.map((f) => within(f).getByRole("cell").textContent)).toEqual(["12x200/10\" Z2 BR PA", "—"]);
    const poner = screen.getByRole("button", { name: "Poner" }) as HTMLButtonElement;
    expect(poner.disabled).toBe(true);
    fireEvent.click(poner);
    expect(alPoner).not.toHaveBeenCalled();
  });

  it("grupo: una fila por nivel con los nombres de quien está en él, N10 de referencia, y «Poner» pone el de N10", async () => {
    const { alPoner } = montar({
      tipo: "grupo",
      niveles: [
        { nivel: 7, nombres: ["Javi", "Miguel"] },
        { nivel: 5, nombres: ["Ana"] },
        { nivel: 3, nombres: ["Luis"] },
      ],
    });
    fireEvent.click((await filasDeLaLista())[2]!);
    const filas = within(screen.getByRole("table", { name: "Niveles" })).getAllByRole("row");
    expect(filas.map((f) => within(f).getByRole("rowheader").textContent)).toEqual([
      "N10",
      "N7 · Javi, Miguel",
      "N5 · Ana",
      "N3 · Luis",
    ]);
    expect(filas.map((f) => within(f).getByRole("cell").textContent)).toEqual([
      "12x200/10\" Z2 BR PA",
      "—",
      "7x200/15\" Z2",
      "—",
    ]);
    expect(screen.getByTestId("entreno-entero").textContent).toBe("103");
    fireEvent.click(screen.getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(alPoner).toHaveBeenCalledWith(103));
  });

  it("«Volver» devuelve a la lista", async () => {
    montar({ tipo: "atleta", nivel: 7 });
    fireEvent.click((await filasDeLaLista())[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(await filasDeLaLista()).toHaveLength(3);
  });
});
