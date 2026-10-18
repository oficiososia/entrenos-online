// @vitest-environment jsdom
/**
 * La casilla DEDUCIDA en la tabla del mapa: en blanco con calidad puesta
 * enseña «Z5 · puesto» en cursiva y gris (solo lectura), tocarla abre el
 * editor de siempre con esa zona propuesta (sin ponerla), y la suya que no
 * cuadra lleva un punto, sin texto.
 */
import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LoPuestoPorZona } from "@/lib/periodization/carga-del-plan";
import { borradorEnBlanco, ponerCasilla, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import type { MapaTemporada } from "@/lib/periodization/mapa-temporada/tipos";
import { ContenidoDeCasilla } from "./contenido-de-casilla";
import { TablaDelMapa, type SeleccionDelMapa } from "./tabla-del-mapa";

afterEach(cleanup);

// jsdom no trae ResizeObserver (lo usa el desplazamiento por semanas de la tabla).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const MAPA = { semanas: [], avisos: [], carreras: [], bloques: [], dias: [] } as unknown as MapaTemporada;

/** Una carrera con 20' de Z5 el martes de la primera semana. */
const PUESTO: LoPuestoPorZona = { "2026-10-20": { carrera: { Z5: { segundos: 1200, sesiones: 0.33 } } } };

function borrador(): BorradorDelMapa {
  const r = borradorEnBlanco("2026-10-19", "2026-11-15");
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

function Tabla({ b, onCambio }: { b: BorradorDelMapa; onCambio: (r: unknown) => boolean }) {
  const [seleccion, setSeleccion] = React.useState<SeleccionDelMapa | null>(null);
  return (
    <TablaDelMapa
      borrador={b}
      mapa={MAPA}
      carreras={[]}
      seleccion={seleccion}
      onSeleccionar={setSeleccion}
      onCambio={onCambio}
      horasDeReferencia={null}
      cicloPorDefecto={null}
      casillasCompletas
      loPuesto={PUESTO}
      verComoNombre={null}
      hoy="2026-10-18"
      semanaAbierta={null}
    />
  );
}

describe("la casilla deducida en la tabla del mapa", () => {
  it("en blanco con calidad puesta enseña «Z5 · puesto» en cursiva, y la bici (sin nada puesto) sigue vacía", () => {
    render(<Tabla b={borrador()} onCambio={() => true} />);
    const carrera = screen.getByRole("button", { name: /^Carrera, .*Según lo puesto: Z5 · puesto/ });
    const texto = carrera.querySelector("[data-deducida]")!;
    expect(texto.textContent).toBe("Z5 · puesto");
    expect(texto.className).toMatch(/italic/);
    expect(screen.getByRole("button", { name: /^Bici, .*: vacío$/ })).toBeTruthy();
  });

  it("tocarla abre el editor de siempre con Z5 PROPUESTA (no puesta); tocar Z5 la pone como suya", () => {
    const onCambio = vi.fn(() => true);
    render(<Tabla b={borrador()} onCambio={onCambio} />);
    fireEvent.click(screen.getByRole("button", { name: /^Carrera, / }));
    const z5 = screen.getByRole("button", { name: "Z5 carrera" });
    expect(z5.getAttribute("aria-pressed")).toBe("false");
    expect(z5.hasAttribute("data-propuesta")).toBe(true);
    expect(screen.getByRole("button", { name: "Z4 carrera" }).hasAttribute("data-propuesta")).toBe(false);
    expect(onCambio).not.toHaveBeenCalled();
    fireEvent.click(z5);
    const r = (onCambio.mock.calls.at(-1) as unknown[] | undefined)?.[0] as { ok: boolean; borrador: BorradorDelMapa };
    expect(r.ok).toBe(true);
    expect(r.borrador.bloques[0]!.tipos.carrera).toMatchObject({ zona_foco: "Z5" });
  });

  it("la suya que no cuadra con lo puesto lleva un punto y su texto de siempre", () => {
    const r = ponerCasilla(borrador(), 0, "carrera", { zona_foco: "Z4" });
    if (!r.ok) throw new Error(r.error);
    render(<Tabla b={r.borrador} onCambio={() => true} />);
    const carrera = screen.getByRole("button", { name: /^Carrera, .*No cuadra con lo puesto$/ });
    expect(carrera.querySelector("[data-no-cuadra]")).toBeTruthy();
    expect(carrera.querySelector("[data-deducida]")).toBeNull();
    expect(carrera.textContent).toBe("Z4");
  });
});

describe("ContenidoDeCasilla", () => {
  it("lo suyo manda sobre lo deducido; sin lectura, lo de siempre", () => {
    const { container, rerender } = render(<ContenidoDeCasilla texto="Base" nota={null} lectura={{ tipo: "deducida", zonas: ["Z5"] }} />);
    expect(container.textContent).toBe("Base");
    rerender(<ContenidoDeCasilla texto="" nota="ojo" lectura={null} />);
    expect(container.textContent).toBe("•");
    expect(container.querySelector("[data-deducida]")).toBeNull();
  });
});
