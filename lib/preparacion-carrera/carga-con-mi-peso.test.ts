/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/carga-con-mi-peso.test.ts`
 * es su ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * LA CUENTA CON SU PESO (docs/legal/preparar-carrera/VALIDACION-PESO.md §4 y
 * §8.1): solo R3 y R4, la banda por kilo del entrenador por el peso, con los
 * topes de siempre, a 10 g; fuera de 35–150 kg, nada. Y lo que pintan con ella
 * la calculadora de Nexo y la tabla general por kilos del A4 (`informe.ts`):
 * nunca a un menor ni a quien no consta mayor de edad.
 */
import { describe, expect, it } from "vitest";

import {
  bandasDeLaCalculadora,
  constaQueEsAdulto,
  filasConMiPeso,
  PESOS_DE_EJEMPLO,
  tablaGeneralPorKilos,
  textoDeLaReglaPorKilo,
} from "./informe";
import {
  cafeina,
  cargaConMiPeso,
  cargaDeHidratos,
  comidaPrevia,
  PARAMETROS_POR_DEFECTO,
  parametrosCon,
  REGLAS_VERSION,
  type EntradaDeLasReglas,
} from "./reglas";

const P = PARAMETROS_POR_DEFECTO;

const entrada = (adulto: boolean | null): EntradaDeLasReglas => ({
  distancia: "marathon",
  deporte: "run",
  fecha: "2027-02-21",
  hora_salida: "08:30",
  metros: { natacion: null, bici: null, carrera: null },
  puntos: [],
  respuestas: {},
  clima: null,
  adulto,
  hoy: "2026-12-01",
});

/** Lo que lee la calculadora de una versión: la carga, la comida previa y la cafeína (de ahí, si consta adulto). */
const plan = (adulto: boolean | null, duracion_min = 200) => ({
  carga: cargaDeHidratos(duracion_min, P),
  comida_previa: comidaPrevia(entrada(adulto), P),
  cafeina: cafeina(entrada(adulto), P),
});

describe("cargaConMiPeso", () => {
  it("70 kg: la banda por kilo por el peso, a 10 g; la comida, el día sin los tentempiés entre 3", () => {
    expect(cargaConMiPeso(70, P)).toEqual({
      r3: { min: 560, max: 700 },
      // (560 − 2 × 25) / 3 = 170; (700 − 3 × 50) / 3 ≈ 183 → 180.
      r3_por_comida: { min: 170, max: 180 },
      // 1–4 g/kg = 70–280 g, recortado al tope de la comida previa (250 g).
      r4: { min: 70, max: 250 },
      recortado: { r3: false, r4: true },
    });
  });

  it("recorta a los topes que ya existen: 250 g por comida (R3) y 250 g la comida previa (R4)", () => {
    const c = cargaConMiPeso(100, P)!;
    expect(c.r3).toEqual({ min: 800, max: 900 }); // 3 × 250 + 3 × 50
    expect(c.r3_por_comida).toEqual({ min: 250, max: 250 });
    expect(c.recortado.r3).toBe(true);
    const tope = cargaConMiPeso(150, P)!;
    expect(tope.r3_por_comida.max).toBeLessThanOrEqual(P.R3.g_por_comida.rango_editable!.max);
    expect(tope.r4.max).toBeLessThanOrEqual(P.R4.g.rango_editable!.max);
    // Por abajo, la comida nunca baja de 60 g ni la previa de 30 g.
    const bajo = cargaConMiPeso(35, P)!;
    expect(bajo.r3_por_comida.min).toBeGreaterThanOrEqual(P.R3.g_por_comida.rango_editable!.min);
    expect(bajo.r4.min).toBeGreaterThanOrEqual(P.R4.g.rango_editable!.min);
    expect(bajo.r3_por_comida.min).toBeLessThanOrEqual(bajo.r3_por_comida.max);
  });

  it("solo entre 35 y 150 kg; lo demás, sin cifra", () => {
    for (const peso of [34.9, 150.1, 0, -70, Number.NaN, Number.POSITIVE_INFINITY]) expect(cargaConMiPeso(peso, P)).toBeNull();
    expect(cargaConMiPeso(35, P)).not.toBeNull();
    expect(cargaConMiPeso(150, P)).not.toBeNull();
    expect(cargaConMiPeso("70" as unknown as number, P)).toBeNull();
  });

  it("usa las bandas del entrenador, no las de siempre", () => {
    const Q = parametrosCon({ R3: { banda_gkg_dia: { min: 10, max: 12 } }, R4: { banda_gkg: { min: 1, max: 2 } } });
    expect(cargaConMiPeso(60, Q)).toMatchObject({ r3: { min: 600, max: 720 }, r4: { min: 60, max: 120 } });
  });

  it("solo R3 y R4: ni sodio, ni bebida, ni cafeína por kilo; y no cambia la versión de las reglas", () => {
    expect(Object.keys(cargaConMiPeso(70, P)!).sort()).toEqual(["r3", "r3_por_comida", "r4", "recortado"]);
    expect(REGLAS_VERSION).toBe("pc-reglas-1.3");
  });
});

describe("la calculadora y la tabla por kilos (informe.ts)", () => {
  it("solo si consta que es adulto: un menor o quien no consta, nada", () => {
    expect(constaQueEsAdulto(plan(true))).toBe(true);
    expect(constaQueEsAdulto(plan(false))).toBe(false);
    expect(constaQueEsAdulto(plan(null))).toBe(false);
    expect(bandasDeLaCalculadora(plan(false))).toBeNull();
    expect(bandasDeLaCalculadora(plan(null))).toBeNull();
    expect(tablaGeneralPorKilos(plan(false))).toEqual([]);
    expect(tablaGeneralPorKilos(plan(null))).toEqual([]);
  });

  it("la calculadora recibe solo las bandas aprobadas y cuándo es la comida previa", () => {
    expect(bandasDeLaCalculadora(plan(true))).toEqual({
      r3: { gkg_dia: { min: 8, max: 10 }, horas: { min: 36, max: 48 }, tentempies: { min: 2, max: 3 }, g_por_tentempie: { min: 25, max: 50 } },
      r4: { gkg: { min: 1, max: 4 }, cuando: "05:30–06:30" },
    });
    // Sin carga (prueba corta), solo la comida previa.
    expect(bandasDeLaCalculadora(plan(true, 60))!.r3).toBeNull();
  });

  it("una versión de antes de pc-reglas-1.2 (sin gramos) no lleva calculadora", () => {
    const viejo = plan(true);
    expect(bandasDeLaCalculadora({ ...viejo, comida_previa: { ...viejo.comida_previa, g: undefined } })).toBeNull();
  });

  it("las filas con un peso: el día, cada comida con sus tentempiés y la comida previa, en palabras", () => {
    const b = bandasDeLaCalculadora(plan(true))!;
    expect(filasConMiPeso(70, b)).toEqual({
      filas: [
        { que: "Carga · cada día de las 36–48 h previas", valor: "560–700 g de hidratos" },
        { que: "Carga · en cada comida", valor: "170–180 g, y 2–3 tentempiés de 25–50 g entre horas" },
        { que: "Comida previa · 05:30–06:30", valor: "70–250 g de hidratos" },
      ],
      recortado: true,
    });
    expect(filasConMiPeso(20, b)).toBeNull();
    expect(textoDeLaReglaPorKilo(b)).toBe("Regla general por kilo de tu entrenador: carga, 8–10 g por kilo y día (DGE 2020; Jones 2026); comida previa, 1–4 g por kilo (DGE 2020).");
  });

  it("la tabla general: 50 · 60 · 70 · 80 · 90 kg, sin kcal ni peso objetivo", () => {
    const t = tablaGeneralPorKilos(plan(true));
    expect(t.map((f) => f.peso_kg)).toEqual([...PESOS_DE_EJEMPLO]);
    expect(t.find((f) => f.peso_kg === 70)).toEqual({ peso_kg: 70, dia: "560–700 g", comida: "170–180 g", previa: "70–250 g" });
    expect(JSON.stringify(t)).not.toMatch(/kcal|calor|objetivo|adelgaz|perder/i);
    // Sin carga, solo la comida previa.
    expect(tablaGeneralPorKilos(plan(true, 60)).every((f) => f.dia === null && f.comida === null)).toBe(true);
  });
});
