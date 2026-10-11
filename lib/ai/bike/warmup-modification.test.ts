import { describe, it, expect } from "vitest";

import {
  CLAVES_INSTRUCCION_BIKE_RUN,
  CLAVES_INSTRUCCION_DE_VARIANTE_BIKE_RUN,
  cantidadDeAproximacion,
  construirPromptModificarBikeRun,
  diffPorTramosBikeRun,
  indiceDeContinuidadBikeRun,
  modificarCalentamientoBikeRun,
  nivelDeLaInstruccion,
  objetivoConNivelBikeRun,
  resolverBandaBikeRun,
  totalSegundosConFuente,
  verificarInstruccionBikeRun,
  type ModificarBikeRunParams,
  type SalidaDelModeloModificarBikeRun,
} from "@/lib/ai/bike/warmup-modification";
import type { LecturaCalentamientoBikeRun } from "@/lib/ai/bike/warmup-understanding";
// Común con natación: la zona pico la lee `zonaMaximaDelTexto`, que entiende `PZ6`.
import { zonaPicoDeTramos } from "@/lib/ai/swim/warmup-modification";
import type { ContextoDeVariante } from "@/lib/library/warmup-variants";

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
  // OJO AL PUNTO DE PARTIDA: se arranca de la pieza TROCEADA (1.080 s) y no de
  // la normal (840 s). Con la banda que él recalibró el 2026-08-20 —Z3+ de 10 a
  // 20'— el objetivo de un N1 en Z5 son 880 s, así que una pieza de 840 s YA
  // está prácticamente en su objetivo y no tiene hacia dónde encoger. Antes, con
  // el objetivo en 600 s, sí. El caso que este test fija sigue siendo el mismo
  // (moverse HACIA el objetivo del nivel cuenta como cumplido); lo que cambia es
  // que ahora hace falta una pieza que de verdad esté por encima.
  it("a N1 la pieza encoge hacia el objetivo ⇒ cumplida", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("6'Z1", 360, { procedeDe: "6'Z1", cambio: "conservado" }),
        tramo("6x1'30\"Z5 r=1'", 540, {
          papel: "aproximacion",
          zona: "Z5",
          procedeDe: '8x30"Z5 r=1\'',
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Escalada a N1: dos toques menos y más largos.",
      loQueNoHeTocado: "La entrada.",
    });
    const out = await modificarCalentamientoBikeRun(
      fakeSupabase,
      params({
        lectura: LECTURA_TROCEADA,
        instruccion: { clave: "escalar_a_nivel", argumento: "N1" },
      }),
      { generate },
    );

    // El nivel del ARGUMENTO manda sobre el del atleta (que aquí es N5).
    expect(out.nivelAplicado).toBe(1);
    expect(out.banda?.fuente).toBe("zona");
    // Banda recalibrada por él el 2026-08-20: Z3+ pasa de 10-15' a 10-20'.
    expect(out.banda?.banda).toEqual({ min: 600, max: 1200, objetivo: 1100 });
    expect(out.objetivoConNivel).toBe(880); // 1.100 × 0,80, dentro de la banda
    expect(out.verificacion.cumplida).toBe(true);
    expect(out.verificacion.medidaDespues).toBe("900 s (Δ20)");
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
    // Banda recalibrada por él el 2026-08-20: [600, 1.100, 1.200].
    const z5 = resolverBandaBikeRun("Z5", 3600)!;
    expect(objetivoConNivelBikeRun(z5.banda, 1)).toBe(880); // 1.100 × 0,80
    expect(objetivoConNivelBikeRun(z5.banda, 5)).toBe(1027);
    expect(objetivoConNivelBikeRun(z5.banda, 10)).toBe(1200); // 1.210 clampeado al max
    // Sin nivel, factor 1: no se ajusta nada.
    expect(objetivoConNivelBikeRun(z5.banda, null)).toBe(1100);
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

  it("`zonaPicoDeTramos` lee también la potencia de bici (PZ6)", () => {
    expect(zonaPicoDeTramos([{ texto: "6'Z1", zona: "Z1" }])).toBe(1);
    expect(zonaPicoDeTramos([{ texto: "4x1'PZ6 r=1'", zona: null }])).toBe(6);
    expect(zonaPicoDeTramos([{ texto: "6'", zona: null }])).toBeNull();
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

/* ========================================================================== */
/* «Construir la variante» — la misma regla, en segundos                      */
/* ========================================================================== */

/**
 * `escalar_a_variante` NO entra en el catálogo de botones: la emite la
 * composición de variantes, que sabe rellenar un contexto que un desplegable no
 * sabría (destino, tope de la parte intensa, política de recorte, permiso de
 * banda). Que estén separadas es lo que mantiene honesta la promesa del panel.
 */
describe("la instrucción de variante existe y NO es un botón más", () => {
  it("no está en el catálogo del panel y sí en el de composición", () => {
    expect([...CLAVES_INSTRUCCION_BIKE_RUN] as string[]).not.toContain("escalar_a_variante");
    expect([...CLAVES_INSTRUCCION_DE_VARIANTE_BIKE_RUN]).toEqual(["escalar_a_variante"]);
  });
});

function ctxBikeRun(over: Partial<ContextoDeVariante> = {}): ContextoDeVariante {
  return {
    tamano: "larga",
    etiqueta: "Largo",
    papel: "excepcion",
    objetivo: 1035,
    unidad: "s",
    topeDeActivacion: 113,
    politicaDeRecorte: "proporcional",
    procedencia: "PENDIENTE — ciclismo no tiene tamaños medidos: factores prestados de carrera",
    bandaSuperada: null,
    ...over,
  };
}

/** Su forma dominante partida en dos: rodaje suave y aproximación en Z5. */
const RODAJE = { texto: "6'Z1", segundos: 360, papel: "entrada" as const, zona: "Z1" };
const APROX = { texto: "4x1'Z5 r=1'", segundos: 480, papel: "aproximacion" as const, zona: "Z5" };

/**
 * Un tramo de DESPUÉS con su `procedeDe`. Desde su corrección del 2026-08-19,
 * sin él el juez no puede distinguir un tramo que sale del suyo de uno
 * inventado — y la pieza entera saldría como «partes perdidas + material nuevo».
 */
const deBR = (
  origen: { texto: string; papel: "entrada" | "aproximacion"; zona: string },
  texto: string,
  segundos: number,
) => ({ texto, segundos, papel: origen.papel, zona: origen.zona, procedeDe: origen.texto });

describe("«construir la variante» en segundos: llegar al tamaño NO basta", () => {
  it("LARGA que alarga la ENTRADA ⇒ cumplida", () => {
    const v = verificarInstruccionBikeRun(
      "escalar_a_variante",
      "larga",
      [RODAJE, APROX],
      [deBR(RODAJE, "10'Z1", 600), deBR(APROX, APROX.texto, 480)],
      { variante: ctxBikeRun({ objetivo: 1080 }) },
    );
    expect(v.cumplida).toBe(true);
    expect(v.detalle).toMatch(/No ha crecido con el tamaño/);
    expect(v.detalle).toMatch(/Las 2 partes de tu pieza siguen ahí/);
  });

  it("LARGA que llega al mismo total METIENDO más aproximación ⇒ NO cumplida", () => {
    // Mismo total (1.080 s) y misma distancia al destino que arriba: lo único
    // que cambia es DÓNDE están los 240 s nuevos.
    const v = verificarInstruccionBikeRun(
      "escalar_a_variante",
      "larga",
      [RODAJE, APROX],
      [deBR(RODAJE, RODAJE.texto, 360), deBR(APROX, "6x1'Z5 r=1'", 720)],
      { variante: ctxBikeRun({ objetivo: 1080 }) },
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/HA CRECIDO con el tamaño, y no debía/);
  });

  it("perder el rodaje tumba la variante aunque la aproximación esté intacta", () => {
    // Su corrección del 2026-08-19 traída a bici/carrera: con la regla vieja
    // esto aprobaba (llega al destino y no toca la parte intensa).
    const v = verificarInstruccionBikeRun(
      "escalar_a_variante",
      "corta",
      [RODAJE, APROX],
      [deBR(APROX, APROX.texto, 480)],
      { variante: ctxBikeRun({ tamano: "corta", objetivo: 480, politicaDeRecorte: "proporcional" }) },
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/Han DESAPARECIDO 1 parte\(s\)/);
    expect(v.partes?.desaparecidas).toEqual([RODAJE.texto]);
  });

  it("un tramo que él no escribió tumba la variante aunque no falte ninguna parte", () => {
    const v = verificarInstruccionBikeRun(
      "escalar_a_variante",
      "larga",
      [RODAJE, APROX],
      [
        deBR(RODAJE, RODAJE.texto, 360),
        deBR(APROX, APROX.texto, 480),
        { texto: "10'Z2", segundos: 600, papel: "entrada" as const, zona: "Z2", procedeDe: null },
      ],
      { variante: ctxBikeRun({ objetivo: 1400 }) },
    );
    expect(v.cumplida).toBe(false);
    expect(v.partes?.inventados).toEqual(["10'Z2"]);
  });

  it("la CORTA cambia de veredicto con la política, sobre las mismas piezas", () => {
    const antes = [RODAJE, APROX];
    /** Todo encoge, nada se va: lo que él pidió. */
    const todoEncoge = [deBR(RODAJE, "3'Z1", 180), deBR(APROX, "2x1'Z5 r=1'", 240)];
    /** Encoge SOLO el rodaje y deja la aproximación entera: la regla vieja. */
    const soloEntrada = [deBR(RODAJE, "2'Z1", 120), deBR(APROX, APROX.texto, 480)];
    /** Se lleva la aproximación entera por delante. */
    const sinAprox = [deBR(RODAJE, "10'Z1", 600)];

    const suya = ctxBikeRun({ tamano: "corta", objetivo: 420, politicaDeRecorte: "proporcional" });
    expect(
      verificarInstruccionBikeRun("escalar_a_variante", "corta", antes, todoEncoge, {
        variante: suya,
      }).cumplida,
    ).toBe(true);
    expect(
      verificarInstruccionBikeRun("escalar_a_variante", "corta", antes, sinAprox, {
        variante: suya,
      }).cumplida,
    ).toBe(false);

    // La postura de la literatura sigue ENTERA: borrarla es lo que pide.
    const literatura = ctxBikeRun({
      tamano: "corta",
      objetivo: 600,
      politicaDeRecorte: "quitar_activacion",
    });
    expect(
      verificarInstruccionBikeRun("escalar_a_variante", "corta", antes, sinAprox, {
        variante: literatura,
      }).cumplida,
    ).toBe(true);
    expect(
      verificarInstruccionBikeRun("escalar_a_variante", "corta", antes, soloEntrada, {
        variante: literatura,
      }).cumplida,
    ).toBe(false);
  });

  it("sin variante no se inventa un destino", () => {
    const v = verificarInstruccionBikeRun("escalar_a_variante", "larga", [RODAJE], [RODAJE]);
    expect(v.cumplida).toBeNull();
    expect(v.detalle).toMatch(/no se inventa un destino/);
  });
});

/**
 * HALLAZGO EN VIVO (2026-08-19), justo aquí: su `20'Z1` —el calentamiento de
 * carrera que más repite, 19 veces— delante de un principal en Z4 NO trae
 * aproximación, y la doctrina la exige. El agente la añadió y la política
 * «proporcional» lo marcaba como incumplimiento: el orden estaba al revés.
 */
describe("una regla DURA manda sobre la política de la variante", () => {
  const soloRodaje = [RODAJE];
  const conAproximacionNueva = [deBR(RODAJE, "4'Z1", 240), { ...APROX, procedeDe: null }];

  it("añadir la aproximación que la zona EXIGE no rompe la política", () => {
    const v = verificarInstruccionBikeRun(
      "escalar_a_variante",
      "corta",
      soloRodaje,
      conAproximacionNueva,
      {
        variante: ctxBikeRun({ tamano: "corta", objetivo: 720, politicaDeRecorte: "proporcional" }),
        activacionObligatoria: true,
      },
    );
    expect(v.cumplida).toBe(true);
    expect(v.detalle).toMatch(/repara algo que ya venía roto/);
  });

  it("pero si la zona NO la exige, meterla sigue siendo romper la política", () => {
    const v = verificarInstruccionBikeRun(
      "escalar_a_variante",
      "corta",
      soloRodaje,
      conAproximacionNueva,
      {
        variante: ctxBikeRun({ tamano: "corta", objetivo: 720, politicaDeRecorte: "proporcional" }),
        activacionObligatoria: false,
      },
    );
    expect(v.cumplida).toBe(false);
  });
});

describe("cantidadDeAproximacion: 0 y null NO son lo mismo", () => {
  it("una pieza de solo rodaje mide 0", () => {
    expect(cantidadDeAproximacion([RODAJE])).toBe(0);
  });

  it("suma solo el trabajo intenso, no la pieza entera", () => {
    expect(cantidadDeAproximacion([RODAJE, APROX])).toBe(480);
  });

  it("trabajo intenso que no se puede medir devuelve null, no 0", () => {
    expect(
      cantidadDeAproximacion([
        { texto: "unos cuantos arreones Z5", segundos: null, papel: "aproximacion", zona: "Z5" },
      ]),
    ).toBeNull();
  });
});

describe("el prompt de la variante habla de APROXIMACIÓN, no de activación", () => {
  it("la larga usa el vocabulario de bici/carrera y su mecánica", () => {
    const p = construirPromptModificarBikeRun(
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "larga" },
        variante: ctxBikeRun(),
      }),
    );
    expect(p).toMatch(/CRECE SOLO EN RODAJE SUAVE/);
    expect(p).toMatch(/La APROXIMACIÓN NO CRECE con el tamaño/);
    expect(p).toMatch(/ALARGA los tramos que ya están/);
    // Nada de piscina: ni series ni «el soltar».
    expect(p).not.toMatch(/el soltar/);
    // Su corrección del 2026-08-19, también fuera del agua.
    expect(p).toMatch(/NI QUITAS NI AÑADES SERIES/);
    expect(p).toMatch(/CERO MATERIAL NUEVO/);
    // Y fuera del agua NO se le invita a inventar técnica.
    expect(p).toMatch(/casi ninguna trae técnica: NO la inventes/);
  });

  it("la procedencia PRESTADA de ciclismo viaja entera al prompt", () => {
    const p = construirPromptModificarBikeRun(
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "larga" },
        variante: ctxBikeRun(),
      }),
    );
    expect(p).toMatch(/PENDIENTE — ciclismo no tiene tamaños medidos/);
  });
});
