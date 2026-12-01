// @vitest-environment node
/**
 * La previsión en manos del entrenador: el orden de las llamadas (abrir →
 * guardar con la estructura de la foto → aprobar → entregar por Nexo con
 * «actualizado con el tiempo» → decidir), lo que la frena y lo que no llega a
 * la persona. `aprobar` y `entregar` son los del motor (se prueban en
 * motor/servidor.test.ts): aquí, dobles.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => null) }));

const aprobar = vi.fn();
const entregar = vi.fn();
vi.mock("../motor/servidor", async (original) => ({
  ...(await original<typeof import("../motor/servidor")>()),
  aprobar: (...a: unknown[]) => aprobar(...a),
  entregar: (...a: unknown[]) => entregar(...a),
}));
const expediente = vi.fn();
const versiones = vi.fn();
vi.mock("../motor/queries", async (original) => ({
  ...(await original<typeof import("../motor/queries")>()),
  leerFilaDelExpediente: () => expediente(),
  leerVersionesLigeras: () => versiones(),
}));

import { descartarPrevision, enviarPrevision, leerPrevisionDelInforme, revisarPrevision } from "./servidor";

const PREV = "0b8f5a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const INF = "1c9f5a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

const fila = (resto: Record<string, unknown> = {}) => ({
  id: PREV,
  informe_id: INF,
  base_version: 3,
  fecha_carrera: "2026-12-06",
  dias_antes: 2,
  clima: { origen: "prevision" },
  estructura: { entradas: { respuestas: {} }, entradas_ia: {}, cifras: { avisos: [] }, secciones: [{ clave: "resumen", titulo: "R", texto: "x", visible: true }], reglas_version: "r1", motor_version: "m1" },
  cambios: { clima: "prevision", carrera_cambio: false },
  conflictos: [],
  resumen: { tipo: "solo_tiempo", filas: [], consejos: [], motivos: [] },
  tipo: "solo_tiempo",
  estado: "pendiente",
  version_n: null,
  consultado_at: "2026-12-04T05:45:00Z",
  creada_at: "2026-12-04T05:45:00Z",
  ...resto,
});

function cliente(previsiones: unknown[] = [fila()]) {
  const rpc = vi.fn(async (fn: string) => {
    if (fn === "informe_version_abrir") return { data: 4, error: null };
    return { data: true, error: null };
  });
  const filtros: Array<[string, unknown]> = [];
  const from = vi.fn(() => {
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (filtros.push([k, v]), q),
      in: (k: string, v: unknown) => (filtros.push([k, v]), q),
      gte: () => q,
      order: () => q,
      limit: async () => ({ data: previsiones, error: null }),
    };
    return q;
  });
  const orden = () => rpc.mock.calls.map(([f]) => f);
  const llamada = (fn: string) => (rpc.mock.calls as unknown as Array<[string, Record<string, unknown>]>).find(([f]) => f === fn)?.[1];
  return { c: { rpc, from } as never, orden, llamada, filtros };
}

const EXP = { estado: "listo", version: 3, version_borrador: null, athlete_id: "at-1", tipo: "personal", d7_modo: "revisar" };

beforeEach(() => {
  aprobar.mockReset().mockResolvedValue({ ok: true, datos: { hash: "h" } });
  entregar.mockReset().mockResolvedValue({ ok: true, datos: [{ canal: "nexo", resultado: "ok" }] });
  expediente.mockReset().mockResolvedValue({ ok: true, datos: EXP });
  versiones.mockReset().mockResolvedValue({ ok: true, datos: [] });
});

describe("enviarPrevision", () => {
  it("abre una versión «regenerar», la guarda con la estructura de la foto, la aprueba con su modo, la entrega por Nexo con «actualizado con el tiempo» y la marca", async () => {
    const { c, orden, llamada } = cliente();
    const r = await enviarPrevision(c, PREV);
    expect(r).toEqual({ ok: true, datos: { informeId: INF, n: 4, estado: "aprobada", aviso: "ok" } });
    expect(orden()).toEqual(["informe_version_abrir", "informe_version_guardar", "informe_prevision_decidir"]);
    expect(llamada("informe_version_abrir")).toEqual({ p_informe_id: INF, p_motivo: "regenerar" });
    const k = llamada("informe_version_guardar")!.p_contenido as Record<string, unknown>;
    expect(k).toMatchObject({ estado: "borrador", clima_origen: "prevision", modelo: null, coste_usd: null, reglas_version: "r1", conflictos: [] });
    expect(aprobar).toHaveBeenCalledWith(c, INF, 4, "revisar");
    const [, , n, canales, dep] = entregar.mock.calls[0]!;
    expect([n, canales]).toEqual([4, ["nexo"]]);
    // El aviso es el del tiempo, no «está listo».
    expect(typeof (dep as { avisarAtleta: unknown }).avisarAtleta).toBe("function");
    expect(llamada("informe_prevision_decidir")).toEqual({ p_id: PREV, p_estado: "aprobada", p_version_n: 4 });
  });

  it("la guía o un externo: aprobada, sin entregar (se entrega como siempre)", async () => {
    expediente.mockResolvedValue({ ok: true, datos: { ...EXP, athlete_id: null, tipo: "guia", d7_modo: null } });
    const { c } = cliente();
    const r = await enviarPrevision(c, PREV);
    expect(r).toMatchObject({ ok: true, datos: { estado: "aprobada", aviso: null } });
    expect(aprobar).toHaveBeenCalledWith(c, INF, 4, "sin_d7");
    expect(entregar).not.toHaveBeenCalled();
  });

  it("si no se puede aprobar (una enmienda en conflicto), queda abierta para revisarla", async () => {
    aprobar.mockResolvedValue({ ok: false, error: "1 enmienda en conflicto." });
    const { c, llamada } = cliente();
    const r = await enviarPrevision(c, PREV);
    expect(r).toMatchObject({ ok: true, datos: { estado: "en_revision", n: 4, motivo: "1 enmienda en conflicto." } });
    expect(entregar).not.toHaveBeenCalled();
    expect(llamada("informe_prevision_decidir")).toEqual({ p_id: PREV, p_estado: "en_revision", p_version_n: 4 });
  });

  it("la de «revisar entera» no sale de un toque", async () => {
    const { c, orden } = cliente([fila({ tipo: "revisar" })]);
    expect(await enviarPrevision(c, PREV)).toMatchObject({ ok: false });
    expect(orden()).toEqual([]);
  });

  it("NADA sale si lo entregado cambió, hay otro borrador abierto o ya se decidió", async () => {
    expediente.mockResolvedValue({ ok: true, datos: { ...EXP, version: 4 } });
    let k = cliente();
    expect(await enviarPrevision(k.c, PREV)).toMatchObject({ ok: false, error: expect.stringContaining("cambió") });
    expect(k.orden()).toEqual([]);

    expediente.mockResolvedValue({ ok: true, datos: { ...EXP, version_borrador: 4 } });
    versiones.mockResolvedValue({ ok: true, datos: [{ n: 4, estado: "en_revision", motivo: "respuestas", aprobacion: null }] });
    k = cliente();
    expect(await enviarPrevision(k.c, PREV)).toMatchObject({ ok: false, error: expect.stringContaining("borrador") });
    expect(k.orden()).toEqual([]);

    // Una D-7 que nadie ha tocado sí se sustituye.
    versiones.mockResolvedValue({ ok: true, datos: [{ n: 4, estado: "borrador", motivo: "d7", aprobacion: null }] });
    k = cliente();
    expect(await enviarPrevision(k.c, PREV)).toMatchObject({ ok: true });

    expediente.mockResolvedValue({ ok: true, datos: EXP });
    k = cliente([fila({ estado: "aprobada", estructura: {} })]);
    expect(await enviarPrevision(k.c, PREV)).toMatchObject({ ok: false });
    expect(k.orden()).toEqual([]);
    expect(await enviarPrevision(cliente([]).c, PREV)).toMatchObject({ ok: false });
    expect(await enviarPrevision(cliente().c, "no-es-uuid")).toMatchObject({ ok: false });
  });
});

describe("revisar, descartar y leer", () => {
  it("revisar: abre y guarda la versión, y la marca en revisión (sin aprobar ni entregar)", async () => {
    const { c, orden, llamada } = cliente([fila({ tipo: "revisar" })]);
    expect(await revisarPrevision(c, PREV)).toEqual({ ok: true, datos: { informeId: INF, n: 4 } });
    expect(orden()).toEqual(["informe_version_abrir", "informe_version_guardar", "informe_prevision_decidir"]);
    expect(llamada("informe_prevision_decidir")).toEqual({ p_id: PREV, p_estado: "en_revision", p_version_n: 4 });
    expect(aprobar).not.toHaveBeenCalled();
    expect(entregar).not.toHaveBeenCalled();
  });

  it("descartar: solo la marca", async () => {
    const { c, orden, llamada } = cliente();
    expect(await descartarPrevision(c, PREV)).toEqual({ ok: true, datos: { informeId: INF } });
    expect(orden()).toEqual(["informe_prevision_decidir"]);
    expect(llamada("informe_prevision_decidir")).toEqual({ p_id: PREV, p_estado: "descartada", p_version_n: null });
  });

  it("leer: la pendiente o la que se revisa, de ESE informe; sin la 47, «sin activar»", async () => {
    const k = cliente();
    const r = await leerPrevisionDelInforme(k.c, INF);
    expect(r).toMatchObject({ ok: true, datos: { id: PREV, tipo: "solo_tiempo" } });
    expect(k.filtros).toEqual([
      ["informe_id", INF],
      ["estado", ["pendiente", "en_revision"]],
    ]);
    const sin = {
      from: () => {
        const q = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: async () => ({ data: null, error: { code: "42P01", message: 'relation "informes_carrera_previsiones" does not exist' } }) };
        return q;
      },
    };
    expect(await leerPrevisionDelInforme(sin as never, INF)).toEqual({ ok: false, sinActivar: true });
  });
});
