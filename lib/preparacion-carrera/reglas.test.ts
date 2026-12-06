import { describe, expect, it } from "vitest";

import {
  aclimatacionAlCalor,
  afinamiento,
  bandaDeBebida,
  bandaDeSodio,
  banderaSanitaria,
  biciYTransicion,
  cafeina,
  climaDeLasReglas,
  duracionPrevista,
  entrenarElIntestino,
  hidratosEnCarrera,
  horaMenos,
  tiradaLarga,
  toleraHasta,
  PARAMETROS_POR_DEFECTO,
  parametrosCon,
  riegel,
  ritmoDeCarrera,
  type EntradaDeLasReglas,
} from "./reglas";
import type { ClimaDelInforme } from "./modelo";

const P = PARAMETROS_POR_DEFECTO;

function entrada(cambios: Partial<EntradaDeLasReglas> = {}): EntradaDeLasReglas {
  return {
    distancia: "marathon",
    deporte: "run",
    fecha: "2027-02-21",
    hora_salida: "08:30",
    metros: { natacion: null, bici: null, carrera: null },
    puntos: [],
    respuestas: {},
    clima: null,
    adulto: true,
    hoy: "2026-12-01",
    ...cambios,
  };
}

const tipico = (aire_max_c: number | null): ClimaDelInforme => ({
  origen: "tipico",
  aire_max_c,
  aire_min_c: null,
  agua_c: null,
  humedad_pct: null,
  viento_kmh: null,
  wbgt_c: null,
  consultado_at: null,
  fuente: null,
});

const prevision = (wbgt_c: number | null, aire_max_c: number | null = 25): ClimaDelInforme => ({ ...tipico(aire_max_c), origen: "prevision", wbgt_c });

describe("R1 · hidratos por hora", () => {
  const tri = entrada({ distancia: "ironman", deporte: "triathlon" });

  it("los cortes por duración: < 45 nada, < 75 poco, ≤ 150 banda media, > 150 banda larga", () => {
    expect(hidratosEnCarrera(44, entrada(), P).tipo).toBe("nada");
    expect(hidratosEnCarrera(45, entrada(), P).tipo).toBe("poco");
    expect(hidratosEnCarrera(74, entrada(), P).tipo).toBe("poco");
    expect(hidratosEnCarrera(75, entrada(), P)).toMatchObject({ tipo: "gramos", g_h: { min: 30, max: 60 } });
    expect(hidratosEnCarrera(150, tri, P).g_h).toEqual({ min: 30, max: 60 });
    const largo = hidratosEnCarrera(151, { ...tri, respuestas: { hidratos_entreno_g_h: "mas_de_60" } }, P);
    expect(largo.g_h).toEqual({ min: 60, max: 90 });
    expect(hidratosEnCarrera(null, entrada(), P).tipo).toBe("sin_datos");
  });

  it("sin intestino entrenado, techo de 60 g/h; con él, hasta 90 y nunca más", () => {
    const sin = hidratosEnCarrera(600, { ...tri, respuestas: {} }, P);
    expect(sin).toMatchObject({ g_h: { min: 30, max: 60 }, recortado_por: "intestino", intestino_entrenado: false, dos_fuentes: false, segun_entreno: null });
    const con = hidratosEnCarrera(600, { ...tri, respuestas: { hidratos_entreno_g_h: "mas_de_60" } }, P);
    expect(con.g_h!.max).toBe(90);
    expect(con).toMatchObject({ dos_fuentes: true, ratio_fructosa_glucosa: "0,8:1" });
    // El techo absoluto manda aunque el entrenador suba la banda.
    const P2 = parametrosCon({ R1: { banda_larga_por_entreno: { ...P.R1.banda_larga_por_entreno.valor, mas_de_60: { min: 60, max: 120 } } } });
    expect(hidratosEnCarrera(600, { ...tri, respuestas: { hidratos_entreno_g_h: "mas_de_60" } }, P2).g_h!.max).toBe(90);
  });

  it("prueba larga: la banda según lo que YA entrena (decisión del dueño 29-nov; 4 h de maratón)", () => {
    const de = (r: "nunca" | "hasta_30" | "30_a_60" | "mas_de_60") => hidratosEnCarrera(240, entrada({ respuestas: { hidratos_entreno_g_h: r } }), P);
    // pc-reglas-1.5: «nunca» ya no es como «hasta_30»: lo tolerado (0) + el escalón, con el techo mínimo de 30.
    expect(de("nunca")).toMatchObject({ g_h: { min: 15, max: 30 }, segun_entreno: "nunca", dos_fuentes: false, recortado_por: "tolerancia" });
    expect(de("hasta_30").g_h).toEqual({ min: 30, max: 45 });
    expect(de("30_a_60")).toMatchObject({ g_h: { min: 45, max: 60 }, segun_entreno: "30_a_60" });
    // Si es su costumbre, 60–90 también a pie (sin el tope inicial de la carrera a pie), con glucosa y fructosa.
    expect(de("mas_de_60")).toMatchObject({ g_h: { min: 60, max: 90 }, recortado_por: null, dos_fuentes: true });
    // Sin respuesta, la de siempre (60–90 recortada a 60: 30–60); en la media duración, la respuesta no cambia la banda.
    expect(hidratosEnCarrera(240, entrada(), P)).toMatchObject({ g_h: { min: 30, max: 60 }, segun_entreno: null });
    expect(hidratosEnCarrera(120, entrada({ respuestas: { hidratos_entreno_g_h: "30_a_60" } }), P)).toMatchObject({ g_h: { min: 30, max: 60 }, segun_entreno: null });
    expect(de("nunca").regla).toBe("R1");
    expect(P.R1.banda_larga_por_entreno.rango_editable).toEqual({ min: 20, max: 90 });
    expect(P.R1.banda_larga_por_entreno.fuente).toMatch(/PMID 24791914/);
  });

  it("triatlón con el intestino entrenado: la bici a 60–90; a pie, el tope inicial de 60 g/h", () => {
    const t = hidratosEnCarrera(600, { ...tri, respuestas: { hidratos_entreno_g_h: "mas_de_60" } }, P);
    expect(t.por_tramo).toEqual({ bici: { min: 60, max: 90 }, carrera: { min: 30, max: 60 } });
  });

  it("no depende del peso ni del sexo (no los recibe) y cada salida lleva regla y grado", () => {
    const h = hidratosEnCarrera(200, entrada(), P);
    expect(h.regla).toBe("R1");
    expect(h.grado).toBe("baja");
  });

  it("los cortes son parámetros del entrenador", () => {
    const P2 = parametrosCon({ R1: { corte_nada_min: 30 } });
    expect(hidratosEnCarrera(40, entrada(), P2).tipo).toBe("poco");
    expect(PARAMETROS_POR_DEFECTO.R1.corte_nada_min.valor).toBe(45);
  });
});

describe("R2 · entrenar el intestino", () => {
  const h = hidratosEnCarrera(600, entrada({ distancia: "ironman", deporte: "triathlon", respuestas: { hidratos_entreno_g_h: "mas_de_60" } }), P);

  it("aviso a D-28 cuando hay gramos; si queda menos, «tarde» (empezar cuanto antes)", () => {
    expect(entrenarElIntestino(h, {}, P, 80)).toMatchObject({ aplica: true, desde_dia: -28, tarde: false, dias_min: 14 });
    expect(entrenarElIntestino(h, {}, P, 10)).toMatchObject({ desde_dia: -28, tarde: true });
    expect(entrenarElIntestino(h, {}, P, 28).tarde).toBe(false);
    expect(entrenarElIntestino(hidratosEnCarrera(60, entrada(), P), {}, P, 80).aplica).toBe(false);
  });

  it("sube hasta la banda solo si lo que tolera se queda corto", () => {
    expect(entrenarElIntestino(h, { hidratos_entreno_g_h: "hasta_30" }, P, 80)).toMatchObject({ tolera_hasta_gh: 30, subir_hasta_gh: 90 });
    expect(entrenarElIntestino(h, { hidratos_entreno_g_h: "mas_de_60" }, P, 80).subir_hasta_gh).toBeNull();
    expect(entrenarElIntestino(h, {}, P, 80).subir_hasta_gh).toBe(90);
  });
});

describe("R1 + R2 · lo que ya tolera + un escalón (pc-reglas-1.5)", () => {
  const de = (T: number, r?: "nunca" | "hasta_30" | "30_a_60" | "mas_de_60") => hidratosEnCarrera(T, entrada({ respuestas: r ? { hidratos_entreno_g_h: r } : {} }), P);

  it("prueba larga (4 h): las cuatro respuestas dan bandas distintas, y ninguna pasa de lo tolerado + 15", () => {
    const bandas = (["nunca", "hasta_30", "30_a_60", "mas_de_60"] as const).map((r) => de(240, r).g_h);
    expect(bandas).toEqual([
      { min: 15, max: 30 },
      { min: 30, max: 45 },
      { min: 45, max: 60 },
      { min: 60, max: 90 },
    ]);
    expect(new Set(bandas.map((b) => JSON.stringify(b))).size).toBe(4);
    for (const r of ["nunca", "hasta_30", "30_a_60", "mas_de_60"] as const) {
      const tolera = toleraHasta({ hidratos_entreno_g_h: r })!;
      expect(de(240, r).g_h!.max).toBeLessThanOrEqual(Math.max(tolera + P.R1.escalon_sobre_lo_tolerado_gh.valor, P.R1.techo_minimo_sin_practica_gh.valor));
    }
  });

  it("prueba media (2 h): «nunca», «hasta_30» y «30_a_60» ya no dan la misma banda; sin respuesta, como antes", () => {
    expect(de(120, "nunca")).toMatchObject({ g_h: { min: 15, max: 30 }, recortado_por: "tolerancia", segun_lo_tolerado: { tolerado_gh: 0, techo_gh: 30, sin_recortar_gh: 60 } });
    expect(de(120, "hasta_30")).toMatchObject({ g_h: { min: 30, max: 45 }, segun_lo_tolerado: { tolerado_gh: 30, techo_gh: 45, sin_recortar_gh: 60 } });
    expect(de(120, "30_a_60")).toMatchObject({ g_h: { min: 30, max: 60 }, segun_lo_tolerado: null });
    expect(de(120, "mas_de_60")).toMatchObject({ g_h: { min: 30, max: 60 }, segun_lo_tolerado: null });
    expect(de(120)).toMatchObject({ g_h: { min: 30, max: 60 }, recortado_por: null, segun_lo_tolerado: null });
  });

  it("triatlón: el recorte vale para la bici y para la carrera a pie", () => {
    const t = hidratosEnCarrera(600, entrada({ distancia: "ironman", deporte: "triathlon", respuestas: { hidratos_entreno_g_h: "hasta_30" } }), P);
    expect(t.por_tramo).toEqual({ bici: { min: 30, max: 45 }, carrera: { min: 30, max: 45 } });
  });

  it("los números son parámetros del entrenador, marcados como propuesta", () => {
    const P2 = parametrosCon({ R1: { escalon_sobre_lo_tolerado_gh: 30 } });
    expect(hidratosEnCarrera(120, entrada({ respuestas: { hidratos_entreno_g_h: "hasta_30" } }), P2).g_h).toEqual({ min: 30, max: 60 });
    for (const x of [P.R1.escalon_sobre_lo_tolerado_gh, P.R1.techo_minimo_sin_practica_gh, P.R2.tolerado_por_entreno_gh, P.R2.subida_por_semana_gh]) expect(x.propuesta).toBe(true);
    expect(P.R1.escalon_sobre_lo_tolerado_gh.valor).toBe(15);
    expect(P.R2.subida_por_semana_gh.valor).toBe(10);
  });

  it("R2: con semanas por delante, cuántas hacen falta para llegar a la banda entera", () => {
    const h = de(120, "hasta_30");
    expect(entrenarElIntestino(h, { hidratos_entreno_g_h: "hasta_30" }, P, 82)).toMatchObject({ subir_hasta_gh: 45, llegar_a_gh: 60, semanas_para_llegar: 2, da_tiempo: true });
    const nunca = de(240, "nunca");
    expect(entrenarElIntestino(nunca, { hidratos_entreno_g_h: "nunca" }, P, 82)).toMatchObject({ subir_hasta_gh: 30, llegar_a_gh: 45, semanas_para_llegar: 2 });
  });

  it("R2: con pocas semanas por delante NO se sube (la última semana no se estrena nada)", () => {
    const h = de(120, "hasta_30");
    expect(entrenarElIntestino(h, { hidratos_entreno_g_h: "hasta_30" }, P, 10)).toMatchObject({ subir_hasta_gh: 45, llegar_a_gh: null, semanas_para_llegar: null, da_tiempo: false });
    // 2 semanas + la última: hace falta D-21 o antes.
    expect(entrenarElIntestino(h, { hidratos_entreno_g_h: "hasta_30" }, P, 20).da_tiempo).toBe(false);
    expect(entrenarElIntestino(h, { hidratos_entreno_g_h: "hasta_30" }, P, 21).da_tiempo).toBe(true);
    // La banda del día de la carrera no depende de los días (no cambia al rehacerse a D-7).
    expect(h.g_h).toEqual({ min: 30, max: 45 });
  });
});

describe("R8 · la sesión larga contra el tiempo previsto (pc-reglas-1.5)", () => {
  const conObjetivo = (min: number, sesion?: "menos_de_60" | "60_a_120" | "120_a_180" | "mas_de_180", cambios: Partial<EntradaDeLasReglas> = {}) => {
    const e = entrada({ respuestas: { tiempo_objetivo_min: min, ...(sesion ? { sesion_larga_min: sesion } : {}) }, ...cambios });
    return tiradaLarga(e, min, ritmoDeCarrera(e, P), P);
  };

  it("maratón en 4 h con la sesión larga de 1–2 h: corta (120 < 60 % de 240)", () => {
    expect(conObjetivo(240, "60_a_120")).toMatchObject({ corta: true, sesion_larga_max_min: 120, duracion_min: 240, umbral_pct: 60, regla: "R8" });
  });

  it("con 2–3 h, más de 3 h o sin respuesta, no avisa", () => {
    expect(conObjetivo(240, "120_a_180").corta).toBe(false);
    expect(conObjetivo(240, "mas_de_180").corta).toBe(false);
    expect(conObjetivo(240).corta).toBe(false);
  });

  it("media en 2 h: menos de 1 h avisa; 1–2 h no", () => {
    expect(conObjetivo(120, "menos_de_60", { distancia: "half_marathon" }).corta).toBe(true);
    expect(conObjetivo(120, "60_a_120", { distancia: "half_marathon" }).corta).toBe(false);
  });

  it("sin ritmo (triatlón) no avisa: no hay banda que moderar", () => {
    expect(conObjetivo(600, "menos_de_60", { distancia: "ironman", deporte: "triathlon" }).corta).toBe(false);
  });

  it("el umbral es un parámetro del entrenador (propuesta)", () => {
    expect(P.R8.tirada_larga_min_pct).toMatchObject({ valor: 60, propuesta: true, extrapolado: true });
    const e = entrada({ respuestas: { tiempo_objetivo_min: 240, sesion_larga_min: "120_a_180" } });
    expect(tiradaLarga(e, 240, ritmoDeCarrera(e, P), parametrosCon({ R8: { tirada_larga_min_pct: 80 } })).corta).toBe(true);
  });
});

// R3 y R4 (la carga comida a comida y el desayuno del día D): carga-de-hidratos.test.ts.
describe("horaMenos", () => {
  it("cruzando la medianoche, null", () => {
    expect(horaMenos("01:00", 3)).toBeNull();
    expect(horaMenos("09:15", 2)).toBe("07:15");
  });
});

describe("R5 · afinamiento", () => {
  it("volumen −50 % (41–60), frecuencia −20 % como mucho; días por distancia EXTRAPOLADOS", () => {
    const a = afinamiento(entrada(), P);
    expect(a).toMatchObject({ aplica: true, dias: { min: 14, max: 21 }, recorte_volumen_pct: 50, recorte_volumen_rango_pct: { min: 41, max: 60 }, recorte_frecuencia_max_pct: 20 });
    expect(a).toMatchObject({ regla: "R5", grado: "ausente", extrapolado: true, propuesta: true });
    expect(afinamiento(entrada({ distancia: "half_marathon" }), P).dias).toEqual({ min: 7, max: 10 });
    expect(afinamiento(entrada({ distancia: "70.3" }), P).dias).toEqual({ min: 10, max: 14 });
    expect(afinamiento(entrada({ distancia: "custom" }), P).aplica).toBe(false);
  });

  it("si faltan menos días que el más corto, ya está dentro", () => {
    expect(afinamiento(entrada({ hoy: "2027-02-08" }), P).ya_dentro).toBe(true);
    expect(afinamiento(entrada({ hoy: "2027-02-07" }), P).ya_dentro).toBe(false);
  });
});

describe("R6 · aclimatación al calor (desde la climatología y solo si pide antelación)", () => {
  it("con la máxima típica en el umbral, de D-21 a D-8", () => {
    expect(aclimatacionAlCalor(entrada({ clima: tipico(25) }), P)).toMatchObject({ aplica: true, motivo: "calor_tipico", desde_dia: -21, hasta_dia: -8, dias: { min: 7, ideal: 14 } });
    expect(aclimatacionAlCalor(entrada({ clima: tipico(24.9) }), P)).toMatchObject({ aplica: false, motivo: "fresco" });
    expect(aclimatacionAlCalor(entrada({ clima: null }), P).motivo).toBe("sin_clima");
    expect(aclimatacionAlCalor(entrada({ clima: tipico(null) }), P).motivo).toBe("sin_clima");
  });

  it("sin margen (menos de 7 días) no se propone; con 10 días, «tarde»", () => {
    expect(aclimatacionAlCalor(entrada({ clima: tipico(30), hoy: "2027-02-15" }), P).motivo).toBe("sin_margen");
    expect(aclimatacionAlCalor(entrada({ clima: tipico(30), hoy: "2027-02-11" }), P)).toMatchObject({ desde_dia: -21, tarde: true });
  });

  it("con la previsión (D-7) solo avisa si viene calor: ya no hay antelación", () => {
    expect(aclimatacionAlCalor(entrada({ clima: prevision(20) }), P)).toMatchObject({ aplica: true, motivo: "calor_previsto_tarde", desde_dia: null });
    expect(aclimatacionAlCalor(entrada({ clima: prevision(19.9) }), P).aplica).toBe(false);
  });
});

describe("R7 · ritmo: UNA meta ± la banda (decisión del dueño, 1-dic)", () => {
  /** La meta de la marca: el centro de Riegel 1,06–1,08 (con +10 min en maratón). */
  const centro = (a: number, b: number) => Math.round((a + b) / 2);

  it("con marca: el centro de Riegel 1,06–1,08 ± 60 s, hasta la media", () => {
    const r = ritmoDeCarrera(entrada({ distancia: "half_marathon", respuestas: { marca_distancia: "10k", marca_s: 2700 } }), P);
    const meta = centro(riegel(2700, 10000, 21097.5, 1.06), riegel(2700, 10000, 21097.5, 1.08));
    expect(r).toMatchObject({ aplica: true, origen: "marca", objetivo_s: meta, tiempo_s: { rapido: meta - 60, lento: meta + 60 } });
    expect(r.incertidumbre_min).toBeNull();
    expect(r.tramos.map((t) => t.tramo)).toEqual(["primera_mitad", "segunda_mitad"]);
  });

  it("maratón: el centro entre Riegel 1,06 y el mayor de 1,08 y +10 min, con ±15 min dicho", () => {
    const r = ritmoDeCarrera(entrada({ respuestas: { marca_distancia: "media", marca_s: 6300 } }), P);
    const rapido = riegel(6300, 21097.5, 42195, 1.06);
    expect(r.objetivo_s).toBe(centro(rapido, Math.max(riegel(6300, 21097.5, 42195, 1.08), rapido + 600)));
    expect(r.incertidumbre_min).toBe(15);
    expect(r.frenazo_tipico_pct).toEqual({ min: 11.7, max: 15.6 });
  });

  it("con objetivo, la meta ES el objetivo ± `banda_objetivo_s`; sin nada, no hay ritmo; nunca desde el umbral", () => {
    const r = ritmoDeCarrera(entrada({ respuestas: { tiempo_objetivo_min: 240 } }), P);
    expect(r).toMatchObject({ origen: "objetivo", objetivo_s: 14400, tiempo_s: { rapido: 14340, lento: 14460 } });
    expect(r.regla).toBe("R7");
    const ancha = ritmoDeCarrera(entrada({ respuestas: { tiempo_objetivo_min: 240 } }), parametrosCon({ R7: { banda_objetivo_s: 180 } }));
    expect(ancha.tiempo_s).toEqual({ rapido: 14220, lento: 14580 });
    expect(P.R7.banda_objetivo_s.rango_editable).toEqual({ min: 0, max: 600 });
    expect(ritmoDeCarrera(entrada(), P)).toMatchObject({ aplica: false, motivo: "sin_marca_ni_objetivo", tiempo_s: null });
    expect(ritmoDeCarrera(entrada({ distancia: "ironman", deporte: "triathlon" }), P).motivo).toBe("triatlon");
  });

  /*
   * Doctrina del dueño (29-nov y 1-dic): con objetivo, la meta es el OBJETIVO en los dos
   * sentidos; la marca solo avisa, con el mismo umbral en los dos: los extremos de su
   * rango (media 1:45 → maratón 3:38:55–3:48:55).
   */
  const objetivo = (min: number) => ({ origen: "objetivo", objetivo_s: min * 60, tiempo_s: { rapido: min * 60 - 60, lento: min * 60 + 60 } });

  it("objetivo MÁS LENTO que la marca: la meta es el objetivo, con aviso", () => {
    const r = ritmoDeCarrera(entrada({ respuestas: { marca_distancia: "media", marca_s: 6300, tiempo_objetivo_min: 240 } }), P);
    expect(r).toMatchObject(objetivo(240));
    expect(r.tramos[0].s_km).toEqual({ rapido: Math.round(14340 / 42.195), lento: Math.round(14460 / 42.195) });
    expect(r.objetivo_mas_lento_que_la_marca).toBe(true);
    expect(r.objetivo_mas_rapido_que_la_marca).toBe(false);
  });

  it("objetivo MÁS RÁPIDO que la marca (poco realista): la meta sigue siendo el objetivo, con el aviso de siempre", () => {
    const r = ritmoDeCarrera(entrada({ respuestas: { marca_distancia: "media", marca_s: 6300, tiempo_objetivo_min: 210 } }), P);
    expect(r).toMatchObject(objetivo(210));
    expect(r.objetivo_mas_rapido_que_la_marca).toBe(true);
    expect(r.objetivo_mas_lento_que_la_marca).toBe(false);
  });

  it("objetivo dentro del rango de la marca: va al objetivo y no avisa de nada", () => {
    const r = ritmoDeCarrera(entrada({ respuestas: { marca_distancia: "media", marca_s: 6300, tiempo_objetivo_min: 225 } }), P);
    expect(r).toMatchObject(objetivo(225));
    expect(r.objetivo_mas_rapido_que_la_marca).toBe(false);
    expect(r.objetivo_mas_lento_que_la_marca).toBe(false);
  });

  it("sin objetivo y con marca, la meta de la marca; sin nada, no hay ritmo; ningún aviso", () => {
    const r = ritmoDeCarrera(entrada({ respuestas: { marca_distancia: "media", marca_s: 6300 } }), P);
    expect(r.origen).toBe("marca");
    expect(r.objetivo_mas_rapido_que_la_marca).toBe(false);
    expect(r.objetivo_mas_lento_que_la_marca).toBe(false);
    const nada = ritmoDeCarrera(entrada(), P);
    expect(nada).toMatchObject({ aplica: false, origen: null, objetivo_mas_rapido_que_la_marca: false, objetivo_mas_lento_que_la_marca: false });
  });

  it("calor: solo con la PREVISIÓN, a ≤ 7 días y con WBGT > 15; mueve la meta de la MARCA (el medio de 0,3–0,4 % por °C), no el objetivo", () => {
    const base = { respuestas: { marca_distancia: "media" as const, marca_s: 6300 } };
    const sin = ritmoDeCarrera(entrada(base), P).objetivo_s!;
    const con = ritmoDeCarrera(entrada({ ...base, clima: prevision(25), hoy: "2027-02-14" }), P);
    expect(con.ajuste_calor).toEqual({ wbgt_c: 25, pct: { min: 3, max: 4 } });
    expect(Math.abs(con.objetivo_s! - sin * 1.035)).toBeLessThanOrEqual(1);
    // Con objetivo: la meta es el objetivo; el calor solo avisa.
    const obj = ritmoDeCarrera(entrada({ respuestas: { tiempo_objetivo_min: 240 }, clima: prevision(25), hoy: "2027-02-14" }), P);
    expect(obj).toMatchObject({ objetivo_s: 14400, ajuste_calor: { wbgt_c: 25, pct: { min: 3, max: 4 } } });
    expect(ritmoDeCarrera(entrada({ ...base, clima: prevision(25), hoy: "2027-02-13" }), P).ajuste_calor).toBeNull();
    expect(ritmoDeCarrera(entrada({ ...base, clima: prevision(15), hoy: "2027-02-14" }), P).ajuste_calor).toBeNull();
    // Nunca desde la climatología, aunque el mes sea caluroso.
    expect(ritmoDeCarrera(entrada({ ...base, clima: { ...tipico(35), wbgt_c: 30 }, hoy: "2027-02-14" }), P).ajuste_calor).toBeNull();
  });
});

describe("R9 · triatlón: bici y transición", () => {
  it("sin % de FTP por defecto: lo acuerda el entrenador", () => {
    expect(biciYTransicion(entrada({ distancia: "ironman", deporte: "triathlon" }), P)).toMatchObject({ aplica: true, pct_ftp: null, iv_max: null, primer_km_mas_lento_pct: 5 });
  });

  it("con el % que fija el entrenador, y su índice de variabilidad", () => {
    const P2 = parametrosCon({ R9: { pct_ftp: { ironman: { min: 65, max: 72 } } } });
    expect(biciYTransicion(entrada({ distancia: "ironman", deporte: "triathlon" }), P2)).toMatchObject({ pct_ftp: { min: 65, max: 72 }, iv_max: 1.05 });
    expect(biciYTransicion(entrada(), P).aplica).toBe(false);
  });
});

describe("R10 · clima típico y previsión", () => {
  it("el ajuste de ritmo solo con la previsión y dentro de los días de ajuste", () => {
    expect(climaDeLasReglas(entrada({ clima: prevision(20), hoy: "2027-02-14" }), P).ajuste_de_ritmo).toBe(true);
    expect(climaDeLasReglas(entrada({ clima: prevision(20), hoy: "2027-02-13" }), P).ajuste_de_ritmo).toBe(false);
    expect(climaDeLasReglas(entrada({ clima: tipico(20), hoy: "2027-02-14" }), P).ajuste_de_ritmo).toBe(false);
    // A D-20, lo típico; la previsión llega a D-15 (el horizonte desde el 3-dic).
    expect(climaDeLasReglas(entrada({ clima: tipico(20), hoy: "2027-02-01" }), P).dias_hasta_la_prevision).toBe(5);
  });
});

describe("R11 · cafeína: «hasta 200 mg» en toda la carrera, sin peso", () => {
  const si = { cafeina_quiere: "si", cafeina_probada: "si" } as const;
  it("con las dos respuestas en «sí»: solo adultos; si no se sabe, condicionada a serlo", () => {
    expect(cafeina(entrada({ respuestas: si }), P)).toMatchObject({ aplica: true, motivo: null, mg_max_toma: 200, antes_mg_max: 200, minutos_antes: 60, solo_si_adulto: false, grado: "moderada" });
    expect(cafeina(entrada({ respuestas: si, adulto: false }), P)).toMatchObject({ aplica: false, motivo: "menor", antes_mg_max: 0 });
    expect(cafeina(entrada({ respuestas: si, adulto: null }), P)).toMatchObject({ aplica: true, solo_si_adulto: true });
  });

  it("si falta una respuesta o dice que no, no hay cafeína (decisión del dueño 29-nov)", () => {
    expect(cafeina(entrada(), P)).toMatchObject({ aplica: false, motivo: "sin_respuesta" });
    expect(cafeina(entrada({ respuestas: { cafeina_quiere: "no", cafeina_probada: "si" } }), P)).toMatchObject({ aplica: false, motivo: "no_quiere" });
    expect(cafeina(entrada({ respuestas: { cafeina_quiere: "si", cafeina_probada: "no" } }), P)).toMatchObject({ aplica: false, motivo: "no_probada" });
    expect(cafeina(entrada({ respuestas: { cafeina_quiere: "si" } }), P)).toMatchObject({ aplica: false, motivo: "sin_respuesta" });
    // Menor manda sobre todo lo demás.
    expect(cafeina(entrada({ respuestas: { cafeina_quiere: "no" }, adulto: false }), P).motivo).toBe("menor");
  });

  it("los parámetros de TM son del entrenador: con su rango editable y el máximo entre tomas reutilizado de AV", () => {
    expect(P.TM.primera_toma_min).toMatchObject({ valor: 20, rango_editable: { min: 10, max: 45 } });
    expect(P.TM.cafeina_desde_fraccion).toMatchObject({ valor: 0.45, rango_editable: { min: 0.3, max: 0.9 } });
    expect(P.TM.punto_de_la_banda.valor).toBe(0.5);
    expect(P.TM.reserva_unidades.valor).toBe(1);
    expect("intervalo_max_min" in P.TM).toBe(false);
    expect(P.AV.hueco_largo_min.valor).toBe(45);
  });
});

describe("R12 · banderas sanitarias", () => {
  it("una frase fija, sin más", () => {
    expect(banderaSanitaria(P)).toEqual({ texto: "Esto conviene hablarlo con un profesional sanitario.", regla: "R12", grado: "alta" });
  });
});

describe("H1 · H2 · bandas de bebida y sodio (nunca L/h ni mg/h)", () => {
  it("menos de 60 min, nada que decir", () => {
    expect(bandaDeBebida(59, prevision(30), P)).toMatchObject({ banda: null, motivo: "menos_de_60_min" });
    expect(bandaDeBebida(60, prevision(17.9), P).banda).toBe("baja");
  });

  it("por WBGT de la previsión: 18 moderada, 23 alta", () => {
    expect(bandaDeBebida(120, prevision(18), P)).toMatchObject({ banda: "moderada", indice: "wbgt" });
    expect(bandaDeBebida(120, prevision(22.9), P).banda).toBe("moderada");
    expect(bandaDeBebida(120, prevision(23), P).banda).toBe("alta");
  });

  it("sin WBGT, por la máxima típica: 20 moderada, 27 alta; sin clima, sin datos", () => {
    expect(bandaDeBebida(120, tipico(19.9), P)).toMatchObject({ banda: "baja", indice: "aire_max" });
    expect(bandaDeBebida(120, tipico(20), P).banda).toBe("moderada");
    expect(bandaDeBebida(120, tipico(27), P).banda).toBe("alta");
    expect(bandaDeBebida(120, null, P)).toMatchObject({ banda: null, motivo: "sin_datos" });
  });

  it("sodio: al gusto salvo en sesión larga (≥ 240 min) con bebida moderada o alta", () => {
    const alta = bandaDeBebida(300, prevision(25), P);
    expect(bandaDeSodio(239, alta, P).banda).toBe("baja");
    expect(bandaDeSodio(240, alta, P)).toMatchObject({ banda: "alta", regla: "H2" });
    expect(bandaDeSodio(300, bandaDeBebida(300, prevision(19), P), P).banda).toBe("moderada");
    expect(bandaDeSodio(300, bandaDeBebida(300, prevision(10), P), P).banda).toBe("baja");
    expect(bandaDeSodio(30, bandaDeBebida(30, prevision(25), P), P)).toMatchObject({ banda: null, motivo: "menos_de_60_min" });
  });
});

describe("duración prevista", () => {
  it("objetivo, si no la marca, si no la típica (marcada como genérica)", () => {
    expect(duracionPrevista(entrada({ respuestas: { tiempo_objetivo_min: 230 } }), P, null)).toMatchObject({ min: 230, origen: "objetivo" });
    const r = ritmoDeCarrera(entrada({ respuestas: { marca_distancia: "media", marca_s: 6300 } }), P);
    expect(duracionPrevista(entrada(), P, r).origen).toBe("marca");
    expect(duracionPrevista(entrada(), P, null)).toMatchObject({ min: 270, origen: "tipica", grado: "muy_baja", propuesta: true });
  });
});
