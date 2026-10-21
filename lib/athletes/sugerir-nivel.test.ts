import { describe, expect, it } from "vitest";

import {
  sugerenciaParaFicha,
  sugerirNivel,
  textoDeSugerencia,
  type AnclaDeNivel,
} from "./sugerir-nivel";

// La tabla real (`level_thresholds`, Z4 por nivel).
const NADO = [120, 110, 105, 100, 95, 90, 80, 75, 70, 65];
const CARRERA = [360, 330, 300, 270, 240, 220, 210, 200, 190, 180];
const BICI = [2.4, 2.8, 3.2, 3.6, 4.0, 4.4, 4.8, 5.2, 5.6, 6.0];

const anclasRitmo = (v: number[]): AnclaDeNivel[] =>
  v.map((s, i) => ({ n: i + 1, z4PaceSeconds: s, z4CyclingDecimal: null }));
const anclasBici: AnclaDeNivel[] = BICI.map((w, i) => ({
  n: i + 1,
  z4PaceSeconds: null,
  z4CyclingDecimal: w,
}));

describe("sugerirNivel — natación (CSS, menos es mejor)", () => {
  it("cae entre dos anclas y devuelve la más cercana", () => {
    // 92 s/100 m: entre N5 (95) y N6 (90); más cerca de N6.
    expect(sugerirNivel("natacion", { paceSeconds: 92 }, anclasRitmo(NADO))).toEqual({
      ok: true,
      n: 6,
      entre: [5, 6],
    });
  });

  it("coincide con un ancla: sin «entre»", () => {
    expect(sugerirNivel("natacion", { paceSeconds: 100 }, anclasRitmo(NADO))).toEqual({
      ok: true,
      n: 4,
      entre: null,
    });
  });
});

describe("sugerirNivel — carrera (ritmo invertido)", () => {
  it("un ritmo más rápido da un nivel más alto", () => {
    const lento = sugerirNivel("carrera", { paceSeconds: 300 }, anclasRitmo(CARRERA));
    const rapido = sugerirNivel("carrera", { paceSeconds: 200 }, anclasRitmo(CARRERA));
    expect(lento).toMatchObject({ ok: true, n: 3 });
    expect(rapido).toMatchObject({ ok: true, n: 8 });
  });

  it("215 s/km: entre N6 (220) y N7 (210), el empate baja al N6", () => {
    expect(sugerirNivel("carrera", { paceSeconds: 215 }, anclasRitmo(CARRERA))).toEqual({
      ok: true,
      n: 6,
      entre: [6, 7],
    });
  });

  it("más lento que N1 y más rápido que N10 se quedan en el extremo, sin «entre»", () => {
    expect(sugerirNivel("carrera", { paceSeconds: 500 }, anclasRitmo(CARRERA))).toEqual({
      ok: true,
      n: 1,
      entre: null,
    });
    expect(sugerirNivel("carrera", { paceSeconds: 150 }, anclasRitmo(CARRERA))).toEqual({
      ok: true,
      n: 10,
      entre: null,
    });
  });
});

describe("sugerirNivel — ciclismo (W/kg)", () => {
  it("con W/kg directo", () => {
    expect(sugerirNivel("ciclismo", { cyclingWkg: 4.6 }, anclasBici)).toEqual({
      ok: true,
      n: 6,
      entre: [6, 7],
    });
  });

  it("con vatios y peso convierte a W/kg", () => {
    // 300 W / 75 kg = 4,0 W/kg = N5 exacto.
    expect(
      sugerirNivel("ciclismo", { cyclingWatts: 300, bodyWeightKg: 75 }, anclasBici),
    ).toEqual({ ok: true, n: 5, entre: null });
  });

  it("con vatios y SIN peso no sugiere y lo dice", () => {
    expect(sugerirNivel("ciclismo", { cyclingWatts: 283 }, anclasBici)).toEqual({
      ok: false,
      motivo: "sin-peso",
    });
    expect(
      sugerirNivel("ciclismo", { cyclingWatts: 283, bodyWeightKg: 0 }, anclasBici),
    ).toEqual({ ok: false, motivo: "sin-peso" });
  });
});

describe("sugerirNivel — sin datos", () => {
  it("sin umbral no hay sugerencia", () => {
    expect(sugerirNivel("natacion", {}, anclasRitmo(NADO))).toEqual({
      ok: false,
      motivo: "sin-umbral",
    });
    expect(sugerirNivel("carrera", { paceSeconds: null }, anclasRitmo(CARRERA))).toEqual({
      ok: false,
      motivo: "sin-umbral",
    });
    expect(sugerirNivel("ciclismo", {}, anclasBici)).toEqual({
      ok: false,
      motivo: "sin-umbral",
    });
  });

  it("umbral 0 o NaN cuenta como ausente", () => {
    expect(sugerirNivel("natacion", { paceSeconds: 0 }, anclasRitmo(NADO)).ok).toBe(false);
    expect(sugerirNivel("natacion", { paceSeconds: NaN }, anclasRitmo(NADO)).ok).toBe(false);
  });

  it("sin tabla (o sin anclas de esa disciplina) no hay sugerencia", () => {
    expect(sugerirNivel("natacion", { paceSeconds: 100 }, [])).toEqual({
      ok: false,
      motivo: "sin-tabla",
    });
    expect(sugerirNivel("natacion", { paceSeconds: 100 }, anclasBici)).toEqual({
      ok: false,
      motivo: "sin-tabla",
    });
  });

  it("ignora anclas incompletas y acepta el decimal como texto de la BD", () => {
    const anclas = [
      { n: 3, z4PaceSeconds: null, z4CyclingDecimal: null },
      { n: 4, z4PaceSeconds: null, z4CyclingDecimal: "3.60" as unknown as number },
      { n: 5, z4PaceSeconds: null, z4CyclingDecimal: 4.0 },
    ];
    expect(sugerirNivel("ciclismo", { cyclingWkg: 3.9 }, anclas)).toEqual({
      ok: true,
      n: 5,
      entre: [4, 5],
    });
  });
});

describe("sugerenciaParaFicha", () => {
  const sug = { ok: true as const, n: 6, entre: [6, 7] as [number, number] };

  it("si el nivel actual ya coincide, no muestra nada", () => {
    expect(sugerenciaParaFicha(sug, 6)).toBeNull();
  });

  it("si difiere (o no hay nivel), propone", () => {
    expect(sugerenciaParaFicha(sug, 4)).toEqual({ n: 6, entre: [6, 7] });
    expect(sugerenciaParaFicha(sug, null)).toEqual({ n: 6, entre: [6, 7] });
  });

  it("solo la falta de peso se dice; el resto calla", () => {
    expect(sugerenciaParaFicha({ ok: false, motivo: "sin-peso" }, 5)).toEqual({
      sinPeso: true,
    });
    expect(sugerenciaParaFicha({ ok: false, motivo: "sin-umbral" }, 5)).toBeNull();
    expect(sugerenciaParaFicha({ ok: false, motivo: "sin-tabla" }, 5)).toBeNull();
  });
});

describe("textoDeSugerencia", () => {
  it("«N6 (entre N6 y N7)» y «N6»", () => {
    expect(textoDeSugerencia({ n: 6, entre: [6, 7] })).toBe("N6 (entre N6 y N7)");
    expect(textoDeSugerencia({ n: 6, entre: null })).toBe("N6");
  });
});
