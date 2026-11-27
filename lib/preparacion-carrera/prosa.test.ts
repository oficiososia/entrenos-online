import { describe, expect, it, vi } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { generarInforme, type RpcDelGenerador } from "./generar";
import { cifrasDelInforme, type DatosDelInforme } from "./informe";
import { entradaDelCatalogoDeFila, entradasParaLaIA, momentoDeRegenerar, type ClimaDelInforme } from "./modelo";
import { cifrasParaLaIA, peticionDeLaProsa, prosaDelInforme, type Redactor } from "./prosa";
import { marcadoresDelPlan } from "./informe";

const carrera = entradaDelCatalogoDeFila({ id: "c1", lat: 37.39, lon: -5.99, ...(MUESTRAS as Array<Record<string, unknown>>)[0]! });
const DATOS: DatosDelInforme = {
  carrera,
  respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300, hidratos_entreno_g_h: "30_a_60" },
  prevision: null,
  adulto: true,
  hoy: "2027-01-10",
};
const { cifras, plan, clima } = cifrasDelInforme(DATOS);
const ENTRADAS = entradasParaLaIA(carrera, DATOS.respuestas, cifrasParaLaIA(cifras), clima);
const USO = { modelo: "openai/gpt-6-luna", entrada: 5000, salida: 600, cache: 0 };

const redactorQueDice = (prosa: Record<string, string>): Redactor => async () => ({ prosa, uso: USO });

describe("lo que ve la IA (H-01)", () => {
  it("ni correo, ni peso, ni ids, ni las tablas por peso", () => {
    const { prompt } = peticionDeLaProsa(ENTRADAS, marcadoresDelPlan(plan, carrera));
    expect(prompt).not.toMatch(/@|peso|"id"|athlete|peticion_id|coach/);
    expect(prompt).toContain("{{hidratos}} = 30–60 g/h");
    expect((ENTRADAS.cifras.plan!.carga.tabla ?? []).length).toBe(0);
  });
});

describe("prosaDelInforme", () => {
  it("sin IA, todo por reglas", async () => {
    const r = await prosaDelInforme(ENTRADAS, plan, carrera, null);
    expect(r.conIa).toBe(false);
    expect(r.secciones.every((s) => s.origen === "reglas")).toBe(true);
    expect(r.secciones.map((s) => s.clave)).toEqual(["resumen", "prueba", "avituallamientos", "nutricion", "dias_previos", "gestion", "tiempo"]);
  });

  it("con IA válida: su texto, con las cifras puestas por el código", async () => {
    const r = await prosaDelInforme(ENTRADAS, plan, carrera, redactorQueDice({ resumen: "Sal a {{ritmo}} y toma {{hidratos}} desde el principio.", nutricion: "" }));
    const resumen = r.secciones.find((s) => s.clave === "resumen")!;
    expect(resumen.origen).toBe("ia");
    expect(resumen.texto).toMatch(/^Sal a \d:\d{2}–\d:\d{2} \/km y toma 30–60 g\/h desde el principio\.$/);
    // Una sección vacía se queda con el texto de las reglas.
    expect(r.secciones.find((s) => s.clave === "nutricion")!.origen).toBe("reglas");
    expect(r.uso).toEqual(USO);
  });

  it("si una sección no pasa el validador, esa va por reglas (y se dice por qué, sin el texto)", async () => {
    const r = await prosaDelInforme(
      ENTRADAS,
      plan,
      carrera,
      redactorQueDice({ resumen: "Toma 70 g por hora.", nutricion: "Bebe todo lo que puedas.", gestion: "Reparte parejo y no salgas rápido." }),
    );
    expect(r.secciones.find((s) => s.clave === "resumen")!.origen).toBe("reglas");
    expect(r.secciones.find((s) => s.clave === "nutricion")!.origen).toBe("reglas");
    expect(r.secciones.find((s) => s.clave === "gestion")!.origen).toBe("ia");
    expect(r.rechazos.resumen).toContain("cifra_suelta");
    expect(r.rechazos.nutricion).toContain("beber_de_mas");
  });

  it("si la IA falla o lanza, todo por reglas", async () => {
    const lanza: Redactor = async () => {
      throw new Error("caída");
    };
    expect((await prosaDelInforme(ENTRADAS, plan, carrera, lanza)).conIa).toBe(false);
    const nula: Redactor = async () => ({ prosa: null, uso: null });
    expect((await prosaDelInforme(ENTRADAS, plan, carrera, nula)).secciones.every((s) => s.origen === "reglas")).toBe(true);
  });
});

function clienteQueGuarda(devuelve: unknown = 1) {
  const rpc = vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: null }>>(async () => ({ data: devuelve, error: null }));
  return { cliente: { rpc } as unknown as RpcDelGenerador, rpc };
}

describe("generarInforme", () => {
  it("escribe cifras, prosa, entradas_ia, D-7 y coste por `informe_carrera_guardar`", async () => {
    const { cliente, rpc } = clienteQueGuarda(1);
    const r = await generarInforme(
      { informeId: "i1", version: 1, carrera, respuestas: DATOS.respuestas, adulto: true, hoy: DATOS.hoy, prevision: null, regeneracion: false },
      { cliente, secreto: "s".repeat(24), redactor: redactorQueDice({ resumen: "Toma {{hidratos}}." }), coste: () => 0.0012 },
    );
    expect(r).toMatchObject({ ok: true, version: 1, conIa: true, costeUsd: 0.0012 });
    const [fn, args] = rpc.mock.calls[0]!;
    expect(fn).toBe("informe_carrera_guardar");
    const c = args!.p_contenido as Record<string, unknown>;
    expect(c).toMatchObject({ estado: "listo", clima_origen: "tipico", regenerar_at: momentoDeRegenerar("2027-02-21"), modelo: "openai/gpt-6-luna", coste_usd: 0.0012, reglas_version: "pc-reglas-1.0" });
    expect(JSON.stringify(c.entradas_ia)).not.toMatch(/"id"|peso|email/);
    expect(args!.p_regeneracion).toBe(false);
  });

  it("A-04: el mismo informe con o sin la casilla comercial (no la recibe)", async () => {
    const a = clienteQueGuarda(1);
    await generarInforme({ informeId: "i1", version: 1, carrera, respuestas: DATOS.respuestas, adulto: true, hoy: DATOS.hoy, prevision: null, regeneracion: false }, { cliente: a.cliente, secreto: "s".repeat(24), redactor: null, coste: () => null });
    const contenido = a.rpc.mock.calls[0]![1]!.p_contenido as Record<string, unknown>;
    expect(JSON.stringify(contenido)).not.toMatch(/comercial|consent/);
  });

  it("la D-7: con la previsión, sube la versión, no vuelve a programarse y guarda qué cambió", async () => {
    const prev: ClimaDelInforme = { origen: "prevision", aire_max_c: 28, aire_min_c: 14, agua_c: null, humedad_pct: 50, viento_kmh: 10, wbgt_c: 24, consultado_at: "2027-02-14T05:00:00Z", fuente: "Open-Meteo" };
    const { cliente, rpc } = clienteQueGuarda(2);
    const anteriores = { respuestas: DATOS.respuestas, carrera: { ...carrera, hora_salida: "09:00" } } as never;
    const r = await generarInforme(
      { informeId: "i1", version: 1, carrera, respuestas: DATOS.respuestas, adulto: true, hoy: "2027-02-14", prevision: prev, regeneracion: true, anteriores },
      { cliente, secreto: "s".repeat(24), redactor: null, coste: () => null },
    );
    expect(r).toMatchObject({ ok: true, version: 2, conIa: false });
    const args = rpc.mock.calls[0]![1]!;
    const c = args.p_contenido as Record<string, Record<string, unknown>>;
    expect(args.p_regeneracion).toBe(true);
    expect(c.regenerar_at).toBeNull();
    expect(c.clima_origen).toBe("prevision");
    expect(c.cambios).toMatchObject({ clima: "prevision", hidratacion: { antes: null, ahora: "alta" }, carrera_cambio: true });
    expect((c.cambios as Record<string, unknown>).ritmo_s).toBeDefined();
  });

  it("sin carrera, el informe queda en error; si cambió entretanto, no se pisa", async () => {
    const a = clienteQueGuarda(null);
    expect(await generarInforme({ informeId: "i1", version: 1, carrera: null, respuestas: {}, adulto: null, hoy: DATOS.hoy, prevision: null, regeneracion: false }, { cliente: a.cliente, secreto: "x", redactor: null, coste: () => null })).toEqual({ ok: false, motivo: "sin_carrera" });
    expect((a.rpc.mock.calls[0]![1]!.p_contenido as Record<string, unknown>).estado).toBe("error");
    const b = clienteQueGuarda(null);
    expect((await generarInforme({ informeId: "i1", version: 3, carrera, respuestas: {}, adulto: null, hoy: DATOS.hoy, prevision: null, regeneracion: false }, { cliente: b.cliente, secreto: "x", redactor: null, coste: () => null })).ok).toBe(false);
  });
});
