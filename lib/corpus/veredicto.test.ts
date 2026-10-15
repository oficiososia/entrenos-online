import { beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { cambiosDeVeredicto, ponerVeredicto } from "@/lib/corpus/veredicto";

const AHORA = new Date("2026-10-15T10:00:00.000Z");
const TEMPORADA = "33333333-3333-4333-8333-333333333333";
const COACH = "99999999-9999-4999-8999-999999999999";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("cambiosDeVeredicto (las reglas, que son las CHECK de la migración)", () => {
  it("confirmar: fechado, y el texto es opcional", () => {
    expect(cambiosDeVeredicto("confirmar", "  ", "generado", AHORA)).toEqual({
      ok: true,
      cambios: { veredicto: "confirmado", veredicto_texto: null, veredicto_at: AHORA.toISOString() },
    });
    expect(cambiosDeVeredicto("confirmar", " sí, esto hice ", "generado", AHORA)).toMatchObject({
      cambios: { veredicto_texto: "sí, esto hice" },
    });
  });

  it("corregir exige texto (la corrección ES lo que se guarda)", () => {
    expect(cambiosDeVeredicto("corregir", "   ", "generado", AHORA)).toMatchObject({ ok: false });
    expect(cambiosDeVeredicto("corregir", "El bloque 2 era base", "generado", AHORA)).toEqual({
      ok: true,
      cambios: { veredicto: "corregido", veredicto_texto: "El bloque 2 era base", veredicto_at: AHORA.toISOString() },
    });
  });

  it("volver a pendiente quita texto y fecha", () => {
    expect(cambiosDeVeredicto("pendiente", "lo que fuera", "generado", AHORA)).toEqual({
      ok: true,
      cambios: { veredicto: "pendiente", veredicto_texto: null, veredicto_at: null },
    });
  });

  it("solo sobre un resumen generado, y con un tope de texto", () => {
    expect(cambiosDeVeredicto("confirmar", null, "pendiente", AHORA)).toMatchObject({ ok: false });
    expect(cambiosDeVeredicto("confirmar", null, "error", AHORA)).toMatchObject({ ok: false });
    expect(cambiosDeVeredicto("corregir", "x".repeat(2_001), "generado", AHORA)).toMatchObject({ ok: false });
  });
});

describe("ponerVeredicto (con la base)", () => {
  const fila = (estado: string) => ({
    id: TEMPORADA,
    perfil_id: "p",
    desde: "2024-07-01",
    hasta: "2025-06-30",
    perfil_entonces: {},
    estado,
    resumen: estado === "generado" ? { version: 1 } : null,
    modelo: estado === "generado" ? "openai/gpt-5" : null,
    coste_usd: null,
    error_mensaje: null,
    generado_at: estado === "generado" ? "2026-10-14T10:00:00.000Z" : null,
    veredicto: "pendiente",
    veredicto_texto: null,
    veredicto_at: null,
  });

  it("escribe el veredicto sobre un resumen generado", async () => {
    const bd = new BdFalsa({ corpus_temporadas: [fila("generado")] });

    const r = await ponerVeredicto(
      bd.cliente(),
      { temporadaId: TEMPORADA, coachId: COACH, accion: "corregir", texto: "Era base" },
      AHORA,
    );

    expect(r).toEqual({ ok: true });
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({
      veredicto: "corregido",
      veredicto_texto: "Era base",
      veredicto_at: AHORA.toISOString(),
    });
  });

  it("sin resumen no escribe nada", async () => {
    const bd = new BdFalsa({ corpus_temporadas: [fila("pendiente")] });

    const r = await ponerVeredicto(bd.cliente(), { temporadaId: TEMPORADA, coachId: COACH, accion: "confirmar", texto: null });

    expect(r.ok).toBe(false);
    expect(bd.hechas("update", "corpus_temporadas")).toHaveLength(0);
  });

  it("una temporada ajena (RLS) es «no existe»; una tabla que no se puede leer, un error", async () => {
    const vacia = new BdFalsa({ corpus_temporadas: [] });
    expect(
      await ponerVeredicto(vacia.cliente(), { temporadaId: TEMPORADA, coachId: COACH, accion: "confirmar", texto: null }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/no encuentro/i) });

    const sin = new BdFalsa();
    sin.ausentes.add("corpus_temporadas");
    expect(
      await ponerVeredicto(sin.cliente(), { temporadaId: TEMPORADA, coachId: COACH, accion: "confirmar", texto: null }),
    ).toMatchObject({ ok: false, error: expect.not.stringMatching(/no encuentro/i) });
  });

  it("un fallo al guardar se traduce, no se traga", async () => {
    const bd = new BdFalsa({ corpus_temporadas: [fila("generado")] });
    bd.fallar("corpus_temporadas", "update", { code: "23514", message: "violates check constraint" });

    const r = await ponerVeredicto(bd.cliente(), { temporadaId: TEMPORADA, coachId: COACH, accion: "confirmar", texto: null });

    expect(r.ok).toBe(false);
  });
});
