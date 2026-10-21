// @vitest-environment jsdom

/**
 * El panel de la MINI SEMANA de un bloque: un bloque sin la suya enseña su
 * punto de partida (la temporada traducida) como propuesta; el primer toque la
 * guarda entera como suya; cada gesto guarda la mini semana ENTERA; si falla,
 * vuelve a lo guardado y lo dice; «Temporada» la quita; «‹anterior› ▸» copia
 * la del bloque anterior; las dianas son de 44 px en pantalla táctil; y el pie
 * marca los días de más y las horas que se pasan, sin texto.
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { MiniSemanaDelBloque, SesionTipo } from "@/lib/periodization/mini-semana";
import type { AccionesDeLaMiniSemana } from "@/lib/periodization/mapa-temporada/fuente";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
// «Poner la semana» (su botón vive en la cabecera del panel): su test está en poner-la-semana.test.tsx.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/(app)/periodization/poner-la-semana-actions", () => ({
  semanasParaPonerAction: vi.fn(),
  previsualizarPonerLaSemanaAction: vi.fn(),
  ponerLaSemanaAction: vi.fn(),
  deshacerPonerLaSemanaAction: vi.fn(),
}));

const { PanelDeLaMiniSemana } = await import("./mini-semana-del-bloque");

afterEach(() => cleanup());

const BLOQUE: MiniSemanaDelBloque = { mesocicloId: "m2", inicio: "2026-11-02", fin: "2026-11-29", propia: false, sesiones: [] };
const ses = (over: Partial<SesionTipo> & Pick<SesionTipo, "id" | "dia">): SesionTipo => ({
  orden: 0,
  disciplina: "natacion",
  tipo: "suave",
  zonas: [],
  caracter: null,
  duracionS: null,
  nota: null,
  ...over,
});

/** El panel con el estado en un padre, como lo monta el mapa. */
function Montado({
  inicial = BLOQUE,
  anterior = null,
  acciones,
  horas = null,
}: {
  inicial?: MiniSemanaDelBloque;
  anterior?: MiniSemanaDelBloque | null;
  acciones: AccionesDeLaMiniSemana;
  horas?: number | null;
}) {
  const [bloque, setBloque] = React.useState(inicial);
  return (
    <PanelDeLaMiniSemana
      planId="plan"
      bloque={bloque}
      anterior={anterior}
      pinesDeLaTemporada={[{ disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 }]}
      titulo="Bloque 2 · 2 nov – 29 nov · 4 sem"
      nombreDelAnterior="Bloque 1"
      horasDelBloque={horas}
      acciones={acciones}
      onCambio={setBloque}
      onCerrar={() => {}}
    />
  );
}

const devuelveLoPedido = (): AccionesDeLaMiniSemana => ({
  guardar: vi.fn(async (i) => ({ ok: true as const, sesiones: i.sesiones })),
  usarLaDeLaTemporada: vi.fn(async () => ({ ok: true as const })),
});

const dia = (nombre: string) => screen.getByRole("group", { name: nombre });

describe("PanelDeLaMiniSemana", () => {
  it("sin la suya: la temporada traducida, en borde de puntos; sin «Temporada»", () => {
    render(<Montado acciones={devuelveLoPedido()} />);
    // La larga heredada entra en Z1 (en Cejuela el rodaje y el largo son Z1; 21-oct-2026).
    const larga = within(dia("sábado")).getByRole("button", { name: "Bici · larga · Z1" });
    expect(larga.closest("[data-mini-sesion]")!.className).toContain("border-dashed");
    expect(screen.queryByRole("button", { name: "Temporada" })).toBeNull();
  });

  it("＋ en un día: guarda la mini semana ENTERA (con lo heredado) y deja de ser propuesta", async () => {
    const acciones = devuelveLoPedido();
    render(<Montado acciones={acciones} />);
    fireEvent.click(screen.getByRole("button", { name: "Añadir una sesión el lunes" }));
    await waitFor(() => expect(acciones.guardar).toHaveBeenCalledTimes(1));
    const enviado = (acciones.guardar as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { planId: string; mesocicloId: string; sesiones: SesionTipo[] };
    expect(enviado.planId).toBe("plan");
    expect(enviado.mesocicloId).toBe("m2");
    expect(enviado.sesiones.map((s) => [s.dia, s.disciplina, s.tipo])).toEqual([
      [1, "natacion", "suave"],
      [6, "ciclismo", "larga"],
    ]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Temporada" })).toBeTruthy());
    const larga = within(dia("sábado")).getByRole("button", { name: "Bici · larga · Z1" });
    expect(larga.closest("[data-mini-sesion]")!.className).not.toContain("border-dashed");
  });

  it("tocar una tarjeta abre sus chips; una zona se guarda al momento", async () => {
    const acciones = devuelveLoPedido();
    render(<Montado inicial={{ ...BLOQUE, propia: true, sesiones: [ses({ id: "a", dia: 2, tipo: "series", disciplina: "ciclismo" })] }} acciones={acciones} />);
    fireEvent.click(within(dia("martes")).getByRole("button", { name: "Bici · series" }));
    fireEvent.click(await screen.findByRole("button", { name: "Z4" }));
    await waitFor(() => expect(acciones.guardar).toHaveBeenCalledTimes(1));
    expect((acciones.guardar as ReturnType<typeof vi.fn>).mock.calls[0]![0].sesiones[0].zonas).toEqual(["Z4"]);
    await waitFor(() => expect(within(dia("martes")).getByRole("button", { name: "Bici · series · Z4" })).toBeTruthy());
  });

  it("si guardar falla, vuelve a lo guardado y lo dice", async () => {
    const acciones: AccionesDeLaMiniSemana = {
      guardar: vi.fn(async () => ({ ok: false as const, error: "Falta aplicar un cambio en la base" })),
      usarLaDeLaTemporada: vi.fn(),
    };
    render(<Montado acciones={acciones} />);
    fireEvent.click(screen.getByRole("button", { name: "Añadir una sesión el lunes" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Falta aplicar un cambio"));
    expect(within(dia("lunes")).queryAllByRole("button", { name: /^Nado/ })).toHaveLength(0);
  });

  it("«Temporada» quita la suya; «Bloque 1 ▸» copia la del anterior", async () => {
    const acciones = devuelveLoPedido();
    const anterior: MiniSemanaDelBloque = { ...BLOQUE, mesocicloId: "m1", inicio: "2026-10-05", propia: true, sesiones: [ses({ id: "x", dia: 4, disciplina: "carrera" })] };
    render(<Montado inicial={{ ...BLOQUE, propia: true, sesiones: [] }} anterior={anterior} acciones={acciones} />);
    fireEvent.click(screen.getByRole("button", { name: "Bloque 1 ▸" }));
    await waitFor(() => expect(within(dia("jueves")).getByRole("button", { name: "Carrera · suave" })).toBeTruthy());
    const copia = (acciones.guardar as ReturnType<typeof vi.fn>).mock.calls[0]![0].sesiones as SesionTipo[];
    expect(copia).toHaveLength(1);
    expect(copia[0]!.id).not.toBe("x");
    fireEvent.click(screen.getByRole("button", { name: "Temporada" }));
    await waitFor(() => expect(acciones.usarLaDeLaTemporada).toHaveBeenCalledWith({ planId: "plan", mesocicloId: "m2" }));
  });

  it("«Poner la semana» solo con la mini semana propia y alguna sesión que no sea gym", () => {
    const { unmount } = render(<Montado acciones={devuelveLoPedido()} />);
    expect(screen.queryByRole("button", { name: "Poner la semana" })).toBeNull(); // propuesta
    unmount();
    const propia = { ...BLOQUE, propia: true };
    const u2 = render(<Montado inicial={{ ...propia, sesiones: [] }} acciones={devuelveLoPedido()} />);
    expect(screen.queryByRole("button", { name: "Poner la semana" })).toBeNull(); // vacía
    u2.unmount();
    const u3 = render(<Montado inicial={{ ...propia, sesiones: [ses({ id: "g", dia: 2, disciplina: "gimnasio", tipo: "gym" })] }} acciones={devuelveLoPedido()} />);
    expect(screen.queryByRole("button", { name: "Poner la semana" })).toBeNull(); // solo gym
    u3.unmount();
    render(<Montado inicial={{ ...propia, sesiones: [ses({ id: "n", dia: 1 })] }} acciones={devuelveLoPedido()} />);
    expect(screen.getByRole("button", { name: "Poner la semana" })).toBeTruthy();
  });

  it("pie: los días de más y las horas que se pasan, en aviso", () => {
    const siete = [1, 2, 3, 4, 5, 6, 7].map((d) => ses({ id: `s${d}`, dia: d, duracionS: 7200 }));
    render(<Montado inicial={{ ...BLOQUE, propia: true, sesiones: siete }} acciones={devuelveLoPedido()} horas={10} />);
    expect(screen.getByLabelText("7 días de entreno").className).toContain("text-amber-700");
    const horas = screen.getByLabelText("Horas puestas frente a las del bloque");
    expect(horas.textContent).toBe("Σ 14h / 10h");
    expect(horas.className).toContain("text-amber-700");
  });

  it("dianas de 44 px: ＋ y las tarjetas", () => {
    render(<Montado acciones={devuelveLoPedido()} />);
    expect(screen.getByRole("button", { name: "Añadir una sesión el lunes" }).className).toContain("min-h-11");
    expect(within(dia("sábado")).getByRole("button", { name: "Bici · larga · Z1" }).closest("[data-mini-sesion]")!.className).toContain("min-h-11");
  });
});
