/**
 * LAS ANCLAS DE UNA CELDA: que la vara con la que se mide lo generado salga de
 * SUS peldaños y de nadie más.
 *
 * ── POR QUÉ ESTE TEST NO INVENTA NI UN TEXTO ────────────────────────────────
 * Los diez peldaños de abajo son los de natación · Z6 · mantenimiento · N10
 * (bloque 144), COPIADOS LITERALMENTE, apóstrofo tipográfico incluido (`’`,
 * U+2019, que es el que domina en lo que él tecleó: 957 contra 20 rectos). Un
 * peldaño inventado probaría que el parser hace lo que el parser hace; los
 * suyos prueban que el ancla que va al prompt es de verdad la suya.
 *
 * Y por eso también se fijan aquí las cifras medidas sobre esa celda —la tabla
 * de salidas, el vocabulario, las medias—: si mañana el parser cambia de
 * lectura, el ancla cambia en silencio y el generador escribiría otra celda sin
 * que nadie se entere.
 *
 * ── LO QUE MÁS IMPORTA NO SON LAS CIFRAS ────────────────────────────────────
 * Son dos reglas que ya costaron un arreglo cada una:
 *   · **Un bloque nuevo exige una recuperación en medio.** `3x(100 + 2x50 +
 *     4x25)R=200Z1` es UNO de tres piezas; `1x100 + 16x50` —lo que pinta la
 *     rejilla— también es UNO, no dos.
 *   · **El veredicto de familia MARCA, no rechaza.** Doctrina suya: la variedad
 *     dentro de la familia es el objetivo, no el defecto.
 *
 * Módulo puro: sin base, sin red y sin modelo.
 */

import { describe, expect, it } from "vitest";

import {
  anclasDeCelda,
  anclasParaElPrompt,
  anclasVacias,
  DESEMPATE_DE_SALIDA,
  type DesempateDeSalida,
  frasesDelReparto,
  leerForma,
  repartoDeFormas,
  repartoDeSeries,
  seriesPedidasPorCasilla,
  notacionDeTiempo,
  salidaSuyaDePieza,
  veredictoDeFamilia,
  type AnclasDeCelda,
  type FormaLeida,
  type PeldanoSuyo,
  MIN_PELDANOS_PARA_REPARTO,
} from "@/lib/library/anclas-de-celda";

/* -------------------------------------------------------------------------- */
/* La celda REAL: natación · Z6 · mantenimiento · N10 (bloque 144)            */
/* -------------------------------------------------------------------------- */

/**
 * Sus diez peldaños, en el orden en que él los escribió y con el apóstrofo
 * TIPOGRÁFICO tal cual está en el catálogo. Que el parser lea `C/1’45` es parte
 * de lo que se prueba: si solo leyera el recto, el ancla de esta celda saldría
 * sin tabla de salidas y el generador se la inventaría.
 */
const PELDANOS_N10: PeldanoSuyo[] = [
  { indice: 1, texto: '6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’' },
  { indice: 2, texto: '2x(6x50Z6 C/1’ + 6x25Z6 C/30")R=200Z1' },
  { indice: 3, texto: "3x(6x50Z6 C/1’) R=200Z1" },
  { indice: 4, texto: '3x100z6 C/1’45 R=200Z1 + 6x50Z6 C/1’ R=150Z1 + 12X25Z6 C/30"' },
  { indice: 5, texto: "6x50Z6 C/1’R=200Z1 + 3x100Z6 C/1’45 R=200Z1 + 6x50Z6 C/1’" },
  { indice: 6, texto: '3x(100Z6 C/1’45 + 8x25Z6 C/30")R=200Z1' },
  { indice: 7, texto: '3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 4x25Z6 C/30")R=200Z1' },
  { indice: 8, texto: "3x(100Z6 C/1’45 + 4x50Z6 C/1’)R=200Z1" },
  { indice: 9, texto: "3x(2x100Z6 C/1’45 + 2x50Z6 C/1’)R=300Z1" },
  { indice: 10, texto: "3x(3x100Z6 C/1’45)R=300Z1" },
];

/** El ritmo real de Z6 de este atleta en N10: 56,1 s cada 100 m. */
const RITMO_Z6 = 56.1;

function anclasN10(): AnclasDeCelda {
  return anclasDeCelda(PELDANOS_N10, "natacion", "Z6", RITMO_Z6);
}

/** Lee una forma en la celda del caso, o revienta diciendo cuál no se leyó. */
function forma(texto: string): FormaLeida {
  const f = leerForma(texto, "natacion", "Z6", RITMO_Z6);
  if (f === null) throw new Error(`debería leerse: ${texto}`);
  return f;
}

/* ========================================================================== */
/* LAS SERIES ENGANCHADAS: cada grupo cuenta, haya recuperación o no          */
/*                                                                            */
/* LA REGLA ES SUYA. Se le preguntó con la notación delante —`1x100 + 16x50`, */
/* dos trozos pegados sin recuperación en medio— y contestó «son dos series». */
/* Este bloque de tests existe para que no se vuelva a «corregir»: se corrigió */
/* una vez, con el argumento de que dos grupos pegados son uno, y eso movía su */
/* reparto de Z6 de 76/9/14 a un 91/3/6 que no es el suyo.                     */
/* ========================================================================== */

describe("leerForma · series enganchadas — cada grupo cuenta, con recuperación o sin ella", () => {
  it("`3x(100 + 2x50 + 4x25)R=200Z1` es UNA serie de TRES piezas, no tres series", () => {
    // Es el peldaño 7 suyo. `readComposition` aplana el `3x` y devuelve tres
    // partes: contarlas como series sería confundir PIEZA con SERIE.
    const f = forma('3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 4x25Z6 C/30")R=200Z1');
    expect(f.bloques).toBe(1);
    expect(f.piezas).toEqual([100, 50, 25]);
  });

  it("tres series cosidas con `R=` en medio son TRES", () => {
    // Su peldaño 1.
    const f = forma('6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’');
    expect(f.bloques).toBe(3);
  });

  it("DOS GRUPOS PEGADOS son DOS series — regla suya, no del código", () => {
    // `1x100 + 16x50` es lo que pinta la rejilla para una casilla compuesta: dos
    // grupos SIN nada en medio. Aquí se contaron como UNO durante un rato porque
    // «parecían» uno solo; preguntado con esta misma notación, él dijo que son
    // DOS. Qué cuenta como una serie en su notación lo decide él.
    const f = forma("1x100Z6 + 16x50Z6");
    expect(f.bloques).toBe(2);
    expect(f.piezas).toEqual([100, 50]);
  });

  it("una casilla plana de la rejilla es una serie de una pieza", () => {
    expect(forma("18x50Z6").bloques).toBe(1);
    expect(forma("18x50Z6").piezas).toEqual([50]);
  });
});

/* ========================================================================== */
/* EL APÓSTROFO TIPOGRÁFICO                                                   */
/* ========================================================================== */

describe("leerForma · su notación", () => {
  it("el apóstrofo TIPOGRÁFICO se lee igual que el recto: `C/1’45` son 105 s", () => {
    // El catálogo tiene 957 tipográficos contra 20 rectos. Si el parser solo
    // leyera el recto, esta celda entera se quedaría sin tabla de salidas.
    const tipografico = forma("3x(3x100Z6 C/1’45)R=300Z1");
    const recto = forma("3x(3x100Z6 C/1'45)R=300Z1");
    expect(tipografico.salidas).toEqual([105]);
    expect(recto.salidas).toEqual(tipografico.salidas);
    expect(tipografico.paresPiezaSalida).toEqual(recto.paresPiezaSalida);
  });

  it("la recuperación en METROS se lee como distancia y no como tiempo", () => {
    const f = forma('6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’');
    expect(f.recuperacionesEnDistancia).toEqual([150, 100]);
    expect(f.recuperacionesEnTiempo).toEqual([]);
  });
});

/* ========================================================================== */
/* LAS ANCLAS DE LA CELDA                                                     */
/* ========================================================================== */

describe("anclasDeCelda · natación·Z6·mantenimiento·N10 (sus diez peldaños)", () => {
  it("los diez se leen y ninguno se queda por el camino", () => {
    const a = anclasN10();
    expect(a.leidos).toBe(10);
    expect(a.ilegibles).toBe(0);
    expect(a.unidad).toBe("m");
    expect(a.formas).toHaveLength(10);
  });

  it("LA TABLA es suya y no tiene una sola excepción: 100→1'45, 50→1', 25→30\"", () => {
    // El ancla dura del módulo. En esta celda la cuota es 1,00 en las tres
    // piezas: la salida NO se decide, se copia.
    const a = anclasN10();
    expect(a.salidaPorPieza).toEqual([
      { pieza: 100, salida: 105, cuota: 1, apariciones: 7, otras: [], empate: false, empatadas: [] },
      { pieza: 50, salida: 60, cuota: 1, apariciones: 9, otras: [], empate: false, empatadas: [] },
      { pieza: 25, salida: 30, cuota: 1, apariciones: 5, otras: [], empate: false, empatadas: [] },
    ]);
    // Y NINGUNA la eligió la app: en esta celda no hay nada que desempatar.
    expect(a.salidaPorPieza.some((s) => s.empate)).toBe(false);
  });

  it("la tabla va de la pieza MÁS LARGA a la más corta, que es como él las escribe", () => {
    const piezas = anclasN10().salidaPorPieza.map((s) => s.pieza);
    expect(piezas).toEqual([...piezas].sort((a, b) => b - a));
  });

  it("su vocabulario aquí son 25, 50 y 100 — y NADA más (ni un 75)", () => {
    const a = anclasN10();
    expect(new Set(a.vocabulario.map((v) => v.pieza))).toEqual(new Set([25, 50, 100]));
    // Y ordenado de más a menos frecuente: los 50 mandan en esta celda.
    expect(a.vocabulario.map((v) => v.pieza)).toEqual([50, 100, 25]);
  });

  it("EL DESCANSO ENTRE BLOQUES VA EN METROS: es su orden, y aquí sale contado", () => {
    // *«Cada descanso en su sitio: salida en TIEMPO dentro de la serie, recu-
    // peración en METROS entre bloques. Sin excepción en Z6.»*
    const a = anclasN10();
    expect(a.descansoEntreBloques).toBe("distancia");
    expect(a.recuperaciones.every((r) => r.unidad === "m")).toBe(true);
  });

  it("la recuperación que más escribe en esta celda son 200 m", () => {
    const a = anclasN10();
    expect(a.recuperaciones[0]?.cantidad).toBe(200);
    expect(a.recuperaciones[0]?.unidad).toBe("m");
  });

  it("el 100% de sus peldaños escribe la salida con `c/`", () => {
    expect(anclasN10().conSalida).toBe(1);
  });

  it("sus medias: 2,00 piezas distintas por peldaño y el 80% con más de una", () => {
    // La cifra que desmonta la casilla plana: una serie de un solo tamaño
    // repetida N veces casi nunca es suya.
    const a = anclasN10();
    expect(a.mediaPiezas).toBe(2);
    expect(a.conMasDeUnaPieza).toBe(0.8);
    expect(a.mediaBloques).not.toBeNull();
  });

  it("`salidaSuyaDePieza` responde por la pieza que él escribe y calla por la que no", () => {
    const a = anclasN10();
    expect(salidaSuyaDePieza(a, 100)?.salida).toBe(105);
    expect(salidaSuyaDePieza(a, 75)).toBeNull();
  });

  it("un peldaño ilegible se CUENTA, no se disimula", () => {
    // Nunca un dato parcial servido como si fuera el dato: si un texto no
    // parsea, el ancla se construye con los demás y lo dice en `ilegibles`.
    const a = anclasDeCelda(
      [...PELDANOS_N10, { indice: 11, texto: "nadar un rato suave" }],
      "natacion",
      "Z6",
      RITMO_Z6,
    );
    expect(a.leidos).toBe(10);
    expect(a.ilegibles).toBe(1);
  });
});

/* ========================================================================== */
/* EL EMPATE: DONDE LA APP ELIGE POR ÉL, Y SE DICE                            */
/*                                                                            */
/* Ésta es la ÚNICA celda del catálogo con un empate real. No es un caso de   */
/* laboratorio: sale del barrido `scripts/eval/_salida-empates.ts` (archivo 2026-10-11-scripts-versionados) sobre los  */
/* 167 grupos celda×pieza —24 no unánimes (14,4%), cuota media 97,1% de la    */
/* dominante— y el empate a votos es exactamente uno.                         */
/* ========================================================================== */

/**
 * Los diez peldaños de natación · Z6 · desarrollo_habilidad · N6 (bloque 120),
 * COPIADOS LITERALMENTE de la base, con sus apóstrofos tipográficos y sus
 * espacios raros (`4x50 Z6C/1’`, sin espacio antes de la C — así está escrito).
 *
 * En esta celda el 50 aparece cuatro veces con salida: DOS con `C/1’` y DOS con
 * `C/1’15`. No hay mayoría. Lo que se elija ahí lo elige la app, no él.
 */
const PELDANOS_EMPATE: PeldanoSuyo[] = [
  { indice: 1, texto: '3x(150Z6 r=100Z1 + 6x25 Z6 C/30" )R=200Z1' },
  { indice: 2, texto: "3x(150Z6 r=100Z1 + 3x50 Z6 C/1’15)R=200Z1" },
  { indice: 3, texto: "2x (3x150 Z6 r=100Z1)R=200Z1" },
  { indice: 4, texto: "2x(2x200Z6 r=100Z1 + 2x50 C/1’15)200Z1" },
  { indice: 5, texto: "6x50 Z6 c/1’15 + 4x200 Z6 r=200 Z1" },
  { indice: 6, texto: "3x(200Z6 r=100Z1 + 4x50 Z6 C/1’) R=200Z1" },
  { indice: 7, texto: "3x(200Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
  { indice: 8, texto: "2x(2x200 Z6 r=100Z1 + 4x50 Z6C/1’) R=200 Z1" },
  { indice: 9, texto: "250 Z6 r=100Z1 + 2x200 Z6 r=100Z1 + 2x100 C/2’" },
  { indice: 10, texto: "4x250 Z6  r’=2’30 o 100 Z1" },
];

/** El ritmo de Z6 en N6. Solo hace falta para que el parser cierre las cuentas. */
const RITMO_N6 = 66.5;

function anclasEmpate(desempate?: DesempateDeSalida): AnclasDeCelda {
  return anclasDeCelda(PELDANOS_EMPATE, "natacion", "Z6", RITMO_N6, desempate);
}

describe("el empate de salidas — la app elige, y NO lo pinta como suyo", () => {
  it("el 50 de esta celda empata 2-2: `C/1’` y `C/1’15`, las dos suyas", () => {
    const s = anclasEmpate().salidaPorPieza.find((x) => x.pieza === 50);
    expect(s).toBeDefined();
    expect(s!.apariciones).toBe(4);
    expect(s!.cuota).toBe(0.5);
    // Los dos números son SUYOS. Lo que no es suyo es cuál de los dos gana.
    expect(s!.empatadas).toEqual([60, 75]);
  });

  it("SE MARCA. Un empate resuelto no puede salir indistinguible de una unanimidad", () => {
    // Éste es el punto entero. Sin `empate`, la casilla pinta `C/1'` con la
    // misma cara que cuando él lo escribe nueve de nueve veces — y entonces una
    // elección de la app viaja por la pantalla disfrazada de dato suyo.
    const s = anclasEmpate().salidaPorPieza.find((x) => x.pieza === 50);
    expect(s!.empate).toBe(true);
    // Y las piezas que SÍ son unánimes no se marcan: la condición puede ser
    // falsa y tiene que poder serlo.
    const veinticinco = anclasEmpate().salidaPorPieza.find((x) => x.pieza === 25);
    expect(veinticinco?.empate).toBe(false);
    expect(veinticinco?.empatadas).toEqual([]);
    expect(anclasN10().salidaPorPieza.every((x) => !x.empate)).toBe(true);
  });

  it("EL VALOR DE HOY NO CAMBIA: se cambia su estatuto, no el número", () => {
    // La regla la eligió un agente y no es suya, pero cambiarla por mi cuenta
    // sería cometer el mismo pecado con el otro número. Lo que cambia es que
    // ahora está declarada, medida y marcada — pendiente de su visto bueno.
    expect(DESEMPATE_DE_SALIDA.valor).toBe("mas-corta");
    expect(anclasEmpate().salidaPorPieza.find((x) => x.pieza === 50)!.salida).toBe(60);
  });

  it("LA PROCEDENCIA LO DICE EN VOZ ALTA: es provisional, no doctrina", () => {
    // Un parámetro sin procedencia es un número inventado con buena letra. Y
    // uno con una procedencia que se calla que está pendiente, peor todavía.
    expect(DESEMPATE_DE_SALIDA.procedencia).toContain("PENDIENTE DE SU VISTO BUENO");
    expect(DESEMPATE_DE_SALIDA.procedencia).toContain("agente");
  });

  it("las tres opciones existen de verdad y dan las tres respuestas", () => {
    // Para poder preguntárselo con los números delante hay que poder medir las
    // tres. `mas-larga` se queda con `C/1’15`; `ninguna` se planta y saca la
    // pieza de la tabla, con lo que su salida pasa a deducirse del ritmo (`≈`).
    expect(anclasEmpate("mas-corta").salidaPorPieza.find((x) => x.pieza === 50)!.salida).toBe(60);
    expect(anclasEmpate("mas-larga").salidaPorPieza.find((x) => x.pieza === 50)!.salida).toBe(75);
    expect(anclasEmpate("ninguna").salidaPorPieza.find((x) => x.pieza === 50)).toBeUndefined();
    // Y `ninguna` no se lleva por delante las piezas que NO empatan.
    expect(anclasEmpate("ninguna").salidaPorPieza.find((x) => x.pieza === 25)).toBeDefined();
  });

  it("la que pierde el empate sigue en `otras`: no se borra un número suyo", () => {
    const s = anclasEmpate().salidaPorPieza.find((x) => x.pieza === 50)!;
    expect(s.otras).toEqual([{ salida: 75, veces: 2 }]);
  });

  it("EL PROMPT NO LA DEFIENDE COMO SUYA: lo dice y da los dos números", () => {
    // La línea de arriba del prompt dice «LA SALIDA NO SE DECIDE: ES SUYA Y ESTÁ
    // CONTADA», y con un empate eso deja de ser cierto. Si el prompt no lo
    // matiza, el modelo escribe la salida provisional con la misma autoridad que
    // las que él repite sin excepción.
    const texto = anclasParaElPrompt(anclasEmpate(), "Z6");
    expect(texto).toContain("la eligió la app");
    expect(texto).toContain("C/1'");
    expect(texto).toContain("C/1'15");
    expect(texto).toContain("visto bueno");
  });

  it("sin empates, el prompt NO gasta una línea en avisar de nada", () => {
    const texto = anclasParaElPrompt(anclasN10(), "Z6");
    expect(texto).not.toContain("la eligió la app");
  });
});

/* ========================================================================== */
/* EL VEREDICTO: MARCA, NO RECHAZA                                            */
/* ========================================================================== */

describe("veredictoDeFamilia · marca la distancia a su familia, no la veta", () => {
  it("LA PIEZA QUE ÉL NO USA se marca: el `12x75` que señaló como malo", () => {
    // Su reproche literal: *«no siguen la estructura que tienen los otros
    // peldaños»*. El 75 no está en el vocabulario de esta celda, y punto.
    const v = veredictoDeFamilia(forma("12x75Z6"), anclasN10());
    expect(v.piezasFuera).toEqual([75]);
  });

  it("LA SALIDA CAMBIADA se marca con la escrita Y con la suya al lado", () => {
    // Cambiar una salida no es variedad: es escribir otra celda. Por eso el
    // hallazgo viaja con las dos cifras, para que se pueda leer la diferencia.
    const v = veredictoDeFamilia(forma('12x50Z6 C/45"'), anclasN10());
    expect(v.salidasFuera).toEqual([{ pieza: 50, escrita: 45, suya: 60, cuota: 1 }]);
    // Y el 50 SÍ es suyo: una salida rara no convierte la pieza en extraña.
    expect(v.piezasFuera).toEqual([]);
  });

  it("LA CASILLA PLANA sale marcada como plana y con el descanso fuera de sitio", () => {
    // Un bloque, una pieza y sin `c/`: exactamente lo que pinta la rejilla y lo
    // que él no escribe nunca en esta celda.
    const v = veredictoDeFamilia(forma("18x50Z6"), anclasN10());
    expect(v.plana).toBe(true);
    expect(v.bloques).toBe(1);
    expect(v.piezas).toBe(1);
    expect(v.descansoFueraDeSitio.length).toBeGreaterThan(0);
    // El aviso habla en su idioma, no en el del modelo de datos.
    expect(v.descansoFueraDeSitio.join(" ")).toContain("c/");
  });

  it("UN PELDAÑO SUYO SALE LIMPIO — si no, la vara estaría mal calibrada", () => {
    // El más compuesto de los diez: tres piezas, las tres con su salida.
    const v = veredictoDeFamilia(
      forma('3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 4x25Z6 C/30")R=200Z1'),
      anclasN10(),
    );
    expect(v.piezasFuera).toEqual([]);
    expect(v.salidasFuera).toEqual([]);
    expect(v.piezasSinSalida).toEqual([]);
    expect(v.descansoFueraDeSitio).toEqual([]);
    expect(v.plana).toBe(false);
  });

  it("NINGUNO de sus diez peldaños se acusa a sí mismo", () => {
    // La invariante de fondo: el ancla sale de ellos, así que contrastarlos
    // contra ella no puede producir un solo hallazgo de vocabulario ni de
    // salida. Si esto se rompiera, el ancla no sería suya.
    const a = anclasN10();
    for (const f of a.formas) {
      const v = veredictoDeFamilia(f, a);
      expect({ texto: f.texto, piezasFuera: v.piezasFuera, salidasFuera: v.salidasFuera }).toEqual({
        texto: f.texto,
        piezasFuera: [],
        salidasFuera: [],
      });
    }
  });
});

/* ========================================================================== */
/* SIN ANCLAS NO SE ACUSA A NADIE                                             */
/* ========================================================================== */

describe("celda sin peldaños suyos — no se puede acusar contra un vocabulario que no existe", () => {
  it("una celda vacía se declara vacía en vez de fingir un ancla", () => {
    const a = anclasDeCelda([], "natacion", "Z6", RITMO_Z6);
    expect(a.leidos).toBe(0);
    expect(a.ilegibles).toBe(0);
    expect(a.vocabulario).toEqual([]);
    expect(a.salidaPorPieza).toEqual([]);
    expect(a.mediaPiezas).toBeNull();
    expect(a.descansoEntreBloques).toBeNull();
    // Y la unidad se deduce de la disciplina, que es lo único que se sabe.
    expect(a).toEqual({ ...anclasVacias("m"), ilegibles: 0 });
  });

  it("contra anclas vacías el veredicto NO acusa de piezas ni de salidas", () => {
    // El mismo `12x75Z6 C/45"` que en su celda sale marcado dos veces: aquí no
    // hay con qué compararlo, así que no se marca nada. Quien llama tiene que
    // mirar `leidos` para saber que ahí no se ha comprobado nada.
    const vacias = anclasDeCelda([], "natacion", "Z6", RITMO_Z6);
    const v = veredictoDeFamilia(forma('12x75Z6 C/45"'), vacias);
    expect(v.piezasFuera).toEqual([]);
    expect(v.salidasFuera).toEqual([]);
    expect(v.piezasSinSalida).toEqual([]);
  });

  it("el prompt sin anclas es CADENA VACÍA, no un texto con huecos", () => {
    expect(anclasParaElPrompt(anclasDeCelda([], "natacion", "Z6", RITMO_Z6), "Z6")).toBe("");
    expect(anclasParaElPrompt(anclasVacias("s"), "Z4")).toBe("");
  });
});

/* ========================================================================== */
/* SU NOTACIÓN DE TIEMPO                                                      */
/* ========================================================================== */

describe("notacionDeTiempo — se escribe como él lo escribe", () => {
  it('por debajo del minuto, segundos con comilla doble: 30 → 30"', () => {
    expect(notacionDeTiempo(30)).toBe('30"');
    expect(notacionDeTiempo(45)).toBe('45"');
  });

  it("el minuto redondo va sin segundos: 60 → 1'", () => {
    expect(notacionDeTiempo(60)).toBe("1'");
    expect(notacionDeTiempo(120)).toBe("2'");
  });

  it("el mixto NO lleva comilla de cierre tras los segundos: 105 → 1'45", () => {
    // Así lo escribe él (`C/1’45`, 458 veces en el catálogo de natación).
    expect(notacionDeTiempo(105)).toBe("1'45");
    // Y con relleno a dos cifras, que `1'5` se leería como cinco minutos mal.
    expect(notacionDeTiempo(65)).toBe("1'05");
  });

  it("lo que EMITE es el apóstrofo RECTO, aunque lo que LEE sea el tipográfico", () => {
    // Asimetría a propósito: emitir el recto evita que un copia-pega meta
    // U+2019 donde no toca.
    expect(notacionDeTiempo(105)).not.toContain("’");
  });
});

/* ========================================================================== */
/* LAS ANCLAS, ESCRITAS PARA EL MODELO                                        */
/* ========================================================================== */

describe("anclasParaElPrompt — hechos contados, no órdenes inventadas", () => {
  it("LLEVA LA TABLA DE SALIDAS, en su notación", () => {
    const texto = anclasParaElPrompt(anclasN10(), "Z6");
    expect(texto).toContain("C/1'45");
    expect(texto).toContain("C/1'");
    expect(texto).toContain('C/30"');
  });

  it("LLEVA LOS DIEZ PELDAÑOS suyos, literales — el few-shot es él", () => {
    const texto = anclasParaElPrompt(anclasN10(), "Z6");
    for (const p of PELDANOS_N10) expect(texto).toContain(p.texto);
  });

  it("cuenta el vocabulario y la recuperación, para que no haya que adivinarlos", () => {
    const texto = anclasParaElPrompt(anclasN10(), "Z6");
    expect(texto).toContain("R=200Z1");
    expect(texto).toContain("2.00 piezas distintas de media");
  });

  it("no se cuela un `undefined` ni un `NaN` en lo que ve el modelo", () => {
    const texto = anclasParaElPrompt(anclasN10(), "Z6");
    expect(texto).not.toMatch(/undefined|NaN|\[object Object\]/);
  });
});

/* -------------------------------------------------------------------------- */
/* EL REPARTO DE SERIES ENGANCHADAS                                            */
/*                                                                             */
/* Orden suya, 2026-08-21: «las que mete el en esa misma rejilla… y es un      */
/* REPARTO, no una media: si copias 1,6 a todas las celdas no sale ninguna de  */
/* tres, y el las escribe el 14% de las veces».                                */
/* -------------------------------------------------------------------------- */

describe("repartoDeSeries — el reparto sale de sus peldaños, nunca de un numero inventado", () => {
  const formasN10 = () => anclasN10().formas;

  it("cuenta el reparto de ESTA celda cuando tiene peldanos de sobra", () => {
    const r = repartoDeSeries(formasN10());
    expect(r.de).toBe("celda");
    expect(r.muestras).toBe(10);
    // Sus diez: siete de una sola serie enganchada y tres de tres.
    expect(r.fracciones.get(1)).toBeCloseTo(0.7, 5);
    expect(r.fracciones.get(3)).toBeCloseTo(0.3, 5);
    expect(r.procedencia).toContain("esta celda");
  });

  it("SIN peldanos suficientes NO se inventa: tira de la zona y lo DICE", () => {
    const pocos = formasN10().slice(0, MIN_PELDANOS_PARA_REPARTO - 1);
    const r = repartoDeSeries(pocos, formasN10());
    expect(r.de).toBe("zona");
    expect(r.muestras).toBe(10);
    expect(r.procedencia).toContain("ZONA");
    // Y dice cuantos tenia la celda, para que se pueda contradecir.
    expect(r.procedencia).toContain(String(MIN_PELDANOS_PARA_REPARTO - 1));
  });

  it("sin celda y sin zona no hay reparto, y eso tambien se dice", () => {
    const r = repartoDeSeries([], []);
    expect(r.de).toBe("ninguno");
    expect(r.fracciones.size).toBe(0);
    expect(r.procedencia).toContain("no hay peldaños suficientes");
  });

  it("el de la zona NO se promedia con el de la celda: manda uno u otro", () => {
    // Una celda con 5 peldanos de UNA sola serie, y una zona toda de tres.
    const unaSerie = formasN10().filter((f) => f.bloques === 1).slice(0, 5);
    const zonaDeTres = formasN10().filter((f) => f.bloques === 3);
    const r = repartoDeSeries(unaSerie, [...zonaDeTres, ...zonaDeTres]);
    expect(r.de).toBe("celda");
    // Si se hubieran mezclado, aqui habria algo de 3.
    expect(r.fracciones.get(1)).toBe(1);
    expect(r.fracciones.get(3)).toBeUndefined();
  });
});

describe("seriesPedidasPorCasilla — el reparto se GARANTIZA, no se sugiere", () => {
  it("reparte las 9 casillas con su proporcion, y la cola de tres NO se pierde", () => {
    const r = repartoDeSeries(anclasN10().formas);
    const pedidas = seriesPedidasPorCasilla(r, 9);
    // 70% de 9 = 6,3 → 6; 30% de 9 = 2,7 → 3. Suman 9.
    expect(pedidas.get(1)).toBe(6);
    expect(pedidas.get(3)).toBe(3);
    expect([...pedidas.values()].reduce((a, b) => a + b, 0)).toBe(9);
  });

  it("LA MEDIA BORRARIA LA COLA — que es justo lo que el prohibio", () => {
    const formas = anclasN10().formas;
    const media = formas.reduce((a, f) => a + f.bloques, 0) / formas.length;
    // Su media es 1,6: redondeada daria 2 series a TODAS las casillas...
    expect(Math.round(media)).toBe(2);
    // ...y ninguna de tres. El reparto SI las conserva.
    const pedidas = seriesPedidasPorCasilla(repartoDeSeries(formas), 9);
    expect(pedidas.get(3)).toBeGreaterThan(0);
    expect(pedidas.get(2) ?? 0).toBe(0);
  });

  it("siempre reparte EXACTAMENTE las casillas que hay, sin perder ni inventar", () => {
    const r = repartoDeSeries(anclasN10().formas);
    for (const n of [1, 2, 3, 5, 7, 9, 10]) {
      const suma = [...seriesPedidasPorCasilla(r, n).values()].reduce((a, b) => a + b, 0);
      expect(suma).toBe(n);
    }
  });

  it("sin reparto no se pide nada, en vez de pedir uno por defecto", () => {
    expect(seriesPedidasPorCasilla(repartoDeSeries([], []), 9).size).toBe(0);
    expect(frasesDelReparto(repartoDeSeries([], []), 9)).toBe("");
  });

  it("la frase para el modelo dice la CUENTA y de donde sale", () => {
    const texto = frasesDelReparto(repartoDeSeries(anclasN10().formas), 9);
    expect(texto).toContain("De las 9 casillas");
    expect(texto).toContain("series enganchadas");
    expect(texto).toContain("esta celda");
    expect(texto).not.toMatch(/undefined|NaN/);
  });
});

/* ========================================================================== */
/* EL VOCABULARIO DE FORMAS: ¿mezcla él dos tamaños EN ESTA CELDA?            */
/*                                                                            */
/* *«Para mí no tiene sentido lo de una serie de una cosa y el resto de otras  */
/* para que cuadren los metros.»* (él, 2026-08-24)                            */
/*                                                                            */
/* Los diez de abajo son los de `carrera · Z7 · Progresión a máximo volumen de */
/* zona · N10` (bloque 592), COPIADOS del catálogo, apóstrofo tipográfico      */
/* incluido. Son la mitad que importa de esta prueba: la regla solo vale si es */
/* LOCAL. En la celda de natación de arriba él SÍ mezcla tamaños, y ahí la     */
/* compuesta tiene que seguir proponiéndose.                                  */
/* ========================================================================== */

/** Sus diez peldaños de carrera·Z7·progresión·N10. Ni uno mezcla tamaños. */
const PELDANOS_Z7_CARRERA: PeldanoSuyo[] = [
  { indice: 1, texto: "5x300 Z7 r=2’" },
  { indice: 2, texto: "6x300 Z7 r=2’" },
  { indice: 3, texto: "5x400 Z7 r=2’30" },
  { indice: 4, texto: "6x400 Z7 r=2’30" },
  { indice: 5, texto: "5x500 Z7 r=3’" },
  { indice: 6, texto: "6x500 Z7 r=3’" },
  { indice: 7, texto: "5x600 Z7 r=3’30" },
  { indice: 8, texto: "6x600 Z7 r=3’30" },
  { indice: 9, texto: "5x700 Z7 r=4’" },
  { indice: 10, texto: "6x700 Z7 r=4’" },
];

describe("repartoDeFormas — la forma también es vocabulario, y es de la celda", () => {
  const repartosZ7 = () =>
    anclasDeCelda(PELDANOS_Z7_CARRERA, "carrera", "Z7").formas.map((f) => f.reparto);
  const repartosZ6 = () => anclasN10().formas.map((f) => f.reparto);

  it("sus diez de carrera·Z7 son TODOS de un solo tamaño: ahí no se proponen", () => {
    const r = repartoDeFormas(repartosZ7());
    expect(r.muestras).toBe(10);
    expect(r.compuestos).toBe(0);
    expect(r.de).toBe("celda");
    expect(r.seProponen).toBe(false);
    expect(r.procedencia).toContain("NINGUNO");
    expect(r.procedencia).toContain("10 peldaños");
  });

  it("y en su celda de natación·Z6 SÍ las mezcla: ahí se siguen proponiendo", () => {
    // La misma función y los mismos peldaños del principio de este fichero. Si
    // la regla no fuera local, esta celda perdería sus casillas compuestas —y
    // él las escribe en 8 de sus 10 peldaños.
    const r = repartoDeFormas(repartosZ6());
    expect(r.de).toBe("celda");
    expect(r.compuestos).toBeGreaterThan(0);
    expect(r.seProponen).toBe(true);
    expect(r.fraccion).toBeGreaterThan(0.5);
  });

  it("con UNA sola compuesta suya ya se proponen: no es un umbral, es vocabulario", () => {
    const r = repartoDeFormas(["uniforme", "uniforme", "uniforme", "uniforme", "compuesta"]);
    expect(r.compuestos).toBe(1);
    expect(r.seProponen).toBe(true);
  });

  it("SIN MUESTRA NO SE APAGA — cuatro uniformes no prueban que no las escriba", () => {
    // Es la mitad más importante: apagar la compuesta con cero datos sería la
    // misma invención con el signo cambiado.
    const r = repartoDeFormas(["uniforme", "uniforme", "uniforme", "uniforme"]);
    expect(r.de).toBe("ninguno");
    expect(r.seProponen).toBe(true);
    expect(r.procedencia).toContain("sin haberlo medido");
  });

  it("con la celda corta manda el RESPALDO, y se dice que viene de ahí", () => {
    const r = repartoDeFormas(["uniforme", "uniforme"], [
      "uniforme",
      "compuesta",
      "uniforme",
      "compuesta",
      "uniforme",
    ]);
    expect(r.de).toBe("respaldo");
    expect(r.muestras).toBe(5);
    expect(r.compuestos).toBe(2);
    expect(r.seProponen).toBe(true);
    expect(r.procedencia).toContain("tu bloque entero");
  });

  it("no se MEZCLAN las dos poblaciones: con muestra de celda, el respaldo no cuenta", () => {
    const r = repartoDeFormas(repartosZ7(), ["compuesta", "compuesta", "compuesta", "compuesta", "compuesta"]);
    expect(r.de).toBe("celda");
    expect(r.seProponen).toBe(false);
  });

  it("el reparto son los TRAMOS, no los números escritos — y eso hay que saberlo", () => {
    /* ── EL PARECIDO QUE NO ES ────────────────────────────────────────────
       `reparto` sale de `pieces / effectivePieces`, que cuenta TRAMOS: lo que
       de verdad se nada o se corre seguido. Y dos tamaños distintos SIN
       descanso en medio son UN tramo continuo, no dos trozos:

         `2x400Z7 + 4x300Z7`  (sin `r=`)  → pieces 1, continuidad 1,00 → uniforme

       O sea que `piezas.length > 1` y `reparto === "compuesta"` NO son la
       misma pregunta, y por eso este campo no se deriva del vocabulario de
       piezas. La que importa aquí es ésta: la del eje de filas. */
    const pegadas = leerForma("2x400Z7 + 4x300Z7", "carrera", "Z7");
    expect(pegadas?.piezas).toEqual([400, 300]);
    expect(pegadas?.reparto).toBe("uniforme");

    // Con descanso en medio ya son dos trozos de distinto tamaño: compuesta.
    const suya = leerForma('3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 4x25Z6 C/30")R=200Z1', "natacion", "Z6", RITMO_Z6);
    expect(suya?.reparto).toBe("compuesta");
    const uniforme = leerForma("3x(3x100Z6 C/1’45)R=300Z1", "natacion", "Z6", RITMO_Z6);
    expect(uniforme?.reparto).toBe("uniforme");
  });
});

describe("anclasParaElPrompt — al modelo se le dice en los DOS sentidos", () => {
  it("donde él no mezcla tamaños, el prompt lo prohíbe con la cuenta delante", () => {
    const texto = anclasParaElPrompt(anclasDeCelda(PELDANOS_Z7_CARRERA, "carrera", "Z7"), "Z7");
    expect(texto).toContain("NO mezcla dos tamaños");
    expect(texto).toContain("10");
    expect(texto).not.toMatch(/undefined|NaN/);
  });

  it("y donde sí las mezcla, dice que puede usarlas y en qué proporción", () => {
    const texto = anclasParaElPrompt(anclasN10(), "Z6");
    expect(texto).toContain("Mezcla dos tamaños");
    expect(texto).toContain("es forma suya");
  });
});
