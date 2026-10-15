import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { registrarErrorMock } = vi.hoisted(() => ({ registrarErrorMock: vi.fn() }));
vi.mock("@/lib/errores-registro", () => ({ registrarError: registrarErrorMock }));

import { BdFalsa, type Fila } from "@/lib/importacion-tp/bd-falsa";
import { guardarFc } from "./guardar-fc-core";

// Ids INVENTADOS.
const COACH = "coach-1";
const ATLETA = "atleta-1";

/** Una sesión de TrainingPeaks (va sola): 1 h de carrera a 150 lpm, sin distancia → solo hrTSS. */
const tp = (id: string, dia: string): Fila => ({
  id,
  athlete_id: ATLETA,
  importacion_id: "imp-1",
  workout_day: dia,
  start_date_local: `${dia}T00:00:00+00:00`,
  sport_type: "Run",
  moving_time_s: 3600,
  distance_m: null,
  average_heartrate: 150,
  max_heartrate: 182,
  tss: null,
  if_factor: null,
});

/** Una de Strava con un TSS viejo: con `forceAll` se recalcula también. */
const strava = (id: number, dia: string): Fila => ({
  id,
  athlete_id: ATLETA,
  start_date_local: `${dia}T07:00:00+00:00`,
  sport_type: "Run",
  moving_time_s: 3600,
  distance_m: null,
  average_heartrate: 160,
  max_heartrate: 185,
  tss: 10,
  if_factor: 0.3,
  matched_assignment_id: null,
  manual_pair: false,
});

function baseDeDatos(fisiologia: Fila | null): BdFalsa {
  return new BdFalsa({
    athletes: [{ id: ATLETA, coach_id: COACH, first_name: "Ana", last_name: "Muestra" }],
    athlete_physiology: fisiologia ? [{ athlete_id: ATLETA, ...fisiologia }] : [],
    athlete_field_history: [],
    strava_activities: [strava(101, "2026-09-01")],
    intervals_activities: [],
    trainingpeaks_activities: [tp("tp-1", "2026-03-01"), tp("tp-2", "2026-03-02")],
  });
}

const fisio = (bd: BdFalsa) => bd.filas("athlete_physiology")[0];

beforeEach(() => {
  registrarErrorMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("guardarFc · «Usar» la FC del histórico (solo-vacios)", () => {
  it("ficha vacía: guarda las dos, lo anota como entrenador y recalcula el TSS de TODAS (las de TrainingPeaks pasan a hrTSS)", async () => {
    // Con FTP: el upsert es PARCIAL y no lo toca.
    const bd = baseDeDatos({ ftp_watts: 250, threshold_hr: null, max_hr: null });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 170 },
      modo: "solo-vacios",
    });

    expect(r).toMatchObject({ ok: true, guardado: { maxHr: 190, thresholdHr: 170 }, historialAnotado: true });
    expect(fisio(bd)).toMatchObject({ ftp_watts: 250, threshold_hr: 170, max_hr: 190, updated_by: COACH });

    expect(bd.filas("athlete_field_history")).toEqual([
      expect.objectContaining({ athlete_id: ATLETA, field_name: "threshold_hr", old_value: null, new_value: 170, updated_by: COACH, updated_by_role: "coach" }),
      expect.objectContaining({ athlete_id: ATLETA, field_name: "max_hr", old_value: null, new_value: 190, updated_by: COACH, updated_by_role: "coach" }),
    ]);

    // Todas las fuentes, sin `soloFuente`: también la de Strava, que ya tenía TSS.
    if (!r.ok) return;
    expect(r.tss).toEqual({ estado: "recalculado", actualizadas: 3, sinBase: 0, bloqueadas: 0 });
    for (const f of bd.filas("trainingpeaks_activities")) {
      expect(Number(f.tss)).toBeCloseTo(77.9, 1); // (150/170)² × 100
    }
    expect(Number(bd.filas("strava_activities")[0].tss)).toBeCloseTo(88.6, 1); // (160/170)² × 100
  });

  it("no pisa: con la FC umbral ya puesta guarda solo la máxima (y la máxima sola no mueve el TSS)", async () => {
    const bd = baseDeDatos({ threshold_hr: 165, max_hr: null });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 172 },
      modo: "solo-vacios",
    });

    expect(r).toMatchObject({ ok: true, guardado: { maxHr: 190, thresholdHr: 165 } });
    expect(fisio(bd)).toMatchObject({ threshold_hr: 165, max_hr: 190 });
    expect(bd.filas("athlete_field_history").map((f) => f.field_name)).toEqual(["max_hr"]);
    if (!r.ok) return;
    expect(r.tss.estado).toBe("sin_cambio");
    expect(bd.hechas("update", "trainingpeaks_activities")).toHaveLength(0);
    expect(bd.hechas("update", "strava_activities")).toHaveLength(0);
  });

  it("todo lleno (lo puso alguien entre medias): no escribe nada", async () => {
    const bd = baseDeDatos({ threshold_hr: 165, max_hr: 188 });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 172 },
      modo: "solo-vacios",
    });
    expect(r.ok).toBe(false);
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
    expect(bd.filas("athlete_field_history")).toHaveLength(0);
  });

  it("un umbral que quedaría por encima de la máxima guardada no se guarda", async () => {
    const bd = baseDeDatos({ threshold_hr: null, max_hr: 175 });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 180 },
      modo: "solo-vacios",
    });
    expect(r.ok).toBe(false);
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
  });
});

describe("guardarFc · edición a mano (escribir)", () => {
  it("cambiar la FC umbral recalcula el TSS: antes había que pulsar «Recalcular TSS»", async () => {
    const bd = baseDeDatos({ threshold_hr: 160, max_hr: 190 });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 170 },
      modo: "escribir",
    });
    expect(r).toMatchObject({ ok: true, tss: { estado: "recalculado", actualizadas: 3 } });
    expect(bd.filas("athlete_field_history")).toEqual([
      expect.objectContaining({ field_name: "threshold_hr", old_value: 160, new_value: 170 }),
    ]);
  });

  it("vaciar un campo lo vacía y no deja fila de historial (new_value es NOT NULL)", async () => {
    const bd = baseDeDatos({ threshold_hr: 170, max_hr: 190 });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: null, thresholdHr: 170 },
      modo: "escribir",
    });
    expect(r).toMatchObject({ ok: true, tss: { estado: "sin_cambio" } });
    expect(fisio(bd)).toMatchObject({ threshold_hr: 170, max_hr: null });
    expect(bd.filas("athlete_field_history")).toHaveLength(0);
  });

  it("sin cambios no escribe nada", async () => {
    const bd = baseDeDatos({ threshold_hr: 170, max_hr: 190 });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 170 },
      modo: "escribir",
    });
    expect(r).toMatchObject({ ok: true, tss: { estado: "sin_cambio" } });
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
  });
});

describe("guardarFc · fallos", () => {
  it("si no se puede leer lo guardado, no escribe a ciegas", async () => {
    const bd = baseDeDatos(null);
    bd.fallar("athlete_physiology", "select", { message: "boom" });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 170 },
      modo: "solo-vacios",
    });
    expect(r.ok).toBe(false);
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
  });

  it("un atleta que no es suyo (la RLS no lo deja ver) no se toca", async () => {
    const bd = baseDeDatos(null);
    const r = await guardarFc(bd.cliente(), {
      athleteId: "otro-atleta",
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 170 },
      modo: "solo-vacios",
    });
    expect(r).toEqual({ ok: false, error: "Atleta no encontrado o sin permiso." });
    expect(bd.hechas("upsert", "athlete_physiology")).toHaveLength(0);
  });

  it("si el historial falla, la FC queda guardada y se dice (y se registra)", async () => {
    const bd = baseDeDatos(null);
    bd.fallar("athlete_field_history", "insert", { message: "boom" });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 170 },
      modo: "solo-vacios",
    });
    expect(r).toMatchObject({ ok: true, historialAnotado: false });
    expect(fisio(bd)).toMatchObject({ threshold_hr: 170, max_hr: 190 });
    expect(registrarErrorMock).toHaveBeenCalledWith("atletas.historial_fc", expect.anything(), expect.anything());
  });

  it("si falla el upsert, error y ni historial ni recálculo", async () => {
    const bd = baseDeDatos(null);
    bd.fallar("athlete_physiology", "upsert", { message: "boom" });
    const r = await guardarFc(bd.cliente(), {
      athleteId: ATLETA,
      userId: COACH,
      valores: { maxHr: 190, thresholdHr: 170 },
      modo: "solo-vacios",
    });
    expect(r).toEqual({ ok: false, error: "No hemos podido guardar la FC." });
    expect(bd.filas("athlete_field_history")).toHaveLength(0);
    expect(bd.hechas("update", "trainingpeaks_activities")).toHaveLength(0);
  });
});
