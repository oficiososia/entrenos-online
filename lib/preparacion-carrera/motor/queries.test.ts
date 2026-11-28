import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  adultoDesde,
  cuentasPorGrupo,
  esPendiente,
  filasDelGrupo,
  leerBandeja,
  leerEntornoDeLaCarrera,
  leerPendientes,
  type FilaDeLaBandeja,
} from "./queries";

// La fase de la bandeja la prueba `ciclo.test.ts` (vive en `motor/ciclo.ts`); aquí, las pestañas.
describe("lo pendiente (D10)", () => {
  it("pendiente = solicitado o por revisar (no lo que se está generando)", () => {
    expect(esPendiente("solicitado")).toBe(true);
    expect(esPendiente("d7_por_revisar")).toBe(true);
    expect(esPendiente("generando")).toBe(false);
    expect(esPendiente("entregado")).toBe(false);
  });
});

const fila = (id: string, fase: FilaDeLaBandeja["fase"], dias: number | null, tipo: FilaDeLaBandeja["tipo"] = "personal"): FilaDeLaBandeja => ({
  id,
  tipo,
  destinatario: { tipo: "atleta", nombre: id },
  origen: "nexo",
  carrera: { id: null, nombre: id, fecha: null, ciudad: null },
  dias,
  fase,
  abierta: null,
  vigente: null,
  enmiendas: 0,
  conflictos: 0,
  d7_modo: null,
  entregado_at: null,
  aprobacion: null,
  canales: [],
});

describe("las pestañas y el orden (§5.1)", () => {
  const filas = [fila("a", "borrador", 40), fila("b", "d7_por_revisar", 6), fila("c", "solicitado", 3), fila("d", "entregado", 2), fila("e", "borrador", 5), fila("g", "aprobado", 9, "guia"), fila("p", "borrador", -3)];

  it("«Por revisar» por días a la carrera dentro de cada fase; las pasadas al final", () => {
    expect(filasDelGrupo(filas, "por_revisar").map((f) => f.id)).toEqual(["b", "e", "a", "p"]);
  });

  it("cuentas por pestaña y guías aparte", () => {
    expect(cuentasPorGrupo(filas)).toMatchObject({ por_revisar: 4, solicitados: 1, aprobados: 1, entregados: 1, guias: 1, todo: 7 });
    expect(filasDelGrupo(filas, "guias").map((f) => f.id)).toEqual(["g"]);
  });
});

describe("adultoDesde", () => {
  it("cuenta los años cumplidos", () => {
    expect(adultoDesde("2008-11-28", "2026-11-28")).toBe(true);
    expect(adultoDesde("2008-11-29", "2026-11-28")).toBe(false);
    expect(adultoDesde(null)).toBeNull();
  });
});

function cliente(porTabla: Record<string, { data: unknown; error: { code?: string; message: string } | null }>) {
  const llamadas: Array<[string, ...unknown[]]> = [];
  return {
    llamadas,
    c: {
      from: (t: string) => {
        llamadas.push(["from", t]);
        const cadena: Record<string, unknown> = {};
        for (const m of ["select", "eq", "in", "is", "order", "limit", "not", "gte"]) {
          cadena[m] = (...a: unknown[]) => {
            llamadas.push([m, ...a]);
            return cadena;
          };
        }
        cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve(porTabla[t] ?? { data: [], error: null }).then(ok);
        return cadena;
      },
    },
  };
}

describe("las lecturas", () => {
  it("sin la migración del motor, «sin activar» (nunca «no hay nada»)", async () => {
    const { c } = cliente({ informes_carrera: { data: null, error: { code: "42703", message: 'column informes_carrera.coach_id does not exist' } } });
    expect(await leerBandeja(c, "2026-11-28")).toEqual({ ok: false, sinActivar: true });
    expect(await leerPendientes(c)).toBeNull();
  });

  it("la bandeja une expediente, versiones, enmiendas, carrera y atleta; solo lee", async () => {
    const { c, llamadas } = cliente({
      informes_carrera: {
        data: [{ id: "i1", athlete_id: "a1", catalogo_id: "k1", estado: "pendiente", version: 1, version_borrador: 2, tipo: "personal", origen: "nexo", solicitado_at: "2026-11-27T10:00:00Z", entradas: {} }],
        error: null,
      },
      informes_carrera_versiones: { data: [{ informe_id: "i1", n: 2, estado: "en_revision", motivo: "solicitud" }], error: null },
      informes_carrera_enmiendas: { data: [{ informe_id: "i1", conflicto_en: 2 }, { informe_id: "i1", conflicto_en: null }], error: null },
      athletes: { data: [{ id: "a1", first_name: "Ana", last_name: "R." }], error: null },
      carreras_catalogo: { data: [{ id: "k1", nombre: "Maratón de Sevilla", fecha: "2026-12-04", ciudad: "Sevilla" }], error: null },
    });
    const r = await leerBandeja(c, "2026-11-28");
    expect(r).toMatchObject({ ok: true, datos: [{ id: "i1", fase: "en_revision", abierta: 2, enmiendas: 2, conflictos: 1, dias: 6, destinatario: { nombre: "Ana R." }, carrera: { nombre: "Maratón de Sevilla" } }] });
    expect(llamadas.some(([m]) => ["insert", "update", "delete", "upsert", "rpc"].includes(m))).toBe(false);
  });

  it("el contador cuenta lo abierto y las peticiones sin atender", async () => {
    const { c } = cliente({
      informes_carrera: {
        data: [
          { id: "1", estado: "pendiente", version_borrador: 1 },
          { id: "2", estado: "pendiente", solicitado_at: "2026-11-27T10:00:00Z" },
          { id: "3", estado: "listo", solicitado_at: "2026-11-01T10:00:00Z", entregado_at: "2026-11-02T10:00:00Z" },
          { id: "4", estado: "pendiente", solicitado_at: "2026-11-27T10:00:00Z", rechazado_at: "2026-11-27T11:00:00Z" },
        ],
        error: null,
      },
    });
    expect(await leerPendientes(c)).toBe(2);
  });
});

describe("el entorno de la carrera (público: también el cron)", () => {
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
