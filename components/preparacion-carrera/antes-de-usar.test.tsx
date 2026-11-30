// @vitest-environment jsdom

/**
 * «Antes de usar este informe» plegable (juicio de calidad 29-nov #14): abierto la
 * PRIMERA vez que se abre ese informe, plegado las siguientes y siempre abierto al
 * imprimir. Vive aquí (la copia ESPEJO idéntica): Nexo no tiene jsdom.
 */
import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AntesDeUsar, claveDeLeido } from "./antes-de-usar";

// En StrictMode, como en desarrollo: los efectos se montan dos veces y no por eso se pliega la primera vez.
const pintar = () =>
  render(
    <StrictMode>
      <AntesDeUsar informeId="inf-1" titulo="Antes de usar este informe">
        <ul>
          <li>No es consejo médico.</li>
        </ul>
      </AntesDeUsar>
    </StrictMode>,
  ).container.querySelector("details")!;

afterEach(() => window.localStorage.clear());

describe("AntesDeUsar", () => {
  it("la primera vez, abierto, y lo apunta; la segunda, plegado con su título a la vista", () => {
    const primera = pintar();
    expect(primera.open).toBe(true);
    expect(window.localStorage.getItem(claveDeLeido("inf-1"))).not.toBeNull();
    const segunda = pintar();
    expect(segunda.open).toBe(false);
    expect(segunda.querySelector("summary")!.textContent).toBe("Antes de usar este informe");
  });

  it("al imprimir, abierto aunque ya lo hubiera leído", () => {
    window.localStorage.setItem(claveDeLeido("inf-1"), "2026-11-29");
    const d = pintar();
    expect(d.open).toBe(false);
    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(d.open).toBe(true);
  });
});
