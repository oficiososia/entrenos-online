/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/carga-con-mi-peso.test.ts`
 * es su ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * LA CUENTA CON SU PESO (docs/legal/preparar-carrera/VALIDACION-PESO.md §4 y
 * §8.1; VALIDACION-PLAN-COMIDAS C8): solo R3 y R4, la banda por kilo de su
 * nivel por el peso, comida a comida y con los topes de cada comida; fuera de
 * 35–150 kg, nada. Y lo que pintan con ella la calculadora de Nexo y la tabla
 * general por kilos del A4 (`informe.ts`): nunca a un menor ni a quien no
 * consta mayor de edad.
 */
import { describe, expect, it } from "vitest";

import { cargaConMiPeso, cargaDeHidratos, comidaPrevia } from "./carga-de-hidratos";
import {
  bandasDeLaCalculadora,
  constaQueEsAdulto,
  filasConMiPeso,
  filasSinTuPeso,
  PESOS_DE_EJEMPLO,
  PESOS_SIN_TU_PESO,
  seccionDeLaCarga,
  tablaGeneralPorKilos,
  TEXTOS_DE_LA_CALCULADORA,
  textoDeLaReglaPorKilo,
} from "./informe";
import { cafeina, PARAMETROS_POR_DEFECTO, parametrosCon, type EntradaDeLasReglas } from "./reglas";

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
const plan = (adulto: boolean | null, duracion_min = 200, Q = P) => {
  const e = entrada(adulto);
  const comida_previa = comidaPrevia(duracion_min, e, Q);
  return { carga: cargaDeHidratos(duracion_min, e, Q, comida_previa), comida_previa, cafeina: cafeina(e, Q) };
};

describe("cargaConMiPeso", () => {
  it("70 kg, parte baja (8–9 g/kg): cada comida su parte a 10 g; el desayuno del día D por su tramo (2–2,5 g/kg) a 5 g", () => {
    const c = cargaConMiPeso(70, bandasDeLaCalculadora(plan(true))!)!;
    expect(c.dia).toEqual({ min: 560, max: 630 });
    expect(c.filas.map((f) => `${f.dia} ${f.comida} ${f.g.min}–${f.g.max}`)).toEqual([
      "-2 media_manana 60–60",
      "-2 comida 170–190",
      "-2 merienda 80–90",
      "-2 cena 140–160",
      "-1 desayuno 110–130",
      "-1 media_manana 60–60",
      "-1 comida 170–190",
      "-1 merienda 80–90",
      "-1 cena 140–160",
    ]);
    expect(c.desayuno!.g).toEqual({ min: 140, max: 175 });
    expect(c.recortado).toBe(false);
  });

  it("recorta a los topes de cada comida (250 g las principales, 100 g entre horas)", () => {
    const c = cargaConMiPeso(150, bandasDeLaCalculadora(plan(true))!)!;
    expect(c.recortado).toBe(true);
    for (const f of c.filas) expect(f.g.max).toBeLessThanOrEqual(["comida", "cena", "desayuno"].includes(f.comida) ? 250 : 100);
  });

  it("solo entre 35 y 150 kg; lo demás, sin cifra", () => {
    const b = bandasDeLaCalculadora(plan(true))!;
    for (const peso of [34.9, 150.1, 0, -70, Number.NaN, Number.POSITIVE_INFINITY]) expect(cargaConMiPeso(peso, b)).toBeNull();
    expect(cargaConMiPeso(35, b)).not.toBeNull();
    expect(cargaConMiPeso(150, b)).not.toBeNull();
    expect(cargaConMiPeso("70" as unknown as number, b)).toBeNull();
  });

  it("usa la banda de su nivel aprobada por el entrenador, no la de siempre", () => {
    const Q = parametrosCon({ R3: { nivel_gkg: { base: { min: 10, max: 12 }, alto: { min: 10, max: 12 } } } });
    expect(cargaConMiPeso(60, bandasDeLaCalculadora(plan(true, 200, Q))!)!.dia).toEqual({ min: 600, max: 720 });
  });

  it("solo R3 y R4: ni sodio, ni bebida, ni cafeína por kilo", () => {
    expect(Object.keys(cargaConMiPeso(70, bandasDeLaCalculadora(plan(true))!)!).sort()).toEqual(["desayuno", "dia", "filas", "recortado"]);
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

  it("la calculadora recibe la regla por kilo de su nivel y sus comidas, sin gramos ni peso", () => {
    const b = bandasDeLaCalculadora(plan(true))!;
    expect(b.carga!.gkg).toEqual({ min: 8, max: 9 });
    expect(b.carga!.filas[0]).toEqual({ dia: -2, comida: "media_manana", hora: "11:00", pct: 10, tope_g: 100 });
    expect(b.desayuno).toEqual({ gkg: { min: 2, max: 2.5 }, tope_g: null, liquido: false, nombre: "desayuno", desde: "05:30" });
    // Sin carga (prueba corta pero de más de una hora), solo el desayuno.
    expect(bandasDeLaCalculadora(plan(true, 80))!.carga).toBeNull();
    // Una hora o menos: sin cifra, sin calculadora.
    expect(bandasDeLaCalculadora(plan(true, 55))).toBeNull();
  });

  it("una versión de antes de pc-reglas-1.4 no lleva calculadora", () => {
    const viejo = plan(true);
    expect(bandasDeLaCalculadora({ ...viejo, carga: { ...viejo.carga, nivel: undefined } })).toBeNull();
  });

  it("las filas con un peso: la tabla entera para pintar, con el desayuno al final", () => {
    const b = bandasDeLaCalculadora(plan(true))!;
    const f = filasConMiPeso(70, b, "2027-02-21")!;
    expect(f.dia).toBe("560–630 g");
    expect(f.filas.at(-1)).toMatchObject({ dia: "Domingo (D-0)", hora: "05:30", comida: "Desayuno", g: "140–175 g" });
    expect(f.filas[0]).toMatchObject({ dia: "Viernes (D-2)", hora: "11:00", comida: "Media mañana", g: "60 g" });
    expect(f.filas.every((x) => x.ejemplos.length === 2)).toBe(true);
    expect(filasConMiPeso(20, b)).toBeNull();
    expect(textoDeLaReglaPorKilo(b)).toBe(
      "Regla general por kilo de tu entrenador: carga, 8–9 g por kilo y día (Jones 2026 (> 8); Thomas 2016, ACSM (10–12); el 8–10 de la posición de la ISSN sobre el momento de comer); desayuno del día de la carrera, 2–2,5 g por kilo (AND/DC/ACSM 2016; DGE 2020).",
    );
  });

  it("la tabla general: 50 · 60 · 70 · 80 · 90 kg, un día de carga y el desayuno, sin kcal ni peso objetivo", () => {
    const t = tablaGeneralPorKilos(plan(true));
    expect(t.map((f) => f.peso_kg)).toEqual([...PESOS_DE_EJEMPLO]);
    expect(t.find((f) => f.peso_kg === 70)).toEqual({ peso_kg: 70, dia: "560–630 g", previa: "140–175 g" });
    expect(JSON.stringify(t)).not.toMatch(/kcal|calor|objetivo|adelgaz|perder/i);
    // Sin carga, solo el desayuno.
    expect(tablaGeneralPorKilos(plan(true, 80)).every((f) => f.dia === null && f.previa !== null)).toBe(true);
  });
});

describe("la tabla sin su peso (la calculadora de Nexo, 6-dic)", () => {
  const conDuracion = (adulto: boolean | null, min = 200) => ({ ...plan(adulto, min), duracion: { min, max: min }, salida: null }) as unknown as Parameters<typeof filasSinTuPeso>[0];

  it("la franja de la marca es la del motor: R3.g_dia_por_nivel y R4.g_por_margen dicen «para 50–75 kg»", () => {
    const franja = `${PESOS_SIN_TU_PESO.min}–${PESOS_SIN_TU_PESO.max} kg`;
    expect(P.R3.g_dia_por_nivel.fuente).toContain(franja);
    expect(P.R4.g_por_margen.fuente).toContain(franja);
    expect(TEXTOS_DE_LA_CALCULADORA.sin_peso).toBe(`Para ${franja}`);
  });

  it("son las filas de la versión aprobada y los gramos de un día de carga", () => {
    const p = conDuracion(true);
    const s = filasSinTuPeso(p, "2027-02-21");
    expect(s.filas).toEqual(seccionDeLaCarga(p, "2027-02-21")!.filas);
    expect(s.filas.at(-1)!.comida).toBe("Desayuno");
    expect(s.dia).toBe("420–550 g");
  });

  it("sin carga (prueba corta), la fila del desayuno del día D y sin total del día", () => {
    const p = conDuracion(true, 80);
    const s = filasSinTuPeso(p, "2027-02-21");
    expect(s.dia).toBeNull();
    expect(s.filas).toHaveLength(p.comida_previa.g ? 1 : 0);
  });

  it("con la calculadora, la línea del desayuno no repite sus gramos (están en la tabla)", () => {
    const p = conDuracion(true);
    const con = seccionDeLaCarga(p, "2027-02-21", { conCalculadora: true })!.desayuno[0]!;
    const sin = seccionDeLaCarga(p, "2027-02-21")!.desayuno[0]!;
    expect(sin).toMatch(/de hidratos/);
    expect(con).not.toMatch(/\d\s?g/);
    expect(con).toMatch(/con poca grasa y poca fibra\.$/);
  });
});
