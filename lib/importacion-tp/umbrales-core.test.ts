/**
 * Los umbrales de lo importado: la llave (importación y atleta del entrenador),
 * que llama a la MISMA función que el botón de la ficha, y el fail-soft.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "./bd-falsa";

const COACH = "coach-1";
const ATLETA = "11111111-1111-4111-8111-111111111111";
const IMP = "22222222-2222-4222-8222-222222222222";

const { calcular } = vi.hoisted(() => ({ calcular: vi.fn() }));
vi.mock("@/lib/athletes/umbrales-por-temporada-queries", () => ({ calcularUmbralesPorTemporada: calcular }));

const { calcularUmbralesDelImportado } = await import("./umbrales-core");

const bd = (extra: { deshecha_at?: string | null; coach?: string } = {}) =>
  new BdFalsa({
    athletes: [{ id: ATLETA, coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: null }],
    tp_importaciones: [{ id: IMP, coach_id: extra.coach ?? COACH, deshecha_at: extra.deshecha_at ?? null }],
  });

beforeEach(() => {
  calcular.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("calcularUmbralesDelImportado", () => {
  it("llama a la función del botón con el atleta y devuelve sus temporadas y el TSS", async () => {
    const tss = { estado: "recalculado", actualizadas: 5, sinBase: 0, bloqueadas: 0 } as const;
    calcular.mockResolvedValue({ ok: true, temporadas: 2, tss });
    const supabase = bd().cliente();
    const r = await calcularUmbralesDelImportado(supabase as never, COACH, IMP, ATLETA);
    expect(r).toEqual({ ok: true, temporadas: 2, tss });
    expect(calcular).toHaveBeenCalledWith(supabase, ATLETA, COACH);
  });

  it("si el cálculo dice que no puede, lo devuelve tal cual (fail-soft: no lanza)", async () => {
    calcular.mockResolvedValue({ ok: false, error: "No hay actividades de las que sacar umbrales." });
    const r = await calcularUmbralesDelImportado(bd().cliente() as never, COACH, IMP, ATLETA);
    expect(r).toEqual({ ok: false, error: "No hay actividades de las que sacar umbrales." });
  });

  it("si el cálculo lanza una excepción, no se propaga ni se traga: sale como error dicho", async () => {
    calcular.mockRejectedValue(new Error("statement timeout"));
    const r = await calcularUmbralesDelImportado(bd().cliente() as never, COACH, IMP, ATLETA);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });

  it("una importación de otro entrenador o ya deshecha: no se calcula nada", async () => {
    const ajena = await calcularUmbralesDelImportado(bd({ coach: "otro" }).cliente() as never, COACH, IMP, ATLETA);
    expect(ajena.ok).toBe(false);
    const deshecha = await calcularUmbralesDelImportado(bd({ deshecha_at: "2026-10-01" }).cliente() as never, COACH, IMP, ATLETA);
    expect(deshecha.ok).toBe(false);
    expect(calcular).not.toHaveBeenCalled();
  });
});
