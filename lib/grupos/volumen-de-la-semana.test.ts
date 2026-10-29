import { describe, expect, it } from "vitest";

import { diaParaLaNueva, frecuenciaHabitual, hermanaDe, ritmoDelNado, volumenDeLaSemana, type SesionDelVolumen } from "./volumen-de-la-semana";

/**
 * El volumen de la semana: el objetivo sale de la proporción del mapa sobre lo
 * puesto en el origen, y lo que falta se cierra como él (una sesión hermana
 * primero, después los rodajes cortos); en la descarga, al revés.
 */

const s = (id: string, dia: number, disciplina: string, min: number, titulo: string | null = null): SesionDelVolumen => ({
  id,
  dia,
  disciplina,
  duracionS: min * 60,
  distanciaM: null,
  titulo,
  workoutId: titulo == null ? 1 : null,
});

// La semana del 19-oct de Adarraga, en pequeño: 4 nados, 3 bicis, 4 carreras.
const SEMANA: SesionDelVolumen[] = [
  s("l-car", 1, "carrera", 40, "Carrera\n40'Z1"),
  s("l-gym", 1, "gimnasio", 45, "Fuerza · circuito"),
  s("l-nad", 1, "natacion", 45, "Natación\n6x100 Z1"),
  s("m-bic", 2, "ciclismo", 90, "Ciclismo\n90'Z1"),
  s("x-car", 3, "carrera", 50, "Carrera\n16'Z1 3x1'Z5/1'Z1 10'Z1"),
  s("x-nad", 3, "natacion", 45, "Natación\n8x100 Z1"),
  s("j-bic", 4, "ciclismo", 100, "Ciclismo · RODILLO\n4x22' faciles."),
  s("j-nad", 4, "natacion", 42, "Natación\n12x50 Z1"),
  s("v-car", 5, "carrera", 40, "Carrera\n40'Z1"),
  s("v-nad", 5, "natacion", 47, "Natación\n4x150 Z1"),
  s("s-bic", 6, "ciclismo", 170, "Ciclismo\n170'Z1"),
  s("d-car", 7, "carrera", 65, "Carrera\n65'Z1"),
];
// Horas del mapa (sprint, base): 25 / 45 / 30.
const MAPA = { natacion: 3.08, ciclismo: 5.54, carrera: 3.69 };
const sube = (k: number) => ({ natacion: MAPA.natacion * k, ciclismo: MAPA.ciclismo * k, carrera: MAPA.carrera * k });

describe("volumenDeLaSemana", () => {
  it("el objetivo es lo puesto × la proporción del mapa (sin la fuerza); dentro de la tolerancia, ninguna sesión nueva", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.02) })!;
    expect(v.resumen.origenS).toBe((40 + 45 + 90 + 50 + 45 + 100 + 42 + 40 + 47 + 170 + 65) * 60);
    expect(v.resumen.factor).toBeCloseTo(1.02, 5);
    expect(v.propuestas.some((p) => p.tipo === "nueva")).toBe(false);
  });

  it("sin su frecuencia, la sesión nueva va a la disciplina que más horas pierde frente al mapa", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.13) })!;
    expect(v.propuestas.find((p) => p.tipo === "nueva")).toMatchObject({ disciplina: "carrera", dia: 2 });
  });

  it("si no llega: primero UNA sesión hermana de la disciplina que le falta según SU reparto, el día sin ella ni largo", () => {
    const v = volumenDeLaSemana({
      copias: SEMANA,
      origen: SEMANA,
      horasOrigen: MAPA,
      horasDestino: sube(1.13),
      // Él pone 5 nados en una semana cargada; esta tiene 4.
      frecuencia: { natacion: 5, ciclismo: 3, carrera: 4 },
    })!;
    const nueva = v.propuestas.find((p) => p.tipo === "nueva");
    // Nado: la hermana de duración mediana (45’), el martes (sin nado ni largo, con una sola sesión).
    expect(nueva).toMatchObject({ tipo: "nueva", disciplina: "natacion", dia: 2, duracionS: 45 * 60 });
    expect(["l-nad", "x-nad"]).toContain((nueva as { hermana: string }).hermana);
    // Y después los rodajes cortos, sin pasarse (su techo medido no deja cerrarlo del todo).
    expect(v.resumen.propuestaS).toBeLessThanOrEqual(v.resumen.objetivoS);
    expect(v.resumen.propuestaS).toBeGreaterThan(v.resumen.progresadaS + 45 * 60);
  });

  it("por debajo del objetivo, AUNQUE sea dentro de la tolerancia, suben los rodajes cortos sin pasarse (29-oct-2026)", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.02) })!;
    // Faltan ~15’: la bici (grano 15’) no cabe sin pasarse; las dos carreras de 40’, +5’ cada una (repartido).
    expect(v.propuestas.map((p) => (p.tipo === "rodaje" ? [p.id, p.deltaS] : p.tipo))).toEqual([
      ["l-car", 300],
      ["v-car", 300],
    ]);
    expect(v.resumen.propuestaS).toBeLessThanOrEqual(v.resumen.objetivoS);
    expect(v.resumen.propuestaS).toBeGreaterThan(v.resumen.progresadaS);
  });

  it("por encima del objetivo, dentro de la tolerancia, no se toca nada", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(0.99) })!;
    expect(v.propuestas).toEqual([]);
  });

  it("y lo que falte, subiendo los rodajes CORTOS en su grano (el largo no), repartidos y dentro de su techo medido", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.25) })!;
    // Carrera corta: +20 % de 40’ = 48’ → +5’ (50’ se pasa). Bici corta: +25 % de 90’ = 112,5’ → +15’.
    expect(v.propuestas.flatMap((p) => (p.tipo === "rodaje" ? [[p.id, p.deltaS, p.titulo]] : [])).sort()).toEqual([
      ["l-car", 300, "Carrera\n45'Z1"],
      ["m-bic", 900, "Ciclismo\n105'Z1"],
      ["v-car", 300, "Carrera\n45'Z1"],
    ]);
    expect(v.propuestas.some((p) => p.tipo === "rodaje" && (p.id === "d-car" || p.id === "s-bic"))).toBe(false);
  });

  it("el techo es sobre la sesión de ORIGEN: un corto que ya subió por su serie no pasa de su techo", () => {
    // El lunes ya va a 45’ (su racha desde 40’): con +20 %, 48’ como mucho; +5’ más se pasaría.
    const copias = SEMANA.map((x) => (x.id === "l-car" ? { ...x, duracionS: 45 * 60, titulo: "Carrera\n45'Z1" } : x));
    const v = volumenDeLaSemana({ copias, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.25) })!;
    expect(v.propuestas.some((p) => p.tipo === "rodaje" && p.id === "l-car")).toBe(false);
    expect(v.propuestas.some((p) => p.tipo === "rodaje" && p.id === "v-car")).toBe(true);
  });

  it("en la descarga, lo contrario: quita una suave de la que más se pasa y baja los rodajes", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(0.7) })!;
    const quitada = v.propuestas.find((p) => p.tipo === "quitar");
    expect(quitada).toBeTruthy();
    // Nunca la calidad (las series del miércoles).
    expect(v.propuestas.some((p) => "id" in p && p.id === "x-car")).toBe(false);
    expect(v.propuestas.filter((p) => p.tipo === "rodaje").every((p) => p.tipo === "rodaje" && p.deltaS < 0)).toBe(true);
    expect(v.resumen.propuestaS).toBeLessThan(v.resumen.progresadaS);
  });

  it("los días que ya pasaron no reciben nada", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.13), diasLibres: [6, 7] })!;
    expect(v.propuestas.some((p) => p.tipo === "nueva")).toBe(false);
  });

  it("sin horas del mapa o sin nada puesto, no hay objetivo", () => {
    expect(volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: {}, horasDestino: MAPA })).toBeNull();
    expect(volumenDeLaSemana({ copias: [], origen: [], horasOrigen: MAPA, horasDestino: MAPA })).toBeNull();
  });
});

describe("hermanaDe y diaParaLaNueva", () => {
  it("la hermana: la de duración mediana, ni el largo ni un test", () => {
    const conTest = [...SEMANA, s("t", 2, "carrera", 45, "Carrera\nTest 5 km")];
    expect(hermanaDe(conTest, "carrera")!.id).toMatch(/l-car|v-car|x-car/);
    expect(hermanaDe(conTest, "carrera")!.id).not.toBe("t");
    expect(hermanaDe(SEMANA, "remo")).toBeNull();
  });

  it("el día: sin esa disciplina ni largo; el de menos sesiones, y antes", () => {
    expect(diaParaLaNueva(SEMANA, "natacion", new Set([1, 2, 3, 4, 5, 6, 7]))).toBe(2);
    expect(diaParaLaNueva(SEMANA, "natacion", new Set([1, 3, 4, 5, 6, 7]))).toBeNull();
  });
});

describe("frecuenciaHabitual y ritmoDelNado", () => {
  it("su frecuencia: el P75 de sus semanas CARGADAS (las sueltas y las descargas fuera)", () => {
    const semanas = [
      { natacion: 5, ciclismo: 4, carrera: 4 },
      { natacion: 5, ciclismo: 3, carrera: 4 },
      { natacion: 4, ciclismo: 3, carrera: 4 },
      { natacion: 4, ciclismo: 3, carrera: 3 },
      // Una semana suelta (descarga): no cuenta.
      { natacion: 1, ciclismo: 0, carrera: 1 },
    ];
    expect(frecuenciaHabitual(semanas)).toEqual({ natacion: 5, ciclismo: 4, carrera: 4 });
    expect(frecuenciaHabitual([])).toBeNull();
  });

  it("el ritmo de nado de la semana: la mediana de sus nados con duración y distancia", () => {
    expect(
      ritmoDelNado([
        { disciplina: "natacion", duracionPedidaS: 2682, distanciaPedidaM: 3000 },
        { disciplina: "natacion", duracionPedidaS: 2496, distanciaPedidaM: 2800 },
        { disciplina: "carrera", duracionPedidaS: 2400, distanciaPedidaM: 8000 },
      ]),
    ).toBeCloseTo(2496 / 2800, 5);
    expect(ritmoDelNado([])).toBe(0.9);
  });
});
