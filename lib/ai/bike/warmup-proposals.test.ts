import { describe, it, expect } from "vitest";

import {
  construirPromptBikeRun,
  duracionDeEstructura,
  leerTramo,
  mencionaTecnica,
  proposeBikeRunWarmups,
  zonaPicoDeEstructura,
  type BikeRunWarmupParams,
} from "@/lib/ai/bike/warmup-proposals";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

/** Supabase no se toca en este camino salvo para registrar coste. */
const fakeSupabase = {} as never;

function params(over: Partial<BikeRunWarmupParams> = {}): BikeRunWarmupParams {
  return {
    discipline: "ciclismo",
    mainZone: "Z5",
    mainDurationS: 3600,
    count: 2,
    ...over,
  };
}

/** Sustituye la llamada al modelo por una salida fija. */
function modeloQueDevuelve(
  propuestas: Array<{
    etiqueta: string;
    entrada: string;
    aproximacion: string | null;
    rationale: string;
  }>,
) {
  const prompts: string[] = [];
  return {
    prompts,
    generate: async ({ prompt }: { system: string; prompt: string }) => {
      prompts.push(prompt);
      return { propuestas };
    },
  };
}

/* ========================================================================== */

describe("su secuencia dominante sale entera y medida", () => {
  it("50' Z1 + 4x1' Z5 se lee, se mide y pasa la doctrina", async () => {
    const { generate } = modeloQueDevuelve([
      {
        etiqueta: "entrada larga + toques",
        entrada: "50'Z1",
        aproximacion: "4x1'Z5 r=1'",
        rationale: "Rodaje largo y cuatro toques a la zona del principal.",
      },
    ]);
    const out = await proposeBikeRunWarmups(fakeSupabase, params({ count: 1 }), { generate });

    expect(out.proposals).toHaveLength(1);
    const p = out.proposals[0];
    expect(p.texto).toBe("50'Z1 + 4x1'Z5 r=1'");
    expect(p.tramos.map((t) => t.papel)).toEqual(["entrada", "activacion"]);
    // 50' = 3000 s de entrada + 4x(60+60) = 480 s.
    expect(p.totalDurationS).toBe(3480);

    // Toda la doctrina DURA en verde: dos papeles, cero técnica, aproximación
    // porque el principal es Z5, y una sola.
    const duras = p.comprobaciones.filter((c) => c.dura);
    expect(duras.every((c) => c.estado !== "aviso")).toBe(true);
  });

  /**
   * HALLAZGO, no fallo del generador — y es decisión SUYA, no del agente.
   *
   * Su secuencia dominante de bici son 3.480 s (58'). Para un principal de
   * 60', `BIKE_RUN_WARMUP_SCALING` da una banda de [480, 1440] s (8'-24'),
   * topada por `maxAbsolute: 1500`. Es decir: **el calentamiento que él escribe
   * de verdad NO cabe en la banda que la doctrina le pone a bici y carrera**.
   *
   * No se recalibra aquí: `BIKE_RUN_WARMUP_SCALING` avisa en su propio docblock
   * de que sale de interpolar UNA sola pieza compartida, no de medir su
   * histórico. Este test FIJA la contradicción para que se vea, en vez de
   * dejarla apareciendo como un aviso suelto en cada propuesta.
   */
  it("HALLAZGO: su propia secuencia dominante se sale de la banda de bici/carrera", async () => {
    const { generate } = modeloQueDevuelve([
      { etiqueta: "x", entrada: "50'Z1", aproximacion: "4x1'Z5 r=1'", rationale: "…" },
    ]);
    const out = await proposeBikeRunWarmups(fakeSupabase, params({ count: 1 }), { generate });
    const c = out.proposals[0].comprobaciones.find((c) => c.id === "tamano_en_banda")!;

    expect(out.banda).toEqual({ min: 480, max: 1440, objetivo: 720 });
    expect(c.estado).toBe("aviso");
    // El aviso lleva la nota de doctrina de SU decisión del 2026-08-16 (banda
    // por ZONA — la interpolación del 20% quedó como respaldo), y sigue sin
    // confundir disciplinas: nada del 0,86 de natación aquí.
    expect(c.detalle).toMatch(/ZONA/i);
    expect(c.detalle).not.toMatch(/0,86/);
    // Y no cuenta como incumplir doctrina dura: el tamaño es forma.
    expect(c.dura).toBe(false);
  });
});

describe("la regla de zona se EJECUTA: en Z1 la aproximación se CAE", () => {
  it("el modelo devuelve aproximación para un principal Z1 → se quita y se dice", async () => {
    const { generate } = modeloQueDevuelve([
      {
        etiqueta: "rodaje + toques",
        entrada: "40'Z1",
        aproximacion: "4x1'Z5 r=1'",
        rationale: "…",
      },
    ]);
    const out = await proposeBikeRunWarmups(
      fakeSupabase,
      params({ mainZone: "Z1", count: 1 }),
      { generate },
    );

    const p = out.proposals[0];
    // No es un aviso decorativo: la pieza SALE sin la aproximación.
    expect(p.tramos).toHaveLength(1);
    expect(p.texto).toBe("40'Z1");
    expect(p.warnings.join(" ")).toMatch(/se ha QUITADO/);
    // Y la comprobación, ya sobre la pieza final, queda en verde.
    expect(
      p.comprobaciones.find((c) => c.id === "activacion_segun_zona")!.estado,
    ).toBe("ok");
  });

  it("en Z5 la aproximación se conserva", async () => {
    const { generate } = modeloQueDevuelve([
      { etiqueta: "x", entrada: "30'Z1", aproximacion: "4x1'Z5 r=1'", rationale: "…" },
    ]);
    const out = await proposeBikeRunWarmups(fakeSupabase, params({ count: 1 }), { generate });
    expect(out.proposals[0].tramos).toHaveLength(2);
    expect(out.proposals[0].warnings.join(" ")).not.toMatch(/QUITADO/);
  });

  it("si el principal es Z2+ y el modelo NO pone aproximación, se avisa", async () => {
    const { generate } = modeloQueDevuelve([
      { etiqueta: "x", entrada: "30'Z1", aproximacion: null, rationale: "…" },
    ]);
    const out = await proposeBikeRunWarmups(fakeSupabase, params({ count: 1 }), { generate });
    expect(
      out.proposals[0].comprobaciones.find((c) => c.id === "activacion_segun_zona")!.estado,
    ).toBe("aviso");
  });
});

describe("el prompt lleva la regla de zona ANTES de que el modelo escriba", () => {
  it("en Z1 la prohíbe explícitamente", () => {
    const p = construirPromptBikeRun(params({ mainZone: "Z1" }));
    expect(p).toMatch(/NO lleva aproximación/);
    expect(p).toMatch(/aproximacion: null/);
  });

  it("en Z5 la exige", () => {
    const p = construirPromptBikeRun(params({ mainZone: "Z5" }));
    expect(p).toMatch(/SÍ lleva aproximación/);
  });

  it("sin zona no empuja en ninguna dirección", () => {
    const p = construirPromptBikeRun(params({ mainZone: null }));
    expect(p).not.toMatch(/SÍ lleva aproximación/);
    expect(p).toMatch(/si dudas, déjala en null/);
  });
});

describe("la técnica que él no escribe se caza en la salida", () => {
  it("un tramo con 'técnica' en bici sale marcado", async () => {
    const { generate } = modeloQueDevuelve([
      {
        etiqueta: "x",
        entrada: "20'Z1",
        aproximacion: "6x1' técnica de cadencia",
        rationale: "…",
      },
    ]);
    const out = await proposeBikeRunWarmups(fakeSupabase, params({ count: 1 }), { generate });
    expect(out.proposals[0].warnings.join(" ")).toMatch(/técnica/);
  });

  it("mencionaTecnica reconoce su vocabulario", () => {
    expect(mencionaTecnica("6x1' skipping")).toBe(true);
    expect(mencionaTecnica("4x30\" drills")).toBe(true);
    expect(mencionaTecnica("4x1'Z5 r=1'")).toBe(false);
  });
});

describe("el PARSER es el juez del texto, no una regex de aquí", () => {
  it("una notación que el parser no entiende sale marcada, no colada", async () => {
    // "20min Z2" no existe en su notación: el parser no conoce el token `min`.
    const { generate } = modeloQueDevuelve([
      { etiqueta: "x", entrada: "20min Z2", aproximacion: null, rationale: "…" },
    ]);
    const out = await proposeBikeRunWarmups(
      fakeSupabase,
      params({ mainZone: "Z1", count: 1 }),
      { generate },
    );
    expect(out.proposals[0].warnings.join(" ")).toMatch(/no se ha podido leer/i);
  });

  it("lee zona pico y duración de un tramo real", () => {
    const t = leerTramo("4x1'Z5 r=1'", "activacion", "ciclismo");
    expect(t.zona).toBe("Z5");
    expect(t.cantidad).toBe(480);
  });

  it("la potencia de bici (PZ6) se lee como zona 6", () => {
    const s = parseWorkoutDescription("4x1'PZ6 r=1'", "ciclismo").structure;
    expect(zonaPicoDeEstructura(s)).toBe("Z6");
    expect(duracionDeEstructura(s)).toBe(480);
  });
});

describe("el tamaño se mide contra la banda de SU doctrina", () => {
  it("un calentamiento minúsculo para un principal largo sale avisado", async () => {
    const { generate } = modeloQueDevuelve([
      { etiqueta: "x", entrada: "3'Z1", aproximacion: null, rationale: "…" },
    ]);
    const out = await proposeBikeRunWarmups(
      fakeSupabase,
      params({ mainZone: "Z1", mainDurationS: 7200, count: 1 }),
      { generate },
    );
    const c = out.proposals[0].comprobaciones.find((c) => c.id === "tamano_en_banda")!;
    expect(c.estado).toBe("aviso");
    expect(out.banda).not.toBeNull();
  });
});
