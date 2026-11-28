import { describe, expect, it, vi } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import ENTORNO from "./entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "./entorno-del-informe";
import { generarInforme, TOPE_DE_LAS_ENTRADAS, type PedidoDeGeneracion } from "./generar";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type EntradaDelCatalogo, type EntradasDelInforme } from "./modelo";
import type { Redactor } from "./prosa";

/**
 * EL GENERADOR CON LOS BLOQUES DEL 28-NOV: el entorno y la logística entran en
 * el informe guardado y NUNCA en lo que ve la IA (DISENO-chatbot-y-entorno.md
 * §3: esta tanda la IA no recibe ni OpenStreetMap ni la logística). Sin red y
 * sin OpenAI: un cliente y un redactor de mentira.
 */

function carrera(clave: "maraton-sevilla" | "im-barcelona"): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === clave)!;
  const m = ENTORNO[clave] as { sede: { lat: number; lon: number }; logistica: unknown; hora_salida?: string };
  return entradaDelCatalogoDeFila({ id: `cat-${clave}`, ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica, ...(m.hora_salida ? { hora_salida: m.hora_salida } : {}) });
}
const lugares = (clave: "maraton-sevilla" | "im-barcelona") =>
  (ENTORNO[clave].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

function dependencias(redactor: Redactor | null = null) {
  const guardado: Array<Record<string, unknown>> = [];
  const rpc = vi.fn(async (_fn: string, args?: Record<string, unknown>) => {
    guardado.push((args?.p_contenido ?? {}) as Record<string, unknown>);
    return { data: 2, error: null };
  });
  return { dep: { cliente: { rpc }, secreto: "s".repeat(24), redactor, coste: () => 0.001 }, guardado };
}

const pedido = (c: EntradaDelCatalogo, extra: Partial<PedidoDeGeneracion> = {}): PedidoDeGeneracion => ({
  informeId: "inf-1",
  version: 1,
  carrera: c,
  respuestas: c.deporte === "triathlon" ? { objetivo: "terminar", tiempo_objetivo_min: 750, hidratos_entreno_g_h: "mas_de_60" } : { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300 },
  adulto: true,
  hoy: "2027-01-10",
  prevision: null,
  regeneracion: false,
  ...extra,
});

describe("generarInforme — entorno, logística, día D, luz y material", () => {
  it("guarda el entorno en las entradas y los bloques en las cifras", async () => {
    const { dep, guardado } = dependencias();
    const r = await generarInforme(pedido(carrera("maraton-sevilla"), { entorno: lugares("maraton-sevilla") }), dep);
    expect(r.ok).toBe(true);
    const c = guardado[0]!;
    const entradas = c.entradas as EntradasDelInforme;
    expect(entradas.carrera?.logistica?.dorsal?.dias).toHaveLength(2);
    expect(entradas.entorno?.lugares.find((l) => l.tipo === "supermercado")?.datos.horario).toBe("Mo-Sa 09:00-21:30; Su off");
    const cifras = c.cifras as Record<string, unknown>;
    expect(cifras.dia_d).toBeTruthy();
    expect(cifras.luz).toMatchObject({ zona: "Europe/Madrid", punto: "salida" });
    expect(cifras.material).toBeTruthy();
    // Los topes de la base: cifras ≤ 16 KiB, entradas ≤ 64 KiB.
    expect(new TextEncoder().encode(JSON.stringify(c.cifras)).length).toBeLessThan(16_384);
    expect(new TextEncoder().encode(JSON.stringify(c.entradas)).length).toBeLessThan(TOPE_DE_LAS_ENTRADAS);
  });

  it("NADA del entorno ni de la logística llega a la IA (ni en entradas_ia ni en el prompt)", async () => {
    let prompt = "";
    const redactor: Redactor = async (p) => {
      prompt = p.prompt;
      return { prosa: null, uso: null };
    };
    const { dep, guardado } = dependencias(redactor);
    await generarInforme(pedido(carrera("im-barcelona"), { entorno: lugares("im-barcelona"), hoy: "2027-08-20" }), dep);
    const ia = JSON.stringify(guardado[0]!.entradas_ia);
    for (const x of [ia, prompt]) {
      expect(x).not.toMatch(/logistica|consigna|cajones|Muestra|entorno|dia_d|"luz"|material|neopreno/);
    }
    expect(prompt).toContain("Calella");
  });

  it("sin entorno leído (la tabla aún no existe) conserva el de la versión anterior; un vacío leído lo quita", async () => {
    const c = carrera("maraton-sevilla");
    const { dep: d1, guardado: g1 } = dependencias();
    await generarInforme(pedido(c, { entorno: lugares("maraton-sevilla") }), d1);
    const anteriores = g1[0]!.entradas as EntradasDelInforme;

    const { dep: d2, guardado: g2 } = dependencias();
    await generarInforme(pedido(c, { entorno: null, anteriores, regeneracion: true }), d2);
    expect((g2[0]!.entradas as EntradasDelInforme).entorno).toEqual(anteriores.entorno);

    const { dep: d3, guardado: g3 } = dependencias();
    await generarInforme(pedido(c, { entorno: [], anteriores, regeneracion: true }), d3);
    expect((g3[0]!.entradas as EntradasDelInforme).entorno).toBeUndefined();
  });

  it("en la D-7, si la previsión del agua cambia el neopreno, queda en `cambios`", async () => {
    const c = carrera("im-barcelona");
    const prevision: ClimaDelInforme = { origen: "prevision", aire_max_c: 27, aire_min_c: 19, agua_c: 25, humedad_pct: 70, viento_kmh: 10, wbgt_c: null, consultado_at: "2027-09-26T05:15:00Z", fuente: "Open-Meteo" };
    const { dep, guardado } = dependencias();
    const r = await generarInforme(pedido(c, { prevision, regeneracion: true, hoy: "2027-09-26", anteriores: { respuestas: {}, carrera: undefined } }), dep);
    expect(r.ok && r.cambios?.neopreno).toEqual({ antes: "permitido", ahora: "prohibido" });
    expect(guardado[0]!.cambios).toMatchObject({ neopreno: { antes: "permitido", ahora: "prohibido" } });
  });
});
