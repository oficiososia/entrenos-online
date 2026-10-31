/**
 * Tests de las actions de la FC (`upsertAthleteHeartRates` y
 * `usarFcDelHistorico`), de punta a punta sobre una base falsa: la action
 * valida y delega en `guardarFc` (`lib/athletes/guardar-fc-core.ts`), que hace
 * el upsert PARCIAL (jamás las columnas espejadas ftp/pace/css, que alimenta
 * `upsertAthleteThreshold`), el historial y el recálculo del TSS.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa, type Fila } from "@/lib/importacion-tp/bd-falsa";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const { revalidatePathMock, requireUserMock, estado } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
  requireUserMock: vi.fn(async () => ({ id: "coach-1" })),
  estado: { bd: null as unknown as { cliente: () => unknown } },
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({ requireCoach: () => requireUserMock(),
  requireCoachPage: () => requireUserMock(),
  getCurrentCoach: () => requireUserMock(),
  requireUser: () => requireUserMock() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => estado.bd.cliente()) }));
vi.mock("@/lib/errores-registro", () => ({ registrarError: vi.fn() }));

import { upsertAthleteHeartRates, usarFcDelHistorico } from "./physiology-actions";

/* -------------------------------------------------------------------------- */
/* Base                                                                        */
/* -------------------------------------------------------------------------- */

const ATLETA = "ath-1";

/** Una sesión de TrainingPeaks que va sola: 1 h a 150 lpm, sin distancia → solo hrTSS. */
const sesionTp = (id: string, dia: string): Fila => ({
  id,
  athlete_id: ATLETA,
  importacion_id: "imp-1",
  workout_day: dia,
  start_date_local: `${dia}T00:00:00+00:00`,
  sport_type: "Run",
  moving_time_s: 3600,
  distance_m: null,
  average_heartrate: 150,
  max_heartrate: 180,
  tss: null,
  if_factor: null,
});

function preparar(fisiologia: Fila | null): BdFalsa {
  const bd = new BdFalsa({
    athletes: [{ id: ATLETA, coach_id: "coach-1" }],
    athlete_physiology: fisiologia ? [{ athlete_id: ATLETA, ...fisiologia }] : [],
    athlete_field_history: [],
    intervals_activities: [],
    trainingpeaks_activities: [sesionTp("tp-1", "2026-03-01"), sesionTp("tp-2", "2026-03-02")],
  });
  estado.bd = bd;
  return bd;
}

beforeEach(() => {
  revalidatePathMock.mockClear();
  requireUserMock.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("upsertAthleteHeartRates — la edición a mano", () => {
  it("guarda FC umbral y máxima con updated_by del entrenador, y RECALCULA el TSS", async () => {
    const bd = preparar(null);
    const res = await upsertAthleteHeartRates({ athleteId: ATLETA, thresholdHr: 170, maxHr: 188 });

    expect(res).toMatchObject({ ok: true, tss: { estado: "recalculado", actualizadas: 2 } });
    expect(bd.filas("athlete_physiology")[0]).toMatchObject({
      athlete_id: ATLETA,
      threshold_hr: 170,
      max_hr: 188,
      updated_by: "coach-1",
    });
    for (const f of bd.filas("trainingpeaks_activities")) expect(Number(f.tss)).toBeCloseTo(77.9, 1);
    expect(revalidatePathMock).toHaveBeenCalledWith(`/athletes/${ATLETA}`, "layout");
  });

  it("el payload NUNCA incluye las columnas espejadas (ftp/pace/css) — upsert parcial sin clobber", async () => {
    const bd = preparar({ ftp_watts: 250, threshold_pace_s_per_km: 220, css_swim_s_per_100m: 70 });
    await upsertAthleteHeartRates({ athleteId: ATLETA, thresholdHr: 168, maxHr: 188 });

    const [upsert] = bd.hechas("upsert", "athlete_physiology");
    expect(Object.keys(upsert.valor as Fila).sort()).toEqual(
      ["athlete_id", "max_hr", "threshold_hr", "updated_at", "updated_by"].sort(),
    );
    expect(bd.filas("athlete_physiology")[0]).toMatchObject({ ftp_watts: 250, threshold_pace_s_per_km: 220, css_swim_s_per_100m: 70 });
  });

  it("null limpia el campo (la FC no tiene otro alimentador)", async () => {
    const bd = preparar({ threshold_hr: 170, max_hr: 190 });
    const res = await upsertAthleteHeartRates({ athleteId: ATLETA, thresholdHr: null, maxHr: null });

    expect(res.ok).toBe(true);
    expect(bd.filas("athlete_physiology")[0]).toMatchObject({ threshold_hr: null, max_hr: null });
  });

  it("FC fuera de rango (30..260) → error de validación, sin escritura", async () => {
    const bd = preparar(null);
    const res = await upsertAthleteHeartRates({ athleteId: ATLETA, thresholdHr: 500, maxHr: null });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/FC umbral/i);
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
  });

  it("«desde» en el futuro → error de validación, sin escritura", async () => {
    const bd = preparar(null);
    const enUnaSemana = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const res = await upsertAthleteHeartRates({ athleteId: ATLETA, thresholdHr: 170, maxHr: null, vigenteDesde: enUnaSemana });

    expect(res).toEqual({ ok: false, error: "La fecha de «desde» no puede ser futura." });
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
  });

  it("atleta no visible para el entrenador (RLS) → error sin escritura", async () => {
    const bd = preparar(null);
    const res = await upsertAthleteHeartRates({ athleteId: "ath-x", thresholdHr: 160, maxHr: 190 });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/no encontrado|permiso/i);
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
  });

  it("error de la base al upsert → ok:false y sin revalidar", async () => {
    const bd = preparar(null);
    bd.fallar("athlete_physiology", "upsert", { message: "boom" });
    const res = await upsertAthleteHeartRates({ athleteId: ATLETA, thresholdHr: 160, maxHr: 190 });

    expect(res.ok).toBe(false);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("usarFcDelHistorico — el botón «Usar»", () => {
  it("guarda, recalcula el TSS de todas sus actividades y lo anota en el historial como entrenador", async () => {
    const bd = preparar(null);
    const res = await usarFcDelHistorico({ athleteId: ATLETA, thresholdHr: 170, maxHr: 188 });

    expect(res).toMatchObject({ ok: true, historialAnotado: true, tss: { estado: "recalculado", actualizadas: 2 } });
    expect(bd.filas("athlete_physiology")[0]).toMatchObject({ threshold_hr: 170, max_hr: 188 });
    for (const f of bd.filas("trainingpeaks_activities")) expect(Number(f.tss)).toBeCloseTo(77.9, 1);
    expect(bd.filas("athlete_field_history")).toEqual([
      expect.objectContaining({ field_name: "threshold_hr", new_value: 170, updated_by_role: "coach", updated_by: "coach-1" }),
      expect.objectContaining({ field_name: "max_hr", new_value: 188, updated_by_role: "coach", updated_by: "coach-1" }),
    ]);
  });

  it("no pisa un valor lleno: con la FC umbral puesta solo guarda la máxima", async () => {
    const bd = preparar({ threshold_hr: 165, max_hr: null });
    const res = await usarFcDelHistorico({ athleteId: ATLETA, thresholdHr: 172, maxHr: 188 });

    expect(res).toMatchObject({ ok: true, guardado: { thresholdHr: 165, maxHr: 188 } });
    expect(bd.filas("athlete_physiology")[0]).toMatchObject({ threshold_hr: 165, max_hr: 188 });
    expect(bd.filas("athlete_field_history").map((f) => f.field_name)).toEqual(["max_hr"]);
  });

  it("con las dos llenas no escribe nada", async () => {
    const bd = preparar({ threshold_hr: 165, max_hr: 190 });
    const res = await usarFcDelHistorico({ athleteId: ATLETA, thresholdHr: 172, maxHr: 188 });

    expect(res.ok).toBe(false);
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("sin nada que usar, ni siquiera pregunta a la base", async () => {
    const bd = preparar(null);
    const res = await usarFcDelHistorico({ athleteId: ATLETA, thresholdHr: null, maxHr: null });

    expect(res.ok).toBe(false);
    expect(bd.consultas).toHaveLength(0);
  });
});
