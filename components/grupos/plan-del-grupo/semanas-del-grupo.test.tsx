// @vitest-environment jsdom

/**
 * El TOTAL de la semana del grupo, bajo su cabecera, es el de LO QUE SE VE: el
 * del grupo, o con «ver como Luis», lo que recibe Luis (sin lo que no le llega
 * y con lo que le cambiaste a mano). Se mira lo que la semana le pasa al
 * total (`ResumenDeLaSemana`, que pinta otro módulo) y dónde lo pone.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import type { TotalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import type { CambioVisible, HuecoVista, PlanDelGrupoLeido, RecibeElAtleta } from "@/lib/grupos/plan-del-grupo-queries";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const semanas = vi.hoisted(() => ({ asegurar: vi.fn() }));
vi.mock("@/app/(app)/periodization/semanas-actions", () => ({ asegurarSemanasAction: semanas.asegurar }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/athletes/grupos/plan-del-grupo-actions", () => ({
  cambiarHuecoAction: vi.fn(),
  quitarHuecoAction: vi.fn(),
  duplicarHuecosAction: vi.fn(),
  deshacerDuplicadoDeHuecosAction: vi.fn(),
  previsualizarDuplicadoDeHuecosAction: vi.fn(),
}));
vi.mock("@/components/periodization/resumen-de-la-semana", () => ({
  ResumenDeLaSemana: ({ totales }: { totales: TotalesDeAsignaciones }) => (
    <div data-testid="total" data-duracion={totales.duracionTotal} data-sesiones={totales.sesionesTotales} />
  ),
}));

const { SemanasDelGrupo } = await import("./semanas-del-grupo");

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;

function hueco(over: Partial<HuecoVista>): HuecoVista {
  return {
    id: "h",
    microcycleId: "s1",
    weekStart: "2026-10-19",
    dia: 2,
    orden: 0,
    hora: null,
    disciplina: "carrera",
    zona: "Z4",
    familyId: null,
    peldano: null,
    workoutId: 501,
    nivelRef: 5,
    titulo: null,
    fijado: false,
    notas: null,
    revision: 1,
    borrado: false,
    carreraId: null,
    tituloVisible: "6×1000",
    escalera: null,
    textoEscalera: null,
    duracionS: 3600,
    metros: null,
    ...over,
  };
}

function recibe(duracionS: number, over: Partial<RecibeElAtleta> = {}): RecibeElAtleta {
  return { workoutId: 9, titulo: "suyo", texto: null, nota: null, duracionS, metros: null, enSuPlan: null, ...over };
}

function plan(cambios: CambioVisible[] = []): Activo {
  return {
    estado: "activo",
    plan: { id: "p", nombre: "Plan", start_date: "2026-10-19", end_date: "2026-11-01" },
    semanas: [{ id: "s1", weekStart: "2026-10-19", descarga: false, numero: 1, mesocycleId: "m", tipo: null, fase: null }],
    huecos: [hueco({ id: "a", duracionS: 3600 }), hueco({ id: "b", dia: 4, duracionS: 3000, carreraId: "c-1" })],
    miembros: [{ athleteId: "luis", nombre: "Luis", planId: null }],
    recibe: { luis: { a: recibe(2400), b: recibe(2000, { noLeLlega: true }) } },
    cambios,
    ultimaAplicacion: null,
    pendientesDeAplicar: 0,
    carrerasDelPlan: [],
  };
}

function total(p: Activo, verComo: string | null) {
  render(<SemanasDelGrupo grupoId="g" plan={p} lunes={["2026-10-19"]} verComo={verComo} onAbrirHueco={() => {}} huecoAbierto={null} />);
  const t = screen.getByTestId("total");
  return { duracion: Number(t.dataset.duracion), sesiones: Number(t.dataset.sesiones) };
}

afterEach(cleanup);

describe("SemanasDelGrupo — el TOTAL de lo que se ve", () => {
  it("va debajo de la cabecera de la semana, a la izquierda: la fila son la cabecera y los siete días", () => {
    render(<SemanasDelGrupo grupoId="g" plan={plan()} lunes={["2026-10-19"]} verComo="luis" onAbrirHueco={() => {}} huecoAbierto={null} />);
    const cabecera = screen.getByTestId("total").parentElement!;
    const fila = cabecera.parentElement!;
    expect(fila.getAttribute("data-semana-del-grupo")).toBe("s1");
    expect(fila.firstElementChild).toBe(cabecera);
    expect(cabecera.lastElementChild).toBe(screen.getByTestId("total"));
    expect(cabecera.textContent).toContain("Sem 1");
    expect(fila.children).toHaveLength(8);
  });

  it("la del grupo: los entrenos de referencia de todos sus huecos", () => {
    expect(total(plan(), null)).toEqual({ duracion: 6600, sesiones: 2 });
  });

  it("«ver como Luis»: lo que recibe él, sin el hueco que no le llega", () => {
    expect(total(plan(), "luis")).toEqual({ duracion: 2400, sesiones: 1 });
  });

  it("«ver como Luis» con lo que le cambiaste: lo que le quitaste no cuenta", () => {
    const quitado: CambioVisible = {
      athleteId: "luis",
      nombre: "Luis",
      slotId: "a",
      tipo: "quitado",
      conflicto: false,
      frase: "Luis · mar · Carrera Z4 · quitado",
      fecha: "2026-10-20",
      carga: { tipo: "ninguna" },
    };
    expect(total(plan([quitado]), "luis")).toEqual({ duracion: 0, sesiones: 0 });
  });
});

describe("la tarjeta del hueco en iPad — todo a la vista, sin pasar el ratón", () => {
  function pintar(over: Partial<HuecoVista> = {}) {
    const p = { ...plan(), huecos: [hueco({ id: "a", textoEscalera: "peldaño 5/10 · N6", ...over })] };
    render(<SemanasDelGrupo grupoId="g" plan={p} lunes={["2026-10-19"]} verComo={null} onAbrirHueco={() => {}} huecoAbierto={null} />);
  }

  it("el peldaño se lee entero: ni recortado ni escondido en un `title`", () => {
    pintar();
    const peldano = screen.getByText("peldaño 5/10 · N6");
    expect(peldano.getAttribute("title")).toBeNull();
    expect(peldano.className).not.toMatch(/truncate/);
  });

  it("«…»: los días en una fila de siete (el suyo, apagado), ancho sin partir líneas, y «Quitar del grupo» separado", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Acciones del hueco/ }));
    const menu = await screen.findByTestId("acciones-del-hueco");
    expect(menu.className).toMatch(/min-w-84/);
    expect(menu.className).toMatch(/whitespace-nowrap/);
    const dias = within(menu).getAllByRole("menuitem", { name: /^Pasar al / });
    expect(dias.map((d) => d.textContent)).toEqual(["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]);
    expect(dias[1]!.getAttribute("aria-disabled") ?? dias[1]!.getAttribute("data-disabled")).not.toBeNull();
    const quitar = within(menu).getByRole("menuitem", { name: /Quitar del grupo/ });
    expect(quitar.previousElementSibling?.getAttribute("role")).toBe("separator");
  });
});

describe("SemanasDelGrupo — el MES: sus semanas apiladas, como el calendario de TP", () => {
  // Octubre de 2026: 28-sep, 5, 12, 19 y 26-oct. El plan tiene la del 19 (s1) y la del 26 (s2).
  const OCTUBRE = ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"];
  function delMes(): Activo {
    const p = plan();
    return {
      ...p,
      semanas: [...p.semanas, { id: "s2", weekStart: "2026-10-26", descarga: true, numero: 2, mesocycleId: "m", tipo: "Descarga", fase: null }],
      huecos: [...p.huecos, hueco({ id: "c", microcycleId: "s2", weekStart: "2026-10-26", dia: 7, duracionS: 1200 })],
    };
  }
  function pintarMes(props: Partial<React.ComponentProps<typeof SemanasDelGrupo>> = {}) {
    return render(
      <SemanasDelGrupo
        grupoId="g"
        plan={delMes()}
        lunes={OCTUBRE}
        mes="2026-10"
        verComo={null}
        onAbrirHueco={() => {}}
        huecoAbierto={null}
        {...props}
      />,
    );
  }

  it("una fila por semana del mes, en orden: las del plan con sus huecos, y las que aún no existen con su «Añadir» (temporada continua)", () => {
    const { container } = pintarMes();
    const filas = [...container.querySelectorAll("[data-semana-del-grupo], [data-semana-fuera-del-plan]")];
    expect(filas.map((f) => f.getAttribute("data-semana-del-grupo") ?? f.getAttribute("data-semana-fuera-del-plan"))).toEqual([
      "2026-09-28",
      "2026-10-05",
      "2026-10-12",
      "s1",
      "s2",
    ]);
    for (const f of container.querySelectorAll("[data-semana-fuera-del-plan]")) {
      expect(within(f as HTMLElement).queryAllByRole("button", { name: /Añadir sesión/ })).toHaveLength(7);
    }
    const s2 = container.querySelector('[data-semana-del-grupo="s2"]') as HTMLElement;
    expect(within(s2).getAllByRole("button", { name: /Añadir sesión/ })).toHaveLength(7);
    // UNA cabecera de días para todo el mes.
    expect(screen.getAllByText("Lun")).toHaveLength(1);
  });

  it("cada semana, su total; y «ver como Luis» vale en TODAS", () => {
    const { unmount } = pintarMes();
    expect(screen.getAllByTestId("total").map((t) => Number(t.dataset.duracion))).toEqual([6600, 1200]);
    unmount();
    const p = delMes();
    pintarMes({ plan: { ...p, recibe: { luis: { ...p.recibe.luis, c: recibe(900) } } }, verComo: "luis" });
    expect(screen.getAllByTestId("total").map((t) => Number(t.dataset.duracion))).toEqual([2400, 900]);
  });

  it("las horas que el mapa prevé, por semana", () => {
    const horasDe = vi.fn((l: string) => (l === "2026-10-26" ? 7.5 : null));
    pintarMes({ horasDe });
    expect(horasDe.mock.calls.map((c) => c[0])).toEqual(["2026-10-19", "2026-10-26"]);
  });

  it("los días de los meses de al lado, apagados (28-30 sep y 1-nov); el 1-nov se trabaja igual", () => {
    const { container } = pintarMes();
    const fuera = [...container.querySelectorAll("[data-fuera-del-mes]")];
    expect(fuera).toHaveLength(4);
    const s2 = container.querySelector('[data-semana-del-grupo="s2"]') as HTMLElement;
    const unoDeNov = within(s2).getByRole("button", { name: "Añadir sesión el 2026-11-01" }).closest("[data-day-cell]");
    expect(unoDeNov?.hasAttribute("data-fuera-del-mes")).toBe(true);
    expect(unoDeNov?.textContent).toContain("1 nov");
  });

  it("la semana tocada en el mapa, resaltada; se trae a la vista solo tras un toque (salto > 0)", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { container, rerender } = pintarMes({ resaltada: "2026-10-26", salto: 0 });
    const fila = (l: string) => container.querySelector(`[data-lunes="${l}"]`)!;
    expect(fila("2026-10-26").getAttribute("data-resaltada")).toBe("true");
    expect(fila("2026-10-19").getAttribute("data-resaltada")).toBe("false");
    expect(scroll).not.toHaveBeenCalled();
    rerender(
      <SemanasDelGrupo
        grupoId="g"
        plan={delMes()}
        lunes={OCTUBRE}
        mes="2026-10"
        resaltada="2026-10-19"
        salto={1}
        verComo={null}
        onAbrirHueco={() => {}}
        huecoAbierto={null}
      />,
    );
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(fila("2026-10-19"));
  });

  it("«Añadir» abre el hueco de ESA semana y ese día", () => {
    const abrir = vi.fn();
    pintarMes({ onAbrirHueco: abrir });
    fireEvent.click(screen.getByRole("button", { name: "Añadir sesión el 2026-10-27" }));
    expect(abrir).toHaveBeenCalledWith({ microcycleId: "s2", dia: 2, fecha: "2026-10-27", etiquetaSemana: "Sem 2 · semana del 26 oct" });
  });
});

describe("SemanasDelGrupo — un día sin semana (temporada continua, 23-oct-2026)", () => {
  const OCT = ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"];

  it("«Añadir» crea la semana (vacía, sin preguntar) y abre su hueco", async () => {
    semanas.asegurar.mockResolvedValue({ ok: true, data: { semanas: [{ lunes: "2026-10-12", microcycleId: "s0", planId: "p" }], creadas: 1 } });
    const abrir = vi.fn();
    const { container } = render(
      <SemanasDelGrupo grupoId="g" plan={plan()} lunes={OCT} mes="2026-10" verComo={null} onAbrirHueco={abrir} huecoAbierto={null} />,
    );
    const fuera = container.querySelector('[data-semana-fuera-del-plan="2026-10-12"]') as HTMLElement;
    await act(async () => {
      fireEvent.click(within(fuera).getAllByRole("button", { name: /Añadir sesión/ })[2]!);
    });
    expect(semanas.asegurar).toHaveBeenCalledWith({ tipo: "grupo", id: "g" }, ["2026-10-14"]);
    expect(router.refresh).toHaveBeenCalled();
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ microcycleId: "s0", dia: 3, fecha: "2026-10-14" }));
  });

  it("si la semana nace en el contenedor de otra temporada, se queda en el mes y abre su hueco con SU plan", async () => {
    semanas.asegurar.mockResolvedValue({ ok: true, data: { semanas: [{ lunes: "2026-10-12", microcycleId: "s9", planId: "otro" }], creadas: 1 } });
    const abrir = vi.fn();
    const { container } = render(
      <SemanasDelGrupo grupoId="g" plan={plan()} lunes={OCT} mes="2026-10" verComo={null} onAbrirHueco={abrir} huecoAbierto={null} />,
    );
    const fuera = container.querySelector('[data-semana-fuera-del-plan="2026-10-12"]') as HTMLElement;
    await act(async () => {
      fireEvent.click(within(fuera).getAllByRole("button", { name: /Añadir sesión/ })[0]!);
    });
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalled();
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ planId: "otro", microcycleId: "s9", dia: 1, fecha: "2026-10-12" }));
  });
});

describe("SemanasDelGrupo — el mes que cruza el 1-nov, sin costura", () => {
  const NOV = ["2026-10-26", "2026-11-02", "2026-11-09"];
  /** El abierto: la temporada 26/27, desde el 2-nov. */
  function nueva(): Activo {
    return {
      ...plan(),
      plan: { id: "p27", nombre: "26/27", start_date: "2026-11-02", end_date: "2026-11-15" },
      semanas: [
        { id: "n2", weekStart: "2026-11-02", descarga: false, numero: 1, mesocycleId: "m2", tipo: null, fase: null },
        { id: "n9", weekStart: "2026-11-09", descarga: false, numero: 2, mesocycleId: "m2", tipo: null, fase: null },
      ],
      huecos: [],
      recibe: {},
    };
  }
  /** La vecina: la 25/26, que acaba con la semana del 26-oct (con un hueco ese martes). */
  function vieja(): Activo {
    return {
      ...plan(),
      plan: { id: "p26", nombre: "25/26", start_date: "2026-10-19", end_date: "2026-11-01" },
      semanas: [{ id: "v26", weekStart: "2026-10-26", descarga: false, numero: 2, mesocycleId: "m1", tipo: null, fase: null }],
      huecos: [hueco({ id: "x", microcycleId: "v26", weekStart: "2026-10-26", duracionS: 1800 })],
      recibe: { luis: { x: recibe(1200) } },
    };
  }

  it("la semana del 26-oct sale con su plan, sus huecos y su nº; nada «sin semana»", () => {
    const { container } = render(
      <SemanasDelGrupo grupoId="g" plan={nueva()} vecinos={[vieja()]} lunes={NOV} mes="2026-11" verComo={null} onAbrirHueco={() => {}} huecoAbierto={null} />,
    );
    expect(container.querySelectorAll("[data-semana-fuera-del-plan]")).toHaveLength(0);
    expect([...container.querySelectorAll("[data-semana-del-grupo]")].map((e) => e.getAttribute("data-semana-del-grupo"))).toEqual(["v26", "n2", "n9"]);
    const v26 = container.querySelector('[data-semana-del-grupo="v26"]') as HTMLElement;
    expect(v26.textContent).toContain("Sem 2");
    expect(Number(within(v26).getByTestId("total").dataset.duracion)).toBe(1800);
  });

  it("«ver como Luis» en la semana vecina, con lo que recibe en ESE plan", () => {
    const { container } = render(
      <SemanasDelGrupo grupoId="g" plan={nueva()} vecinos={[vieja()]} lunes={NOV} mes="2026-11" verComo="luis" onAbrirHueco={() => {}} huecoAbierto={null} />,
    );
    const v26 = container.querySelector('[data-semana-del-grupo="v26"]') as HTMLElement;
    expect(Number(within(v26).getByTestId("total").dataset.duracion)).toBe(1200);
  });

  it("«Añadir» en la semana vecina abre su hueco con SU plan", () => {
    const abrir = vi.fn();
    render(
      <SemanasDelGrupo grupoId="g" plan={nueva()} vecinos={[vieja()]} lunes={NOV} mes="2026-11" verComo={null} onAbrirHueco={abrir} huecoAbierto={null} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Añadir sesión el 2026-10-27" }));
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ planId: "p26", microcycleId: "v26", dia: 2 }));
  });
});
