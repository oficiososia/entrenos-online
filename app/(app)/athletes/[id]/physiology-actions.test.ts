/**
 * Tests de `upsertAthleteHeartRates` (panel unificado de umbrales, Hallazgo
 * #8 Review 2.0): el bloque FC escribe SOLO threshold_hr/max_hr en
 * `athlete_physiology` — jamás las columnas espejadas (ftp/pace/css), que
 * alimenta `upsertAthleteThreshold`.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const requireUserMock = vi.fn(async () => ({ id: "coach-1" }));
vi.mock("@/lib/auth", () => ({
  requireUser: () => requireUserMock(),
}));

interface Fixture {
  /** null → el atleta no existe / no es del coach (RLS lo oculta). */
  athleteRow: { id: string } | null;
  upsertError: { message: string } | null;
  upserts: Array<Record<string, unknown>>;
}

function emptyFixture(): Fixture {
  return {
    athleteRow: { id: "ath-1" },
    upsertError: null,
    upserts: [],
  };
}

let fixture: Fixture = emptyFixture();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from(table: string) {
      if (table === "athletes") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({ data: fixture.athleteRow, error: null }),
            }),
          }),
        };
      }
      if (table === "athlete_physiology") {
        return {
          upsert: (values: Record<string, unknown>) => {
            fixture.upserts.push(values);
            return Promise.resolve({ error: fixture.upsertError });
          },
        };
      }
      throw new Error(`Tabla inesperada en el test: ${table}`);
    },
  })),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (después de los mocks)                                    */
/* -------------------------------------------------------------------------- */

import { upsertAthleteHeartRates } from "./physiology-actions";

beforeEach(() => {
  fixture = emptyFixture();
  requireUserMock.mockClear();
  requireUserMock.mockResolvedValue({ id: "coach-1" });
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("upsertAthleteHeartRates", () => {
  it("guarda FC umbral y FC máxima con updated_by del coach", async () => {
    const res = await upsertAthleteHeartRates({
      athleteId: "ath-1",
      thresholdHr: 168,
      maxHr: 188,
    });

    expect(res.ok).toBe(true);
    expect(fixture.upserts).toHaveLength(1);
    expect(fixture.upserts[0]).toMatchObject({
      athlete_id: "ath-1",
      threshold_hr: 168,
      max_hr: 188,
      updated_by: "coach-1",
    });
  });

  it("el payload NUNCA incluye las columnas espejadas (ftp/pace/css) — upsert parcial sin clobber", async () => {
    await upsertAthleteHeartRates({
      athleteId: "ath-1",
      thresholdHr: 168,
      maxHr: 188,
    });

    const keys = Object.keys(fixture.upserts[0]).sort();
    expect(keys).toEqual(
      ["athlete_id", "max_hr", "threshold_hr", "updated_at", "updated_by"].sort(),
    );
  });

  it("null limpia el campo (la FC no tiene otro alimentador)", async () => {
    const res = await upsertAthleteHeartRates({
      athleteId: "ath-1",
      thresholdHr: null,
      maxHr: null,
    });

    expect(res.ok).toBe(true);
    expect(fixture.upserts[0]).toMatchObject({
      threshold_hr: null,
      max_hr: null,
    });
  });

  it("FC fuera de rango (30..260) → error de validación, sin escritura", async () => {
    const res = await upsertAthleteHeartRates({
      athleteId: "ath-1",
      thresholdHr: 500,
      maxHr: null,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/FC umbral/i);
    expect(fixture.upserts).toHaveLength(0);
  });

  it("atleta no visible para el coach (RLS) → error sin escritura", async () => {
    fixture.athleteRow = null;

    const res = await upsertAthleteHeartRates({
      athleteId: "ath-x",
      thresholdHr: 160,
      maxHr: 190,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/no encontrado|permiso/i);
    expect(fixture.upserts).toHaveLength(0);
  });

  it("error de la DB al upsert → lo propaga como ok:false", async () => {
    fixture.upsertError = { message: "boom" };

    const res = await upsertAthleteHeartRates({
      athleteId: "ath-1",
      thresholdHr: 160,
      maxHr: 190,
    });

    expect(res.ok).toBe(false);
  });
});
