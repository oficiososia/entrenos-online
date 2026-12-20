/**
 * El doble camino de «Mover» y su deshacer: con la función de la migración
 * 20261221110000 se usa (y nada va paso a paso); sin ella (PGRST202 / 42883)
 * se sigue por el camino de hoy. Y cómo se traducen sus errores.
 *
 * Con Postgres de verdad: la función, `migracion-mover-bloques.test.ts`; el
 * camino de hoy sin la función, `deshacer-mover.test.ts` y
 * `ancla-mover.test.ts` (su `rpc` contesta PGRST202).
 */
import { describe, expect, it, vi } from "vitest";

import type { PlanDeMover } from "./ancla";
import type { ContenidoDeInstantanea } from "./instantanea";
import { MENSAJE_PISA_SEMANAS, restaurarInstantanea } from "./instantanea-queries";
import { MENSAJES_DE_MOVER, faltaLaFuncion, moverEnUnaTransaccion, restaurarEnUnaTransaccion } from "./temporada-transaccional";

const PLAN: PlanDeMover = {
  semanas: 2,
  mover: [{ id: "s1", de: "2026-12-21", a: "2027-01-04" }],
  respetadas: [],
  alPasado: [],
  conRastro: [],
  pasadas: [],
  quitadas: [{ id: "q1", lunes: "2026-12-14" }],
  nuevas: [{ bloqueId: "b1", lunes: "2026-12-21" }],
  bloques: [{ id: "b1", nombre: "B", antes: { inicio: "2026-12-14", fin: "2026-12-27" }, despues: { inicio: "2026-12-28", fin: "2027-01-10" } }],
  plan: { inicio: "2026-11-30", fin: "2027-02-07" },
  choques: [],
  puedeMover: true,
};

const ARGS = { planId: "p1", hoy: "2026-12-20", semanas: 2, anclaAntes: "2027-01-24", anclaNueva: "2027-02-07", plan: PLAN, instantanea: null, apunte: null };

const conRpc = (respuesta: { data?: unknown; error?: { code?: string; message?: string } | null }) => {
  const rpc = vi.fn().mockResolvedValue({ data: respuesta.data ?? null, error: respuesta.error ?? null });
  return { rpc };
};

describe("faltaLaFuncion", () => {
  it("PGRST202 (PostgREST) y 42883 (Postgres) son «la migración no está»", () => {
    expect(faltaLaFuncion({ code: "PGRST202" })).toBe(true);
    expect(faltaLaFuncion({ code: "42883" })).toBe(true);
    expect(faltaLaFuncion({ code: "P0001", message: "mover:pisa" })).toBe(false);
    expect(faltaLaFuncion(null)).toBe(false);
  });
});

describe("moverEnUnaTransaccion", () => {
  it("manda el plan entero con los nombres de la función", async () => {
    const c = conRpc({ data: { semanas: 2, movidas: 1, quitadas: 1, nuevas: 1, sesiones: 3, instantanea_id: "i1", cambio_id: "c1" } });
    const r = await moverEnUnaTransaccion(c, ARGS);
    expect(r).toEqual({ estado: "hecho", data: { semanas: 2, movidas: 1, quitadas: 1, nuevas: 1, sesiones: 3, instantaneaId: "i1", cambioId: "c1" } });
    expect(c.rpc).toHaveBeenCalledWith("mover_bloques", {
      p_plan: "p1",
      p_hoy: "2026-12-20",
      p_semanas: 2,
      p_ancla_antes: "2027-01-24",
      p_ancla_nueva: "2027-02-07",
      p_plan_inicio: "2026-11-30",
      p_plan_fin: "2027-02-07",
      p_mover: [{ id: "s1", de: "2026-12-21", a: "2027-01-04" }],
      p_quitadas: ["q1"],
      p_nuevas: [{ bloque_id: "b1", lunes: "2026-12-21" }],
      p_bloques: [{ id: "b1", inicio: "2026-12-28", fin: "2027-01-10" }],
      p_contenido: null,
      p_apunte: null,
    });
  });

  it("sin la función, o sin rpc, sigue por el camino de hoy", async () => {
    expect(await moverEnUnaTransaccion(conRpc({ error: { code: "PGRST202", message: "no está" } }), ARGS)).toEqual({ estado: "sin_funcion" });
    expect(await moverEnUnaTransaccion(conRpc({ error: { code: "42883", message: "no está" } }), ARGS)).toEqual({ estado: "sin_funcion" });
    expect(await moverEnUnaTransaccion({}, ARGS)).toEqual({ estado: "sin_funcion" });
  });

  it("traduce cada motivo y, si no lo conoce, dice que no se ha cambiado nada", async () => {
    for (const [m, texto] of Object.entries(MENSAJES_DE_MOVER)) {
      expect(await moverEnUnaTransaccion(conRpc({ error: { code: "P0001", message: `mover:${m}` } }), ARGS)).toEqual({ estado: "error", error: texto });
    }
    const raro = await moverEnUnaTransaccion(conRpc({ error: { code: "23503", message: "violates foreign key" } }), ARGS);
    expect(raro).toEqual({ estado: "error", error: "No se pudieron mover los bloques. No se ha cambiado nada." });
  });

  it("sin instantánea no manda el apunte", async () => {
    const c = conRpc({ data: {} });
    await moverEnUnaTransaccion(c, { ...ARGS, apunte: { tipo: "mover_bloques", que: "Mover", donde: null } });
    expect(c.rpc.mock.calls[0]![1].p_apunte).toBeNull();
  });
});

describe("restaurarInstantanea: el doble camino", () => {
  const CONTENIDO: ContenidoDeInstantanea = { version: 1, bloques: [], semanas: [], sesiones: [], intocables: [] };

  it("con el id y la función, deshace en una llamada sin leer ni escribir por PostgREST", async () => {
    const from = vi.fn(() => {
      throw new Error("no debería ir paso a paso");
    });
    const rpc = vi.fn().mockResolvedValue({ data: { puestas: 2, borradas: 1, conservadas: 0 }, error: null });
    const r = await restaurarInstantanea({ from, rpc }, "p1", CONTENIDO, "i1");
    expect(r).toEqual({ ok: true, data: { puestas: 2, borradas: 1, conservadas: 0 } });
    expect(rpc).toHaveBeenCalledWith("restaurar_instantanea", { p_instantanea: "i1" });
    expect(from).not.toHaveBeenCalled();
  });

  it("si la función dice que pisa, se niega con el mensaje de siempre", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "P0001", message: "restaurar:pisa" } });
    expect(await restaurarInstantanea({ from: vi.fn(), rpc }, "p1", CONTENIDO, "i1")).toEqual({ ok: false, error: MENSAJE_PISA_SEMANAS });
  });

  it("sin la función (o sin el id), sigue por el camino de hoy", async () => {
    // El camino de hoy empieza leyendo la temporada: con un `from` que falla, dice que no pudo leerla.
    const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "x" } }) }) }) }));
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "PGRST202", message: "no está" } });
    const leer = { ok: false, error: "No he podido leer la temporada para deshacer." };
    expect(await restaurarInstantanea({ from, rpc }, "p1", CONTENIDO, "i1")).toEqual(leer);
    expect(from).toHaveBeenCalled();
    rpc.mockClear();
    expect(await restaurarInstantanea({ from, rpc }, "p1", CONTENIDO)).toEqual(leer);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("restaurarEnUnaTransaccion", () => {
  it("una instantánea que ya no está o no es suya", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "P0001", message: "restaurar:no_encontrada" } });
    expect(await restaurarEnUnaTransaccion({ rpc }, "i1", { pisa: "p" })).toEqual({
      estado: "error",
      error: "Ya no está guardado cómo era la temporada antes de ese cambio.",
    });
  });
});
