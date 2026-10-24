// @vitest-environment jsdom

/**
 * «Poner la semana» — el botón del panel de la mini semana: abre, deja elegir
 * una semana del bloque (las vividas no), enseña el resumen (lo que se pone con
 * su tabla de peldaños, y «sin poner» con el porqué en una palabra) y solo
 * escribe con el clic, mandando la huella de lo enseñado. Dianas de 44 px.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { PrevisualizacionDePoner, SemanaParaPoner } from "@/lib/periodization/poner-la-semana-queries";

vi.mock("@/components/ui/select", () => import("@/components/periodization/select-de-prueba"));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), message: vi.fn() }) }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));

const semanasParaPonerAction = vi.fn();
const previsualizarPonerLaSemanaAction = vi.fn();
const ponerLaSemanaAction = vi.fn();
const deshacerPonerLaSemanaAction = vi.fn();
vi.mock("@/app/(app)/periodization/poner-la-semana-actions", () => ({
  semanasParaPonerAction: (...a: unknown[]) => semanasParaPonerAction(...a),
  previsualizarPonerLaSemanaAction: (...a: unknown[]) => previsualizarPonerLaSemanaAction(...a),
  ponerLaSemanaAction: (...a: unknown[]) => ponerLaSemanaAction(...a),
  deshacerPonerLaSemanaAction: (...a: unknown[]) => deshacerPonerLaSemanaAction(...a),
}));

const { toast } = await import("sonner");
const { PonerLaSemana } = await import("./poner-la-semana");

const SEMANAS: SemanaParaPoner[] = [
  { microcycleId: "mc0", weekStart: "2026-10-26", semanaDelBloque: 1, descarga: false, vivida: true },
  { microcycleId: "mc1", weekStart: "2026-11-02", semanaDelBloque: 2, descarga: false, vivida: false },
  { microcycleId: "mc2", weekStart: "2026-11-09", semanaDelBloque: 3, descarga: true, vivida: false },
];

const PLAN: PrevisualizacionDePoner = {
  destino: "atleta",
  microcycleId: "mc1",
  weekStart: "2026-11-02",
  semanaDelBloque: 2,
  esDescarga: false,
  lineas: [
    {
      sesionId: "s1", dia: 2, orden: 0, fecha: "2026-11-03", disciplina: "ciclismo", tipo: "series", texto: "Bici · series · Z4",
      estado: "poner", motivo: null, workoutId: 3102, escalera: [3101, 3102, 3103], claveEscalera: "n:2|24|1|7",
      motivoDelPeldano: "sube", peldano: 2, totalPeldanos: 3, zona: "Z4", duracionS: 5400,
    },
    {
      sesionId: "s2", dia: 3, orden: 0, fecha: "2026-11-04", disciplina: "carrera", tipo: "suave", texto: "Carrera · suave",
      estado: "intencion", motivo: "sin_entreno", workoutId: null, escalera: [], claveEscalera: null,
      motivoDelPeldano: null, peldano: null, totalPeldanos: 0, zona: null, duracionS: null,
    },
    {
      sesionId: "s3", dia: 6, orden: 0, fecha: "2026-11-07", disciplina: "natacion", tipo: "suave", texto: "Nado · suave",
      estado: "omitida", motivo: "sin_piscina", workoutId: null, escalera: [], claveEscalera: null,
      motivoDelPeldano: null, peldano: null, totalPeldanos: 0, zona: null, duracionS: null,
    },
  ],
  proyeccion: [{ sourceId: "s1", fecha: "2026-11-03", motivo: "sube", workoutId: 3102, escalera: "n:2|24|1|7", titulo: "8x400 Z4" }],
  escaleras: {
    "n:2|24|1|7": {
      peldanos: [
        { workoutId: 3101, indice: 1, texto: "6x400 Z4", maquina: false },
        { workoutId: 3102, indice: 2, texto: "7x400 Z4", maquina: false },
        { workoutId: 3103, indice: 3, texto: "8x400 Z4", maquina: false },
      ],
      coordenada: null,
    },
  },
  resumen: { poner: 1, intencion: 1, omitidas: 1, porMotivo: { sin_piscina: 1 }, porLesion: 0, porLesionPorDecidir: 0, porLesionQuitadas: 0 },
  horas: { excesoS: 2400, holguraS: 0 },
  firma: "FIRMA-1",
  porLesion: {},
};

function abrir() {
  render(<PonerLaSemana planId="plan" mesocicloId="m1" titulo="Bloque 2 · 2 nov – 29 nov" />);
  fireEvent.click(screen.getByRole("button", { name: "Poner la semana" }));
}

beforeEach(() => {
  semanasParaPonerAction.mockResolvedValue({ ok: true, data: SEMANAS });
  previsualizarPonerLaSemanaAction.mockResolvedValue({ ok: true, data: PLAN });
  ponerLaSemanaAction.mockResolvedValue({
    ok: true,
    data: { destino: "atleta", ids: ["n0"], puestas: 1, intenciones: 0, intencionesSinEscribir: 1, omitidas: 1, resumen: PLAN.resumen },
  });
  deshacerPonerLaSemanaAction.mockResolvedValue({ ok: true, data: { quitadas: 1 } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PonerLaSemana", () => {
  it("elige por defecto la primera semana que no ha pasado y no deja elegir las vividas", async () => {
    abrir();
    const grupo = await screen.findByRole("group", { name: "Semana del bloque" });
    const botones = within(grupo).getAllByRole("button");
    expect(botones).toHaveLength(3);
    expect((botones[0] as HTMLButtonElement).disabled).toBe(true); // vivida
    expect(botones[1]!.getAttribute("aria-pressed")).toBe("true");
    expect(botones[2]!.textContent).toContain("↓"); // descarga
    await waitFor(() =>
      expect(previsualizarPonerLaSemanaAction).toHaveBeenCalledWith({ planId: "plan", mesocicloId: "m1", microcycleId: "mc1" }),
    );
  });

  it("enseña el resumen: la tabla de peldaños y «sin poner» con el porqué en una palabra", async () => {
    abrir();
    expect((await screen.findByLabelText("Resumen")).textContent).toContain("1 a poner");
    expect(screen.getByLabelText("Resumen").textContent).toContain("1 sin entreno");
    // Las horas frente al mapa: solo el número, sin leyenda.
    expect(screen.getByLabelText("Horas frente al mapa").textContent).toBe("+0:40");
    expect(screen.getByTestId("selector-peldano")).toBeTruthy();
    const sinPoner = screen.getByRole("list", { name: "Sin poner" });
    expect(within(sinPoner).getByText("Carrera · suave").closest("li")!.getAttribute("data-estado")).toBe("intencion");
    expect(within(sinPoner).getByText("sin entreno")).toBeTruthy();
    expect(within(sinPoner).getByText("sin piscina")).toBeTruthy();
    expect(within(sinPoner).getByText("Nado · suave").closest("li")!.getAttribute("data-estado")).toBe("omitida");
  });

  it("«Poner 1» escribe con la huella de lo enseñado y ofrece Deshacer", async () => {
    abrir();
    const poner = await screen.findByRole("button", { name: "Poner 1" });
    await waitFor(() => expect((poner as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(poner);
    await waitFor(() =>
      expect(ponerLaSemanaAction).toHaveBeenCalledWith({ planId: "plan", mesocicloId: "m1", microcycleId: "mc1", firma: "FIRMA-1" }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [mensaje, opciones] = (toast.success as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(mensaje).toBe("1 puesta · 1 sin poner");
    opciones.action.onClick();
    await waitFor(() => expect(deshacerPonerLaSemanaAction).toHaveBeenCalledWith({ planId: "plan", destino: "atleta", ids: ["n0"] }));
    expect(refresh).toHaveBeenCalled();
  });

  it("«Repite» vuelve a calcular con el peldaño de la semana anterior y escribe con él", async () => {
    abrir();
    const grupo = await screen.findByRole("group", { name: "Peldaño" });
    const [avanza, repite] = within(grupo).getAllByRole("button");
    expect(avanza!.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(repite!);
    expect(repite!.getAttribute("aria-pressed")).toBe("true");
    await waitFor(() =>
      expect(previsualizarPonerLaSemanaAction).toHaveBeenLastCalledWith({ planId: "plan", mesocicloId: "m1", microcycleId: "mc1", repetir: true }),
    );
    const poner = await screen.findByRole("button", { name: "Poner 1" });
    await waitFor(() => expect((poner as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(poner);
    await waitFor(() =>
      expect(ponerLaSemanaAction).toHaveBeenCalledWith({ planId: "plan", mesocicloId: "m1", microcycleId: "mc1", firma: "FIRMA-1", repetir: true }),
    );
  });

  it("elegir otro peldaño vuelve a calcular con esa elección", async () => {
    abrir();
    fireEvent.click(await screen.findByTestId("selector-peldano"));
    fireEvent.click(await screen.findByRole("option", { name: /8x400 Z4/ }));
    await waitFor(() =>
      expect(previsualizarPonerLaSemanaAction).toHaveBeenLastCalledWith({
        planId: "plan",
        mesocicloId: "m1",
        microcycleId: "mc1",
        elecciones: [{ sesionId: "s1", workoutId: 3103 }],
      }),
    );
  });

  it("sin nada que escribir, el botón no se pulsa; un error del servidor se enseña", async () => {
    previsualizarPonerLaSemanaAction.mockResolvedValue({
      ok: true,
      data: { ...PLAN, lineas: [], proyeccion: [], resumen: { poner: 0, intencion: 0, omitidas: 0, porMotivo: {}, porLesion: 0, porLesionPorDecidir: 0, porLesionQuitadas: 0 } },
    });
    abrir();
    const poner = await screen.findByRole("button", { name: "Poner" });
    expect((poner as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    previsualizarPonerLaSemanaAction.mockResolvedValue({ ok: false, error: "Este bloque no tiene mini semana propia." });
    abrir();
    expect((await screen.findByRole("alert")).textContent).toContain("no tiene mini semana propia");
  });

  it("si la escritura se niega (la semana cambió), lo dice y vuelve a calcular", async () => {
    ponerLaSemanaAction.mockResolvedValue({ ok: false, error: "La semana o la biblioteca han cambiado, vuelve a revisar." });
    abrir();
    const poner = await screen.findByRole("button", { name: "Poner 1" });
    await waitFor(() => expect((poner as HTMLButtonElement).disabled).toBe(false));
    const llamadasAntes = previsualizarPonerLaSemanaAction.mock.calls.length;
    fireEvent.click(poner);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La semana o la biblioteca han cambiado, vuelve a revisar."));
    await waitFor(() => expect(previsualizarPonerLaSemanaAction.mock.calls.length).toBeGreaterThan(llamadasAntes));
  });
});
