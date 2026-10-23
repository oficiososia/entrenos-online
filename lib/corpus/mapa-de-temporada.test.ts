/**
 * El lector del mapa de temporada sobre una temporada SINTÉTICA que reproduce
 * la forma medida el 22-oct-2026 en el grupo real (docs/specs/mapa-de-temporada/
 * propuesta.md §2): notación suya, ningún nombre, atletas «A», «B», «C».
 *
 *   · A y C comparten un bloque específico (semanas 0-1). A afina (2), corre el
 *     domingo de la semana 2 tras una víspera, y estrena el bloque nuevo en la 4.
 *   · B empieza el bloque nuevo con A en la 4 (el plan del grupo) y recorta la
 *     carrera las semanas 5-6 (lo que él explicó como lesión, D8).
 *   · C sigue su bloque con el nado Z4 en subida y lo cierra con menos trozos
 *     más largos (12x200), afina (5), corre el sábado y entra al del grupo (6).
 */
import { describe, expect, it } from "vitest";

import {
  PARAMETROS_MAPA_DE_TEMPORADA,
  disciplinaDeTp,
  esqueletoDe,
  leerMapaDeTemporada,
  loLeidoParaElMapa,
  parecido,
  percentil,
  zonaMasAlta,
  zonaPorTiempo,
  type LecturaDeTemporada,
  type SesionParaElMapa,
} from "@/lib/corpus/mapa-de-temporada";
import { shiftIso } from "@/lib/periodization/utils";

const L0 = "2030-09-02"; // lunes
const dia = (semana: number, d: number) => shiftIso(L0, 7 * semana + d - 1);
const lunes = (semana: number) => dia(semana, 1);

let n = 0;
function s(atleta: string, semana: number, d: number, tipo: string, descripcion: string, h: number | null, m: number | null = null, titulo = ""): SesionParaElMapa {
  n++;
  return {
    id: `${atleta}-${semana}-${d}-${tipo}-${n}`,
    atleta,
    workout_day: dia(semana, d),
    tipo,
    titulo,
    descripcion,
    duracion_planificada_h: h,
    distancia_planificada_m: m,
  };
}

const GYM_A = ["3 x 8 (20) ~65% 1RM. R:1m30", "Trabajo acumulado: Cargada Press de banca Sentadillas Press de Hombro Dorsal remo"] as const;
const GYM_C = ["3 x 8 (20) ~65% 1RM. R:20\"/3m00", "Trabajo en circuito: Cargada Press de banca Pasos profundos Press de Hombro Dominadas"] as const;

/** El bloque específico de las semanas 0-1, igual para A y C. */
function bloqueViejo(atleta: string, semana: number): SesionParaElMapa[] {
  return [
    s(atleta, semana, 2, "Bike", "", 1.5),
    s(atleta, semana, 2, "Swim", `3x300/20" 100Z1 100. 25DESC-25Z1 4x50/10" prog 1-4 4x 2x50/30" Z6 200Z5/40" 50/10" Z1`, 0.86, 3550),
    s(atleta, semana, 3, "Run", `4x30"PROG 2x4'Z5+1'Z1 2x2'Z5+1'Z1`, 0.8),
    s(atleta, semana, 3, "Swim", "10x300 variados en Z1", 0.69, 3000),
    s(atleta, semana, 4, "Bike", "3x5' en progresion en circuito", 1.35),
    s(atleta, semana, 4, "Swim", `6x100/10" 3Z1-1EST 6x100/10" AL 1- RESP C3/C5 1- PN 4 POS. 2x100/20" PROG 2x800 LOCOMOTOR Z1-Z2 200Z1`, 0.74, 3200),
    s(atleta, semana, 5, "Run", "30' suaves 6x40\" progresivos 5' suaves", 0.78),
    s(atleta, semana, 5, "Swim", `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 2x 4x100/15"Z4 4x50/30"Z6 100 Z1 ------ 200Z1`, 0.7, 2700),
    s(atleta, semana, 6, "Bike", "", 2.0),
  ];
}

const NADO_L = [
  `2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa`,
  `2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa`,
  `2X 8x75/15" 1-Z1 1-M/BZ/ESP 400/20" TUBO pa 8x25/10" 1-PN OND 1-PN PROG 400/20" TUBO pa`,
  `2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 600/20" TUBO pa`,
];
const NADO_X = [
  `3x100/10" 75Z1-25DESC 6x100/10" AL N1BZO 6x50/10" PROG 1-3 (Z1-Z2) 6x100/10" br pa tubo (25 REM-25Z1) 6x50/10" PROG 1-3 (Z1-Z2)`,
  `3x100/10" 75Z1-25DESC 6x100/10" AL N1BZO 6x50/10" PROG 1-3 (Z1-Z2) 6x100/10" br pa tubo (25 REM-25Z1) 6x50/10" PROG 1-3 (Z1-Z2)`,
  `3x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`,
  `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`,
];
const NADO_J = [
  `12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x200/10 MAT CRUZ 12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 2x200/10 MAT CRUZ`,
  `12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x200/10 MAT CRUZ 12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 2x200/10 MAT CRUZ`,
  `12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x200/10 MAT CRUZ 12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 8x50/10" PROG 1-3 2x200/10 MAT CRUZ`,
  `12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x300/10 MAT CRUZ 12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 8x50/10" PROG 1-3 2x300/10 MAT CRUZ`,
];
const NADO_V = [4, 4, 6, 8].map((k) => `4x150/10" pa AL Z1 2x ${k}x75/10" 25Z1-25PN ESP-25Z1 ${k}x25/10" PROG 1-4 -------- 2x ${k}x25/30" SUB OND 200z1 respc3/c5`);
const METROS = { L: [2000, 2000, 2400, 2800], X: [2100, 2100, 2700, 3000], J: [2000, 2000, 2400, 2800], V: [2000, 2000, 2500, 3000] };
const SERIES_X = [
  `16'Z1 4x40" PROG 8x1'Z5/1'Z1 10'Z1`,
  `16'Z1 4x40" PROG 10x1'Z5/1'Z1 10'Z1`,
  `16'Z1 4x40" PROG 4x1'Z5/1'Z1/1'Z6/1'Z1 10'Z1`,
  `16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`,
];
const H_SERIES_X = [0.83, 0.9, 0.82, 0.83];
const BICI_J = [15, 17, 20, 22];
const H_BICI_J = [1.2, 1.33, 1.53, 1.67];
const LARGA_S = [2.0, 2.25, 2.67, 2.83];

/** El bloque nuevo (semanas 4-7). `recorta` = las semanas del bloque (0-3) en que no hace la carrera de calidad. */
function bloqueNuevo(atleta: string, recorta: number[] = []): SesionParaElMapa[] {
  const out: SesionParaElMapa[] = [];
  for (let k = 0; k < 4; k++) {
    const w = 4 + k;
    const corta = recorta.includes(k);
    out.push(s(atleta, w, 1, "Run", "", k === 3 ? 0.67 : k === 2 ? 0.58 : 0.5));
    out.push(s(atleta, w, 1, "Swim", NADO_L[k]!, 0.55 + 0.08 * k, METROS.L[k]));
    if (k >= 1) out.push(s(atleta, w, 1, "Strength", GYM_A[1], 0.75, null, GYM_A[0]));
    out.push(s(atleta, w, 2, "Bike", "", 1.5));
    out.push(s(atleta, w, 3, "Swim", NADO_X[k]!, 0.52 + 0.08 * k, METROS.X[k]));
    out.push(corta ? s(atleta, w, 3, "Run", "", 0.5 + 0.11 * k) : s(atleta, w, 3, "Run", SERIES_X[k]!, H_SERIES_X[k]!));
    out.push(s(atleta, w, 4, "Swim", NADO_J[k]!, 0.5 + 0.06 * k, METROS.J[k]));
    out.push(s(atleta, w, 4, "Bike", `4x${BICI_J[k]}' faciles.`, H_BICI_J[k]!));
    out.push(s(atleta, w, 5, "Swim", NADO_V[k]!, 0.51 + 0.09 * k, METROS.V[k]));
    out.push(k === 0 ? s(atleta, w, 5, "Run", "20'Z1 3x4'Z4/2' 10'Z1", 0.8) : s(atleta, w, 5, "Run", "", k === 2 ? 0.58 : 0.5));
    if (k >= 1) out.push(s(atleta, w, 5, "Strength", GYM_C[1], 0.75, null, GYM_C[0]));
    out.push(s(atleta, w, 6, "Bike", "", LARGA_S[k]!));
    if (!corta) {
      if (k === 1) out.push(s(atleta, w, 7, "Run", "20'Z1 4x4'Z4/2' 10'Z1", 0.9));
      if (k >= 2) out.push(s(atleta, w, 7, "Run", "", k === 2 ? 1.0 : 1.08));
    }
  }
  return out;
}

function atletaA(): SesionParaElMapa[] {
  return [
    ...bloqueViejo("A", 0),
    ...bloqueViejo("A", 1),
    // Afinamiento y víspera (sábado), y nada hasta el lunes de la semana 4.
    s("A", 2, 2, "Bike", "", 1.5),
    s("A", 2, 3, "Run", `4x30"PROG 2x4'Z5+1'Z1 2x2'Z5+1'Z1`, 0.8),
    s("A", 2, 4, "Swim", "9x300 variado", 0.6, 2700),
    s("A", 2, 5, "Run", "", 0.5),
    s("A", 2, 6, "Swim", "open water", 0.21, 1000),
    s("A", 2, 6, "Bike", "", 0.83),
    ...bloqueNuevo("A"),
  ];
}

function atletaC(): SesionParaElMapa[] {
  const out = [...bloqueViejo("C", 0), ...bloqueViejo("C", 1)];
  // Su bloque sigue: el nado Z4 del viernes sube (25 → 30x100) y se consolida en 12x200.
  const z4 = [
    [`10x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 25x100/15"Z4 ------ 200Z1`, 3700, 0.99],
    [`8x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 30x100/15"Z4 ------ 200Z1`, 4000, 1.06],
    [`8x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 12x200/20"Z4 ------ 200Z1`, 3400, 0.87],
  ] as const;
  z4.forEach(([texto, m, h], i) => {
    const w = 2 + i;
    out.push(
      s("C", w, 2, "Bike", "", 2.0),
      s("C", w, 2, "Swim", "10x300 variados en Z1", 0.69, 3000),
      s("C", w, 3, "Run", `${[3, 6, 5][i]}x${[6, 4, 4][i]}'Z4/2' suaves`, 1.1),
      s("C", w, 4, "Bike", "", 2.5),
      s("C", w, 5, "Swim", texto, h, m),
      s("C", w, 6, "Bike", "", 3.0),
      s("C", w, 7, "Run", "", 1.2),
    );
  });
  // Afinamiento: jueves corto, víspera el viernes («0W»), sábado y domingo vacíos.
  out.push(
    s("C", 5, 2, "Bike", "", 1.0),
    s("C", 5, 3, "Run", "4x3'Z3/2' suaves", 0.73),
    s("C", 5, 4, "Swim", `6x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 5x200/20"Z4 ------ 200Z1`, 0.47, 1800),
    s("C", 5, 5, "Swim", "0W", 0.17, 700),
    s("C", 5, 5, "Run", "", 0.3),
  );
  // Entra al bloque del grupo el lunes de la semana 6, y no hay más.
  out.push(
    s("C", 6, 1, "Run", "", 0.67),
    s("C", 6, 1, "Swim", NADO_L[2]!, 0.72, 2400),
    s("C", 6, 1, "Strength", GYM_A[1], 0.75, null, GYM_A[0]),
  );
  return out;
}

const VENTANA = [...atletaA(), ...bloqueNuevo("B", [1, 2]), ...atletaC()];

/**
 * Su corpus de «años anteriores»: esqueletos variados de los tres deportes, que
 * es de donde sale el percentil (D2). Sin él, con ~10 esqueletos por deporte,
 * el percentil de la ventana es inestable (medido el 22-oct).
 */
function referenciaAnterior(): SesionParaElMapa[] {
  const palabras = ["suaves", "progresivos", "cuestas", "fartlek", "umbral", "tempo", "rodaje", "cambios", "tecnica", "pies", "braza", "espalda", "palas", "aletas", "series", "piramide", "subiendo", "bajando", "descanso", "llano"];
  const out: SesionParaElMapa[] = [];
  for (let i = 0; i < 60; i++) {
    const w = palabras[i % palabras.length]!;
    const v = palabras[(i * 7 + 3) % palabras.length]!;
    const u = palabras[(i * 11 + 5) % palabras.length]!;
    const forma = [
      `${i + 2}x${i + 1}' ${w} ${v}`,
      `${i}' ${w} ${i + 3}x${i}" ${u} ${i}' ${v}`,
      `${w} ${i}x(${i}x${i + 1}0 ${v}) ${u}`,
      `${i}x${i}00/${i}" ${w} Z${(i % 6) + 1} ${v} ${u} ${i}00Z1`,
    ][i % 4]!;
    for (const tipo of ["Run", "Bike", "Swim"]) out.push({ ...s("R", -60 + (i % 50), 1 + (i % 7), tipo, forma, 1, tipo === "Swim" ? 2000 : null) });
  }
  out.push(s("R", -40, 1, "Strength", "Trabajo acumulado: Sentadillas Press", 0.75, null, "4 x 6 (12) ~75% 1RM. R:2m"));
  out.push(s("R", -30, 1, "Strength", "Trabajo en circuito: Zancadas Dominadas", 0.75, null, "3 x 12 (24) ~55% 1RM. R:1m"));
  out.push(s("R", -20, 1, "Strength", "Movilidad y core", 0.5, null, "Core"));
  return out;
}

const REFERENCIA = [...referenciaAnterior(), ...VENTANA];

const lectura: LecturaDeTemporada = leerMapaDeTemporada({
  sesiones: VENTANA,
  referencia: REFERENCIA,
  lesiones: [{ atleta: "B", id: "lesion-b", desde: lunes(5), hasta: null }],
});

const sesion = (id: string) => lectura.sesiones.find((x) => x.id === id)!;
const familiaDeTexto = (atleta: string, texto: string) => {
  const id = VENTANA.find((x) => x.atleta === atleta && x.descripcion === texto)!.id;
  return lectura.familias.find((f) => f.sesiones.includes(id))!;
};
const bloquesDe = (a: string) => lectura.bloques.filter((b) => b.atleta === a);

describe("el esqueleto y el parecido", () => {
  it("los números no cuentan; las palabras y la notación, sí", () => {
    expect(esqueletoDe(`8x2’Z4 /1’`)).toBe(esqueletoDe(`10x3'Z4 /2'`));
    expect(esqueletoDe("12,5 X- 37,5 Z1")).toBe("# x- # z#");
    expect(parecido(esqueletoDe("4x15' faciles."), esqueletoDe("4x22' faciles."))).toBe(1);
    expect(parecido(esqueletoDe("4x15' faciles."), esqueletoDe("16'Z1 4x40\" PROG 8x1'Z5/1'Z1 10'Z1"))).toBeLessThan(0.4);
  });

  it("la zona más alta escrita, sin confundir letras de otras palabras", () => {
    expect(zonaMasAlta(`3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1`)).toBe("Z7");
    expect(zonaMasAlta("6x100 AL N1BZO 200z1")).toBe("Z1");
    expect(zonaMasAlta("3x5' PZ6")).toBe("Z6");
    expect(zonaMasAlta("4x15' faciles.")).toBeNull();
  });

  it("la disciplina sale de la cadena de siempre: Strength es gimnasio y lo demás no entra", () => {
    expect(disciplinaDeTp("Swim")).toBe("natacion");
    expect(disciplinaDeTp("Strength")).toBe("gimnasio");
    expect(disciplinaDeTp("Brick")).toBeNull();
    expect(disciplinaDeTp("Day Off")).toBeNull();
  });

  it("la zona por tiempo: la de calidad con más segundos, nunca la más alta escrita", () => {
    expect(zonaPorTiempo([{ zona: "Z1", segundos: 1800 }, { zona: "Z5", segundos: 360 }, { zona: "Z7", segundos: 30 }])).toBe("Z5");
    expect(zonaPorTiempo([{ zona: "Z1", segundos: 1800 }, { zona: "Z2", segundos: 600 }])).toBe("Z1");
    expect(zonaPorTiempo([])).toBeNull();
    const x = sesion(VENTANA.find((v) => v.atleta === "A" && v.descripcion === SERIES_X[3])!.id);
    expect(x.zonaMasAlta).toBe("Z7");
    expect(x.zona).not.toBe("Z7");
    expect(x.segundosPorZona.reduce((n, z) => n + z.segundos, 0)).toBeCloseTo(0.83 * 3600, 0);
  });

  it("percentil con interpolación", () => {
    expect(percentil([0, 1], 50)).toBe(0.5);
    expect(percentil([0.1, 0.2, 0.3, 0.4, 0.5], 99)).toBeCloseTo(0.496);
    expect(percentil([], 99)).toBeNaN();
  });
});

describe("las familias (D1, D2)", () => {
  it("la repetición literal se colapsa ANTES del percentil: el umbral no sale 1,00 aunque casi todo se repita", () => {
    const distintos = new Set(lectura.sesiones.map((x) => `${x.disciplina}|${x.esqueleto}`)).size;
    expect(lectura.sesiones.length).toBeGreaterThan(3 * distintos);
    for (const u of lectura.umbrales) {
      expect(u.percentil).toBe(PARAMETROS_MAPA_DE_TEMPORADA.percentilDeFamilia);
      expect(u.valor).toBeLessThan(1);
    }
  });

  it("el umbral sale de la referencia (su corpus), no de la ventana", () => {
    expect(lectura.umbrales.find((u) => u.disciplina === "carrera")!.fuente).toBe("referencia");
    const solo = leerMapaDeTemporada({ sesiones: VENTANA });
    expect(solo.umbrales.find((u) => u.disciplina === "carrera")!.esqueletosDeReferencia).toBeLessThan(
      lectura.umbrales.find((u) => u.disciplina === "carrera")!.esqueletosDeReferencia,
    );
  });

  it("los cuatro nados de técnica son cuatro familias, cada una con sus variantes", () => {
    const ids = [NADO_L[0]!, NADO_X[0]!, NADO_J[0]!, NADO_V[0]!].map((t) => familiaDeTexto("A", t).id);
    expect(new Set(ids).size).toBe(4);
    expect(familiaDeTexto("A", NADO_L[0]!).sesiones).toContain(VENTANA.find((x) => x.descripcion === NADO_L[3])!.id);
    expect(familiaDeTexto("A", NADO_V[0]!).esqueletos).toBe(1); // solo cambian números
  });

  it("las series de carrera del bloque nuevo son UNA familia aunque cambien de zona", () => {
    const f = familiaDeTexto("A", SERIES_X[0]!);
    for (const t of SERIES_X) expect(f.sesiones).toContain(VENTANA.find((x) => x.atleta === "A" && x.descripcion === t)!.id);
    expect(f.sesiones).not.toContain(VENTANA.find((x) => x.descripcion === "20'Z1 3x4'Z4/2' 10'Z1")!.id);
  });

  it("sin texto en bici o carrera: el rodaje por duración (D3), en Z1", () => {
    const rodaje = lectura.sesiones.filter((x) => x.sinTexto && x.disciplina === "ciclismo");
    expect(new Set(rodaje.map((x) => x.familia)).size).toBe(1);
    expect(rodaje.every((x) => x.zona === "Z1")).toBe(true);
  });

  it("las familias del bloque nuevo no tienen precedente en su corpus anterior", () => {
    expect(familiaDeTexto("A", NADO_J[0]!).precedente!.vuelve).toBe(false);
  });
});

describe("qué cambia entre repeticiones (la palanca)", () => {
  const cadena = (atleta: string, texto: string) => familiaDeTexto(atleta, texto).cadenas.find((c) => c.atleta === atleta)!.pasos;

  it("nado de técnica: idéntico dos semanas y luego sube el volumen (+20 % y +17 %)", () => {
    const pasos = cadena("A", NADO_L[0]!);
    expect(pasos.map((x) => x.palanca)).toEqual([null, "identica", "volumen_sube", "volumen_sube"]);
    expect(pasos[2]!.cambioDeVolumen).toBeCloseTo(0.2);
    expect(pasos.map((x) => x.volumen)).toEqual([2000, 2000, 2400, 2800]);
  });

  it("bici del jueves: 4x15' → 17' → 20' → 22', sube el volumen cada semana", () => {
    const pasos = cadena("A", "4x15' faciles.");
    expect(pasos.slice(1).every((x) => x.palanca === "volumen_sube")).toBe(true);
  });

  it("series de carrera: sube la ZONA a volumen casi constante", () => {
    const pasos = cadena("A", SERIES_X[0]!);
    expect(pasos.map((x) => x.zonaMasAlta)).toEqual(["Z5", "Z5", "Z6", "Z7"]);
    // Por TIEMPO sigue siendo Z5: 3′ de Z5, 3′ de Z6 y 1′30″ de Z7 no ponen Z7 (empate → la más baja).
    expect(pasos.map((x) => x.zona)).toEqual(["Z5", "Z5", "Z5", "Z5"]);
    expect(pasos.map((x) => x.palanca)).toEqual([null, "volumen_sube", "zona_sube", "zona_sube"]);
  });

  it("gimnasio: la misma dosis tres semanas", () => {
    const pasos = familiaDeTexto("A", GYM_A[1]).cadenas.find((c) => c.atleta === "A")!.pasos;
    expect(pasos.map((x) => x.palanca)).toEqual([null, "identica", "identica"]);
  });

  it("nado Z4 de C: sube y cierra con menos trozos más largos sin subir volumen", () => {
    const pasos = cadena("C", `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 25x100/15"Z4 ------ 200Z1`);
    const i = pasos.findIndex((x) => x.volumen === 3400);
    expect(pasos[i - 1]!.palanca).toBe("volumen_sube");
    expect(pasos[i]!.palanca).toBe("trozos_mas_largos");
  });
});

describe("la semana tipo y los bloques", () => {
  it("el tipo de sesión sale del deductor único: técnica, series, larga, suave y gym", () => {
    const a = lectura.sesiones.filter((x) => x.atleta === "A" && x.lunes === lunes(6));
    const tipo = (d: number, disc: string) => a.find((x) => x.diaDeLaSemana === d && x.disciplina === disc)!.tipo;
    expect(tipo(1, "natacion")).toBe("tecnica");
    expect(tipo(3, "carrera")).toBe("series");
    expect(tipo(6, "ciclismo")).toBe("larga");
    expect(tipo(4, "ciclismo")).toBe("suave");
    expect(tipo(7, "carrera")).toBe("larga");
    expect(tipo(1, "gimnasio")).toBe("gym");
  });

  it("dentro del bloque nuevo la firma no cae nunca por debajo de «semana distinta»", () => {
    for (const w of lectura.semanas.filter((x) => x.atleta === "A" && x.lunes > lunes(4)))
      expect(w.parecidoConLaAnterior!).toBeGreaterThanOrEqual(PARAMETROS_MAPA_DE_TEMPORADA.semanaDistinta);
  });

  it("A: bloque viejo y bloque nuevo, cortados por la carrera (procedencia: el motivo y las semanas)", () => {
    const b = bloquesDe("A");
    expect(b.map((x) => [x.desde, x.motivo])).toEqual([
      [lunes(0), "inicio_de_la_lectura"],
      [lunes(4), "carrera_probable"],
    ]);
    expect(b[1]!.semanas).toEqual([4, 5, 6, 7].map(lunes));
    expect(b[1]!.hasta).toBe(dia(7, 7));
  });

  it("C: su bloque llega a la semana 5 y el del grupo empieza en la 6 tras su carrera", () => {
    expect(bloquesDe("C").map((x) => [x.desde, x.motivo])).toEqual([
      [lunes(0), "inicio_de_la_lectura"],
      [lunes(6), "carrera_probable"],
    ]);
  });

  it("la mini semana del bloque nuevo de A, en la forma de la mini semana (D9: lo de la mitad de semanas entra)", () => {
    const mini = bloquesDe("A")[1]!.miniSemana.map((x) => `${x.dia}${x.disciplina.slice(0, 3)}:${x.tipo}${x.zonas.length ? "·" + x.zonas.join(",") : ""}`);
    expect(mini).toEqual([
      "1nat:tecnica·Z1",
      "1car:suave·Z1",
      "1gim:gym",
      "2cic:suave·Z1",
      "3nat:tecnica·Z1", // por tiempo: casi todo Z1; la más alta escrita sería Z2
      "3car:series·Z5",
      "4nat:tecnica·Z1",
      "4cic:suave",
      "5nat:tecnica·Z1",
      "5car:suave·Z1",
      "5gim:gym",
      "6cic:larga·Z1",
      "7car:larga·Z1",
    ]);
    const lunesDelBloque = bloquesDe("A")[1]!.miniSemana.filter((x) => x.dia === 1);
    expect(lunesDelBloque.map((x) => x.orden)).toEqual([0, 1, 2]);
    expect(bloquesDe("A")[1]!.miniSemana.find((x) => x.dia === 1 && x.disciplina === "gimnasio")!.semanas).toHaveLength(3);
    // Lo que no llega a la mitad de las semanas queda fuera, con su id.
    expect(bloquesDe("A")[1]!.fueraDeLaSemanaTipo).toEqual(
      expect.arrayContaining([VENTANA.find((x) => x.atleta === "A" && x.descripcion === "20'Z1 3x4'Z4/2' 10'Z1")!.id]),
    );
  });
});

describe("las carreras probables (D5: se enseñan, él pone nombre y fecha)", () => {
  it("A: afinamiento, víspera el sábado y ocho días en blanco → el domingo", () => {
    const c = lectura.carrerasProbables.filter((x) => x.atleta === "A");
    expect(c.map((x) => x.fecha)).toEqual([dia(2, 7)]);
    expect(c[0]!.senales).toEqual(["afinamiento", "vispera", "silencio"]);
  });

  it("C: víspera el viernes y fin de semana en blanco → el sábado, sin silencio largo", () => {
    const c = lectura.carrerasProbables.filter((x) => x.atleta === "C");
    expect(c.map((x) => [x.fecha, x.senales])).toEqual([[dia(5, 6), ["afinamiento", "vispera"]]]);
  });

  it("una semana normal con el lunes libre no es una carrera", () => {
    expect(lectura.carrerasProbables.filter((x) => x.atleta === "B")).toEqual([]);
  });
});

describe("el grupo: lo común y el que se separa (D8: posible lesión, no excepción)", () => {
  it("A y B son el núcleo del bloque nuevo; C, fuera hasta que entra", () => {
    const g = (w: number) => lectura.grupo.find((x) => x.lunes === lunes(w))!;
    expect(g(4).nucleo).toEqual(["A", "B"]);
    expect(g(4).separaciones).toEqual([]);
    expect(g(6).fuera).toEqual(["C"]);
    expect(g(0).nucleo).toEqual(["A", "C"]);
    expect(g(5).separaciones.find((x) => x.atleta === "B")!.falta.length).toBeGreaterThan(0);
  });

  it("B recorta la carrera las semanas 5 y 6: posible restricción, casada con su lesión", () => {
    const r = lectura.posiblesRestricciones;
    expect(r.map((x) => [x.atleta, x.disciplina])).toEqual([["B", "carrera"]]);
    expect(r[0]!.semanas.map((x) => x.lunes)).toEqual([lunes(5), lunes(6)]);
    expect(r[0]!.semanas[0]!.seriesQueFaltan.length).toBeGreaterThan(0);
    expect(r[0]!.semanas[0]!.segundosDelAtleta / r[0]!.semanas[0]!.segundosDelNucleo).toBeLessThan(0.75);
    expect(r[0]!.explicadaPor).toBe("lesion-b");
  });

  it("sin lesión que lo cubra queda «a confirmar»", () => {
    const sin = leerMapaDeTemporada({ sesiones: VENTANA, referencia: REFERENCIA });
    expect(sin.posiblesRestricciones[0]!.explicadaPor).toBeNull();
  });
});

describe("las garantías", () => {
  it("toda sesión de la ventana está en una familia y nada viene de otra fuente", () => {
    expect(lectura.sesiones).toHaveLength(VENTANA.length);
    const enFamilias = new Set(lectura.familias.flatMap((f) => f.sesiones));
    for (const x of lectura.sesiones) expect(enFamilias.has(x.id)).toBe(true);
    expect(sesion(VENTANA[0]!.id).atleta).toBe("A");
  });

  it("lo que no es nado, bici, carrera ni fuerza no entra, y se dice", () => {
    const r = leerMapaDeTemporada({ sesiones: [...VENTANA, s("A", 4, 3, "Brick", "bici + carrera", 1)] });
    expect(r.sinDisciplina).toHaveLength(1);
  });

  it("es determinista: el orden de entrada no cambia la lectura", () => {
    const otra = leerMapaDeTemporada({
      sesiones: [...VENTANA].reverse(),
      referencia: [...REFERENCIA].reverse(),
      lesiones: [{ atleta: "B", id: "lesion-b", desde: lunes(5), hasta: null }],
    });
    expect(otra).toEqual(lectura);
  });
});

describe("lo que el mapa del grupo recibe (loLeidoParaElMapa)", () => {
  const leido = loLeidoParaElMapa(lectura);

  it("las horas de cada semana son las del que NO recorta (A), también las semanas en que B no recorta", () => {
    const nuevo = leido.semanas.filter((s) => s.lunes >= lunes(4));
    expect(nuevo.map((s) => [s.lunes, s.atleta])).toEqual([4, 5, 6, 7].map((w) => [lunes(w), "A"]));
    const w5 = lectura.semanas.find((w) => w.atleta === "A" && w.lunes === lunes(5))!;
    expect(nuevo[1]!.horas).toBeCloseTo(Object.values(w5.segundos).reduce((n, x) => n + x, 0) / 3600, 1);
    expect(nuevo[1]!.sesiones).toEqual(w5.sesiones);
  });

  it("lo puesto por zona sale del tiempo en zona de la referencia, y la calidad cita sus sesiones", () => {
    const miercoles = dia(7, 3);
    const zonas = leido.porZona[miercoles]!.carrera!;
    expect(Object.keys(zonas).sort()).toEqual(["Z1", "Z5", "Z6", "Z7"]);
    expect(zonas.Z7!.segundos).toBeLessThan(zonas.Z5!.segundos);
    const id = VENTANA.find((v) => v.atleta === "A" && v.descripcion === SERIES_X[3])!.id;
    expect(leido.calidad).toContainEqual({ sesion: id, dia: miercoles, disciplina: "carrera" });
  });
});
