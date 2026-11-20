import { describe, it, expect } from "vitest";
import { marcaFecha, sinFechaDelCenso } from "./censo-fecha";

const doc = (hoy: string, cuerpo = "mod A · 3 exports") =>
  [
    `> Documento generado. Última pasada: ${marcaFecha(hoy)}.`,
    `> Todo es cierto ${marcaFecha(hoy, true)} y puede dejar de serlo.`,
    cuerpo,
  ].join("\n");

describe("sinFechaDelCenso", () => {
  it("el mismo contenido con otra fecha NO está desfasado", () => {
    expect(sinFechaDelCenso(doc("2026-11-19"))).toBe(sinFechaDelCenso(doc("2026-11-20")));
  });

  it("una diferencia real de contenido SÍ lo está", () => {
    expect(sinFechaDelCenso(doc("2026-11-20", "mod A · 4 exports"))).not.toBe(
      sinFechaDelCenso(doc("2026-11-20", "mod A · 3 exports")),
    );
  });

  it("cubre las dos marcas (la segunda es la que se escapaba)", () => {
    const n = sinFechaDelCenso(doc("2026-11-20")).match(/<fecha>/g)?.length;
    expect(n).toBe(2);
  });

  it("no toca otras fechas del cuerpo", () => {
    const a = sinFechaDelCenso(doc("2026-11-20", "veredicto de 2026-01-01"));
    const b = sinFechaDelCenso(doc("2026-11-20", "veredicto de 2026-01-02"));
    expect(a).not.toBe(b);
  });
});
