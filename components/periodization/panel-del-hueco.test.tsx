// @vitest-environment jsdom

/**
 * El panel del hueco enseña el porqué de cada sugerencia en ETIQUETAS cortas,
 * nunca en frases (QA del iPad, 16-oct: «Lo que pide la semana: Sin Foto esta
 * semana: Z1 como en tu semana pasada…» en cada tarjeta). Se prueban las dos
 * piezas que comparte con el panel del hueco del GRUPO:
 * `SugerenciasDeDisciplina` y `TarjetaDeSugerencia`.
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/periodization/[id]/planificador-actions", () => ({
  descartarSugerencia: vi.fn(),
  deshacerPuesta: vi.fn(),
  ponerSugerencia: vi.fn(),
  sugerenciasParaElHueco: vi.fn(),
}));
vi.mock("./buscador-de-biblioteca", () => ({ BuscadorDeBiblioteca: () => null }));
vi.mock("./entreno-entero", () => ({ EntrenoEntero: () => null }));

import type { SugerenciaParaPantalla } from "@/lib/periodization/sugeridor-de-huecos-datos";
import { SugerenciasDeDisciplina } from "./panel-del-hueco";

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
