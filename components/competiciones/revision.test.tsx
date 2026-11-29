// @vitest-environment jsdom

/**
 * LA REVISIÓN (QA 29-nov, guía de IRONMAN 70.3 Mallorca): la tabla de
 * secciones no da por visible lo que la guía no pinta por falta de datos;
 * «Cambios frente a v1» dice qué textos y qué cifras cambiaron (antes,
 * «ninguno» con otra prosa); y «Descartar» pide confirmación en el diálogo de
 * la app. Las server actions, de mentira (arrastran server-only).
 */
import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/competiciones/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import type { ComparacionConLaEntregada } from "@/lib/preparacion-carrera/motor/ciclo";

import { Descartar, textoFrenteALaEntregada, visibilidadEnLaTabla } from "./revision";

const comparacion = (o: Partial<ComparacionConLaEntregada> = {}): ComparacionConLaEntregada => ({ cifras: { clima: "tipico", carrera_cambio: false }, bloques: [], textos: [], ...o });

describe("la columna «Visible»: lo que la guía no pinta por falta de datos no se da por visible", () => {
  it("visible, oculta y sin datos", () => {
    expect(visibilidadEnLaTabla({ clave: "entorno", visible: true }, [])).toBe("visible");
    expect(visibilidadEnLaTabla({ clave: "entorno", visible: true }, ["entorno"])).toBe("sin_datos");
    expect(visibilidadEnLaTabla({ clave: "entorno", visible: false }, ["entorno"])).toBe("oculta");
    expect(visibilidadEnLaTabla({ clave: "prueba" }, ["entorno"])).toBe("visible");
  });
});

describe("«Cambios frente a la entregada»: los textos y las cifras", () => {
  it("el caso de Mallorca: otra prosa en dos secciones y las mismas cifras ya no dice «ninguno»", () => {
    const t = textoFrenteALaEntregada(
      comparacion({
        textos: [
          { clave: "prueba", titulo: "La carrera", cambio: "texto" },
          { clave: "frase", titulo: "Frase", cambio: "texto" },
        ],
      }),
      { clima: "tipico", carrera_cambio: false },
    );
    expect(t).toBe("texto de «La carrera» y «Frase» · mismas cifras");
  });

  it("nada distinto: lo dice con todas las letras", () => {
    expect(textoFrenteALaEntregada(comparacion(), null)).toBe("ninguno: mismos textos y cifras");
  });

  it("las cifras: las de `cambios` y los bloques pintados; una sección oculta lo dice", () => {
    const t = textoFrenteALaEntregada(
      comparacion({ cifras: { clima: "prevision", carrera_cambio: true }, bloques: ["clima", "luz"], textos: [{ clave: "entorno", titulo: "Alrededores", cambio: "oculta" }] }),
      null,
    );
    expect(t).toBe("texto de «Alrededores» (ahora oculta) · cifras: la carrera cambió · el tiempo · la luz");
  });

  it("sin entregada distinta con la que comparar: lo de `cambios`, como antes", () => {
    expect(textoFrenteALaEntregada(null, { clima: "tipico", carrera_cambio: true })).toBe("la carrera cambió");
    expect(textoFrenteALaEntregada(null, null)).toBe("ninguno");
  });
});

describe("«Descartar» pide confirmación (con el diálogo de la app, no el del sistema)", () => {
  it("el primer toque solo pregunta; Cancelar no descarta; Descartar, sí", () => {
    const descartar = vi.fn();
    const confirmar = vi.spyOn(window, "confirm");
    render(<Descartar n={3} disabled={false} descartar={descartar} />);
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(descartar).not.toHaveBeenCalled();
    expect(screen.getByText("¿Descartar la v3?")).toBeTruthy();
    expect(screen.getByText("No se puede deshacer.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(descartar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    const enElDialogo = screen.getAllByRole("button", { name: "Descartar" }).at(-1)!;
    fireEvent.click(enElDialogo);
    expect(descartar).toHaveBeenCalledTimes(1);
    expect(confirmar).not.toHaveBeenCalled();
  });
});
