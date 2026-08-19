import { describe, it, expect } from "vitest";

import {
  cantidadDeActivacion,
  construirPromptModificar,
  diffPorTramos,
  indiceDeContinuidad,
  mencionaPoyete,
  modificarCalentamiento,
  repeticionesDelTexto,
  totalMetrosConFuente,
  verificarInstruccion,
  zonaPicoDeTramos,
  type ModificarParams,
  type SalidaDelModeloModificar,
} from "@/lib/ai/swim/warmup-modification";
import type { LecturaCalentamiento } from "@/lib/ai/swim/warmup-understanding";
import type { ContextoDeVariante } from "@/lib/library/warmup-variants";

const fakeSupabase = {} as never;

/* ========================================================================== */
/* Sus piezas reales                                                          */
/* ========================================================================== */

/**
 * Su escalera TAL Y COMO LA GUARDÓ LA IMPORTACIÓN: el `2x400/10"` llegó sin su
 * contenido, que el segmentador mandó al bloque principal.
 */
const ESCALERA =
  '8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/10". 75Z1-25DESC · 4x200/15" 50Z2-150Z1. saltando estimulo · 2x400/10"';

/** La misma escalera CON el cuerpo que le falta (`100Z1 - 100 prog Z3`). */
const ESCALERA_COMPLETA =
  '8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/10". 75Z1-25DESC · 4x200/15" 50Z2-150Z1. saltando estimulo · 2x400/10" 100Z1 - 100 prog Z3';

const LECTURA_ESCALERA: LecturaCalentamiento = {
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
  nActivaciones: 0,
  esEscaleraDeLongitud: true,
  focoTecnicoDominante: "rodaje largo",
  notaDeFrontera: null,
  lecturaGlobal: "Escalera de longitud de 2.400 m.",
};

/**
 * La lectura BUENA: el último tramo trae su cuerpo, y con él la activación en
 * Z3 que la pieza amputada no tenía.
 */
const LECTURA_ESCALERA_COMPLETA: LecturaCalentamiento = {
  ...LECTURA_ESCALERA,
  tramos: [
    ...LECTURA_ESCALERA.tramos.slice(0, 3),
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
  nActivaciones: 1,
};

const POYETE = '2x500 vr · 8x50 ps 500 20tec 100 prog 200 tec · 2x100 salida y viraje tope';

const LECTURA_POYETE: LecturaCalentamiento = {
  tramos: [
    {
      textoOriginal: "2x500 vr",
      papel: "entrada",
      metros: 1000,
      segundos: null,
      zona: null,
      material: [],
      estilos: [],
      focoTecnico: null,
    },
    {
      textoOriginal: "8x50 ps 500 20tec 100 prog 200 tec",
      papel: "tecnica",
      metros: 400,
      segundos: null,
      zona: null,
      material: ["PS"],
      estilos: [],
      focoTecnico: "técnica",
    },
    {
      textoOriginal: "2x100 salida y viraje tope",
      papel: "activacion",
      metros: 200,
      segundos: null,
      zona: null,
      material: [],
      estilos: [],
      focoTecnico: "salidas y virajes",
    },
  ],
  totalMetrosDeclarado: 1600,
  nActivaciones: 1,
  esEscaleraDeLongitud: false,
  focoTecnicoDominante: "salidas y virajes",
  notaDeFrontera: null,
  lecturaGlobal: "Calentamiento de 1.600 m que remata con salidas y virajes a tope.",
};

function params(over: Partial<ModificarParams> = {}): ModificarParams {
  return {
    textoCrudo: ESCALERA_COMPLETA,
    lectura: LECTURA_ESCALERA_COMPLETA,
    instruccion: { clave: "menos_tiempo" },
    mainZone: "Z3",
    mainVolumeM: 3000,
    levelN: 5,
    poolLengthM: 25,
    ...over,
  };
}

function modeloQueDevuelve(salida: SalidaDelModeloModificar) {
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
  metros: number | null,
  over: Partial<SalidaDelModeloModificar["tramos"][number]> = {},
): SalidaDelModeloModificar["tramos"][number] => ({
  texto,
  papel: "entrada",
  metros,
  zona: "Z1",
  procedeDe: null,
  cambio: "anadido",
  ...over,
});

/* ========================================================================== */

describe("«menos tiempo»: el total tiene que HABER BAJADO, medido", () => {
  it("baja de verdad ⇒ cumplida", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1 - 1 25M25Z1', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "conservado",
        }),
        tramo('4x100/10". 75Z1-25DESC', 400, {
          procedeDe: '4x100/10". 75Z1-25DESC',
          cambio: "conservado",
        }),
        tramo('2x200/15" 50Z2-150Z1. saltando estimulo', 400, {
          zona: "Z2",
          papel: "aproximacion",
          procedeDe: '4x200/15" 50Z2-150Z1. saltando estimulo',
          cambio: "modificado",
        }),
        tramo('400/10" 100Z1 - 100 prog Z3', 400, {
          zona: "Z3",
          papel: "activacion",
          procedeDe: '2x400/10" 100Z1 - 100 prog Z3',
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Bajados el 4x200 a 2x200 y el 2x400 a un 400.",
      loQueNoHeTocado: "La entrada y la activación en Z3, que la pide el principal.",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });

    expect(out.totalAntes).toBe(2400);
    expect(out.totalDespues).toBe(1600);
    expect(out.verificacion.cumplida).toBe(true);
    expect(out.verificacion.detalle).toMatch(/−800 m/);
    // Nada duro en rojo: sigue habiendo activación para un principal de Z3.
    expect(out.durasIntroducidas).toHaveLength(0);
    expect(out.estado).toBe("aceptada");
  });

  it("NO baja ⇒ la verificación falla (la comprobación puede salir en rojo)", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        ...LECTURA_ESCALERA_COMPLETA.tramos.map((t) =>
          tramo(t.textoOriginal, t.metros, {
            papel: t.papel,
            zona: t.zona,
            procedeDe: t.textoOriginal,
            cambio: "conservado",
          }),
        ),
        tramo('4x100/10" Z1', 400),
      ],
      resumenDelCambio: "He añadido una serie.",
      loQueNoHeTocado: "Todo.",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });

    expect(out.totalDespues).toBe(2800);
    expect(out.verificacion.cumplida).toBe(false);
    expect(out.verificacion.detalle).toMatch(/no ha bajado/);
    expect(out.estado).toBe("aceptada_con_reparos");
  });
});

/**
 * HALLAZGO, no fallo del agente — y es decisión SUYA, no del agente.
 *
 * Su escalera de los sábados, TAL Y COMO LA GUARDÓ LA IMPORTACIÓN, incumple su
 * propia doctrina: el principal de esa sesión toca Z3 y la pieza no trae ni una
 * serie que suba de Z2, así que `activacion_segun_zona` sale en rojo.
 *
 * Pero la pieza suya SÍ tenía activación: es el `100Z1 - 100 prog Z3` que le
 * corresponde al `2x400/10"` y que el segmentador se llevó al bloque principal.
 * O sea, **el aviso de doctrina no es sobre su calentamiento: es sobre la
 * amputación**. Este test lo fija para que se vea, y para que quede claro que
 * el agente no lo ha roto (sale como HEREDADO).
 */
describe("HALLAZGO: la amputación del segmentador hace que su propia pieza rompa su doctrina", () => {
  const mismoTexto = (l: LecturaCalentamiento): SalidaDelModeloModificar => ({
    tramos: l.tramos.map((t) =>
      tramo(t.textoOriginal, t.metros, {
        papel: t.papel,
        zona: t.zona,
        procedeDe: t.textoOriginal,
        cambio: "conservado",
      }),
    ),
    resumenDelCambio: "Sin cambios.",
    loQueNoHeTocado: "Todo.",
  });

  it("amputada ⇒ activación en rojo, y HEREDADA (no la ha roto el agente)", async () => {
    const { generate } = modeloQueDevuelve(mismoTexto(LECTURA_ESCALERA));
    const out = await modificarCalentamiento(
      fakeSupabase,
      params({ textoCrudo: ESCALERA, lectura: LECTURA_ESCALERA, mainZone: "Z3" }),
      { generate },
    );
    expect(out.estado).toBe("rechazada");
    expect(out.durasHeredadas.join(" ")).toMatch(/Activación según la zona/i);
    expect(out.durasIntroducidas).toHaveLength(0);
  });

  it("con su cuerpo devuelto ⇒ la misma pieza cumple", async () => {
    const { generate } = modeloQueDevuelve(mismoTexto(LECTURA_ESCALERA_COMPLETA));
    const out = await modificarCalentamiento(fakeSupabase, params({ mainZone: "Z3" }), {
      generate,
    });
    expect(out.comprobaciones.find((c) => c.id === "activacion_segun_zona")!.estado).toBe("ok");
    expect(out.estado).not.toBe("rechazada");
  });
});

describe("«más continuo»: se mide el TROCEADO, no la palabra del modelo", () => {
  it("8x50 + 4x100 pasan a nados largos ⇒ cumplida", () => {
    const v = verificarInstruccion(
      "mas_continuo",
      null,
      [
        { texto: '8x50/10" 1 Z1', metros: 400 },
        { texto: '4x100/10" Z1', metros: 400 },
      ],
      [
        { texto: "400 Z1", metros: 400 },
        { texto: '2x200/20" Z1', metros: 400 },
      ],
    );
    expect(v.cumplida).toBe(true);
    expect(v.medidaAntes).toBe("12 rep · 67 m/rep");
    expect(v.medidaDespues).toBe("3 rep · 267 m/rep");
  });

  it("si trocea MÁS, la verificación lo dice", () => {
    const v = verificarInstruccion(
      "mas_continuo",
      null,
      [{ texto: '4x200/15" Z1', metros: 800 }],
      [{ texto: '16x50/10" Z1', metros: 800 }],
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/no ha aflojado/);
  });

  it("cuenta las repeticiones anidadas (`3X 6x25`)", () => {
    expect(repeticionesDelTexto('3X 6x25/10" PN tabla')).toBe(18);
    expect(repeticionesDelTexto('8x50/10" 1 Z1 - 1 25M25Z1')).toBe(8);
    expect(repeticionesDelTexto('800/20" AL PA Z1')).toBe(1);
    expect(indiceDeContinuidad([{ texto: '8x50/10"', metros: 400 }])).toBe(50);
  });
});

describe("«sin poyete»: la salida de PARED no es poyete", () => {
  it("distingue las dos cosas", () => {
    expect(mencionaPoyete("2x100 salida y viraje tope")).toBe(true);
    expect(mencionaPoyete("20x25 c/45 1 15 tope con salida")).toBe(true);
    expect(mencionaPoyete("2 salidas desde el poyete")).toBe(true);
    // La de PARED se queda: se puede hacer en cualquier piscina.
    expect(mencionaPoyete("aumentando 1 ondulatorio en cada salida de pared.")).toBe(false);
    expect(mencionaPoyete('4x200/15" 50Z2-150Z1. saltando estimulo')).toBe(false);
  });

  it("sustituirlas por trabajo de pared ⇒ cumplida", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("2x500 vr", 1000, { procedeDe: "2x500 vr", cambio: "conservado", zona: null }),
        tramo("8x50 ps 500 20tec 100 prog 200 tec", 400, {
          papel: "tecnica",
          zona: null,
          procedeDe: "8x50 ps 500 20tec 100 prog 200 tec",
          cambio: "conservado",
        }),
        tramo("2x100 salida de pared y viraje tope", 200, {
          papel: "activacion",
          zona: "Z5",
          procedeDe: "2x100 salida y viraje tope",
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Las salidas de poyete pasan a salidas de pared.",
      loQueNoHeTocado: "El resto de la pieza.",
    });
    const out = await modificarCalentamiento(
      fakeSupabase,
      params({
        textoCrudo: POYETE,
        lectura: LECTURA_POYETE,
        instruccion: { clave: "sin_poyete" },
        mainZone: "Z4",
        mainVolumeM: 2000,
      }),
      { generate },
    );
    expect(out.verificacion.cumplida).toBe(true);
    expect(out.verificacion.medidaDespues).toMatch(/0 tramo/);
  });

  it("si se dejan puestas, la verificación falla", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: LECTURA_POYETE.tramos.map((t) =>
        tramo(t.textoOriginal, t.metros, {
          papel: t.papel,
          zona: t.zona,
          procedeDe: t.textoOriginal,
          cambio: "conservado",
        }),
      ),
      resumenDelCambio: "No he cambiado nada.",
      loQueNoHeTocado: "Todo.",
    });
    const out = await modificarCalentamiento(
      fakeSupabase,
      params({
        textoCrudo: POYETE,
        lectura: LECTURA_POYETE,
        instruccion: { clave: "sin_poyete" },
        mainZone: "Z4",
        mainVolumeM: 2000,
      }),
      { generate },
    );
    expect(out.verificacion.cumplida).toBe(false);
    expect(out.verificacion.detalle).toMatch(/Siguen quedando/);
  });

  it("si no había poyete, se dice que no aplica en vez de aprobar de gratis", () => {
    const v = verificarInstruccion(
      "sin_poyete",
      null,
      [{ texto: '8x50/10" 1 Z1', metros: 400 }],
      [{ texto: '8x50/10" 1 Z1', metros: 400 }],
    );
    expect(v.cumplida).toBeNull();
    expect(v.detalle).toMatch(/no pedía salidas de poyete/);
  });
});

describe("«cambiar el foco técnico»: el foco nuevo tiene que APARECER", () => {
  it("aparece y no estaba ⇒ cumplida", () => {
    const v = verificarInstruccion(
      "cambiar_foco_tecnico",
      "rolido y respiración bilateral",
      [{ texto: '3x100 tecnica puños-PMD-gambrill', metros: 300 }],
      [{ texto: '3x100 tecnica rolido - respiracion bilateral', metros: 300 }],
    );
    expect(v.cumplida).toBe(true);
    expect(v.detalle).toMatch(/rolido/);
  });

  it("no aparece ⇒ falla", () => {
    const v = verificarInstruccion(
      "cambiar_foco_tecnico",
      "rolido y respiración bilateral",
      [{ texto: '3x100 tecnica puños-PMD-gambrill', metros: 300 }],
      [{ texto: '3x100 tecnica puños-PMD-gambrill', metros: 300 }],
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/NO aparece/);
  });

  it("si ya estaba, no se puede distinguir de no hacer nada — y se dice", () => {
    const v = verificarInstruccion(
      "cambiar_foco_tecnico",
      "rolido",
      [{ texto: "3x100 rolido", metros: 300 }],
      [{ texto: "3x100 rolido", metros: 300 }],
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/ya estaban/);
  });
});

describe("«escalar a nivel»: acercarse al objetivo del peldaño", () => {
  it("se acerca ⇒ cumplida; se aleja ⇒ no", () => {
    const antes = [{ texto: "2400", metros: 2400 }];
    const cerca = verificarInstruccion(
      "escalar_a_nivel",
      "N3",
      antes,
      [{ texto: "1500", metros: 1500 }],
      { objetivoConNivel: 1400 },
    );
    expect(cerca.cumplida).toBe(true);
    const lejos = verificarInstruccion(
      "escalar_a_nivel",
      "N3",
      antes,
      [{ texto: "2800", metros: 2800 }],
      { objetivoConNivel: 1400 },
    );
    expect(lejos.cumplida).toBe(false);
  });

  it("sin objetivo no se inventa un veredicto", () => {
    const v = verificarInstruccion("escalar_a_nivel", "N3", [{ texto: "x", metros: 2400 }], [
      { texto: "y", metros: 1500 },
    ]);
    expect(v.cumplida).toBeNull();
  });
});

describe("INNEGOCIABLE se rechaza; VARIACIÓN se informa", () => {
  it("bajar del piso de 400 m ⇒ RECHAZADA, y se dice que la ha roto la modificación", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [tramo("300 Z1", 300, { procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1', cambio: "modificado" })],
      resumenDelCambio: "Lo he dejado en 300 m.",
      loQueNoHeTocado: "Nada.",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });

    expect(out.estado).toBe("rechazada");
    expect(out.motivoRechazo).toMatch(/Piso de 400 m/);
    expect(out.durasIntroducidas).toContain("Piso de 400 m");
    expect(out.durasHeredadas).toHaveLength(0);
    // Y el texto rechazado SE DEVUELVE: el entrenador tiene que poder verlo.
    expect(out.textoDespues).toBe("300 Z1");
  });

  it("meter activación con el principal en Z1 ⇒ RECHAZADA", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1 - 1 25M25Z1', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "conservado",
        }),
        tramo('4x50 PROG Z5', 200, { papel: "activacion", zona: "Z5" }),
      ],
      resumenDelCambio: "Rematado con progresivos.",
      loQueNoHeTocado: "La entrada.",
    });
    const out = await modificarCalentamiento(
      fakeSupabase,
      // Se parte de la pieza SIN activación: así el rojo es de la modificación.
      params({ textoCrudo: ESCALERA, lectura: LECTURA_ESCALERA, mainZone: "Z1" }),
      { generate },
    );
    expect(out.estado).toBe("rechazada");
    expect(out.motivoRechazo).toMatch(/Activación según la zona/i);
    expect(out.durasIntroducidas.join(" ")).toMatch(/Activación según la zona/i);
  });

  it("una regla dura que YA venía rota de su pieza sale como HEREDADA, no como culpa del agente", async () => {
    // Su pieza original ya lleva activación (Z5) con un principal Z1.
    const lecturaConActivacion: LecturaCalentamiento = {
      ...LECTURA_ESCALERA,
      tramos: [
        LECTURA_ESCALERA.tramos[0],
        {
          textoOriginal: "4x50 PROG Z5",
          papel: "activacion",
          metros: 200,
          segundos: null,
          zona: "Z5",
          material: [],
          estilos: [],
          focoTecnico: null,
        },
      ],
      nActivaciones: 1,
    };
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1 - 1 25M25Z1', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "conservado",
        }),
        tramo("4x50 PROG Z5", 200, {
          papel: "activacion",
          zona: "Z5",
          procedeDe: "4x50 PROG Z5",
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "Conservado.",
      loQueNoHeTocado: "Todo.",
    });
    const out = await modificarCalentamiento(
      fakeSupabase,
      params({
        lectura: lecturaConActivacion,
        textoCrudo: '8x50/10" 1 Z1 - 1 25M25Z1 · 4x50 PROG Z5',
        mainZone: "Z1",
      }),
      { generate },
    );
    expect(out.estado).toBe("rechazada");
    expect(out.durasHeredadas.join(" ")).toMatch(/Activación según la zona/i);
    expect(out.durasIntroducidas).toHaveLength(0);
    expect(out.motivoRechazo).toMatch(/Ya venía rota/);
  });

  it("salirse de la banda de tamaño es FORMA: avisa y NO rechaza", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo("3000 Z1", 3000, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "modificado",
        }),
        tramo("4x50 PROG Z3", 200, {
          papel: "activacion",
          zona: "Z3",
          procedeDe: '2x400/10" 100Z1 - 100 prog Z3',
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "Un continuo largo rematado con progresivos.",
      loQueNoHeTocado: "La activación en Z3.",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });
    const c = out.comprobaciones.find((c) => c.id === "tamano_en_banda")!;
    expect(c.estado).toBe("aviso");
    expect(c.dura).toBe(false);
    expect(out.estado).not.toBe("rechazada");
    // La banda y el objetivo salen de SU doctrina, ajustados por nivel.
    expect(out.banda).toEqual({ min: 1300, max: 2100, objetivo: 1600 });
    expect(out.objetivoConNivel).toBe(1493); // 1600 × factor(N5) = 1600 × 0,933
  });
});

describe("el DIFF se mide; la etiqueta del modelo se contrasta", () => {
  it("conservado / modificado / quitado, contados sobre el texto", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1 - 1 25M25Z1', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "conservado",
        }),
        tramo('2x100/10". 75Z1-25DESC', 200, {
          procedeDe: '4x100/10". 75Z1-25DESC',
          cambio: "modificado",
        }),
        tramo('4x200/15" 50Z2-150Z1. saltando estimulo', 800, {
          papel: "aproximacion",
          zona: "Z2",
          procedeDe: '4x200/15" 50Z2-150Z1. saltando estimulo',
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "Bajado el 4x100 a 2x100 y quitado el 2x400.",
      loQueNoHeTocado: "La entrada y el 4x200.",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });

    const porCambio = out.diff.reduce<Record<string, number>>((a, f) => {
      a[f.cambio] = (a[f.cambio] ?? 0) + 1;
      return a;
    }, {});
    expect(porCambio).toEqual({ conservado: 2, modificado: 1, quitado: 1 });
    expect(out.diff.find((f) => f.cambio === "quitado")!.antes).toBe(
      '2x400/10" 100Z1 - 100 prog Z3',
    );
  });

  it('un "conservado" sobre un texto que cambió sale avisado', async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "conservado", // ← miente: el texto no es el mismo
        }),
        tramo('4x100/10". 75Z1-25DESC', 400, {
          procedeDe: '4x100/10". 75Z1-25DESC',
          cambio: "conservado",
        }),
        tramo('4x200/15" 50Z2-150Z1. saltando estimulo', 800, {
          papel: "aproximacion",
          zona: "Z2",
          procedeDe: '4x200/15" 50Z2-150Z1. saltando estimulo',
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });
    expect(out.avisos.join(" ")).toMatch(/se etiquetan distinto/);
    expect(out.tramosDespues[0].cambioMedido).toBe("modificado");
    expect(out.tramosDespues[0].cambioDeclarado).toBe("conservado");
  });

  it("el material que se cae sin que nadie lo pidiera sale avisado", async () => {
    const lecturaConMaterial: LecturaCalentamiento = {
      ...LECTURA_ESCALERA,
      tramos: [
        {
          textoOriginal: '800/20" AL PA Z1',
          papel: "entrada",
          metros: 800,
          segundos: null,
          zona: "Z1",
          material: ["AL", "PA"],
          estilos: [],
          focoTecnico: null,
        },
        LECTURA_ESCALERA.tramos[2],
      ],
    };
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('800/20" Z1', 800, { procedeDe: '800/20" AL PA Z1', cambio: "modificado" }),
        tramo('4x200/15" 50Z2-150Z1. saltando estimulo', 800, {
          papel: "aproximacion",
          zona: "Z2",
          procedeDe: '4x200/15" 50Z2-150Z1. saltando estimulo',
          cambio: "conservado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamiento(
      fakeSupabase,
      params({
        lectura: lecturaConMaterial,
        textoCrudo: '800/20" AL PA Z1 · 4x200/15" 50Z2-150Z1. saltando estimulo',
      }),
      { generate },
    );
    expect(out.avisos.join(" ")).toMatch(/Se ha perdido material/);
    expect(out.avisos.join(" ")).toMatch(/AL/);
  });
});

/** Los tres defectos que cazó la primera tanda en vivo (`cal-agente-34481`). */
describe("lo que cazó la primera tanda en vivo", () => {
  it("la COSTURA de la importación no viaja a la pieza modificada", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1 - 1 25M25Z1 ·', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1 ·',
          cambio: "conservado",
        }),
        tramo('400/10" 100Z1 - 100 prog Z3', 400, {
          papel: "activacion",
          zona: "Z3",
          procedeDe: '2x400/10" 100Z1 - 100 prog Z3',
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });
    expect(out.textoDespues).toBe('8x50/10" 1 Z1 - 1 25M25Z1 + 400/10" 100Z1 - 100 prog Z3');
    // Y el emparejamiento sigue funcionando pese a la costura del `procedeDe`.
    expect(out.tramosDespues[0].cambioMedido).toBe("conservado");
  });

  it("un total que MEZCLA metros del agente con metros de la regex lo declara", () => {
    const m = totalMetrosConFuente([
      { texto: "2x500 vr", metros: 1000 },
      { texto: "8x50 ps 500 20tec 100 prog 200 tec", metros: null },
    ]);
    expect(m.medidosPorRegex).toEqual(["8x50 ps 500 20tec 100 prog 200 tec"]);
    expect(m.total).toBeGreaterThan(1000);
    // Sin tramos sin medir, no hay mezcla que declarar.
    expect(totalMetrosConFuente([{ texto: "2x500 vr", metros: 1000 }]).medidosPorRegex).toEqual([]);
  });

  it("subir la zona pico sin que la instrucción lo pidiera sale avisado", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1 - 1 25M25Z1', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "conservado",
        }),
        tramo('4x200/15" 50Z2-100Z1-50Z3. saltando estimulo', 800, {
          papel: "activacion",
          zona: "Z3",
          procedeDe: '4x200/15" 50Z2-150Z1. saltando estimulo',
          cambio: "modificado",
        }),
      ],
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    // Se parte de la pieza SIN el tramo de Z3: el pico sube de Z2 a Z3.
    const out = await modificarCalentamiento(
      fakeSupabase,
      params({ textoCrudo: ESCALERA, lectura: LECTURA_ESCALERA }),
      { generate },
    );
    expect(zonaPicoDeTramos(LECTURA_ESCALERA.tramos.map((t) => ({ texto: t.textoOriginal, zona: t.zona })))).toBe(2);
    expect(out.avisos.join(" ")).toMatch(/SUBE la zona pico de Z2 a Z3/);
  });

  it("si el pico no sube, no se avisa de nada", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: LECTURA_ESCALERA_COMPLETA.tramos.map((t) =>
        tramo(t.textoOriginal, t.metros, {
          papel: t.papel,
          zona: t.zona,
          procedeDe: t.textoOriginal,
          cambio: "conservado",
        }),
      ),
      resumenDelCambio: "…",
      loQueNoHeTocado: "…",
    });
    const out = await modificarCalentamiento(fakeSupabase, params(), { generate });
    expect(out.avisos.join(" ")).not.toMatch(/SUBE la zona pico/);
  });
});

describe("diffPorTramos es puro y empareja sin fiarse del modelo", () => {
  it("empareja por texto idéntico aunque el modelo no diga de dónde viene", () => {
    const filas = diffPorTramos(LECTURA_ESCALERA.tramos, [
      {
        texto: '4x100/10". 75Z1-25DESC',
        papel: "entrada",
        metros: 400,
        zona: "Z1",
        procedeDe: null,
        cambioDeclarado: "anadido",
        cambioMedido: "conservado",
      },
    ]);
    expect(filas[0].cambio).toBe("conservado");
    expect(filas.filter((f) => f.cambio === "quitado")).toHaveLength(3);
  });
});

describe("el prompt no impone plantilla y sí protege su escalera", () => {
  it("cuando la pieza es escalera, se lo dice explícitamente", () => {
    const p = construirPromptModificar(params());
    expect(p).toMatch(/ESCALERA DE LONGITUD/);
    expect(p).toMatch(/CONSÉRVALA/);
  });

  it("la banda va como orientación, no como muro", () => {
    const p = construirPromptModificar(params());
    expect(p).toMatch(/ORIENTACIÓN, no muro/);
    expect(p).toMatch(/1300-2100 m/);
  });

  it("la instrucción llega con su brief entero", () => {
    const p = construirPromptModificar(params({ instruccion: { clave: "sin_poyete" } }));
    expect(p).toMatch(/NO TIENE POYETE/);
    expect(p).toMatch(/«salida de pared» o «viraje» NO son poyete/);
  });

  it("el foco nuevo viaja en el prompt", () => {
    const p = construirPromptModificar(
      params({ instruccion: { clave: "cambiar_foco_tecnico", argumento: "rolido" } }),
    );
    expect(p).toMatch(/CAMBIA EL FOCO TÉCNICO a: «rolido»/);
  });
});

/* ========================================================================== */
/* «Construir la variante» — donde se separa el agente del multiplicador      */
/* ========================================================================== */

/**
 * Su corrección del 2026-08-19: las tres variantes las construye el agente que
 * entiende el calentamiento, no una multiplicación. Lo que se prueba aquí es
 * justo lo que un factor NO sabe hacer — distinguir en QUÉ PARTE de la pieza se
 * ponen (o se quitan) los metros.
 */
function ctx(over: Partial<ContextoDeVariante> = {}): ContextoDeVariante {
  return {
    tamano: "larga",
    etiqueta: "Largo",
    papel: "excepcion",
    objetivo: 2240,
    unidad: "m",
    topeDeActivacion: 224,
    politicaDeRecorte: "proporcional",
    procedencia: "sus tres tamaños medidos",
    bandaSuperada: null,
    ...over,
  };
}

/** Un tramo suave y otro de activación, con metros: lo mínimo para medir la regla. */
const SUAVE = { texto: "800 Z1", metros: 800, papel: "entrada" as const, zona: "Z1" };
const ACTIVA = { texto: '4x50Z4/20"', metros: 200, papel: "activacion" as const, zona: "Z4" };

/**
 * Un tramo de DESPUÉS, con su `procedeDe` puesto.
 *
 * Desde su corrección del 2026-08-19 esto no es decorado: sin `procedeDe` el
 * juez no puede saber si un tramo sale de una serie suya o el agente se lo ha
 * inventado, y la pieza entera saldría como «partes desaparecidas + material
 * nuevo». Es exactamente lo que se quiere cazar.
 */
const de = (
  origen: { texto: string; papel: "entrada" | "activacion"; zona: string },
  texto: string,
  metros: number,
) => ({ texto, metros, papel: origen.papel, zona: origen.zona, procedeDe: origen.texto });

describe("«construir la variante»: llegar al tamaño NO basta", () => {
  it("LARGA que crece en rodaje ⇒ cumplida", () => {
    const v = verificarInstruccion(
      "escalar_a_variante",
      "larga",
      [SUAVE, ACTIVA],
      [de(SUAVE, "1400 Z1", 1400), de(ACTIVA, ACTIVA.texto, 200)],
      { variante: ctx({ objetivo: 1600 }) },
    );
    expect(v.cumplida).toBe(true);
    expect(v.detalle).toMatch(/No ha crecido con el tamaño/);
    expect(v.detalle).toMatch(/Las 2 partes de tu pieza siguen ahí/);
  });

  it("LARGA que llega al tamaño SUBIENDO la activación ⇒ NO cumplida", () => {
    // Mismo total que el caso de arriba (1.600 m) y misma distancia al destino:
    // lo único que cambia es DÓNDE están los 600 m nuevos. Un multiplicador daría
    // los dos por buenos; esto no.
    const v = verificarInstruccion(
      "escalar_a_variante",
      "larga",
      [SUAVE, ACTIVA],
      [de(SUAVE, SUAVE.texto, 800), de(ACTIVA, '16x50Z4/20"', 800)],
      { variante: ctx({ objetivo: 1600 }) },
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/HA CRECIDO con el tamaño, y no debía/);
  });

  it("LARGA que no se acerca al destino ⇒ NO cumplida aunque la activación esté quieta", () => {
    const v = verificarInstruccion(
      "escalar_a_variante",
      "larga",
      [SUAVE, ACTIVA],
      [de(SUAVE, "600 Z1", 600), de(ACTIVA, ACTIVA.texto, 200)],
      { variante: ctx({ objetivo: 1600 }) },
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/NO se ha acercado al destino/);
  });

  it("la ACTIVACIÓN se mide por la ZONA aunque el modelo la etiquete «entrada»", () => {
    // La vía por la que se colaría trabajo duro sin que nadie lo viera: llamar
    // «entrada» a un tramo en Z4. `esSerieDeActivacion` mira papel O zona.
    const v = verificarInstruccion(
      "escalar_a_variante",
      "larga",
      [SUAVE, ACTIVA],
      [
        de(SUAVE, SUAVE.texto, 800),
        {
          texto: '16x50Z4/20"',
          metros: 800,
          papel: "entrada" as const,
          zona: "Z1",
          procedeDe: ACTIVA.texto,
        },
      ],
      { variante: ctx({ objetivo: 1600 }) },
    );
    expect(v.cumplida).toBe(false);
  });
});

/* ========================================================================== */
/* SU CORRECCIÓN DEL 2026-08-19: ninguna parte desaparece, nada se inventa     */
/* ========================================================================== */

/**
 * *«Tendría que tener de todo, pero menos estímulo a veces, y que las cosas se
 * mantengan.»* La verificación comprobaba antes que la activación quedara
 * INTACTA en metros, y eso dejaba pasar el defecto exacto que él señaló: una
 * corta con la activación entera y sin la técnica ni el volumen APROBABA.
 */
describe("una variante a la que le falta una parte NO cumple, aunque llegue al tamaño", () => {
  const TECNICA = { texto: '4x100/10". 75Z1-25DESC', metros: 400, papel: "entrada" as const, zona: "Z1" };

  it("perder una serie suya la tumba, y se dice CUÁL se ha perdido", () => {
    const v = verificarInstruccion(
      "escalar_a_variante",
      "corta",
      [SUAVE, TECNICA, ACTIVA],
      // Llega al destino (600 m) y deja la activación quieta — con la regla
      // vieja esto aprobaba. Pero la técnica ha desaparecido.
      [de(SUAVE, "400 Z1", 400), de(ACTIVA, ACTIVA.texto, 200)],
      { variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "proporcional" }) },
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/Han DESAPARECIDO 1 parte\(s\)/);
    expect(v.detalle).toMatch(/4x100/);
    expect(v.partes?.desaparecidas).toEqual([TECNICA.texto]);
  });

  it("y encogiendo las TRES en proporción, la misma corta sí cumple", () => {
    // Mismo destino, misma pieza de partida: lo único que cambia es que ahora
    // encoge DENTRO de cada serie en vez de borrar una.
    const v = verificarInstruccion(
      "escalar_a_variante",
      "corta",
      [SUAVE, TECNICA, ACTIVA],
      [de(SUAVE, "400 Z1", 400), de(TECNICA, '2x100/15". 75Z1-25DESC', 200), de(ACTIVA, '2x50Z4/30"', 100)],
      { variante: ctx({ tamano: "corta", objetivo: 700, politicaDeRecorte: "proporcional" }) },
    );
    expect(v.cumplida).toBe(true);
    expect(v.detalle).toMatch(/Las 3 partes de tu pieza siguen ahí/);
  });

  it("un tramo que él no escribió tumba la variante aunque no falte ninguna parte", () => {
    const v = verificarInstruccion(
      "escalar_a_variante",
      "larga",
      [SUAVE, ACTIVA],
      [
        de(SUAVE, SUAVE.texto, 800),
        de(ACTIVA, ACTIVA.texto, 200),
        { texto: "4x200Z1", metros: 800, papel: "entrada" as const, zona: "Z1", procedeDe: null },
      ],
      { variante: ctx({ objetivo: 1800 }) },
    );
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/INVENTADO/);
    expect(v.partes?.inventados).toEqual(["4x200Z1"]);
  });
});

describe("la CORTA obedece a la política, que es decisión suya y no del código", () => {
  const antes = [SUAVE, ACTIVA];
  /** Recorta 400 m del rodaje y no toca la activación. */
  const soloRodaje = [de(SUAVE, "400 Z1", 400), de(ACTIVA, ACTIVA.texto, 200)];
  /** Encoge las dos: lo que él pidió el 2026-08-19. */
  const todoEncoge = [de(SUAVE, "500 Z1", 500), de(ACTIVA, '2x50Z4/30"', 100)];
  /** Recorta quitando la activación entera. */
  const sinActivacion = [de(SUAVE, "600 Z1", 600)];

  it("«proporcional» (SU corrección): todo encoge, la activación también, y nada se va", () => {
    const bien = verificarInstruccion("escalar_a_variante", "corta", antes, todoEncoge, {
      variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "proporcional" }),
    });
    expect(bien.cumplida).toBe(true);
    expect(bien.detalle).toMatch(/Ha encogido sin desaparecer/);

    // Y borrarla sigue siendo un fallo, ahora por DOS motivos a la vez.
    const mal = verificarInstruccion("escalar_a_variante", "corta", antes, sinActivacion, {
      variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "proporcional" }),
    });
    expect(mal.cumplida).toBe(false);
    expect(mal.detalle).toMatch(/HA DESAPARECIDO, y eso es justo lo que su corrección prohíbe/);
  });

  it("dejar la activación INTACTA ya no es lo que se pide: el reparto lo caza", () => {
    // Es la regla vieja: 1.000 → 600 sacándolo todo del rodaje. La activación
    // pasa del 20% al 33% sin que nadie la haya tocado, que es el «no es
    // proporcional» que él señaló.
    const v = verificarInstruccion("escalar_a_variante", "corta", antes, soloRodaje, {
      variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "proporcional" }),
    });
    expect(v.cumplida).toBe(false);
    expect(v.detalle).toMatch(/El reparto se ha roto/);
    expect(v.partes?.desproporcionadas).toContain(ACTIVA.texto);
  });

  it("«quitar_activacion» (la literatura) SIGUE permitiendo borrarla — no se ha defangado", () => {
    // Si esta política pasara a significar «encogerla mucho», la alternativa a
    // su regla dejaría de existir y el código habría zanjado la contradicción.
    const bien = verificarInstruccion("escalar_a_variante", "corta", antes, sinActivacion, {
      variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "quitar_activacion" }),
    });
    expect(bien.cumplida).toBe(true);
    expect(bien.detalle).toMatch(/elegir esta política es elegir contra ella/);
    const mal = verificarInstruccion("escalar_a_variante", "corta", antes, soloRodaje, {
      variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "quitar_activacion" }),
    });
    expect(mal.cumplida).toBe(false);
  });

  it("«mas_activacion» (la suya anterior) acepta que suba y rechaza que baje", () => {
    const masIntensa = [de(SUAVE, "200 Z1", 200), de(ACTIVA, '8x50Z4/20"', 400)];
    const sube = verificarInstruccion("escalar_a_variante", "corta", antes, masIntensa, {
      variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "mas_activacion" }),
    });
    expect(sube.cumplida).toBe(true);
    const baja = verificarInstruccion("escalar_a_variante", "corta", antes, sinActivacion, {
      variante: ctx({ tamano: "corta", objetivo: 600, politicaDeRecorte: "mas_activacion" }),
    });
    expect(baja.cumplida).toBe(false);
  });
});

describe("la MEDIA es la referencia: no tocarla es un acierto, no un empate", () => {
  it("la pieza ya está en el destino y se devuelve igual ⇒ cumplida", () => {
    const igual = [SUAVE, ACTIVA];
    const v = verificarInstruccion("escalar_a_variante", "media", igual, igual, {
      variante: ctx({ tamano: "media", papel: "referencia", objetivo: 1000 }),
    });
    expect(v.cumplida).toBe(true);
    expect(v.detalle).toMatch(/Intacta, como corresponde a la referencia/);
  });

  it("mover la parte intensa de la referencia sin que nadie lo pida ⇒ NO cumplida", () => {
    const v = verificarInstruccion(
      "escalar_a_variante",
      "media",
      [SUAVE, ACTIVA],
      [de(SUAVE, SUAVE.texto, 800), de(ACTIVA, '2x50Z4/20"', 100)],
      { variante: ctx({ tamano: "media", papel: "referencia", objetivo: 900 }) },
    );
    expect(v.cumplida).toBe(false);
    // Y se DICE que es una colisión entre dos reglas suyas, no un descuido del
    // agente: la de la referencia y su corrección del 2026-08-19 se contradicen
    // en cuanto la pieza está lejos del destino. Decidir cuál manda es suyo.
    expect(v.detalle).toMatch(/choca tu regla de la MEDIA/);
    expect(v.detalle).toMatch(/Cuál manda es decisión tuya/);
  });
});

/**
 * HALLAZGO EN VIVO (2026-08-19). Con su `20'Z1` de carrera delante de un
 * principal en Z4, el agente añadió los toques que la doctrina EXIGE — y la
 * política «proporcional» («no toques la activación») lo marcaba como
 * incumplimiento. El orden de precedencia estaba al revés: una regla DURA no la
 * puede vetar una política de variante que además es decisión pendiente.
 */
describe("una regla DURA manda sobre la política de la variante", () => {
  const sinActivacion = [SUAVE];
  const conActivacionNueva = [de(SUAVE, "600 Z1", 600), { ...ACTIVA, procedeDe: null }];

  it("añadir la activación que la zona EXIGE no rompe la política", () => {
    const v = verificarInstruccion(
      "escalar_a_variante",
      "corta",
      sinActivacion,
      conActivacionNueva,
      {
        variante: ctx({ tamano: "corta", objetivo: 800, politicaDeRecorte: "proporcional" }),
        activacionObligatoria: true,
      },
    );
    expect(v.cumplida).toBe(true);
    expect(v.detalle).toMatch(/repara algo que ya venía roto/);
  });

  it("pero si la zona NO la exige, meterla sigue siendo romper la política", () => {
    // Mismo par de piezas, misma política: lo único que cambia es si la doctrina
    // pedía activación. Sin ese permiso, esto es carga que nadie encargó.
    const v = verificarInstruccion(
      "escalar_a_variante",
      "corta",
      sinActivacion,
      conActivacionNueva,
      {
        variante: ctx({ tamano: "corta", objetivo: 800, politicaDeRecorte: "proporcional" }),
        activacionObligatoria: false,
      },
    );
    expect(v.cumplida).toBe(false);
  });

  it("y sin saber la zona tampoco se regala el permiso", () => {
    const v = verificarInstruccion(
      "escalar_a_variante",
      "corta",
      sinActivacion,
      conActivacionNueva,
      { variante: ctx({ tamano: "corta", objetivo: 800, politicaDeRecorte: "proporcional" }) },
    );
    expect(v.cumplida).toBe(false);
  });

  it("el permiso NO cubre inflar una activación que ya existía", () => {
    // Solo vale cuando no había NADA que preservar. Con 200 m de activación
    // delante, subirla a 800 sigue siendo romper la regla de la larga.
    const v = verificarInstruccion(
      "escalar_a_variante",
      "larga",
      [SUAVE, ACTIVA],
      [de(SUAVE, SUAVE.texto, 800), de(ACTIVA, '16x50Z4/20"', 800)],
      { variante: ctx({ objetivo: 1600 }), activacionObligatoria: true },
    );
    expect(v.cumplida).toBe(false);
  });
});

describe("sin contexto de variante NO se inventa un destino", () => {
  it("sin variante el veredicto es «no medible», no «cumplida»", () => {
    const v = verificarInstruccion("escalar_a_variante", "larga", [SUAVE], [SUAVE]);
    expect(v.cumplida).toBeNull();
    expect(v.detalle).toMatch(/no se inventa un destino/);
  });

  it("con activación que no se puede medir, tampoco se da por buena", () => {
    // Hay trabajo en Z4 y no hay forma de contarlo: `null`, no `0`.
    const sinMedir = [
      { texto: "unas cuantas a tope Z4", metros: null, papel: "activacion" as const, zona: "Z4" },
    ];
    const v = verificarInstruccion(
      "escalar_a_variante",
      "larga",
      [SUAVE, ACTIVA],
      [{ ...SUAVE, texto: "1400 Z1", metros: 1400 }, ...sinMedir],
      { variante: ctx({ objetivo: 1600 }) },
    );
    expect(v.cumplida).toBeNull();
    expect(v.detalle).toMatch(/no se ha comprobado \(no se da por buena\)/);
  });
});

describe("cantidadDeActivacion: 0 y null NO son lo mismo", () => {
  it("una pieza sin activación mide 0, no null", () => {
    expect(cantidadDeActivacion([SUAVE])).toBe(0);
  });

  it("una activación que no se puede medir devuelve null, no 0", () => {
    expect(
      cantidadDeActivacion([
        { texto: "series a tope Z5", metros: null, papel: "activacion", zona: "Z5" },
      ]),
    ).toBeNull();
  });

  it("suma solo lo que activa, no la pieza entera", () => {
    expect(cantidadDeActivacion([SUAVE, ACTIVA])).toBe(200);
  });
});

describe("el prompt de la variante lleva la REGLA, no solo el número", () => {
  it("la larga dice que crece solo en rodaje y que la activación no sube", () => {
    const p = construirPromptModificar(
      params({ instruccion: { clave: "escalar_a_variante", argumento: "larga" }, variante: ctx() }),
    );
    expect(p).toMatch(/CRECE SOLO EN RODAJE SUAVE/);
    expect(p).toMatch(/La ACTIVACIÓN NO CRECE con el tamaño/);
    expect(p).toMatch(/topado en 224 m/);
    expect(p).toMatch(/Tomaras/);
  });

  it("la corta lleva la política aplicada, y el texto cambia con ella", () => {
    const suya = construirPromptModificar(
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "corta" },
        variante: ctx({ tamano: "corta", etiqueta: "Corto", objetivo: 1120 }),
      }),
    );
    expect(suya).toMatch(/TODO ENCOGE, LA ACTIVACIÓN TAMBIÉN — PERO NADA DESAPARECE/);
    // La frase que produjo el defecto ya NO puede estar en el prompt.
    expect(suya).not.toMatch(/QUITA DEL RODAJE Y NO TOQUES/);

    const literatura = construirPromptModificar(
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "corta" },
        variante: ctx({
          tamano: "corta",
          etiqueta: "Corto",
          objetivo: 1120,
          politicaDeRecorte: "quitar_activacion",
        }),
      }),
    );
    expect(literatura).toMatch(/ENCOGE LA ACTIVACIÓN MÁS QUE EL RESTO/);
    expect(literatura).not.toMatch(/TODO ENCOGE, LA ACTIVACIÓN TAMBIÉN/);
  });

  it("las tres piden que NO se quite ni se añada ninguna serie", () => {
    // Es la regla nueva y vale para las tres, no solo para la corta: el defecto
    // que él señaló apareció en la corta Y en la media.
    for (const tamano of ["corta", "media", "larga"] as const) {
      const p = construirPromptModificar(
        params({
          instruccion: { clave: "escalar_a_variante", argumento: tamano },
          variante: ctx({ tamano, objetivo: 1600 }),
        }),
      );
      expect(p).toMatch(/NI QUITAS NI AÑADES SERIES/);
      expect(p).toMatch(/CERO MATERIAL NUEVO/);
      expect(p).toMatch(/procedeDe/);
    }
  });

  it("la media se presenta como REFERENCIA y pide no tocarla", () => {
    const p = construirPromptModificar(
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "media" },
        variante: ctx({ tamano: "media", etiqueta: "Medio", papel: "referencia", objetivo: 1493 }),
      }),
    );
    expect(p).toMatch(/LA REFERENCIA del bloque/);
    expect(p).toMatch(/TÓCALA LO MÍNIMO/);
  });

  it("su MECÁNICA está escrita, no un factor", () => {
    const p = construirPromptModificar(
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "corta" },
        variante: ctx({ tamano: "corta", etiqueta: "Corto", objetivo: 1120 }),
      }),
    );
    expect(p).toMatch(/`2x400\/10"` pasa a `1x400\/15"`/);
    expect(p).toMatch(/Nunca dividas la notación por un factor/);
    // Y el cambio va DENTRO de la serie, no quitando la serie.
    expect(p).toMatch(/El cambio va DENTRO de cada serie/);
  });

  it("el permiso de cruzar la banda viaja al prompt para que no se «corrija»", () => {
    const p = construirPromptModificar(
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "larga" },
        variante: ctx({
          bandaSuperada: {
            direccion: "por_encima",
            hasta: 2240,
            motivo: "variante larga pedida a propósito.",
          },
        }),
      }),
    );
    expect(p).toMatch(/SE SALE de la banda por defecto por encima y es A PROPÓSITO/);
    expect(p).toMatch(/No lo corrijas hacia la banda/);
  });
});

describe("construir la LARGA no marca «fuera de banda» como si fuera un error", () => {
  it("con el permiso declarado, la comprobación de tamaño sale en verde y lo explica", async () => {
    const { generate } = modeloQueDevuelve({
      tramos: [
        tramo('8x50/10" 1 Z1 - 1 25M25Z1', 400, {
          procedeDe: '8x50/10" 1 Z1 - 1 25M25Z1',
          cambio: "conservado",
        }),
        tramo("1200 Z1", 1200, { procedeDe: '4x100/10". 75Z1-25DESC', cambio: "modificado" }),
        tramo('4x200/15" 50Z2-150Z1. saltando estimulo', 800, {
          procedeDe: '4x200/15" 50Z2-150Z1. saltando estimulo',
          cambio: "conservado",
          zona: "Z2",
        }),
      ],
      resumenDelCambio: "He crecido solo en rodaje suave.",
      loQueNoHeTocado: "La activación.",
    });
    const out = await modificarCalentamiento(
      fakeSupabase,
      params({
        instruccion: { clave: "escalar_a_variante", argumento: "larga" },
        variante: ctx({
          objetivo: 2400,
          bandaSuperada: {
            direccion: "por_encima",
            hasta: 2400,
            motivo: "variante larga pedida a propósito.",
          },
        }),
      }),
      { generate },
    );

    const tamano = out.comprobaciones.find((c) => c.id === "tamano_en_banda")!;
    expect(tamano.estado).toBe("ok");
    expect(tamano.detalle).toMatch(/A PROPÓSITO/);
    // Y el objetivo contra el que se juzga es el de LA VARIANTE, no el del peldaño.
    expect(out.verificacion.detalle).toMatch(/destino 2400 m/);
  });
});
