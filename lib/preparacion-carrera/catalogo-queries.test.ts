import { describe, expect, it, vi } from "vitest";

import { leerCatalogo, leerEntradaDelCatalogo, leerEntradaPorClave } from "./catalogo-queries";

/** Un cliente de mentira que apunta la cadena de llamadas y devuelve `resultado`. */
function cliente(resultado: { data: unknown; error: { code?: string; message: string } | null }) {
  const llamadas: Array<[string, ...unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gte", "lt", "order", "limit"]) {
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

describe("NX-11 · el registro de un fallo de la base: solo el código, nunca el mensaje (G-01)", () => {
  it("leer, una y por clave: el mensaje de la base (que puede llevar lo que llegó) no se escribe", async () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    espia.mockClear();
    const error = { code: "22P02", message: 'invalid input syntax for type uuid: "lo-que-escribio-alguien"' };
    await leerCatalogo(cliente({ data: null, error }).c, {});
    await leerEntradaDelCatalogo(cliente({ data: null, error }).c, "x");
    await leerEntradaPorClave(cliente({ data: null, error }).c, "lo-que-escribio-alguien", "2027-01-01");
    expect(espia).toHaveBeenCalledTimes(3);
    for (const llamada of espia.mock.calls) {
      expect(llamada).toContain("22P02");
      expect(JSON.stringify(llamada)).not.toContain("lo-que-escribio-alguien");
    }
    espia.mockRestore();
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
});
