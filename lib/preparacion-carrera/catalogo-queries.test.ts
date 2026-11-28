import { describe, expect, it, vi } from "vitest";

import { leerCatalogo, leerEntornoDeLaCarrera, leerEntradaDelCatalogo } from "./catalogo-queries";

/** Un cliente de mentira que apunta la cadena de llamadas y devuelve `resultado`. */
function cliente(resultado: { data: unknown; error: { code?: string; message: string } | null }) {
  const llamadas: Array<[string, ...unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gte", "lt", "order"]) {
    cadena[m] = (...a: unknown[]) => {
      llamadas.push([m, ...a]);
      return cadena;
    };
  }
  cadena.maybeSingle = async () => resultado;
  cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve(resultado).then(ok);
  return {
    llamadas,
    c: {
      from: (t: string) => {
        llamadas.push(["from", t]);
        return cadena;
      },
    },
  };
}

describe("leerCatalogo", () => {
  it("filtra por deporte y fechas, ordena por fecha, y tipa las filas", async () => {
    const { c, llamadas } = cliente({ data: [{ id: "1", clave: "maraton-sevilla", edicion: 2027, nombre: "Sevilla", deporte: "run" }], error: null });
    const r = await leerCatalogo(c, { deporte: "run", desde: "2027-01-01", hasta: "2027-12-01" });
    expect(r).toMatchObject({ ok: true, datos: [{ clave: "maraton-sevilla", pais: "España" }] });
    expect(llamadas[0]).toEqual(["from", "carreras_catalogo"]);
    expect(llamadas).toContainEqual(["eq", "deporte", "run"]);
    expect(llamadas).toContainEqual(["gte", "fecha", "2027-01-01"]);
    expect(llamadas).toContainEqual(["lt", "fecha", "2027-12-01"]);
  });

  it("sin la migración: «sin activar», no una lista vacía", async () => {
    const { c } = cliente({ data: null, error: { code: "PGRST205", message: "Could not find the table" } });
    expect(await leerCatalogo(c)).toEqual({ ok: false, sinActivar: true });
  });

  it("otro error: falla sin decir «sin activar»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { c } = cliente({ data: null, error: { code: "57014", message: "timeout" } });
    expect(await leerCatalogo(c)).toEqual({ ok: false, sinActivar: false });
  });
});

describe("leerEntradaDelCatalogo", () => {
  it("una por id; null si no está", async () => {
    expect(await leerEntradaDelCatalogo(cliente({ data: null, error: null }).c, "x")).toEqual({ ok: true, datos: null });
    const r = await leerEntradaDelCatalogo(cliente({ data: { id: "x", clave: "im-austria", edicion: 2027, nombre: "Austria", deporte: "triathlon" }, error: null }).c, "x");
    expect(r).toMatchObject({ ok: true, datos: { clave: "im-austria" } });
  });
});

describe("la logística y el entorno (migración del 28-nov, que puede llegar después)", () => {
  it("si la columna `logistica` aún no existe, vuelve a pedir sin ella y la carrera sale con `logistica: null`", async () => {
    const columnas: string[] = [];
    const c = {
      from: () => {
        const q: Record<string, unknown> = {
          select: (cols: string) => {
            columnas.push(cols);
            return q;
          },
          eq: () => q,
          maybeSingle: async () =>
            columnas.at(-1)!.includes("logistica")
              ? { data: null, error: { code: "42703", message: "column carreras_catalogo.logistica does not exist" } }
              : { data: { id: "x", clave: "maraton-sevilla", edicion: 2027, nombre: "Sevilla", deporte: "run" }, error: null },
        };
        return q;
      },
    };
    const r = await leerEntradaDelCatalogo(c, "x");
    expect(r).toMatchObject({ ok: true, datos: { clave: "maraton-sevilla", logistica: null } });
    expect(columnas).toHaveLength(2);
  });

  it("el entorno: filas tipadas; sin la tabla, «sin activar»", async () => {
    const fila = { tipo: "hotel", nombre: "Hotel", lat: 37.4, lon: -6, distancia_m: 200, referencia: "salida", datos: {} };
    const hecho = (resultado: unknown) => {
      const q: Record<string, unknown> = { select: () => q, eq: () => q, order: () => q, limit: async () => resultado };
      return { from: () => q };
    };
    expect(await leerEntornoDeLaCarrera(hecho({ data: [fila, { tipo: "bar" }], error: null }), "x")).toMatchObject({ ok: true, datos: [{ nombre: "Hotel" }] });
    expect(await leerEntornoDeLaCarrera(hecho({ data: null, error: { code: "PGRST205", message: "Could not find the table" } }), "x")).toEqual({ ok: false, sinActivar: true });
  });

  it("el entorno: la última carga de cada tipo y, si hay filas desde la salida, sin las de la sede", async () => {
    const f = (nombre: string, actualizado_at: string, referencia: string) => ({ tipo: "hotel", nombre, lat: 37.4, lon: -6, distancia_m: 200, referencia, actualizado_at, datos: {} });
    const q: Record<string, unknown> = { select: () => q, eq: () => q, order: () => q };
    q.limit = async () => ({
      data: [f("Viejo desde la sede", "2026-11-20T10:00:00+00:00", "sede"), f("Nuevo", "2026-11-28T10:00:00+00:00", "salida"), f("Nuevo sede", "2026-11-28T10:00:00+00:00", "sede")],
      error: null,
    });
    const r = await leerEntornoDeLaCarrera({ from: () => q }, "x");
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.datos.map((l) => l.nombre)).toEqual(["Nuevo"]);
  });
});
