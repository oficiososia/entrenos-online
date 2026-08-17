import { describe, it, expect } from "vitest";

import {
  comprobarLecturaBikeRun,
  construirPromptEntenderBikeRun,
  contrastarSegundos,
  entenderCalentamientoBikeRun,
  esProgresionPorZona,
  pareceCabezaSinCuerpoTiempo,
  papelParaDoctrinaBikeRun,
  segundosDeTrabajoDelTexto,
  segundosDelTexto,
  type EntenderBikeRunParams,
  type LecturaCalentamientoBikeRun,
  type SalidaDelModeloEntenderBikeRun,
} from "@/lib/ai/bike/warmup-understanding";

/** Supabase no se toca en este camino salvo para registrar coste. */
const fakeSupabase = {} as never;

/* ========================================================================== */
/* Sus piezas                                                                 */
/* ========================================================================== */

/** Su secuencia dominante, tal y como la pega la importación (« · » = costura). */
const SECUENCIA = "6'Z1 · 4x1'Z5 r=1'";

/** La pieza con el « - » entre tramos: el guion que en bici/carrera NO parsea. */
const CON_GUION = "10'Z1 - 5'Z2 · 4x30\"Z5 r=1'";

function params(over: Partial<EntenderBikeRunParams> = {}): EntenderBikeRunParams {
  return {
    textoCrudo: SECUENCIA,
    disciplineCode: "ciclismo",
    mainZone: "Z5",
    mainDurationS: 3600,
    levelN: 5,
    ...over,
  };
}

/** Sustituye la llamada al modelo por una salida fija. */
function modeloQueDevuelve(salida: SalidaDelModeloEntenderBikeRun) {
  const prompts: string[] = [];
  return {
    prompts,
    generate: async ({ prompt }: { system: string; prompt: string }) => {
      prompts.push(prompt);
      return salida;
    },
  };
}

const LECTURA_BUENA: SalidaDelModeloEntenderBikeRun = {
  tramos: [
    { textoOriginal: "6'Z1", papel: "entrada", segundos: 360, zona: "Z1", matizDeTerreno: null },
    {
      textoOriginal: "4x1'Z5 r=1'",
      papel: "aproximacion",
      segundos: 480,
      zona: "Z5",
      matizDeTerreno: null,
    },
  ],
  totalSegundosDeclarado: 840,
  esProgresionDeZona: true,
  notaDeFrontera: null,
  lecturaGlobal: "Entrada suave de 6' y cuatro toques a la zona del principal.",
};

/** La lectura, ya en el tipo de dominio (para ejercitar las comprobaciones puras). */
function comoLectura(
  s: SalidaDelModeloEntenderBikeRun,
  over: Partial<LecturaCalentamientoBikeRun> = {},
): LecturaCalentamientoBikeRun {
  return {
    tramos: s.tramos,
    totalSegundosDeclarado: s.totalSegundosDeclarado,
    nAproximaciones: s.tramos.filter((t) => t.papel === "aproximacion" || t.papel === "activacion")
      .length,
    esProgresionDeZona: s.esProgresionDeZona,
    notaDeFrontera: s.notaDeFrontera,
    lecturaGlobal: s.lecturaGlobal,
    ...over,
  };
}

/* ========================================================================== */

describe("su secuencia dominante se lee entera y en verde", () => {
  it("6'Z1 + 4x1'Z5 sale VERBATIM, medida y sin avisos", async () => {
    const { generate } = modeloQueDevuelve(LECTURA_BUENA);
    const out = await entenderCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.lectura.tramos.map((t) => t.textoOriginal)).toEqual(["6'Z1", "4x1'Z5 r=1'"]);
    // `nAproximaciones` NO se le pide al modelo: se cuenta aquí sobre sus papeles.
    expect(out.lectura.nAproximaciones).toBe(1);
    expect(out.avisos).toEqual([]);
    expect(out.comprobaciones.every((c) => c.estado !== "aviso")).toBe(true);

    // Las tres vías coinciden: agente, parser y regex de respaldo.
    expect(out.contraste.segundosDelAgente).toBe(840);
    expect(out.contraste.segundosDelParser).toBe(840);
    expect(out.contraste.segundosDeLaRegex).toBe(840);
    expect(out.contraste.parserPudoLeer).toBe(true);
    expect(out.contraste.parserSoloParcial).toBe(false);
    expect(out.contraste.discrepancias).toEqual([]);
    // Con `generate` inyectado no hay llamada que cobrar, pero la latencia se mide.
    expect(out.coste).toBeNull();
    expect(out.latenciaMs).toBeGreaterThanOrEqual(0);
  });

  it("la COSTURA de la importación se quita de los bordes y se DICE", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_BUENA,
      tramos: [
        { ...LECTURA_BUENA.tramos[0], textoOriginal: "6'Z1 ·" },
        LECTURA_BUENA.tramos[1],
      ],
    });
    const out = await entenderCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.lectura.tramos[0].textoOriginal).toBe("6'Z1");
    expect(out.avisos.join(" ")).toMatch(/COSTURA de la importación/);
  });
});

/**
 * HALLAZGO medido, no previsto: en bici y carrera un « - » entre dos tramos con
 * tiempo ROMPE el parser (`10'Z1 - 5'Z2` → `unparsed`), y cuando convive con
 * tramos que sí parsean el resultado es `partial` con un total que **se deja
 * fuera lo que no supo leer**: 360 s en vez de 1.260 s.
 *
 * En natación ese guion es notación suya normal (`50Z2-150Z1`). Aquí no. Este
 * test fija la avería para que se vea, y comprueba que el motor la DECLARA en
 * vez de servir el número bajo del parser como si fuera bueno.
 */
describe("HALLAZGO: el « - » entre tramos deja al parser a medias, y se declara", () => {
  it("parser 360 s vs regex 1.260 s ⇒ `parserSoloParcial` y discrepancia dicha", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        { textoOriginal: "10'Z1", papel: "entrada", segundos: 600, zona: "Z1", matizDeTerreno: null },
        {
          textoOriginal: "5'Z2",
          papel: "entrada",
          segundos: 300,
          zona: "Z2",
          matizDeTerreno: null,
        },
        {
          textoOriginal: '4x30"Z5 r=1\'',
          papel: "aproximacion",
          segundos: 360,
          zona: "Z5",
          matizDeTerreno: null,
        },
      ],
      totalSegundosDeclarado: 1260,
      esProgresionDeZona: true,
      notaDeFrontera: null,
      lecturaGlobal: "Entrada de 15' en dos escalones y cuatro toques de 30\".",
    });
    const out = await entenderCalentamientoBikeRun(
      fakeSupabase,
      params({ textoCrudo: CON_GUION }),
      { generate },
    );

    expect(out.contraste.parserPudoLeer).toBe(true); // devolvió estructura…
    expect(out.contraste.parserSoloParcial).toBe(true); // …pero solo de una parte
    expect(out.contraste.segundosDelParser).toBe(360);
    expect(out.contraste.segundosDeLaRegex).toBe(1260);
    expect(out.contraste.segundosDelAgente).toBe(1260);
    expect(out.contraste.discrepancias.join(" ")).toMatch(/solo ha leído PARTE/);
    expect(out.contraste.discrepancias.join(" ")).toMatch(/« - »/);
    // Y la lectura en sí está bien: los tramos cubren su texto.
    expect(out.comprobaciones.find((c) => c.id === "cobertura")!.estado).toBe("ok");
  });

  it("cuando el parser NO puede leer nada, se dice (y quedan agente y regex)", () => {
    const contraste = contrastarSegundos(
      "20min Z2",
      "ciclismo",
      comoLectura({
        tramos: [
          {
            textoOriginal: "20min Z2",
            papel: "entrada",
            segundos: 1200,
            zona: "Z2",
            matizDeTerreno: null,
          },
        ],
        totalSegundosDeclarado: 1200,
        esProgresionDeZona: false,
        notaDeFrontera: null,
        lecturaGlobal: "…",
      }),
    );
    expect(contraste.parserPudoLeer).toBe(false);
    expect(contraste.segundosDeLaRegex).toBeNull(); // "min" no es su notación
    expect(contraste.discrepancias.join(" ")).toMatch(/NO ha podido leer/);
  });
});

describe("la lectura se COMPRUEBA contra su texto, no se cree", () => {
  it("un tramo 'mejorado' al leer deja de ser VERBATIM y sale marcado", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_BUENA,
      // El agente le mete un espacio: 6'Z1 → 6' Z1. Ha reescrito al entender.
      tramos: [{ ...LECTURA_BUENA.tramos[0], textoOriginal: "6' Z1" }, LECTURA_BUENA.tramos[1]],
    });
    const out = await entenderCalentamientoBikeRun(fakeSupabase, params(), { generate });

    const c = out.comprobaciones.find((c) => c.id === "verbatim")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/NO aparecen literalmente/);
  });

  it("si se deja un tramo fuera, la COBERTURA lo dice con el trozo perdido", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_BUENA,
      tramos: [LECTURA_BUENA.tramos[0]],
      totalSegundosDeclarado: 360,
    });
    const out = await entenderCalentamientoBikeRun(fakeSupabase, params(), { generate });

    const c = out.comprobaciones.find((c) => c.id === "cobertura")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/4x1'Z5 r=1'/);
  });

  it("si el total declarado no cuadra con la suma de sus tramos, se dice", async () => {
    const { generate } = modeloQueDevuelve({ ...LECTURA_BUENA, totalSegundosDeclarado: 1800 });
    const out = await entenderCalentamientoBikeRun(fakeSupabase, params(), { generate });

    const c = out.comprobaciones.find((c) => c.id === "suma_de_tramos")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/se contradice a sí mismo en 960 s/);
  });

  it("la tolerancia de lectura (1') no convierte un redondeo en una contradicción", () => {
    const cs = comprobarLecturaBikeRun(
      SECUENCIA,
      comoLectura({ ...LECTURA_BUENA, totalSegundosDeclarado: 900 }),
    );
    expect(cs.find((c) => c.id === "suma_de_tramos")!.estado).toBe("ok");
  });

  it("la PROGRESIÓN de zonas se contrasta: lo que dice vs lo que se mide", () => {
    const enVerde = comprobarLecturaBikeRun(SECUENCIA, comoLectura(LECTURA_BUENA));
    expect(enVerde.find((c) => c.id === "progresion_contrastada")!.estado).toBe("ok");

    // El agente dice que NO progresa y la medida dice que sí (Z1 → Z5).
    const enRojo = comprobarLecturaBikeRun(
      SECUENCIA,
      comoLectura({ ...LECTURA_BUENA, esProgresionDeZona: false }),
    );
    const c = enRojo.find((c) => c.id === "progresion_contrastada")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/Z1 → Z5/);
  });
});

describe("lo que en bici y carrera NO existe", () => {
  it("un tramo que habla de técnica sale marcado aunque no se pueda etiquetar así", async () => {
    const { generate } = modeloQueDevuelve({
      ...LECTURA_BUENA,
      tramos: [
        {
          textoOriginal: "10'Z1 movilidad articular",
          papel: "entrada",
          segundos: 600,
          zona: "Z1",
          matizDeTerreno: null,
        },
      ],
      totalSegundosDeclarado: 600,
      esProgresionDeZona: false,
    });
    const out = await entenderCalentamientoBikeRun(
      fakeSupabase,
      params({ textoCrudo: "10'Z1 movilidad articular" }),
      { generate },
    );
    const c = out.comprobaciones.find((c) => c.id === "sin_tecnica_leida")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/0 de 147/);
  });

  it("una CABEZA sin cuerpo (`4x1'` pelado) levanta la sospecha del corte", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        { textoOriginal: "12'Z1", papel: "entrada", segundos: 720, zona: "Z1", matizDeTerreno: null },
        {
          textoOriginal: "4x1'",
          papel: "sin_declarar",
          segundos: 240,
          zona: null,
          matizDeTerreno: null,
        },
      ],
      totalSegundosDeclarado: 960,
      esProgresionDeZona: false,
      notaDeFrontera: "El `4x1'` se ha quedado sin su zona: creo que el corte se la llevó.",
      lecturaGlobal: "…",
    });
    const out = await entenderCalentamientoBikeRun(
      fakeSupabase,
      params({ textoCrudo: "12'Z1 · 4x1'" }),
      { generate },
    );
    const c = out.comprobaciones.find((c) => c.id === "cabeza_sin_cuerpo")!;
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/el agente también lo ha notado/);
  });

  it("y si el agente NO lo nota, también se dice", () => {
    const cs = comprobarLecturaBikeRun(
      "12'Z1 · 4x1'",
      comoLectura({
        tramos: [
          {
            textoOriginal: "12'Z1",
            papel: "entrada",
            segundos: 720,
            zona: "Z1",
            matizDeTerreno: null,
          },
          {
            textoOriginal: "4x1'",
            papel: "sin_declarar",
            segundos: 240,
            zona: null,
            matizDeTerreno: null,
          },
        ],
        totalSegundosDeclarado: 960,
        esProgresionDeZona: false,
        notaDeFrontera: null,
        lecturaGlobal: "…",
      }),
    );
    expect(cs.find((c) => c.id === "cabeza_sin_cuerpo")!.detalle).toMatch(/el agente NO lo ha notado/);
  });

  it("más aproximaciones de las que él escribe en dos temporadas sale avisado", () => {
    const tres = comoLectura({
      tramos: [
        { textoOriginal: "6'Z1", papel: "entrada", segundos: 360, zona: "Z1", matizDeTerreno: null },
        {
          textoOriginal: "4x1'Z4 r=1'",
          papel: "aproximacion",
          segundos: 480,
          zona: "Z4",
          matizDeTerreno: null,
        },
        {
          textoOriginal: "3x1'Z5 r=1'",
          papel: "aproximacion",
          segundos: 360,
          zona: "Z5",
          matizDeTerreno: null,
        },
        {
          textoOriginal: '4x30"Z6 r=1\'',
          papel: "activacion",
          segundos: 360,
          zona: "Z6",
          matizDeTerreno: null,
        },
      ],
      totalSegundosDeclarado: 1560,
      esProgresionDeZona: true,
      notaDeFrontera: null,
      lecturaGlobal: "…",
    });
    const cs = comprobarLecturaBikeRun("6'Z1 · 4x1'Z4 r=1' · 3x1'Z5 r=1' · 4x30\"Z6 r=1'", tres);
    expect(cs.find((c) => c.id === "aproximaciones_leidas")!.estado).toBe("aviso");
  });
});

describe("la medida de bici/carrera es el TIEMPO (helpers deterministas)", () => {
  it("`segundosDelTexto` lee sus tres formas y cuenta los descansos como el parser", () => {
    expect(segundosDelTexto("50'Z1")).toBe(3000);
    expect(segundosDelTexto("4x1'Z5 r=1'")).toBe(480); // 4 × (60 + 60)
    expect(segundosDelTexto("20'Z1 + 4x30\"Z6 r=1'30\"")).toBe(1680);
    expect(segundosDelTexto("3x(1'Z5 + 1'Z1)")).toBe(360);
    expect(segundosDelTexto("8x20\" cuesta 5-7% r=2'")).toBe(1120); // el 5-7% no es tiempo
    // Lo que el parser deja a medias, la regex sí lo ve entero.
    expect(segundosDelTexto(CON_GUION)).toBe(1260);
    // Y lo que no es su notación no se inventa.
    expect(segundosDelTexto("20min Z2")).toBeNull();
    expect(segundosDelTexto("1h Z1")).toBeNull();
  });

  it("`segundosDeTrabajoDelTexto` separa el trabajo del reloj", () => {
    expect(segundosDeTrabajoDelTexto("4x1'Z5 r=1'")).toBe(240);
    expect(segundosDeTrabajoDelTexto('8x30"Z5 r=1\'')).toBe(240);
    expect(segundosDeTrabajoDelTexto("6'Z1")).toBe(360);
  });

  it("`pareceCabezaSinCuerpoTiempo` sospecha del set pelado y respeta el completo", () => {
    expect(pareceCabezaSinCuerpoTiempo("4x1'")).toBe(true);
    expect(pareceCabezaSinCuerpoTiempo('8x30" r=1\'')).toBe(true);
    expect(pareceCabezaSinCuerpoTiempo("4x1'Z5 r=1'")).toBe(false);
    expect(pareceCabezaSinCuerpoTiempo("8x20\" cuesta 5-7%")).toBe(false);
    expect(pareceCabezaSinCuerpoTiempo("50'Z1")).toBe(false);
  });

  it("`esProgresionPorZona` basta con DOS escalones (1,5 tramos de media)", () => {
    expect(esProgresionPorZona(["6'Z1", "4x1'Z5 r=1'"])).toBe(true);
    expect(esProgresionPorZona(["12'Z1", "8'Z1"])).toBe(false);
    expect(esProgresionPorZona(["4x1'Z5 r=1'", "12'Z1"])).toBe(false);
    expect(esProgresionPorZona(["12'Z1"])).toBe(false); // un solo escalón no progresa
  });

  it("`papelParaDoctrinaBikeRun` traduce SU «aproximación» a la casilla que la doctrina juzga", () => {
    // La traducción de vocabulario: su aproximación ES la activación de natación.
    expect(papelParaDoctrinaBikeRun("aproximacion", "Z5", "4x1'Z5 r=1'")).toBe("activacion");
    expect(papelParaDoctrinaBikeRun("activacion", "Z5", "4x1'Z5 r=1'")).toBe("activacion");
    expect(papelParaDoctrinaBikeRun("entrada", "Z1", "6'Z1")).toBe("entrada");
    // Sin papel declarado manda la ZONA, que es lo que la doctrina mira.
    expect(papelParaDoctrinaBikeRun("sin_declarar", null, "4x1'Z5")).toBe("activacion");
    expect(papelParaDoctrinaBikeRun("sin_declarar", null, "10'Z2")).toBe("aproximacion");
    expect(papelParaDoctrinaBikeRun("sin_declarar", null, "10'Z1")).toBe("entrada");
    // Y la técnica escrita en el TEXTO entra en la casilla dura, la etiquete o no.
    expect(papelParaDoctrinaBikeRun("entrada", "Z1", "10'Z1 movilidad articular")).toBe("tecnica");
  });
});

describe("el prompt lleva la disciplina, el contexto y la frontera", () => {
  it("dice la disciplina y su notación de tiempo", () => {
    const p = construirPromptEntenderBikeRun(params());
    expect(p).toMatch(/Disciplina: CICLISMO/);
    expect(p).toMatch(/Zona de la serie principal: Z5/);
    expect(p).toMatch(/Nivel del atleta: N5/);
    expect(p).toMatch(/60'/); // duración del principal en minutos
  });

  it("carrera se identifica como tal", () => {
    expect(construirPromptEntenderBikeRun(params({ disciplineCode: "carrera" }))).toMatch(
      /Disciplina: CARRERA/,
    );
  });

  it("el texto POSTERIOR entra como contexto para poder ver el corte", () => {
    const p = construirPromptEntenderBikeRun(
      params({ textoPosterior: "4x8'Z5 r=3'" }),
    );
    expect(p).toMatch(/Lo que viene DETRÁS/);
    expect(p).toMatch(/notaDeFrontera/);
  });

  it("sin texto posterior no se inventa la sección", () => {
    expect(construirPromptEntenderBikeRun(params())).not.toMatch(/Lo que viene DETRÁS/);
  });
});
