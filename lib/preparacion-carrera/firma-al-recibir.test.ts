// @vitest-environment node
/** La firma del aviso «al recibir» (migración 52): ata el expediente y la hora; sin el secreto no se falsifica. */
import { describe, expect, it } from "vitest";

import { firmarAlRecibir, firmaValida, MARGEN_DE_LA_FIRMA_MS } from "./firma-al-recibir";

const S = "s".repeat(32);
const ID = "44444444-4444-4444-8444-444444444444";
const T = 1_796_000_000_000;

describe("firma-al-recibir", () => {
  it("la buena vale; con otro secreto, otro expediente o fuera de hora, no", () => {
    const f = firmarAlRecibir(S, ID, T);
    expect(firmaValida(S, ID, f, T)).toBe(true);
    expect(firmaValida(S, ID.toUpperCase(), f, T + 1000)).toBe(true);
    expect(firmaValida("otro".repeat(8), ID, f, T)).toBe(false);
    expect(firmaValida(S, "55555555-5555-4555-8555-555555555555", f, T)).toBe(false);
    expect(firmaValida(S, ID, f, T + MARGEN_DE_LA_FIRMA_MS + 1)).toBe(false);
    expect(firmaValida(S, ID, f, T - MARGEN_DE_LA_FIRMA_MS - 1)).toBe(false);
  });

  it("lo que no tiene forma no vale (y no lanza)", () => {
    const f = firmarAlRecibir(S, ID, T);
    for (const mala of [null, "", "abc", `${T}.zz`, `${T}.${"0".repeat(64)}`, f.replace(/.$/, (c) => (c === "0" ? "1" : "0"))]) expect(firmaValida(S, ID, mala, T)).toBe(false);
    expect(firmaValida(null, ID, f, T)).toBe(false);
    expect(firmaValida(S, "no-uuid", f, T)).toBe(false);
    expect(firmaValida(S, 7, f, T)).toBe(false);
  });

  it("nunca lleva el secreto", () => {
    expect(firmarAlRecibir(S, ID, T)).not.toContain(S);
  });
});
