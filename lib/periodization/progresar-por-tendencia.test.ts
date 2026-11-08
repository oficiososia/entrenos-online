import { describe, expect, it } from "vitest";

import {
  caeEnSuTecho,
  emparejarSemanas,
  medidaDelTexto,
  medidaPorPartes,
  moldeDe,
  pasoQueToca,
  progresarPorTendencia,
  razonPorPartes,
  serieDeLaSesion,
  subeLasVueltasDeMas,
  techoDe,
  TECHO_MEDIDO,
  type SesionDeTexto,
} from "./progresar-por-tendencia";

const ses = (id: string, disciplina: string, dia: number, texto: string): SesionDeTexto => ({ id, disciplina, dia, texto });

describe("moldeDe", () => {
  it("dos textos que solo mueven números tienen el mismo molde", () => {
    expect(moldeDe("4x15' faciles.").clave).toBe(moldeDe("4x17’ faciles.").clave);
    expect(moldeDe("4x15' faciles.").numeros.map((n) => n.valor)).toEqual([4, 900]);
  });
  it("la zona y el reparto de un prog no son números del molde", () => {
    expect(moldeDe("6x50/10\" PROG 1-3 Z2").numeros.map((n) => n.texto)).toEqual(["6", "50", '10"']);
  });
  it("otra FORMA es otro molde", () => {
    expect(moldeDe("16'Z1 8x1'Z5/1'Z1 10'Z1").clave).not.toBe(moldeDe("16'Z1 4x1'Z5/1'Z1/1'Z6/1'Z1 10'Z1").clave);
  });
});

describe("emparejarSemanas", () => {
  it("empareja por molde y disciplina, el día más cerca, uno con uno", () => {
    const n = [ses("a", "carrera", 1, "40'Z1"), ses("b", "carrera", 5, "40'Z1"), ses("c", "carrera", 7, "65'Z1")];
    const n1 = [ses("x", "carrera", 1, "35'Z1"), ses("y", "carrera", 5, "35'Z1"), ses("z", "carrera", 6, "60'Z1")];
    expect(emparejarSemanas(n, n1)).toEqual(new Map([["a", "x"], ["b", "y"], ["c", "z"]]));
  });
  it("un rodaje de 30’ no es el de 60’ aunque firmen igual; ni la bici es la carrera", () => {
    expect(emparejarSemanas([ses("a", "carrera", 6, "60'Z1")], [ses("x", "carrera", 5, "30'Z1")]).size).toBe(0);
    expect(emparejarSemanas([ses("a", "carrera", 2, "90'Z1")], [ses("x", "ciclismo", 2, "90'Z1")]).size).toBe(0);
  });
});

describe("serieDeLaSesion", () => {
  it("sigue la sesión hacia atrás mientras tenga pareja", () => {
    const semanas = [
      [ses("n", "ciclismo", 4, "4x22' faciles.")],
      [ses("n1", "ciclismo", 4, "4x20' faciles.")],
      [ses("n2", "ciclismo", 4, "4x17' faciles.")],
      [ses("n3", "ciclismo", 4, "3x15' Z2")],
    ];
    expect(serieDeLaSesion("n", semanas)).toEqual(["4x17' faciles.", "4x20' faciles.", "4x22' faciles."]);
  });
});

describe("pasoQueToca", () => {
  it("meseta: el último paso fue ninguno", () => expect(pasoQueToca([[2], [0]], 2)).toEqual([0]));
  it("racha: los dos últimos pasos iguales", () => expect(pasoQueToca([[0], [300], [300]], 2)).toEqual([300]));
  it("un salto suelto no decide", () => {
    expect(pasoQueToca([[0], [300]], 2)).toBeNull();
    expect(pasoQueToca([[300]], 2)).toBeNull();
  });
  // Su decisión del 7-nov-2026: dos subidas seguidas del MISMO número, aunque de distinto tamaño, son tendencia.
  it("TENDENCIA: dos subidas seguidas del mismo número, de distinto tamaño → el paso MENOR", () => {
    expect(pasoQueToca([[0, 120], [0, 180]], 2)).toEqual([0, 120]);
    expect(pasoQueToca([[0, 180], [0, 120]], 2)).toEqual([0, 120]);
    // Varios números que suben juntos: el menor de cada uno.
    expect(pasoQueToca([[2, 60], [1, 120]], 2)).toEqual([1, 60]);
  });
  it("no es tendencia: otro número, una bajada, o una subida tras una meseta", () => {
    expect(pasoQueToca([[0, 120], [1, 0]], 2)).toBeNull();
    expect(pasoQueToca([[0, 120], [1, 120]], 2)).toBeNull();
    expect(pasoQueToca([[0, -120], [0, -60]], 2)).toBeNull();
    expect(pasoQueToca([[0, 120], [0, -60]], 2)).toBeNull();
    expect(pasoQueToca([[0, 0], [0, 120]], 2)).toBeNull();
  });
});

describe("techoDe (medido)", () => {
  it("una sesión corta sube más en proporción que una larga", () => {
    expect(techoDe("carrera", 2400)).toBe(TECHO_MEDIDO.carrera.corta);
    expect(techoDe("carrera", 3900)).toBe(TECHO_MEDIDO.carrera.larga);
    expect(techoDe("ciclismo", 10200)).toBe(TECHO_MEDIDO.ciclismo.larga);
    expect(techoDe("natacion", 3000)).toBe(TECHO_MEDIDO.natacion.corta);
  });
});

describe("progresarPorTendencia", () => {
  const base = { pasos: 1, descarga: false } as const;

  it("MESETA: lo dejó igual la semana pasada → se copia igual", () => {
    const r = progresarPorTendencia({ ...base, serie: ["90'Z1", "90'Z1"], disciplina: "ciclismo", duracionS: 5400 });
    expect(r).toEqual({ texto: "90'Z1", cambia: false, motivo: "meseta", duracionS: 5400, distanciaM: null });
  });

  it("RACHA: +5’ dos semanas seguidas → otros +5’ (dentro de su techo de corta, +20 %)", () => {
    const r = progresarPorTendencia({ ...base, serie: ["30'Z1", "35'Z1", "40'Z1"], disciplina: "carrera", duracionS: 2400, distanciaM: 8738 });
    expect(r).toMatchObject({ texto: "45'Z1", cambia: true, motivo: "racha", duracionS: 2700 });
    expect(r!.distanciaM).toBe(9830);
  });

  it("RACHA en natación: +2 reps en las tres series (3000 → 3500 m, +16,7 %: cabe en su techo del +17 %)", () => {
    const t = (n: number) => `4x150/10" pa AL Z1 2x ${n}x75/10" 25Z1-25PN ESP-25Z1 ${n}x25/10" PROG 1-4 -------- 2x ${n}x25/30" SUB OND 200z1 respc3/c5`;
    const r = progresarPorTendencia({ ...base, serie: [t(4), t(6), t(8)], disciplina: "natacion", distanciaM: 3000 });
    expect(r).toMatchObject({ texto: t(10), motivo: "racha", distanciaM: 3500 });
  });

  it("el techo recorta en su grano y, si no cabe, en el minuto entero", () => {
    // 60→65→70’ en carrera larga (techo +10 %): 75’ es +7 %, cabe.
    expect(progresarPorTendencia({ ...base, serie: ["60'Z1", "65'Z1", "70'Z1"], disciplina: "carrera" })!.texto).toBe("75'Z1");
    // 40→60→80’ (+20’) en carrera larga: 100’ no cabe; en 5’ el mayor que cabe es 85’ (+6 %)… y 88’ en el minuto ya no: gana el grano.
    expect(progresarPorTendencia({ ...base, serie: ["40'Z1", "60'Z1", "80'Z1"], disciplina: "carrera", parametros: { maxRatioDeEmparejar: 3 } })!.texto).toBe("85'Z1");
  });

  // El rodillo de los casos 10 y 12 del banco (Adarraga, oct-2026).
  it("TENDENCIA (caso 12): `4x17' faciles.` → `4x20'` → `4x22'` ⇒ `4x24'` (+2', el paso menor)", () => {
    const r = progresarPorTendencia({ ...base, serie: ["4x17' faciles.", "4x20' faciles.", "4x22' faciles."], disciplina: "ciclismo", duracionS: 6000 });
    // Lo que dura: los 8’ que añade lo escrito, sobre su hueco (ronda 4, el juez ciego del C26: 6000 + 480, no ×1,09).
    expect(r).toMatchObject({ texto: "4x24' faciles.", cambia: true, motivo: "racha", duracionS: 6480 });
  });

  it("una sola subida (caso 10: `4x15'` → `4x17'`) sigue siendo un salto suelto: no decide", () => {
    expect(progresarPorTendencia({ ...base, serie: ["4x15' faciles.", "4x17' faciles."], disciplina: "ciclismo", duracionS: 4800 })).toBeNull();
  });

  it("la tendencia se acota por su techo y su grano, y no se aplica en descarga", () => {
    // 60→70→75’ en carrera larga (techo +10 %): el menor es +5’ → 80’ (+6,7 %).
    expect(progresarPorTendencia({ ...base, serie: ["60'Z1", "70'Z1", "75'Z1"], disciplina: "carrera" })!.texto).toBe("80'Z1");
    // 40→60→75’ (+20’, +15’): el menor, +15’, no cabe en 75’ (+20 % > +10 %); en su grano (5’), 80’.
    expect(progresarPorTendencia({ ...base, serie: ["40'Z1", "60'Z1", "75'Z1"], disciplina: "carrera", parametros: { maxRatioDeEmparejar: 3 } })!.texto).toBe("80'Z1");
    expect(progresarPorTendencia({ ...base, descarga: true, serie: ["4x17' faciles.", "4x20' faciles.", "4x22' faciles."], disciplina: "ciclismo" })).toBeNull();
  });

  it("varias semanas de carga: la racha se repite cada semana", () => {
    expect(progresarPorTendencia({ ...base, pasos: 2, serie: ["150'Z1", "165'Z1", "180'Z1"], disciplina: "ciclismo" })!.texto).toBe("210'Z1");
  });

  it("no decide: un salto suelto, sin semana anterior, otra forma, descarga, cero pasos, una racha que baja", () => {
    expect(progresarPorTendencia({ ...base, serie: ["30'Z1", "40'Z1"], disciplina: "carrera" })).toBeNull();
    expect(progresarPorTendencia({ ...base, serie: ["40'Z1"], disciplina: "carrera" })).toBeNull();
    expect(progresarPorTendencia({ ...base, serie: ["8x1'Z5/1'Z1", "4x1'Z5/1'Z1/1'Z6/1'Z1"], disciplina: "carrera" })).toBeNull();
    expect(progresarPorTendencia({ ...base, descarga: true, serie: ["90'Z1", "90'Z1"], disciplina: "ciclismo" })).toBeNull();
    expect(progresarPorTendencia({ ...base, pasos: 0, serie: ["90'Z1", "90'Z1"], disciplina: "ciclismo" })).toBeNull();
    expect(progresarPorTendencia({ ...base, serie: ["50'Z1", "45'Z1", "40'Z1"], disciplina: "carrera" })).toBeNull();
  });
});

describe("progresarPorTendencia — bloque nuevo: al PUNTO MEDIO entre su base y su impacto (7-nov-2026)", () => {
  const bloqueNuevo = (serie: readonly string[]) => ({ pasos: 0, descarga: false, serie, bloqueNuevo: { base: serie[0]!, impacto: serie[serie.length - 1]! } });

  // Los textos del caso 11 del banco (base 28-sep, IMPACTO 12-oct). Quien llama solo pide el punto medio tras una descarga (`bloqueAnteriorDe`).
  it("textos del caso 11: el rodillo `4x15'` (base) → `4x17'` → `4x20'` (impacto) ⇒ `4x17'` (17,5’ en su grano, el empate hacia la base)", () => {
    const r = progresarPorTendencia({ ...bloqueNuevo(["4x15' faciles.", "4x17' faciles.", "4x20' faciles."]), disciplina: "ciclismo", duracionS: 5520 });
    expect(r).toMatchObject({ texto: "4x17' faciles.", cambia: true, motivo: "punto_medio", duracionS: 5520 - 4 * 180 });
  });

  it("textos del caso 11: el largo de bici 120’ → 135’ → 160’ ⇒ 140’; el nado 6 → 6 → 8 repeticiones ⇒ 7", () => {
    expect(progresarPorTendencia({ ...bloqueNuevo(["120'Z1", "135'Z1", "160'Z1"]), disciplina: "ciclismo", duracionS: 9600 })).toMatchObject({ texto: "140'Z1", duracionS: 8400 });
    const nado = (n: number) => `3x100/10" 75Z1-25DESC ${n}x100/10" AL N1BZO ${n}x50/10" PROG 1-3 (Z1-Z2) ${n}x100/10" br pa tubo (25 REM-25Z1) ${n}x50/10" PROG 1-3 (Z1-Z2)`;
    expect(progresarPorTendencia({ ...bloqueNuevo([nado(6), nado(6), nado(8)]), disciplina: "natacion", distanciaM: 2700 })).toMatchObject({ texto: nado(7), motivo: "punto_medio" });
  });

  it("la fracción es su parámetro; siempre entre su base y su impacto", () => {
    const serie = ["120'Z1", "135'Z1", "160'Z1"];
    expect(progresarPorTendencia({ ...bloqueNuevo(serie), disciplina: "ciclismo", parametros: { fraccionDelBloqueNuevo: 0.25 } })!.texto).toBe("130'Z1");
    expect(progresarPorTendencia({ ...bloqueNuevo(serie), disciplina: "ciclismo", parametros: { fraccionDelBloqueNuevo: 0 } })!.texto).toBe("120'Z1");
    expect(progresarPorTendencia({ ...bloqueNuevo(serie), disciplina: "ciclismo", parametros: { fraccionDelBloqueNuevo: 1 } })).toBeNull();
    // Lo que bajó en el bloque (10 → 8 repeticiones; caso 30 del banco: su impacto mide menos que su base) vuelve
    // hacia la base en la misma fracción: 9.
    expect(progresarPorTendencia({ ...bloqueNuevo(["16'Z1 10x1'Z5/1'Z1", "16'Z1 8x1'Z5/1'Z1"]), disciplina: "carrera" })!.texto).toBe("16'Z1 9x1'Z5/1'Z1");
    // 47’ → 40’: 43,5’ en su minuto, el empate hacia la base (44’).
    expect(progresarPorTendencia({ ...bloqueNuevo(["47'Z1", "40'Z1"]), disciplina: "carrera" })!.texto).toBe("44'Z1");
  });

  it("como hoy (no decide) sin su base, con otra forma, o si su impacto no subió sobre la base", () => {
    expect(progresarPorTendencia({ pasos: 0, descarga: false, serie: ["30'Z1", "35'Z1"], disciplina: "carrera" })).toBeNull();
    expect(progresarPorTendencia({ ...bloqueNuevo(["90'Z1", "90'Z1", "90'Z1"]), disciplina: "ciclismo" })).toBeNull();
    expect(
      progresarPorTendencia({ pasos: 0, descarga: false, serie: ["16'Z1 4x1'Z5/1'Z1/1'Z6/1'Z1 10'Z1"], disciplina: "carrera", bloqueNuevo: { base: "16'Z1 8x1'Z5/1'Z1 10'Z1", impacto: "16'Z1 4x1'Z5/1'Z1/1'Z6/1'Z1 10'Z1" } }),
    ).toBeNull();
    // En el mismo bloque (pasos > 0) no aplica: decide su racha.
    expect(progresarPorTendencia({ ...bloqueNuevo(["120'Z1", "135'Z1", "150'Z1"]), pasos: 1, disciplina: "ciclismo" })!.motivo).toBe("racha");
  });

  it("desde la DESCARGA (la N es la descarga): al punto medio de su base y su impacto, sobre el texto de la descarga", () => {
    const r = progresarPorTendencia({ pasos: 0, descarga: false, serie: ["120'Z1", "135'Z1", "160'Z1", "105'Z1"], disciplina: "ciclismo", bloqueNuevo: { base: "120'Z1", impacto: "160'Z1" } });
    expect(r).toMatchObject({ texto: "140'Z1", cambia: true, motivo: "punto_medio" });
  });
});

describe("caeEnSuTecho — el techo se mide sobre la sesión FINAL contra la de origen (2-nov-2026)", () => {
  it("nado (+17 %): 2X 1400 → 3X es +50 %, no cabe; una repetición más de la serie corta sí", () => {
    const n = `2X 1400Z1 4x200/15" Z2`;
    expect(caeEnSuTecho(n, `3X 1400Z1 4x200/15" Z2`, "natacion")).toBe(false);
    expect(caeEnSuTecho(n, `2X 1400Z1 5x200/15" Z2`, "natacion")).toBe(true);
  });
  it("carrera corta (+20 %): 25’ → 35’ no cabe; 25’ → 30’ sí; en dos semanas de carga, compuesto", () => {
    const n = "25' cotinuos despues de cada bloque de fuerza";
    expect(caeEnSuTecho(n, n.replace("25'", "35'"), "carrera")).toBe(false);
    expect(caeEnSuTecho(n, n.replace("25'", "30'"), "carrera")).toBe(true);
    expect(caeEnSuTecho(n, n.replace("25'", "35'"), "carrera", 2)).toBe(true);
  });
  it("lo que el lector no mide en el origen no tiene contra qué medirse; si mide el origen y no la propuesta, no cabe", () => {
    expect(caeEnSuTecho("MUY suave", "60'Z1", "carrera")).toBe(true);
    expect(caeEnSuTecho("40'Z1", "MUY suave", "carrera")).toBe(false);
  });
});

describe("caeEnSuTecho — la sesión que el lector no mide entera se acota por SU PROPIA razón (4-nov-2026)", () => {
  // Caso 2 del banco (carrera del lunes, 62’ en TP): 3x es +50 % y cabía «porque no había contra qué medir».
  const PISTA = `2x(8x200Z6 r=30"Z1)R=5’Z1`;
  // Caso 3 del banco (carrera del miércoles, metros y minutos mezclados).
  const MEZCLA = `20'Z1 4x40" progresivos -------- 2x 1000/1' Z6 800/1' Z6 600/1' Z6 5' Z1 6x30"Z8 / 30"andando. -------- 5'Z1`;

  it("el lector no la mide entera (metros sin ritmo), pero la lee por partes", () => {
    expect(medidaDelTexto(PISTA, "carrera")).toBeNull();
    // Su trabajo son metros; sus descansos (r= y R=) cuentan para lo que dura, no para lo que carga.
    expect(medidaPorPartes(PISTA, "carrera")).toEqual({ s: 0, m: 3200, descanso: 2 * (8 * 30 + 300) });
    expect(medidaDelTexto(MEZCLA, "carrera")).toBeNull();
    expect(medidaPorPartes(MEZCLA, "carrera")?.m).toBe(4800);
  });

  it("2x → 3x es ×1,5: no cabe; 2x(9x200) en un hueco de 62’ sí (ronda 4: +400 m al ritmo más lento, +6,5 % de la sesión)", () => {
    expect(caeEnSuTecho(PISTA, PISTA.replace("2x(", "3x("), "carrera", 1, TECHO_MEDIDO, 3708)).toBe(false);
    expect(caeEnSuTecho(PISTA, PISTA.replace("8x200", "9x200"), "carrera", 1, TECHO_MEDIDO, 3708)).toBe(true);
    // En una sesión que es casi solo eso (30’), +400 m al ritmo más lento pasa su techo: por su propia razón (+12,5 %, corta +20 %) sí cabe.
    expect(caeEnSuTecho(PISTA, PISTA.replace("2x(", "4x("), "carrera", 1, TECHO_MEDIDO, 3708)).toBe(false);
    // En una corta (+20 %), una repetición sí.
    expect(caeEnSuTecho(PISTA, PISTA.replace("8x200", "9x200"), "carrera", 1, TECHO_MEDIDO, 3000)).toBe(true);
    // Sin su duración, el techo más estricto de su deporte (+10 %).
    expect(caeEnSuTecho(PISTA, PISTA.replace("8x200", "9x200"), "carrera")).toBe(false);
  });

  it("en la mezcla, 3x de los metros no cabe; una repetición de 30\" Z8 dentro, sí", () => {
    expect(caeEnSuTecho(MEZCLA, MEZCLA.replace("2x 1000", "3x 1000"), "carrera", 1, TECHO_MEDIDO, 3850)).toBe(false);
    expect(caeEnSuTecho(MEZCLA, MEZCLA.replace(`6x30"Z8`, `7x30"Z8`), "carrera", 1, TECHO_MEDIDO, 3850)).toBe(true);
  });

  it("la razón por partes es la cota de cualquier ritmo; una parte que aparece no tiene cota", () => {
    expect(razonPorPartes({ s: 100, m: 1000 }, { s: 150, m: 1100 })).toBe(1.5);
    expect(razonPorPartes({ s: 100, m: 0 }, { s: 100, m: 200 })).toBe(Number.POSITIVE_INFINITY);
  });

  it("a cero pasos de su base (bloque nuevo) no crece: cabe lo «igual» (±5 %)", () => {
    expect(caeEnSuTecho("40'Z1", "45'Z1", "carrera", 0)).toBe(false);
    expect(caeEnSuTecho("40'Z1", "42'Z1", "carrera", 0)).toBe(true);
    expect(caeEnSuTecho("40'Z1", "45'Z1", "carrera", 1)).toBe(true);
  });
});

describe("subeLasVueltasDeMas — las vueltas de un bloque entero, solo si su propia razón cabe (4-nov-2026)", () => {
  // Caso 12 del banco: la serie Z5/Z6/Z7 de 3 a 4 vueltas (+33 %) cabía en el techo de la sesión entera (+11 %).
  const SERIE = `16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`;
  it("3→4 vueltas es +33 %: pasa el techo de carrera corta (+20 %) aunque la sesión entera suba solo +11 %", () => {
    const cuatro = SERIE.replace("3x1'Z5", "4x1'Z5");
    expect(caeEnSuTecho(SERIE, cuatro, "carrera", 1, TECHO_MEDIDO, 3000)).toBe(true);
    expect(subeLasVueltasDeMas(SERIE, cuatro, "carrera", 3000)).toBe(true);
  });
  it("5→6 vueltas (+20 %) sí cabe en una carrera corta; lo que no son vueltas no cuenta", () => {
    expect(subeLasVueltasDeMas(`5x(2'Z4/1'Z1)`, `6x(2'Z4/1'Z1)`, "carrera", 1800)).toBe(false);
    expect(subeLasVueltasDeMas(`8x1'Z5/1'Z1`, `9x1'Z5/1'Z1`, "carrera", 1800)).toBe(false);
  });
  it("la racha que sube vueltas de más no decide: deciden las reglas", () => {
    // 5→6 vueltas es +20 % (techo de nado +17 %), aunque la sesión entera suba solo +6 %.
    const serie = ["1500Z1 3x(4x50Z5) 1000Z1", "1500Z1 4x(4x50Z5) 1000Z1", "1500Z1 5x(4x50Z5) 1000Z1"];
    expect(caeEnSuTecho(serie[2]!, "1500Z1 6x(4x50Z5) 1000Z1", "natacion")).toBe(true);
    expect(progresarPorTendencia({ pasos: 1, descarga: false, serie, disciplina: "natacion" })).toBeNull();
    // Con vueltas que caben (de 8 a 9, +12,5 %), su racha decide.
    const larga = ["1500Z1 6x(4x50Z5) 1000Z1", "1500Z1 7x(4x50Z5) 1000Z1", "1500Z1 8x(4x50Z5) 1000Z1"];
    expect(progresarPorTendencia({ pasos: 1, descarga: false, serie: larga, disciplina: "natacion" })?.texto).toBe("1500Z1 9x(4x50Z5) 1000Z1");
  });
});

describe("ronda 3b: el descanso no carga (4-nov-2026)", () => {
  it("poner un descanso (`8x400Z5` → `8x400Z5 r=1'`) no es crecer sin cota; poner trabajo nuevo, sí", () => {
    expect(caeEnSuTecho("8x400Z5", "8x400Z5 r=1'", "carrera", 1, TECHO_MEDIDO, 2400)).toBe(true);
    expect(razonPorPartes({ s: 0, m: 3200 }, { s: 0, m: 3200 })).toBe(1);
    expect(caeEnSuTecho("8x400Z5", "8x400Z5 10'Z1", "carrera", 1, TECHO_MEDIDO, 2400)).toBe(false);
  });
});
