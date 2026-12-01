/**
 * Los mapas y el viento del A4 personal (`mapas-del-a4.ts`): el viento a SU paso
 * (su oleada y su ritmo), sus bandas en el mapa del A4 y los mapas de Nexo sin ellas.
 */
import { describe, expect, it } from "vitest";

import type { CifrasDelInforme, EntradasDelInforme, HoraDelClima, InformeDeCarrera } from "../modelo";

import { COLORES_DE_POSITRON, encuadre, type BaseDelMapa, type MapaBaseDeLaCarrera } from "./base";
import { mapasDelA4, vientoDeLaPersona } from "./mapas-del-a4";
import { codificarTrazado, type LatLon } from "./trazado";

/** 5 km al norte y vuelta al sur: un ida y vuelta de 10 km. */
const IDA: LatLon[] = Array.from({ length: 51 }, (_, i) => [39 + i * 0.0009, 3]);
const BUCLE: LatLon[] = [...IDA, ...IDA.map(([la]) => [la, 3.0008] as LatLon).reverse()];
const base = (puntos: readonly LatLon[]): BaseDelMapa => ({
  ...encuadre(puntos, { ladoMinimoM: 1500 })!,
  zoom: 13,
  capas: { agua: "", verde: "", rios: "", tren: "", vias: { principal: "", secundaria: "", local: "" } },
  nombres: [],
  colores: COLORES_DE_POSITRON,
});
const EXTRA = { altimetria: { carrera: { trazado: codificarTrazado(BUCLE), vueltas: 1, distancia_km: 10, procedencia: { track_fuente: "oficial" } } } };
const MAPA_BASE: MapaBaseDeLaCarrera = { version: 1, recogido_at: "", teselas: "", mapas: { carrera: base(BUCLE) } };

/** Viento del norte a 20 km/h desde las 09:00; a las 08:00, calma (no es su hora). */
const hora = (h: string, viento_kmh: number): HoraDelClima => ({ hora: h, temp_c: 12, sensacion_c: null, humedad_pct: 70, viento_kmh, racha_kmh: null, viento_dir: 0, lluvia_mm: 0, lluvia_prob: 0 });
const HORAS = [hora("08:00", 0), hora("09:00", 20), hora("10:00", 20)];

function informe(o: { triatlon?: boolean; origen?: "prevision" | "tipico"; salida?: string } = {}): Pick<InformeDeCarrera, "entradas" | "cifras"> {
  const carrera = { clave: "x", edicion: 2026, hora_salida: "08:15", logistica: null, recorrido: { carrera: { distancia_m: 10000 } } };
  const cifras = {
    avituallamientos: [],
    clima: { origen: o.origen ?? "prevision", aire_min_c: 12, aire_max_c: 12, agua_c: null, humedad_pct: 70, viento_kmh: 20, wbgt_c: 10, consultado_at: null, fuente: null, horas: HORAS },
    plan: {
      triatlon: o.triatlon ?? false,
      salida: { hora: o.salida ?? "09:10", oficial: "08:15", oleada: { n: 3, hora: o.salida ?? "09:10" }, por: "objetivo", tiempo_s: 3600, oleadas: [] },
      ritmo: { aplica: false, tiempo_s: { rapido: 3500, lento: 3700 } },
    },
  };
  return { entradas: { carrera, respuestas: {} } as unknown as EntradasDelInforme, cifras: cifras as unknown as CifrasDelInforme };
}

describe("vientoDeLaPersona", () => {
  it("a SU paso: sale en su oleada (09:10) con su ritmo; ida de cara y vuelta a favor, con su hora", () => {
    const v = vientoDeLaPersona(EXTRA, informe())!;
    expect(v.tramos.map((t) => [t.desde_km, t.hasta_km, t.clase])).toEqual([
      [0, 5, "cara"],
      [5, 10, "favor"],
    ]);
    // Su hora a mitad de la ida: 09:10 + 15 min → 09:30 (no la del corredor de referencia de las 08:15).
    expect(v.tramos[0]!.hora).toBe("09:30");
    expect(v.resumen[0]).toMatch(/^km 0–5 con viento de cara ~20 km\/h hacia las 09:30$/);
  });

  it("sin previsión por horas, en triatlón o sin línea: ninguno", () => {
    expect(vientoDeLaPersona(EXTRA, informe({ origen: "tipico" }))).toBeNull();
    expect(vientoDeLaPersona(EXTRA, informe({ triatlon: true }))).toBeNull();
    expect(vientoDeLaPersona({}, informe())).toBeNull();
  });
});

describe("mapasDelA4", () => {
  it("el A4 lleva las bandas del viento; Nexo, el mismo mapa sin ellas", () => {
    const m = mapasDelA4({ extra: EXTRA, mapaBase: MAPA_BASE }, informe());
    expect(m.a4).toHaveLength(1);
    expect(m.a4[0]!.viento?.map((b) => b.clase)).toEqual(["cara", "favor"]);
    expect(m.a4[0]!.leyenda.viento).toEqual(["cara", "favor"]);
    expect(m.nexo[0]!.viento).toBeUndefined();
    expect(m.viento?.marcados).toHaveLength(2);
  });

  it("sin base, nada", () => {
    expect(mapasDelA4({ extra: EXTRA, mapaBase: null }, informe())).toEqual({ a4: [], nexo: [], viento: null });
  });
});
