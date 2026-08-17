import { describe, it, expect } from "vitest";

import {
  CLAVES_INSTRUCCION_BIKE_RUN,
  construirPromptModificarBikeRun,
  diffPorTramosBikeRun,
  indiceDeContinuidadBikeRun,
  modificarCalentamientoBikeRun,
  nivelDeLaInstruccion,
  objetivoConNivelBikeRun,
  resolverBandaBikeRun,
  totalSegundosConFuente,
  verificarInstruccionBikeRun,
  zonaPicoDeTramosBikeRun,
  type ModificarBikeRunParams,
  type SalidaDelModeloModificarBikeRun,
} from "@/lib/ai/bike/warmup-modification";
import type { LecturaCalentamientoBikeRun } from "@/lib/ai/bike/warmup-understanding";

const fakeSupabase = {} as never;

/* ========================================================================== */
/* Sus piezas                                                                 */
/* ========================================================================== */

/** Su forma dominante, dimensionada dentro de la banda de Z3+ (840 s = 14'). */
const SECUENCIA = "6'Z1 · 4x1'Z5 r=1'";

const LECTURA: LecturaCalentamientoBikeRun = {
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
  nAproximaciones: 1,
  esProgresionDeZona: true,
  notaDeFrontera: null,
  lecturaGlobal: "Entrada suave de 6' y cuatro toques a la zona del principal.",
};

/** La misma pieza pero MUY troceada: el punto de partida de «más continuo». */
const TROCEADA = "6'Z1 · 8x30\"Z5 r=1'";

const LECTURA_TROCEADA: LecturaCalentamientoBikeRun = {
  ...LECTURA,
  tramos: [
    LECTURA.tramos[0],
    {
      textoOriginal: '8x30"Z5 r=1\'',
      papel: "aproximacion",
      segundos: 720,
      zona: "Z5",
      matizDeTerreno: null,
    },
  ],
  totalSegundosDeclarado: 1080,
  lecturaGlobal: "Entrada suave de 6' y ocho toques cortos de 30\".",
};

/** Solo entrada: la forma de un rodaje suave, sin aproximación. */
const SOLO_ENTRADA = "8'Z1";

const LECTURA_SOLO_ENTRADA: LecturaCalentamientoBikeRun = {
  tramos: [
    { textoOriginal: "8'Z1", papel: "entrada", segundos: 480, zona: "Z1", matizDeTerreno: null },
  ],
  totalSegundosDeclarado: 480,
  nAproximaciones: 0,
  esProgresionDeZona: false,
  notaDeFrontera: null,
  lecturaGlobal: "Ocho minutos rodando suave.",
};

function params(over: Partial<ModificarBikeRunParams> = {}): ModificarBikeRunParams {
  return {
    textoCrudo: SECUENCIA,
    disciplineCode: "ciclismo",
    lectura: LECTURA,
    instruccion: { clave: "menos_tiempo" },
    mainZone: "Z5",
    mainDurationS: 3600,
    levelN: 5,
    ...over,
  };
}

function modeloQueDevuelve(salida: SalidaDelModeloModificarBikeRun) {
  const prompts: string[] = [];
  return {
    prompts,
    generate: async ({ prompt }: { system: string; prompt: string }) => {
      prompts.push(prompt);
      return salida;
    },
  };
}

const tramo = (
  texto: string,
  segundos: number | null,
  over: Partial<SalidaDelModeloModificarBikeRun["tramos"][number]> = {},
): SalidaDelModeloModificarBikeRun["tramos"][number] => ({
  texto,
  papel: "entrada",
  segundos,
  zona: "Z1",
  procedeDe: null,
  cambio: "anadido",
  ...over,
});

/** La entrada y la aproximación de su pieza, devueltas sin tocar. */
const sinTocar: SalidaDelModeloModificarBikeRun["tramos"] = [
  tramo("6'Z1", 360, { procedeDe: "6'Z1", cambio: "conservado" }),
  tramo("4x1'Z5 r=1'", 480, {
    papel: "aproximacion",
    zona: "Z5",
    procedeDe: "4x1'Z5 r=1'",
    cambio: "conservado",
  }),
];

/* ========================================================================== */

describe("son TRES instrucciones, y las dos de natación no están", () => {
  it("el catálogo es exactamente el de bici/carrera", () => {
    expect([...CLAVES_INSTRUCCION_BIKE_RUN]).toEqual([
      "menos_tiempo",
      "mas_continuo",
      "escalar_a_nivel",
    ]);
    // `cambiar_foco_tecnico` no cabe (aquí no hay técnica) y `sin_poyete` es de
    // piscina. Ofrecerlas sería invitar a romper la doctrina.
    expect([...CLAVES_INSTRUCCION_BIKE_RUN] as string[]).not.toContain("cambiar_foco_tecnico");
    expect([...CLAVES_INSTRUCCION_BIKE_RUN] as string[]).not.toContain("sin_poyete");
  });
});

describe("«menos tiempo»: el total tiene que HABER BAJADO, medido", () => {
  it("baja de verdad ⇒ cumplida, y la pieza sale ACEPTADA", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("4'Z1", 240, { procedeDe: "6'Z1", cambio: "modificado" }),
        tramo("3x1'Z5 r=1'", 360, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Entrada de 6' a 4' y un toque menos.",
      loQueNoHeTocado: "La forma: entrada suave y toques a Z5.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.totalAntes).toBe(840);
    expect(out.totalDespues).toBe(600);
    expect(out.verificacion.cumplida).toBe(true);
    expect(out.verificacion.detalle).toMatch(/−240 s/);
    expect(out.textoDespues).toBe("4'Z1 + 3x1'Z5 r=1'");
    expect(out.durasIntroducidas).toHaveLength(0);
    expect(out.avisos).toEqual([]);
    expect(out.estado).toBe("aceptada");
  });

  it("NO baja ⇒ la verificación falla (esta rama puede salir en rojo)", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("12'Z1", 720, { procedeDe: "6'Z1", cambio: "modificado" }),
        tramo("4x1'Z5 r=1'", 480, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "He alargado la entrada.",
      loQueNoHeTocado: "Los toques.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.totalDespues).toBe(1200);
    expect(out.verificacion.cumplida).toBe(false);
    expect(out.verificacion.detalle).toMatch(/no ha bajado/);
    expect(out.estado).toBe("aceptada_con_reparos");
  });

  it("si la ENTRADA desaparece, se dice: el brief promete conservarla", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("3x1'Z5 r=1'", 360, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Me he cargado la entrada.",
      loQueNoHeTocado: "Nada.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });
    expect(out.avisos.join(" ")).toMatch(/SIN ENTRADA/);
  });
});

describe("«más continuo»: menos repeticiones SIN perder duración", () => {
  it("junta 8x30\" en 4x1' sin bajar el reloj ⇒ cumplida", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("6'Z1", 360, { procedeDe: "6'Z1", cambio: "conservado" }),
        tramo("4x1'Z5 r=2'", 720, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: '8x30"Z5 r=1\'',
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Ocho toques de 30\" pasan a cuatro de 1'.",
      loQueNoHeTocado: "La entrada y el tiempo total.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({
        textoCrudo: TROCEADA,
        lectura: LECTURA_TROCEADA,
        instruccion: { clave: "mas_continuo" },
      }),
      { generate },
    );

    expect(out.totalAntes).toBe(1080);
    expect(out.totalDespues).toBe(1080);
    expect(out.verificacion.cumplida).toBe(true);
    expect(out.verificacion.medidaAntes).toBe("9 rep · 120 s/rep · 1080 s");
    expect(out.verificacion.medidaDespues).toBe("5 rep · 216 s/rep · 1080 s");
    expect(out.estado).not.toBe("rechazada");
  });

  it("si trocea MÁS, la verificación lo dice", () => {
    const v = verificarInstruccionBikeRun(
      "mas_continuo",
      null,
      [{ texto: "2x2'Z5 r=2'", segundos: 480 }],
      [{ texto: '8x30"Z5 r=1\'', segundos: 720 }],
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/no ha aflojado/);
  });

  /**
   * La trampa de esta instrucción, y por eso el detalle lleva el tiempo de
   * TRABAJO: juntar repeticiones borra los descansos, y el reloj total baja
   * aunque el trabajo sea el mismo. El veredicto es el que es (la regla dice que
   * la duración no baja), pero sin el segundo número el entrenador no puede
   * distinguir "ha recortado" de "han desaparecido las pausas".
   */
  it("aflojar el troceado a costa de los descansos NO cumple — y se explica por qué", () => {
    const v = verificarInstruccionBikeRun(
      "mas_continuo",
      null,
      [{ texto: '8x30"Z5 r=1\'', segundos: 720 }],
      [{ texto: "4x1'Z5 r=1'", segundos: 480 }],
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/la duración ha BAJADO/);
    expect(v.detalle).toMatch(/El TRABAJO no ha bajado \(240 s → 240 s\)/);
  });

  it("el índice de continuidad son segundos por repetición", () => {
    expect(indiceDeContinuidadBikeRun([{ texto: '8x30"Z5 r=1\'', segundos: 720 }])).toBe(90);
    expect(indiceDeContinuidadBikeRun([{ texto: "6'Z1", segundos: 360 }])).toBe(360);
  });
});

describe("«escalar a nivel»: acercarse al objetivo del peldaño", () => {
  it("a N1 la pieza encoge hacia el objetivo ⇒ cumplida", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("4'Z1", 240, { procedeDe: "6'Z1", cambio: "modificado" }),
        tramo("3x1'Z5 r=1'", 360, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Escalada a N1: entrada más corta y un toque menos.",
      loQueNoHeTocado: "La forma.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({ instruccion: { clave: "escalar_a_nivel", argumento: "N1" } }),
      { generate },
    );

    // El nivel del ARGUMENTO manda sobre el del atleta (que aquí es N5).
    expect(out.nivelAplicado).toBe(1);
    expect(out.banda?.fuente).toBe("zona");
    expect(out.banda?.banda).toEqual({ min: 600, max: 900, objetivo: 750 });
    expect(out.objetivoConNivel).toBe(600); // 750 × 0,80, clampeado al mínimo
    expect(out.verificacion.cumplida).toBe(true);
    expect(out.verificacion.medidaDespues).toBe("600 s (Δ0)");
  });

  it("si se ALEJA del objetivo del nivel, no cumple", () => {
    const v = verificarInstruccionBikeRun(
      "escalar_a_nivel",
      "N1",
      [{ texto: "6'Z1 + 4x1'Z5 r=1'", segundos: 840 }],
      [{ texto: "20'Z1 + 4x1'Z5 r=1'", segundos: 1680 }],
      { objetivoConNivel: 600 },
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/No se ha acercado/);
  });

  it("sin banda (ni zona ni duración del principal) no se inventa un veredicto", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: sinTocar,
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({
        mainZone: null,
        mainDurationS: null,
        instruccion: { clave: "escalar_a_nivel", argumento: "N3" },
      }),
      { generate },
    );
    expect(out.banda).toBeNull();
    expect(out.objetivoConNivel).toBeNull();
    expect(out.verificacion.cumplida).toBeNull();
    expect(out.verificacion.detalle).toMatch(/Sin objetivo de nivel/);
  });

  it("un nivel ilegible no se inventa: se cae al del atleta y se DICE", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: sinTocar,
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({ instruccion: { clave: "escalar_a_nivel", argumento: "muy fácil" } }),
      { generate },
    );
    expect(out.nivelAplicado).toBe(5); // el del atleta
    expect(out.avisos.join(" ")).toMatch(/necesita un nivel N1-N10/);
  });

  it("`nivelDeLaInstruccion` lee sus formas y rechaza lo que no es N1-N10", () => {
    expect(nivelDeLaInstruccion("N3")).toBe(3);
    expect(nivelDeLaInstruccion("nivel 10")).toBe(10);
    expect(nivelDeLaInstruccion("7")).toBe(7);
    expect(nivelDeLaInstruccion("N12")).toBeNull();
    expect(nivelDeLaInstruccion("N0")).toBeNull();
    expect(nivelDeLaInstruccion("fácil")).toBeNull();
    expect(nivelDeLaInstruccion(null)).toBeNull();
  });

  it("el nivel multiplica TODO el volumen, y no saca a la pieza de su banda", () => {
    const z5 = resolverBandaBikeRun("Z5", 3600)!;
    expect(objetivoConNivelBikeRun(z5.banda, 1)).toBe(600); // clampeado al min
    expect(objetivoConNivelBikeRun(z5.banda, 5)).toBe(700);
    expect(objetivoConNivelBikeRun(z5.banda, 10)).toBe(825);
    // Sin nivel, factor 1: no se ajusta nada.
    expect(objetivoConNivelBikeRun(z5.banda, null)).toBe(750);
  });
});

describe("la regla de zona se EJECUTA, en los dos sentidos", () => {
  it("Z1: meter aproximación donde no hay salto que preparar ⇒ RECHAZADA", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("8'Z1", 480, { procedeDe: "8'Z1", cambio: "conservado" }),
        tramo("4x1'Z5 r=1'", 480, { papel: "aproximacion", zona: "Z5" }),
      ],
      resumenDelCambio: "Le he puesto unos toques.",
      loQueNoHeTocado: "La entrada.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      // Se parte de la pieza SIN aproximación: así el rojo es de la modificación.
      params({
        textoCrudo: SOLO_ENTRADA,
        lectura: LECTURA_SOLO_ENTRADA,
        mainZone: "Z1",
      }),
      { generate },
    );

    expect(out.estado).toBe("rechazada");
    expect(out.motivoRechazo).toMatch(/Aproximación según la zona/i);
    expect(out.durasIntroducidas.join(" ")).toMatch(/Aproximación según la zona/i);
    expect(out.durasHeredadas).toHaveLength(0);
    // Y el texto rechazado SE DEVUELVE: el entrenador tiene que poder verlo.
    expect(out.textoDespues).toBe("8'Z1 + 4x1'Z5 r=1'");
  });

  it("Z1: sin aproximación, la misma pieza pasa", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [tramo("8'Z1", 480, { procedeDe: "8'Z1", cambio: "conservado" })],
      resumenDelCambio: "Sin cambios.",
      loQueNoHeTocado: "Todo.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({
        textoCrudo: SOLO_ENTRADA,
        lectura: LECTURA_SOLO_ENTRADA,
        mainZone: "Z1",
        instruccion: { clave: "mas_continuo" },
      }),
      { generate },
    );
    expect(out.comprobaciones.find((c) => c.id === "activacion_segun_zona")!.estado).toBe("ok");
    expect(out.estado).not.toBe("rechazada");
    expect(out.banda?.banda).toEqual({ min: 0, max: 600, objetivo: 450 });
  });

  /**
   * La TRADUCCIÓN DE VOCABULARIO, ejercitada donde de verdad importa.
   *
   * `esSerieDeActivacion` acepta una serie por su ROL **o** por su zona (Z3+).
   * Con una aproximación de Z5, la zona sola ya la salva y la traducción no se
   * nota. El caso que la hace load-bearing es este: una aproximación suya que se
   * queda en Z2. Si su «aproximación» de bici no se tradujera a la `activacion`
   * de `warmup-checks`, esta pieza saldría RECHAZADA por no traer aproximación
   * teniéndola delante.
   */
  it("su «aproximación» cuenta aunque no llegue a Z3: es la traducción de vocabulario", async () => {
    const lecturaSuave: LecturaCalentamientoBikeRun = {
      tramos: [
        { textoOriginal: "10'Z1", papel: "entrada", segundos: 600, zona: "Z1", matizDeTerreno: null },
        {
          textoOriginal: "4x1'Z2 r=1'",
          papel: "aproximacion",
          segundos: 480,
          zona: "Z2",
          matizDeTerreno: null,
        },
      ],
      totalSegundosDeclarado: 1080,
      nAproximaciones: 1,
      esProgresionDeZona: true,
      notaDeFrontera: null,
      lecturaGlobal: "Entrada de 10' y cuatro minutos sueltos en Z2.",
    };
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("10'Z1", 600, { procedeDe: "10'Z1", cambio: "conservado" }),
        tramo("4x1'Z2 r=1'", 480, {
          papel: "aproximacion",
          zona: "Z2",
          procedeDe: "4x1'Z2 r=1'",
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "Sin cambios.",
      loQueNoHeTocado: "Todo.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({
        textoCrudo: "10'Z1 · 4x1'Z2 r=1'",
        lectura: lecturaSuave,
        mainZone: "Z3",
        instruccion: { clave: "mas_continuo" },
      }),
      { generate },
    );

    expect(out.comprobaciones.find((c) => c.id === "activacion_segun_zona")!.estado).toBe("ok");
    expect(out.estado).not.toBe("rechazada");
    expect(out.durasIntroducidas).toHaveLength(0);
  });

  it("Z5: quitarle la aproximación a un principal duro ⇒ RECHAZADA", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [tramo("6'Z1", 360, { procedeDe: "6'Z1", cambio: "conservado" })],
      resumenDelCambio: "Me he quedado solo con la entrada.",
      loQueNoHeTocado: "La entrada.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.estado).toBe("rechazada");
    expect(out.durasIntroducidas.join(" ")).toMatch(/Aproximación según la zona/i);
    expect(out.comprobaciones.find((c) => c.id === "activacion_segun_zona")!.detalle).toMatch(
      /entraría en frío/,
    );
  });
});

/**
 * HALLAZGO, no fallo del motor — y la decisión es SUYA, no del agente.
 *
 * Con el principal en Z2 sus dos reglas se cruzan:
 *   · `bandaPorZonaBiciCarrera` marca Z1-Z2 como pieza OPCIONAL (el inicio
 *     progresivo ya calienta: tres estudios nulos a 20-30').
 *   · `ZONA_MINIMA_CON_ACTIVACION` = 2 hace que de Z2 en adelante SÍ haya que
 *     aproximar, y esa regla es DURA.
 *
 * O sea: un rodaje suyo de Z2 con solo entrada sale RECHAZADO por una regla,
 * mientras la otra dice que ni siquiera hacía falta la pieza. Aquí no se
 * reescribe ninguna de las dos: manda `comprobarCalentamiento`, que es el juez, y
 * la contradicción se DECLARA para que la resuelva él.
 */
describe("HALLAZGO: en Z2 sus dos reglas se contradicen, y se declara", () => {
  it("la banda dice OPCIONAL y el juez la rechaza por falta de aproximación", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [tramo("8'Z1", 480, { procedeDe: "8'Z1", cambio: "conservado" })],
      resumenDelCambio: "Sin cambios.",
      loQueNoHeTocado: "Todo.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({
        textoCrudo: SOLO_ENTRADA,
        lectura: LECTURA_SOLO_ENTRADA,
        mainZone: "Z2",
        instruccion: { clave: "mas_continuo" },
      }),
      { generate },
    );

    expect(out.banda?.porZona?.opcional).toBe(true);
    expect(out.estado).toBe("rechazada");
    expect(out.avisos.join(" ")).toMatch(/sus dos reglas se cruzan/);
    expect(out.avisos.join(" ")).toMatch(/Cuál cede es decisión tuya/);
  });
});

describe("INNEGOCIABLE se rechaza; VARIACIÓN se informa", () => {
  it("colar TÉCNICA en bici ⇒ RECHAZADA, y se dice que la ha roto la modificación", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("10'Z1 movilidad articular", 600, { procedeDe: "6'Z1", cambio: "modificado" }),
        tramo("4x1'Z5 r=1'", 480, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "He abierto con movilidad.",
      loQueNoHeTocado: "Los toques.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    // Guard: si el motor dejara de rechazar, este test NO puede seguir en verde
    // comprobando otra cosa.
    expect(out.estado).toBe("rechazada");
    expect(out.motivoRechazo).toMatch(/Sin técnica/);
    expect(out.durasIntroducidas).toContain("Sin técnica");
    expect(out.durasHeredadas).toHaveLength(0);
    expect(out.avisos.join(" ")).toMatch(/0 de 147 sesiones de bici/);
  });

  it("una regla dura que YA venía rota de su pieza sale como HEREDADA", async () => {
    // Su pieza original ya lleva aproximación… con el principal en Z1.
    const { generate } = modeloQueDevuelve({
      tramos: sinTocar,
      resumenDelCambio: "Conservado.",
      loQueNoHeTocado: "Todo.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({ mainZone: "Z1" }),
      { generate },
    );

    expect(out.estado).toBe("rechazada");
    expect(out.durasHeredadas.join(" ")).toMatch(/Aproximación según la zona/i);
    expect(out.durasIntroducidas).toHaveLength(0);
    expect(out.motivoRechazo).toMatch(/Ya venía rota/);
  });

  it("salirse de la banda de tamaño es FORMA: avisa y NO rechaza", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("50'Z1", 3000, { procedeDe: "6'Z1", cambio: "modificado" }),
        tramo("4x1'Z5 r=1'", 480, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "Entrada larguísima.",
      loQueNoHeTocado: "Los toques.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    const c = out.comprobaciones.find((c) => c.id === "tamano_en_banda")!;
    expect(c.estado).toBe("aviso");
    expect(c.dura).toBe(false);
    expect(out.estado).not.toBe("rechazada");
    // El aviso lleva la procedencia de SU banda por zona, no la de natación.
    expect(c.detalle).toMatch(/Banda POR ZONA/);
    expect(c.detalle).not.toMatch(/0,86/);
  });

  it("sin zona del principal la banda cae al RATIO de respaldo, y se dice", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: sinTocar,
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({ mainZone: null }),
      { generate },
    );
    expect(out.banda?.fuente).toBe("ratio");
    expect(out.avisos.join(" ")).toMatch(/RATIO de respaldo/);
    // Y la doctrina no juzga la aproximación sin saber qué viene detrás.
    expect(out.comprobaciones.find((c) => c.id === "activacion_segun_zona")!.estado).toBe(
      "no_aplica",
    );
  });
});

describe("la subida de intensidad que nadie pidió se caza", () => {
  it("de Z5 a Z6 con «menos tiempo» ⇒ avisado", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("4'Z1", 240, { procedeDe: "6'Z1", cambio: "modificado" }),
        tramo("3x1'Z6 r=1'", 360, {
          papel: "aproximacion",
          zona: "Z6",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Menos volumen, más chispa.",
      loQueNoHeTocado: "La forma.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.avisos.join(" ")).toMatch(/SUBE la zona pico de Z5 a Z6/);
    expect(out.estado).toBe("aceptada_con_reparos");
  });

  it("si el pico no sube, no se avisa de nada", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: sinTocar,
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({ instruccion: { clave: "mas_continuo" } }),
      { generate },
    );
    expect(out.avisos.join(" ")).not.toMatch(/SUBE la zona pico/);
  });

  it("`zonaPicoDeTramosBikeRun` lee también la potencia de bici (PZ6)", () => {
    expect(zonaPicoDeTramosBikeRun([{ texto: "6'Z1", zona: "Z1" }])).toBe(1);
    expect(zonaPicoDeTramosBikeRun([{ texto: "4x1'PZ6 r=1'", zona: null }])).toBe(6);
    expect(zonaPicoDeTramosBikeRun([{ texto: "6'", zona: null }])).toBeNull();
  });
});

describe("el DIFF se mide; la etiqueta del modelo se contrasta", () => {
  it("conservado / modificado / quitado, contados sobre el texto", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [tramo("6'Z1", 360, { procedeDe: "6'Z1", cambio: "conservado" })],
      resumenDelCambio: "Quitados los toques.",
      loQueNoHeTocado: "La entrada.",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    const porCambio = out.diff.reduce<Record<string, number>>((a, f) => {
      a[f.cambio] = (a[f.cambio] ?? 0) + 1;
      return a;
    }, {});
    expect(porCambio).toEqual({ conservado: 1, quitado: 1 });
    expect(out.diff.find((f) => f.cambio === "quitado")!.antes).toBe("4x1'Z5 r=1'");
  });

  it('un "conservado" sobre un texto que cambió sale avisado', async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("4'Z1", 240, { procedeDe: "6'Z1", cambio: "conservado" }), // ← miente
        tramo("4x1'Z5 r=1'", 480, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.avisos.join(" ")).toMatch(/se etiquetan distinto/);
    expect(out.tramosDespues[0].cambioMedido).toBe("modificado");
    expect(out.tramosDespues[0].cambioDeclarado).toBe("conservado");
  });

  it("empareja por texto idéntico aunque el modelo no diga de dónde viene", () => {
    const filas = diffPorTramosBikeRun(LECTURA.tramos, [
      {
        texto: "4x1'Z5 r=1'",
        papel: "aproximacion",
        segundos: 480,
        zona: "Z5",
        procedeDe: null,
        cambioDeclarado: "anadido",
        cambioMedido: "conservado",
      },
    ]);
    expect(filas[0].cambio).toBe("conservado");
    expect(filas.filter((f) => f.cambio === "quitado")).toHaveLength(1);
  });

  it("la COSTURA de la importación no viaja a la pieza modificada", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("6'Z1 ·", 360, { procedeDe: "6'Z1 ·", cambio: "conservado" }),
        tramo("3x1'Z5 r=1'", 360, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });

    expect(out.textoDespues).toBe("6'Z1 + 3x1'Z5 r=1'");
    // Y el emparejamiento sigue funcionando pese a la costura del `procedeDe`.
    expect(out.tramosDespues[0].cambioMedido).toBe("conservado");
  });
});

describe("el número que se enseña dice de dónde sale", () => {
  it("un total que MEZCLA segundos del agente con segundos de la regex lo declara", () => {
    const m = totalSegundosConFuente([
      { texto: "6'Z1", segundos: 360 },
      { texto: "4x1'Z5 r=1'", segundos: null },
    ]);
    expect(m.medidosPorRegex).toEqual(["4x1'Z5 r=1'"]);
    expect(m.total).toBe(840);
    // Sin tramos sin medir, no hay mezcla que declarar.
    expect(totalSegundosConFuente([{ texto: "6'Z1", segundos: 360 }]).medidosPorRegex).toEqual([]);
  });

  it("una notación que el parser no entiende sale marcada, no colada", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("20min Z1", 1200, { procedeDe: "6'Z1", cambio: "modificado" }),
        tramo("4x1'Z5 r=1'", 480, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1'",
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(fakeSupabase, params(), { generate });
    expect(out.avisos.join(" ")).toMatch(/no se ha podido leer como notación de ciclismo/);
  });

  it("el matiz de terreno que se cae sin que nadie lo pidiera sale avisado", async () => {
    const conTerreno: LecturaCalentamientoBikeRun = {
      ...LECTURA,
      tramos: [
        LECTURA.tramos[0],
        { ...LECTURA.tramos[1], textoOriginal: "4x1'Z5 r=1' cuesta 5-7%", matizDeTerreno: "cuesta 5-7%" },
      ],
    };
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("6'Z1", 360, { procedeDe: "6'Z1", cambio: "conservado" }),
        tramo("3x1'Z5 r=1'", 360, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: "4x1'Z5 r=1' cuesta 5-7%",
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({ textoCrudo: "6'Z1 · 4x1'Z5 r=1' cuesta 5-7%", lectura: conTerreno }),
      { generate },
    );
    expect(out.avisos.join(" ")).toMatch(/perdido el matiz de terreno/);
    expect(out.avisos.join(" ")).toMatch(/cuesta 5-7%/);
  });
});

describe("el prompt no impone plantilla y sí lleva la procedencia", () => {
  it("la banda por ZONA va con su procedencia de la literatura", () => {
    const p = construirPromptModificarBikeRun(params());
    expect(p).toMatch(/Banda por ZONA del principal/);
    expect(p).toMatch(/Burnley 2005/);
    expect(p).toMatch(/ORIENTACIÓN, no muro/);
  });

  it("sin zona se dice que el número sale del ratio y es el más flojo", () => {
    const p = construirPromptModificarBikeRun(params({ mainZone: null }));
    expect(p).toMatch(/RATIO de respaldo/);
    expect(p).toMatch(/el número más flojo/);
  });

  it("en Z1-Z2 se dice que la pieza es OPCIONAL, para no inflarla", () => {
    const p = construirPromptModificarBikeRun(params({ mainZone: "Z1" }));
    expect(p).toMatch(/es OPCIONAL/);
  });

  it("la instrucción llega con su brief entero y el nivel pedido", () => {
    const p = construirPromptModificarBikeRun(
      params({ instruccion: { clave: "escalar_a_nivel", argumento: "N8" } }),
    );
    expect(p).toMatch(/ESCALA la pieza al nivel N8/);
    expect(p).toMatch(/TODO el volumen/);
    // Y el objetivo del prompt usa el nivel PEDIDO (N8), no el del atleta (N5).
    expect(p).toMatch(/Ajustado a N8/);
  });

  it("la progresión de zonas de su pieza se protege explícitamente", () => {
    expect(construirPromptModificarBikeRun(params())).toMatch(/PROGRESA en zona/);
  });

  it("carrera se identifica como tal", () => {
    expect(construirPromptModificarBikeRun(params({ disciplineCode: "carrera" }))).toMatch(
      /Disciplina: CARRERA/,
    );
  });
});
