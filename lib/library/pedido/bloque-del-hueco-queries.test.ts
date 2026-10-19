/**
 * El bloque del hueco (fase, mesociclo y semana) para la técnica del
 * calentamiento: FAIL-SOFT — sin a quién o sin día, o si la base falla, `null`
 * (la técnica usa la banda media), nunca lanza. Lo puro, en
 * `tecnica-en-el-calentamiento.test.ts`.
 */
import { describe, expect, it, vi } from "vitest";

import { leerBloqueDelHueco } from "./bloque-del-hueco-queries";

/** Un cliente cuyas consultas devuelven `resultado` (o lanzan). */
function cliente(resultado: { data: unknown; error: unknown } | Error) {
  const consulta: Record<string, unknown> = {};
  for (const m of ["select", "eq", "lte", "gte", "order", "in"]) consulta[m] = vi.fn(() => consulta);
  consulta.limit = vi.fn(async () => {
    if (resultado instanceof Error) throw resultado;
    return resultado;
  });
  consulta.then = (ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) =>
    resultado instanceof Error ? Promise.reject(resultado).then(ok, ko) : Promise.resolve(resultado).then(ok, ko);
  return { from: vi.fn(() => consulta) } as never;
}

describe("leerBloqueDelHueco", () => {
  it("sin a quién, sin día o con un día mal escrito: null, sin leer nada", async () => {
    const db = cliente({ data: [], error: null });
    expect(await leerBloqueDelHueco(db, null, "2026-11-10")).toBeNull();
    expect(await leerBloqueDelHueco(db, { tipo: "grupo", id: "g1" }, null)).toBeNull();
    expect(await leerBloqueDelHueco(db, { tipo: "grupo", id: "g1" }, "10/11/2026")).toBeNull();
    expect((db as unknown as { from: ReturnType<typeof vi.fn> }).from).not.toHaveBeenCalled();
  });

  it("un grupo o un atleta sin plan ese día: null", async () => {
    expect(await leerBloqueDelHueco(cliente({ data: [], error: null }), { tipo: "grupo", id: "g1" }, "2026-11-10")).toBeNull();
    expect(await leerBloqueDelHueco(cliente({ data: null, error: { message: "x" } }), { tipo: "atleta", id: "a1" }, "2026-11-10")).toBeNull();
  });

  it("si la base falla, null (nunca lanza)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await leerBloqueDelHueco(cliente(new Error("caída")), { tipo: "grupo", id: "g1" }, "2026-11-10")).toBeNull();
    expect(await leerBloqueDelHueco(cliente(new Error("caída")), { tipo: "plan", id: "p1" }, "2026-11-10")).toBeNull();
  });
});
