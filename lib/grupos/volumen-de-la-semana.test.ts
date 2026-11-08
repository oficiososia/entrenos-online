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

  it("sin su frecuencia, ninguna sesión nueva: suben el LARGO y los rodajes (4-nov-2026, el juez ciego de la ronda 3)", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.13) })!;
    expect(v.propuestas.some((p) => p.tipo === "nueva")).toBe(false);
    // Sus nados suben por su serie principal (una por paso); el largo de cada disciplina antes que sus cortos: la bici de
    // 170’ +15’ y la carrera de 65’ +5’.
    const rodajes = v.propuestas.flatMap((p) => (p.tipo === "rodaje" ? [p.id] : []));
    expect(rodajes.indexOf("s-bic")).toBeLessThan(rodajes.indexOf("m-bic"));
    expect(rodajes.indexOf("d-car")).toBeLessThan(rodajes.indexOf("l-car"));
    expect(v.propuestas.some((p) => p.tipo === "serie")).toBe(true);
  });

  it("cada disciplina va a SU objetivo (lo suyo del origen × la razón de su mapa), y lo que ya sobra no sube (ronda 4)", () => {
    // El mapa sube la carrera ×1,25 y deja la bici y el nado igual: solo la carrera.
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: { ...MAPA, carrera: MAPA.carrera * 1.25 } })!;
    // (Llevado al objetivo total: el nado y la bici guardan su proporción y la carrera gana su parte.)
    const o = v.resumen.objetivoPorDisciplina!;
    expect(o.natacion! / o.ciclismo!).toBeCloseTo(179 / 360, 3);
    expect(o.carrera! / o.ciclismo!).toBeGreaterThan((195 / 360) * 1.2);
    expect(v.propuestas.length).toBeGreaterThan(0);
    expect(v.propuestas.every((p) => (p.tipo === "rodaje" || p.tipo === "serie" ? SEMANA.find((x) => x.id === p.id)!.disciplina === "carrera" : true))).toBe(true);
  });

  it("subiendo, UN grano por sesión y semana (`granosPorSesion`, ronda 4: «180’→210’ son dos granos»)", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.25) })!;
    for (const p of v.propuestas) if (p.tipo === "rodaje") expect(p.deltaS).toBeLessThanOrEqual(p.id.endsWith("bic") ? 900 : 300);
  });

  it("si aun así no llega: UNA sesión hermana de la disciplina que tiene menos de las que él suele poner, el día sin ella ni largo", () => {
    const v = volumenDeLaSemana({
      copias: SEMANA,
      origen: SEMANA,
      horasOrigen: MAPA,
      // Al nado le falta mucho (×1,5), y él pone 5 nados en una semana cargada; esta tiene 4.
      horasDestino: { ...sube(1.13), natacion: MAPA.natacion * 1.5 },
      frecuencia: { natacion: 5, ciclismo: 3, carrera: 4 },
    })!;
    const nueva = v.propuestas.find((p) => p.tipo === "nueva");
    // Nado: la hermana de duración mediana (45’), el martes (sin nado ni largo, con una sola sesión).
    expect(nueva).toMatchObject({ tipo: "nueva", disciplina: "natacion", dia: 2, duracionS: 45 * 60 });
    expect(["l-nad", "x-nad"]).toContain((nueva as { hermana: string }).hermana);
    // Antes, el largo y los rodajes, sin pasarse (su techo medido no deja cerrarlo del todo); la nueva, la última.
    expect(v.propuestas.at(-1)!.tipo).toBe("nueva");
    expect(v.propuestas.filter((p) => p.tipo === "rodaje").map((p) => (p.tipo === "rodaje" ? p.id : "")).sort()).toEqual(["d-car", "l-car", "m-bic", "s-bic", "v-car"]);
    // La nueva puede pasar el objetivo hasta su tolerancia (±3 %: «en el objetivo»), no más.
    expect(v.resumen.propuestaS).toBeLessThanOrEqual(v.resumen.objetivoS * 1.03);
    expect(v.resumen.propuestaS).toBeGreaterThan(v.resumen.progresadaS + 45 * 60);
  });

  it("por debajo del objetivo, AUNQUE sea dentro de la tolerancia, suben el largo y los rodajes sin pasarse (29-oct-2026)", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.02) })!;
    // Faltan ~15’, repartidos: cada disciplina contra lo SUYO, sin pasarse más que su tolerancia, y nada se quita.
    expect(v.propuestas.some((p) => p.tipo === "quitar")).toBe(false);
    expect(v.resumen.propuestaS).toBeLessThanOrEqual(v.resumen.objetivoS * 1.03);
    
  });

  it("por encima del objetivo, dentro de la tolerancia, no se toca nada", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(0.99) })!;
    expect(v.propuestas).toEqual([]);
  });

  it("el largo y los cortos en su grano, repartidos y dentro de su techo medido (el largo, también de su banda)", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.25) })!;
    // Carrera corta: +20 % de 40’ = 48’ → +5’ (50’ se pasa). Bici corta: +25 % de 90’ = 112,5’ → +15’.
    // Carrera larga: +10 % de 65’ = 71,5’ → +5’. Bici larga: +17 % (su banda) de 170’ = 198,9’ → +15’ (200’ se pasa).
    expect(v.propuestas.flatMap((p) => (p.tipo === "rodaje" ? [[p.id, p.deltaS, p.titulo]] : [])).sort()).toEqual([
      ["d-car", 300, "Carrera\n70'Z1"],
      ["l-car", 300, "Carrera\n45'Z1"],
      ["m-bic", 900, "Ciclismo\n105'Z1"],
      ["s-bic", 900, "Ciclismo\n185'Z1"],
      ["v-car", 300, "Carrera\n45'Z1"],
    ]);
  });

  it("una palanca por sesión: lo que ya subió (su serie, la regla) no lo vuelve a subir el volumen (4-nov-2026)", () => {
    const copias = SEMANA.map((x) => (x.id === "s-bic" ? { ...x, duracionS: 180 * 60, titulo: "Ciclismo\n180'Z1" } : x));
    const v = volumenDeLaSemana({ copias, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.25) })!;
    expect(v.propuestas.some((p) => p.tipo === "rodaje" && p.id === "s-bic")).toBe(false);
    expect(v.propuestas.some((p) => p.tipo === "rodaje" && p.id === "d-car")).toBe(true);
  });

  it("la primera semana de un bloque nuevo no se sube (doctrina #10, 4-nov-2026)", () => {
    const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.13), sinSubir: true })!;
    expect(v.propuestas).toEqual([]);
  });

  describe("bloque nuevo con su bloque anterior conocido: al PUNTO MEDIO de su base y su impacto (7-nov-2026)", () => {
    const origenS = SEMANA.reduce((n, x) => n + (["natacion", "ciclismo", "carrera"].includes(x.disciplina) ? (x.duracionS ?? 0) : 0), 0);
    it("el objetivo es base + 0,5 × (impacto − base), no la razón del mapa", () => {
      const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(0.93), sinSubir: true, bloqueNuevo: { baseS: origenS - 7200, impactoS: origenS } })!;
      expect(v.resumen).toMatchObject({ objetivoS: origenS - 3600, puntoMedio: { baseS: origenS - 7200, impactoS: origenS } });
    });
    it("se pasa de su punto medio: baja los rodajes en su grano, sin quitar ninguna sesión ni tocar la calidad", () => {
      const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(0.93), sinSubir: true, bloqueNuevo: { baseS: origenS - 7200, impactoS: origenS } })!;
      expect(v.propuestas.some((p) => p.tipo === "quitar")).toBe(false);
      expect(v.propuestas.some((p) => "id" in p && p.id === "x-car")).toBe(false);
      expect(v.propuestas.length).toBeGreaterThan(0);
      expect(v.propuestas.every((p) => p.tipo === "rodaje" && p.deltaS < 0)).toBe(true);
      expect(Math.abs(v.resumen.propuestaS - v.resumen.objetivoS)).toBeLessThanOrEqual(0.03 * v.resumen.objetivoS);
    });
    it("lo que su serie ya llevó al punto medio no lo vuelve a bajar el volumen", () => {
      const copias = SEMANA.map((x) => (x.id === "l-car" ? { ...x, duracionS: 35 * 60, titulo: "Carrera\n35'Z1" } : x));
      const v = volumenDeLaSemana({ copias, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(0.93), sinSubir: true, bloqueNuevo: { baseS: origenS - 7200, impactoS: origenS } })!;
      expect(v.propuestas.some((p) => "id" in p && p.id === "l-car")).toBe(false);
    });

    // Su respuesta del 7-nov-2026: tras una descarga la semana vuelve de verdad al punto medio (antes «no se sube»).
    it("si se queda corta (la N es la descarga), SUBE hasta su punto medio con sus palancas, sin pasarse", () => {
      const v = volumenDeLaSemana({ copias: SEMANA, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(0.93), sinSubir: true, bloqueNuevo: { baseS: origenS + 3600, impactoS: origenS + 7200 } })!;
      expect(v.resumen.objetivoS).toBe(origenS + 5400);
      expect(v.propuestas.length).toBeGreaterThan(0);
      expect(v.resumen.propuestaS).toBeGreaterThan(v.resumen.progresadaS);
      expect(v.resumen.propuestaS).toBeLessThanOrEqual(v.resumen.objetivoS * 1.03);
    });

    it("su sesión del IMPACTO (`referencias`) es su tope: nada sube por encima de ella (doctrina #10, ronda 4b)", () => {
      // La N (descarga) dejó el largo de bici en 120’; a la bici le falta (su punto medio va por encima).
      const recortada = SEMANA.map((x) => (x.id === "s-bic" ? { ...x, duracionS: 120 * 60, titulo: "Ciclismo\n120'Z1" } : x));
      const args = { copias: recortada, origen: recortada, horasOrigen: MAPA, horasDestino: sube(0.93), sinSubir: true, bloqueNuevo: { baseS: origenS + 3600, impactoS: origenS + 7200 } };
      const delta = (v: ReturnType<typeof volumenDeLaSemana>) => v!.propuestas.flatMap((p) => (p.tipo === "rodaje" && p.id === "s-bic" ? [p.deltaS] : []))[0] ?? 0;
      // Con su impacto en 170’, +15’ (un grano); con su impacto en 120’ (no subió en el bloque), no sube.
      expect(delta(volumenDeLaSemana({ ...args, referencias: new Map([["s-bic", s("s-bic", 6, "ciclismo", 170, "Ciclismo\n170'Z1")]]) }))).toBe(900);
      expect(delta(volumenDeLaSemana({ ...args, referencias: new Map([["s-bic", s("s-bic", 6, "ciclismo", 120, "Ciclismo\n120'Z1")]]) }))).toBe(0);
    });

    it("un registro que sube cuenta lo que ESCRIBE (`32'31\"Z1` +5’ → 40’: +449 s, no los 300 pedidos; ronda 4b)", () => {
      const reg = [{ ...s("l-car", 1, "carrera", 32, `Carrera\n32'31"Z1`), duracionS: 1951 }, s("m-bic", 2, "ciclismo", 90, "Ciclismo\n90'Z1")];
      const v = (k: number) => volumenDeLaSemana({ copias: reg, origen: reg, horasOrigen: { carrera: 1, ciclismo: 1.5 }, horasDestino: { carrera: k, ciclismo: 1.5 } })!;
      // +449 s son +23 %, sobre el techo de una carrera corta (+20 %): no sube (con los 300 pedidos, cabía y escribía 40’).
      expect(v(1.3).propuestas.some((x) => x.tipo === "rodaje" && x.id === "l-car")).toBe(false);
    });
  });

  it("un corto que ya subió por su serie no lo vuelve a subir el volumen (una palanca por sesión; su techo es sobre el ORIGEN)", () => {
    // El lunes ya va a 45’ (su racha desde 40’).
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

describe("volumenDeLaSemana — el techo de un rodaje es el de lo que ESCRIBE, no el de su hueco (2-nov-2026)", () => {
  it("«25’ continuos tras la fuerza» en un hueco de 50’ sube como mucho a 30’ (+20 %), no a 35’", () => {
    const tras = "Carrera\n25' cotinuos despues de cada bloque de fuerza";
    const semana = [s("l-car", 1, "carrera", 50, tras), s("x-car", 3, "carrera", 40, "Carrera\n16'Z1 3x1'Z5/1'Z1 10'Z1")];
    const r = volumenDeLaSemana({ copias: semana, origen: semana, horasOrigen: { carrera: 1.5 }, horasDestino: { carrera: 1.75 } })!;
    const rodaje = r.propuestas.find((x) => x.tipo === "rodaje");
    expect(rodaje).toMatchObject({ id: "l-car", deltaS: 300 });
    expect(rodaje && "titulo" in rodaje ? rodaje.titulo : "").toContain("30'");
  });
});

describe("volumenDeLaSemana — ni relleno ni recortes en una carga (2-nov-2026, el juez ciego)", () => {
  it("la sesión nueva de bici o carrera es un rodaje de UNA pieza: nunca la calidad, el regenerativo «muy suave» ni el rodaje con progresivos", () => {
    const semana = [
      s("cal", 1, "carrera", 41, "Carrera\n5'Z1 12x1' Z4/1' suave 10'Z1"),
      s("reg", 2, "carrera", 45, "Carrera\nmuy suave"),
      s("pro", 3, "carrera", 47, "Carrera\n30' suaves 6x40\" progresivos 5' suaves"),
      s("rod", 5, "carrera", 40, "Carrera\n40'Z1"),
    ];
    expect(hermanaDe(semana, "carrera")!.id).toBe("rod");
    expect(hermanaDe(semana.filter((x) => x.id !== "rod"), "carrera")).toBeNull();
    // Ni la carrera que va pegada a la fuerza (su hueco de 50’ lleva 25’ escritos): no es una sesión por sí sola.
    const conFuerza = [s("fza", 1, "carrera", 50, "Carrera\n25' cotinuos despues de cada bloque de fuerza"), s("rod", 5, "carrera", 40, "Carrera\n40'Z1")];
    expect(hermanaDe(conFuerza, "carrera")!.id).toBe("rod");
    expect(hermanaDe(conFuerza.slice(0, 1), "carrera")).toBeNull();
  });

  it("una semana que SUBE (factor ≥ 1) no baja rodajes ni quita sesiones aunque la progresión se pase del objetivo", () => {
    const copias = SEMANA.map((x) => (x.id === "s-bic" ? { ...x, duracionS: 240 * 60, titulo: "Ciclismo\n240'Z1" } : x));
    const v = volumenDeLaSemana({ copias, origen: SEMANA, horasOrigen: MAPA, horasDestino: sube(1.02) })!;
    // Nada baja ni se quita; la bici, que se pasa, no se toca; lo que le falta al nado y a la carrera sí sube (ronda 4b:
    // cada disciplina contra SU objetivo).
    expect(v.propuestas.some((p) => p.tipo === "quitar" || ("deltaS" in p && p.deltaS < 0))).toBe(false);
    expect(v.propuestas.some((p) => "id" in p && p.id.endsWith("bic"))).toBe(false);
  });
});

describe("volumenDeLaSemana — el nado también tiene palanca (ronda 3b, 4-nov-2026)", () => {
  it("si faltan horas de nado: una repetición de la serie principal del nado más largo que quepa en su techo (+17 %)", () => {
    const semana = [s("l-nad", 1, "natacion", 45, "Natación\n6x100 Z2"), s("v-nad", 5, "natacion", 47, "Natación\n4x150 Z2"), s("d-car", 7, "carrera", 65, "Carrera\n65'Z1")];
    const v = volumenDeLaSemana({ copias: semana, origen: semana, horasOrigen: { natacion: 1.53, carrera: 1.08 }, horasDestino: { natacion: 1.8, carrera: 1.08 } })!;
    // El de 47’ (4x150 → 5x150 es +25 %) no cabe; el de 45’ (6x100 → 7x100, +16,7 %) sí.
    expect(v.propuestas[0]).toMatchObject({ tipo: "serie", id: "l-nad", titulo: "Natación\n7x100 Z2" });
    expect(v.resumen.propuestaS).toBeLessThanOrEqual(v.resumen.objetivoS);
  });

  it("el ritmo de nado de la semana solo cuenta los nados que se creen (un 3 s/m de TP mal puesto, fuera)", () => {
    expect(ritmoDelNado([{ disciplina: "natacion", duracionPedidaS: 2700, distanciaPedidaM: 3000 }, { disciplina: "natacion", duracionPedidaS: 9000, distanciaPedidaM: 3000 }])).toBe(0.9);
  });

  it("un TEST no se duplica ni se quita: la única definición, la de `esSesionDeTest` («PRUEBA 3»)", () => {
    const semana = [s("pru", 3, "carrera", 50, "Carrera · PRUEBA 3\n4KM Z4"), s("rod", 5, "carrera", 40, "Carrera\n40'Z1")];
    expect(hermanaDe(semana, "carrera")!.id).toBe("rod");
  });
});

describe("volumenDeLaSemana — un paso cada vez, a la que más falta (ronda 4c, los jueces del AJUSTE)", () => {
  it("el nado sube por su serie principal (Z2 o más), nunca por un calentamiento Z1; y tras dos nados, un grano de bici va antes", () => {
    const semana = [
      s("n1", 1, "natacion", 60, "Natación\n8x100/10\" Z1 12x100/10\" BR PA Z2 200Z1"),
      s("n2", 2, "natacion", 55, "Natación\n10x100/15\" Z2"),
      s("n3", 3, "natacion", 50, "Natación\n9x100/10\" Z2"),
      s("n4", 4, "natacion", 45, "Natación\n6x300 PN tabla técnica"),
      s("b1", 5, "ciclismo", 90, "Ciclismo\n90'Z1"),
    ];
    const v = volumenDeLaSemana({ copias: semana, origen: semana, horasOrigen: { natacion: 3.5, ciclismo: 1.5 }, horasDestino: { natacion: 4.2, ciclismo: 1.8 } })!;
    const ids = v.propuestas.map((p) => ("id" in p ? p.id : p.tipo));
    // El de 60’ sube su 12x100 Z2 (no los 8x100 Z1 de calentar); la técnica sin zona nunca; y la bici también recibe su grano.
    expect(v.propuestas.find((p) => "id" in p && p.id === "n1")).toMatchObject({ titulo: expect.stringContaining('13x100/10" BR PA Z2') });
    expect(ids).not.toContain("n4");
    expect(ids).toContain("b1");
  });
});

describe("volumenDeLaSemana — tras una descarga, lo del bloque no se recorta (ronda 4c, los jueces del C29)", () => {
  it("una sesión que viene del bloque (su referencia es la del impacto, otra) no baja aunque su disciplina se pase; una de la N sin bloque, sí", () => {
    const copias = [s("bloque:i-bic", 3, "ciclismo", 75, "Ciclismo\n75'Z1"), s("n-bic", 5, "ciclismo", 90, "Ciclismo\n90'Z1"), s("n-nad", 1, "natacion", 45, "Natación\n6x100 Z1")];
    const origen = [s("n-bic", 5, "ciclismo", 90, "Ciclismo\n90'Z1"), s("n-nad", 1, "natacion", 45, "Natación\n6x100 Z1")];
    const v = volumenDeLaSemana({
      copias,
      origen,
      horasOrigen: { ciclismo: 1, natacion: 1 },
      horasDestino: { ciclismo: 1, natacion: 1 },
      sinSubir: true,
      bloqueNuevo: { baseS: 9000, impactoS: 9000, porDisciplina: { ciclismo: { baseS: 6300, impactoS: 6300 }, natacion: { baseS: 2700, impactoS: 2700 } } },
      referencias: new Map([["bloque:i-bic", s("i-bic", 3, "ciclismo", 75, "Ciclismo\n75'Z1")]]),
    })!;
    const bajadas = v.propuestas.flatMap((p) => (p.tipo === "rodaje" && p.deltaS < 0 ? [p.id] : []));
    expect(bajadas).toContain("n-bic");
    expect(bajadas).not.toContain("bloque:i-bic");
  });
});

describe("volumenDeLaSemana — un grano solo si deja su disciplina MÁS CERCA de lo suyo (ronda 4d: C5, C16, C23)", () => {
  it("a la bici le faltan 2’: su grano de 15’ la dejaría 13’ por encima, más lejos que sin él; no se da", () => {
    const semana = [s("b1", 2, "ciclismo", 120, "Ciclismo\n120'Z1"), s("b2", 6, "ciclismo", 180, "Ciclismo\n180'Z1")];
    const v = volumenDeLaSemana({ copias: semana, origen: semana, horasOrigen: { ciclismo: 5 }, horasDestino: { ciclismo: 5 * (302 / 300) } })!;
    expect(v.propuestas).toEqual([]);
  });
  it("le faltan 10’: el grano de 15’ la deja a 5’ (más cerca que 10’), se da uno solo", () => {
    const semana = [s("b1", 2, "ciclismo", 120, "Ciclismo\n120'Z1"), s("b2", 6, "ciclismo", 180, "Ciclismo\n180'Z1")];
    const v = volumenDeLaSemana({ copias: semana, origen: semana, horasOrigen: { ciclismo: 5 }, horasDestino: { ciclismo: 5 * (310 / 300) } })!;
    expect(v.propuestas.filter((p) => p.tipo === "rodaje")).toHaveLength(1);
  });
});
