import { describe, expect, it } from "vitest";

import {
  tituloSemanticoDeCalentamiento,
  trabajaTecnica,
  type PiezaParaTitular,
  type SerieParaTitular,
} from "@/lib/library/titulo-de-calentamiento";

function pieza(
  series: SerieParaTitular[],
  over: Partial<PiezaParaTitular> = {},
): PiezaParaTitular {
  return {
    discCode: "natacion",
    discNombre: "Natación",
    pieceKind: "warmup",
    tipo: "warmup",
    series,
    ...over,
  };
}

/* ========================================================================== */
/* Lo que el título DICE                                                      */
/* ========================================================================== */

describe("el título dice de qué va, no cuánto mide", () => {
  it("no mete nunca el volumen ni el número de series", () => {
    // Su pieza real: 5 series, 2.110 m. Nada de eso puede salir en el título.
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '4x100/15" Z1', rol: "preset" },
        { texto: '400/20" 5CL PROG - 10CL Z1', rol: "warmup" },
        { texto: '8x50/10" 25 Z8 - 25Z1', rol: "preset" },
      ]),
    );
    expect(r.titulo).toBeTruthy();
    expect(r.titulo).not.toMatch(/\d{3,}/); // ni 2110 ni 400
    expect(r.titulo).not.toMatch(/serie/i);
    expect(r.titulo).not.toMatch(/\bm\b/);
  });

  it("nombra las partes que la pieza tiene, en el orden en que él las escribe", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20" 5CL PROG - 10CL Z1', rol: "warmup" },
        { texto: '8x50/10" 25 Z8 - 25Z1', rol: "preset" },
      ]),
    );
    expect(r.titulo).toContain("preparación");
    expect(r.titulo).toContain("activación");
    expect(r.titulo!.indexOf("preparación")).toBeLessThan(
      r.titulo!.indexOf("activación"),
    );
  });

  it("dice hasta dónde activa cuando la activación llega a Z3 o más", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1", rol: "warmup" },
        { texto: '8x50/10" 25 Z8 - 25Z1', rol: "preset" },
      ]),
    );
    expect(r.titulo).toContain("activación en Z8");
  });

  it("NO dice la zona cuando la activación se queda en Z1 o Z2: no distingue nada", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20" PROG Z1', rol: "warmup" },
        { texto: '4x100/15" Z2', rol: "preset" },
      ]),
    );
    expect(r.titulo).toContain("activación");
    expect(r.titulo).not.toMatch(/Z[12]/);
  });

  it("escribe «Natación» con tilde: los 82 sin ella los puso un script", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1 tubo", rol: "warmup" },
        { texto: '8x50 25Z8', rol: "preset" },
      ]),
    );
    expect(r.titulo).toMatch(/^Natación /);
    expect(r.titulo).not.toContain("natacion");
  });
});

/* ========================================================================== */
/* Su vocabulario, no el mío                                                  */
/* ========================================================================== */

describe("el título usa SUS palabras", () => {
  it("nombra el material por su nombre — tubo, tabla, palas, pull", () => {
    for (const [texto, palabra] of [
      ["4x150/15\" TUBO 50Z1", "tubo"],
      ["8x50 con tabla", "tabla"],
      ["12x200 BR PA palas", "palas"],
      ["3x100 pull", "pull"],
    ] as const) {
      const r = tituloSemanticoDeCalentamiento(
        pieza([
          { texto, rol: "warmup" },
          { texto: '4x50 25Z5', rol: "preset" },
        ]),
      );
      expect(r.senales, texto).toContain(palabra);
      expect(r.titulo, texto).toContain(palabra);
    }
  });

  it("reconoce PROG, PROGR y hasta su errata «porg»", () => {
    for (const texto of ["4x50 PROG 1-4", "8x40\" PROGR", "6x30 porg"]) {
      const r = tituloSemanticoDeCalentamiento(
        pieza([
          { texto, rol: "warmup" },
          { texto: "400 Z1", rol: "warmup" },
        ]),
      );
      expect(r.senales, texto).toContain("progresivos");
    }
  });

  it("saca el foco técnico y lo pega a su parte", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1", rol: "warmup" },
        { texto: "6x50 tecnica respirando C3-C5", rol: null },
      ]),
    );
    expect(r.titulo).toContain("técnica de respiración");
  });

  it("«en subida» solo fuera del agua", () => {
    const enAgua = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 subida Z1", rol: "warmup" },
        { texto: "4x50 Z5", rol: "preset" },
      ]),
    );
    expect(enAgua.senales).not.toContain("en subida");

    const enTierra = tituloSemanticoDeCalentamiento(
      pieza(
        [
          { texto: "10' rodaje", rol: "warmup" },
          { texto: '6x60" en subida', rol: "preset" },
        ],
        { discCode: "carrera", discNombre: "Carrera" },
      ),
    );
    expect(enTierra.senales).toContain("en subida");
  });
});

/* ========================================================================== */
/* Lo que me niego a nombrar                                                  */
/* ========================================================================== */

describe("lo que no se puede afirmar, no se afirma", () => {
  it("devuelve las siglas suyas que no sabe traducir, en vez de adivinarlas", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20"AL 25PN ESP - 75 Z1', rol: "warmup" },
        { texto: '8x50/10" 25 Z8 - 25Z1', rol: "preset" },
      ]),
    );
    expect(r.noReconocido).toEqual(expect.arrayContaining(["AL", "PN", "ESP"]));
    // Y ninguna de ellas se cuela traducida en el título.
    expect(r.titulo).not.toMatch(/\bAL\b|\bPN\b|\bESP\b/);
  });

  it("sin ninguna serie con texto no hay título", () => {
    const r = tituloSemanticoDeCalentamiento(pieza([{ texto: "   ", rol: null }]));
    expect(r.titulo).toBeNull();
    expect(r.porQue).toContain("no tiene ni una serie con texto");
  });

  it("una sola parte sin nada distintivo NO recibe título", () => {
    // «Natación preparación» no separa esta pieza de las otras 77.
    const r = tituloSemanticoDeCalentamiento(
      pieza([{ texto: "1000 Z1", rol: "warmup" }]),
    );
    expect(r.titulo).toBeNull();
    expect(r.porQue).toContain("la coordenada otra vez");
  });

  it("una sola parte CON señal sí lo recibe", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([{ texto: "1000 Z1 con tubo", rol: "warmup" }]),
    );
    expect(r.titulo).toBe("Natación preparación con tubo");
  });

  it("el porqué explica de dónde sale, para poder auditarlo sin leer código", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1 tubo", rol: "warmup" },
        { texto: "8x50 25Z5", rol: "preset" },
      ]),
    );
    expect(r.porQue).toContain("preparación");
    expect(r.porQue).toContain("tubo");
    expect(r.porQue).toContain("no entran");
  });
});

/* ========================================================================== */
/* La técnica, para el filtro del panel                                       */
/* ========================================================================== */

describe("trabajaTecnica · NO pregunta por el rol `drill`, que no existe", () => {
  it("la encuentra en su texto aunque el rol no la declare", () => {
    // Medido: `drill` aparece 0 veces en los 195 segmentos. Preguntar por el
    // rol daría «ninguna» siempre — un filtro que no puede funcionar.
    expect(
      trabajaTecnica([{ texto: "6x50 tecnica recobro", rol: "warmup" }]),
    ).toBe(true);
    expect(trabajaTecnica([{ texto: '4x150/15" TUBO 50Z1', rol: null }])).toBe(
      false,
    );
  });

  it("reconoce sus focos: puños, ondulatorio, gambrill, respiración", () => {
    for (const t of [
      "8x25 puños cerrados",
      "6x25 ondulatorio subacuatico",
      "4x25 gambrill",
      "10x50 respirando C3",
    ]) {
      expect(trabajaTecnica([{ texto: t, rol: null }]), t).toBe(true);
    }
  });
});

/* ========================================================================== */
/* Un título que no distingue es la coordenada otra vez                        */
/* ========================================================================== */

describe("el título separa piezas que son distintas", () => {
  it("dos piezas iguales salvo el material NO reciben el mismo título", () => {
    const conTubo = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20" PROG Z1 TUBO', rol: "warmup" },
        { texto: "8x50 25Z5", rol: "preset" },
      ]),
    );
    const conPalas = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20" PROG Z1 palas', rol: "warmup" },
        { texto: "8x50 25Z5", rol: "preset" },
      ]),
    );
    expect(conTubo.titulo).not.toBe(conPalas.titulo);
    expect(conTubo.titulo).toContain("tubo");
    expect(conPalas.titulo).toContain("palas");
  });

  it("recoge la técnica aunque él la escriba DENTRO de la serie de activación", () => {
    // Ese caso perdía la única señal que distinguía la pieza: la parte
    // «técnica» no se creaba porque la serie era de activación.
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1", rol: "warmup" },
        { texto: "8x50 tecnica puños 25Z5", rol: "preset" },
      ]),
    );
    expect(r.titulo).toMatch(/t[eé]cnica/);
    expect(r.senales).toContain("puños");
  });

  it("no encadena más de dos señales: a la tercera deja de ser un título", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20" PROG Z1 TUBO tecnica puños', rol: "warmup" },
        { texto: "8x50 25Z5", rol: "preset" },
      ]),
    );
    expect(r.titulo).toBeTruthy();
    // Tres «con»/«y» encadenados sería un inventario, no un título.
    expect((r.titulo!.match(/\b(con|y)\b/g) ?? []).length).toBeLessThanOrEqual(3);
  });
});
