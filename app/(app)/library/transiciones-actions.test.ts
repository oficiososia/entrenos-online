/**
 * `deshacerGuardarTransicion` — el «Deshacer» de una transición guardada, que
 * BORRA la sesión. Desde «Últimos cambios» puede llegar días después, con la
 * transición ya puesta a atletas: `workout_assignments.session_id` es ON DELETE
 * SET NULL y el atleta se quedaría con el hueco vacío. Entonces se niega sin
 * escribir nada. Y con el id de su fila, deshacer dos veces no borra dos.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-1" })) }));

const CAMBIO = "c0000000-0000-4000-8000-000000000001";
const SESION = "50000000-0000-4000-8000-000000000001";
const base = { reclamados: new Set<string>(), borradas: [] as string[] };
function consulta(tabla: string) {
  const f: Record<string, unknown> = {};
  let op = "select";
  let valor: Record<string, unknown> = {};
  const resolver = () => {
    if (tabla === "ultimos_cambios" && op === "update") {
      const id = f.id as string;
      if (valor.deshecho_at == null) return (base.reclamados.delete(id), { data: null, error: null });
      if (base.reclamados.has(id)) return { data: [], error: null };
      base.reclamados.add(id);
      return { data: [{ id }], error: null };
    }
    if (tabla === "workout_sessions" && op === "delete") base.borradas.push(f.id as string);
    return { data: null, error: null };
  };
  const api: Record<string, unknown> = {
    select: () => api,
    update: (v: Record<string, unknown>) => ((op = "update"), (valor = v), api),
    delete: () => ((op = "delete"), api),
    eq: (c: string, v: unknown) => ((f[c] = v), api),
    is: () => api,
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko),
  };
  return api;
}
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ from: (t: string) => consulta(t) })) }));

const usosDeLaPieza = vi.fn();
vi.mock("@/lib/library/peldanos-en-uso", async (original) => ({
  ...(await original<typeof import("@/lib/library/peldanos-en-uso")>()),
  usosDeLaPieza: (...a: unknown[]) => usosDeLaPieza(...a),
}));

import { deshacerGuardarTransicion } from "./transiciones-actions";

beforeEach(() => {
  vi.clearAllMocks();
  base.reclamados.clear();
  base.borradas.length = 0;
  usosDeLaPieza.mockResolvedValue({ ok: true, asignaciones: 0, bloques: 0 });
});

describe("deshacerGuardarTransicion", () => {
  it("si ya está en el plan de atletas, se niega y no borra nada (y la fila queda sin deshacer)", async () => {
    usosDeLaPieza.mockResolvedValue({ ok: true, asignaciones: 3, bloques: 0 });
    const r = await deshacerGuardarTransicion({ session_id: SESION }, CAMBIO);
    expect(r).toEqual({ ok: false, error: "Está en el plan de tus atletas (3 sesiones): no lo deshago." });
    expect(base.borradas).toEqual([]);
    expect(base.reclamados.has(CAMBIO)).toBe(false);
  });

  it("si no se puede comprobar el uso, tampoco borra", async () => {
    usosDeLaPieza.mockResolvedValue({ ok: false, error: "No se ha podido comprobar si la pieza está en uso. La consulta falló." });
    expect((await deshacerGuardarTransicion({ session_id: SESION })).ok).toBe(false);
    expect(base.borradas).toEqual([]);
  });

  it("libre: la borra; con su id, el segundo «Deshacer» no hace nada", async () => {
    expect(await deshacerGuardarTransicion({ session_id: SESION }, CAMBIO)).toEqual({ ok: true, data: undefined });
    expect(base.borradas).toEqual([SESION]);
    expect(await deshacerGuardarTransicion({ session_id: SESION }, CAMBIO)).toEqual({ ok: false, error: "Ya estaba deshecho." });
    expect(base.borradas).toEqual([SESION]);
  });
});
