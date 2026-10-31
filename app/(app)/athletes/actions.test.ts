/**
 * Tests del write-path UNIFICADO de umbrales (`upsertAthleteThreshold`) —
 * Hallazgo #8 Review 2.0: una sola escritura debe alimentar a los DOS
 * consumidores del umbral:
 *
 *   1. `athlete_thresholds`  → zonas Z1-Z8 (`lib/athletes/zones-queries.ts`).
 *   2. `athlete_physiology`  → TSS/PMC (`lib/actividades/metrics-sql.ts`), vía el
 *      espejo `buildPhysiologyMirror` (que aquí se ejecuta REAL, sin mock).
 *
 * Mockeamos:
 *  - `@/lib/supabase/server` → fake fluent client con capturas por tabla
 *  - `@/lib/auth` → getCurrentUser devuelve coach-1
 *  - `next/cache` / `next/navigation` → no-op
 *  - `@/lib/athletes/field-actions` → no-op (import de módulo, no se usa aquí)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const { revalidatePathMock } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "coach-1" })),
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

const { backfillMock } = vi.hoisted(() => ({
  backfillMock: vi.fn<
    (...args: unknown[]) => Promise<{
      updated: number;
      skipped: number;
      unscored: number;
      blocked: number;
    }>
  >(async () => ({
    updated: 7,
    skipped: 1,
    unscored: 1,
    blocked: 0,
  })),
}));

vi.mock("@/lib/actividades/metrics-backfill", () => ({
  backfillTssForAthlete: backfillMock,
}));

vi.mock("@/lib/athletes/field-actions", () => ({
  upsertAthleteField: vi.fn(async () => ({ ok: true })),
  fetchAthleteWithFieldOrigins: vi.fn(async () => null),
}));

interface Fixture {
  /** athletes.body_weight_kg que devuelve la lectura (null = atleta sin peso). */
  bodyWeightKg: number | null;
  thresholdsError: { message: string } | null;
  physiologyError: { message: string } | null;
  thresholdsUpserts: Array<Record<string, unknown>>;
  physiologyUpserts: Array<Record<string, unknown>>;
  athleteReads: number;
  /** Llamadas a RPC (`athlete_physiology_fechar`). */
  rpcCalls: Array<{ nombre: string; args: Record<string, unknown> }>;
  rpcError: { code?: string; message: string } | null;
  /** Lo que leen las lecturas de DESCARTAR. */
  proposal: Record<string, unknown> | null;
  physiologyRow: Record<string, unknown> | null;
  thresholdRow: Record<string, unknown> | null;
  /** Filas de `athlete_physiology_history`. */
  fotos: Array<Record<string, unknown>>;
}

function emptyFixture(): Fixture {
  return {
    bodyWeightKg: null,
    thresholdsError: null,
    physiologyError: null,
    thresholdsUpserts: [],
    physiologyUpserts: [],
    athleteReads: 0,
    rpcCalls: [],
    rpcError: null,
    proposal: null,
    physiologyRow: null,
    thresholdRow: null,
    fotos: [],
  };
}

/** Una lectura encadenable (`select().eq().eq().order().maybeSingle()`). */
function lectura(data: unknown) {
  const api = {
    select: () => api,
    eq: () => api,
    order: () => Promise.resolve({ data, error: null }),
    maybeSingle: () => Promise.resolve({ data, error: null }),
  };
  return api;
}

let fixture: Fixture = emptyFixture();

function makeSupabase(fx: Fixture) {
  return {
    rpc(nombre: string, args: Record<string, unknown>) {
      fx.rpcCalls.push({ nombre, args });
      return Promise.resolve({ data: null, error: fx.rpcError });
    },
    from(table: string) {
      if (table === "athlete_thresholds") {
        return {
          ...lectura(fx.thresholdRow),
          upsert: (values: Record<string, unknown>) => {
            fx.thresholdsUpserts.push(values);
            return Promise.resolve({ error: fx.thresholdsError });
          },
        };
      }
      if (table === "athlete_physiology") {
        return {
          ...lectura(fx.physiologyRow),
          upsert: (values: Record<string, unknown>) => {
            fx.physiologyUpserts.push(values);
            return Promise.resolve({ error: fx.physiologyError });
          },
        };
      }
      if (table === "athlete_threshold_proposals") {
        const cierre = { eq: () => cierre, then: (ok: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(ok) };
        return { ...lectura(fx.proposal), update: () => cierre };
      }
      if (table === "athlete_physiology_history") {
        return lectura(fx.fotos);
      }
      if (table === "athletes") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => {
                fx.athleteReads += 1;
                return Promise.resolve({
                  data: { body_weight_kg: fx.bodyWeightKg },
                  error: null,
                });
              },
            }),
          }),
        };
      }
      throw new Error(`Tabla inesperada en el test: ${table}`);
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fixture)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (después de los mocks)                                    */
/* -------------------------------------------------------------------------- */

import { discardThresholdProposal, upsertAthleteThreshold } from "./actions";

const ATHLETE = "11111111-1111-4111-8111-111111111111";
const SWIM = 1;
const BIKE = 2;
const RUN = 3;

beforeEach(() => {
  fixture = emptyFixture();
  revalidatePathMock.mockClear();
  backfillMock.mockClear();
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("upsertAthleteThreshold — write-path unificado", () => {
  it("carrera: el ritmo llega a athlete_thresholds Y a athlete_physiology (ambos consumidores)", async () => {
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 220, // 3:40 /km
      thresholdCyclingDecimal: null,
    });

    expect(res.ok).toBe(true);

    // Consumidor 1: zonas (athlete_thresholds).
    expect(fixture.thresholdsUpserts).toHaveLength(1);
    expect(fixture.thresholdsUpserts[0]).toMatchObject({
      athlete_id: ATHLETE,
      discipline_id: RUN,
      threshold_pace_seconds: 220,
      threshold_cycling_decimal: null,
    });

    // Consumidor 2: TSS/PMC (athlete_physiology) — espejo automático.
    expect(fixture.physiologyUpserts).toHaveLength(1);
    expect(fixture.physiologyUpserts[0]).toMatchObject({
      athlete_id: ATHLETE,
      threshold_pace_s_per_km: 220,
      updated_by: "coach-1",
    });
    // El espejo es PARCIAL: no toca css/ftp/FC de la fila.
    expect(fixture.physiologyUpserts[0]).not.toHaveProperty(
      "css_swim_s_per_100m",
    );
    expect(fixture.physiologyUpserts[0]).not.toHaveProperty("ftp_watts");
    expect(fixture.physiologyUpserts[0]).not.toHaveProperty("threshold_hr");
  });

  it("natación: el CSS se espeja a css_swim_s_per_100m", async () => {
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: SWIM,
      thresholdPaceSeconds: 90, // 1:30 /100m
      thresholdCyclingDecimal: null,
    });

    expect(res.ok).toBe(true);
    expect(fixture.physiologyUpserts).toHaveLength(1);
    expect(fixture.physiologyUpserts[0]).toMatchObject({
      css_swim_s_per_100m: 90,
    });
    expect(fixture.physiologyUpserts[0]).not.toHaveProperty(
      "threshold_pace_s_per_km",
    );
  });

  it("ciclismo con vatios explícitos: usa esos vatios y NO necesita leer el peso", async () => {
    fixture.bodyWeightKg = 60; // disponible, pero no debería consultarse

    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: BIKE,
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 5.2,
      cyclingWatts: 260,
    });

    expect(res.ok).toBe(true);
    expect(fixture.thresholdsUpserts[0]).toMatchObject({
      threshold_cycling_decimal: 5.2,
    });
    expect(fixture.physiologyUpserts[0]).toMatchObject({ ftp_watts: 260 });
    expect(fixture.athleteReads).toBe(0);
  });

  it("ciclismo sin vatios con peso conocido: deriva W/kg × peso", async () => {
    fixture.bodyWeightKg = 60;

    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: BIKE,
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.2,
    });

    expect(res.ok).toBe(true);
    expect(fixture.athleteReads).toBe(1);
    expect(fixture.physiologyUpserts).toHaveLength(1);
    expect(fixture.physiologyUpserts[0]).toMatchObject({ ftp_watts: 252 });
  });

  it("ciclismo sin vatios y sin peso: guarda el umbral pero NO escribe physiology (no clobbea un ftp_watts previo con null)", async () => {
    fixture.bodyWeightKg = null;

    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: BIKE,
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.2,
    });

    expect(res.ok).toBe(true);
    expect(fixture.thresholdsUpserts).toHaveLength(1);
    expect(fixture.physiologyUpserts).toHaveLength(0);
  });

  it("error en athlete_thresholds: devuelve error y NO intenta el espejo", async () => {
    fixture.thresholdsError = { message: "boom" };

    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 220,
      thresholdCyclingDecimal: null,
    });

    expect(res.ok).toBe(false);
    expect(fixture.physiologyUpserts).toHaveLength(0);
  });

  it("error en el espejo physiology: lo comunica (el coach puede reintentar) — el umbral ya quedó guardado", async () => {
    fixture.physiologyError = { message: "boom" };

    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 220,
      thresholdCyclingDecimal: null,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/TSS/i);
    expect(fixture.thresholdsUpserts).toHaveLength(1);
  });

  it("revalida la ficha ENTERA del atleta (su layout: también PMC y Carga)", async () => {
    await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 220,
      thresholdCyclingDecimal: null,
    });

    const paths = revalidatePathMock.mock.calls.map((c) => c[0] as string);
    // La ficha entera (cabecera y pestañas PMC, Carga…), no solo su página.
    expect(revalidatePathMock).toHaveBeenCalledWith(`/athletes/${ATHLETE}`, "layout");
    expect(paths.some((x) => x.endsWith("/analysis"))).toBe(false);
  });

  it("input inválido (sin ritmo ni W/kg): error de validación, sin escrituras", async () => {
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: null,
    });

    expect(res.ok).toBe(false);
    expect(fixture.thresholdsUpserts).toHaveLength(0);
    expect(fixture.physiologyUpserts).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* El TSS se recalcula al guardar — el aviso ya no miente                      */
/* -------------------------------------------------------------------------- */

describe("upsertAthleteThreshold — recalcula el TSS con el umbral nuevo", () => {
  it("si el espejo escribe, recalcula el TSS de TODAS las actividades y lo cuenta", async () => {
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 220,
      thresholdCyclingDecimal: null,
    });

    expect(backfillMock).toHaveBeenCalledTimes(1);
    expect(backfillMock.mock.calls[0]?.[1]).toBe(ATHLETE);
    expect(backfillMock.mock.calls[0]?.[2]).toEqual({ forceAll: true });
    expect(res).toEqual({
      ok: true,
      data: {
        tss: { estado: "recalculado", actualizadas: 7, sinBase: 1, bloqueadas: 0 },
      },
    });
  });

  it("ciclismo sin peso: el espejo no escribe, NO recalcula y dice por qué", async () => {
    fixture.bodyWeightKg = null;

    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: BIKE,
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.2,
    });

    expect(backfillMock).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data?.tss.estado).toBe("sin_cambio");
  });

  it("si el recálculo revienta, el umbral sigue guardado y se dice que el TSS no", async () => {
    backfillMock.mockRejectedValueOnce(new Error("red caída"));

    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 220,
      thresholdCyclingDecimal: null,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data?.tss).toEqual({ estado: "fallido", motivo: "red caída" });
    expect(fixture.thresholdsUpserts).toHaveLength(1);
  });
});

/* -------------------------------------------------------------------------- */
/* Umbrales con fecha (2026-10-16)                                             */
/* -------------------------------------------------------------------------- */

describe("upsertAthleteThreshold — «vigente desde»", () => {
  const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);

  it("sin fecha (hoy) no mueve nada: la foto de hoy la hace la base sola", async () => {
    const res = await upsertAthleteThreshold({ athleteId: ATHLETE, disciplineId: RUN, thresholdPaceSeconds: 215 });
    expect(res.ok).toBe(true);
    expect(fixture.rpcCalls).toEqual([]);
  });

  it("el test fue hace 3 días: adelanta SOLO la columna del umbral a ese día, y luego recalcula", async () => {
    const desde = hace(3);
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 215,
      vigenteDesde: desde,
    });
    expect(res.ok).toBe(true);
    expect(fixture.rpcCalls).toEqual([
      {
        nombre: "athlete_physiology_fechar",
        args: { p_athlete_id: ATHLETE, p_desde: desde, p_columnas: ["threshold_pace_s_per_km"] },
      },
    ]);
    expect(backfillMock).toHaveBeenCalledTimes(1);
  });

  it("fecha futura: error y NADA escrito", async () => {
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 215,
      vigenteDesde: hace(-5),
    });
    expect(res).toEqual({ ok: false, error: "La fecha de «desde» no puede ser futura." });
    expect(fixture.thresholdsUpserts).toHaveLength(0);
    expect(fixture.physiologyUpserts).toHaveLength(0);
  });

  it("sin la migración (la función no existe) es como hoy: guarda y recalcula", async () => {
    fixture.rpcError = { code: "PGRST202", message: "Could not find the function" };
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 215,
      vigenteDesde: hace(3),
    });
    expect(res.ok).toBe(true);
    expect(backfillMock).toHaveBeenCalledTimes(1);
  });

  it("si no se puede fechar, lo dice (vale desde hoy) y no recalcula a medias", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fixture.rpcError = { code: "42501", message: "no puedes" };
    const res = await upsertAthleteThreshold({
      athleteId: ATHLETE,
      disciplineId: RUN,
      thresholdPaceSeconds: 215,
      vigenteDesde: hace(3),
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/vale desde hoy/);
    expect(backfillMock).not.toHaveBeenCalled();
  });
});

describe("discardThresholdProposal — el número rechazado se corrige también hacia atrás", () => {
  it("la carrera del atleta (3:40, desde la siembra) vuelve al umbral del entrenador en TODO su tramo", async () => {
    fixture.proposal = { proposed_pace_seconds: 220, proposed_cycling_decimal: null };
    fixture.physiologyRow = { ftp_watts: 193, threshold_pace_s_per_km: 220, css_swim_s_per_100m: 70 };
    fixture.thresholdRow = { threshold_pace_seconds: 210, threshold_cycling_decimal: null };
    fixture.fotos = [
      { valid_from: "1900-01-01", ftp_watts: 193, threshold_pace_s_per_km: 220, css_swim_s_per_100m: 70, threshold_hr: null, max_hr: null },
      { valid_from: "2026-10-02", ftp_watts: 193, threshold_pace_s_per_km: 220, css_swim_s_per_100m: 70, threshold_hr: 170, max_hr: null },
    ];

    const res = await discardThresholdProposal({ athleteId: ATHLETE, disciplineId: RUN });

    expect(res.ok).toBe(true);
    expect(fixture.physiologyUpserts[0]).toMatchObject({ threshold_pace_s_per_km: 210 });
    expect(fixture.rpcCalls).toEqual([
      {
        nombre: "athlete_physiology_fechar",
        args: { p_athlete_id: ATHLETE, p_desde: "1900-01-01", p_columnas: ["threshold_pace_s_per_km"] },
      },
    ]);
    expect(backfillMock).toHaveBeenCalledTimes(1);
  });

  it("si el espejo no lleva la propuesta, no toca nada (ni hacia atrás)", async () => {
    fixture.proposal = { proposed_pace_seconds: 220, proposed_cycling_decimal: null };
    fixture.physiologyRow = { ftp_watts: 193, threshold_pace_s_per_km: 210, css_swim_s_per_100m: 70 };
    fixture.thresholdRow = { threshold_pace_seconds: 210, threshold_cycling_decimal: null };
    const res = await discardThresholdProposal({ athleteId: ATHLETE, disciplineId: RUN });
    expect(res.ok).toBe(true);
    expect(fixture.physiologyUpserts).toHaveLength(0);
    expect(fixture.rpcCalls).toEqual([]);
  });
});
