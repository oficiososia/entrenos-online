// @vitest-environment jsdom
/**
 * Las HORAS DE UNA SEMANA SUELTA en la tabla del mapa (18-oct-2026): tocar la
 * celda «Horas» abre un campo pequeño anclado a ella; se confirma al salir,
 * con Intro o al cerrar; vacío vuelve a lo calculado; la celda puesta a mano
 * va subrayada; diana de 44 px.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  aBloquesDelMotor,
  borradorEnBlanco,
  ponerHorasDeSemana,
  type BorradorDelMapa,
  type Resultado,
} from "@/lib/periodization/mapa-temporada/borrador";
import { calcularMapaTemporada } from "@/lib/periodization/mapa-temporada/mapa-temporada";
import { EditorDeHorasDeSemana } from "./editor-de-bloque";
import { TablaDelMapa } from "./tabla-del-mapa";

afterEach(cleanup);

beforeAll(() => {
  // jsdom no trae ResizeObserver (lo usa el centrado de la tabla al abrir).
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

const CUATRO = ok(borradorEnBlanco("2026-10-19", "2026-11-15"));

describe("EditorDeHorasDeSemana", () => {
  function pintar(horas: number | null = null) {
    const onCambio = vi.fn();
    const onCerrar = vi.fn();
    const r = render(<EditorDeHorasDeSemana lunes="2026-10-26" horas={horas} calculadas={8.4} onCambio={onCambio} onCerrar={onCerrar} />);
    return { onCambio, onCerrar, campo: screen.getByRole("textbox", { name: /Horas de la semana/ }) as HTMLInputElement, ...r };
  }

  it("Intro confirma (con coma decimal) y cierra", () => {
    const { onCambio, onCerrar, campo } = pintar();
    expect(campo.placeholder).toBe("8,4");
    expect(campo.className).toMatch(/min-h-11/);
    fireEvent.change(campo, { target: { value: "7,5" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(onCambio).toHaveBeenCalledWith(7.5);
    expect(onCerrar).toHaveBeenCalled();
  });

  it("al salir del campo confirma; vacío vuelve a lo calculado (null)", () => {
    const { onCambio, campo } = pintar(9);
    expect(campo.value).toBe("9");
    fireEvent.change(campo, { target: { value: "" } });
    fireEvent.blur(campo);
    expect(onCambio).toHaveBeenCalledWith(null);
  });

  it("al cerrar el pop-up (desmontar) no se pierde lo escrito; lo que no es número no se confirma", () => {
    const a = pintar();
    fireEvent.change(a.campo, { target: { value: "12" } });
    a.unmount();
    expect(a.onCambio).toHaveBeenCalledWith(12);
    const b = pintar();
    fireEvent.change(b.campo, { target: { value: "doce" } });
    fireEvent.blur(b.campo);
    expect(b.onCambio).not.toHaveBeenCalled();
  });
});

describe("TablaDelMapa · fila «Horas»", () => {
  function pintar(borrador: BorradorDelMapa) {
    const mapa = calcularMapaTemporada({
      bloques: aBloquesDelMotor(borrador),
      carreras: [],
      horas_semana_referencia: 10,
      ciclo_semanas_de_carga: 3,
      ctl_inicial: 40,
      modalidad: "triathlon",
      distancia_referencia: "olympic",
    });
    const onCambio = vi.fn((r: Resultado<BorradorDelMapa>) => r.ok);
    render(
      <TablaDelMapa
        borrador={borrador}
        mapa={mapa}
        carreras={[]}
        seleccion={null}
        onSeleccionar={() => {}}
        onCambio={onCambio}
        horasDeReferencia={10}
        cicloPorDefecto={3}
        casillasCompletas
        verComoNombre={null}
        hoy="2026-10-18"
        semanaAbierta={null}
      />,
    );
    return { onCambio, mapa };
  }
  const celda = (lunes: string) => document.querySelector(`[data-horas-semana="${lunes}"]`) as HTMLButtonElement;

  it("cada semana del plan tiene su celda, con diana de 44 px, y la puesta a mano va subrayada", () => {
    const { mapa } = pintar(ok(ponerHorasDeSemana(CUATRO, "2026-10-26", 6)));
    expect(celda("2026-10-19").className).toMatch(/min-h-11/);
    expect(celda("2026-10-19").className).not.toMatch(/underline/);
    expect(celda("2026-10-26").className).toMatch(/underline/);
    expect(celda("2026-10-26").textContent).toBe("6,0");
    expect(mapa.semanas[1]!.horas_total).toBe(6);
  });

  it("tocarla abre el campo anclado; Intro pone las horas de ESA semana en el borrador", async () => {
    const { onCambio } = pintar(CUATRO);
    fireEvent.click(celda("2026-11-02"));
    const campo = (await screen.findByRole("textbox", { name: /Horas de la semana del/ })) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "11" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    const r = onCambio.mock.calls.at(-1)![0] as Resultado<BorradorDelMapa>;
    expect(r.ok && r.borrador.horas_a_mano).toEqual({ "2026-11-02": 11 });
  });
});
