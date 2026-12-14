/**
 * M1 (auditoría 13-dic-2026): cuota de IA persistente por entrenador, leída de
 * `ai_usage`, con parámetros configurables.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));

import {
  comprobarCuotaIA,
  cuotaEnTodasLasEntradas,
  decidirCuota,
  errorSiCuotaAgotada,
  parametrosDeCuota,
  PARAMETROS_CUOTA_IA,
  respuestaSiCuotaAgotada,
} from "@/lib/ai/cuota";

function cliente(resp: { data: Array<{ cost_usd: number | string | null }> | null; count: number | null; error: unknown }) {
  const llamadas: Array<[string, ...unknown[]]> = [];
  const chain = {
    select: (...a: unknown[]) => (llamadas.push(["select", ...a]), chain),
    eq: (...a: unknown[]) => (llamadas.push(["eq", ...a]), chain),
    gte: (...a: unknown[]) => (llamadas.push(["gte", ...a]), chain),
    limit: async (...a: unknown[]) => (llamadas.push(["limit", ...a]), resp),
  };
  return { sb: { from: (t: string) => (llamadas.push(["from", t]), chain) }, llamadas };
}

describe("decidirCuota (pura)", () => {
  const p = { ventanaHoras: 24, maxUsd: 1, maxLlamadas: 3 };
  it("por debajo de los dos topes: sigue", () => {
    expect(decidirCuota([{ cost_usd: 0.2 }, { cost_usd: "0.3" }], 2, p)).toMatchObject({ ok: true, gastadoUsd: 0.5, llamadas: 2 });
  });
  it("corta por dinero y por llamadas", () => {
    expect(decidirCuota([{ cost_usd: 0.6 }, { cost_usd: 0.5 }], 2, p)).toMatchObject({ ok: false, motivo: "dinero" });
    expect(decidirCuota([{ cost_usd: 0 }], 3, p)).toMatchObject({ ok: false, motivo: "llamadas" });
  });
  it("valores raros no suman", () => {
    expect(decidirCuota([{ cost_usd: null }, { cost_usd: "x" }, { cost_usd: -5 }], null, p).gastadoUsd).toBe(0);
  });
});

describe("parametrosDeCuota: configurables por entorno", () => {
  it("por defecto", () => {
    expect(parametrosDeCuota({})).toEqual(PARAMETROS_CUOTA_IA);
  });
  it("el entorno manda si es válido; si no, el de por defecto", () => {
    expect(parametrosDeCuota({ AI_CUOTA_USD_VENTANA: "2.5", AI_CUOTA_LLAMADAS_VENTANA: "50", AI_CUOTA_VENTANA_HORAS: "12" })).toEqual({
      ventanaHoras: 12,
      maxUsd: 2.5,
      maxLlamadas: 50,
    });
    expect(parametrosDeCuota({ AI_CUOTA_USD_VENTANA: "-1", AI_CUOTA_LLAMADAS_VENTANA: "abc" })).toEqual(PARAMETROS_CUOTA_IA);
  });
});

describe("comprobarCuotaIA: lee ai_usage del entrenador en la ventana", () => {
  it("filtra por user_id y por la ventana, y decide", async () => {
    const { sb, llamadas } = cliente({ data: [{ cost_usd: 9 }], count: 1, error: null });
    const ahora = new Date("2026-12-13T12:00:00Z");
    const d = await comprobarCuotaIA(sb, "coach-1", ahora);
    expect(d).toMatchObject({ ok: false, motivo: "dinero" });
    expect(llamadas).toContainEqual(["from", "ai_usage"]);
    expect(llamadas).toContainEqual(["eq", "user_id", "coach-1"]);
    expect(llamadas).toContainEqual(["gte", "created_at", "2026-12-12T12:00:00.000Z"]);
  });

  it("si la lectura falla, deja pasar (es un freno, no la puerta)", async () => {
    const { sb } = cliente({ data: null, count: null, error: { code: "57014" } });
    await expect(comprobarCuotaIA(sb, "coach-1")).resolves.toMatchObject({ ok: true });
  });

  it("respuestaSiCuotaAgotada: 429 con Retry-After, o null", async () => {
    const lleno = cliente({ data: [], count: 10_000, error: null });
    const r = await respuestaSiCuotaAgotada(lleno.sb, "coach-1");
    expect(r?.status).toBe(429);
    expect(r?.headers.get("Retry-After")).toBe(String(PARAMETROS_CUOTA_IA.ventanaHoras * 3600));
    const vacio = cliente({ data: [], count: 0, error: null });
    await expect(respuestaSiCuotaAgotada(vacio.sb, "coach-1")).resolves.toBeNull();
  });
});

describe("errorSiCuotaAgotada: las entradas de la ronda 2, tras la bandera AI_CUOTA_TODAS", () => {
  it("bandera apagada (por defecto): null SIN leer la base, como antes", async () => {
    const lleno = cliente({ data: [], count: 10_000, error: null });
    await expect(errorSiCuotaAgotada(lleno.sb, "coach-1", {})).resolves.toBeNull();
    expect(lleno.llamadas).toEqual([]);
  });

  it("bandera encendida: el texto del error si está agotada, null si no", async () => {
    const env = { AI_CUOTA_TODAS: "1" };
    const lleno = cliente({ data: [], count: 10_000, error: null });
    await expect(errorSiCuotaAgotada(lleno.sb, "coach-1", env)).resolves.toMatch(/tope de uso de la IA/);
    const vacio = cliente({ data: [], count: 0, error: null });
    await expect(errorSiCuotaAgotada(vacio.sb, "coach-1", env)).resolves.toBeNull();
  });

  it("qué enciende la bandera", () => {
    for (const v of ["1", "true", "on", "si", "sí", " TRUE "]) expect(cuotaEnTodasLasEntradas({ AI_CUOTA_TODAS: v })).toBe(true);
    for (const v of [undefined, "", "0", "false", "off"]) expect(cuotaEnTodasLasEntradas({ AI_CUOTA_TODAS: v })).toBe(false);
  });
});
