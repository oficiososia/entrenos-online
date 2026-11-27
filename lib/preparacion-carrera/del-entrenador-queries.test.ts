import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { leerInformesDelAtleta, leerListaComercial, leerPeticionesConfirmadas } from "./del-entrenador-queries";

function cliente(resultado: { data: unknown; error: { code?: string; message: string } | null }) {
  const llamadas: Array<[string, ...unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order"]) {
    cadena[m] = (...a: unknown[]) => {
      llamadas.push([m, ...a]);
      return cadena;
    };
  }
  cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve(resultado).then(ok);
  return { llamadas, c: { from: (t: string) => (llamadas.push(["from", t]), cadena) } };
}

describe("lo que lee el entrenador", () => {
  it("los informes de un atleta suyo, tipados", async () => {
    const { c, llamadas } = cliente({ data: [{ id: "i1", athlete_id: "a1", version: 2, estado: "listo", entradas: { respuestas: { objetivo: "terminar" } } }], error: null });
    const r = await leerInformesDelAtleta(c, "a1");
    expect(r).toMatchObject({ ok: true, datos: [{ id: "i1", version: 2, estado: "listo", entradas: { respuestas: { objetivo: "terminar" } } }] });
    expect(llamadas).toContainEqual(["from", "informes_carrera"]);
    expect(llamadas).toContainEqual(["eq", "athlete_id", "a1"]);
  });

  it("peticiones y lista comercial piden SOLO las columnas que tiene permitidas (nada de fichas ni respuestas)", async () => {
    const p = cliente({ data: [], error: null });
    await leerPeticionesConfirmadas(p.c);
    const sel = p.llamadas.find((l) => l[0] === "select")![1] as string;
    expect(sel).not.toMatch(/hash|respuestas|tramo_edad/);
    const d = cliente({ data: [], error: null });
    await leerListaComercial(d.c);
    expect(d.llamadas.find((l) => l[0] === "select")![1]).not.toMatch(/baja_hash/);
  });

  it("sin la migración, «sin activar»", async () => {
    const { c } = cliente({ data: null, error: { code: "42P01", message: 'relation "peticiones_informe" does not exist' } });
    expect(await leerPeticionesConfirmadas(c)).toEqual({ ok: false, sinActivar: true });
  });
});
