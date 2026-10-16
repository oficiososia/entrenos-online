// @vitest-environment jsdom

/**
 * El TOTAL de la semana del grupo, bajo su cabecera, es el de LO QUE SE VE: el
 * del grupo, o con «ver como Luis», lo que recibe Luis (sin lo que no le llega
 * y con lo que le cambiaste a mano). Se mira lo que la semana le pasa al
 * total (`ResumenDeLaSemana`, que pinta otro módulo) y dónde lo pone.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import type { TotalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import type { CambioVisible, HuecoVista, PlanDelGrupoLeido, RecibeElAtleta } from "@/lib/grupos/plan-del-grupo-queries";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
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
  render(<SemanasDelGrupo grupoId="g" plan={p} semanaId="s1" verComo={verComo} onAbrirHueco={() => {}} huecoAbierto={null} />);
  const t = screen.getByTestId("total");
  return { duracion: Number(t.dataset.duracion), sesiones: Number(t.dataset.sesiones) };
}

afterEach(cleanup);

describe("SemanasDelGrupo — el TOTAL de lo que se ve", () => {
  it("va debajo de la cabecera de la semana, a la izquierda: la fila son la cabecera y los siete días", () => {
    render(<SemanasDelGrupo grupoId="g" plan={plan()} semanaId="s1" verComo="luis" onAbrirHueco={() => {}} huecoAbierto={null} />);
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
    render(<SemanasDelGrupo grupoId="g" plan={p} semanaId="s1" verComo={null} onAbrirHueco={() => {}} huecoAbierto={null} />);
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
