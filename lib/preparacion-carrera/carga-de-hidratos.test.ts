// ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/carga-de-hidratos.test.ts` es su ESPEJO idéntico (`npm run espejo:check` del atleta).
import { describe, expect, it } from "vitest";

import { cargaConMiPeso, cargaDeHidratos, comidaPrevia, ejemplosDeHidratos, hidratosDe, nivelDeCarga, racionConSuPeso, type ComidaPrevia } from "./carga-de-hidratos";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { bandasDeLaCalculadora, seccionDeLaCarga, seccionDespuesDeMeta, tablaGeneralPorKilos, TEXTOS_DE_LA_CARGA } from "./informe";
import { planDelInforme } from "./plan";
import RACIONES from "./raciones-de-hidratos.json";
import { despuesDeMeta, nombreDeLaRacion, PARAMETROS_POR_DEFECTO as P, parametrosCon, REGLAS_VERSION, type EntradaDeLasReglas, type RacionDeHidratos } from "./reglas";
import type { RespuestasDelFormulario } from "./modelo";

function entrada(cambios: Partial<EntradaDeLasReglas> = {}): EntradaDeLasReglas {
  return {
    distancia: "marathon",
    deporte: "run",
    fecha: "2027-03-14",
    hora_salida: "08:30",
    metros: { natacion: null, bici: null, carrera: null },
    puntos: [],
    respuestas: {},
    clima: null,
    adulto: true,
    hoy: "2027-01-10",
    ...cambios,
  };
}

/** La previa y la carga como las arma `planDelInforme` (R4 primero: la carga acaba 2 h antes). */
function carga(T: number, cambios: Partial<EntradaDeLasReglas>) {
  const e = entrada(cambios);
  const previa = comidaPrevia(T, e, P, nivelDeCarga(e.respuestas, P).nivel);
  return { previa, carga: cargaDeHidratos(T, e, P, previa) };
}

const filas = (c: ReturnType<typeof cargaDeHidratos>) => (c.comidas ?? []).map((f) => `${f.dia} ${f.hora} ${f.comida} ${f.g.min}–${f.g.max}`);
const r = (x: RespuestasDelFormulario) => x;

describe("los tres casos resueltos (carga-de-hidratos-decisiones.md §5.2, con el desayuno nunca antes de las 04:00)", () => {
  it("medio maratón, 1 h 50, salida 09:00, primera vez: 36 h desde la cena del D-2; desayuno 06:00, 100–125 g", () => {
    const { carga: k, previa } = carga(110, { distancia: "half_marathon", hora_salida: "09:00", respuestas: r({ experiencia: "primera_vez", hidratos_entreno_g_h: "hasta_30" }) });
    expect(k).toMatchObject({ aplica: true, horas_de_carga: 36, nivel: "base", motivo_nivel: "primera_vez", g_dia: { min: 420, max: 550 }, reparto: true });
    expect(k.inicio).toEqual({ dia: -2, comida: "cena", hora: "21:00" });
    expect(filas(k)).toEqual([
      "-2 21:00 cena 110–140",
      "-1 08:00 desayuno 80–110",
      "-1 11:00 media_manana 40–60",
      "-1 14:00 comida 130–170",
      "-1 17:30 merienda 60–80",
      "-1 21:00 cena 110–140",
    ]);
    expect(previa).toMatchObject({ desde: "06:00", hasta: "06:30", margen_min: 180, tramo: "desde_3h", g: { min: 100, max: 125 }, liquido: false, hora_minima: null, nombre: "desayuno" });
  });

  it("maratón, 3 h 40, salida 08:30, 30–60 g/h y repite: 48 h desde el D-2 a las 08:30, parte alta; desayuno 05:30, 125–150 g", () => {
    const { carga: k, previa } = carga(220, { hora_salida: "08:30", respuestas: r({ experiencia: "repite", hidratos_entreno_g_h: "30_a_60" }) });
    expect(k).toMatchObject({ horas_de_carga: 48, nivel: "alto", motivo_nivel: "repite_y_toma_hidratos", g_dia: { min: 550, max: 690 } });
    expect(filas(k)).toEqual([
      "-2 11:00 media_manana 60–70",
      "-2 14:00 comida 170–210",
      "-2 17:30 merienda 80–100",
      "-2 21:00 cena 140–170",
      "-1 08:00 desayuno 110–140",
      "-1 11:00 media_manana 60–70",
      "-1 14:00 comida 170–210",
      "-1 17:30 merienda 80–100",
      "-1 21:00 cena 140–170",
    ]);
    expect(previa).toMatchObject({ desde: "05:30", hasta: "06:00", margen_min: 180, g: { min: 125, max: 150 } });
  });

  it("Ironman, 13 h, salida al agua a las 07:00, repite pero hasta 30 g/h: 48 h, parte baja, cena del D-1 a las 20:00; desayuno 04:00, 100–125 g, nada sólido desde las 06:30", () => {
    const { carga: k, previa } = carga(780, { distancia: "ironman", deporte: "triathlon", hora_salida: "07:00", respuestas: r({ experiencia: "repite", hidratos_entreno_g_h: "hasta_30" }) });
    expect(k).toMatchObject({ horas_de_carga: 48, nivel: "base", motivo_nivel: "sin_hidratos_en_entrenos", cena_adelantada: "20:00" });
    expect(filas(k)).toEqual([
      "-2 08:00 desayuno 80–110",
      "-2 11:00 media_manana 40–60",
      "-2 14:00 comida 130–170",
      "-2 17:30 merienda 60–80",
      "-2 21:00 cena 110–140",
      "-1 08:00 desayuno 80–110",
      "-1 11:00 media_manana 40–60",
      "-1 14:00 comida 130–170",
      "-1 17:30 merienda 60–80",
      "-1 20:00 cena 110–140",
    ]);
    // La decisión del dueño (3-dic) baja la hora mínima a las 04:00: el ideal (3 h antes) ya cabe.
    expect(previa).toMatchObject({ desde: "04:00", hasta: "04:30", margen_min: 180, tramo: "desde_3h", g: { min: 100, max: 125 }, hora_minima: null, nada_solido_desde: "06:30", sin_comer_antes_de_nadar_min: 30 });
  });
});

describe("R3 · cuándo hay carga y cuánto", () => {
  it("solo por encima de 90 min (estricto); 36 h hasta 180 min y 48 h por encima", () => {
    expect(carga(90, {}).carga.aplica).toBe(false);
    expect(carga(91, {}).carga).toMatchObject({ aplica: true, horas_de_carga: 36 });
    expect(carga(180, {}).carga.horas_de_carga).toBe(36);
    expect(carga(181, {}).carga.horas_de_carga).toBe(48);
    expect(cargaDeHidratos(null, entrada(), P).aplica).toBe(false);
  });

  it("el nivel: alto solo con las DOS respuestas; si falta una, base", () => {
    expect(nivelDeCarga({ experiencia: "repite", hidratos_entreno_g_h: "mas_de_60" }, P)).toEqual({ nivel: "alto", motivo: "repite_y_toma_hidratos" });
    expect(nivelDeCarga({ experiencia: "repite" }, P)).toEqual({ nivel: "base", motivo: "sin_respuestas" });
    expect(nivelDeCarga({ hidratos_entreno_g_h: "mas_de_60" }, P)).toEqual({ nivel: "base", motivo: "sin_respuestas" });
    expect(nivelDeCarga({ experiencia: "primera_vez", hidratos_entreno_g_h: "mas_de_60" }, P)).toEqual({ nivel: "base", motivo: "primera_vez" });
    expect(nivelDeCarga({ experiencia: "repite", hidratos_entreno_g_h: "nunca" }, P)).toEqual({ nivel: "base", motivo: "sin_hidratos_en_entrenos" });
    expect(nivelDeCarga({}, parametrosCon({ R3: { nivel_modo: "alto" } }))).toEqual({ nivel: "alto", motivo: "fijado" });
  });

  it("salida de tarde: el desayuno y la media mañana del día D son carga; la comida de las 14:00 es la previa", () => {
    const { carga: k, previa } = carga(200, { hora_salida: "17:00" });
    expect(filas(k).filter((f) => f.startsWith("0 "))).toEqual(["0 08:00 desayuno 80–110", "0 11:00 media_manana 40–60"]);
    expect(previa).toMatchObject({ nombre: "comida", desde: "14:00", g: { min: 100, max: 125 } });
  });

  it("salida temprana: el desayuno nunca antes de las 04:00 (más pequeño y líquido) y la cena del D-1, una hora antes", () => {
    const { carga: k, previa } = carga(200, { hora_salida: "05:00" });
    expect(previa).toMatchObject({ desde: "04:00", margen_min: 60, tramo: "de_1_a_2h", liquido: true, hora_minima: "04:00", g: { min: 40, max: 60 } });
    expect(k.cena_adelantada).toBe("20:00");
  });

  it("los topes por comida se respetan aunque el entrenador suba los gramos del día", () => {
    const Q = parametrosCon({ R3: { g_dia_por_nivel: { base: { min: 900, max: 900 }, alto: { min: 900, max: 900 } } } });
    const e = entrada();
    const k = cargaDeHidratos(220, e, Q, comidaPrevia(220, e, Q));
    for (const f of k.comidas!) expect(f.g.max).toBeLessThanOrEqual(f.tope_g);
    expect(k.comidas!.find((f) => f.comida === "comida")!.g.max).toBe(250);
    expect(k.comidas!.find((f) => f.comida === "merienda")!.g.max).toBe(100);
  });

  it("sin hora de salida, las comidas van sin hora (con la salida supuesta) y el desayuno «unas 3 h antes»", () => {
    const { carga: k, previa } = carga(200, { hora_salida: null });
    expect(k.sin_hora).toBe(true);
    expect(k.comidas!.every((f) => f.hora === null)).toBe(true);
    expect(previa).toMatchObject({ desde: null, g: { min: 100, max: 125 } });
  });
});

describe("solo adultos (VALIDACION-PLAN-COMIDAS C10)", () => {
  it("a un menor (o sin constar adulto): sin reparto ni horas, el total del día y ejemplos; sin calculadora ni tabla por kilos", () => {
    for (const adulto of [false, null]) {
      const { carga: k } = carga(220, { adulto });
      expect(k).toMatchObject({ reparto: false, comidas: [], inicio: null, g_dia: { min: 420, max: 550 } });
      expect(k.ejemplos_generales!.comida.length).toBe(2);
      const plan = planDelInforme({ ...entrada({ adulto }), respuestas: { tiempo_objetivo_min: 220 } });
      expect(bandasDeLaCalculadora(plan)).toBeNull();
      expect(tablaGeneralPorKilos(plan)).toEqual([]);
      const s = seccionDeLaCarga(plan, "2027-03-14")!;
      expect(s.filas).toEqual([]);
      expect(s.lineas).not.toContain(TEXTOS_DE_LA_CARGA.bascula);
      expect(s.lineas).toContain(TEXTOS_DE_LA_CARGA.derivacion);
    }
  });
});

describe("R4 · el desayuno del día D", () => {
  it("con 60 min o menos, sin cifra: «lo de siempre, ligero», y la ventana de 2–3 h para el día D", () => {
    const c = comidaPrevia(55, entrada({ distancia: "10k", hora_salida: "10:00" }), P);
    expect(c).toMatchObject({ g: null, desde: "07:00", hasta: "08:00", ejemplos: [] });
    const plan = planDelInforme({ ...entrada({ distancia: "10k", hora_salida: "10:00" }), respuestas: { tiempo_objetivo_min: 55 } });
    const s = seccionDeLaCarga(plan, "2027-03-14")!;
    expect(s.desayuno).toContain(TEXTOS_DE_LA_CARGA.corta);
    expect(s.filas).toEqual([]);
    expect(s.atribucion).toBeNull();
  });

  it("en triatlón, si no cabe acabar media hora antes del agua, tramo de menos de 1 h y líquido", () => {
    const c: ComidaPrevia = comidaPrevia(200, entrada({ distancia: "olympic", deporte: "triathlon", hora_salida: "04:45" }), P);
    expect(c).toMatchObject({ tramo: "menos_de_1h", liquido: true, nada_solido_desde: "04:15" });
  });
});

describe("los ejemplos (C1, C3, C14)", () => {
  const casos = [
    carga(110, { distancia: "half_marathon", hora_salida: "09:00", respuestas: r({ experiencia: "primera_vez" }) }),
    carga(220, { respuestas: r({ experiencia: "repite", hidratos_entreno_g_h: "30_a_60" }) }),
    carga(780, { distancia: "ironman", deporte: "triathlon", hora_salida: "07:00" }),
    carga(200, { hora_salida: "05:00" }),
  ];

  it("dos por fila, deterministas, cada uno con su «≈ g» dentro del rango de la fila (± 5 g del redondeo)", () => {
    for (const { carga: k, previa } of casos) {
      for (const f of [...k.comidas!, { g: previa.g!, ejemplos: previa.ejemplos! }]) {
        expect(f.ejemplos).toHaveLength(2);
        for (const ej of f.ejemplos) {
          const g = Number(/: ≈ (\d+) g de hidratos$/.exec(ej)![1]);
          expect([ej, g >= f.g.min - 5 && g <= f.g.max + 5]).toEqual([ej, true]);
        }
      }
    }
    expect(carga(220, {}).carga.comidas).toEqual(carga(220, {}).carga.comidas);
  });

  it("el medio maratón: el desayuno del D-1 y el del día D, como se leen", () => {
    const [{ carga: k, previa }] = casos;
    expect(k.comidas!.find((f) => f.dia === -1 && f.comida === "desayuno")!.ejemplos[0]).toBe(
      "60 g de pan blanco, una cucharada de miel (20 g), un plátano mediano (115 g) y un vaso de 250 ml de zumo de naranja: ≈ 100 g de hidratos",
    );
    expect(k.comidas!.find((f) => f.dia === -1 && f.comida === "comida")!.ejemplos[1]).toMatch(/^\d+ g de arroz blanco \(peso en crudo\), 300 g de patata cocida sin piel y 60 g de pan blanco/);
    expect(previa.ejemplos![0]).toMatch(/pan blanco, una cucharada de miel \(20 g\), una cucharada de mermelada \(20 g\), un plátano mediano \(115 g\) y un vaso de 250 ml de zumo de naranja/);
  });

  it("solo hidratos: ni kcal, ni proteína, ni grasa, ni fibra en gramos; ninguna frase prohibida", () => {
    for (const { carga: k, previa } of casos) {
      for (const t of [...k.comidas!.flatMap((f) => f.ejemplos), ...previa.ejemplos!]) {
        expect(t).not.toMatch(/kcal|calor|prote|grasa|fibra/i);
        expect(buscarFrasesProhibidas(t, { hayCarga: true, hayPrevision: false })).toEqual([]);
      }
    }
  });

  it("cada ración sale de USDA FoodData Central (con su id) y ninguna de BEDCA; arroz y pasta en crudo", () => {
    expect(RACIONES.atribucion).toBe("U.S. Department of Agriculture, Agricultural Research Service. FoodData Central");
    for (const a of P.R3.raciones.valor) {
      expect(a.usda!.fdc_id).toBeGreaterThan(0);
      expect(a.hidratos_100).toBeGreaterThan(0);
    }
    expect(JSON.stringify(RACIONES.alimentos)).not.toMatch(/bedca/i);
    // Comprobadas en la ficha oficial de cada fdc_id: disponibles = por diferencia − fibra. Sin marcas (ni en el nombre de USDA).
    for (const a of P.R3.raciones.valor) {
      const c = (RACIONES.comprobacion as Record<string, { hidratos_por_diferencia_100: number; fibra_100: number }>)[String(a.usda!.fdc_id)]!;
      expect(a.hidratos_100).toBeCloseTo(c.hidratos_por_diferencia_100 - c.fibra_100, 5);
      expect(a.usda!.nombre_en).not.toMatch(/[A-Z]{3,}/);
    }
    expect(P.R3.raciones.valor.find((a) => a.clave === "arroz")!.texto).toMatch(/peso en crudo/);
    expect(P.R3.raciones.valor.find((a) => a.clave === "pasta")!.texto).toMatch(/en crudo/);
    const platano = P.R3.raciones.valor.find((a) => a.clave === "platano")!;
    expect(Math.round(hidratosDe(platano, 1))).toBe(24);
  });

  it("sin plantilla que alcance, la opción más cercana al punto medio", () => {
    expect(ejemplosDeHidratos({ min: 500, max: 600 }, [["miel"]], P.R3.raciones.valor)).toEqual(["tres cucharadas de miel (60 g): ≈ 50 g de hidratos"]);
  });

  /* Mejora 5 (4-dic): «equivale, por ejemplo, a…» con 2 o 3 ideas de SU biblioteca, cada ración con su peso. */
  it("como mucho tres ideas por comida, primero las que suman los gramos de esa comida (en el orden de la biblioteca)", () => {
    const R = P.R3.raciones.valor;
    // Cinco ideas: la 1.ª no llega (miel sola, tope 3 cucharadas ≈ 50 g), las otras cuatro sí; salen tres.
    const ideas = [["miel"], ["pasta"], ["arroz"], ["pan", "pasta"], ["arroz", "pan"]];
    const ej = ejemplosDeHidratos({ min: 120, max: 150 }, ideas, R);
    expect(ej).toHaveLength(3);
    expect(ej.map((t) => t.split(" ")[3])).toEqual(["pasta", "arroz", "pan"]);
    for (const t of ej) {
      const g = Number(/: ≈ (\d+) g de hidratos$/.exec(t)![1]);
      expect(g).toBeGreaterThanOrEqual(115);
      expect(g).toBeLessThanOrEqual(155);
    }
    // Si ninguna llega, siguen saliendo (la más cercana de cada una), hasta tres.
    expect(ejemplosDeHidratos({ min: 500, max: 600 }, [["miel"], ["mermelada"], ["platano"], ["galletas"]], R)).toHaveLength(3);
  });

  it("cada ración con su peso: lo que va por piezas lleva sus gramos; el arroz y la pasta, en crudo", () => {
    const [ej] = ejemplosDeHidratos({ min: 60, max: 80 }, [["galletas", "platano"]], P.R3.raciones.valor);
    expect(ej).toMatch(/^\w+ galletas tipo María \(\d+ g\) y un plátano mediano \(115 g\): ≈ \d+ g de hidratos$/);
    expect(racionConSuPeso(P.R3.raciones.valor.find((a) => a.clave === "arroz")!, 120)).toBe("120 g de arroz blanco (peso en crudo)");
    expect(racionConSuPeso(P.R3.raciones.valor.find((a) => a.clave === "galletas")!, 5)).toBe("cinco galletas tipo María (30 g)");
  });
});

describe("la sección del informe (decisiones §7) y la calculadora del dispositivo", () => {
  const plan = planDelInforme({ ...entrada({ distancia: "half_marathon", hora_salida: "09:00" }), respuestas: { tiempo_objetivo_min: 110, experiencia: "primera_vez", hidratos_entreno_g_h: "hasta_30" } });

  it("la decisión, la tabla con el desayuno del día D al final, las líneas fijas en su orden y la atribución de USDA", () => {
    const s = seccionDeLaCarga(plan, "2027-03-14")!;
    expect(s.titulo).toBe("Tu carga de hidratos, comida a comida");
    expect(s.decision).toEqual([
      "Tu carrera dura alrededor de 1 h 50 min: carga hidratos las 36 h antes de la salida, desde la cena del viernes, a las 21:00.",
      TEXTOS_DE_LA_CARGA.nivel.primera_vez,
    ]);
    expect(s.filas.map((f) => `${f.dia} ${f.hora} ${f.comida} ${f.g}`)).toEqual([
      "Viernes (D-2) 21:00 Cena 110–140 g",
      "Sábado (D-1) 08:00 Desayuno 80–110 g",
      "Sábado (D-1) 11:00 Media mañana 40–60 g",
      "Sábado (D-1) 14:00 Comida 130–170 g",
      "Sábado (D-1) 17:30 Merienda 60–80 g",
      "Sábado (D-1) 21:00 Cena 110–140 g",
      "Domingo (D-0) 06:00 Desayuno 100–125 g",
    ]);
    expect(s.desayuno[0]).toBe("Desayuna a las 06:00, 3 h antes de tu salida: unos 100–125 g de hidratos, con poca grasa y poca fibra.");
    expect(s.desayuno).toContain(TEXTOS_DE_LA_CARGA.nervios);
    expect(s.lineas).toEqual([
      TEXTOS_DE_LA_CARGA.ejemplos,
      TEXTOS_DE_LA_CARGA.suma,
      TEXTOS_DE_LA_CARGA.fibra.toda_la_carga,
      TEXTOS_DE_LA_CARGA.beber,
      TEXTOS_DE_LA_CARGA.bascula,
      TEXTOS_DE_LA_CARGA.nada_nuevo,
      TEXTOS_DE_LA_CARGA.que_es,
      TEXTOS_DE_LA_CARGA.derivacion,
    ]);
    expect(s.atribucion).toBe("Raciones: U.S. Department of Agriculture, Agricultural Research Service. FoodData Central.");
    for (const t of [...s.decision, ...s.desayuno, ...s.lineas]) expect(buscarFrasesProhibidas(t, { hayCarga: true, hayPrevision: false })).toEqual([]);
    // Sin cifra de kilos ni promesas (C13); la báscula, sin kilos.
    expect(TEXTOS_DE_LA_CARGA.bascula).not.toMatch(/\d|kilo/);
  });

  it("sin carga (≤ 90 min): la línea de «no hace falta cargar», sin tabla", () => {
    const corto = planDelInforme({ ...entrada({ distancia: "half_marathon", hora_salida: "09:00" }), respuestas: { tiempo_objetivo_min: 85 } });
    const s = seccionDeLaCarga(corto, "2027-03-14")!;
    expect(s.decision[0]).toMatch(/^Tu carrera dura menos de hora y media: no hace falta cargar\./);
    expect(s.filas).toEqual([]);
    expect(s.generales.map((g) => g.que)).toEqual(["Desayuno del día de la carrera · 06:00"]);
  });

  it("la calculadora escala la tabla ENTERA con el peso (solo en el navegador) y respeta los topes", () => {
    const b = bandasDeLaCalculadora(plan)!;
    expect(b.carga!.gkg).toEqual({ min: 8, max: 9 });
    // La calculadora no recibe gramos: solo la regla por kilo y las comidas.
    expect(JSON.stringify(b)).not.toMatch(/"g"|ejemplos/);
    const c = cargaConMiPeso(70, b)!;
    expect(c.dia).toEqual({ min: 560, max: 630 });
    expect(c.filas.find((f) => f.dia === -1 && f.comida === "cena")!.g).toEqual({ min: 140, max: 160 });
    expect(c.desayuno!.g).toEqual({ min: 140, max: 175 });
    expect(c.filas.every((f) => f.ejemplos.length === 2)).toBe(true);
    const grande = cargaConMiPeso(150, b)!;
    expect(grande.recortado).toBe(true);
    expect(grande.filas.find((f) => f.comida === "merienda")!.g.max).toBe(100);
    for (const peso of [34.9, 150.1, Number.NaN]) expect(cargaConMiPeso(peso, b)).toBeNull();
  });

  it("la calculadora pone los ejemplos de SU biblioteca (la copia de la versión), no los del sistema (mejora 5)", () => {
    // Una biblioteca del entrenador: en la cena, solo arroz; en lo demás, las del sistema.
    const parametros = { R3: { plantillas: { ...P.R3.plantillas.valor, cena: [["arroz"]] } } };
    const b = bandasDeLaCalculadora(plan, parametros)!;
    expect(b.ideas?.plantillas.cena).toEqual([["arroz"]]);
    expect(b.ideas?.raciones).toEqual(P.R3.raciones.valor);
    const cena = cargaConMiPeso(70, b)!.filas.find((f) => f.dia === -1 && f.comida === "cena")!;
    expect(cena.ejemplos).toHaveLength(1);
    expect(cena.ejemplos[0]).toMatch(/^\d+ g de arroz blanco \(peso en crudo\): ≈ \d+ g de hidratos$/);
    // Sin biblioteca en la versión, las del sistema (y sin `ideas`: la calculadora no recibe nada más).
    expect(bandasDeLaCalculadora(plan, null)).toEqual(bandasDeLaCalculadora(plan));
    expect(bandasDeLaCalculadora(plan)!.ideas).toBeUndefined();
  });

  it("la tabla general por kilos del A4: un día de carga y el desayuno, con pesos de ejemplo", () => {
    expect(tablaGeneralPorKilos(plan)[2]).toEqual({ peso_kg: 70, dia: "560–630 g", previa: "140–175 g" });
  });

  it("sube REGLAS_VERSION", () => {
    expect(REGLAS_VERSION).toBe("pc-reglas-1.5");
  });
});

describe("después de meta (R13, A7; VALIDACION-BIBLIOTECAS §9, CB12)", () => {
  const LINEA =
    "En la primera hora después de meta, come algo con hidratos y bebe según la sed. Si vuelves a entrenar o a competir en menos de 8 horas, que no se te pase; si no, con tus comidas de siempre basta.";

  it("a un adulto: la línea general y dos ideas de la biblioteca del sistema, solo con el nombre del alimento", () => {
    const plan = planDelInforme(entrada());
    expect(plan.despues_de_meta).toMatchObject({ aplica: true, ventana_min: 60, horas_recarga_rapida: 8, regla: "R13" });
    expect(seccionDespuesDeMeta(plan)).toEqual({
      titulo: "Después de meta",
      lineas: [LINEA, "Te dejo dos ideas: un plátano mediano y zumo de naranja; o pan blanco, una cucharada de mermelada y zumo de naranja."],
    });
  });

  it("sin proteína, sin cifras por kilo, sin cantidades de bebida, sin «150 %» ni promesas: frases prohibidas en verde", () => {
    const s = seccionDespuesDeMeta(planDelInforme(entrada()))!;
    for (const t of s.lineas) {
      expect(buscarFrasesProhibidas(t, { hayCarga: true, hayPrevision: false })).toEqual([]);
      expect(t).not.toMatch(/prote[ií]n|g\s*\/\s*kg|por kilo|\bml\b|litro|150|recuperaci|previene|evita|lesi/i);
    }
    // Las ideas, sin ningún número (la línea general solo lleva las 8 horas).
    expect(s.lineas[1]).not.toMatch(/\d/);
    expect(s.lineas[0]!.match(/\d+/g)).toEqual(["8"]);
  });

  it("a un menor o sin constar adulto: nada (X9)", () => {
    for (const adulto of [false, null]) {
      const plan = planDelInforme(entrada({ adulto }));
      expect(plan.despues_de_meta).toMatchObject({ aplica: false, ideas: [] });
      expect(seccionDespuesDeMeta(plan)).toBeNull();
    }
  });

  it("una versión de antes (sin `despues_de_meta`) no la pinta", () => {
    expect(seccionDespuesDeMeta({})).toBeNull();
    expect(seccionDespuesDeMeta({ despues_de_meta: undefined })).toBeNull();
  });

  it("los parámetros son del entrenador: horas, ventana y cuántas ideas", () => {
    const Q = parametrosCon({ R13: { horas_recarga_rapida: 6, ventana_min: 45, ideas: 1 } });
    const d = despuesDeMeta({ adulto: true }, Q);
    expect(d.ideas).toEqual(["un plátano mediano y zumo de naranja"]);
    expect(seccionDespuesDeMeta({ despues_de_meta: d })!.lineas).toEqual([
      "En los primeros 45 min después de meta, come algo con hidratos y bebe según la sed. Si vuelves a entrenar o a competir en menos de 6 horas, que no se te pase; si no, con tus comidas de siempre basta.",
      "Te dejo una idea: un plátano mediano y zumo de naranja.",
    ]);
    expect(seccionDespuesDeMeta({ despues_de_meta: despuesDeMeta({ adulto: true }, parametrosCon({ R13: { ideas: 0 } })) })!.lineas).toEqual([LINEA]);
  });

  it("las ideas usan las raciones de la biblioteca (R3); una clave que no está, la del sistema; una desconocida, fuera", () => {
    const mia: RacionDeHidratos = { clave: "platano", hidratos_100: 20, unidad: "pieza", g_por_pieza: 120, fija: 1, paso: 1, tope: 3, texto: "{n} plátanos de Canarias", texto_una: "un plátano de Canarias" };
    const Q = parametrosCon({ R3: { raciones: [mia] }, R13: { plantillas: [["inventado", "zumo"], ["platano", "zumo"], ["pan", "miel"]] } });
    expect(despuesDeMeta({ adulto: true }, Q).ideas).toEqual(["un plátano de Canarias y zumo de naranja", "pan blanco y una cucharada de miel"]);
  });

  it("el nombre de una ración, sin su cantidad", () => {
    const por = (c: string) => P.R3.raciones.valor.find((a) => a.clave === c)!;
    expect(["arroz", "zumo", "leche", "galletas", "platano"].map((c) => nombreDeLaRacion(por(c)))).toEqual([
      "arroz blanco",
      "zumo de naranja",
      "leche desnatada",
      "una galleta tipo María",
      "un plátano mediano",
    ]);
  });

  it("la biblioteca del sistema trae `despues_de_meta` con alimentos de USDA, y R3 no lo lleva", () => {
    expect(RACIONES.plantillas.despues_de_meta).toEqual(P.R13.plantillas.valor);
    expect(P.R3.plantillas.valor).not.toHaveProperty("despues_de_meta");
    for (const c of P.R13.plantillas.valor.flat()) expect(P.R3.raciones.valor.find((a) => a.clave === c)?.usda?.fdc_id).toBeGreaterThan(0);
  });

  it("la línea fija de qué es la carga, palabra por palabra como en TEXTOS §4.7", () => {
    expect(TEXTOS_DE_LA_CARGA.que_es).toBe(
      "El reparto de la carga es una guía orientativa con reglas generales que aprueba tu entrenador, a partir de tu hora de salida y de lo que nos contaste de tus entrenos. No es una consulta de nutrición.",
    );
  });
});
