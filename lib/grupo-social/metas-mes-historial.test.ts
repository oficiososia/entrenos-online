/**
 * La hoja de detalle de una meta (fase 2): los últimos meses con la MISMA
 * escala, el mes en curso de la tarjeta, la estrella del récord, «Tu parte» y
 * los meses sin metas del grupo. Idéntico en entrenos-online y en Nexo.
 */
import { describe, expect, it } from "vitest";

import { filasDeHistorial, historialDeMeta, type FilaDeHistorial, type FilaMetaMes } from "@/lib/grupo-social/metas-mes";

const fila = (x: Partial<FilaDeHistorial>): FilaDeHistorial => ({
  mes: "2026-10",
  clave: "natacion",
  unidad: "km",
  modo: "auto",
  hecho: 40,
  objetivo: 50,
  record: 60,
  alcanzada: false,
  record_batido: false,
  mi_parte: 6.4,
  participantes: 6,
  abierta: true,
  ...x,
});

describe("historialDeMeta", () => {
  it("seis meses, del actual hacia atrás; el actual sale de la tarjeta y la escala es común", () => {
    const actual: FilaMetaMes = { ...fila({ mes: "2026-11", hecho: 100, objetivo: 80, alcanzada: true, record_batido: true }) };
    const h = historialDeMeta([fila({}), fila({ mes: "2026-11", hecho: 1 })], actual, "natacion", "2026-11-09");
    expect(h.map((m) => m.mes)).toEqual(["2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06"]);
    expect(h[0]).toMatchObject({ actual: true, tipo: "barra", relleno: 100, alcanzada: true, recordBatido: true, hecho: "100 km" });
    expect(h[1]).toMatchObject({ tipo: "barra", relleno: 40, marcaMeta: 50, miParte: "6,4 km" });
    expect(h[2]).toMatchObject({ tipo: "sin_meta", miParte: null, hecho: null });
  });

  it("un mes sin metas abiertas enseña solo «Tu parte»; uno en «sin meta», tampoco tiene barra", () => {
    const h = historialDeMeta(
      [fila({ abierta: false, hecho: null, objetivo: null, mi_parte: 3 }), fila({ mes: "2026-09", modo: "sin_meta" })],
      null,
      "natacion",
      "2026-11-09",
    );
    expect(h[1]).toMatchObject({ tipo: "sin_meta", miParte: "3 km", alcanzada: false });
    expect(h[2]).toMatchObject({ tipo: "sin_meta" });
  });

  it("grupo pequeño: sin cifras, solo si se llegó", () => {
    const h = historialDeMeta([fila({ hecho: null, objetivo: null, record: null, alcanzada: true })], null, "natacion", "2026-11-09");
    expect(h[1]).toMatchObject({ tipo: "sin_cifras", alcanzada: true, relleno: 100 });
  });

  it("filasDeHistorial valida y conserva «abierta»", () => {
    const r = filasDeHistorial([
      { mes: "2026-10-01", clave: "carrera", hecho: "12.5", objetivo: "20", alcanzada: false, abierta: true },
      { mes: "2026-10-01", clave: "remo" },
      null,
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ mes: "2026-10", clave: "carrera", hecho: 12.5, unidad: "km", abierta: true });
  });
});
