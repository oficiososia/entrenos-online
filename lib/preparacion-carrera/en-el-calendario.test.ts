import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { opcionesDelCatalogo } from "./en-el-calendario";

/** Un catálogo en memoria que aplica los filtros de `leerCatalogo` como PostgREST (una fecha nula no pasa `gte` ni `lt`). */
function catalogo(filas: Array<Record<string, unknown>>) {
  return {
    from: () => {
      const filtros: Array<(f: Record<string, unknown>) => boolean> = [];
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (c: string, v: unknown) => (filtros.push((f) => f[c] === v), q),
        gte: (c: string, v: string) => (filtros.push((f) => typeof f[c] === "string" && (f[c] as string) >= v), q),
        lt: (c: string, v: string) => (filtros.push((f) => typeof f[c] === "string" && (f[c] as string) < v), q),
        order: () => q,
        then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: filas.filter((f) => filtros.every((x) => x(f))), error: null }).then(ok),
      };
      return q;
    },
  };
}

const ficha = (id: string, edicion: number, fecha: string | null) => ({ id, clave: id, nombre: id, edicion, fecha, ciudad: null, distancia: "marathon", deporte: "run" });

describe("opcionesDelCatalogo («Lanzar» y el calendario)", () => {
  it("QA 29-nov: una ficha visible SIN FECHA de esta edición o la siguiente también sale (Maratón de Toledo 2027)", async () => {
    const r = await opcionesDelCatalogo(
      catalogo([ficha("valencia-2026", 2026, "2026-12-06"), ficha("toledo-2027", 2027, null), ficha("vieja-2024", 2024, null), ficha("lejana-2028", 2028, "2028-03-01")]) as never,
      "2026-11-29",
    );
    expect(r.ok && r.datos.map((c) => c.id)).toEqual(["valencia-2026", "toledo-2027"]);
  });

  it("una ficha con fecha no sale dos veces", async () => {
    const r = await opcionesDelCatalogo(catalogo([ficha("sevilla-2027", 2027, "2027-02-21")]) as never, "2026-11-29");
    expect(r.ok && r.datos.map((c) => c.id)).toEqual(["sevilla-2027"]);
  });
});
