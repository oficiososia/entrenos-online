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

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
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
  router.replace.mockClear();
  router.refresh.mockClear();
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

describe("la temporada continua (23-oct-2026): sin tarjeta del plan y sin bordes al pasar de mes", () => {
  it("con el plan guardado y sin cambios no hay tarjeta del plan ni «Empieza / Termina»", () => {
    pintar();
    expect(screen.queryByRole("region", { name: "Estado del mapa" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Inicio y fin" })).toBeNull();
    expect(screen.queryByText("Temporada")).toBeNull();
  });

  it("pasar de mes más allá del fin CREA las semanas que faltan (sin preguntar) y vuelve a leer la página", async () => {
    const asegurarSemanas = vi.fn(async (fechas: string[]) => ({
      ok: true as const,
      data: { semanas: fechas.map((l) => ({ lunes: l, microcycleId: `s-${l}`, planId: "p1" })), creadas: fechas.length },
    }));
    pintar({ apertura: { semana: null, mes: "2027-01" }, acciones: { asegurarSemanas } as unknown as PropsDelMapa["acciones"] });
    await act(async () => {
      fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    });
    expect(ultimo().mes).toBe("2027-02");
    expect(asegurarSemanas).toHaveBeenCalledWith(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
    expect(router.refresh).toHaveBeenCalled();
    // Nada queda «sin guardar»: ya está escrito.
    expect(finDelBorrador(tabla.props!.borrador)).toBe("2027-01-31");
    expect(screen.queryByRole("region", { name: "Estado del mapa" })).toBeNull();
  });

  it("si las semanas nuevas nacen en el contenedor de la temporada siguiente, el mapa se pasa a él", async () => {
    const asegurarSemanas = vi.fn(async (fechas: string[]) => ({
      ok: true as const,
      data: { semanas: fechas.map((l) => ({ lunes: l, microcycleId: `s-${l}`, planId: "p2" })), creadas: fechas.length },
    }));
    pintar({ apertura: { semana: null, mes: "2027-01" }, acciones: { asegurarSemanas } as unknown as PropsDelMapa["acciones"] });
    await act(async () => {
      fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    });
    expect(router.replace).toHaveBeenCalledWith("/athletes/a1/temporada?plan=p2&mes=2027-02", { scroll: false });
  });

  it("un mes que ya cubre OTRO contenedor del dueño: se pasa a él sin escribir nada", () => {
    const asegurarSemanas = vi.fn();
    const d = { ...datos("2026-10-16"), contenedores: [{ id: "p0", inicio: "2026-06-01", fin: "2026-10-18" }] };
    pintar({ datos: d, apertura: { semana: null, mes: "2026-10" }, acciones: { asegurarSemanas } as unknown as PropsDelMapa["acciones"] });
    fireEvent.click(mes().getByRole("button", { name: "Mes anterior" }));
    expect(router.replace).toHaveBeenCalledWith("/athletes/a1/temporada?plan=p0&mes=2026-09", { scroll: false });
    expect(asegurarSemanas).not.toHaveBeenCalled();
  });

  it("con cambios sin guardar (o sin la acción) no se escribe: el borrador crece con semanas en blanco y «Deshacer» lo quita", () => {
    pintar({ apertura: { semana: null, mes: "2027-01" } });
    fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    expect(ultimo().mes).toBe("2027-02");
    const b = tabla.props!.borrador;
    expect(finDelBorrador(b)).toBe("2027-02-28");
    // Su único bloque ya está en blanco: crece él (15 + 4 semanas), no se apila otro vacío.
    expect(b.bloques).toHaveLength(1);
    expect(b.bloques[0]).toMatchObject({ semanas: 19, objetivo: null, tipos: {} });
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(finDelBorrador(tabla.props!.borrador)).toBe("2027-01-31");
  });

  it("antes del inicio no se crea nada", () => {
    const asegurarSemanas = vi.fn();
    pintar({ apertura: { semana: null, mes: "2026-10" }, acciones: { asegurarSemanas } as unknown as PropsDelMapa["acciones"] });
    fireEvent.click(mes().getByRole("button", { name: "Mes anterior" }));
    expect(ultimo().mes).toBe("2026-09");
    expect(asegurarSemanas).not.toHaveBeenCalled();
    expect(tabla.props!.borrador.inicio).toBe("2026-10-19");
  });

  it("dentro del plan, pasar de mes no toca el fin", () => {
    pintar();
    fireEvent.click(mes().getByRole("button", { name: "Mes siguiente" }));
    expect(finDelBorrador(tabla.props!.borrador)).toBe("2027-01-31");
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Estado del mapa" })).toBeNull();
  });

  it("un borrador nuevo sigue teniendo su «Empieza / Termina»", () => {
    pintar({ nuevo: true });
    expect(screen.getByRole("region", { name: "Inicio y fin" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Estado del mapa" })).toBeTruthy();
  });

  it("sin NINGÚN plan: el calendario nace solo con las semanas del mes de hoy (sin borrador) y la página se vuelve a leer", async () => {
    const asegurarSemanas = vi.fn(async (fechas: string[]) => ({
      ok: true as const,
      data: { semanas: fechas.map((l) => ({ lunes: l, microcycleId: `s-${l}`, planId: "nuevo" })), creadas: fechas.length },
    }));
    const d = { ...datos("2026-10-23"), plan: null, contenedores: [] };
    await act(async () => {
      pintar({ datos: d, nuevo: true, acciones: { asegurarSemanas } as unknown as PropsDelMapa["acciones"] });
    });
    expect(asegurarSemanas).toHaveBeenCalledWith(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Inicio y fin" })).toBeNull();
  });

  it("si no puede nacer, se queda el borrador de siempre", async () => {
    const asegurarSemanas = vi.fn(async () => ({ ok: false as const, error: "No se pudo." }));
    const d = { ...datos("2026-10-23"), plan: null, contenedores: [] };
    await act(async () => {
      pintar({ datos: d, nuevo: true, acciones: { asegurarSemanas } as unknown as PropsDelMapa["acciones"] });
    });
    expect(screen.getByRole("region", { name: "Inicio y fin" })).toBeTruthy();
  });

  it("con otros planes del dueño (un `?nuevo=1`), no nace nada: es el borrador que pidió", async () => {
    const asegurarSemanas = vi.fn();
    const d = { ...datos("2026-10-23"), contenedores: [{ id: "p1", inicio: "2026-10-19", fin: "2027-01-31" }] };
    await act(async () => {
      pintar({ datos: d, nuevo: true, acciones: { asegurarSemanas } as unknown as PropsDelMapa["acciones"] });
    });
    expect(asegurarSemanas).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Inicio y fin" })).toBeTruthy();
  });
});
