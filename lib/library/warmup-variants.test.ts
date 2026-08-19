/**
 * Las TRES VARIANTES: que los tamaños salgan de su histórico, que el nivel entre
 * antes que la variante, que la corta y la larga se salgan de la banda A
 * PROPÓSITO, y que una excepción sin motivo no se pueda elegir.
 *
 * Los casos son COORDENADAS REALES del catálogo (natación Z4/Z6 con volumen de
 * zona, carrera Z5, ciclismo Z1), no números inventados para que cuadren.
 */

import { describe, expect, it } from "vitest";

import {
  CRITERIO_DE_ELECCION,
  POLITICA_DE_RECORTE_POR_DEFECTO,
  PREGUNTA_ABIERTA_DEL_RECORTE,
  briefDeVariante,
  contextoDeVariante,
  declararEleccion,
  briefParaElPlanificador,
  opcionesParaElPlanificador,
  variantesDeCalentamiento,
  type PoliticaDeRecorte,
} from "@/lib/library/warmup-variants";
import {
  TAMANOS_MEDIDOS_DEL_HISTORICO,
  factorNivelCalentamiento,
  factoresDeVariante,
  minutosDeCalentamiento,
  objetivoConNivel,
  topeDeActivacion,
} from "@/lib/library/warmup-doctrine";

/** Bloque real: natación Z4, 2.000 m de principal, peldaño N5. */
const NADO_Z4 = {
  coord: { disciplineCode: "natacion" as const, mainZone: "Z4" },
  params: { mainAmount: 2000, levelN: 5 },
};

describe("los tres tamaños salen de su histórico, no del agente", () => {
  it("natación usa sus tres valores más repetidos: 1.200 / 1.600 / 2.400 m", () => {
    const m = TAMANOS_MEDIDOS_DEL_HISTORICO.natacion!;
    expect(m.modas).toEqual({ corta: 1200, media: 1600, larga: 2400 });
    // Los factores son esas modas divididas por su mediana global (1.600). Si
    // alguien recalibra las modas y se olvida de los factores, esto cae.
    expect(m.factores.corta).toBeCloseTo(m.modas.corta / m.mediana, 3);
    expect(m.factores.media).toBeCloseTo(m.modas.media / m.mediana, 3);
    expect(m.factores.larga).toBeCloseTo(m.modas.larga / m.mediana, 3);
  });

  it("carrera usa 900 / 1.200 / 1.380 s, y sus terciles dan lo mismo", () => {
    const m = TAMANOS_MEDIDOS_DEL_HISTORICO.carrera!;
    expect(m.modas).toEqual({ corta: 900, media: 1200, larga: 1380 });
    // En carrera las modas y las medianas de los tercios COINCIDEN: es el
    // contraste que hace creíbles los tres números.
    expect(m.terciles).toEqual(m.modas);
  });

  it("CICLISMO no tiene medida propia y lo DICE en vez de fingirla", () => {
    // n=12 no da para tres grupos. Se sirven los de carrera, marcados.
    expect(TAMANOS_MEDIDOS_DEL_HISTORICO.ciclismo).toBeUndefined();
    const f = factoresDeVariante("ciclismo");
    expect(f.medido).toBe(false);
    expect(f.medianaMedida).toBeNull();
    expect(f.procedencia).toContain("PENDIENTE");
    expect(f.factores).toEqual(TAMANOS_MEDIDOS_DEL_HISTORICO.carrera!.factores);
  });

  it("y ese aviso de que son prestados llega hasta la salida", () => {
    const v = variantesDeCalentamiento(
      { disciplineCode: "ciclismo", mainZone: "Z5" },
      { mainAmount: 3600, levelN: 5 },
    );
    expect(v.avisos.some((a) => a.includes("PENDIENTE"))).toBe(true);
  });
});

describe("el nivel entra ANTES que la variante, y la banda lo acota a él pero no a ella", () => {
  it("las tres se apoyan en el objetivo YA ajustado por nivel", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const ancla = objetivoConNivel({ min: 1300, objetivo: 1600, max: 2100 }, 5);
    expect(v.objetivoDelPeldano).toBe(ancla);
    expect(v.factorNivel).toBeCloseTo(factorNivelCalentamiento(5), 5);
    for (const x of v.variantes) {
      expect(x.objetivo).toBe(Math.round(ancla! * x.factor));
    }
  });

  it("N1 y N10 mueven las tres, no solo la media (su corrección del 2026-08-16)", () => {
    const n1 = variantesDeCalentamiento(NADO_Z4.coord, { mainAmount: 2000, levelN: 1 });
    const n10 = variantesDeCalentamiento(NADO_Z4.coord, { mainAmount: 2000, levelN: 10 });
    for (const t of ["corta", "media", "larga"] as const) {
      const a = n1.variantes.find((x) => x.tamano === t)!;
      const b = n10.variantes.find((x) => x.tamano === t)!;
      expect(b.objetivo).toBeGreaterThan(a.objetivo);
    }
  });

  it("el nivel NO saca a la media de la banda, pero la variante SÍ puede", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, { mainAmount: 2000, levelN: 10 });
    const media = v.variantes.find((x) => x.tamano === "media")!;
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    // La banda es suya y el nivel no la rompe.
    expect(media.objetivo).toBeLessThanOrEqual(2100);
    expect(media.bandaSuperada).toBeNull();
    // La variante sí — y ése es exactamente el punto («incluso más de 2.100»).
    expect(larga.objetivo).toBeGreaterThan(2100);
    expect(larga.bandaSuperada?.direccion).toBe("por_encima");
  });
});

describe("salirse de la banda es a propósito, y se declara", () => {
  it("la corta se sale por debajo y la larga por encima, las dos con motivo", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const corta = v.variantes.find((x) => x.tamano === "corta")!;
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    expect(corta.bandaSuperada?.direccion).toBe("por_debajo");
    expect(larga.bandaSuperada?.direccion).toBe("por_encima");
    for (const x of [corta, larga]) {
      expect(x.bandaSuperada!.motivo.length).toBeGreaterThan(20);
      expect(x.bandaSuperada!.motivo).toContain("a propósito");
    }
    expect(v.variantes.find((x) => x.tamano === "media")!.bandaSuperada).toBeNull();
  });

  it("cuando los topes las aplastan hasta dejarlas iguales, lo DICE", () => {
    // Bloque REAL: #413, carrera Z1 N1. Medido sobre los 502 bloques el
    // 2026-08-19, esto le pasa a 63 de ellos (27 de bici + 36 de carrera): la
    // banda Z1-Z2 (objetivo 450 s) por el factor de N1 cae bajo el suelo de
    // 480 s, y las tres salen a 480. Ofrecer «tres variantes» iguales sería
    // servir un dato parcial como si fuera el dato.
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z1" },
      { mainAmount: 3600, levelN: 1 },
    );
    expect(new Set(v.variantes.map((x) => x.objetivo)).size).toBe(1);
    expect(v.avisos.some((a) => a.includes("NO hay tres tamaños distintos"))).toBe(true);
  });

  it("y cuando SÍ son tres, no se avisa de nada de eso", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    expect(new Set(v.variantes.map((x) => x.objetivo)).size).toBe(3);
    expect(v.avisos.some((a) => a.includes("NO hay tres tamaños distintos"))).toBe(false);
  });

  it("los topes DUROS de la disciplina siguen mandando sobre la variante", () => {
    // El piso de 400 m de `umbral-natacion-z4.md` §5 NO es la banda: no se cruza.
    // Con la banda por zona más pequeña que hay (Z1-Z2 de bici/carrera, objetivo
    // 450 s) y el nivel más bajo, la corta cae por debajo del suelo de 480 s.
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z1" },
      { mainAmount: 3600, levelN: 1 },
    );
    const corta = v.variantes.find((x) => x.tamano === "corta")!;
    expect(corta.objetivo).toBe(480);
    expect(corta.avisos.some((a) => a.includes("piso absoluto"))).toBe(true);
  });
});

describe("la activación NO crece con el tamaño (la corrección de la literatura)", () => {
  it("las tres comparten el MISMO tope de trabajo duro", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const topes = new Set(v.variantes.map((x) => x.topeDeActivacion));
    expect(topes.size).toBe(1);
    // Y ese tope sale del objetivo POR DEFECTO del peldaño, no del de la larga.
    expect([...topes][0]).toBe(topeDeActivacion(v.objetivoDelPeldano));
  });

  it("la larga crece SOLO en rodaje: su tope es menor que el 15% de sí misma", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    // Si el denominador fuera la propia pieza (el fallo que se ha corregido),
    // el tope subiría con ella. Tiene que quedarse por debajo.
    expect(larga.topeDeActivacion!).toBeLessThan(larga.objetivo * 0.15);
    expect(larga.porQue).toContain("SUAVES");
  });
});

describe("los minutos: se dan cuando se saben y NO se estiman cuando no", () => {
  it("fuera del agua son exactos, porque la pieza ya se mide en segundos", () => {
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z5" },
      { mainAmount: 2400, levelN: 5 },
    );
    for (const x of v.variantes) {
      expect(x.minutos).toBe(Math.round(x.objetivo / 60));
    }
  });

  it("en natación sin ritmo son null (no cero, no inventados)", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    expect(v.variantes.every((x) => x.minutos === null)).toBe(true);
    expect(v.variantes[0].porQue).toContain("no consta el ritmo");
  });

  it("con ritmo sí se dan, y el N1 tarda MÁS que el N10 (el desajuste del informe)", () => {
    const n1 = variantesDeCalentamiento(NADO_Z4.coord, {
      mainAmount: 2000,
      levelN: 1,
      ritmoPor100S: 140, // 2:20/100, el ritmo ilustrativo del informe
    });
    const n10 = variantesDeCalentamiento(NADO_Z4.coord, {
      mainAmount: 2000,
      levelN: 10,
      ritmoPor100S: 75, // 1:15/100
    });
    const mediaN1 = n1.variantes.find((x) => x.tamano === "media")!;
    const mediaN10 = n10.variantes.find((x) => x.tamano === "media")!;
    // Menos METROS y más MINUTOS: es justo lo que el informe señala como el eje
    // mal medido, y ahora se puede ver en pantalla.
    expect(mediaN1.objetivo).toBeLessThan(mediaN10.objetivo);
    expect(mediaN1.minutos!).toBeGreaterThan(mediaN10.minutos!);
    expect(minutosDeCalentamiento(1300, "meters", 140)).toBe(30);
  });
});

describe("la media es la REFERENCIA; corta y larga son excepciones con motivo", () => {
  it("solo la media es referencia", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    expect(v.variantes.find((x) => x.tamano === "media")!.papel).toBe("referencia");
    expect(v.variantes.find((x) => x.tamano === "corta")!.papel).toBe("excepcion");
    expect(v.variantes.find((x) => x.tamano === "larga")!.papel).toBe("excepcion");
    expect(CRITERIO_DE_ELECCION.referencia).toBe("media");
  });

  it("una excepción SIN motivo no se puede declarar", () => {
    const sinMotivo = declararEleccion({ tamano: "larga" });
    expect(sinMotivo.eleccion).toBeNull();
    expect(sinMotivo.error).toContain("EXCEPCIÓN");
    const vacio = declararEleccion({ tamano: "corta", motivo: "   " });
    expect(vacio.eleccion).toBeNull();
  });

  it("con motivo sí, y el motivo viaja con ella", () => {
    const r = declararEleccion({ tamano: "larga", motivo: "fase de volumen" });
    expect(r.error).toBeNull();
    expect(r.eleccion).toEqual({ tamano: "larga", papel: "excepcion", motivo: "fase de volumen" });
  });

  it("la media no necesita motivo: es la de referencia", () => {
    const r = declararEleccion({ tamano: "media" });
    expect(r.error).toBeNull();
    expect(r.eleccion!.papel).toBe("referencia");
  });
});

describe("es determinista: la referencia de un bloque no cambia entre llamadas", () => {
  it("dos llamadas iguales dan exactamente lo mismo", () => {
    // Es lo que hace que la media pueda ser referencia de fatiga: si rotara
    // dentro del mismo bloque, la comparación semana a semana se perdería.
    const a = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const b = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    expect(opcionesParaElPlanificador(a)).toEqual(opcionesParaElPlanificador(b));
  });
});

describe("sin banda no se inventa un tamaño", () => {
  it("natación sin volumen de principal pregunta en vez de derivar", () => {
    const v = variantesDeCalentamiento(
      { disciplineCode: "natacion", mainZone: "Z4" },
      { mainAmount: null, levelN: 5 },
    );
    expect(v.status).toBe("sin_banda");
    expect(v.variantes).toEqual([]);
    expect(v.question).toBeTruthy();
  });
});

describe("lo que llega al que planifica lleva el criterio, no solo números", () => {
  it("cada opción dice su papel, su tamaño, por qué y para qué", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const ops = opcionesParaElPlanificador(v);
    expect(ops).toHaveLength(3);
    for (const o of ops) {
      expect(o.porQue.length).toBeGreaterThan(30);
      expect(o.paraQue.length).toBeGreaterThan(30);
      expect(o.unidad).toBe("m");
      expect(o.papel).toBe(o.tamano === "media" ? "referencia" : "excepcion");
    }
    expect(ops.find((o) => o.tamano === "larga")!.fueraDeBanda).toBe("por_encima");
  });

  it("el brief le dice que la media es la referencia y qué NO está medido", () => {
    const texto = briefParaElPlanificador(variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params));
    expect(texto).toContain("REFERENCIA");
    expect(texto).toContain("excepción, exige motivo");
    expect(texto).toContain("fase de la periodización");
    expect(texto).toContain("fatiga del atleta");
    // Y el coste de rotar, para que un agente no se invente que puede alternar.
    expect(texto).toContain("DOS ROTACIONES DISTINTAS");
    expect(texto).toContain("CUÁNDO SE ELIGE");
  });
});

/* ========================================================================== */
/* QUÉ PARTE CRECE Y CUÁL NO — la regla que un número no sabe expresar        */
/* ========================================================================== */

describe("la larga crece SOLO en rodaje: el tope de la parte intensa no se mueve", () => {
  it("las tres variantes comparten el MISMO tope de activación", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const topes = new Set(v.variantes.map((x) => x.topeDeActivacion));
    // Un tope calculado sobre el tamaño de CADA variante daría tres números
    // distintos, y la larga se llevaría más trabajo duro cuanto más creciera:
    // exactamente lo que Tomaras 2011 desaconseja.
    expect(topes.size).toBe(1);
    expect(topeDeActivacion(v.objetivoDelPeldano)).toBe([...topes][0]);
  });

  it("el brief de la LARGA prohíbe crecer en activación y dice por qué", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    const texto = briefDeVariante(contextoDeVariante(larga), "natacion", 1600);
    expect(texto).toMatch(/CRECE SOLO EN RODAJE SUAVE/);
    expect(texto).toMatch(/La ACTIVACIÓN NO CRECE con el tamaño/);
    expect(texto).toMatch(/Tomaras & MacIntosh 2011/);
    // Y el salto exacto, para que no «apunte» a ojo.
    expect(texto).toMatch(new RegExp(`SUMAR ${larga.objetivo - 1600}`));
  });

  it("sin tamaño de partida NO se finge un salto", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    const texto = briefDeVariante(contextoDeVariante(larga), "natacion", null);
    expect(texto).toMatch(/no se ha podido medir, así que no se da el salto exacto/);
    expect(texto).not.toMatch(/SUMAR/);
  });
});

describe("de dónde recorta la CORTA es decisión suya, y las tres opciones caben", () => {
  const cortaDe = (politica: PoliticaDeRecorte) => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const corta = v.variantes.find((x) => x.tamano === "corta")!;
    return briefDeVariante(contextoDeVariante(corta, politica), "natacion", 1600);
  };

  it("el DEFECTO es el conservador, y se puede leer cuál es", () => {
    expect(POLITICA_DE_RECORTE_POR_DEFECTO).toBe("proporcional");
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.porDefecto).toBe(POLITICA_DE_RECORTE_POR_DEFECTO);
    expect(cortaDe("proporcional")).toMatch(/QUITA DEL RODAJE Y NO TOQUES LA ACTIVACIÓN/);
  });

  it("las tres políticas dan TRES instrucciones distintas, no un adorno", () => {
    const textos = (["proporcional", "quitar_activacion", "mas_activacion"] as const).map(cortaDe);
    expect(new Set(textos).size).toBe(3);
    expect(textos[1]).toMatch(/QUITA LA ACTIVACIÓN PRIMERO/);
    expect(textos[2]).toMatch(/QUITA RODAJE Y MANTÉN O SUBE LA ACTIVACIÓN/);
  });

  it("la pregunta abierta lleva LAS DOS procedencias, no una", () => {
    // Su planteamiento y el de la literatura se contradicen de frente: el código
    // guarda los dos con su origen en vez de elegir por él.
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.quitar_activacion).toMatch(/Tomaras & MacIntosh 2011/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.quitar_activacion).toMatch(/LITERATURA/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.mas_activacion).toMatch(/SUYA/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.mas_activacion).toMatch(/NO está medido/);
    // Y lo que NO está en disputa se dice aparte, para que no se mezcle.
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.loQueNoEstaEnDisputa).toMatch(/LARGA crece SOLO en rodaje/);
  });
});

describe("SU mecánica, no un factor — y la de bici/carrera no es la de piscina", () => {
  it("en natación la instrucción es quitar series y abrir la pausa", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const corta = v.variantes.find((x) => x.tamano === "corta")!;
    const texto = briefDeVariante(contextoDeVariante(corta), "natacion", 2400);
    expect(texto).toMatch(/`2x400` pasa a `1x400`/);
    expect(texto).toMatch(/Nunca dividas cada serie por un factor/);
    expect(texto).toMatch(/el soltar/);
  });

  it("en carrera se habla de APROXIMACIÓN y de la ENTRADA, sin nada de piscina", () => {
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z5" },
      { mainAmount: 2400, levelN: 5 },
    );
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    const texto = briefDeVariante(contextoDeVariante(larga), "carrera", 900);
    expect(texto).toMatch(/La APROXIMACIÓN NO CRECE con el tamaño/);
    expect(texto).toMatch(/Alarga la ENTRADA/);
    expect(texto).not.toMatch(/activación/i);
    expect(texto).not.toMatch(/el soltar/);
  });
});

describe("la MEDIA se presenta como referencia y pide no tocarla", () => {
  it("dice que si ya está en el tamaño se devuelve TAL CUAL, y por qué", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const media = v.variantes.find((x) => x.tamano === "media")!;
    const texto = briefDeVariante(contextoDeVariante(media), "natacion", media.objetivo);
    expect(texto).toMatch(/LA REFERENCIA de este bloque/);
    expect(texto).toMatch(/TÓCALA LO MÍNIMO/);
    expect(texto).toMatch(/dejarla en 0/);
    // El motivo, no solo la orden: es contra ella contra la que se lee la fatiga.
    expect(texto).toMatch(/se compara el pulso del calentamiento de una semana a otra/);
  });
});

describe("el contexto que viaja al agente lleva la procedencia y el permiso", () => {
  it("la larga viaja con su declaración de cruce, para que no la «corrijan»", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    const ctx = contextoDeVariante(larga);
    expect(ctx.bandaSuperada?.direccion).toBe("por_encima");
    expect(ctx.procedencia).toContain("63 calentamientos");
    expect(ctx.papel).toBe("excepcion");
    expect(ctx.unidad).toBe("m");
  });

  it("la política por defecto entra sola si no se pasa ninguna", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const corta = v.variantes.find((x) => x.tamano === "corta")!;
    expect(contextoDeVariante(corta).politicaDeRecorte).toBe(POLITICA_DE_RECORTE_POR_DEFECTO);
    expect(contextoDeVariante(corta, "mas_activacion").politicaDeRecorte).toBe("mas_activacion");
  });
});
