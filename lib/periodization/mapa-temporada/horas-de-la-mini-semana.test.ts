import { describe, expect, it } from "vitest";

import type { SesionTipo } from "../mini-semana";
import { repartoDeLaSemana } from "../reparto-de-la-semana";
import type { BorradorDelMapa } from "./borrador";
import { horasFrenteAlMapa } from "./horas-de-la-mini-semana";
import type { MapaTemporada, SemanaMapa } from "./tipos";

const ses = (over: Partial<SesionTipo>): SesionTipo => ({
  id: "x", dia: 1, orden: 0, disciplina: "carrera", tipo: "series", zonas: ["Z4"], caracter: null, duracionS: 3600, nota: null, ...over,
});

function mapa(horas: number): MapaTemporada {
  const semana = {
    inicio: "2026-10-05", bloque: 0, horas: { natacion: 0, ciclismo: 0, carrera: horas }, horas_total: horas,
    tipos_de_semana: { carrera: "CARGA" },
  } as unknown as SemanaMapa;
  return { semanas: [semana] } as unknown as MapaTemporada;
}
const borrador = { inicio: "2026-10-05", bloques: [{ id: "b1", clave: "b1", semanas: 1, fase_sugerida: "BASE", factor_descarga: null }] } as unknown as BorradorDelMapa;

describe("horasFrenteAlMapa", () => {
  it("una mini semana que se pasa del mapa da el exceso, igual que repartoDeLaSemana", () => {
    // 3 series fijas de 1 h en un mapa de 2 h: no se recortan, se pasa 1 h.
    const sesiones = [ses({ id: "a", dia: 1 }), ses({ id: "b", dia: 3 }), ses({ id: "c", dia: 5 })];
    const r = horasFrenteAlMapa(mapa(2), borrador, (id) => (id === "b1" ? sesiones : null));
    const directo = repartoDeLaSemana({ sesiones, semana: mapa(2).semanas[0]!, fase: "base", descarga: false, loadWeeksInBlock: 1, ajusteDeDescarga: null })!;
    expect(directo.excesoS).toBeGreaterThan(0);
    expect(r.get("2026-10-05")).toEqual({ excesoS: directo.excesoS, holguraS: directo.holguraS });
  });
  it("un bloque sin mini semana propia no sale", () => {
    expect(horasFrenteAlMapa(mapa(2), borrador, () => null).size).toBe(0);
  });
  it("la celda usa la distancia de la carrera objetivo del mapa (la misma cuenta que «Poner la semana»)", () => {
    const sesiones = [ses({ id: "l", tipo: "larga", disciplina: "ciclismo", duracionS: null }), ses({ id: "s", tipo: "suave", disciplina: "ciclismo", duracionS: null, dia: 3 })];
    const m = (distancia: "olympic" | "ironman"): MapaTemporada => {
      const base = mapa(8);
      return { ...base, distancia_referencia: distancia, semanas: [{ ...base.semanas[0]!, horas: { natacion: 0, ciclismo: 8, carrera: 0 } }] } as MapaTemporada;
    };
    // Un presupuesto fijo y justo: la distancia cambia la larga y con ella el reparto de lo que queda.
    const frente = (d: "olympic" | "ironman") => horasFrenteAlMapa(m(d), borrador, () => sesiones).get("2026-10-05");
    const directo = (d: "olympic" | "ironman") =>
      repartoDeLaSemana({ sesiones, semana: m(d).semanas[0]!, distancia: d, fase: "base", descarga: false, loadWeeksInBlock: 1, ajusteDeDescarga: null })!;
    expect(directo("ironman").sesiones.find((s) => s.id === "l")!.duracionS).toBeGreaterThan(directo("olympic").sesiones.find((s) => s.id === "l")!.duracionS);
    for (const d of ["olympic", "ironman"] as const) {
      const r = directo(d);
      const esperado = r.excesoS > 0 || r.holguraS > 0 ? { excesoS: r.excesoS, holguraS: r.holguraS } : undefined;
      expect(frente(d)).toEqual(esperado);
    }
  });
});
