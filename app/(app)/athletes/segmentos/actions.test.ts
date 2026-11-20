import { beforeEach, describe, expect, it, vi } from "vitest";

const { coach, insertar, renombrar, archivar, borrar, buscarEnHistorico, revalidatePath } = vi.hoisted(() => ({
  coach: { actual: { id: "c1" } as { id: string } | null },
  insertar: vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true, datos: { id: "s-nuevo" } })),
  renombrar: vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true, datos: undefined })),
  archivar: vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true, datos: undefined })),
  borrar: vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true, datos: undefined })),
  buscarEnHistorico: vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true, tanda: { miradas: 3, encontrados: 2, siguiente: null } })),
  revalidatePath: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/auth", () => ({ getCurrentCoach: async () => coach.actual }));
vi.mock("@/lib/segmentos/del-entrenador-escritura", () => ({
  insertarSegmentoDelEntrenador: insertar,
  renombrarSegmentoDelEntrenador: renombrar,
  archivarSegmentoDelEntrenador: archivar,
  borrarSegmentoDelEntrenador: borrar,
}));
vi.mock("@/lib/segmentos/historico", () => ({ buscarEnHistorico }));

import { archivarSegmento, borrarSegmento, buscarEnLasSalidas, crearSegmento, renombrarSegmento } from "./actions";

const ATLETA = "00000000-0000-4000-8000-000000000021";
const SEGMENTO = "00000000-0000-4000-8000-000000000099";
const nuevo = (extra: Record<string, unknown> = {}) => ({ athleteId: ATLETA, actividadId: "i100", desdeM: 2000, hastaM: 3800, nombre: "  Puerto  ", ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  coach.actual = { id: "c1" };
});

describe("crearSegmento", () => {
  it("lo guarda a nombre del ENTRENADOR que ha entrado y busca en las salidas de sus atletas", async () => {
    const r = await crearSegmento(nuevo());
    expect(r).toEqual({ ok: true, datos: { id: "s-nuevo", busqueda: { miradas: 3, encontrados: 2, siguiente: null } } });
    expect(insertar).toHaveBeenCalledWith({ coachId: "c1", athleteId: ATLETA, actividadId: "i100", desdeM: 2000, hastaM: 3800, nombre: "Puerto" });
    expect(buscarEnHistorico).toHaveBeenCalledWith({ coachId: "c1" }, "s-nuevo", null);
    expect(revalidatePath).toHaveBeenCalledWith("/athletes", "layout");
  });

  it("de la salida de un fichero de TrainingPeaks (`tp-…`) también: es el id de la fuente de su traza", async () => {
    const TP = "tp-00000000-0000-4000-8000-000000000001";
    expect((await crearSegmento(nuevo({ actividadId: TP }))).ok).toBe(true);
    expect(insertar).toHaveBeenCalledWith(expect.objectContaining({ coachId: "c1", athleteId: ATLETA, actividadId: TP }));
  });

  it("no acepta coordenadas ni campos de más, ni una actividad cuyo id no sea de intervals.icu ni de TrainingPeaks, ni un dueño que llegue de fuera", async () => {
    for (const mala of [nuevo({ puntos: "abc" }), nuevo({ coachId: "otro" }), nuevo({ actividadId: "tp-abc" }), nuevo({ actividadId: "16034977123" }), nuevo({ athleteId: "no-es-un-id" }), nuevo({ nombre: "   " })]) {
      expect((await crearSegmento(mala)).ok).toBe(false);
    }
    expect((await crearSegmento(nuevo({ desdeM: 3800, hastaM: 2000 }))).ok).toBe(false);
    expect(insertar).not.toHaveBeenCalled();
    expect(buscarEnHistorico).not.toHaveBeenCalled();
  });

  it("si no se pudo guardar, no busca; si la búsqueda falla, el segmento ya está", async () => {
    insertar.mockResolvedValueOnce({ ok: false, motivo: "Demasiado corto: como poco 200 m." });
    expect(await crearSegmento(nuevo())).toEqual({ ok: false, motivo: "Demasiado corto: como poco 200 m." });
    expect(buscarEnHistorico).not.toHaveBeenCalled();
    buscarEnHistorico.mockResolvedValueOnce({ ok: false, motivo: "No se ha podido buscar." });
    expect(await crearSegmento(nuevo())).toEqual({ ok: true, datos: { id: "s-nuevo", busqueda: null } });
  });
});

describe("sin sesión de entrenador no se hace nada", () => {
  it("ninguna action escribe ni busca", async () => {
    coach.actual = null;
    for (const r of [
      await crearSegmento(nuevo()),
      await buscarEnLasSalidas({ id: SEGMENTO, cursor: null }),
      await renombrarSegmento({ id: SEGMENTO, nombre: "Otro" }),
      await archivarSegmento({ id: SEGMENTO, archivar: true }),
      await borrarSegmento({ id: SEGMENTO }),
    ]) {
      expect(r.ok).toBe(false);
    }
    for (const f of [insertar, renombrar, archivar, borrar, buscarEnHistorico]) expect(f).not.toHaveBeenCalled();
  });
});

describe("las demás", () => {
  it("cada una va con el id del entrenador que ha entrado", async () => {
    await renombrarSegmento({ id: SEGMENTO, nombre: " Nuevo " });
    expect(renombrar).toHaveBeenCalledWith("c1", SEGMENTO, "Nuevo");
    await archivarSegmento({ id: SEGMENTO, archivar: true });
    expect(archivar).toHaveBeenCalledWith("c1", SEGMENTO, true);
    await borrarSegmento({ id: SEGMENTO });
    expect(borrar).toHaveBeenCalledWith("c1", SEGMENTO);
    await buscarEnLasSalidas({ id: SEGMENTO, cursor: "i500" });
    expect(buscarEnHistorico).toHaveBeenCalledWith({ coachId: "c1" }, SEGMENTO, "i500");
  });

  it("un id que no lo es no llega a la base", async () => {
    expect((await borrarSegmento({ id: "x" })).ok).toBe(false);
    expect((await renombrarSegmento({ id: SEGMENTO, nombre: "" })).ok).toBe(false);
    expect(borrar).not.toHaveBeenCalled();
    expect(renombrar).not.toHaveBeenCalled();
  });
});
