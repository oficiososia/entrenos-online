import { describe, expect, it } from "vitest";

import {
  tituloSemanticoDeCalentamiento,
  trabajaTecnica,
  type PiezaParaTitular,
  type SerieParaTitular,
} from "@/lib/library/titulo-de-calentamiento";
import { SWIM_MARK_PATTERNS, traduceSigla } from "@/lib/workouts/vocabulario-natacion";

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
/* Es un NOMBRE, no una descripción                                           */
/* ========================================================================== */

describe("el título es un nombre, no un inventario", () => {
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

  it("cabe en cinco palabras: él pidió «nombres más normales»", () => {
    // Lo que salía antes eran once palabras:
    //   «Natación preparación, técnica de respiración y activación con tubo y progresivos»
    // Sus propias familias no pasan de cuatro («Minutos de umbral en llano»).
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '4x150/15" TUBO 50Z1 tecnica respirando', rol: "warmup" },
        { texto: '8x50/10" 25 Z8 - 25Z1 prog', rol: "preset" },
      ]),
    );
    expect(r.titulo!.split(/\s+/).length).toBeLessThanOrEqual(6);
  });

  it("NO lleva la disciplina delante: en el estante la llevarían todas", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1 tubo", rol: "warmup" },
        { texto: "8x50 25Z8", rol: "preset" },
      ]),
    );
    expect(r.titulo).not.toMatch(/Natación/i);
  });

  it("dice hasta dónde activa cuando la activación llega a Z3 o más", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1 prog", rol: "warmup" },
        { texto: '8x50/10" 25 Z8 - 25Z1', rol: "preset" },
      ]),
    );
    expect(r.titulo).toContain("en Z8");
  });

  it("NO dice la zona cuando la activación se queda en Z1 o Z2: no distingue nada", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20" PROG Z1', rol: "warmup" },
        { texto: '4x100/15" Z2', rol: "preset" },
      ]),
    );
    expect(r.titulo).toBeTruthy();
    expect(r.titulo).not.toMatch(/Z[12]/);
  });
});

/* ========================================================================== */
/* SUS siglas — las que él dijo que no entendíamos                            */
/* ========================================================================== */

describe("sus cuatro siglas del 2026-08-28 ya se traducen", () => {
  it("`AL` es aletas, `ESP` es espalda, `PL` son pies — y salen en el título", () => {
    // Su frase, literal: «no entiendo por qué dice que no entiendes las siglas:
    // AL de aletas, ESP de espalda, PMD de punto muerto doble y PL que son pies».
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: '400/20"AL 25PL ESP - 75 Z1', rol: "warmup" },
        { texto: '8x50/10" 25 Z8 - 25Z1', rol: "preset" },
      ]),
    );
    expect(r.senales).toEqual(expect.arrayContaining(["espalda", "pies", "aletas"]));
    expect(r.titulo).toMatch(/espalda/i);
    expect(r.titulo).toMatch(/aletas/i);
    // Y NINGUNA de ellas se declara ya «no sé traducirla».
    expect(r.noReconocido).not.toEqual(
      expect.arrayContaining(["AL", "ESP", "PL", "PN"]),
    );
  });

  it("`PMD` es punto muerto doble, y así se llama la pieza", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([{ texto: '4x75/10" 25 PUÑOS - 25 PMD - 25 PROG', rol: "warmup" }]),
    );
    expect(r.titulo).toMatch(/punto muerto doble/i);
    expect(r.noReconocido).not.toContain("PMD");
  });

  it("`PMD` significa lo mismo aquí que en el parser: hay UN glosario", () => {
    // Hubo dos lecturas contrarias vivas a la vez — «punto muerto doble» en el
    // parser y «puño mano derecha» en el prompt del agente. Este test ata que la
    // traducción salga del glosario único y no de una copia local.
    expect(traduceSigla("PMD")?.etiqueta).toBe("punto muerto doble");
    expect(traduceSigla("pl")?.etiqueta).toBe("pies");
    expect(traduceSigla("ESP")?.etiqueta).toBe("espalda");
  });

  it("cada ejercicio bautizado está de verdad en `SWIM_MARK_PATTERNS`", () => {
    // Impide que la capa de nombre se separe de la lista que la parsea, que es
    // exactamente cómo nacieron las cuatro copias que este arreglo cierra.
    for (const sigla of ["PMD", "PM", "GAMBRILL", "VML", "N1BZ"]) {
      expect(
        SWIM_MARK_PATTERNS.some((re) => re.test(sigla)),
        sigla,
      ).toBe(true);
    }
  });

  it("las siglas de UNA letra no entran: `M` es mariposa y también metros", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([{ texto: "800 M Z1 tubo", rol: "warmup" }]),
    );
    expect(r.titulo).not.toContain("mariposa");
  });

  it("`AL` en minúscula es la preposición, no las aletas", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza(
        [
          { texto: "10' de movilidad de cadera al terminar el rodaje", rol: "warmup" },
          { texto: '6x60" en subida', rol: "preset" },
        ],
        { discCode: "carrera", discNombre: "Carrera" },
      ),
    );
    expect(r.senales).not.toContain("aletas");
  });

  it("lee sus siglas en minúscula: él escribe `br tubo pa` y `8x50 ps`", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([{ texto: '4x200/15" br tubo pa (25 rem - 25 prog)', rol: "warmup" }]),
    );
    expect(r.senales).toContain("pull"); // `BR` = pull (dictado 2026-10-25)
    expect(r.senales).toContain("palas");
  });

  it("sigue devolviendo las que NADIE traduce, en vez de adivinarlas", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([{ texto: "600 AL VLM 25 ROCE AGUA", rol: "warmup" }]),
    );
    expect(r.noReconocido).toEqual(expect.arrayContaining(["VLM", "ROCE", "AGUA"]));
  });
});

/* ========================================================================== */
/* Su vocabulario, no el mío                                                  */
/* ========================================================================== */

describe("el título usa SUS palabras", () => {
  it("nombra el material por su nombre — tubo, tabla, palas, pull", () => {
    for (const [texto, palabra] of [
      ['4x150/15" TUBO 50Z1', "tubo"],
      ["8x50 con tabla", "tabla"],
      ["12x200 BR PA palas", "palas"],
      ["3x100 pull", "pull"],
    ] as const) {
      const r = tituloSemanticoDeCalentamiento(
        pieza([
          { texto, rol: "warmup" },
          { texto: "4x50 25Z5", rol: "preset" },
        ]),
      );
      expect(r.senales, texto).toContain(palabra);
    }
  });

  it("reconoce PROG, PROGR y hasta su errata «porg»", () => {
    for (const texto of ["4x50 PROG 1-4", '8x40" PROGR', "6x30 porg"]) {
      const r = tituloSemanticoDeCalentamiento(
        pieza([
          { texto, rol: "warmup" },
          { texto: "400 Z1", rol: "warmup" },
        ]),
      );
      expect(r.senales, texto).toContain("progresivos");
    }
  });

  it("el ejercicio técnico es la CABEZA del nombre: es lo que la hace única", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1", rol: "warmup" },
        { texto: "6x50 tecnica respirando C3-C5", rol: null },
      ]),
    );
    expect(r.titulo).toMatch(/^Respiración/);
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
/* Lo que no se puede afirmar, no se afirma                                   */
/* ========================================================================== */

describe("lo que no se puede afirmar, no se afirma", () => {
  it("sin ninguna serie con texto no hay título", () => {
    const r = tituloSemanticoDeCalentamiento(pieza([{ texto: "   ", rol: null }]));
    expect(r.titulo).toBeNull();
    expect(r.porQue).toContain("no tiene ni una serie con texto");
  });

  it("una sola parte sin nada distintivo NO recibe título", () => {
    // «Entrada» no separa esta pieza de las otras 77.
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
    expect(r.titulo).toBe("Entrada con tubo");
  });

  it("el porqué explica de dónde sale, para poder auditarlo sin leer código", () => {
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1 tubo", rol: "warmup" },
        { texto: "8x50 25Z5", rol: "preset" },
      ]),
    );
    expect(r.porQue).toContain("tubo");
    expect(r.porQue).toContain("no entran");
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
    const r = tituloSemanticoDeCalentamiento(
      pieza([
        { texto: "400 Z1", rol: "warmup" },
        { texto: "8x50 tecnica puños 25Z5", rol: "preset" },
      ]),
    );
    expect(r.senales).toContain("puños");
    expect(r.titulo).toMatch(/puños/i);
  });

  it("con una sola señal rellena la segunda plaza en vez de quedarse en una palabra", () => {
    // Sin el relleno, tres piezas suyas se llamaban «Pies» a secas.
    const r = tituloSemanticoDeCalentamiento(
      pieza([{ texto: "8x50 ps 500 20tec 100 prog 200 tec", rol: "warmup" }]),
    );
    expect(r.titulo).toBe("Pies y técnica");
  });
});

/* ========================================================================== */
/* La técnica, para el filtro del panel                                       */
/* ========================================================================== */

describe("trabajaTecnica · NO pregunta por el rol `drill`, que no existe", () => {
  it("la encuentra en su texto aunque el rol no la declare", () => {
    // Medido: `drill` aparece 0 veces en los 195 segmentos. Preguntar por el
    // rol daría «ninguna» siempre — un filtro que no puede funcionar.
    expect(trabajaTecnica([{ texto: "6x50 tecnica recobro", rol: "warmup" }])).toBe(
      true,
    );
    expect(trabajaTecnica([{ texto: '4x150/15" TUBO 50Z1', rol: null }])).toBe(false);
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
