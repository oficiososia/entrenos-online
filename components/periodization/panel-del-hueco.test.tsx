// @vitest-environment jsdom

/**
 * El panel del hueco enseña el porqué de cada sugerencia en ETIQUETAS cortas,
 * nunca en frases (QA del iPad, 16-oct: «Lo que pide la semana: Sin Foto esta
 * semana: Z1 como en tu semana pasada…» en cada tarjeta). Se prueban las dos
 * piezas que comparte con el panel del hueco del GRUPO:
 * `SugerenciasDeDisciplina` y `TarjetaDeSugerencia`.
 */

import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/periodization/[id]/planificador-actions", () => ({
  descartarSugerencia: vi.fn(),
  deshacerPuesta: vi.fn(),
  ponerSugerencia: vi.fn(),
  sugerenciasParaElHueco: vi.fn(),
  celdaParaElHueco: vi.fn(),
}));
vi.mock("./buscador-de-biblioteca", () => ({ BuscadorDeBiblioteca: () => null }));
vi.mock("./entreno-entero", () => ({ EntrenoEntero: () => null }));
// «Pide un entreno» tiene su propio test: aquí se mira QUÉ le pasa el diálogo.
const pide = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/components/library/pide-un-entreno", () => ({
  PideUnEntreno: (p: Record<string, unknown>) => {
    pide.props = p;
    return <input aria-label="Pide un entreno" />;
  },
}));

import { toast } from "sonner";
import type { SugerenciaParaPantalla } from "@/lib/periodization/sugeridor-de-huecos-datos";
import type { CeldaDelHueco } from "@/lib/periodization/selector-del-hueco-datos";
import {
  celdaParaElHueco,
  ponerSugerencia,
  sugerenciasParaElHueco,
  type RespuestaDelHueco,
} from "@/app/(app)/periodization/[id]/planificador-actions";
import { PanelDelHueco, SugerenciasDeDisciplina } from "./panel-del-hueco";

afterEach(cleanup);

function sugerencia(over: Partial<SugerenciaParaPantalla> = {}): SugerenciaParaPantalla {
  return {
    clave: "fase_y_semana:1",
    disciplina: "natacion",
    regla: "fase_y_semana",
    etiquetas: [{ texto: "semana pasada", aviso: false }],
    puntos: 70,
    workoutId: 1,
    copiarDe: null,
    familia: "fam:a",
    zona: "Z1",
    nivel: 8,
    peldano: null,
    titulo: null,
    decisionId: null,
    descripcion: "2675m continuo Z1",
    objetivo: "Activar y recuperar",
    duracionS: null,
    volumenM: 2675,
    tss: null,
    ...over,
  };
}

const alPoner = vi.fn(async () => true);

describe("SugerenciasDeDisciplina — el porqué en etiquetas", () => {
  it("cada sugerencia lleva sus etiquetas cortas y ninguna frase", () => {
    render(
      <SugerenciasDeDisciplina
        disciplina="natacion"
        nota={null}
        alPoner={alPoner}
        sugerencias={[
          sugerencia(),
          sugerencia({
            clave: "fase_y_semana:2",
            workoutId: 2,
            etiquetas: [
              { texto: "semana pasada", aviso: false },
              { texto: "otra familia", aviso: false },
              { texto: "peldaño 2 de 10", aviso: false },
            ],
          }),
        ]}
      />,
    );
    const porques = screen.getAllByRole("list", { name: "Por qué" });
    expect(porques).toHaveLength(2);
    expect(within(porques[0]!).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["semana pasada"]);
    expect(within(porques[1]!).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "semana pasada",
      "otra familia",
      "peldaño 2 de 10",
    ]);
    // Lo que había antes, fuera.
    expect(screen.queryByText(/Lo que pide la semana/)).toBeNull();
    expect(screen.queryByText(/Otra familia para el mismo hueco/)).toBeNull();
    expect(screen.queryByText(/Sin Foto/)).toBeNull();
  });

  it("un aviso (otro nivel) se distingue del resto", () => {
    render(
      <SugerenciasDeDisciplina
        disciplina="carrera"
        nota={null}
        alPoner={alPoner}
        sugerencias={[sugerencia({ etiquetas: [{ texto: "martes pasado", aviso: false }, { texto: "su nivel N4", aviso: true }] })]}
      />,
    );
    expect(screen.getByText("su nivel N4").className).toMatch(/amber/);
    expect(screen.getByText("martes pasado").className).not.toMatch(/amber/);
  });

  it("la cuenta en singular y en plural, y la nota como etiqueta junto a ella", () => {
    const { rerender } = render(
      <SugerenciasDeDisciplina disciplina="natacion" nota={null} alPoner={alPoner} sugerencias={[sugerencia()]} />,
    );
    expect(screen.getByText("1 sugerencia")).toBeTruthy();
    rerender(<SugerenciasDeDisciplina disciplina="fuerza" nota="sin fuerza el martes pasado" alPoner={alPoner} sugerencias={[]} />);
    expect(screen.getByText("0 sugerencias · sin fuerza el martes pasado")).toBeTruthy();
    expect(screen.queryByText(/Más opciones/)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* El diálogo del atleta                                                       */
/* -------------------------------------------------------------------------- */

const RESPUESTA: RespuestaDelHueco = {
  registro: false,
  pedidosDelDia: [
    { disciplina: "natacion", texto: "natación continuo Z2 1h30" },
    { disciplina: "carrera", texto: "carrera Z2 45'" },
  ],
  semana: { fase: "Base", weekInBlock: 2, loadWeeksInBlock: 3, weeksInBlock: 4, deload: false, diaNombre: "martes" },
  porDisciplina: [
    {
      disciplina: "natacion",
      nota: null,
      sugerencias: [
        sugerencia({ clave: "n1", zona: "Z2", descripcion: "11x200/10\" Z2 BR PA" }),
        sugerencia({ clave: "n2", zona: "Z1", workoutId: 2, descripcion: "3975m continuo Z1" }),
      ],
    },
    {
      disciplina: "carrera",
      nota: null,
      sugerencias: [sugerencia({ clave: "c1", disciplina: "carrera", zona: "Z2", workoutId: 3, descripcion: "97' continuo Z2" })],
    },
  ],
  menu: {
    natacion: [
      { zona: "Z1", tipos: [{ objetivo: "desarrollo_progresion", nombre: "Progresión a máximo volumen de zona" }] },
      { zona: "Z2", tipos: [{ objetivo: "desarrollo_generico", nombre: "Desarrollo" }] },
    ],
    carrera: [{ zona: "Z2", tipos: [{ objetivo: "desarrollo_progresion", nombre: "Progresión a máximo volumen de zona" }] }],
  },
};

const CELDA: CeldaDelHueco = {
  disciplina: "natacion",
  zona: "Z2",
  objetivo: "desarrollo_generico",
  niveles: [],
  peldanos: [
    { workout_id: 101, nivel: 10, variation_index: 1, texto: "10x200/10\" Z2", source: "coach_imported" },
    { workout_id: 102, nivel: 10, variation_index: 2, texto: "11x200/10\" Z2", source: "coach_imported" },
    { workout_id: 71, nivel: 7, variation_index: 1, texto: "7x200/10\" Z2", source: "coach_imported" },
    { workout_id: 72, nivel: 7, variation_index: 2, texto: "8x200/10\" Z2", source: "coach_imported" },
  ],
  fichas: {},
};

const HUECO = { microcycleId: "11111111-1111-4111-8111-111111111111", date: "2026-10-20", etiquetaSemana: "Sem 3 · 19-25 oct" };

function abrir(onClose = vi.fn()) {
  render(
    <PanelDelHueco
      hueco={HUECO}
      onClose={onClose}
      periodizationId="22222222-2222-4222-8222-222222222222"
      athleteLevels={{ natacion: 7, carrera: 5 }}
      onMasOpciones={vi.fn()}
    />,
  );
  return onClose;
}

describe("PanelDelHueco — un diálogo centrado con el selector de tres pasos", () => {
  beforeEach(() => {
    vi.mocked(sugerenciasParaElHueco).mockResolvedValue({ ok: true, data: RESPUESTA });
    vi.mocked(ponerSugerencia).mockResolvedValue({ ok: true, data: { ids: ["33333333-3333-4333-8333-333333333333"] } });
    vi.mocked(celdaParaElHueco).mockResolvedValue({ ok: true, data: CELDA });
  });

  it("se abre como diálogo: título, semana y las baldosas del deporte", async () => {
    abrir();
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText(/^Nueva sesión · /)).toBeTruthy();
    await within(dialogo).findByText("Sem 3 · 19-25 oct · Base · semana 2 de 3 de carga");
    expect(within(within(dialogo).getByRole("group", { name: "Deporte" })).getAllByRole("button")).toHaveLength(4);
  });

  it("sin nada elegido, las sugerencias como siempre; el deporte y la zona las acotan", async () => {
    abrir();
    await screen.findByText("97' continuo Z2");
    expect(screen.getByText("3975m continuo Z1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Natación" }));
    expect(screen.queryByText("97' continuo Z2")).toBeNull();
    expect(screen.getByText("3975m continuo Z1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Z2" }));
    expect(screen.queryByText("3975m continuo Z1")).toBeNull();
    expect(screen.getByText("11x200/10\" Z2 BR PA")).toBeTruthy();
  });

  it("tras «Poner» se cierra, con su «Deshacer»", async () => {
    const onClose = abrir();
    await screen.findByText("97' continuo Z2");
    fireEvent.click(screen.getAllByRole("button", { name: "Poner" })[0]!);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(vi.mocked(toast.success).mock.calls.at(-1)?.[1]).toMatchObject({ action: { label: "Deshacer" } });
  });

  it("con los tres pasos, el detalle pone el peldaño de SU nivel y cierra", async () => {
    const onClose = abrir();
    await screen.findByText("97' continuo Z2");
    fireEvent.click(screen.getByRole("button", { name: "Natación" }));
    fireEvent.click(screen.getByRole("button", { name: "Z2" }));
    fireEvent.click(screen.getByRole("button", { name: "Desarrollo" }));
    expect(celdaParaElHueco).toHaveBeenCalledWith({ disciplina: "natacion", zona: "Z2", objetivo: "desarrollo_generico" });
    const lista = await screen.findByRole("region", { name: "Peldaños N10" });
    fireEvent.click(within(lista).getAllByRole("button")[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(vi.mocked(ponerSugerencia).mock.calls.at(-1)?.[0]).toMatchObject({ workoutId: 72, copiarDe: null, decisionId: null });
  });

  it("«Pide un entreno» va ENCIMA de las baldosas, con lo elegido, el nivel del atleta y su bloque; su «Poner» guarda la duración", async () => {
    const onClose = abrir();
    const dialogo = await screen.findByRole("dialog");
    await screen.findByText("97' continuo Z2");
    const caja = within(dialogo).getByLabelText("Pide un entreno");
    const deportes = within(dialogo).getByRole("group", { name: "Deporte" });
    expect(caja.compareDocumentPosition(deportes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pide.props).toMatchObject({ disciplina: null, zona: null, bloque: { semana: 2, semanas: 4, patron: "3+1" } });
    // H16: el día ya sabe qué pedir (la mini semana del bloque); con un deporte, el de ese deporte.
    expect(pide.props).toMatchObject({ textoInicial: "natación continuo Z2 1h30" });
    fireEvent.click(screen.getByRole("button", { name: "Carrera" }));
    expect(pide.props).toMatchObject({ textoInicial: "carrera Z2 45'" });
    fireEvent.click(screen.getByRole("button", { name: "Natación" }));
    expect(pide.props).toMatchObject({ textoInicial: "natación continuo Z2 1h30" });
    fireEvent.click(screen.getByRole("button", { name: "Z2" }));
    expect(pide.props).toMatchObject({ disciplina: "natacion", zona: "Z2" });
    const paraQuien = pide.props!.paraQuien as (d: string) => unknown;
    expect(paraQuien("natacion")).toEqual({ tipo: "atleta", nivel: 7 });
    expect(paraQuien("ciclismo")).toEqual({ tipo: "atleta", nivel: null });

    const onPoner = pide.props!.onPoner as (e: Record<string, unknown>) => Promise<void>;
    await onPoner({ workout_id: 1261, texto: "x", lineas: [], nivel: 7, duracion_s: 4500, origen: "tuyo" });
    expect(vi.mocked(ponerSugerencia).mock.calls.at(-1)?.[0]).toMatchObject({ workoutId: 1261, copiarDe: null, duracionS: 4500 });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("Escape lo cierra", async () => {
    const onClose = abrir();
    const dialogo = await screen.findByRole("dialog");
    fireEvent.keyDown(dialogo, { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
