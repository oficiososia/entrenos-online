import { describe, expect, it } from "vitest";

import { strengthExerciseByCode } from "./catalog";
import {
  STRENGTH_COMPLEMENTARY_KINDS,
  buildComplementarySession,
} from "./plantillas-complementarias";

describe("plantillas complementarias — las cuatro de su corpus", () => {
  it("todas usan ejercicios del catálogo y numeran 1..n", () => {
    for (const kind of STRENGTH_COMPLEMENTARY_KINDS) {
      const s = buildComplementarySession(kind);
      expect(s.items.length).toBeGreaterThan(0);
      expect(s.items.map((i) => i.ord)).toEqual(s.items.map((_, idx) => idx + 1));
      for (const i of s.items) {
        expect(strengthExerciseByCode(i.exerciseCode), i.exerciseCode).toBeDefined();
        // Nunca reps y duración a la vez (el CHECK de la base).
        expect(i.reps == null).not.toBe(i.durationS == null);
        // Ninguna inventa un %1RM.
        expect(i.pct1rm).toBeNull();
      }
    }
  });

  it("gomas: 10' de prevención de hombro antes de nadar", () => {
    const s = buildComplementarySession("gomas_hombro");
    expect(s.title).toBe("gomas");
    expect(s.durationS).toBe(600);
    expect(s.description).toBe("10' de ejercicios de prevención de hombros con gomas antes de nadar");
    expect(s.items[0]!.exerciseCode).toBe("gomas_prevencion_hombro");
  });

  it("core: su circuito de 20'", () => {
    const s = buildComplementarySession("core");
    expect(s.durationS).toBe(1200);
    expect(s.items[0]!.exerciseCode).toBe("circuito_core");
  });

  it("autocargas: 3 bloques de 30\"/15\" con los cinco ejercicios sin material", () => {
    const s = buildComplementarySession("autocargas");
    expect(s.title).toBe("Autocargas");
    expect(s.durationS).toBe(1800);
    expect(s.items.map((i) => i.exerciseCode)).toEqual([
      "flexiones",
      "sentadilla_sin_carga",
      "remo_valla",
      "zancada_caminando",
      "plancha_rodilla_codo",
    ]);
    for (const i of s.items) {
      expect(i).toMatchObject({ sets: 3, durationS: 30, restS: 15 });
    }
    expect(s.description).toBe(
      '3 bloques (3-4 reps por ejercicio) de 30" trabajo/15" descanso: Flexiones, Sentadilla sin carga, Remo en valla, Pasos profundos, Plancha con rodilla a codo',
    );
  });

  it("potencia: su sesión literal, sin duración inventada", () => {
    const s = buildComplementarySession("potencia");
    expect(s.durationS).toBeNull();
    expect(s.items.map((i) => `${i.sets}x${i.reps} ${i.exerciseCode}`)).toEqual([
      "4x8 zancada_trasera_kb_cabeza",
      "4x8 aperturas_hombro",
      "4x3 dominada",
      "4x8 saltos_longitud_max",
      "3x8 press_banca_velocidad",
    ]);
    expect(s.description).toMatch(/^4x8 zancada trasera con kettlebell sobre la cabeza · /);
  });
});
