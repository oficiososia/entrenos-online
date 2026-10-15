/**
 * `cargarFotoDelPlan`: los tres estados (ok, no existe, error), que la fila
 * «Test» solo se enseña si el entrenador la tiene encendida, y lo PUESTO de
 * cada semana: contado con la cuenta única desde la lectura única de las
 * asignaciones y, si esa lectura cae, marcado como no leído (nunca «0»).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchFoto = vi.fn();
const reserva = vi.fn();
const asignaciones = vi.fn();

vi.mock("./fetch-foto", () => ({ fetchPeriodizationFoto: (id: string) => fetchFoto(id) }));
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({ leerFuncionesEnReserva: () => reserva() }));
vi.mock("./asignaciones-de-semanas-queries", () => ({
  fetchAsignacionesDeSemanas: (planId: string, bloques: string[]) => asignaciones(planId, bloques),
}));

import { cargarFotoDelPlan } from "./foto-del-plan";

const FOTO = { periodization: { id: "p1" }, weeks: [] };

/** Una Foto de dos semanas de un bloque. */
const FOTO_2 = {
  periodization: { id: "p1" },
  weeks: [
    { microcycle_id: "mc1", mesocycle_id: "m1" },
    { microcycle_id: "mc2", mesocycle_id: "m1" },
  ],
  data_issues: [],
};

function entreno(microcycleId: string, disc: string, seconds: number, estado: string | null = null) {
  return {
    id: `a-${Math.random()}`,
    microcycle_id: microcycleId,
    scheduled_date: "2026-10-26",
    planned_duration_s: null,
    generated_status: estado,
    custom_description: null,
    session: null,
    workout: { id: 1, description: "b", structure: null, block: { id: 1, disc_code: disc, zone_code: "Z2", target_duration_seconds: seconds, target_volume_meters: null } },
  };
}

describe("cargarFotoDelPlan", () => {
  beforeEach(() => {
    fetchFoto.mockReset();
    reserva.mockReset();
    asignaciones.mockReset();
    reserva.mockResolvedValue({ estado: "ok", visibles: [] });
    asignaciones.mockResolvedValue({ semanas: [], dataIssues: [] });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("ok: la foto y, por defecto, sin la fila Test", async () => {
    fetchFoto.mockResolvedValue(FOTO);
    expect(await cargarFotoDelPlan("p1")).toEqual({ estado: "ok", foto: FOTO, mostrarTest: false });
    expect(fetchFoto).toHaveBeenCalledWith("p1");
  });

  it("con la función «semana_test» encendida, la fila Test se enseña", async () => {
    fetchFoto.mockResolvedValue(FOTO);
    reserva.mockResolvedValue({ estado: "ok", visibles: ["semana_test"] });
    expect(await cargarFotoDelPlan("p1")).toMatchObject({ estado: "ok", mostrarTest: true });
  });

  it("no existe: estado propio, no un error", async () => {
    fetchFoto.mockResolvedValue(null);
    expect(await cargarFotoDelPlan("p1")).toEqual({ estado: "no_existe" });
  });

  it("un fallo de lectura es un error, nunca «no hay foto»", async () => {
    fetchFoto.mockRejectedValue(new Error("statement timeout"));
    expect(await cargarFotoDelPlan("p1")).toEqual({ estado: "error", mensaje: "statement timeout" });
  });

  it("lo puesto de cada semana sale de las asignaciones, sin las propuestas sin aceptar", async () => {
    fetchFoto.mockResolvedValue(FOTO_2);
    asignaciones.mockResolvedValue({
      semanas: [
        { id: "mc1", assignments: [entreno("mc1", "ciclismo", 3600), entreno("mc1", "ciclismo", 1800, "pending")] },
        { id: "mc2", assignments: [] },
      ],
      dataIssues: [],
    });
    const r = await cargarFotoDelPlan("p1");
    expect(asignaciones).toHaveBeenCalledWith("p1", ["m1"]);
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.foto.weeks[0]!.plan_puesto!.por_disciplina.ciclismo).toEqual({
      planned_distance_m: null,
      planned_duration_s: 3600,
      planned_sessions_count: 1,
    });
    // Una semana sin entrenos: vacía, no ausente.
    expect(r.foto.weeks[1]!.plan_puesto).toEqual({ por_disciplina: {}, por_zona: {} });
    expect(r.foto.data_issues).toEqual([]);
  });

  it("si las asignaciones no se pudieron leer, las semanas quedan SIN lo puesto y la Foto lo avisa", async () => {
    fetchFoto.mockResolvedValue(FOTO_2);
    asignaciones.mockResolvedValue({ semanas: [], dataIssues: [{ query: "assignments", message: "57014" }] });
    const r = await cargarFotoDelPlan("p1");
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.foto.weeks.every((w) => w.plan_puesto === undefined)).toBe(true);
    expect(r.foto.data_issues).toEqual([{ query: "plan_puesto", message: "57014" }]);
  });

  it("si la lectura de las semanas lanza, lo mismo: aviso y sin lo puesto, no un error de la Foto entera", async () => {
    fetchFoto.mockResolvedValue(FOTO_2);
    asignaciones.mockRejectedValue(new Error("timeout"));
    const r = await cargarFotoDelPlan("p1");
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.foto.data_issues).toEqual([{ query: "plan_puesto", message: "timeout" }]);
  });
});
