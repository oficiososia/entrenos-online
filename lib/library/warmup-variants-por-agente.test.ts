/**
 * LAS TRES VARIANTES CONSTRUIDAS POR EL AGENTE — el orquestador, sin gastar
 * una sola llamada al modelo (`opts.modelo` las sustituye).
 *
 * Lo que se prueba aquí es lo que distingue esto de una multiplicación:
 *   · que la instrucción que se emite es `escalar_a_variante` CON su contexto,
 *   · que a cada tamaño le llega SU regla de forma (la larga no puede crecer en
 *     activación; la corta obedece a la política, que sigue siendo decisión suya),
 *   · que la corta y la larga no salen marcadas «fuera de banda» como si fueran
 *     un error, porque su cruce viaja declarado,
 *   · y que no se llama al modelo cuando no hay banda de la que derivar tamaños.
 *
 * La pieza de partida es SUYA: la escalera de los sábados (50→100→200→400), la
 * más repetida de su histórico.
 */

import { describe, expect, it } from "vitest";

import {
  construirVariantesConAgente,
  resumenDeLasVariantes,
  type InyeccionDeModelo,
  type ParametrosDeConstruccion,
} from "@/lib/library/warmup-variants-por-agente";
import { PREGUNTA_ABIERTA_DEL_RECORTE } from "@/lib/library/warmup-variants";
import type { SalidaDelModeloEntender } from "@/lib/ai/swim/warmup-understanding";
import type { SalidaDelModeloModificar } from "@/lib/ai/swim/warmup-modification";
import type { SalidaDelModeloEntenderBikeRun } from "@/lib/ai/bike/warmup-understanding";
import type { SalidaDelModeloModificarBikeRun } from "@/lib/ai/bike/warmup-modification";
import type { TamanoDeVariante } from "@/lib/library/warmup-doctrine";

const fakeSupabase = {} as never;

/* ========================================================================== */
/* Su escalera de los sábados, y la lectura fiel de ella                      */
/* ========================================================================== */

const ESCALERA =
  '8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/10". 75Z1-25DESC · 4x200/15" 50Z2-150Z1. saltando estimulo · 2x400/10" 100Z1 - 100 prog Z3';

const LECTURA_FIEL: SalidaDelModeloEntender = {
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
      focoTecnico: null,
    },
    {
      textoOriginal: '2x400/10" 100Z1 - 100 prog Z3',
      papel: "activacion",
      metros: 800,
      segundos: null,
      zona: "Z3",
      material: [],
      estilos: [],
      focoTecnico: null,
    },
  ],
  totalMetrosDeclarado: 2400,
  esEscaleraDeLongitud: true,
  focoTecnicoDominante: null,
  notaDeFrontera: null,
  lecturaGlobal: "Escalera de longitud de 2.400 m que remata con un progresivo a Z3.",
};

function params(over: Partial<ParametrosDeConstruccion> = {}): ParametrosDeConstruccion {
  return {
    textoCrudo: ESCALERA,
    disciplineCode: "natacion",
    mainZone: "Z3",
    mainAmount: 800,
    levelN: 5,
    ...over,
  };
}

/* ========================================================================== */
/* Un agente de mentira que SÍ obedece la regla                               */
/* ========================================================================== */

/** El tramo de activación de su pieza, devuelto sin tocar. Los 800 m en Z3. */
const ACTIVACION_INTACTA = {
  texto: '2x400/10" 100Z1 - 100 prog Z3',
  papel: "activacion" as const,
  metros: 800,
  zona: "Z3",
  procedeDe: '2x400/10" 100Z1 - 100 prog Z3',
  cambio: "conservado" as const,
};

/** El SOLTAR con el que abren todos sus calentamientos, literal. */
const SOLTAR_INTACTO = {
  texto: '8x50/10" 1 Z1 - 1 25M25Z1',
  papel: "entrada" as const,
  metros: 400,
  zona: "Z1",
  procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
  cambio: "conservado" as const,
};

/**
 * El rodaje del medio, que es LO ÚNICO que se mueve: los dos tramos suaves de
 * en medio (`4x100` y `4x200`) se refunden en uno del tamaño que haga falta.
 */
const rodaje = (metros: number) => ({
  texto: `${metros} Z2`,
  papel: "aproximacion" as const,
  metros,
  zona: "Z2",
  procedeDe: '4x200/15" 50Z2-150Z1. saltando estimulo',
  cambio: "modificado" as const,
});

/**
 * Un agente que hace lo que se le pide: mueve SOLO el rodaje del medio y deja
 * quietos el soltar y la activación en las tres. Los prompts que recibe se
 * guardan para poder comprobar qué se le dijo.
 *
 * El núcleo intocable son 1.200 m (400 de soltar + 800 de activación), así que
 * los tamaños alcanzables con esta mecánica salen de ahí: `1.200 + rodaje`.
 */
function agenteQueObedece(rodajePorTamano: Partial<Record<TamanoDeVariante, number>>) {
  const prompts: Record<string, string> = {};
  const modelo: InyeccionDeModelo = {
    lecturaSwim: async () => LECTURA_FIEL,
    modificacionSwim: (tamano) => async ({ prompt }) => {
      prompts[tamano] = prompt;
      const salida: SalidaDelModeloModificar = {
        tramos: [SOLTAR_INTACTO, rodaje(rodajePorTamano[tamano] ?? 800), ACTIVACION_INTACTA],
        resumenDelCambio: `He movido solo el rodaje para la variante ${tamano}.`,
        loQueNoHeTocado: "El soltar y la activación.",
      };
      return salida;
    },
  };
  return { prompts, modelo };
}

/**
 * Los tres destinos de este peldaño a N10: 1.320 / 1.760 / 2.640 m, y el rodaje
 * que hace falta para clavarlos (destino − 1.200 m de núcleo intocable).
 *
 * Se usa N10 y no N5 a propósito: **a N5 la corta de este peldaño (1.120 m) es
 * MENOR que el núcleo intocable**, así que ningún agente que respete la política
 * conservadora puede llegar. Eso no es un defecto del test, es un caso real de
 * su catálogo y tiene su propia prueba más abajo.
 */
const RODAJE_N10 = { corta: 120, media: 560, larga: 1440 } as const;

/** Coordenada del mismo bloque a N10, donde los tres tamaños SÍ son alcanzables. */
const paramsN10 = (over: Partial<ParametrosDeConstruccion> = {}) =>
  params({ levelN: 10, ...over });

/* ========================================================================== */

describe("el orquestador emite `escalar_a_variante` con SU regla, una vez por tamaño", () => {
  it("una lectura + tres modificaciones, y las tres piezas salen distintas", async () => {
    const { modelo, prompts } = agenteQueObedece({ corta: 200, media: 800, larga: 1600 });
    const r = await construirVariantesConAgente(fakeSupabase, params(), { modelo });

    expect(r.status).toBe("ok");
    expect(r.llamadas).toBe(4); // 1 lectura + 3 modificaciones
    expect(r.variantes.map((v) => v.tamano)).toEqual(["corta", "media", "larga"]);
    expect(new Set(r.variantes.map((v) => v.texto)).size).toBe(3);
    // Los tres prompts existen y NO son el mismo: cada tamaño lleva su regla.
    expect(new Set(Object.values(prompts)).size).toBe(3);
  });

  it("a la LARGA se le dice que crece solo en rodaje; a la CORTA, la política", async () => {
    const { modelo, prompts } = agenteQueObedece({ corta: 200, media: 800, larga: 1600 });
    await construirVariantesConAgente(fakeSupabase, params(), { modelo });

    expect(prompts.larga).toMatch(/CRECE SOLO EN RODAJE SUAVE/);
    expect(prompts.larga).toMatch(/La ACTIVACIÓN NO CRECE con el tamaño/);
    expect(prompts.corta).toMatch(/QUITA DEL RODAJE Y NO TOQUES LA ACTIVACIÓN/);
    expect(prompts.media).toMatch(/LA REFERENCIA del bloque/);
  });

  it("el TOPE de la parte intensa es el MISMO en las tres", async () => {
    const { modelo } = agenteQueObedece({ corta: 200, media: 800, larga: 1600 });
    const r = await construirVariantesConAgente(fakeSupabase, params(), { modelo });
    expect(new Set(r.variantes.map((v) => v.topeDeActivacion)).size).toBe(1);
  });

  it("los papeles no son tres opciones iguales: solo la media es REFERENCIA", async () => {
    const { modelo } = agenteQueObedece({ corta: 200, media: 800, larga: 1600 });
    const r = await construirVariantesConAgente(fakeSupabase, params(), { modelo });
    expect(r.variantes.find((v) => v.tamano === "media")!.papel).toBe("referencia");
    expect(r.variantes.filter((v) => v.papel === "excepcion")).toHaveLength(2);
  });
});

describe("la regla se VERIFICA sobre lo que devuelve el agente, no se confía", () => {
  it("un agente que obedece sale con la instrucción CUMPLIDA en las tres", async () => {
    const { modelo } = agenteQueObedece(RODAJE_N10);
    const r = await construirVariantesConAgente(fakeSupabase, paramsN10(), { modelo });
    expect(r.variantes.map((v) => v.objetivo)).toEqual([1320, 1760, 2640]);
    for (const v of r.variantes) {
      expect(v.cumplida, `${v.tamano}: ${v.verificacion}`).toBe(true);
      expect(v.total).toBe(v.objetivo);
    }
  });

  it("un agente que llega al tamaño INFLANDO la activación sale NO cumplida", async () => {
    // MISMO tamaño final que la variante buena (2.640 m) y la misma distancia al
    // destino: lo único que cambia es DÓNDE están los metros nuevos. Un
    // multiplicador daría las dos por buenas.
    const modelo: InyeccionDeModelo = {
      lecturaSwim: async () => LECTURA_FIEL,
      modificacionSwim: () => async () => ({
        tramos: [
          SOLTAR_INTACTO,
          rodaje(640),
          // La activación pasa de 800 a 1.600 m: el total llega, la regla no.
          {
            ...ACTIVACION_INTACTA,
            texto: '4x400/10" 100Z1 - 100 prog Z3',
            metros: 1600,
            cambio: "modificado" as const,
          },
        ],
        resumenDelCambio: "He crecido metiendo más progresivos.",
        loQueNoHeTocado: "El soltar.",
      }),
    };
    const r = await construirVariantesConAgente(
      fakeSupabase,
      paramsN10({ tamanos: ["larga"] }),
      { modelo },
    );
    const larga = r.variantes[0];
    expect(larga.total).toBe(2640);
    expect(larga.objetivo).toBe(2640);
    expect(larga.cumplida).toBe(false);
    expect(larga.verificacion).toMatch(/HA CRECIDO con el tamaño, y no debía/);
  });

  it("cuenta los tramos que salen LITERALES, que es como se mide «no reescribas»", async () => {
    const { modelo } = agenteQueObedece(RODAJE_N10);
    const r = await construirVariantesConAgente(fakeSupabase, paramsN10(), { modelo });
    for (const v of r.variantes) {
      // Dos de tres vuelven idénticos: el soltar y la activación. Solo se movió
      // el rodaje del medio, que es lo que la instrucción autoriza a tocar.
      expect(v.tramos).toBe(3);
      expect(v.conservados).toBe(2);
    }
  });
});

describe("la CORTA y la LARGA se salen de la banda A PROPÓSITO, no por error", () => {
  it("el cruce sale declarado y la comprobación de tamaño no lo marca en rojo", async () => {
    const { modelo } = agenteQueObedece(RODAJE_N10);
    const r = await construirVariantesConAgente(fakeSupabase, paramsN10(), { modelo });
    const larga = r.variantes.find((v) => v.tamano === "larga")!;
    // 2.640 m está muy por encima de su banda [1.300, 2.100] — y es el punto.
    expect(larga.total).toBe(2640);
    const tamano = larga.comprobaciones.find((c) => c.id === "tamano_en_banda")!;
    expect(tamano.estado).toBe("ok");
    expect(tamano.detalle).toMatch(/A PROPÓSITO/);
  });

  it("pero pasarse del permiso declarado SÍ se marca: no es un cheque en blanco", async () => {
    // La declaración de la larga dice «hasta 2.640 m». Una pieza de 3.200 vuelve
    // a ser un aviso — si no, «cruzar a propósito» valdría para cualquier cosa.
    const { modelo } = agenteQueObedece({ larga: 2000 });
    const r = await construirVariantesConAgente(
      fakeSupabase,
      paramsN10({ tamanos: ["larga"] }),
      { modelo },
    );
    expect(r.variantes[0].total).toBe(3200);
    const tamano = r.variantes[0].comprobaciones.find((c) => c.id === "tamano_en_banda")!;
    expect(tamano.estado).toBe("aviso");
  });
});

/**
 * ⚠️ EL SUELO ES LA PARTE INTENSA SOLA. La primera serie también se conserva —el
 * brief lo promete— pero conservarla NO significa mantenerle los metros: SU
 * mecánica es bajarle repeticiones y abrir la pausa. Medido en vivo el
 * 2026-08-19 sobre su pieza `8x100/10" AL M/ESP/BR…`, el agente la recortó a
 * `4x100/15"` conservando la activación entera y cumpliendo la instrucción.
 * Contar los metros de la primera serie como intocables daba un aviso FALSO
 * sobre un recorte perfecto, así que el suelo es solo la parte intensa.
 */
describe("una CORTA que no cabe ni con la parte intensa sola se avisa ANTES", () => {
  /** Su pieza con la banda más estrecha posible: la corta cae bajo la activación. */
  const conActivacionEnorme = {
    lecturaSwim: async () => ({
      ...LECTURA_FIEL,
      tramos: [
        { ...LECTURA_FIEL.tramos[0], metros: 200 },
        { ...LECTURA_FIEL.tramos[3], metros: 1600 },
      ],
      totalMetrosDeclarado: 1800,
    }),
    modificacionSwim: () => async () => ({
      tramos: [SOLTAR_INTACTO, ACTIVACION_INTACTA],
      resumenDelCambio: "x",
      loQueNoHeTocado: "y",
    }),
  } satisfies InyeccionDeModelo;

  it("con 1.600 m de activación y una corta de 1.120 m, se dice que no cabe", async () => {
    const r = await construirVariantesConAgente(
      fakeSupabase,
      params({ tamanos: ["corta"] }),
      { modelo: conActivacionEnorme },
    );
    expect(r.variantes[0].objetivo).toBe(1120);
    expect(r.avisos.some((a) => /no llega ni a cubrir la parte INTENSA sola/.test(a))).toBe(true);
    expect(r.avisos.some((a) => /«quitar_activacion» sí llega/.test(a))).toBe(true);
  });

  it("NO salta sobre su pieza real, donde la corta sí cabe", async () => {
    // 800 m de activación contra una corta de 1.120: cabe recortando el rodaje.
    const { modelo } = agenteQueObedece({ corta: 120 });
    const r = await construirVariantesConAgente(
      fakeSupabase,
      params({ tamanos: ["corta"] }),
      { modelo },
    );
    expect(r.avisos.some((a) => /parte INTENSA sola/.test(a))).toBe(false);
  });

  it("tampoco salta con la política que SÍ puede llegar", async () => {
    const r = await construirVariantesConAgente(
      fakeSupabase,
      params({ tamanos: ["corta"], politicaDeRecorte: "quitar_activacion" }),
      { modelo: conActivacionEnorme },
    );
    expect(r.avisos.some((a) => /parte INTENSA sola/.test(a))).toBe(false);
  });
});

describe("la decisión pendiente viaja con el resultado, no se esconde", () => {
  it("se dice qué política se ha aplicado y cuáles son las otras dos", async () => {
    const { modelo } = agenteQueObedece({ corta: 200, media: 400, larga: 800 });
    const r = await construirVariantesConAgente(fakeSupabase, params(), { modelo });
    expect(r.politicaDeRecorte).toBe("proporcional");
    expect(r.preguntaAbierta).toBe(PREGUNTA_ABIERTA_DEL_RECORTE);

    const texto = resumenDeLasVariantes(r);
    expect(texto).toMatch(/POLÍTICA DE RECORTE APLICADA A LA CORTA: «proporcional»/);
    expect(texto).toMatch(/DECISIÓN PENDIENTE \(suya\)/);
    expect(texto).toMatch(/proporcional ← EL APLICADO/);
    expect(texto).toMatch(/quitar_activacion/);
    expect(texto).toMatch(/mas_activacion/);
  });

  it("cambiar la política cambia lo que se le pide al agente", async () => {
    const { modelo, prompts } = agenteQueObedece({ corta: 200, media: 400, larga: 800 });
    await construirVariantesConAgente(
      fakeSupabase,
      params({ tamanos: ["corta"], politicaDeRecorte: "quitar_activacion" }),
      { modelo },
    );
    expect(prompts.corta).toMatch(/QUITA LA ACTIVACIÓN PRIMERO/);
    expect(prompts.corta).not.toMatch(/QUITA DEL RODAJE Y NO TOQUES/);
  });
});

describe("sin banda NO se llama al modelo (una llamada cuesta dinero de verdad)", () => {
  it("natación sin volumen de principal devuelve la pregunta y CERO llamadas", async () => {
    let llamado = false;
    const modelo: InyeccionDeModelo = {
      lecturaSwim: async () => {
        llamado = true;
        return LECTURA_FIEL;
      },
    };
    const r = await construirVariantesConAgente(
      fakeSupabase,
      params({ mainAmount: null }),
      { modelo },
    );
    expect(r.status).toBe("sin_banda");
    expect(r.llamadas).toBe(0);
    expect(r.variantes).toHaveLength(0);
    expect(r.question).toMatch(/no hay de dónde derivar el tamaño/);
    expect(llamado).toBe(false);
  });
});

describe("si la pieza de partida no se parece a ningún tamaño del peldaño, se DICE", () => {
  it("una pieza muy por encima de las tres saca el aviso con los dos números", async () => {
    // Su escalera mide 2.400 m; a N1 los tres tamaños de este peldaño caen entre
    // 975 y 1.950. La pieza está por encima de todas, y eso no es un detalle:
    // lo que salga no será un retoque de la suya.
    const { modelo } = agenteQueObedece(RODAJE_N10);
    const r = await construirVariantesConAgente(fakeSupabase, params({ levelN: 1 }), { modelo });
    expect(r.totalDePartida).toBe(2400);
    expect(r.avisos.some((a) => /cae POR ENCIMA de todas/.test(a))).toBe(true);
  });

  it("y NO salta cuando la pieza cae dentro del rango de los tres", async () => {
    // A N10 el rango es 1.320-2.640 m y la pieza mide 2.400: dentro.
    const { modelo } = agenteQueObedece(RODAJE_N10);
    const r = await construirVariantesConAgente(fakeSupabase, paramsN10(), { modelo });
    expect(r.avisos.some((a) => /cae POR ENCIMA de todas/.test(a))).toBe(false);
  });
});

describe("tres variantes que salen con el MISMO texto se denuncian", () => {
  it("un agente que devuelve la misma pieza tres veces no cuela", async () => {
    const { modelo } = agenteQueObedece({ corta: 800, media: 800, larga: 800 });
    const r = await construirVariantesConAgente(fakeSupabase, paramsN10(), { modelo });
    expect(r.avisos.some((a) => /solo hay 1 TEXTO\(s\) distinto/.test(a))).toBe(true);
  });

  it("y no se denuncia cuando de verdad son tres", async () => {
    const { modelo } = agenteQueObedece(RODAJE_N10);
    const r = await construirVariantesConAgente(fakeSupabase, paramsN10(), { modelo });
    expect(r.avisos.some((a) => /TEXTO\(s\) distinto/.test(a))).toBe(false);
  });
});

/* ========================================================================== */
/* Carrera — la misma regla en segundos                                       */
/* ========================================================================== */

const CARRERA = "15' Z1 · 6x1'Z4 r=1'";

const LECTURA_CARRERA: SalidaDelModeloEntenderBikeRun = {
  tramos: [
    { textoOriginal: "15' Z1", papel: "entrada", segundos: 900, zona: "Z1", matizDeTerreno: null },
    {
      textoOriginal: "6x1'Z4 r=1'",
      papel: "aproximacion",
      segundos: 720,
      zona: "Z4",
      matizDeTerreno: null,
    },
  ],
  totalSegundosDeclarado: 1620,
  esProgresionDeZona: true,
  notaDeFrontera: null,
  lecturaGlobal: "Rodaje suave de 15' y seis toques de un minuto en Z4.",
};

describe("carrera: la misma regla, en segundos y con el vocabulario correcto", () => {
  it("a la larga se le habla de APROXIMACIÓN y de alargar la ENTRADA", async () => {
    const prompts: Record<string, string> = {};
    const modelo: InyeccionDeModelo = {
      lecturaBikeRun: async () => LECTURA_CARRERA,
      modificacionBikeRun: (tamano) => async ({ prompt }) => {
        prompts[tamano] = prompt;
        const salida: SalidaDelModeloModificarBikeRun = {
          tramos: [
            {
              texto: "20' Z1",
              papel: "entrada",
              segundos: 1200,
              zona: "Z1",
              procedeDe: "15' Z1",
              cambio: "modificado",
            },
            {
              texto: "6x1'Z4 r=1'",
              papel: "aproximacion",
              segundos: 720,
              zona: "Z4",
              procedeDe: "6x1'Z4 r=1'",
              cambio: "conservado",
            },
          ],
          resumenDelCambio: "He alargado solo la entrada.",
          loQueNoHeTocado: "Los toques en Z4.",
        };
        return salida;
      },
    };

    const r = await construirVariantesConAgente(
      fakeSupabase,
      {
        textoCrudo: CARRERA,
        disciplineCode: "carrera",
        mainZone: "Z4",
        mainAmount: 2400,
        levelN: 5,
        tamanos: ["larga"],
      },
      { modelo },
    );

    expect(r.unidad).toBe("s");
    expect(prompts.larga).toMatch(/La APROXIMACIÓN NO CRECE con el tamaño/);
    expect(prompts.larga).toMatch(/Alarga la ENTRADA/);
    expect(prompts.larga).not.toMatch(/el soltar/);
    // Y la aproximación no ha crecido: 720 s antes y después.
    expect(r.variantes[0].verificacion).toMatch(/Aproximación: 720 s → 720 s/);
  });
});

/* ========================================================================== */
/* Lectura y coste                                                            */
/* ========================================================================== */

describe("la lectura de SU pieza viaja entera, avisos incluidos", () => {
  it("un agente que REESCRIBE su texto al leerlo se caza y se dice", async () => {
    const modelo: InyeccionDeModelo = {
      // «Mejora» la errata y separa las siglas: dos cosas que no puede hacer.
      lecturaSwim: async () => ({
        ...LECTURA_FIEL,
        tramos: [
          {
            ...LECTURA_FIEL.tramos[0],
            textoOriginal: '8x50/10" 1 Z1 - 1 25 M 25 Z1',
          },
          ...LECTURA_FIEL.tramos.slice(1),
        ],
      }),
      modificacionSwim: () => async () => ({
        tramos: [SOLTAR_INTACTO, rodaje(400), ACTIVACION_INTACTA],
        resumenDelCambio: "x",
        loQueNoHeTocado: "y",
      }),
    };
    const r = await construirVariantesConAgente(
      fakeSupabase,
      params({ tamanos: ["media"] }),
      { modelo },
    );
    expect(r.avisosDeLaLectura.some((a) => /NO aparecen literalmente/.test(a))).toBe(true);
    expect(r.lecturaGlobal).toContain("Escalera de longitud");
  });

  it("con el modelo inyectado el coste es null — que NO es cero", async () => {
    const { modelo } = agenteQueObedece({ corta: 200, media: 400, larga: 800 });
    const r = await construirVariantesConAgente(fakeSupabase, params(), { modelo });
    expect(r.coste).toBeNull();
  });
});
