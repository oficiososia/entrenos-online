import { describe, it, expect } from "vitest";
import {
  dialScaledLimiterK,
  seedMicrocycleZoneTargets,
  SCAFFOLD_METHODOLOGY_CODE,
} from "./seed-zone-targets";
import { DEFAULT_LIMITER_K } from "@/lib/periodization/discipline-volume";

describe("dialScaledLimiterK - dial limiter_emphasis escala k de D-A entre 0 y 0.20 (Fase 5)", () => {
  it("sin dial (undefined) -> devuelve baseK sin cambios", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, undefined)).toBe(DEFAULT_LIMITER_K);
  });

  it("dial=0 -> devuelve baseK sin cambios (early-return explícito)", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, 0)).toBe(DEFAULT_LIMITER_K);
  });

  it("dial=-1 -> k=0 (apagado)", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, -1)).toBe(0);
  });

  it("dial=+1 -> k=0.20 (maximo, contrato exacto de plan-implementacion.md Fase 5)", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, 1)).toBeCloseTo(0.2, 5);
  });

  it("dial intermedio (+0.5) da un k entre el default y el maximo", () => {
    const k = dialScaledLimiterK(DEFAULT_LIMITER_K, 0.5);
    expect(k).toBeGreaterThan(DEFAULT_LIMITER_K);
    expect(k).toBeLessThan(0.2);
  });

  it("valores fuera de [-1,1] se clampan (no revienta, no sale del rango [0,0.20])", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, 5)).toBeCloseTo(0.2, 5);
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, -5)).toBe(0);
  });

  it("monotono: a mas dial, mas k (nunca invierte la direccion)", () => {
    const kLow = dialScaledLimiterK(DEFAULT_LIMITER_K, -0.5);
    const kMid = dialScaledLimiterK(DEFAULT_LIMITER_K, 0.2);
    const kHigh = dialScaledLimiterK(DEFAULT_LIMITER_K, 0.9);
    expect(kLow).toBeLessThan(kMid);
    expect(kMid).toBeLessThan(kHigh);
  });
});

// ---------------------------------------------------------------------------
// FASE 3 — el reparto declarado por el entrenador para un bloque, y la
// procedencia que hace que el aviso de divergencia pueda existir
// ---------------------------------------------------------------------------

interface SeededRow {
  microcycle_id: string;
  zone_code: string;
  target_pct: number;
  is_manual_override: boolean;
  source: string;
  source_methodology_id: string | null;
}

/**
 * Supabase mínimo: sirve las plantillas de zona y captura el insert. No es un
 * mock del motor — `seedMicrocycleZoneTargets` corre entero.
 */
function fakeSupabase(opts: { templates?: unknown[]; methodologyByCode?: Record<string, string> } = {}) {
  const inserted: SeededRow[] = [];
  const templates = opts.templates ?? [
    { phase_code: "base", zone_code: "Z1", target_pct: 18, distance_band: "all" },
    { phase_code: "base", zone_code: "Z2", target_pct: 70, distance_band: "all" },
    { phase_code: "base", zone_code: "Z3", target_pct: 12, distance_band: "all" },
  ];
  const client = {
    from(table: string) {
      if (table === "methodology_zone_templates") {
        return {
          select: () => ({ eq: () => Promise.resolve({ data: templates, error: null }) }),
        };
      }
      if (table === "training_methodologies") {
        return {
          select: () => ({
            eq: (_col: string, code: string) =>
              Promise.resolve({
                data: opts.methodologyByCode?.[code] ? { id: opts.methodologyByCode[code] } : null,
                error: null,
                maybeSingle: undefined,
              }),
          }),
        };
      }
      if (table === "microcycle_zone_targets") {
        return {
          insert: (rows: SeededRow[]) => {
            inserted.push(...rows);
            return Promise.resolve({ error: null });
          },
        };
      }
      throw new Error(`tabla inesperada: ${table}`);
    },
  };
  return { client, inserted };
}

// `maybeSingle()` encadenado — el fake de arriba devuelve la promesa directa
// para `eq`, así que se envuelve aquí para no complicar el fake.
function withMaybeSingle(client: ReturnType<typeof fakeSupabase>["client"]) {
  const orig = client.from.bind(client);
  return {
    from(table: string) {
      const b = orig(table) as Record<string, unknown>;
      if (table === "training_methodologies") {
        const select = b.select as () => { eq: (c: string, v: string) => Promise<unknown> };
        return {
          select: () => {
            const inner = select();
            return { eq: (c: string, v: string) => ({ maybeSingle: () => inner.eq(c, v) }) };
          },
        };
      }
      return b;
    },
  };
}

const MICROS = [
  { id: "w1", mesocycle_id: "M1" },
  { id: "w2", mesocycle_id: "M1" },
  { id: "w3", mesocycle_id: "M2" },
];
const PHASES = new Map([
  ["M1", "base"],
  ["M2", "base"],
]);

describe("seedMicrocycleZoneTargets — reparto por bloque y procedencia (Fase 3)", () => {
  it("sin reparto declarado: siembra la plantilla y la marca `methodology` con su origen", async () => {
    const { client, inserted } = fakeSupabase();
    const r = await seedMicrocycleZoneTargets(
      withMaybeSingle(client) as never,
      "METH-1",
      MICROS,
      PHASES,
    );
    expect(r.error).toBeNull();
    expect(inserted.length).toBe(9); // 3 semanas × 3 zonas
    expect(inserted.every((x) => x.source === "methodology")).toBe(true);
    expect(inserted.every((x) => x.source_methodology_id === "METH-1")).toBe(true);
  });

  it("el reparto que declara el entrenador para un bloque MANDA sobre la plantilla", async () => {
    const { client, inserted } = fakeSupabase();
    const declared = new Map([
      ["M2", [{ zone_code: "Z1", target_pct: 40 }, { zone_code: "Z4", target_pct: 60 }]],
    ]);
    const r = await seedMicrocycleZoneTargets(
      withMaybeSingle(client) as never,
      "METH-1",
      MICROS,
      PHASES,
      null,
      null,
      declared,
    );
    expect(r.error).toBeNull();
    const m2 = inserted.filter((x) => x.microcycle_id === "w3");
    // Su reparto, tal cual: 40/60 — ni modulado ni compuesto con la plantilla.
    expect(m2.map((x) => `${x.zone_code}=${x.target_pct}`)).toEqual(["Z1=40", "Z4=60"]);
    // Y marcado, que es lo que permite MEDIR la divergencia y avisar con el número.
    expect(m2.every((x) => x.source === "coach_block")).toBe(true);
    expect(m2.every((x) => x.source_methodology_id === null)).toBe(true);
    // El bloque que NO declaró nada sigue con la plantilla.
    const m1 = inserted.filter((x) => x.microcycle_id === "w1");
    expect(m1.every((x) => x.source === "methodology")).toBe(true);
  });

  it("sin metodología: siembra ANDAMIO marcado `scaffold` y sin metodología de origen", async () => {
    const { client, inserted } = fakeSupabase({ methodologyByCode: { [SCAFFOLD_METHODOLOGY_CODE]: "SCAFFOLD-ID" } });
    const r = await seedMicrocycleZoneTargets(withMaybeSingle(client) as never, null, MICROS, PHASES);
    expect(r.error).toBeNull();
    expect(inserted.length).toBe(9); // hay números: sin ellos el motor se salta la semana entera
    expect(inserted.every((x) => x.source === "scaffold")).toBe(true);
    // NULL a propósito: es lo que hace que nada lo mida contra nada (sin juez).
    expect(inserted.every((x) => x.source_methodology_id === null)).toBe(true);
  });

  it("sin metodología y sin andamio disponible: no-op explícito, NO un fallback a otra doctrina", async () => {
    const { client, inserted } = fakeSupabase({ methodologyByCode: {} });
    const r = await seedMicrocycleZoneTargets(withMaybeSingle(client) as never, null, MICROS, PHASES);
    expect(r.error).toBeNull();
    expect(r.inserted).toBe(0);
    expect(inserted.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// LIMITADOR: el de la ficha es el valor por defecto y el del bloque su override
// (NULL = hereda) — unificar conceptos, 12-oct
// ---------------------------------------------------------------------------

describe("seedMicrocycleZoneTargets — limitador por bloque (NULL = hereda la ficha)", () => {
  const pctDe = (rows: SeededRow[], micro: string, zone: string) =>
    rows.find((r) => r.microcycle_id === micro && r.zone_code === zone)?.target_pct;

  it("un bloque con override usa SU disciplina y su brecha; el que no lo tiene hereda la de la ficha", async () => {
    const base = { distanceBand: "all" as const, limiterDiscipline: "natacion" as const, limiterGapNormalizado: 4 / 9 };

    // Referencia: todo el plan con el limitador de la ficha (natación, brecha grande).
    const ref = fakeSupabase();
    await seedMicrocycleZoneTargets(withMaybeSingle(ref.client) as never, "METH-1", MICROS, PHASES, base);

    // Sin limitador en ningún sitio.
    const sinLimitador = fakeSupabase();
    await seedMicrocycleZoneTargets(withMaybeSingle(sinLimitador.client) as never, "METH-1", MICROS, PHASES, {
      distanceBand: "all",
      limiterDiscipline: "none",
    });

    // M1 hereda (NULL); M2 prioriza la carrera, que NO va por detrás: brecha 0.
    const conOverride = fakeSupabase();
    await seedMicrocycleZoneTargets(withMaybeSingle(conOverride.client) as never, "METH-1", MICROS, PHASES, {
      ...base,
      limiterPorBloque: new Map([
        ["M1", null],
        ["M2", "carrera"],
      ]),
      nivelesPorDisciplina: { natacion: 3, ciclismo: 7, carrera: 7 },
    });

    // El sesgo de la ficha SÍ mueve el reparto (si no, la prueba no probaría nada).
    expect(pctDe(ref.inserted, "w3", "Z2")).not.toBe(pctDe(sinLimitador.inserted, "w3", "Z2"));
    // M1 (NULL) hereda: idéntico a la referencia.
    expect(pctDe(conOverride.inserted, "w1", "Z2")).toBe(pctDe(ref.inserted, "w1", "Z2"));
    // M2 usa SU limitador y SU brecha (0): sin el sesgo de la natación.
    expect(pctDe(conOverride.inserted, "w3", "Z2")).toBe(pctDe(sinLimitador.inserted, "w3", "Z2"));
  });
});
