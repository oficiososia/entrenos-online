/**
 * Guardar y leer las casillas con y sin la migración 20261014163000: sin sus
 * columnas se guarda «entra / no entra» y la nota y se avisa; sin su política
 * (plan de un grupo) no se guarda nada de las casillas y se avisa; nunca se
 * rompe.
 */
import { describe, expect, it } from "vitest";

import { guardarCasillas, leerCasillas, MENSAJE_CASILLAS_PENDIENTE } from "./casillas-queries";

interface Llamada {
  op: string;
  valor?: unknown;
  filtros: Array<[string, string, unknown]>;
  cols?: string;
}

/** Cliente que responde por guion y apunta lo que se le pide. */
function cliente(responder: (l: Llamada) => { data?: unknown; error?: { code?: string; message: string } | null }) {
  const llamadas: Llamada[] = [];
  return {
    llamadas,
    from: () => {
      const l: Llamada = { op: "select", filtros: [] };
      const b: Record<string, unknown> = {
        select: (c: string) => ((l.cols = c), b),
        upsert: (v: unknown) => ((l.op = "upsert"), (l.valor = v), b),
        delete: () => ((l.op = "delete"), b),
        eq: (c: string, v: unknown) => (l.filtros.push(["eq", c, v]), b),
        in: (c: string, v: unknown) => (l.filtros.push(["in", c, v]), b),
        not: (c: string, o: string, v: unknown) => (l.filtros.push([`not ${o}`, c, v]), b),
        then: (ok: (v: unknown) => unknown) => {
          llamadas.push(l);
          return Promise.resolve({ data: null, error: null, ...responder(l) }).then(ok);
        },
      };
      return b;
    },
  };
}

const SIN_COLUMNA = { code: "42703", message: "column mesocycle_discipline_intent.phase_code does not exist" };

describe("guardar las casillas", () => {
  it("con la migración: upsert de lo que entra y borrado de lo que no entra", async () => {
    const c = cliente(() => ({}));
    const r = await guardarCasillas(c, [{ mesocycleId: "m1", tipos: { carrera: { zona_foco: "Z5" }, gimnasio: null } }]);
    expect(r).toEqual({ ok: true, aviso: null });
    expect(c.llamadas.map((l) => l.op)).toEqual(["upsert", "delete"]);
    expect((c.llamadas[0]!.valor as Array<{ discipline_code: string }>).map((f) => f.discipline_code)).toEqual(["natacion", "ciclismo", "carrera"]);
    expect(c.llamadas[1]!.filtros).toContainEqual(["not in", "discipline_code", "(natacion,ciclismo,carrera)"]);
  });

  it("todo en blanco: se borran todas las filas del bloque", async () => {
    const c = cliente(() => ({}));
    await guardarCasillas(c, [{ mesocycleId: "m1", tipos: {} }]);
    expect(c.llamadas.map((l) => l.op)).toEqual(["delete"]);
    expect(c.llamadas[0]!.filtros).toEqual([["eq", "mesocycle_id", "m1"]]);
  });

  it("sin las columnas nuevas: guarda entra/no entra y la nota, y avisa", async () => {
    let intentos = 0;
    const c = cliente((l) => (l.op === "upsert" && intentos++ === 0 ? { error: SIN_COLUMNA } : {}));
    const r = await guardarCasillas(c, [{ mesocycleId: "m1", tipos: { carrera: { zona_foco: "Z5", nota: "pista" } } }]);
    expect(r).toEqual({ ok: true, aviso: MENSAJE_CASILLAS_PENDIENTE });
    const segundo = c.llamadas.filter((l) => l.op === "upsert")[1]!.valor as Array<Record<string, unknown>>;
    expect(Object.keys(segundo[0]!).sort()).toEqual(["discipline_code", "intent_text", "mesocycle_id"]);
    expect(segundo.find((f) => f.discipline_code === "carrera")!.intent_text).toBe("pista");
  });

  it("sin la política del plan del grupo (RLS): no rompe y avisa", async () => {
    const c = cliente((l) => (l.op === "upsert" ? { error: { code: "42501", message: "new row violates row-level security policy" } } : {}));
    const r = await guardarCasillas(c, [{ mesocycleId: "m1", tipos: { carrera: { zona_foco: "Z5" } } }]);
    expect(r).toEqual({ ok: true, aviso: MENSAJE_CASILLAS_PENDIENTE });
  });

  it("otro error sí es un error", async () => {
    const c = cliente((l) => (l.op === "upsert" ? { error: { code: "XX000", message: "se cayó" } } : {}));
    const r = await guardarCasillas(c, [{ mesocycleId: "m1", tipos: { carrera: { zona_foco: "Z5" } } }]);
    expect(r.ok).toBe(false);
  });
});

describe("leer las casillas", () => {
  it("sin las columnas nuevas, vuelve a leer sin ellas", async () => {
    const c = cliente((l) =>
      l.cols?.includes("phase_code")
        ? { error: SIN_COLUMNA }
        : { data: [{ mesocycle_id: "m1", discipline_code: "carrera", intent_text: "pista" }] },
    );
    const r = await leerCasillas(c, ["m1", "m2"]);
    expect(r.migracion).toBe(false);
    expect(r.porBloque.get("m1")).toEqual({ natacion: null, ciclismo: null, carrera: { fase: null, zona_foco: null, carga: null, nota: "pista" }, gimnasio: null });
    expect(r.porBloque.get("m2")).toEqual({});
  });
});
