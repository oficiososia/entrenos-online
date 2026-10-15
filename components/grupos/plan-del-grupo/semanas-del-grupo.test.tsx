// @vitest-environment jsdom

/**
 * La columna de TOTAL de la semana del grupo es la de LO QUE SE VE: la del
 * grupo, o con «ver como Luis», lo que recibe Luis (sin lo que no le llega y
 * con lo que le cambiaste a mano). Se mira lo que la semana le pasa a la
 * columna (`ResumenDeLaSemana`, que pinta otro módulo).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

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
      frase: "Quitado para Luis",
      fecha: "2026-10-20",
      carga: { tipo: "ninguna" },
    };
    expect(total(plan([quitado]), "luis")).toEqual({ duracion: 0, sesiones: 0 });
  });
});
