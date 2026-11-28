import { describe, expect, it, vi } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { climaDeLasHoras } from "./prevision-de-la-sede";
import { pasadaDeLaD7, type DependenciasDeLaD7 } from "./regenerar-d7";
import type { ClimaDelInforme } from "./modelo";
import type { CondicionMeteo } from "@/lib/meteo/tipos";

const SEVILLA = { id: "cat-1", lat: 37.39, lon: -5.99, ...(MUESTRAS as Array<Record<string, unknown>>)[0]! };

const PREVISION: ClimaDelInforme = { origen: "prevision", aire_max_c: 24, aire_min_c: 12, agua_c: null, humedad_pct: 60, viento_kmh: 12, wbgt_c: 21, consultado_at: "2027-02-14T05:15:00Z", fuente: "Open-Meteo" };

function cliente(
  filas: unknown[],
  catalogo: Record<string, unknown> | null = SEVILLA,
  error: { code?: string; message: string } | null = null,
  entorno: unknown[] | null = null,
) {
  const rpc = vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>>(async (fn) => {
    if (fn === "informes_carrera_para_regenerar") return { data: error ? null : filas, error };
    if (fn === "informe_carrera_guardar") return { data: 2, error: null };
    return { data: true, error: null };
  });
  const from = vi.fn((tabla: string) => {
    if (tabla === "carreras_entorno") {
      const e = { select: () => e, eq: () => e, order: () => e, limit: async () => ({ data: entorno, error: entorno ? null : { code: "42P01", message: 'relation "carreras_entorno" does not exist' } }) };
      return e;
    }
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: catalogo, error: null }) };
    return q;
  });
  return { c: { rpc, from } as unknown as DependenciasDeLaD7["cliente"], rpc };
}

const FILA = {
  id: "inf-1",
  version: 1,
  athlete_id: "at-1",
  peticion_id: null,
  catalogo_id: "cat-1",
  carrera_id: null,
  fecha_carrera: "2027-02-21",
  entradas: { respuestas: { marca_distancia: "media", marca_s: 6300 }, atleta: { adulto: true } },
};

describe("pasadaDeLaD7", () => {
  it("rehace con la previsión, avisa por push y marca lo avisado", async () => {
    const { c, rpc } = cliente([FILA]);
    const avisarAtleta = vi.fn(async () => true);
    const r = await pasadaDeLaD7({ cliente: c, secreto: "s".repeat(24), ahora: new Date("2027-02-14T05:15:00Z"), prevision: async () => PREVISION, redactor: null, coste: () => null, avisarAtleta });
    expect(r).toMatchObject({ ok: true, revisados: 1, rehechos: 1, avisados: 1, sinAvisar: 0 });
    const guardar = rpc.mock.calls.find(([fn]) => fn === "informe_carrera_guardar")![1]!;
    expect(guardar.p_regeneracion).toBe(true);
    expect((guardar.p_contenido as Record<string, unknown>).clima_origen).toBe("prevision");
    expect(avisarAtleta).toHaveBeenCalledWith("at-1", "inf-1", expect.stringContaining("Sevilla"));
    expect(rpc.mock.calls.find(([fn]) => fn === "informe_carrera_marcar_notificado")![1]).toMatchObject({ p_informe_id: "inf-1", p_version: 2 });
  });

  it("vuelve a leer el entorno y lo guarda; sin la tabla, el informe sale igual", async () => {
    const fila = { tipo: "supermercado", nombre: "Súper", lat: 37.39, lon: -5.99, distancia_m: 300, referencia: "sede", datos: { horario: "Mo-Sa 09:00-21:30; Su off" } };
    const { c, rpc } = cliente([FILA], SEVILLA, null, [fila]);
    await pasadaDeLaD7({ cliente: c, secreto: "s".repeat(24), ahora: new Date("2027-02-14T05:15:00Z"), prevision: async () => PREVISION, redactor: null, coste: () => null });
    const contenido = rpc.mock.calls.find(([fn]) => fn === "informe_carrera_guardar")![1]!.p_contenido as { entradas: { entorno?: { lugares: unknown[] } } };
    expect(contenido.entradas.entorno?.lugares).toHaveLength(1);

    const sinTabla = cliente([FILA]);
    const r = await pasadaDeLaD7({ cliente: sinTabla.c, secreto: "s".repeat(24), ahora: new Date("2027-02-14T05:15:00Z"), prevision: async () => PREVISION, redactor: null, coste: () => null });
    expect(r).toMatchObject({ rehechos: 1, fallidos: 0 });
  });

  it("sin VAPID (sin avisador) rehace pero no marca", async () => {
    const { c, rpc } = cliente([FILA]);
    const r = await pasadaDeLaD7({ cliente: c, secreto: "s".repeat(24), ahora: new Date("2027-02-14T05:15:00Z"), prevision: async () => PREVISION, redactor: null, coste: () => null });
    expect(r).toMatchObject({ rehechos: 1, avisados: 0, sinAvisar: 1 });
    expect(rpc.mock.calls.some(([fn]) => fn === "informe_carrera_marcar_notificado")).toBe(false);
  });

  it("sin coordenadas: lo típico, sin reprogramar y sin aviso", async () => {
    const { c, rpc } = cliente([FILA], { ...SEVILLA, lat: null, lon: null });
    const prevision = vi.fn(async () => PREVISION);
    const r = await pasadaDeLaD7({ cliente: c, secreto: "s".repeat(24), ahora: new Date("2027-02-14T05:15:00Z"), prevision, redactor: null, coste: () => null, avisarAtleta: async () => true });
    expect(prevision).not.toHaveBeenCalled();
    expect(r).toMatchObject({ sinCoordenadas: 1, rehechos: 1, avisados: 0 });
    const guardar = rpc.mock.calls.find(([fn]) => fn === "informe_carrera_guardar")![1]!;
    expect(guardar.p_regeneracion).toBe(false);
    expect((guardar.p_contenido as Record<string, unknown>).regenerar_at).toBeNull();
  });

  it("la petición pública sin proveedor de correo queda sin avisar", async () => {
    const { c } = cliente([{ ...FILA, athlete_id: null, peticion_id: "pet-1" }]);
    const r = await pasadaDeLaD7({ cliente: c, secreto: "s".repeat(24), ahora: new Date("2027-02-14T05:15:00Z"), prevision: async () => PREVISION, redactor: null, coste: () => null });
    expect(r).toMatchObject({ rehechos: 1, sinAvisar: 1 });
  });

  it("sin la migración aplicada no es una avería", async () => {
    const { c } = cliente([], SEVILLA, { code: "PGRST202", message: "Could not find the function" });
    expect((await pasadaDeLaD7({ cliente: c, secreto: "x", ahora: new Date(), prevision: async () => null, redactor: null, coste: () => null })).ok).toBe(true);
  });
});

describe("climaDeLasHoras", () => {
  const hora = (t: number): CondicionMeteo => ({
    temperaturaC: t,
    humedadPct: 55,
    puntoRocioC: 8,
    vientoKmh: 10,
    vientoDirGrados: 90,
    rachaKmh: null,
    radiacionGlobalWm2: 600,
    radiacionDirectaWm2: 450,
    radiacionDifusaWm2: 150,
    presionHpa: 1013,
    nubosidadPct: 10,
    precipitacionMm: 0,
    probPrecipitacionPct: 0,
    codigoTiempo: 0,
    capturadoEn: "2027-02-14T05:00:00Z",
    modelo: "best_match",
  });

  it("toma la ventana de la carrera y el WBGT máximo", () => {
    const ahora = new Date("2027-02-14T05:15:00Z");
    const condiciones = Array.from({ length: 200 }, (_, i) => hora(10 + (i % 24) / 2));
    const inicio = new Date("2027-02-21T07:30:00Z");
    const c = climaDeLasHoras(condiciones, ahora, inicio, 240, 37.39, -5.99)!;
    expect(c.origen).toBe("prevision");
    expect(c.aire_max_c).toBeGreaterThan(c.aire_min_c!);
    expect(c.wbgt_c).not.toBeNull();
    expect(climaDeLasHoras(condiciones.slice(0, 10), ahora, inicio, 240, 37.39, -5.99)).toBeNull();
  });
});
