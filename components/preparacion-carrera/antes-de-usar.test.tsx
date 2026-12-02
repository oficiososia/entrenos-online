// @vitest-environment jsdom

/**
 * «Antes de usar este informe», una tira compacta (rediseño 2-dic): PLEGADA siempre en
 * pantalla, con el título y las frases que no pueden faltar a la vista sin abrir nada;
 * se abre con un toque o el teclado; al imprimir, abierta, y al acabar, como estaba.
 * Vive aquí (la copia ESPEJO idéntica): Nexo no tiene jsdom.
 */
import { StrictMode } from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AntesDeUsar } from "./antes-de-usar";

const pintar = () =>
  render(
    <StrictMode>
      <AntesDeUsar
        titulo="Antes de usar este informe"
        siempre={
          <span>
            <span>Pauta orientativa: no es consejo médico.</span>
            <span>Parte del texto lo ha redactado una IA: puede contener errores.</span>
          </span>
        }
      >
        <ul>
          <li>No es consejo médico, dietético ni sanitario.</li>
        </ul>
      </AntesDeUsar>
    </StrictMode>,
  ).container.querySelector("details")!;

describe("AntesDeUsar", () => {
  it("plegada, con el título y las dos frases en el resumen (a la vista sin abrir); el texto entero, dentro", () => {
    const d = pintar();
    expect(d.open).toBe(false);
    const resumen = d.querySelector("summary")!.textContent!;
    expect(resumen).toContain("Antes de usar este informe");
    expect(resumen).toContain("Pauta orientativa: no es consejo médico.");
    expect(resumen).toContain("Parte del texto lo ha redactado una IA: puede contener errores.");
    expect(d.querySelector("li")!.textContent).toBe("No es consejo médico, dietético ni sanitario.");
  });

  it("se abre tocando el resumen (y el teclado: es un <summary>)", () => {
    const d = pintar();
    fireEvent.click(d.querySelector("summary")!);
    expect(d.open).toBe(true);
  });

  it("al imprimir, abierta; al acabar, vuelve a como estaba", () => {
    const d = pintar();
    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(d.open).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(d.open).toBe(false);
  });
});
