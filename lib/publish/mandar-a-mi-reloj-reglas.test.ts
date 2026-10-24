import { describe, expect, it } from "vitest";

import {
  LimitadorPorAtleta,
  MAX_DIAS,
  origenPermitido,
  origenesDeLaAppDelAtleta,
  resultadoDeFalloIcu,
  validarRango,
} from "./mandar-a-mi-reloj-reglas";

describe("validarRango", () => {
  it("acepta un día y catorce días", () => {
    expect(validarRango({ desde: "2026-10-26", hasta: "2026-10-26" })).toEqual({ ok: true, desde: "2026-10-26", hasta: "2026-10-26" });
    expect(validarRango({ desde: "2026-10-26", hasta: "2026-11-08" }).ok).toBe(true);
  });
  it(`rechaza más de ${MAX_DIAS} días, al revés, mal escrito o sin cuerpo`, () => {
    expect(validarRango({ desde: "2026-10-26", hasta: "2026-11-09" }).ok).toBe(false);
    expect(validarRango({ desde: "2026-10-27", hasta: "2026-10-26" }).ok).toBe(false);
    expect(validarRango({ desde: "2026-02-31", hasta: "2026-03-01" }).ok).toBe(false);
    expect(validarRango({ desde: "26-10-2026", hasta: "2026-10-26" }).ok).toBe(false);
    expect(validarRango(null).ok).toBe(false);
    expect(validarRango({ desde: 1, hasta: 2 }).ok).toBe(false);
  });
});

describe("LimitadorPorAtleta", () => {
  it("deja pasar hasta el máximo y luego dice cuánto esperar, por atleta", () => {
    const l = new LimitadorPorAtleta(2, 60_000);
    expect(l.intentar("a", 0)).toBeNull();
    expect(l.intentar("a", 1_000)).toBeNull();
    expect(l.intentar("a", 2_000)).toBe(58);
    expect(l.intentar("b", 2_000)).toBeNull();
    // Pasada la ventana de la primera, vuelve a poder.
    expect(l.intentar("a", 60_001)).toBeNull();
  });
});

describe("resultadoDeFalloIcu", () => {
  it("429 es limitado, con su espera", () => {
    expect(resultadoDeFalloIcu({ reason: "rate-limited", retryAfterSeconds: 30 }, "coach-key")).toEqual({
      resultado: "limitado",
      reintentarEnS: 30,
    });
  });
  it("con su token, 401/403 es volver a conectar", () => {
    expect(resultadoDeFalloIcu({ reason: "http-error", status: 401 }, "athlete-token").resultado).toBe("sin-icu");
    expect(resultadoDeFalloIcu({ reason: "http-error", status: 403 }, "athlete-token").resultado).toBe("sin-icu");
  });
  it("con la clave del entrenador, 403/404 es que no le ha aceptado; 401 es cosa nuestra", () => {
    expect(resultadoDeFalloIcu({ reason: "http-error", status: 403 }, "coach-key").resultado).toBe("no-aceptado");
    expect(resultadoDeFalloIcu({ reason: "http-error", status: 404 }, "coach-key").resultado).toBe("no-aceptado");
    expect(resultadoDeFalloIcu({ reason: "http-error", status: 401 }, "coach-key").resultado).toBe("error");
  });
  it("red o 5xx es error", () => {
    expect(resultadoDeFalloIcu({ reason: "http-error" }, "coach-key").resultado).toBe("error");
    expect(resultadoDeFalloIcu({ reason: "http-error", status: 502 }, "athlete-token").resultado).toBe("error");
  });
});

describe("origen", () => {
  it("solo la app del atleta, o ninguno (servidor a servidor)", () => {
    const ok = origenesDeLaAppDelAtleta("https://entrenos-atleta.vercel.app/hoy", true);
    expect(ok).toEqual(["https://entrenos-atleta.vercel.app"]);
    expect(origenPermitido(null, ok)).toBe(true);
    expect(origenPermitido("https://entrenos-atleta.vercel.app", ok)).toBe(true);
    expect(origenPermitido("https://malo.example", ok)).toBe(false);
  });
  it("localhost solo fuera de producción; una URL rota no abre nada", () => {
    expect(origenesDeLaAppDelAtleta(undefined, false)).toContain("http://localhost:3001");
    expect(origenesDeLaAppDelAtleta("no es una url", true)).toEqual([]);
  });
});
