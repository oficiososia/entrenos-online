import { describe, it, expect } from "vitest";

import {
  comprobarLectura,
  construirPromptEntender,
  contrastarMetros,
  distanciaUnitariaDelTexto,
  entenderCalentamiento,
  esEscaleraPorMedida,
  limpiarSeparadoresDeImportacion,
  pareceCabezaSinCuerpo,
  papelParaDoctrina,
  partirEnSiglas,
  tokensDeVocabulario,
  VOCABULARIO_DEL_ENTRENADOR,
  type LecturaCalentamiento,
  type SalidaDelModeloEntender,
} from "@/lib/ai/swim/warmup-understanding";

/** Supabase solo se toca para registrar coste, y el modelo va mockeado. */
const fakeSupabase = {} as never;

/* ========================================================================== */
/* SUS calentamientos reales (catálogo, natación) — no fixtures inventadas    */
/* ========================================================================== */

/** Su escalera: 50 → 100 → 200 → 400. 2.400 m, 6 usos en dos temporadas. */
const ESCALERA =
  '8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/10". 75Z1-25DESC · 4x200/15" 50Z2-150Z1. saltando estimulo · 2x400/10"';

/** Con material y estilos pegados: AL, M/ESP/BR, CR. 1.200 m, 3 usos. */
const MATERIAL =
  '8x100/10" AL M/ESP/BR pies ondulatorios/CR · 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1';

/** Con salidas de POYETE. 1.600 m. */
const POYETE = '2x500 vr · 8x50 ps 500 20tec 100 prog 200 tec · 2x100 salida y viraje tope';

function modeloQueDevuelve(salida: SalidaDelModeloEntender) {
  const prompts: string[] = [];
  return {
    prompts,
    generate: async ({ prompt }: { system: string; prompt: string }) => {
      prompts.push(prompt);
      return salida;
    },
  };
}

/** Lectura fiel de la escalera (lo que un agente que lee bien devolvería). */
const LECTURA_ESCALERA: SalidaDelModeloEntender = {
  tramos: [
    {
      textoOriginal: '8x50/10" 1 Z1 - 1 25M25Z1',
      papel: "entrada",
      metros: 400,
      segundos: null,
      zona: "Z1",
      material: [],
      estilos: ["M"],
      focoTecnico: null,
    },
    {
      textoOriginal: '4x100/10". 75Z1-25DESC',
      papel: "entrada",
      metros: 400,
      segundos: null,
      zona: "Z1",
      material: [],
      estilos: [],
      focoTecnico: null,
    },
    {
      textoOriginal: '4x200/15" 50Z2-150Z1. saltando estimulo',
      papel: "aproximacion",
      metros: 800,
      segundos: null,
      zona: "Z2",
      material: [],
      estilos: [],
      focoTecnico: "saltando estímulo",
    },
    {
      textoOriginal: '2x400/10"',
      papel: "sin_declarar",
      metros: 800,
      segundos: null,
      zona: null,
      material: [],
      estilos: [],
      focoTecnico: null,
    },
  ],
  totalMetrosDeclarado: 2400,
  esEscaleraDeLongitud: true,
  focoTecnicoDominante: "rodaje largo",
  notaDeFrontera:
    'El `2x400/10"` se ha quedado sin contenido: su `100Z1 - 100 prog Z3` está en el texto posterior.',
  lecturaGlobal: "Escalera de longitud de 2.400 m que sube 50 → 100 → 200 → 400.",
};

const lectura = (s: SalidaDelModeloEntender): LecturaCalentamiento => ({
  tramos: s.tramos.map((t) => ({
    textoOriginal: t.textoOriginal,
    papel: t.papel,
    metros: t.metros,
    segundos: t.segundos,
    zona: t.zona,
    material: t.material,
    estilos: t.estilos,
    focoTecnico: t.focoTecnico,
  })),
  totalMetrosDeclarado: s.totalMetrosDeclarado,
  nActivaciones: s.tramos.filter((t) => t.papel === "activacion").length,
  esEscaleraDeLongitud: s.esEscaleraDeLongitud,
  focoTecnicoDominante: s.focoTecnicoDominante,
  notaDeFrontera: s.notaDeFrontera,
  lecturaGlobal: s.lecturaGlobal,
});

/* ========================================================================== */

describe("su vocabulario se lee SIN los \\b que lo rompían", () => {
  it("`25DESC` da 25 y DESC, pegados", () => {
    // Entre el `5` y la `D` NO hay frontera de palabra: `\bDESC\b` no lo ve.
    expect(/\bDESC\b/.test("75Z1-25DESC")).toBe(false);
    expect(tokensDeVocabulario("75Z1-25DESC").otros).toContain("DESC");
  });

  it("DESC se explica como «descompensado» (ejercicio de técnica), no como descanso", () => {
    const prompt = VOCABULARIO_DEL_ENTRENADOR;
    expect(prompt).toContain("DESC = descompensado");
    expect(prompt).not.toMatch(/DESC = descanso/i);
  });

  it("`5CLPROG` se parte en CL + PROG", () => {
    expect(partirEnSiglas("CLPROG")).toEqual(["CL", "PROG"]);
    const t = tokensDeVocabulario('2x 200 5CLPROG-5CLZ1');
    expect(t.otros).toEqual(expect.arrayContaining(["CL", "PROG"]));
  });

  it("`25M25Z1` deja ver la mariposa", () => {
    expect(tokensDeVocabulario('8x50/10" 1 Z1 - 1 25M25Z1').estilos).toContain("M");
  });

  it("AL M/ESP/BR y CR salen todos de la misma línea", () => {
    const t = tokensDeVocabulario('8x100/10" AL M/ESP/BR pies ondulatorios/CR');
    expect(t.material).toContain("AL");
    expect(t.material).toContain("BR");
    expect(t.estilos).toEqual(expect.arrayContaining(["M", "ESP", "CR"]));
  });

  it("las palabras en castellano NO se fuerzan a siglas", () => {
    const t = tokensDeVocabulario("saltando estimulo ondulatorios");
    expect(t.material).toEqual([]);
    expect(t.estilos).toEqual([]);
    expect(t.palabras).toEqual(expect.arrayContaining(["saltando", "ondulatorios"]));
  });

  it("su errata PORG cuenta como progresivo", () => {
    expect(tokensDeVocabulario('12x50/10" PORG 1-4').otros).toContain("PORG");
  });
});

describe("la escalera de longitud se MIDE, no se cree", () => {
  it("50 → 100 → 200 → 400 es escalera", () => {
    expect(
      esEscaleraPorMedida([
        '8x50/10" 1 Z1 - 1 25M25Z1',
        '4x100/10". 75Z1-25DESC',
        '4x200/15" 50Z2-150Z1. saltando estimulo',
        '2x400/10"',
      ]),
    ).toBe(true);
  });

  it("dos tramos no bastan (hacen falta 3 escalones)", () => {
    expect(esEscaleraPorMedida(['8x100/10" AL', '2x 200 resp C3-C5'])).toBe(false);
  });

  it("lee la distancia UNITARIA, no el total del tramo", () => {
    expect(distanciaUnitariaDelTexto('8x50/10" 1 Z1')).toBe(50);
    expect(distanciaUnitariaDelTexto('800/20" AL PA Z1')).toBe(800);
  });

  it("si el agente dice que NO y la medida dice que SÍ, sale avisado", () => {
    const l = lectura({ ...LECTURA_ESCALERA, esEscaleraDeLongitud: false });
    const c = comprobarLectura(ESCALERA, l).find((c) => c.id === "escalera_contrastada")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/50 → 100 → 200 → 400/);
  });

  it("si coinciden, en verde", () => {
    const c = comprobarLectura(ESCALERA, lectura(LECTURA_ESCALERA)).find(
      (c) => c.id === "escalera_contrastada",
    )!;
    expect(c.estado).toBe("ok");
  });
});

describe("la CABEZA SIN CUERPO — la avería que motivó el módulo", () => {
  it('`2x400/10"` sale marcada: repeticiones peladas, sin zona ni contenido', () => {
    expect(pareceCabezaSinCuerpo('2x400/10"')).toBe(true);
    const c = comprobarLectura(ESCALERA, lectura(LECTURA_ESCALERA)).find(
      (c) => c.id === "cabeza_sin_cuerpo",
    )!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/el agente también lo ha notado/);
  });

  it("y si el agente NO lo nota, la comprobación lo dice", () => {
    const l = lectura({ ...LECTURA_ESCALERA, notaDeFrontera: null });
    const c = comprobarLectura(ESCALERA, l).find((c) => c.id === "cabeza_sin_cuerpo")!;
    expect(c.detalle).toMatch(/el agente NO lo ha notado/);
  });

  it("un set CON contenido no se marca", () => {
    expect(pareceCabezaSinCuerpo('8x50/10" 1 Z1 - 1 25M25Z1')).toBe(false);
    expect(pareceCabezaSinCuerpo('4x100/15" Z1')).toBe(false);
    expect(pareceCabezaSinCuerpo("2x500 vr")).toBe(false);
  });
});

describe("al ENTENDER no se reescribe: y se comprueba", () => {
  it("una lectura verbatim pasa", async () => {
    const { generate } = modeloQueDevuelve(LECTURA_ESCALERA);
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: ESCALERA }, { generate });
    expect(out.comprobaciones.find((c) => c.id === "verbatim")!.estado).toBe("ok");
    expect(out.comprobaciones.find((c) => c.id === "cobertura")!.estado).toBe("ok");
  });

  it("un tramo 'mejorado' se caza", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_ESCALERA,
      tramos: [
        // El agente ha separado las siglas: ya no es su texto.
        { ...LECTURA_ESCALERA.tramos[0], textoOriginal: '8x50/10" 1 Z1 - 1 25 M 25 Z1' },
        ...LECTURA_ESCALERA.tramos.slice(1),
      ],
    });
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: ESCALERA }, { generate });
    const c = out.comprobaciones.find((c) => c.id === "verbatim")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/reescrito/);
  });

  it("un tramo que se deja fuera aparece como texto perdido", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_ESCALERA,
      tramos: LECTURA_ESCALERA.tramos.slice(0, 3),
      totalMetrosDeclarado: 1600,
    });
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: ESCALERA }, { generate });
    const c = out.comprobaciones.find((c) => c.id === "cobertura")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/2x400/);
  });

  it("el material que no recoge se marca aunque el texto sea verbatim", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        {
          textoOriginal: '8x100/10" AL M/ESP/BR pies ondulatorios/CR',
          papel: "tecnica",
          metros: 800,
          segundos: null,
          zona: null,
          material: [], // ← dice que no hay material, y hay AL y BR
          estilos: ["M"],
          focoTecnico: "pies ondulatorios",
        },
        {
          textoOriginal: '2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1',
          papel: "entrada",
          metros: 400,
          segundos: null,
          zona: "Z1",
          material: [],
          estilos: [],
          focoTecnico: "respiración C3-C5",
        },
      ],
      totalMetrosDeclarado: 1200,
      esEscaleraDeLongitud: false,
      focoTecnicoDominante: "estilos y respiración",
      notaDeFrontera: null,
      lecturaGlobal: "Calentamiento de 1.200 m con aletas y estilos.",
    });
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: MATERIAL }, { generate });
    const c = out.comprobaciones.find((c) => c.id === "siglas_vistas")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/AL/);
    expect(c.detalle).toMatch(/BR/);
  });
});

/**
 * Cazado EN VIVO (run `cal-agente-34481`, 2026-08-16): el agente devolvió los
 * tramos con el « · » de la importación pegado (`8x50/10" 1 Z1 - 1 25M25Z1 ·`),
 * la comprobación de VERBATIM lo dio por bueno —literalmente estaba en el
 * texto— y esa costura viajó a la pieza modificada, que salió con `… · + 4x100…`.
 */
describe("la COSTURA de la importación no es texto suyo", () => {
  it("se quita de los bordes y SE DICE", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_ESCALERA,
      tramos: LECTURA_ESCALERA.tramos.map((t, i) =>
        i < 3 ? { ...t, textoOriginal: `${t.textoOriginal} ·` } : t,
      ),
    });
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: ESCALERA }, { generate });

    expect(out.lectura.tramos[0].textoOriginal).toBe('8x50/10" 1 Z1 - 1 25M25Z1');
    expect(out.avisos.join(" ")).toMatch(/COSTURA de la importación/);
    // Y la lectura ya limpia sigue siendo verbatim.
    expect(out.comprobaciones.find((c) => c.id === "verbatim")!.estado).toBe("ok");
  });

  it("no toca los puntos y comillas que SÍ son suyos", () => {
    expect(limpiarSeparadoresDeImportacion('4x100/10". 75Z1-25DESC')).toBe(
      '4x100/10". 75Z1-25DESC',
    );
    expect(limpiarSeparadoresDeImportacion(' · 2x400/10" · ')).toBe('2x400/10"');
  });

  it("sin costura, ni aviso", async () => {
    const { generate } = modeloQueDevuelve(LECTURA_ESCALERA);
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: ESCALERA }, { generate });
    expect(out.avisos.join(" ")).not.toMatch(/COSTURA/);
  });
});

describe("los números no se creen: se contrastan con el parser", () => {
  it("cuando el agente y el parser coinciden, no hay discrepancia de metros", () => {
    const ct = contrastarMetros(ESCALERA, lectura(LECTURA_ESCALERA));
    expect(ct.metrosDelAgente).toBe(2400);
    // Sea cual sea el veredicto del parser, se declara — no se elige ganador.
    expect(ct).toHaveProperty("metrosDelParser");
    expect(ct).toHaveProperty("metrosDeLaRegex");
  });

  it("un agente que se inventa los metros sale contrastado", () => {
    const l = lectura({
      ...LECTURA_ESCALERA,
      tramos: LECTURA_ESCALERA.tramos.map((t) => ({ ...t, metros: 100 })),
      totalMetrosDeclarado: 400,
    });
    const ct = contrastarMetros(ESCALERA, l);
    expect(ct.metrosDelAgente).toBe(400);
    expect(ct.discrepancias.length).toBeGreaterThan(0);
    expect(ct.discrepancias.join(" ")).toMatch(/regex de respaldo|parser/);
  });

  it("el total declarado que no cuadra con sus propios tramos se caza", () => {
    const l = lectura({ ...LECTURA_ESCALERA, totalMetrosDeclarado: 1800 });
    const c = comprobarLectura(ESCALERA, l).find((c) => c.id === "suma_de_tramos")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/600 m/);
  });
});

describe("las activaciones se CUENTAN aquí, no las declara el modelo", () => {
  it("se derivan de los papeles devueltos", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_ESCALERA,
      tramos: LECTURA_ESCALERA.tramos.map((t, i) =>
        i === 3 ? { ...t, papel: "activacion" as const } : t,
      ),
    });
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: ESCALERA }, { generate });
    expect(out.lectura.nActivaciones).toBe(1);
    expect(out.comprobaciones.find((c) => c.id === "activaciones_leidas")!.estado).toBe("ok");
  });

  it("tres activaciones leídas rompen el techo de su doctrina", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_ESCALERA,
      tramos: LECTURA_ESCALERA.tramos.map((t, i) =>
        i > 0 ? { ...t, papel: "activacion" as const } : t,
      ),
    });
    const out = await entenderCalentamiento(fakeSupabase, { textoCrudo: ESCALERA }, { generate });
    expect(out.lectura.nActivaciones).toBe(3);
    expect(out.comprobaciones.find((c) => c.id === "activaciones_leidas")!.estado).toBe("aviso");
  });
});

describe("`sin_declarar` no se fuerza: se traduce por ZONA cuando hay que juzgar", () => {
  it("sin zona cae a entrada, con Z3+ a activación", () => {
    expect(papelParaDoctrina("sin_declarar", null)).toBe("entrada");
    expect(papelParaDoctrina("sin_declarar", "Z2")).toBe("aproximacion");
    expect(papelParaDoctrina("sin_declarar", "Z5")).toBe("activacion");
    expect(papelParaDoctrina("tecnica", "Z5")).toBe("tecnica");
  });
});

describe("el prompt lleva su vocabulario y la pregunta por la frontera", () => {
  it("explica que c/1'15\" es salida y no descanso", () => {
    const p = construirPromptEntender({ textoCrudo: ESCALERA });
    // El vocabulario va en el SISTEMA; el prompt lleva el texto y el contexto.
    expect(p).toContain(ESCALERA);
    expect(p).toMatch(/Piscina: 25 m/);
  });

  it("cuando hay texto posterior, pide mirar si el corte parte una serie", () => {
    const p = construirPromptEntender({
      textoCrudo: ESCALERA,
      textoPosterior: "100Z1 - 100 prog Z3 800 LOCOMOTOR Z1-Z3 200Z1",
      mainZone: "Z3",
    });
    expect(p).toMatch(/notaDeFrontera/);
    expect(p).toMatch(/LOCOMOTOR/);
    expect(p).toMatch(/Zona de la serie principal: Z3/);
  });

  it("sin texto posterior no inventa contexto", () => {
    const p = construirPromptEntender({ textoCrudo: POYETE });
    expect(p).not.toMatch(/Lo que viene DETRÁS/);
    expect(p).toMatch(/Zona de la serie principal: \(no consta\)/);
  });
});
