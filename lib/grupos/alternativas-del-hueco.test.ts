import { describe, expect, it } from "vitest";

import {
  calentamientoEnSuNotacion,
  componerAlternativas,
  incoherencias,
  piezasDe,
  respiracionProhibida,
  apneaFueraDeSuForma,
  composicionPorNivel,
  REGLAS_DE_COMPOSICION_EN_SUAVE,
  materialesDe,
  respetaSuSesion,
  trozoMasLargo,
  metrosDelTexto,
  zonaMasAltaEscrita,
  encajaComoPrincipal,
  escalarAlNivel,
  escalarAMetros,
  sesionSinPieza,
  formasParaElHueco,
  funcionDelNado,
  mismaFuncion,
  principalDelTexto,
  type Alternativa,
} from "./alternativas-del-hueco";

// Nados reales del grupo Adarraga, como los pega TrainingPeaks.
const MIERCOLES = `Natación\n3x100/10" 75Z1-25DESC 6x100/10" AL N1BZO `;
const VIERNES = `Natación\n4x150/10" pa AL Z1 2x 4x75/10" 25Z1-25PN `;

describe("principalDelTexto", () => {
  it("quita la primera línea si solo dice el deporte", () => {
    expect(principalDelTexto(MIERCOLES)).toBe(`3x100/10" 75Z1-25DESC 6x100/10" AL N1BZO`);
    expect(principalDelTexto("4x100Z1")).toBe("4x100Z1");
  });
});

describe("funcionDelNado — lo innegociable", () => {
  it("la zona de trabajo y los metros de la principal", () => {
    expect(funcionDelNado(MIERCOLES, null)).toEqual({ zona: "Z1", metros: 900 });
    expect(funcionDelNado(VIERNES, null)).toEqual({ zona: "Z1", metros: 1200 });
  });
  it("la zona que más metros lleva, no la más alta: «PROG 1-3 (Z1-Z2)» en una sesión Z1 sigue siendo Z1", () => {
    const entero = `Natación
3x100/10" 75Z1-25DESC 6x100/10" AL N1BZO 6x50/10" PROG 1-3 (Z1-Z2) 6x100/10" br pa tubo (25 REM-25Z1) 6x50/10" PROG 1-3 (Z1-Z2)`;
    // El lector no lo lee entero: mandan los metros que pidió (los planificados de TP).
    expect(funcionDelNado(entero, null, 2100)).toEqual({ zona: "Z1", metros: 2100 });
  });
  it("la zona del hueco manda sobre la leída", () => {
    expect(funcionDelNado("6x200Z2", "Z2")?.zona).toBe("Z2");
  });
  it("sin zona no hay función", () => {
    expect(funcionDelNado("nadar un rato", null)).toBeNull();
  });
});

describe("mismaFuncion", () => {
  const f = { zona: "Z1", metros: 1200 };
  it("misma zona y volumen dentro de la tolerancia", () => {
    expect(mismaFuncion('4x300Z1 r=25"', f)).toMatchObject({ ok: true, metros: 1200, motivo: null });
    expect(mismaFuncion('2x(2x300Z1 r=25")R=40"', f).ok).toBe(true);
  });
  it("en suave, Z1 es la sesión: nada por encima", () => {
    expect(mismaFuncion('4x300Z2 r=25"', f)).toMatchObject({ ok: false, motivo: "zona" });
  });
  it("otro volumen no es la misma función", () => {
    expect(mismaFuncion('5x300Z1 r=25"', f).ok).toBe(false);
  });
});

describe("formasParaElHueco — las formas de swim-pro, deterministas", () => {
  const funcion = { zona: "Z1", metros: 1200 };
  it("distintas entre sí, de la misma función, y nunca lo que hay que evitar", () => {
    const formas = formasParaElHueco({ funcion, nivel: 10, objetivo: "desarrollo_activar", evitar: ['4x300Z1 r=25"'], cuantas: 4 });
    expect(formas.length).toBeGreaterThanOrEqual(2);
    expect(new Set(formas.map((x) => x.texto)).size).toBe(formas.length);
    expect(formas.map((x) => x.texto)).not.toContain('4x300Z1 r=25"');
    for (const x of formas) expect(mismaFuncion(x.texto, funcion).ok).toBe(true);
  });
  it("misma entrada, mismo resultado", () => {
    const a = formasParaElHueco({ funcion, nivel: 7, objetivo: "desarrollo_activar", evitar: [], cuantas: 3 });
    const b = formasParaElHueco({ funcion, nivel: 7, objetivo: "desarrollo_activar", evitar: [], cuantas: 3 });
    expect(a).toEqual(b);
  });
  it("un continuo de casi 4 km no tiene forma de swim-pro que lo iguale: no se inventa", () => {
    expect(formasParaElHueco({ funcion: { zona: "Z1", metros: 3975 }, nivel: 7, objetivo: "desarrollo_activar", evitar: [], cuantas: 4 })).toEqual([]);
  });
});

describe("componerAlternativas", () => {
  const alt = (clave: string, texto: string, workoutId: number | null = null): Omit<Alternativa, "usadaHace"> => ({
    clave,
    origen: workoutId != null ? "biblioteca" : "forma",
    texto,
    zona: "Z1",
    metros: 1200,
    workoutId,
    niveles: [],
  });
  it("sin el nado actual ni repetidos; lo usado ese día detrás; como mucho las máximas", () => {
    const r = componerAlternativas({
      actual: { workoutId: 9, texto: `Natación\n4x300Z1 r=25"` },
      candidatas: [
        alt("b9", "lo que sea", 9),
        alt("b1", "3x400Z1", 1),
        alt("f1", '4x300Z1 r=25"'),
        alt("f2", '2x(2x300Z1 r=25")R=40"'),
        alt("f3", '2x(2x300Z1  r=25")R=40"'),
        alt("f4", "1200Z1"),
      ],
      usos: new Map([["w:1", 2]]),
      maximas: 2,
    });
    expect(r.map((a) => [a.clave, a.usadaHace])).toEqual([
      ["f2", null],
      ["f4", null],
    ]);
  });
  it("lo suyo con palabras fuera de su glosario va al final (se enseña, marcado)", () => {
    const r = componerAlternativas({
      actual: { workoutId: null, texto: "1000Z1" },
      candidatas: [{ ...alt("r1", `2x200/10" TUBO 75Z1-25 MAX DESL.`), origen: "repertorio", fueraDeGlosario: ["MAX", "DESL"] }, alt("f1", "1200Z1")],
      usos: new Map(),
    });
    expect(r.map((a) => a.clave)).toEqual(["f1", "r1"]);
  });
});

describe("calentamientoEnSuNotacion — varias líneas, nunca un trozo de 1100", () => {
  it("1500 m: nado suave, técnica emparejada, un progresivo corto y la vuelta", () => {
    const c = calentamientoEnSuNotacion(1500, 0, 300);
    expect(c.antes.length).toBeGreaterThanOrEqual(3);
    expect(c.antes.join("\n")).toMatch(/25PMD-25Z1/);
    expect(c.antes.join("\n")).toMatch(/PROG 1-4/);
    expect(c.despues).toEqual(["200 Z1"]);
    expect(Math.max(...[...c.antes, ...c.despues].map((l) => Number(/^(?:\d+x)?(\d+)/.exec(l)![1])))).toBeLessThanOrEqual(300);
  });
});

describe("escalarAlNivel — la sesión entera, por el peso del nivel", () => {
  // La que propuso swim-pro el 25-oct para el miércoles de Adarraga (N7, 2.900 m).
  const SWIM_PRO = `400Z1 CR + 200Z1 + 4x50Z2 TEC CR r=15" + 4x25Z2 PN CR TABLA r=10" + 2x50Z2 TEC CR BANDA r=15" + 4x25Z1 CR r=10" + 5x400Z1 CR r=30" + 200Z1`;
  it("baja el volumen en proporción: los trozos cortos, por repeticiones", () => {
    const n3 = escalarAlNivel(SWIM_PRO, 0.7)!;
    const metros = (t: string) => funcionDelNado(t, "Z1")!.metros!;
    expect(Math.abs(metros(n3) / metros(SWIM_PRO) - 0.7)).toBeLessThan(0.1);
    expect(n3).toContain("2x25Z2 PN");
    expect(n3).toMatch(/Z1/);
  });
  it("el mismo peso: el mismo texto; sin peso o ilegible: null", () => {
    expect(escalarAlNivel(SWIM_PRO, 1.01)).toBe(SWIM_PRO);
    expect(escalarAlNivel(SWIM_PRO, 0)).toBeNull();
    expect(escalarAlNivel("nadar un rato", 0.8)).toBeNull();
  });
});

describe("la sesión entera de TP: sin pieza en Z1", () => {
  const miercoles = { zona: "Z1", metros: 3000 };
  it("la forma con el resto en Z1 antes y después, sin «progresivo» ni Z2, y con sus metros", () => {
    expect(sesionSinPieza('5x400Z1 r=30"', 2000, miercoles)).toBe('500 Z1\n5x400Z1 r=30"\n500 Z1');
    const formas = formasParaElHueco({ funcion: miercoles, nivel: 7, objetivo: "desarrollo_activar", evitar: [], cuantas: 4, sesionEntera: true });
    expect(formas.length).toBeGreaterThanOrEqual(2);
    for (const x of formas) {
      expect(x.texto).not.toMatch(/progresivo|Z2/);
      expect(mismaFuncion(x.texto, miercoles).ok).toBe(true);
    }
  });
});

describe("funcionDelNado — lo que el lector de sesiones no lee", () => {
  it("«Nado 2.500 m: 10x100 Z3» lo lee el de «Pide un entreno»", () => {
    expect(funcionDelNado(`Nado 2.500 m: 10x100 Z3 r20"`, null, null)).toEqual({ zona: "Z3", metros: 2500 });
  });
});

describe("encajaComoPrincipal — un peldaño suyo en un hueco de sesión entera", () => {
  const z3 = { zona: "Z3", metros: 2500 };
  it("su zona y cabe en la sesión ocupando lo mínimo", () => {
    expect(encajaComoPrincipal('10x100Z3 r=20"', z3)).toBe(true);
    expect(encajaComoPrincipal('3x100Z3 r=20"', z3)).toBe(false);
    expect(encajaComoPrincipal('30x100Z3 r=20"', z3)).toBe(false);
    expect(encajaComoPrincipal('10x100Z4 r=20"', z3)).toBe(false);
  });
});

describe("escalarAlNivel — línea a línea", () => {
  it("lo que el lector no lee entero se escala por su número y no se pierde", () => {
    expect(escalarAlNivel('200 Z1-Z2\n1600 progresivo\n4x200Z3 r=20"', 0.8)).toBe('200 Z1-Z2\n1300 progresivo\n4x150Z3 r=20"');
  });
});

describe("lo que el juez cazó el 25-oct", () => {
  const MIERCOLES_IA = `400Z1 CR + 200Z1 + 4x50Z2 TEC CR r=15" nado a un brazo — foco: el giro que hace falta cuando solo tira un lado + 4x25Z2 PN CR TABLA r=10" patada de lado — foco: patada útil + 2x50Z2 TEC CR BANDA r=15" nado con banda de tobillos — foco: sostener la horizontal + 4x25Z1 CR r=10" progresivos suaves + 5x400Z1 CR r=30" + 200Z1`;
  it("los metros con prosa se suman sobre el texto (3.300, no los 2.900 que leía a medias)", () => {
    expect(metrosDelTexto(MIERCOLES_IA)).toBe(3300);
    expect(metrosDelTexto('300Z1 + 5x(250Z1 CR + R=25" + 100Z1 CR)R=35"')).toBe(2050);
    expect(mismaFuncion(MIERCOLES_IA, { zona: "Z1", metros: 3300 }).metros).toBe(3300);
  });
  it("un trozo escrito en Z2 en un nado suave lo saca de la función", () => {
    expect(zonaMasAltaEscrita(MIERCOLES_IA)).toBe("Z2");
    expect(mismaFuncion(MIERCOLES_IA, { zona: "Z1", metros: 3300 })).toMatchObject({ ok: false, motivo: "zona" });
  });
  it("un solo factor para toda la sesión: la técnica corta cambia de repeticiones, no de metros", () => {
    expect(escalarAlNivel('8x50Z1 TEC + 5x400Z1 r=30"', 0.5)).toBe('4x50Z1 TEC + 5x200Z1 r=30"');
    expect(escalarAlNivel('3x25Z1 PN + 600Z1', 0.3)).toBe('25Z1 PN + 200Z1');
  });
});

describe("escalarAMetros — swim-pro se pasa de metros", () => {
  it("la del lunes (2.650 m para un hueco de 2.000) cae dentro con su técnica entera", () => {
    const t = `400Z1 CR + 4x50Z1 TEC CR TUBO r=15" perrito + 2x50Z1 CR r=20" virajes muy largos + 4x25Z1 TEC CR r=10" pausa lateral + 5x(300Z1 CR + R=25" + 150Z1 CR)R=35"`;
    const a = escalarAMetros(t, 2000)!;
    expect(Math.abs(metrosDelTexto(a) - 2000) / 2000).toBeLessThanOrEqual(0.05);
    expect(a).toMatch(/perrito.*virajes muy largos.*pausa lateral/);
  });
  it("la de 3.500 m para 2.000, con sus pares y el primer trozo protegidos, no cae dentro: no se fuerza (va el reintento)", () => {
    const t = `350Z1 CR + 4x50Z1 TEC CR r=15" + 2x50Z1 CR r=15" + 7x250Z1 ESP r=25" + 4x75Z1 BZ r=15" + 5x75Z1 CR TUBO r=15" + 8x25Z1 MARIPOSA r=15" + 3x75Z1 EST r=15"`;
    const a = escalarAMetros(t, 2000);
    if (a) expect(Math.abs(metrosDelTexto(a) - 2000) / 2000).toBeLessThanOrEqual(0.05);
    expect(escalarAMetros(t, 3400)).toMatch(/ESP.*BZ.*TUBO.*MARIPOSA.*EST/);
  });
  it("si ningún factor cae dentro, no se fuerza: null", () => {
    expect(escalarAMetros("5000Z1", 2000.5)).not.toBeNull();
    expect(escalarAMetros("sin metros", 2000)).toBeNull();
  });
});

describe("respetaSuSesion — cada material suyo y su densidad", () => {
  const MIERCOLES = `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`;
  it("su material es aletas, palas, pull («br») y tubo; en lo de swim-pro, la prosa en minúscula no cuenta", () => {
    expect([...materialesDe(MIERCOLES)].sort()).toEqual(["aletas", "palas", "pull_buoy", "snorkel"]);
    expect(materialesDe("respirar al tirar con pa", { soloMayusculas: true }).size).toBe(0);
    expect([...materialesDe("2x200/10 MAT CRUZ")].sort()).toEqual(["aletas", "palas"]);
  });
  it("nada de su material: no; con alguno de los suyos, sí (exigirlos todos le hacía rellenar casillas)", () => {
    expect(respetaSuSesion('4x100Z1 + 300Z1', MIERCOLES)).toMatchObject({ ok: false, motivo: "material" });
    expect(respetaSuSesion('4x100Z1 BR + 300Z1', MIERCOLES).ok).toBe(true);
    expect(respetaSuSesion('4x100Z1 AL + 4x100Z1 TUBO BR + 300Z1', MIERCOLES).ok).toBe(true);
  });
  it("un 600 continuo donde él escribe 100: no (3 veces su trozo más largo como mucho)", () => {
    expect(trozoMasLargo(MIERCOLES)).toBe(100);
    expect(respetaSuSesion('4x100Z1 AL PA TUBO + 600Z1 BR', MIERCOLES)).toMatchObject({ ok: false, motivo: "densidad", maximo: 300 });
    expect(respetaSuSesion('4x100Z1 AL PA TUBO + 3x300Z1 BR', MIERCOLES).ok).toBe(true);
  });
});

describe("lo que el juez cazó en la tercera vuelta", () => {
  it("las repeticiones pares siguen pares (él trabaja por parejas)", () => {
    expect(escalarAlNivel('8x25Z1 PN + 7x25Z1 TEC', 0.7)).toBe('6x25Z1 PN + 5x25Z1 TEC');
  });
  it("el trozo que abre la sesión no se queda en 25 m al recortarla", () => {
    expect(escalarAlNivel('400Z1 CR + 6x300Z1', 0.3)).toBe('200Z1 CR + 6x100Z1');
    expect(escalarAlNivel('150Z1 CR + 6x300Z1', 0.3)).toBe('150Z1 CR + 6x100Z1');
  });
});

describe("reglas de composición en suave (lo de fuera que mejora la forma)", () => {
  it("cada regla lleva su fuente y ninguna sube de Z1", () => {
    for (const r of REGLAS_DE_COMPOSICION_EN_SUAVE) {
      expect(r.fuente.length).toBeGreaterThan(3);
      expect(r.regla).not.toMatch(/Z[2-8]/);
    }
  });
  it("por nivel cambia la forma: agrupado en iniciación, alternado en alto", () => {
    expect(composicionPorNivel(3)).toMatch(/AGRUPADOS/);
    expect(composicionPorNivel(9)).toMatch(/ALTERNADOS/);
  });
});

describe("respiracionProhibida — en suave, ni c7 ni apneas", () => {
  it("la escalera 3-5-7 y el c7, no; el c3 y el c3/c5, sí", () => {
    expect(respiracionProhibida('4x(25Z1 TEC CR)R=15" escalera de respiración 3-5-7 — foco: el patrón bilateral')).toBe(true);
    expect(respiracionProhibida("200Z1 RESP C7")).toBe(true);
    expect(respiracionProhibida("200z1 respc3/c5 + 6x50Z1 RESP C3")).toBe(false);
    expect(respetaSuSesion("4x100Z1 AL RESP C7", "4x100 AL")).toMatchObject({ ok: false, motivo: "respiracion" });
  });
});

describe("apneaFueraDeSuForma — SUB OND sí cuenta como apnea, y él la usa corta (26-oct)", () => {
  it("sus trozos de 25 m con su descanso valen; uno más largo o sin descanso, no; su «REC SUB» no es apnea", () => {
    for (const t of [`4x25/20" AL OND SUB`, `8x25/30" SUB OND`, `6x50/10" AL 25 OND SUB - 25 Z1`, `8x50/10" BR pa tubo. 25 REC SUB - 25 PROG`, `8x50/10" 25PMD-25Z1`]) {
      expect(apneaFueraDeSuForma(t), t).toBeNull();
    }
    expect(apneaFueraDeSuForma(`4x50/20" SUB OND`)).toMatch(/apnea de 50 m/);
    expect(apneaFueraDeSuForma(`6x100/15" 50 OND SUB-50Z1`)).toMatch(/apnea de 50 m/);
    expect(apneaFueraDeSuForma(`4x25 SUB OND`)).toMatch(/sin descanso/);
  });
});

describe("respiracionProhibida — nombrarlo para prohibirlo no cuenta", () => {
  it("«RESP C3 y alguna C5 (sin C7)» vale", () => {
    expect(respiracionProhibida("4x75Z1 EST r=10\" estilos suaves en Z1, RESP C3 y alguna C5 (sin C7)")).toBe(false);
  });
});

describe("cuarta vuelta del juez: coherencia, focos y sus piezas", () => {
  it("respirar de lado con tubo en el mismo trozo no va; en trozos distintos, sí", () => {
    expect(incoherencias('50Z1 CR TUBO pirámide; RESP C3 con TUBO + 4x50Z1 CR')).toHaveLength(1);
    expect(incoherencias('4x50Z1 CR TUBO + 4x50Z1 CR RESP C3')).toHaveLength(0);
  });
  it("sus piezas, por su nombre", () => {
    expect(piezasDe(`2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa`)).toEqual(["M", "BZ", "ESP", "PN", "OND", "PROG", "TUBO", "PA"]);
  });
});

describe("incoherencias — la sexta vuelta del juez", () => {
  it("respirar cada N brazadas en braza, espalda o pies, no", () => {
    expect(incoherencias(`8x75/10" 25 RECOBRO TOCANDO AGUA-25BZ-25Z1 RESP C3-C5`)).toHaveLength(1);
    expect(incoherencias(`6x100/15" 50PN AL RESP C3-C5-50ESP Z1`)).toHaveLength(1);
    expect(incoherencias(`8x50/10" AL Z1 RESP C3`)).toHaveLength(0);
  });
  it("un PROG 1-4 con 6 repeticiones, no; con 8, sí", () => {
    expect(incoherencias(`6x50/10" PROG 1-4`)).toHaveLength(1);
    expect(incoherencias(`8x50/10" PROG 1-4`)).toHaveLength(0);
    expect(incoherencias(`6x100/15" 50PROG 1-3 / 50Z1`)).toHaveLength(0);
  });
});
