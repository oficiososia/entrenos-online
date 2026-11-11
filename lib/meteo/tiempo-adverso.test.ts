import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { tiempoAdverso, UMBRALES_TIEMPO_ADVERSO, type HoraDePrevision } from "@/lib/meteo/tiempo-adverso";
import type { CondicionMeteo } from "@/lib/meteo/tipos";

const base: CondicionMeteo = {
  temperaturaC: 14,
  humedadPct: 60,
  puntoRocioC: 6,
  vientoKmh: 8,
  vientoDirGrados: 180,
  rachaKmh: 15,
  radiacionGlobalWm2: null,
  radiacionDirectaWm2: null,
  radiacionDifusaWm2: null,
  presionHpa: 1013,
  nubosidadPct: 50,
  precipitacionMm: 0,
  probPrecipitacionPct: 10,
  codigoTiempo: 2,
  capturadoEn: "2026-11-11T18:00:00Z",
  modelo: "best_match",
};
const hora = (h: number, c: Partial<CondicionMeteo> = {}): HoraDePrevision => ({
  instante: `2026-11-15T${String(h).padStart(2, "0")}:00:00Z`,
  condicion: { ...base, ...c },
});
const opc = { esCarrera: false, lat: 40.54, lon: -3.64 };

describe("tiempoAdverso", () => {
  it("un día bueno no avisa", () => {
    expect(tiempoAdverso([hora(8), hora(9)], opc)).toBeNull();
    expect(tiempoAdverso([], opc)).toBeNull();
  });

  it("lluvia: una hora no seca basta, y dice la probabilidad máxima", () => {
    const r = tiempoAdverso([hora(8, { probPrecipitacionPct: 40 }), hora(9, { probPrecipitacionPct: 60, precipitacionMm: 0.6 })], opc);
    expect(r?.motivos).toEqual(["lluvia"]);
    expect(r?.texto).toBe("lluvia 60 % (0,6 mm)");
  });

  it("29 % y 0,1 mm todavía es seca", () => {
    expect(tiempoAdverso([hora(8, { probPrecipitacionPct: 29, precipitacionMm: 0.1 })], opc)).toBeNull();
  });

  it("viento, rachas, frío y tormenta", () => {
    const r = tiempoAdverso([hora(7, { rachaKmh: 38, temperaturaC: 5, codigoTiempo: 95 })], opc);
    expect(r?.motivos).toEqual(["tormenta", "viento", "frio"]);
    expect(r?.texto).toBe("tormenta · rachas de 38 km/h · 5 °C");
  });

  it("calor solo en carrera", () => {
    const calor = hora(14, { temperaturaC: 33, humedadPct: 60, radiacionGlobalWm2: 800, radiacionDirectaWm2: 650, radiacionDifusaWm2: 150 });
    expect(tiempoAdverso([calor], opc)).toBeNull();
    expect(tiempoAdverso([calor], { ...opc, esCarrera: true })?.motivos).toContain("calor");
  });
});

/** Los umbrales valen lo mismo que en Nexo (si su repo está al lado). */
const NEXO = path.resolve(__dirname, "../../../entrenos-atleta/lib/meteo");
describe.skipIf(!existsSync(NEXO))("paridad con Nexo", () => {
  const leer = (f: string) => readFileSync(path.join(NEXO, f), "utf8");
  it("lluvia (REGLA_SECO_POR_DEFECTO)", () => {
    const s = leer("ventanas-secas.ts");
    expect(s).toMatch(new RegExp(`probMaxPct:\\s*${UMBRALES_TIEMPO_ADVERSO.lluviaProbPct},`));
    expect(s).toMatch(new RegExp(`lluviaMaxMm:\\s*${UMBRALES_TIEMPO_ADVERSO.lluviaMm},`));
  });
  it("viento (VIENTO_RELEVANTE)", () => {
    expect(leer("tiempo-de-la-sesion.ts")).toContain(
      `VIENTO_RELEVANTE = { kmh: ${UMBRALES_TIEMPO_ADVERSO.vientoKmh}, rachaKmh: ${UMBRALES_TIEMPO_ADVERSO.rachaKmh} }`,
    );
  });
  it("frío (MEJOR_HORA.umbralFrioC) y calor (wbgtOptimoMax)", () => {
    expect(leer("mejor-hora.ts")).toMatch(new RegExp(`umbralFrioC:\\s*${UMBRALES_TIEMPO_ADVERSO.frioC},`));
    expect(leer("ajuste-ritmo.ts")).toMatch(new RegExp(`wbgtOptimoMax:\\s*${UMBRALES_TIEMPO_ADVERSO.wbgtCalorC},`));
  });
});
