import { describe, it, expect } from "vitest";

import {
  resolveWarmupCooldown,
  objetivoDeCalentamiento,
  ajustarCalentamiento,
  resolveScaledWarmupSegments,
  scalingConfigForDiscipline,
  SWIM_WARMUP_SCALING,
  BIKE_RUN_WARMUP_SCALING,
  type WarmupSegmentInput,
} from "./warmup-cooldown-resolver";
import { ZONA_MINIMA_CON_ACTIVACION } from "./warmup-doctrine";

const WU_BLOCK = "11111111-1111-1111-1111-111111111111";
const CD_BLOCK = "22222222-2222-2222-2222-222222222222";
const OVERRIDE_WU = "33333333-3333-3333-3333-333333333333";
const OVERRIDE_CD = "44444444-4444-4444-4444-444444444444";

describe("resolveWarmupCooldown — precedencia: override > block_default > none", () => {
  it("sin nada devuelve none", () => {
    const res = resolveWarmupCooldown(null, null, null, null);
    expect(res.warmup_session_id).toBeNull();
    expect(res.warmup_source).toBe("none");
    expect(res.cooldown_source).toBe("none");
  });

  it("con default del bloque y sin override, gana el bloque", () => {
    const res = resolveWarmupCooldown(null, null, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(WU_BLOCK);
    expect(res.warmup_source).toBe("block_default");
    expect(res.cooldown_session_id).toBe(CD_BLOCK);
  });

  it("el override de la asignación gana al default del bloque", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, OVERRIDE_CD, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_session_id).toBe(OVERRIDE_CD);
    expect(res.cooldown_source).toBe("override");
  });

  it("cada pieza se resuelve por separado: override solo de calentamiento", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, null, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_source).toBe("block_default");
  });

  it("undefined se trata igual que null", () => {
    const res = resolveWarmupCooldown(undefined, undefined, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_source).toBe("block_default");
  });
});

describe("resolveWarmupCooldown — «el bloque es el entreno completo»", () => {
  it("sin marca, un bloque sin piezas dice `none`", () => {
    const res = resolveWarmupCooldown(null, null, null, null, false);
    expect(res.warmup_source).toBe("none");
    expect(res.cooldown_source).toBe("none");
  });

  it("con la marca dice `whole_workout` — mismo null, otra cosa", () => {
    // Las dos resoluciones devuelven `null`. Lo que cambia es POR QUÉ, y eso es
    // lo único que permite a la pantalla dejar de pedirle que ponga una pieza a
    // un bloque que él ha declarado sesión entera.
    const res = resolveWarmupCooldown(null, null, null, null, true);
    expect(res.warmup_session_id).toBeNull();
    expect(res.cooldown_session_id).toBeNull();
    expect(res.warmup_source).toBe("whole_workout");
    expect(res.cooldown_source).toBe("whole_workout");
  });

  it("el override de la asignación SIGUE mandando sobre la marca", () => {
    // Que la familia sea el entreno completo no impide que ESTE día él quiera
    // calentar: un override es la excepción a un defecto.
    const res = resolveWarmupCooldown(OVERRIDE_WU, null, null, null, true);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.warmup_source).toBe("override");
    // Y la vuelta a la calma, que no tiene override, sigue siendo la del bloque.
    expect(res.cooldown_source).toBe("whole_workout");
  });

  it("sin pasar la marca (llamantes antiguos) no cambia nada", () => {
    const res = resolveWarmupCooldown(null, null, null, null);
    expect(res.warmup_source).toBe("none");
  });
});

/* ========================================================================== */
/* Sus piezas REALES — leídas de nlxoxzvtykvjuzbwkubs el 2026-08-14           */
/* ========================================================================== */

/**
 * `Calentamiento natacion · 1200 m en 2 series · 12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa`
 * (id e6d67304…, enganchada a 40 bloques — la más usada del catálogo).
 * Serie 1 = preparación 900 m; serie 2 = ACTIVACIÓN 300 m.
 */
const PIEZA_1200: WarmupSegmentInput[] = [
  { text: '12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', amount: 900, swimRole: "warmup" },
  { text: '6x50/20" prog 1-3', amount: 300, swimRole: "preset" },
];

/**
 * `Calentamiento natacion · 450 m en 2 series · 2X 6x25/10" PN tabla`
 * (id ddf8435b…, enganchada a 22 bloques).
 */
const PIEZA_450: WarmupSegmentInput[] = [
  { text: '2X 6x25/10" PN tabla', amount: 300, swimRole: "warmup" },
  { text: '6x25/5" prog 1-3', amount: 150, swimRole: "preset" },
];

/**
 * `Calentamiento natacion · 1750 m en 4 series · 4x150/15" TUBO…` (id 1299a8db…).
 * Cuatro series, la última de activación — el caso que el motor viejo ni tocaba.
 */
const PIEZA_1750: WarmupSegmentInput[] = [
  { text: '4x150/15" TUBO 50Z1-25 mínimas brazadas', amount: 600, swimRole: "warmup" },
  { text: '3X 3x100/10" TECNICA "recobro"', amount: 900, swimRole: "warmup" },
  { text: '6x25/20" AL 10 patadas ondulatorio subacuatico', amount: 150, swimRole: "warmup" },
  { text: '4x25/15" PROG 1-4', amount: 100, swimRole: "preset" },
];

/** La rampa compartida de bici/carrera (id 3831efdf…, enganchada a los 340 bloques). */
const RAMPA_BICI: WarmupSegmentInput[] = [
  { text: "10' Z1 · 3' Z2 · 2' Z3", amount: 900, swimRole: null },
];

const swim = { measure: "meters" as const, config: SWIM_WARMUP_SCALING };
const bici = { measure: "seconds" as const, config: BIKE_RUN_WARMUP_SCALING };
/**
 * Config de RESPALDO (sin banda absoluta): ejercita la mecánica de escalado por
 * ratio, que sigue viva para llamantes sin banda. La banda de él (1.300-2.100,
 * su decisión del 2026-08-16) cambia QUÉ objetivo se pide, no CÓMO se ajusta.
 */
const swimSinBanda = {
  measure: "meters" as const,
  config: { ...SWIM_WARMUP_SCALING, bandaAbsoluta: undefined },
};

/* -------------------------------------------------------------------------- */

describe("objetivoDeCalentamiento — la banda absoluta MANDA (su decisión, 2026-08-16)", () => {
  /**
   * Estos tests fijaban el clamp en dos capas (ratio 0,40 × principal, acotado
   * por suelo/techo). Ese mundo terminó cuando la literatura desmontó el ratio
   * —nadie ha estudiado el calentamiento como proporción del principal; lo
   * medido es un óptimo ABSOLUTO— y ÉL eligió su banda: 1.300-2.100 con
   * objetivo 1.600 (su práctica sobre 82 calentamientos). Con banda, el tamaño
   * del principal deja de mover el objetivo.
   */
  const b = SWIM_WARMUP_SCALING.bandaAbsoluta!;

  it("el objetivo es el de SU banda, no una fracción del principal", () => {
    // Antes: 3000 × 0,40 = 1200. Ahora: su objetivo, 1600.
    expect(objetivoDeCalentamiento(3000, SWIM_WARMUP_SCALING)).toBe(b.objetivo);
  });

  it("el principal degenerado ya no arrastra el objetivo al suelo — y la tensión queda DECLARADA", () => {
    // Bloque 135 real (principal de 75 m): antes objetivo = 400 (el suelo).
    // Con la banda plana sale 1600, que es 21× el principal. Su PROPIA
    // correlación negativa tamaño↔zona sugiere menos antes de un sprint corto,
    // pero modular la banda por zona sería recalibrar doctrina por él: la banda
    // se aplica tal y como la eligió, y este comentario deja la tensión a la
    // vista para cuando la calibre.
    expect(objetivoDeCalentamiento(75, SWIM_WARMUP_SCALING)).toBe(b.objetivo);
  });

  it("un principal enorme tampoco lo infla: la banda es absoluta", () => {
    // Antes: 50.000 × 0,40 acotado al techo = 4000. Ahora: 1600.
    expect(objetivoDeCalentamiento(50_000, SWIM_WARMUP_SCALING)).toBe(b.objetivo);
  });

  it("sin banda (config de respaldo), el ratio sigue funcionando igual que siempre", () => {
    const sinBanda = { ...SWIM_WARMUP_SCALING, bandaAbsoluta: undefined };
    expect(objetivoDeCalentamiento(3000, sinBanda)).toBe(1200);
    expect(objetivoDeCalentamiento(75, sinBanda)).toBe(sinBanda.minAbsolute);
    expect(objetivoDeCalentamiento(50_000, sinBanda)).toBe(sinBanda.maxAbsolute);
  });

  it("sin principal válido no hay objetivo — la banda no aplica sin contexto", () => {
    expect(objetivoDeCalentamiento(null, SWIM_WARMUP_SCALING)).toBeNull();
    expect(objetivoDeCalentamiento(0, SWIM_WARMUP_SCALING)).toBeNull();
    expect(objetivoDeCalentamiento(-100, SWIM_WARMUP_SCALING)).toBeNull();
  });
});

describe("scalingConfigForDiscipline", () => {
  it("natación mide en metros", () => {
    const { config, measure } = scalingConfigForDiscipline("natacion");
    expect(measure).toBe("meters");
    expect(config).toBe(SWIM_WARMUP_SCALING);
  });

  it("bici y carrera miden en segundos y comparten config", () => {
    for (const code of ["ciclismo", "carrera"] as const) {
      const { config, measure } = scalingConfigForDiscipline(code);
      expect(measure).toBe("seconds");
      expect(config).toBe(BIKE_RUN_WARMUP_SCALING);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* EL FALLO QUE SE ARREGLA: antes se rendía en el 100% de sus piezas reales   */
/* -------------------------------------------------------------------------- */

describe("ajustarCalentamiento — SU notación real, que el motor viejo no tragaba", () => {
  it("el caso del 1600%, con el RESPALDO por ratio: no puede encoger y lo DICE en vez de fingir", () => {
    // Bloque 135 real (Z6·mantenimiento N1): principal 75 m, calentamiento
    // 1200 m = 1600% del principal. Con el respaldo por ratio, objetivo = suelo
    // (400 m). Esta pieza son 900 (preparación) + 300 (activación): el "soltar"
    // no se quita nunca y la activación la pide la zona (Z6) — no queda NADA
    // que quitar. El motor no se inventa un recorte: marca
    // `piezaDemasiadoGrande`, la señal accionable de verdad.
    const r = ajustarCalentamiento({
      segments: PIEZA_1200,
      mainAmount: 75,
      mainZone: "Z6",
      ...swimSinBanda,
    });
    expect(r.objetivo).toBe(400);
    expect(r.piezaDemasiadoGrande).toBe(true);
    // Y no miente sobre lo que sirve: el total es el real, no el objetivo.
    expect(r.totalServido).toBe(1200);
    // La ACTIVACIÓN sobrevive: el principal es Z6, y de Z2 para arriba sí lleva.
    expect(r.series.some((s) => s.esActivacion)).toBe(true);
  });

  it("el MISMO caso con SU banda: la pieza de 1200 ya no es 'demasiado grande' — está POR DEBAJO", () => {
    // Su decisión del 2026-08-16 voltea la historia: con banda 1300-2100 y
    // objetivo 1600, la pieza de 1200 que era «1600% del principal» queda por
    // debajo del mínimo de SU banda. El motor sirve entera (no hay nada que
    // inventar para crecer) y la honestidad cambia de bando.
    const r = ajustarCalentamiento({
      segments: PIEZA_1200,
      mainAmount: 75,
      mainZone: "Z6",
      ...swim,
    });
    expect(r.objetivo).toBe(SWIM_WARMUP_SCALING.bandaAbsoluta!.objetivo);
    expect(r.piezaDemasiadoGrande).toBe(false);
    expect(r.totalServido).toBe(1200);
    expect(r.series.some((s) => s.esActivacion)).toBe(true);
  });

  it("con margen para quitar, SÍ ajusta: la pieza de 4 series baja hasta el objetivo", () => {
    // 1750 m en 4 series ante un principal de 500 m (objetivo 400 con el
    // respaldo por ratio): caen las series de preparación del medio, sobrevive
    // el soltar + la activación. Con SU banda esta pieza encaja tal cual (1750
    // ∈ [1300, 2100]) y no habría nada que ajustar — por eso el respaldo.
    const r = ajustarCalentamiento({
      segments: PIEZA_1750,
      mainAmount: 500,
      mainZone: "Z4",
      ...swimSinBanda,
    });
    expect(r.ajustado).toBe(true);
    expect(r.totalServido).toBeLessThan(r.totalOriginal);
    expect(r.series.some((s) => s.esActivacion)).toBe(true);
  });

  it("NUNCA reescribe el texto del entrenador — se sirve entero o no se sirve", () => {
    const originales = new Set(PIEZA_1750.map((s) => s.text));
    const r = ajustarCalentamiento({
      segments: PIEZA_1750,
      mainAmount: 600,
      mainZone: "Z4",
      ...swim,
    });
    for (const s of r.series) {
      expect(originales.has(s.text)).toBe(true);
    }
  });

  it("las cantidades servidas son las ORIGINALES de cada serie, no prorrateadas", () => {
    const r = ajustarCalentamiento({
      segments: PIEZA_1750,
      mainAmount: 1200,
      mainZone: "Z4",
      ...swim,
    });
    for (const s of r.series) {
      expect(s.amount).toBe(PIEZA_1750[s.index]!.amount);
    }
    // El total servido es la suma exacta de lo servido: nunca un número suelto.
    expect(r.totalServido).toBe(r.series.reduce((a, s) => a + s.amount, 0));
  });

  it("quita series por el FINAL de la preparación, conservando el soltar", () => {
    // Principal de 500 m ⇒ objetivo 400 (suelo, respaldo por ratio — con SU
    // banda la pieza encaja y no se quita nada). La pieza son 1750 en 4 series.
    const r = ajustarCalentamiento({
      segments: PIEZA_1750,
      mainAmount: 500,
      mainZone: "Z4",
      ...swimSinBanda,
    });
    // La PRIMERA serie (el "soltar") nunca cae.
    expect(r.series.some((s) => s.index === 0)).toBe(true);
    // Y cayó alguna del medio.
    expect(r.descartadas.some((d) => d.motivo === "tamano")).toBe(true);
  });
});

describe("ajustarCalentamiento — la regla de ZONA (doctrina suya, 2026-08-10)", () => {
  it("Z1 NO lleva activación: la serie de activación se cae", () => {
    const r = ajustarCalentamiento({
      segments: PIEZA_1200,
      mainAmount: 3000,
      mainZone: "Z1",
      ...swim,
    });
    expect(r.series.some((s) => s.esActivacion)).toBe(false);
    expect(r.descartadas).toContainEqual({ index: 1, motivo: "zona_sin_activacion" });
  });

  it("de Z2 para arriba SÍ lleva: la activación sobrevive en todas", () => {
    for (const zona of ["Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      const r = ajustarCalentamiento({
        segments: PIEZA_450,
        mainAmount: 1000,
        mainZone: zona,
        ...swim,
      });
      expect(r.series.some((s) => s.esActivacion)).toBe(true);
    }
  });

  it("el umbral es el de la doctrina, no un número suelto", () => {
    // Si alguien recalibra ZONA_MINIMA_CON_ACTIVACION, este test sigue siendo
    // cierto: la regla y el test leen la MISMA constante.
    const bajo = `Z${ZONA_MINIMA_CON_ACTIVACION - 1}`;
    const justo = `Z${ZONA_MINIMA_CON_ACTIVACION}`;
    const rBajo = ajustarCalentamiento({
      segments: PIEZA_450,
      mainAmount: 1000,
      mainZone: bajo,
      ...swim,
    });
    const rJusto = ajustarCalentamiento({
      segments: PIEZA_450,
      mainAmount: 1000,
      mainZone: justo,
      ...swim,
    });
    expect(rBajo.series.some((s) => s.esActivacion)).toBe(false);
    expect(rJusto.series.some((s) => s.esActivacion)).toBe(true);
  });

  it("sin zona del principal NO se toca la activación (no se sabe, no se quita)", () => {
    const r = ajustarCalentamiento({
      segments: PIEZA_1200,
      mainAmount: 3000,
      mainZone: null,
      ...swim,
    });
    expect(r.series.some((s) => s.esActivacion)).toBe(true);
    expect(r.descartadas.some((d) => d.motivo === "zona_sin_activacion")).toBe(false);
  });

  it("una pieza que es SOLO activación ante un Z1 se sirve entera: no calentar nada nunca es la respuesta", () => {
    const soloActivacion: WarmupSegmentInput[] = [
      { text: '4x25/15" PROG 1-4', amount: 100, swimRole: "preset" },
    ];
    const r = ajustarCalentamiento({
      segments: soloActivacion,
      mainAmount: 2000,
      mainZone: "Z1",
      ...swim,
    });
    expect(r.series).toHaveLength(1);
    expect(r.ajustado).toBe(false);
  });
});

describe("ajustarCalentamiento — casos de contorno", () => {
  it("sin principal válido se sirve la pieza entera y no se inventa objetivo", () => {
    const r = ajustarCalentamiento({
      segments: PIEZA_1200,
      mainAmount: null,
      mainZone: "Z4",
      ...swim,
    });
    expect(r.series).toHaveLength(2);
    expect(r.objetivo).toBeNull();
    expect(r.totalServido).toBe(1200);
  });

  it("una pieza vacía no revienta", () => {
    const r = ajustarCalentamiento({ segments: [], mainAmount: 1000, ...swim });
    expect(r.series).toHaveLength(0);
    expect(r.totalOriginal).toBe(0);
  });

  it("nunca se queda sin ninguna serie", () => {
    for (const main of [1, 50, 75, 300, 1000, 5000, 50_000]) {
      for (const zona of ["Z1", "Z4", null]) {
        const r = ajustarCalentamiento({
          segments: PIEZA_1750,
          mainAmount: main,
          mainZone: zona,
          ...swim,
        });
        expect(r.series.length).toBeGreaterThan(0);
      }
    }
  });

  it("marca `piezaDemasiadoPequena` cuando ni entera llega al objetivo", () => {
    const r = ajustarCalentamiento({
      segments: PIEZA_450,
      mainAmount: 6000, // objetivo 2400
      mainZone: "Z4",
      ...swim,
    });
    expect(r.piezaDemasiadoPequena).toBe(true);
    // Y no se descarta nada: quitar series alejaría más.
    expect(r.series).toHaveLength(2);
  });

  it("bici/carrera: la rampa compartida de una sola serie se sirve entera", () => {
    const r = ajustarCalentamiento({
      segments: RAMPA_BICI,
      mainAmount: 3600, // 60' de principal
      mainZone: "Z2",
      ...bici,
    });
    expect(r.series).toHaveLength(1);
    expect(r.series[0]!.text).toBe("10' Z1 · 3' Z2 · 2' Z3");
    expect(r.totalServido).toBe(900);
  });
});

describe("resolveScaledWarmupSegments — la fachada que consumen las dos pantallas", () => {
  it("devuelve el índice de entrada de cada serie servida (los llamantes casan por índice, no por posición)", () => {
    const r = resolveScaledWarmupSegments({
      segments: PIEZA_1200,
      mainAmount: 3000,
      mainZone: "Z1",
      ...swim,
    });
    // Cayó la activación (índice 1); queda la 0.
    expect(r.segments.map((s) => s.index)).toEqual([0]);
    expect(r.descartados).toEqual([1]);
    expect(r.wasScaled).toBe(true);
  });

  /**
   * EL MOTIVO VIAJA CON EL DESCARTE. La fachada tiraba `motivo` y la pantalla
   * solo podía pintar «No se sirve» — un aviso que obliga a adivinar la causa,
   * teniendo los tres motivos nombrados en el propio resolutor.
   */
  it("dice POR QUÉ se cae cada serie, no solo cuál", () => {
    const r = resolveScaledWarmupSegments({
      segments: PIEZA_1200,
      mainAmount: 3000,
      mainZone: "Z1",
      ...swim,
    });
    expect(r.descartadasConMotivo).toEqual([
      { index: 1, motivo: "zona_sin_activacion" },
    ]);
    // Y sigue cuadrando con el atajo de siempre.
    expect(r.descartadasConMotivo.map((d) => d.index)).toEqual(r.descartados);
  });

  it("`totalAmount` siempre cuadra con las series que devuelve", () => {
    for (const main of [75, 500, 1200, 4000]) {
      const r = resolveScaledWarmupSegments({
        segments: PIEZA_1750,
        mainAmount: main,
        mainZone: "Z4",
        ...swim,
      });
      expect(r.totalAmount).toBe(r.segments.reduce((a, s) => a + s.amount, 0));
    }
  });

  it("sin ajuste, `wasScaled` es false y se devuelve todo", () => {
    const r = resolveScaledWarmupSegments({
      segments: PIEZA_1200,
      mainAmount: 3000,
      mainZone: "Z4",
      ...swim,
    });
    expect(r.wasScaled).toBe(false);
    expect(r.segments).toHaveLength(2);
    expect(r.descartados).toHaveLength(0);
  });
});
