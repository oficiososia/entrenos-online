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
  cosaDelPapel,
  CRITERIO_DE_ELECCION,
  LAS_CUATRO_COSAS,
  POLITICA_DE_RECORTE_POR_DEFECTO,
  PREGUNTA_ABIERTA_DEL_RECORTE,
  TOLERANCIA_DE_CUOTA_PP,
  briefDeVariante,
  comprobarPartesDeLaPieza,
  contextoDeVariante,
  declararEleccion,
  emparejarPartes,
  exencionesDeLaVariante,
  briefParaElPlanificador,
  opcionesParaElPlanificador,
  variantesDeCalentamiento,
  type PoliticaDeRecorte,
} from "@/lib/library/warmup-variants";
import { normalizarParaComparar } from "@/lib/ai/swim/warmup-understanding";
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

  it("el DEFECTO es el SUYO desde su corrección, y se puede leer cuál es", () => {
    expect(POLITICA_DE_RECORTE_POR_DEFECTO).toBe("proporcional");
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.porDefecto).toBe(POLITICA_DE_RECORTE_POR_DEFECTO);
    // 2026-08-19: antes decía «QUITA DEL RODAJE Y NO TOQUES LA ACTIVACIÓN».
    expect(cortaDe("proporcional")).toMatch(/TODO ENCOGE, LA ACTIVACIÓN TAMBIÉN — PERO NADA DESAPARECE/);
    expect(cortaDe("proporcional")).not.toMatch(/NO TOQUES LA ACTIVACIÓN/);
  });

  it("las tres políticas dan TRES instrucciones distintas, no un adorno", () => {
    const textos = (["proporcional", "quitar_activacion", "mas_activacion"] as const).map(cortaDe);
    expect(new Set(textos).size).toBe(3);
    expect(textos[1]).toMatch(/ENCOGE LA ACTIVACIÓN MÁS QUE EL RESTO/);
    expect(textos[2]).toMatch(/ENCOGE MÁS EL RODAJE QUE LA ACTIVACIÓN/);
  });

  it("la pregunta abierta lleva LAS TRES procedencias, no una", () => {
    // Su planteamiento y el de la literatura se contradicen de frente: el código
    // guarda los tres con su origen en vez de elegir por él.
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.quitar_activacion).toMatch(/Tomaras & MacIntosh 2011/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.quitar_activacion).toMatch(/LITERATURA/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.proporcional).toMatch(/SUYA/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.posturas.mas_activacion).toMatch(/NO está medido/);
    // Y lo que NO está en disputa se dice aparte, para que no se mezcle.
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.loQueNoEstaEnDisputa).toMatch(/NINGUNA de las tres variantes puede perder/);
  });

  it("el CAMBIO del 2026-08-19 queda escrito: qué era, qué es, y qué sigue abierto", () => {
    // Esto revisa una decisión anterior. Si no se escribe, dentro de un mes
    // parecerá que el código siempre pensó así.
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.cambio.fecha).toBe("2026-08-19");
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.cambio.queEra).toMatch(/activación se dejaba INTACTA/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.cambio.queEsAhora).toMatch(/NINGUNA parte desaparece/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.cambio.porQue).toMatch(/menos estímulo a veces/);
    // Y la contradicción con la literatura sigue A LA VISTA, sin resolver.
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.cambio.loQueSigueAbierto).toMatch(/Tomaras/);
    expect(PREGUNTA_ABIERTA_DEL_RECORTE.cambio.loQueSigueAbierto).toMatch(/ninguna se zanja desde el/);
  });
});

describe("SU mecánica, no un factor — y la de bici/carrera no es la de piscina", () => {
  it("en natación se encoge DENTRO de cada serie, sin quitar ninguna", () => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    const corta = v.variantes.find((x) => x.tamano === "corta")!;
    const texto = briefDeVariante(contextoDeVariante(corta), "natacion", 2400);
    expect(texto).toMatch(/`2x400\/10"` pasa a `1x400\/15"`/);
    expect(texto).toMatch(/NI QUITAS NI AÑADES SERIES/);
    expect(texto).toMatch(/CERO MATERIAL NUEVO/);
    // Lo que YA NO puede decir: era la frase que produjo el defecto.
    expect(texto).not.toMatch(/QUITA una serie entera/);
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
    expect(texto).toMatch(/ALARGA los tramos que ya están/);
    expect(texto).not.toMatch(/activación/i);
    expect(texto).not.toMatch(/el soltar/);
    // Y NO se le invita a inventar técnica, que fuera del agua casi no existe.
    expect(texto).toMatch(/casi ninguna trae técnica: NO la inventes/);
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

/* ========================================================================== */
/* Su corrección del 2026-08-19: nada desaparece, nada se inventa             */
/* ========================================================================== */

/**
 * SU ESCALERA DE LOS SÁBADOS, con las cuatro cosas que él nombró. Es la pieza
 * exacta sobre la que señaló el defecto, así que es la que se prueba.
 */
const ESCALERA = [
  { texto: '8x50/10" 1 Z1 - 1 25M25Z1', papel: "entrada", cantidad: 400 }, // rodaje + técnica
  { texto: '4x100/10". 75Z1-25DESC', papel: "tecnica", cantidad: 400 }, // técnica
  { texto: '4x200/15" 50Z2-150Z1', papel: "entrada", cantidad: 800 }, // volumen
  { texto: '2x400/10" 100Z1 - 100 prog Z3', papel: "activacion", cantidad: 800 }, // activación
] as const;

/** El descendiente de una serie suya, en la forma que espera el juez. */
const hijo = (de: (typeof ESCALERA)[number], texto: string, cantidad: number) => ({
  texto,
  procedeDe: de.texto,
  cantidad,
});

describe("las CUATRO cosas sobreviven a las tres variantes (su corrección del 2026-08-19)", () => {
  it("encoger DENTRO de cada serie deja las cuatro vivas y el reparto intacto", () => {
    // 2.400 → 1.200 m bajando repeticiones: exactamente su mecánica.
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '4x50/15" 1 Z1 - 1 25M25Z1', 200),
        hijo(ESCALERA[1], '2x100/15". 75Z1-25DESC', 200),
        hijo(ESCALERA[2], '2x200/20" 50Z2-150Z1', 400),
        hijo(ESCALERA[3], '1x400/15" 100Z1 - 100 prog Z3', 400),
      ],
      unidad: "m",
    });
    expect(juicio.cumple).toBe(true);
    expect(juicio.desaparecidas).toEqual([]);
    expect(juicio.inventados).toEqual([]);
    expect(juicio.desproporcionadas).toEqual([]);
    // Las cuotas ni se mueven: 16,7 / 16,7 / 33,3 / 33,3 en las dos.
    expect(juicio.partes.map((p) => p.desvioPp)).toEqual([0, 0, 0, 0]);
  });

  it("EL DEFECTO QUE ÉL SEÑALÓ: la corta que se quedó en 8x50 + 2x400 sale INVÁLIDA", () => {
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '8x50/10" 1 Z1 - 1 25M25Z1', 400),
        hijo(ESCALERA[3], '2x400/10" 100Z1 - 100 prog Z3', 800),
      ],
      unidad: "m",
    });
    expect(juicio.cumple).toBe(false);
    // La técnica y el volumen, por su nombre: no basta con decir «falló algo».
    expect(juicio.desaparecidas).toEqual(['4x100/10". 75Z1-25DESC', '4x200/15" 50Z2-150Z1']);
    expect(juicio.detalle).toMatch(/Han DESAPARECIDO 2 parte\(s\)/);
    expect(juicio.detalle).toMatch(/INVÁLIDA/);
  });

  it("EL OTRO DEFECTO: un `4x200Z1` que él no escribió sale como INVENTADO", () => {
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '8x50/10" 1 Z1 - 1 25M25Z1', 400),
        hijo(ESCALERA[1], '4x100/10". 75Z1-25DESC', 400),
        hijo(ESCALERA[2], '4x200/15" 50Z2-150Z1', 800),
        hijo(ESCALERA[3], '2x400/10" 100Z1 - 100 prog Z3', 800),
        { texto: "4x200Z1", procedeDe: null, cantidad: 800 },
      ],
      unidad: "m",
    });
    expect(juicio.cumple).toBe(false);
    expect(juicio.inventados).toEqual(["4x200Z1"]);
    expect(juicio.detalle).toMatch(/INVENTADO/);
  });

  it("el reparto se juzga: dejar la activación entera mientras el resto encoge SALTA", () => {
    // Es la política vieja llevada al extremo: 2.400 → 1.400 sacándolo todo del
    // rodaje. La activación pasa del 33% al 57% sin que nadie la haya tocado.
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '4x50/15" 1 Z1 - 1 25M25Z1', 200),
        hijo(ESCALERA[1], '2x100/15". 75Z1-25DESC', 200),
        hijo(ESCALERA[2], '1x200/20" 50Z2-150Z1', 200),
        hijo(ESCALERA[3], '2x400/10" 100Z1 - 100 prog Z3', 800),
      ],
      unidad: "m",
    });
    expect(juicio.cumple).toBe(false);
    expect(juicio.desaparecidas).toEqual([]);
    expect(juicio.desproporcionadas).toContain('2x400/10" 100Z1 - 100 prog Z3');
    expect(juicio.detalle).toMatch(/El reparto se ha roto/);
  });

  it("una serie partida en dos NO es material inventado", () => {
    // El diff de pantalla consume cada original una vez y marcaría el segundo
    // hijo como «añadido». Aquí eso sería acusar de inventar a quien no inventó.
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '4x50/15" 1 Z1', 200),
        hijo(ESCALERA[0], '4x50/15" 25M25Z1', 200),
        hijo(ESCALERA[1], '4x100/10". 75Z1-25DESC', 400),
        hijo(ESCALERA[2], '4x200/15" 50Z2-150Z1', 800),
        hijo(ESCALERA[3], '2x400/10" 100Z1 - 100 prog Z3', 800),
      ],
      unidad: "m",
    });
    expect(juicio.inventados).toEqual([]);
    expect(juicio.partes[0].descendientes).toBe(2);
    expect(juicio.partes[0].cantidadDespues).toBe(400);
    expect(juicio.cumple).toBe(true);
  });

  it("un tramo IDÉNTICO sin `procedeDe` se empareja igual (y no cuenta como nuevo)", () => {
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: ESCALERA.map((p) => ({ texto: p.texto, procedeDe: null, cantidad: p.cantidad })),
      unidad: "m",
    });
    expect(juicio.inventados).toEqual([]);
    expect(juicio.cumple).toBe(true);
  });

  it("comillas tipográficas y `×`: la clave de comparación las unifica", () => {
    // Su texto llega del catálogo con comillas raras; si la clave no las unifica,
    // TODAS las partes saldrían desaparecidas y todos los tramos inventados.
    const juicio = comprobarPartesDeLaPieza({
      antes: [{ texto: '8x50/10" Z1', papel: "entrada", cantidad: 400 }],
      despues: [{ texto: "4×50/15″ Z1", procedeDe: "8×50/10″ Z1", cantidad: 200 }],
      unidad: "m",
    });
    expect(juicio.desaparecidas).toEqual([]);
    expect(juicio.inventados).toEqual([]);
  });

  it("su clave de comparación NO se ha separado de la que usan los dos motores", () => {
    // La doctrina lleva una normalización LOCAL (para no arrastrar el SDK del
    // modelo a un módulo puro). Si alguien las separa, los emparejamientos
    // dejarían de coincidir en silencio y todo saldría «desaparecido».
    for (const s of ['8×50/10″ Z1', "4x100/10' Z2", "20'Z1  ·  6x40\"", "1 Z1 - 1 25M25Z1"]) {
      const porLaDoctrina = comprobarPartesDeLaPieza({
        antes: [{ texto: s, papel: "entrada", cantidad: 100 }],
        despues: [{ texto: normalizarParaComparar(s), procedeDe: null, cantidad: 100 }],
        unidad: "m",
      });
      expect(porLaDoctrina.desaparecidas).toEqual([]);
      expect(porLaDoctrina.inventados).toEqual([]);
    }
  });

  it("sin medida de alguna parte el reparto NO se aprueba: sale `null`", () => {
    const juicio = comprobarPartesDeLaPieza({
      antes: [
        { texto: "A", papel: "entrada", cantidad: null },
        { texto: "B", papel: "activacion", cantidad: 400 },
      ],
      despues: [
        { texto: "A'", procedeDe: "A", cantidad: null },
        { texto: "B'", procedeDe: "B", cantidad: 200 },
      ],
      unidad: "m",
    });
    expect(juicio.cumple).toBeNull();
    expect(juicio.detalle).toMatch(/no se ha podido juzgar/);
  });

  it("pero perder una parte es `false` aunque NO se hayan podido medir los metros", () => {
    const juicio = comprobarPartesDeLaPieza({
      antes: [
        { texto: "A", papel: "entrada", cantidad: null },
        { texto: "B", papel: "activacion", cantidad: null },
      ],
      despues: [{ texto: "A", procedeDe: "A", cantidad: null }],
      unidad: "m",
    });
    expect(juicio.cumple).toBe(false);
    expect(juicio.desaparecidas).toEqual(["B"]);
  });
});

describe("las dos exenciones se declaran, y ninguna abre la puerta a perder partes", () => {
  const ctx = (tamano: "corta" | "media" | "larga", politica: PoliticaDeRecorte) => {
    const v = variantesDeCalentamiento(NADO_Z4.coord, NADO_Z4.params);
    return contextoDeVariante(v.variantes.find((x) => x.tamano === tamano)!, politica);
  };
  const INTENSA = ['2x400/10" 100Z1 - 100 prog Z3'];

  it("la LARGA exime a la activación del REPARTO, pero no de existir", () => {
    const e = exencionesDeLaVariante(ctx("larga", "proporcional"), INTENSA, "natacion", null);
    expect(e.exentasDeCuota).toEqual(INTENSA);
    expect(e.exentasDeSupervivencia).toEqual([]);
    expect(e.motivoDeLaExencion).toMatch(/no crecer no es desaparecer/);
  });

  it("y con esa exención la larga que crece SOLO en rodaje sale limpia", () => {
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '12x50/10" 1 Z1 - 1 25M25Z1', 600),
        hijo(ESCALERA[1], '6x100/10". 75Z1-25DESC', 600),
        hijo(ESCALERA[2], '6x200/15" 50Z2-150Z1', 1200),
        hijo(ESCALERA[3], '2x400/10" 100Z1 - 100 prog Z3', 800),
      ],
      unidad: "m",
      exentasDeCuota: INTENSA,
      motivoDeLaExencion: "la activación de la larga no puede crecer",
    });
    expect(juicio.cumple).toBe(true);
    expect(juicio.detalle).toMatch(/Fuera del juicio de reparto a propósito/);
  });

  it("pero si la larga BORRA la activación, la exención no la salva", () => {
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '12x50/10" 1 Z1 - 1 25M25Z1', 600),
        hijo(ESCALERA[1], '6x100/10". 75Z1-25DESC', 600),
        hijo(ESCALERA[2], '6x200/15" 50Z2-150Z1', 1200),
      ],
      unidad: "m",
      exentasDeCuota: INTENSA,
    });
    expect(juicio.cumple).toBe(false);
    expect(juicio.desaparecidas).toEqual(INTENSA);
  });

  it("`quitar_activacion` SÍ permite que se vaya — la alternativa sigue existiendo", () => {
    // Si se la redefiniera como «encoger mucho», la postura de la literatura
    // dejaría de existir y el código habría zanjado la contradicción por él.
    const e = exencionesDeLaVariante(ctx("corta", "quitar_activacion"), INTENSA, "natacion", null);
    expect(e.exentasDeSupervivencia).toEqual(INTENSA);
    expect(e.motivoDeLaExencion).toMatch(/esa contradicción la decide él/);
    const juicio = comprobarPartesDeLaPieza({
      antes: ESCALERA,
      despues: [
        hijo(ESCALERA[0], '4x50/15" 1 Z1 - 1 25M25Z1', 200),
        hijo(ESCALERA[1], '2x100/15". 75Z1-25DESC', 200),
        hijo(ESCALERA[2], '2x200/20" 50Z2-150Z1', 400),
      ],
      unidad: "m",
      ...e,
    });
    expect(juicio.cumple).toBe(true);
    expect(juicio.desaparecidas).toEqual([]);
    // Y aun así se DICE que eso es lo que su regla prohíbe.
    expect(juicio.detalle).toMatch(/elegir esta política es elegir contra ella/);
  });

  it("el defecto NO exime a nadie: con «proporcional» la activación tiene que estar", () => {
    const e = exencionesDeLaVariante(ctx("corta", "proporcional"), INTENSA, "natacion", null);
    expect(e.exentasDeCuota).toEqual([]);
    expect(e.exentasDeSupervivencia).toEqual([]);
  });

  it("la regla DURA sigue por encima: añadir la activación que la zona EXIGE no es inventar", () => {
    const e = exencionesDeLaVariante(ctx("corta", "proporcional"), [], "natacion", true);
    expect(e.inventadoPermitido).toMatch(/la zona del principal la EXIGE/);
    const juicio = comprobarPartesDeLaPieza({
      antes: [{ texto: "20'Z1", papel: "entrada", cantidad: 1200 }],
      despues: [
        { texto: "14'Z1", procedeDe: "20'Z1", cantidad: 840 },
        { texto: '4x20" prog', procedeDe: null, cantidad: 160 },
      ],
      unidad: "s",
      ...e,
    });
    expect(juicio.cumple).toBe(true);
    expect(juicio.detalle).toMatch(/está PERMITIDO/);
  });

  it("y sin esa regla dura, el MISMO tramo nuevo es material inventado", () => {
    const e = exencionesDeLaVariante(ctx("corta", "proporcional"), [], "natacion", false);
    expect(e.inventadoPermitido).toBeNull();
    const juicio = comprobarPartesDeLaPieza({
      antes: [{ texto: "20'Z1", papel: "entrada", cantidad: 1200 }],
      despues: [
        { texto: "14'Z1", procedeDe: "20'Z1", cantidad: 840 },
        { texto: '4x20" prog', procedeDe: null, cantidad: 160 },
      ],
      unidad: "s",
      ...e,
    });
    expect(juicio.cumple).toBe(false);
    expect(juicio.inventados).toEqual(['4x20" prog']);
  });
});

describe("las cuatro cosas: lo que la lectura sabe nombrar y lo que NO", () => {
  it("tres de las cuatro salen del papel; el «volumen» NO se finge", () => {
    expect(LAS_CUATRO_COSAS).toEqual(["rodaje", "tecnica", "activacion", "volumen"]);
    expect(cosaDelPapel("entrada", "natacion")).toBe("rodaje");
    expect(cosaDelPapel("tecnica", "natacion")).toBe("tecnica");
    expect(cosaDelPapel("activacion", "natacion")).toBe("activacion");
    expect(cosaDelPapel("sin_declarar", "natacion")).toBeNull();
    // «volumen» no es el papel de nadie: su `4x200` y su `8x50` son los dos Z1-Z2
    // y caen los dos en `entrada`. Inventar el umbral que los separa sería
    // inventar doctrina suya.
    for (const p of ["entrada", "tecnica", "aproximacion", "activacion", "sin_declarar"]) {
      expect(cosaDelPapel(p, "natacion")).not.toBe("volumen");
      expect(cosaDelPapel(p, "carrera")).not.toBe("volumen");
    }
  });

  it("«aproximación» NO es lo mismo dentro y fuera del agua, y no se etiqueta igual", () => {
    // Su `4x200/15" 50Z2-150Z1` es `aproximacion` en la lectura y va en Z2: la
    // doctrina NO lo cuenta como activación, así que llamarlo así en la tabla
    // sería ponerle al entrenador una etiqueta falsa delante.
    expect(cosaDelPapel("aproximacion", "natacion")).toBeNull();
    // Fuera del agua sí: es el nombre que él usa para la parte intensa.
    expect(cosaDelPapel("aproximacion", "carrera")).toBe("activacion");
    expect(cosaDelPapel("aproximacion", "ciclismo")).toBe("activacion");
  });

  it("la tolerancia de cuota es un PARÁMETRO declarado, no una constante escondida", () => {
    expect(TOLERANCIA_DE_CUOTA_PP).toBe(10);
    // Y se puede cambiar por llamada: con 0 pp, el mismo caso que aprueba falla.
    const despues = [
      hijo(ESCALERA[0], '4x50/15" a', 200),
      hijo(ESCALERA[1], '2x100/15" b', 200),
      hijo(ESCALERA[2], '2x200/20" c', 375),
      hijo(ESCALERA[3], '1x400/15" d', 425),
    ];
    expect(comprobarPartesDeLaPieza({ antes: ESCALERA, despues, unidad: "m" }).cumple).toBe(true);
    expect(
      comprobarPartesDeLaPieza({ antes: ESCALERA, despues, unidad: "m", toleranciaPp: 0 }).cumple,
    ).toBe(false);
  });

  it("`emparejarPartes` nombra la cosa de cada serie a partir de su papel", () => {
    const { partes } = emparejarPartes(
      ESCALERA,
      [
        hijo(ESCALERA[0], "a", 200),
        hijo(ESCALERA[1], "b", 200),
        hijo(ESCALERA[2], "c", 400),
        hijo(ESCALERA[3], "d", 400),
      ],
      "natacion",
    );
    expect(partes.map((p) => p.cosa)).toEqual(["rodaje", "tecnica", "rodaje", "activacion"]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* SU RECALIBRACIÓN DEL 2026-08-20 — «no debería bajar de los 10»             */
/* ══════════════════════════════════════════════════════════════════════════ */

/**
 * EL CASO QUE ÉL CAZÓ, y el barrido que impide que vuelva.
 *
 * *"Esa carrera para un N1 no sé si está muy bien: si te fijas va a calentar solo
 * ocho minutos para un entreno de 10 de dos minutos. Me parece poco
 * calentamiento."*
 *
 * Los 8 minutos NO venían de donde parecía. `objetivoConNivel` ya acotaba el
 * factor de nivel a la banda (en N1 daba 600 s = 10'); quien cruzaba el suelo era
 * el factor de VARIANTE (600 × 0,75 = 450 s), y el suelo que lo frenaba estaba
 * puesto en 480 s = 8'. La cadena entera está trazada en
 * `scripts/eval/_suelo-aritmetica.ts` (archivo 2026-10-11-scripts-versionados).
 */
describe("el suelo de 10' de bici y carrera (su calibración del 2026-08-20)", () => {
  it("EL CASO SUYO: carrera Z4 N1 ya no baja de 10 minutos por ningún lado", () => {
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z4" },
      { mainAmount: 1200, levelN: 1 }, // su ejemplo: 10 × 2' de principal
    );
    // Antes: 480 / 600 / 690 s — la corta en los 8' de los que se quejó.
    expect(v.variantes.map((x) => x.objetivo)).toEqual([660, 880, 1012]);
    for (const x of v.variantes) {
      expect([x.tamano, x.minutos! >= 10]).toEqual([x.tamano, true]);
    }
  });

  /**
   * EL BARRIDO. Ninguna combinación de zona × nivel × variante puede quedar por
   * debajo de su suelo. Es la regla que faltaba: antes el suelo era uno solo
   * para las tres zonas y no sabía dónde estaba.
   */
  it("NINGUNA combinación de Z3+ × N1..N10 × las tres variantes baja de 600 s", () => {
    const flojos: string[] = [];
    for (const disciplineCode of ["ciclismo", "carrera"] as const) {
      for (const zona of ["Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
        for (let n = 1; n <= 10; n += 1) {
          const v = variantesDeCalentamiento(
            { disciplineCode, mainZone: zona },
            { mainAmount: 1200, levelN: n },
          );
          for (const x of v.variantes) {
            if (x.objetivo < 600) flojos.push(`${disciplineCode} ${zona} N${n} ${x.tamano}=${x.objetivo}s`);
          }
        }
      }
    }
    expect(flojos).toEqual([]);
  });

  it("y el extremo alto llega a SUS 20 minutos en N10", () => {
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z4" },
      { mainAmount: 1200, levelN: 10 },
    );
    expect(v.objetivoDelPeldano).toBe(1200); // 20' clavados
    expect(v.variantes.find((x) => x.tamano === "media")!.minutos).toBe(20);
  });

  /**
   * COMPROBACIÓN CRUZADA que no se buscó y sale sola: con la banda que él
   * recalibró, las tres variantes de carrera en N10 reproducen EXACTAMENTE sus
   * tres tamaños medidos sobre 54 calentamientos suyos de dos temporadas.
   * Con la banda anterior salían 619 / 825 / 949 s, que no se parecían a nada.
   */
  it("en N10 las tres variantes son SUS tres tamaños medidos: 900 / 1.200 / 1.380 s", () => {
    const suyos = TAMANOS_MEDIDOS_DEL_HISTORICO.carrera!;
    const v = variantesDeCalentamiento(
      { disciplineCode: "carrera", mainZone: "Z4" },
      { mainAmount: 1200, levelN: 10 },
    );
    expect(v.variantes.map((x) => x.objetivo)).toEqual([
      suyos.modas.corta,
      suyos.modas.media,
      suyos.modas.larga,
    ]);
  });

  it("Z1-Z2 sigue EXACTAMENTE como estaba: el encargo era de Z3 en adelante", () => {
    for (const zona of ["Z1", "Z2"]) {
      const n1 = variantesDeCalentamiento(
        { disciplineCode: "carrera", mainZone: zona },
        { mainAmount: 3600, levelN: 1 },
      );
      const n10 = variantesDeCalentamiento(
        { disciplineCode: "carrera", mainZone: zona },
        { mainAmount: 3600, levelN: 10 },
      );
      expect([zona, n1.variantes.map((x) => x.objetivo)]).toEqual([zona, [480, 480, 480]]);
      expect([zona, n10.variantes.map((x) => x.objetivo)]).toEqual([zona, [480, 495, 569]]);
    }
  });

  it("NATACIÓN no se roza: su banda 1.300-2.100 y su piso de 400 m siguen igual", () => {
    const v = variantesDeCalentamiento(
      { disciplineCode: "natacion", mainZone: "Z4" },
      { mainAmount: 2000, levelN: 1 },
    );
    expect(v.banda).toEqual({ min: 1300, objetivo: 1600, max: 2100 });
    expect(v.variantes.map((x) => x.objetivo)).toEqual([975, 1300, 1950]);
  });
});
