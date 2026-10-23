import { describe, it, expect } from "vitest";
import {
  dentroDeLaFase,
  elegirSalto,
  esCeldaDeRotacion,
  peldanoDePartida,
  peldanoDelMotor,
  peldanoEnDescarga,
  siguientePeldano,
  PASO_DE_VOLUMEN,
  type PeldanoMedido,
} from "./siguiente-peldano";

/** Un peldaño suyo: id = 100 + su posición; volumen en segundos. */
const p = (vi: number, zoneAmount: number | null, hardness: number | null = null, source = "coach_imported"): PeldanoMedido => ({
  workoutId: 100 + vi,
  variationIndex: vi,
  source,
  zoneAmount,
  measureUnit: "s",
  hardness,
});

describe("siguientePeldano — semana de carga", () => {
  it("sube por VOLUMEN: el más cerca de +25 %, aunque salte uno de su orden", () => {
    // 8x150 → 10x150 → 12x150: +25 % y +20 %; del primero el más cerca de +25 % es el 2.º.
    const e = [p(1, 1200), p(2, 1500), p(3, 1800)];
    expect(siguientePeldano({ escalera: e, desde: 101 })).toEqual({ workoutId: 102, eje: "volumen", subida: 0.25 });
    // Sus peldaños de +12 %: salta uno para acercarse a +25 % (+26 %).
    const fino = [p(1, 1000), p(2, 1120), p(3, 1260), p(4, 1410)];
    expect(siguientePeldano({ escalera: fino, desde: 101 }).workoutId).toBe(103);
  });

  it("un paso de volumen no cambia de entreno por dureza: 3x9’ → 2x16’, no al 35’ continuo", () => {
    // Su bloque 563 (carrera Z4 progresión N6): 3x9’ 1620 · 3x10’ 1800 · 2x16’ 1920 · 25’ 1500 · 35’ 2100.
    const e = [p(6, 1620, 0.458), p(7, 1800, 0.464), p(8, 1920, 0.579), p(9, 1500, 1), p(10, 2100, 1)];
    expect(siguientePeldano({ escalera: e, desde: 106 }).workoutId).toBe(108);
    // Sin nada parecido, sí: volumen aunque la dureza salte.
    expect(siguientePeldano({ escalera: [p(1, 1620, 0.4), p(2, 2000, 1)], desde: 101 }).workoutId).toBe(102);
  });

  it("nunca pasa del techo (+50 %): si solo hay más, se queda", () => {
    const e = [p(1, 600), p(2, 1000)];
    expect(siguientePeldano({ escalera: e, desde: 101 })).toMatchObject({ workoutId: 101, eje: "ninguno" });
  });

  it("su escalera de DENSIDAD (mismo volumen) se recorre por dureza: de los de delante, el de menos dureza por encima", () => {
    const e = [p(1, 900, 0.1), p(2, 900, 0.4), p(3, 900, 0.2), p(4, 900, 0.3)];
    expect(siguientePeldano({ escalera: e, desde: 101 })).toMatchObject({ workoutId: 103, eje: "densidad" });
    expect(siguientePeldano({ escalera: e, desde: 103 })).toMatchObject({ workoutId: 104, eje: "densidad" });
    // Su orden da la dirección: el 2.º, más duro, queda detrás del 3.º.
    expect(siguientePeldano({ escalera: e, desde: 104 }).eje).toBe("ninguno");
  });

  it("su CONSOLIDACIÓN (menos volumen, más dureza) también se recorre, hasta −20 %", () => {
    // Su bloque 48 (carrera Z4 mantenimiento N6): 2x(6x2’) 1440 s · 11x2’ 1320 · 7x3’ 1260.
    const e = [p(1, 1440, 0.23), p(2, 1320, 0.264), p(3, 1260, 0.3), p(4, 1100, 0.9)];
    expect(siguientePeldano({ escalera: e, desde: 101 })).toMatchObject({ workoutId: 102, eje: "densidad" });
    expect(siguientePeldano({ escalera: e, desde: 102 }).workoutId).toBe(103);
    // −8 % más duro sí; −24 % ya no.
    expect(siguientePeldano({ escalera: [p(1, 1440, 0.2), p(2, 1100, 0.9)], desde: 101 }).eje).toBe("ninguno");
  });

  it("con la dureza saturada (todo a 1,0), dentro de la banda de volumen sigue su orden", () => {
    // Su bloque 21 (bici Z4 N10, subiendo puerto): 6x8’ 2880 · 4x12’ 2880 · 3x17’ 3060 · 2x25’ 3000.
    const e = [p(1, 2880, 1), p(2, 2880, 1), p(3, 3060, 1), p(4, 3000, 1)];
    // Del 1.º, el 3.º sube el volumen (+6 %): ese.
    expect(siguientePeldano({ escalera: e, desde: 101 })).toMatchObject({ workoutId: 103, eje: "volumen" });
    // Del 3.º, nada sube y la dureza no distingue: el siguiente en su orden (2x25’, −2 %).
    expect(siguientePeldano({ escalera: e, desde: 103 })).toMatchObject({ workoutId: 104, eje: "orden" });
  });

  it("nunca vuelve hacia atrás en su orden aunque detrás haya uno con más volumen", () => {
    const e = [p(1, 1440, 0.23), p(2, 1320, 0.264), p(3, 1320, 0.2)];
    expect(siguientePeldano({ escalera: e, desde: 102 }).eje).toBe("ninguno");
  });

  it("volumen antes que densidad, y entre los que suben prefiere no bajar la dureza", () => {
    const e = [p(1, 1000, 0.5), p(2, 1000, 0.6), p(3, 1250, 0.1), p(4, 1240, 0.5)];
    expect(siguientePeldano({ escalera: e, desde: 101 }).workoutId).toBe(104);
  });

  it("los de máquina no se recorren solos; un nivel con metros y segundos no se mezcla", () => {
    const e = [p(1, 1000), p(2, 1250, null, "machine_generated"), p(3, 1300)];
    expect(siguientePeldano({ escalera: e, desde: 101 }).workoutId).toBe(103);
    const mezcla = [p(1, 1000), { ...p(2, 1250), measureUnit: "m" }];
    expect(siguientePeldano({ escalera: mezcla, desde: 101 }).eje).toBe("ninguno");
  });

  it("sin volumen medido, el siguiente suyo en su orden", () => {
    const e = [p(1, null), p(2, null), p(3, null)];
    expect(siguientePeldano({ escalera: e, desde: 102 })).toMatchObject({ workoutId: 103, eje: "orden" });
    expect(siguientePeldano({ escalera: e, desde: 103 }).eje).toBe("ninguno");
  });

  it("rotación: el siguiente de su orden, dando la vuelta", () => {
    const e = [p(1, 900), p(2, 900), p(3, 900)];
    expect(siguientePeldano({ escalera: e, desde: 103, rotacion: true })).toMatchObject({ workoutId: 101, eje: "rotacion" });
  });

  it("los parámetros se cambian por llamada", () => {
    const e = [p(1, 1000), p(2, 1100), p(3, 1250)];
    expect(siguientePeldano({ escalera: e, desde: 101, paso: { objetivo: 0.1 } }).workoutId).toBe(102);
    expect(PASO_DE_VOLUMEN).toMatchObject({ objetivo: 0.25, igual: 0.05, consolidacion: 0.2, techo: 0.5, cuadra: 0.2 });
  });

  it("las colgadas (sin variation_index) nunca entran, aunque sean las que más suben", () => {
    const e = [p(1, 1000), { ...p(9, 1250), variationIndex: null }, p(2, 1300)];
    expect(siguientePeldano({ escalera: e, desde: 101 }).workoutId).toBe(102);
  });
});

describe("peldanoEnDescarga", () => {
  it("el suyo con menos volumen más cerca de la carga × el factor de su ciclo", () => {
    const e = [p(1, 600), p(2, 700), p(3, 850), p(4, 1000)];
    expect(peldanoEnDescarga({ escalera: e, desde: 104, factor: 0.7 })).toMatchObject({ workoutId: 102, eje: "volumen" });
    expect(peldanoEnDescarga({ escalera: e, desde: 104, factor: 0.85 }).workoutId).toBe(103);
  });

  it("en su escalera de densidad, un escalón de dureza por debajo", () => {
    const e = [p(1, 900, 0.1), p(2, 900, 0.3), p(3, 900, 0.5)];
    expect(peldanoEnDescarga({ escalera: e, desde: 103, factor: 0.7 })).toMatchObject({ workoutId: 102, eje: "densidad" });
  });

  it("sin nada por debajo, se queda; sin volumen medido, el anterior en su orden", () => {
    expect(peldanoEnDescarga({ escalera: [p(1, 600), p(2, 900)], desde: 101, factor: 0.7 }).eje).toBe("ninguno");
    expect(peldanoEnDescarga({ escalera: [p(1, null), p(2, null)], desde: 102, factor: 0.7 })).toMatchObject({ workoutId: 101, eje: "orden" });
  });
});

describe("peldanoDePartida y dentroDeLaFase — su respuesta 3", () => {
  const e = [p(1, 1000), p(2, 600), p(3, 800), p(4, 1200), p(5, 1400)];

  it("base empieza abajo; específico al 30 %; pico a media escalera (contado en SU orden)", () => {
    expect(peldanoDePartida({ escalera: e, fase: "base" })).toBe(101);
    expect(peldanoDePartida({ escalera: e, fase: "build" })).toBe(102);
    expect(peldanoDePartida({ escalera: e, fase: "peak" })).toBe(103);
    expect(peldanoDePartida({ escalera: e, fase: "build", partida: { build: 1 } })).toBe(105);
  });

  it("la fase mete el peldaño en su ventana: ni por debajo de su partida ni por encima de su techo", () => {
    // El techo de base (60 %) es el 3.º en su orden; la partida del pico, el 3.º.
    expect(dentroDeLaFase({ escalera: e, workoutId: 105, fase: "base" })).toBe(103);
    expect(dentroDeLaFase({ escalera: e, workoutId: 101, fase: "peak" })).toBe(103);
    expect(dentroDeLaFase({ escalera: e, workoutId: 104, fase: "build" })).toBe(104);
  });

  it("sin peldaños suyos, no hay partida", () => {
    expect(peldanoDePartida({ escalera: [p(1, 600, null, "machine_generated")], fase: "base" })).toBeNull();
  });
});

describe("peldanoDelMotor — sin reinicio entre bloques", () => {
  const e = [p(1, 600), p(2, 650), p(3, 800), p(4, 1000), p(5, 1250)];

  it("la primera vez, la partida de su fase; luego sube desde el cursor", () => {
    expect(peldanoDelMotor({ escalera: e, cursor: null, descarga: false, fase: "build", factorDescarga: 0.7 })).toEqual({
      workoutId: 102,
      cursor: 102,
      eje: "partida",
    });
    expect(peldanoDelMotor({ escalera: e, cursor: 102, descarga: false, fase: "build", factorDescarga: 0.7 })).toMatchObject({
      workoutId: 103,
      cursor: 103,
      eje: "volumen",
    });
  });

  it("al cambiar de bloque NO reinicia: sigue desde el cursor, y solo la ventana de la nueva fase lo acota", () => {
    // Cursor en el 4.º de un específico; un pico sigue al 5.º (dentro de su ventana).
    expect(peldanoDelMotor({ escalera: e, cursor: 104, descarga: false, fase: "peak", factorDescarga: 0.7 })?.workoutId).toBe(105);
    // Un bloque de base después lo baja a su techo (60 %), no a su partida.
    expect(peldanoDelMotor({ escalera: e, cursor: 104, descarga: false, fase: "base", factorDescarga: 0.7 })?.workoutId).toBe(103);
  });

  it("la descarga baja el volumen y deja el cursor donde estaba", () => {
    expect(peldanoDelMotor({ escalera: e, cursor: 104, descarga: true, fase: "build", factorDescarga: 0.7 })).toEqual({
      workoutId: 102,
      cursor: 104,
      eje: "descarga",
    });
  });

  it("la 2.ª sesión de la semana da un paso más (no repite entreno)", () => {
    expect(peldanoDelMotor({ escalera: e, cursor: 102, descarga: false, fase: "build", factorDescarga: 0.7, ocurrencia: 1 })).toMatchObject({
      workoutId: 104,
      cursor: 103,
    });
  });

  it("una COLGADA (sin variation_index) jamás se entrega, aunque sea la que más sube o la más fácil", () => {
    const colgada = { ...p(9, 300), variationIndex: null };
    const conColgada = [colgada, ...e, { ...p(8, 2000), variationIndex: null }];
    expect(peldanoDelMotor({ escalera: conColgada, cursor: null, descarga: false, fase: "base", factorDescarga: 0.7 })?.workoutId).toBe(101);
    expect(peldanoDelMotor({ escalera: conColgada, cursor: 105, descarga: false, fase: "peak", factorDescarga: 0.7 })?.workoutId).toBe(105);
    expect(peldanoDelMotor({ escalera: conColgada, cursor: 101, descarga: true, fase: "base", factorDescarga: 0.7 })?.workoutId).toBe(101);
  });

  it("sin peldaños suyos, null (manda la rotación de la coordenada)", () => {
    expect(peldanoDelMotor({ escalera: [p(1, 600, null, "unknown")], cursor: null, descarga: false, fase: "base", factorDescarga: 0.7 })).toBeNull();
  });
});

describe("elegirSalto — generar con la palanca de su deporte", () => {
  it("la primera en su orden que llega al 20 %; si ninguna, la mayor; nunca por encima del techo", () => {
    expect(elegirSalto([{ salto: 0.12, n: "minuto" }, { salto: 0.25, n: "dos" }, { salto: 0.33, n: "rep" }])?.n).toBe("dos");
    expect(elegirSalto([{ salto: 0.08, n: "a" }, { salto: 0.12, n: "b" }])?.n).toBe("b");
    expect(elegirSalto([{ salto: 0.6, n: "a" }])).toBeNull();
    expect(elegirSalto([{ salto: 0, n: "a" }])).toBeNull();
  });
});

describe("esCeldaDeRotacion", () => {
  const sem = (direccion: "rotacion" | "hacia_continuo", volumenZona: "constante" | "creciente", confianza: "alta" | "baja" = "alta") =>
    ({ v: 1, direccion, volumenZona, confianza, origen: "agente", flags: [], esqueleto: null, perilla: null, linealidad: null, nota: null }) as const;
  it("rotación a volumen clavado y fiable; con volumen creciente sube por volumen", () => {
    expect(esCeldaDeRotacion(sem("rotacion", "constante"))).toBe(true);
    expect(esCeldaDeRotacion(sem("rotacion", "creciente"))).toBe(false);
    expect(esCeldaDeRotacion(sem("rotacion", "constante", "baja"))).toBe(false);
    expect(esCeldaDeRotacion(sem("hacia_continuo", "constante"))).toBe(false);
    expect(esCeldaDeRotacion(null)).toBe(false);
  });
});
