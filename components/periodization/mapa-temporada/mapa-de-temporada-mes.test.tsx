// @vitest-environment jsdom

/**
 * EL MES debajo del mapa de temporada (`MapaDeTemporada`): con qué mes y
 * semana se abre, «‹ ›» de mes en mes, «Hoy», y tocar una semana en la tabla
 * la resalta y salta a su mes. Lo que se mira es lo que el mapa le da al dueño
 * (`filasDelMes`), que es quien pinta las filas. La tabla, los avisos, el
 * diálogo de guardar y «CTL de» no participan: van de marca.
 */

import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { borradorEnBlanco, finDelBorrador, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import type { DatosDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import type { MesAbierto, PropsDelMapa } from "./mapa-de-temporada";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }) }));
const avisos = vi.hoisted(() => ({ message: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: avisos.message }) }));

type PropsDeLaTabla = { onSemana?: (l: string) => void; semanaAbierta: string | null; borrador: BorradorDelMapa };
const tabla = vi.hoisted(() => ({ props: null as null | PropsDeLaTabla }));
vi.mock("./tabla-del-mapa", () => ({
  TablaDelMapa: (p: PropsDeLaTabla) => {
    tabla.props = p;
    return null;
  },
}));
vi.mock("./avisos-del-mapa", () => ({ AvisosDelMapa: () => null }));
vi.mock("./guardar-dialogo", () => ({ GuardarDialogo: () => null }));
vi.mock("./ver-como", () => ({ VerComo: () => null, opcionDelGrupo: () => null }));
vi.mock("@/lib/periodization/mapa-temporada/fuente", () => ({
  // Las horas que el mapa prevé: 10 la semana del 26-oct, ninguna las demás.
  mapaDelBorrador: () => ({ semanas: [{ inicio: "2026-10-26", horas_total: 10 }], avisos: [] }),
}));

const { MapaDeTemporada } = await import("./mapa-de-temporada");

/** Plan del 19-oct-2026 al 31-ene-2027. */
function borrador(): BorradorDelMapa {
  const r = borradorEnBlanco("2026-10-19", "2027-01-31");
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}
vi.mock("@/lib/periodization/mapa-temporada/cambios-de-bloques", () => ({ borradorDesdeGuardado: () => borrador() }));

function datos(hoy: string): DatosDelMapa {
  return {
    hoy,
    dueno: { nombre: "Ana", ciclo: null, horas: null },
    plan: { id: "p1", nombre: "Temporada", inicio: "2026-10-19", fin: "2027-01-31", huecos: 0, aplicaciones: 0, guardado: {}, casillasCompletas: true },
    atletas: [],
    carrerasParaMotor: [],
    carreras: [],
    mezclasPorBanda: { short: {}, long: {}, all: {} },
    avisosDeLectura: [],
  } as unknown as DatosDelMapa;
}

let filas: ReturnType<typeof vi.fn<(m: MesAbierto) => React.ReactNode>>;
/** Lo último que el mapa le dio al dueño. */
const ultimo = () => filas.mock.calls.at(-1)![0];

function pintar(over: Partial<PropsDelMapa> = {}, hoy = "2026-10-16") {
  return render(
    <MapaDeTemporada
      datos={datos(hoy)}
      acciones={{} as PropsDelMapa["acciones"]}
      nuevo={false}
      ruta="/athletes/a1/temporada"
      claveBorradorLocal="k"
      notaDeVistaPrevia={null}
      filasDelMes={filas}
      {...over}
    />,
  );
}

function mes() {
  return within(screen.getByRole("region", { name: "Mes" }));
}

beforeEach(() => {
  filas = vi.fn((m: MesAbierto) => <div data-testid="filas" data-mes={m.mes} />);
  tabla.props = null;
  avisos.message.mockClear();
});
afterEach(cleanup);

describe("el mes debajo del mapa", () => {
  it("se abre en el mes de la primera semana del plan si hoy queda antes, con esa semana resaltada y sin salto", () => {
    pintar();
    expect(ultimo()).toMatchObject({
      mes: "2026-10",
      lunes: ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"],
      resaltada: "2026-10-19",
      salto: 0,
    });
    expect(mes().getByRole("heading").textContent).toBe("Octubre 2026");
    expect(tabla.props!.semanaAbierta).toBe("2026-10-19");
  });

  it("con la apertura que la página ya leyó (su `?mes=`)", () => {
    pintar({ apertura: { semana: null, mes: "2026-12" } });
    expect(ultimo()).toMatchObject({ mes: "2026-12", resaltada: null });
  });

  it("‹ › de mes en mes, cruzando el año; la semana resaltada no se pierde", () => {
    pintar();
    fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    expect(ultimo()).toMatchObject({ mes: "2027-01", resaltada: "2026-10-19", salto: 0 });
    expect(mes().getByRole("heading").textContent).toBe("Enero 2027");
    fireEvent.click(mes().getByRole("button", { name: "Mes anterior" }));
    expect(ultimo().mes).toBe("2026-12");
  });

  it("«Hoy»: el mes de hoy y su semana, resaltada y traída a la vista", () => {
    pintar({ apertura: { semana: null, mes: "2027-01" } }, "2026-11-11");
    fireEvent.click(mes().getByRole("button", { name: "Hoy" }));
    expect(ultimo()).toMatchObject({ mes: "2026-11", resaltada: "2026-11-09", salto: 1 });
  });

  it("tocar una semana en la tabla: se resalta y salta a SU mes", () => {
    pintar();
    act(() => tabla.props!.onSemana!("2026-12-14"));
    expect(ultimo()).toMatchObject({ mes: "2026-12", resaltada: "2026-12-14", salto: 1 });
    expect(tabla.props!.semanaAbierta).toBe("2026-12-14");
    act(() => tabla.props!.onSemana!("2027-01-04"));
    expect(ultimo()).toMatchObject({ mes: "2027-01", resaltada: "2027-01-04", salto: 2 });
  });

  it("tocar una semana partida que ya se ve no cambia de mes (pero sí la trae a la vista)", () => {
    pintar({ apertura: { semana: null, mes: "2026-11" } });
    // 26-oct → 1-nov está en noviembre.
    act(() => tabla.props!.onSemana!("2026-10-26"));
    expect(ultimo()).toMatchObject({ mes: "2026-11", resaltada: "2026-10-26", salto: 1 });
  });

  it("las horas que el mapa prevé, por semana", () => {
    pintar();
    expect(ultimo().horasDe("2026-10-26")).toBe(10);
    expect(ultimo().horasDe("2026-10-19")).toBeNull();
  });

  it("sin dueño que pinte filas no hay mes, y las semanas de la tabla no se tocan", () => {
    pintar({ filasDelMes: undefined });
    expect(screen.queryByRole("region", { name: "Mes" })).toBeNull();
    expect(tabla.props!.onSemana).toBeUndefined();
  });

  it("un borrador nuevo (sin plan guardado) no tiene mes debajo", () => {
    pintar({ nuevo: true });
    expect(screen.queryByRole("region", { name: "Mes" })).toBeNull();
    expect(filas).not.toHaveBeenCalled();
  });
});

describe("la temporada continua (23-oct-2026): sin tarjeta del plan y el fin crece solo", () => {
  it("con el plan guardado y sin cambios no hay tarjeta del plan ni «Empieza / Termina»", () => {
    pintar();
    expect(screen.queryByRole("region", { name: "Estado del mapa" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Inicio y fin" })).toBeNull();
    expect(screen.queryByText("Temporada")).toBeNull();
  });

  it("pasar de mes más allá del fin alarga el plan (sin guardar) y aparece «Guardar cambios…»; «Deshacer» lo quita", () => {
    pintar({ apertura: { semana: null, mes: "2027-01" } });
    fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    expect(ultimo().mes).toBe("2027-02");
    expect(finDelBorrador(tabla.props!.borrador)).toBe("2027-02-28");
    expect(avisos.message).toHaveBeenCalledWith(expect.stringMatching(/^Temporada hasta el .* · sin guardar$/));
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(finDelBorrador(tabla.props!.borrador)).toBe("2027-01-31");
  });

  it("dentro del plan, pasar de mes no toca el fin", () => {
    pintar();
    fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    expect(finDelBorrador(tabla.props!.borrador)).toBe("2027-01-31");
    expect(avisos.message).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Estado del mapa" })).toBeNull();
  });

  it("un borrador nuevo sigue teniendo su «Empieza / Termina»", () => {
    pintar({ nuevo: true });
    expect(screen.getByRole("region", { name: "Inicio y fin" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Estado del mapa" })).toBeTruthy();
  });
});
