import { describe, it, expect } from "vitest";
import {
  resolveWarmupCooldown,
  scaleWarmupAmountToMain,
  rescaleSwimNotation,
  rescaleDurationNotation,
  resolveScaledWarmupPiece,
  resolveScaledWarmupSegments,
  scalingConfigForDiscipline,
  SWIM_WARMUP_SCALING,
  BIKE_RUN_WARMUP_SCALING,
  type WarmupScalingConfig,
} from "./warmup-cooldown-resolver";

const WU = "wu-session-uuid";
const CD = "cd-session-uuid";
const WU_BLOCK = "wu-block-default-uuid";
const CD_BLOCK = "cd-block-default-uuid";
const OVERRIDE_WU = "override-wu-uuid";
const OVERRIDE_CD = "override-cd-uuid";

describe("resolveWarmupCooldown — precedence: override > block_default > none", () => {
  it("returns none when all inputs are null/undefined", () => {
    const res = resolveWarmupCooldown(null, null, null, null);
    expect(res.warmup_session_id).toBeNull();
    expect(res.cooldown_session_id).toBeNull();
    expect(res.warmup_source).toBe("none");
    expect(res.cooldown_source).toBe("none");
  });

  it("falls back to block default when no override", () => {
    const res = resolveWarmupCooldown(null, null, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(WU_BLOCK);
    expect(res.cooldown_session_id).toBe(CD_BLOCK);
    expect(res.warmup_source).toBe("block_default");
    expect(res.cooldown_source).toBe("block_default");
  });

  it("override wins over block default", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, OVERRIDE_CD, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.cooldown_session_id).toBe(OVERRIDE_CD);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_source).toBe("override");
  });

  it("override wins even when block default is null", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, OVERRIDE_CD, null, null);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.cooldown_session_id).toBe(OVERRIDE_CD);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_source).toBe("override");
  });

  it("can override warmup only, cooldown falls back to block default", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, null, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_session_id).toBe(CD_BLOCK);
    expect(res.cooldown_source).toBe("block_default");
  });

  it("can override cooldown only, warmup falls back to none", () => {
    const res = resolveWarmupCooldown(null, OVERRIDE_CD, null, null);
    expect(res.warmup_session_id).toBeNull();
    expect(res.warmup_source).toBe("none");
    expect(res.cooldown_session_id).toBe(OVERRIDE_CD);
    expect(res.cooldown_source).toBe("override");
  });

  it("treats undefined the same as null for override inputs", () => {
    const res = resolveWarmupCooldown(undefined, undefined, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(WU_BLOCK);
    expect(res.warmup_source).toBe("block_default");
  });

  it("treats undefined the same as null for block inputs", () => {
    const res = resolveWarmupCooldown(null, null, undefined, undefined);
    expect(res.warmup_session_id).toBeNull();
    expect(res.warmup_source).toBe("none");
  });

  it("block default only — no override, partial block defaults", () => {
    const res = resolveWarmupCooldown(null, null, WU, null);
    expect(res.warmup_session_id).toBe(WU);
    expect(res.warmup_source).toBe("block_default");
    expect(res.cooldown_session_id).toBeNull();
    expect(res.cooldown_source).toBe("none");
  });

  it("all IDs present — override always wins for both", () => {
    const res = resolveWarmupCooldown(WU, CD, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(WU);
    expect(res.cooldown_session_id).toBe(CD);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_source).toBe("override");
  });
});

/**
 * Familia real "Natación umbral · progresión" (nlxoxzvtykvjuzbwkubs, medida
 * 2026-08-10): pieza de calentamiento única de 850m cableada a los 10 niveles.
 * `target_volume_meters` de la tabla del encargo, verificado por SQL directo.
 */
const SWIM_MAIN_BY_LEVEL = { N1: 475, N4: 975, N7: 1550, N10: 1900 } as const;
const SWIM_PIECE_TEXT =
  '300Z1 · 4x50Z2 r=15" · 4x(25Z2+25Z3) r=10" · 3x(25Z3+25Z4) r=20"';
const SWIM_PIECE_TOTAL = 850;

describe("scaleWarmupAmountToMain — la tabla del encargo (familia Z4 progresión)", () => {
  it("N1: 850m deja de calentar un 179% del principal", () => {
    const res = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N1, SWIM_WARMUP_SCALING);
    expect(res.scaled).toBe(true);
    expect(res.amount).toBe(300); // suelo absoluto: 475*0.4=190 < 300
    expect(res.amount).not.toBe(850);
  });

  it("N4: ratio ~40% del principal, sin tocar suelo/techo", () => {
    const res = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N4, SWIM_WARMUP_SCALING);
    expect(res).toEqual({ amount: 390, scaled: true });
  });

  it("N7: ratio ~40% del principal", () => {
    const res = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N7, SWIM_WARMUP_SCALING);
    expect(res).toEqual({ amount: 620, scaled: true });
  });

  it("N10: no se queda sin calentamiento (760m, dentro de suelo/techo)", () => {
    const res = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N10, SWIM_WARMUP_SCALING);
    expect(res.scaled).toBe(true);
    expect(res.amount).toBe(760);
    expect(res.amount).toBeGreaterThan(0);
  });

  it("la proporción resultante ya no dispara entre niveles como con la pieza fija", () => {
    const ratios = Object.entries(SWIM_MAIN_BY_LEVEL).map(([, main]) => {
      const { amount } = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, main, SWIM_WARMUP_SCALING);
      return amount / main;
    });
    // Antes: 179%, 87%, 55%, 45% (rango de 134 puntos). Ahora, acotado por el suelo absoluto en N1
    // y el ratio objetivo en el resto: nunca por debajo del suelo en proporción tampoco.
    for (const r of ratios) {
      expect(r).toBeGreaterThanOrEqual(SWIM_WARMUP_SCALING.minRatio);
    }
  });
});

describe("scaleWarmupAmountToMain — clamp de dos capas (proporción, luego absoluto)", () => {
  it("no escala sin volumen de principal válido (null, undefined, 0, negativo)", () => {
    for (const main of [null, undefined, 0, -5]) {
      const res = scaleWarmupAmountToMain(850, main, SWIM_WARMUP_SCALING);
      expect(res).toEqual({ amount: 850, scaled: false });
    }
  });

  it("no escala si el original no tiene volumen (pieza vacía)", () => {
    const res = scaleWarmupAmountToMain(0, 1000, SWIM_WARMUP_SCALING);
    expect(res.scaled).toBe(false);
  });

  it("el techo absoluto gana incluso si el ratio objetivo pediría más", () => {
    const res = scaleWarmupAmountToMain(2000, 5000, SWIM_WARMUP_SCALING); // target = 2000
    expect(res.amount).toBe(SWIM_WARMUP_SCALING.maxAbsolute);
  });

  it("el suelo absoluto gana incluso si el ratio objetivo pediría menos", () => {
    const res = scaleWarmupAmountToMain(100, 50, SWIM_WARMUP_SCALING); // target = 20
    expect(res.amount).toBe(SWIM_WARMUP_SCALING.minAbsolute);
  });

  it("la banda de proporción [minRatio,maxRatio] acota el ratio ANTES del absoluto (red de seguridad de recalibración)", () => {
    const looseAbs: WarmupScalingConfig = {
      targetRatio: 0.9,
      minRatio: 0.25,
      maxRatio: 0.65,
      minAbsolute: 0,
      maxAbsolute: 10_000,
    };
    // target = 1000*0.9 = 900, pero maxRatio=0.65 lo baja a 650 antes del clamp absoluto (que no actúa: 0..10000).
    const res = scaleWarmupAmountToMain(9999, 1000, looseAbs);
    expect(res.amount).toBe(650);
  });
});

describe("scalingConfigForDiscipline", () => {
  it("natación usa metros y la config de natación", () => {
    const { config, measure } = scalingConfigForDiscipline("natacion");
    expect(measure).toBe("meters");
    expect(config).toBe(SWIM_WARMUP_SCALING);
  });

  it("ciclismo y carrera usan segundos y la config compartida", () => {
    for (const code of ["ciclismo", "carrera"] as const) {
      const { config, measure } = scalingConfigForDiscipline(code);
      expect(measure).toBe("seconds");
      expect(config).toBe(BIKE_RUN_WARMUP_SCALING);
    }
  });
});

describe("rescaleSwimNotation — coherencia texto/número sobre la pieza real de 850m", () => {
  it("N1: reescribe con fidelidad, preserva reps/zonas/descansos, encoge 'soltar'", () => {
    const target = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N1, SWIM_WARMUP_SCALING).amount;
    const res = rescaleSwimNotation(SWIM_PIECE_TEXT, SWIM_PIECE_TOTAL, target);
    expect(res.rewritten).toBe(true);
    expect(res.text).toBe('100Z1 · 4x25Z2 r=15" · 4x(25Z2+25Z3) r=10" · 3x(25Z3+25Z4) r=20"');
    expect(res.amount).toBe(550);
    // el texto SIEMPRE describe exactamente `amount` (coherencia por construcción)
    expect(sumSwimNotationText(res.text)).toBe(res.amount);
    // los tramos que tocan la zona del principal (Z3/Z4, "activación") sobreviven verbatim:
    // ya estaban en la unidad mínima (25m) y `roundToUnit` no los deja bajar más.
    expect(res.text).toContain('4x(25Z2+25Z3) r=10"');
    expect(res.text).toContain('3x(25Z3+25Z4) r=20"');
  });

  it("N4: reescribe con fidelidad", () => {
    const target = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N4, SWIM_WARMUP_SCALING).amount;
    const res = rescaleSwimNotation(SWIM_PIECE_TEXT, SWIM_PIECE_TOTAL, target);
    expect(res.rewritten).toBe(true);
    expect(res.text).toBe('150Z1 · 4x25Z2 r=15" · 4x(25Z2+25Z3) r=10" · 3x(25Z3+25Z4) r=20"');
    expect(res.amount).toBe(600);
  });

  it("N7: reescribe con fidelidad", () => {
    const target = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N7, SWIM_WARMUP_SCALING).amount;
    const res = rescaleSwimNotation(SWIM_PIECE_TEXT, SWIM_PIECE_TOTAL, target);
    expect(res.rewritten).toBe(true);
    expect(res.text).toBe('225Z1 · 4x25Z2 r=15" · 4x(25Z2+25Z3) r=10" · 3x(25Z3+25Z4) r=20"');
    expect(res.amount).toBe(675);
  });

  it("N10: reescribe con fidelidad, se queda MUY cerca del original (ya estaba casi calibrada para N10)", () => {
    const target = scaleWarmupAmountToMain(SWIM_PIECE_TOTAL, SWIM_MAIN_BY_LEVEL.N10, SWIM_WARMUP_SCALING).amount;
    const res = rescaleSwimNotation(SWIM_PIECE_TEXT, SWIM_PIECE_TOTAL, target);
    expect(res.rewritten).toBe(true);
    expect(res.text).toBe('275Z1 · 4x50Z2 r=15" · 4x(25Z2+25Z3) r=10" · 3x(25Z3+25Z4) r=20"');
    expect(res.amount).toBe(825);
  });

  it("una pieza de un solo tramo (la forma más común de las vueltas a la calma reales) también reescribe", () => {
    const res = rescaleSwimNotation("400Z1", 400, 200);
    expect(res).toEqual({ text: "200Z1", amount: 200, rewritten: true });
  });

  it("se rinde (sirve el original) ante notación libre que no encaja en la gramática — nunca falsea", () => {
    // Muestras reales de vueltas a la calma que NO siguen la gramática reconocida.
    for (const text of ["600 AL PA VML resp C3", '200/20" 75Z1-25ESP', "400. 50 RECP C3/5 - 50Z1"]) {
      const res = rescaleSwimNotation(text, 600, 300);
      expect(res).toEqual({ text, amount: 600, rewritten: false });
    }
  });

  it("se rinde si la suma de los tramos no cuadra con el total declarado (la confianza se rompe)", () => {
    const res = rescaleSwimNotation("300Z1 · 100Z2", 999, 300); // suma real = 400, no 999
    expect(res).toEqual({ text: "300Z1 · 100Z2", amount: 999, rewritten: false });
  });

  it("se rinde con total original o target no positivos", () => {
    expect(rescaleSwimNotation(SWIM_PIECE_TEXT, 0, 300).rewritten).toBe(false);
    expect(rescaleSwimNotation(SWIM_PIECE_TEXT, 850, 0).rewritten).toBe(false);
  });
});

/**
 * Rampa compartida bici/carrera (nlxoxzvtykvjuzbwkubs): 900s (15') cableada a
 * 340 bloques de ambas disciplinas, principales de 43 a 194 minutos.
 */
const BIKE_RUN_PIECE_TEXT = "10' Z1 · 3' Z2 · 2' Z3";
const BIKE_RUN_PIECE_TOTAL_S = 900;

describe("rescaleDurationNotation — coherencia texto/número sobre la rampa real de 900s", () => {
  it("rodaje corto (43min): la rampa de 15' encogía un tercio de la sesión, ahora ~9min", () => {
    const mainS = 2580;
    const target = scaleWarmupAmountToMain(BIKE_RUN_PIECE_TOTAL_S, mainS, BIKE_RUN_WARMUP_SCALING).amount;
    const res = rescaleDurationNotation(BIKE_RUN_PIECE_TEXT, BIKE_RUN_PIECE_TOTAL_S, target);
    expect(res.rewritten).toBe(true);
    expect(res.text).toBe("6' Z1 · 2' Z2 · 1' Z3");
    expect(res.amount).toBe(540);
    expect(res.amount).toBeLessThan(BIKE_RUN_PIECE_TOTAL_S);
  });

  it("tirada larga (194min): la rampa de 15' sub-calentaba (7.7%), ahora sube al techo absoluto (25')", () => {
    const mainS = 11640;
    const target = scaleWarmupAmountToMain(BIKE_RUN_PIECE_TOTAL_S, mainS, BIKE_RUN_WARMUP_SCALING).amount;
    const res = rescaleDurationNotation(BIKE_RUN_PIECE_TEXT, BIKE_RUN_PIECE_TOTAL_S, target);
    expect(res.rewritten).toBe(true);
    expect(res.text).toBe("17' Z1 · 5' Z2 · 3' Z3");
    expect(res.amount).toBe(1500); // techo absoluto BIKE_RUN_WARMUP_SCALING.maxAbsolute
    expect(res.amount).toBeGreaterThan(BIKE_RUN_PIECE_TOTAL_S);
  });

  it("se rinde ante notación no reconocida", () => {
    const res = rescaleDurationNotation("progresivo suave", 900, 500);
    expect(res).toEqual({ text: "progresivo suave", amount: 900, rewritten: false });
  });
});

describe("resolveScaledWarmupPiece — integración: nunca sirve un número sin el texto que lo respalda", () => {
  it("natación N1: número Y texto coherentes juntos", () => {
    const res = resolveScaledWarmupPiece({
      originalText: SWIM_PIECE_TEXT,
      originalAmount: SWIM_PIECE_TOTAL,
      mainAmount: SWIM_MAIN_BY_LEVEL.N1,
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res.wasScaled).toBe(true);
    expect(res.notationRewritten).toBe(true);
    expect(res.amount).toBe(550);
    expect(sumSwimNotationText(res.text)).toBe(res.amount);
  });

  it("bici N-corto: número Y texto coherentes juntos", () => {
    const res = resolveScaledWarmupPiece({
      originalText: BIKE_RUN_PIECE_TEXT,
      originalAmount: BIKE_RUN_PIECE_TOTAL_S,
      mainAmount: 2580,
      measure: "seconds",
      config: BIKE_RUN_WARMUP_SCALING,
    });
    expect(res.wasScaled).toBe(true);
    expect(res.notationRewritten).toBe(true);
    expect(res.text).toBe("6' Z1 · 2' Z2 · 1' Z3");
    expect(res.amount).toBe(540);
  });

  it("sin volumen de principal (bloque sin target): sirve el original completo, sin tocar nada", () => {
    const res = resolveScaledWarmupPiece({
      originalText: SWIM_PIECE_TEXT,
      originalAmount: SWIM_PIECE_TOTAL,
      mainAmount: null,
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res).toEqual({
      text: SWIM_PIECE_TEXT,
      amount: SWIM_PIECE_TOTAL,
      wasScaled: false,
      notationRewritten: false,
    });
  });

  it("notación irreconocible: sirve el original completo (texto Y número), nunca un número escalado con texto viejo", () => {
    const res = resolveScaledWarmupPiece({
      originalText: "600 AL PA VML resp C3",
      originalAmount: 600,
      mainAmount: 1900,
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res.notationRewritten).toBe(false);
    expect(res.text).toBe("600 AL PA VML resp C3");
    expect(res.amount).toBe(600); // NO el target teórico (760) — coherencia > precisión numérica
  });
});

describe("resolveScaledWarmupSegments — una PIEZA de N series, no N piezas", () => {
  /** Pieza compuesta de 3 series (1.000 m) en la gramática que el reescritor SÍ entiende. */
  const TRES_SERIES = [
    { text: "400Z1", amount: 400 },
    { text: "4x50Z2 r=15\"", amount: 200 },
    { text: "4x(50Z2+50Z3) r=10\"", amount: 400 },
  ];

  it("EL BUG: el ratio se aplica UNA vez al total, no una vez por serie", () => {
    const res = resolveScaledWarmupSegments({
      segments: TRES_SERIES,
      mainAmount: 2000, // 40% = 800 m para la pieza ENTERA
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res.notationRewritten).toBe(true);
    expect(res.totalOriginal).toBe(1000);
    // Escalando serie a serie contra el MISMO principal (el bug), cada una
    // pedía su propio 40% de 2.000 → 2.400 m para una pieza de 1.000.
    // Repartido: 925 m (el target bruto es 800; sube a 925 porque `roundToUnit`
    // no deja encoger los tramos que ya están en su unidad mínima de 25 m —
    // los de activación. Es la cantidad REALMENTE servida, no el target).
    expect(res.totalAmount).toBe(925);
    expect(res.totalAmount).toBeLessThan(res.totalOriginal); // encoge, no crece
    expect(res.segments).toHaveLength(3);
  });

  it("reparte en PROPORCIÓN a lo que pesa cada serie y conserva el orden", () => {
    const res = resolveScaledWarmupSegments({
      segments: TRES_SERIES,
      mainAmount: 5000, // target bruto 2.000, techo absoluto 1.200 → factor 1,2
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res.notationRewritten).toBe(true);
    // La serie que pesaba el doble sigue pesando el doble.
    expect(res.segments[0]!.amount).toBeGreaterThan(res.segments[1]!.amount);
    expect(res.segments[0]!.text.startsWith("4")).toBe(true); // sigue siendo el tramo continuo
    expect(res.segments[1]!.text).toContain("4x"); // sigue siendo un 4x…
    expect(res.segments[2]!.text).toContain("+"); // sigue siendo el compuesto
    expect(res.totalAmount).toBe(
      res.segments.reduce((acc, s) => acc + s.amount, 0),
    );
  });

  it("TODO O NADA: si una sola serie no se puede reescribir, se sirven TODAS las originales", () => {
    const res = resolveScaledWarmupSegments({
      segments: [
        { text: "400Z1", amount: 400 },
        { text: "600 AL PA VML resp C3", amount: 600 }, // notación real suya, fuera de la gramática
      ],
      mainAmount: 2000,
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res.notationRewritten).toBe(false);
    expect(res.wasScaled).toBe(false);
    expect(res.segments.map((s) => s.text)).toEqual(["400Z1", "600 AL PA VML resp C3"]);
    expect(res.totalAmount).toBe(1000); // el total de partida, no un target a medias
  });

  it("sin volumen de principal: se sirven las originales enteras", () => {
    const res = resolveScaledWarmupSegments({
      segments: TRES_SERIES,
      mainAmount: null,
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res.wasScaled).toBe(false);
    expect(res.segments).toEqual(TRES_SERIES.map((s) => ({ text: s.text, amount: s.amount })));
  });

  it("una serie con cantidad 0 invalida la pieza (no se puede repartir un total que no cuadra)", () => {
    const res = resolveScaledWarmupSegments({
      segments: [
        { text: "400Z1", amount: 400 },
        { text: "4x50Z2 r=15\"", amount: 0 },
      ],
      mainAmount: 2000,
      measure: "meters",
      config: SWIM_WARMUP_SCALING,
    });
    expect(res.notationRewritten).toBe(false);
    expect(res.segments[0]!.amount).toBe(400);
  });

  it("bici/carrera: mismo reparto sobre tramos en minutos", () => {
    const res = resolveScaledWarmupSegments({
      segments: [
        { text: "10' Z1", amount: 600 },
        { text: "5' Z2", amount: 300 },
      ],
      mainAmount: 3600, // 20% = 720 s sobre 900 s de partida
      measure: "seconds",
      config: BIKE_RUN_WARMUP_SCALING,
    });
    expect(res.notationRewritten).toBe(true);
    expect(res.totalOriginal).toBe(900);
    expect(res.totalAmount).toBeLessThan(900);
    expect(res.segments[0]!.text).toMatch(/^\d+' Z1$/);
  });
});

/** Suma un texto de calentamiento de natación ya reescrito (mismos 3 tipos de tramo que `rescaleSwimNotation`). */
function sumSwimNotationText(text: string): number {
  let total = 0;
  for (const raw of text.split("·").map((s) => s.trim())) {
    const compound = raw.match(/^(\d+)x\((\d+)Z([1-8])\+(\d+)Z([1-8])\)/);
    if (compound) {
      total += Number(compound[1]) * (Number(compound[2]) + Number(compound[4]));
      continue;
    }
    const reps = raw.match(/^(\d+)x(\d+)Z([1-8])/);
    if (reps) {
      total += Number(reps[1]) * Number(reps[2]);
      continue;
    }
    const plain = raw.match(/^(\d+)Z([1-8])$/);
    if (plain) {
      total += Number(plain[1]);
      continue;
    }
    throw new Error(`No se pudo sumar el tramo: "${raw}"`);
  }
  return total;
}
