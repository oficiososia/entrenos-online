import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { leerImportacionesAnteriores, MAXIMO_DE_ANTERIORES } from "./anteriores";
import { BdFalsa } from "./bd-falsa";

const COACH = "coach-1";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const fila = (id: string, creada: string, extra: Record<string, unknown> = {}) => ({
  id,
  coach_id: COACH,
  created_at: creada,
  atletas_creados: ["a", "b"],
  grupos_creados: ["g"],
  resumen: { hechas: 12 },
  deshecha_at: null,
  ...extra,
});

describe("leerImportacionesAnteriores", () => {
  it("las del entrenador, la más reciente primero, con sus cifras", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [
        fila("vieja", "2026-10-01T10:00:00Z", { deshecha_at: "2026-10-02T09:00:00Z", grupos_creados: [] }),
        fila("nueva", "2026-10-14T10:00:00Z"),
        { ...fila("ajena", "2026-10-15T10:00:00Z"), coach_id: "otro" },
      ],
    });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado).toBe("ok");
    if (r.estado !== "ok") return;
    expect(r.importaciones.map((i) => i.id)).toEqual(["nueva", "vieja"]);
    expect(r.importaciones[0]).toMatchObject({
      atletasCreados: 2,
      gruposCreados: 1,
      deshechaEn: null,
      resumen: { hechas: 12 },
    });
    expect(r.importaciones[1]).toMatchObject({ gruposCreados: 0, deshechaEn: "2026-10-02T09:00:00Z" });
  });

  it("sin ninguna importación: una lista vacía DE VERDAD (la tabla existe)", async () => {
    const r = await leerImportacionesAnteriores(new BdFalsa({ tp_importaciones: [] }).cliente(), COACH);
    expect(r).toEqual({ estado: "ok", importaciones: [] });
  });

  it("SIN la migración: «falta_migracion», nunca una lista vacía", async () => {
    const bd = new BdFalsa();
    bd.ausentes.add("tp_importaciones");
    expect(await leerImportacionesAnteriores(bd.cliente(), COACH)).toEqual({ estado: "falta_migracion" });
  });

  it("cualquier otro fallo de lectura: «error» con el mensaje, no una lista vacía", async () => {
    const bd = new BdFalsa({ tp_importaciones: [] });
    bd.fallar("tp_importaciones", "select", { code: "57014", message: "canceling statement due to statement timeout" });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado).toBe("error");
    if (r.estado !== "error") return;
    expect(r.error.length).toBeGreaterThan(0);
  });

  it("no lee más de las que caben en una pantalla", async () => {
    const filas = Array.from({ length: MAXIMO_DE_ANTERIORES + 5 }, (_, i) =>
      fila(`i${i}`, `2026-09-${String((i % 28) + 1).padStart(2, "0")}T10:00:00Z`),
    );
    const r = await leerImportacionesAnteriores(new BdFalsa({ tp_importaciones: filas }).cliente(), COACH);
    expect(r.estado === "ok" && r.importaciones.length).toBe(MAXIMO_DE_ANTERIORES);
  });
});
