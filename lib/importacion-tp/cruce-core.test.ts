import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "./bd-falsa";
import { leerCruce } from "./cruce-core";
import { COLUMNAS_TP } from "./filas";
import { guardarSesiones } from "./sesiones-core";

// Ids y nombres INVENTADOS.
const COACH = "coach-1";

const vacia = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;
const sesion = (dia: string) => ({
  orden: 1,
  crudo: { ...vacia, WorkoutDay: dia, WorkoutType: "Run", Title: "Rodaje", TimeTotalInHours: "1", HeartRateAverage: "150" },
});

function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    athletes: [
      { id: "a1", coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: null },
      { id: "a2", coach_id: COACH, first_name: "Bea", last_name: "Soto", email: null },
      { id: "ajeno", coach_id: "otro", first_name: "Cleo", last_name: "Vidal", email: null },
    ],
    tp_importaciones: [{ id: "imp-1", coach_id: COACH, deshecha_at: null }],
    athlete_physiology: [{ athlete_id: "a1", ftp_watts: 250, threshold_hr: 170 }],
    strava_activities: [
      { id: 1, athlete_id: "a1", start_date_local: "2026-04-02T07:05:00+00:00", sport_type: "Run", moving_time_s: 3600 },
      { id: 2, athlete_id: "a1", start_date_local: "2026-01-02T07:05:00+00:00", sport_type: "Run", moving_time_s: 3600 }, // fuera del rango
    ],
    intervals_activities: [
      // La misma sesión de Strava #1 por intervals.icu: UN solo grupo.
      { id: "i1", athlete_id: "a1", source: "COROS", start_date_local: "2026-04-02T07:00:00", type: "Run", moving_time_s: 3590, matched_strava_id: null },
      // Otra, solo en intervals.icu.
      { id: "i2", athlete_id: "a1", source: "GARMIN_CONNECT", start_date_local: "2026-04-05T18:00:00", type: "Ride", moving_time_s: 5400, matched_strava_id: null },
    ],
    trainingpeaks_activities: [],
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("leerCruce — lo que cada atleta ya tiene", () => {
  it("sus sesiones vivas del rango (una por sesión, con la prioridad Strava → intervals.icu), sus huellas y sus umbrales", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, "imp-1", "a1", [sesion("2026-03-01")]);
    const r = await leerCruce(bd.cliente(), COACH, ["a1", "a2"], "2026-03-01", "2026-04-30");
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const a1 = r.atletas.find((a) => a.atletaId === "a1")!;
    // La #2 de Strava (enero) queda fuera del rango; la #1 y la i1 son UNA sesión; la i2 es otra.
    // (el orden no importa: `emparejarTp` reparte globalmente)
    expect([...a1.vivas].sort((x, y) => x.dia.localeCompare(y.dia))).toEqual([
      { dia: "2026-04-02", deporte: "Run", duracionS: 3600, conPotencia: false },
      { dia: "2026-04-05", deporte: "Ride", duracionS: 5400, conPotencia: false },
    ]);
    expect(a1.huellas).toHaveLength(1);
    expect(a1.huellas[0]).toContain("a1|2026-03-01|run|rodaje|");
    expect(a1.umbrales).toMatchObject({ ftpWatts: 250, thresholdHr: 170, maxHr: null });

    const a2 = r.atletas.find((a) => a.atletaId === "a2")!;
    expect(a2).toMatchObject({ vivas: [], huellas: [] });
    expect(a2.umbrales).toMatchObject({ ftpWatts: null, thresholdHr: null });
  });

  it("las huellas de lo planificado (corpus) vuelven con el id del ATLETA, nunca con su seudónimo", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, "imp-1", "a1", [
      { orden: 1, crudo: { ...vacia, WorkoutDay: "2026-03-05", WorkoutType: "Bike", Title: "Plan", PlannedDuration: "2" } },
    ]);
    const perfilId = String(bd.filas("corpus_perfiles")[0].id);
    const r = await leerCruce(bd.cliente(), COACH, ["a1", "a2"], "2026-03-01", "2026-04-30");
    if (!r.ok) throw new Error(r.error);
    expect(r.atletas.find((a) => a.atletaId === "a1")?.huellasPlanificadas).toEqual(["a1|2026-03-05|bike|plan|1"]);
    expect(r.atletas.find((a) => a.atletaId === "a2")?.huellasPlanificadas).toEqual([]);
    expect(JSON.stringify(r)).not.toContain(perfilId);
  });

  it("si el corpus no se puede leer (migración sin aplicar): se DICE, no «nada planificado»", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("corpus_identidad");
    const r = await leerCruce(bd.cliente(), COACH, ["a1"], "2026-03-01", "2026-04-30");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).not.toMatch(/migraci/i);
    expect(console.error).toHaveBeenCalled();
  });

  it("solo LEE: ninguna escritura", async () => {
    const bd = baseDeDatos();
    await leerCruce(bd.cliente(), COACH, ["a1"], "2026-03-01", "2026-04-30");
    expect(bd.consultas.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("un atleta que no es suyo para la lectura entera", async () => {
    const bd = baseDeDatos();
    const r = await leerCruce(bd.cliente(), COACH, ["a1", "ajeno"], "2026-03-01", "2026-04-30");
    expect(r).toMatchObject({ ok: false });
    expect(bd.hechas("select", "strava_activities")).toHaveLength(0);
  });

  it("si la tabla de TrainingPeaks no se puede leer (aunque haya desaparecido): se DICE, no «nada importado»", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("trainingpeaks_activities");
    const r = await leerCruce(bd.cliente(), COACH, ["a1"], "2026-03-01", "2026-04-30");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).not.toMatch(/migraci/i);
    expect(console.error).toHaveBeenCalled();
  });

  it("un fallo al leer lo vivo se DICE (nada de «no tiene sesiones»)", async () => {
    const bd = baseDeDatos();
    bd.fallar("strava_activities", "select", { code: "57014", message: "statement timeout" });
    const r = await leerCruce(bd.cliente(), COACH, ["a1"], "2026-03-01", "2026-04-30");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Strava e intervals\.icu de Ana Muestra.*reintenta/);
  });

  it("un fallo al leer las huellas se dice", async () => {
    const bd = baseDeDatos();
    bd.fallar("trainingpeaks_activities", "select", { code: "XX000", message: "boom" });
    const r = await leerCruce(bd.cliente(), COACH, ["a1"], "2026-03-01", "2026-04-30");
    expect(r.ok).toBe(false);
  });

  it("sin atletas no lee nada; los repetidos cuentan una vez", async () => {
    const bd = baseDeDatos();
    expect(await leerCruce(bd.cliente(), COACH, [], "2026-03-01", "2026-04-30")).toEqual({ ok: true, atletas: [] });
    const r = await leerCruce(bd.cliente(), COACH, ["a2", "a2"], "2026-03-01", "2026-04-30");
    expect(r.ok && r.atletas).toHaveLength(1);
  });
});

describe("leerCruce — con ficheros de entreno (.FIT)", () => {
  it("de los que traen ficheros: sus sesiones de TrainingPeaks del rango, por huella, y cuáles tienen ya su potencia", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, "imp-1", "a1", [sesion("2026-03-01"), sesion("2026-03-02")]);
    const conPotencia = bd.filas("trainingpeaks_activities")[0];
    bd.tablas.trainingpeaks_mmp = [{ actividad_id: conPotencia.id, importacion_id: "imp-1", mmp: { "5": 400 } }];

    const r = await leerCruce(bd.cliente(), COACH, ["a1", "a2"], "2026-03-01", "2026-04-30", ["a1"]);
    if (!r.ok) throw new Error(r.error);
    const a1 = r.atletas.find((a) => a.atletaId === "a1")!;
    expect(a1.sesionesTp?.map((s) => [s.dia, s.deporte, s.duracionS, s.conPotencia])).toEqual([
      ["2026-03-01", "Run", 3600, true],
      ["2026-03-02", "Run", 3600, false],
    ]);
    expect(a1.sesionesTp?.[0].huella).toBe(conPotencia.huella);
    // Su id interno (`tp-…`) no viaja: la pantalla las conoce por la huella.
    expect(JSON.stringify(a1.sesionesTp)).not.toContain(String(conPotencia.id));
    // Quien no trae ficheros de entreno no lo pide (ni toca la tabla de la potencia por él).
    expect(r.atletas.find((a) => a.atletaId === "a2")?.sesionesTp).toBeUndefined();
  });

  it("sin la tabla de la potencia (migración sin aplicar): se DICE por el camino normal, no «ninguna tiene potencia»", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, "imp-1", "a1", [sesion("2026-03-01")]);
    bd.ausentes.add("trainingpeaks_mmp");
    const r = await leerCruce(bd.cliente(), COACH, ["a1"], "2026-03-01", "2026-04-30", ["a1"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/potencia/);
    expect(console.error).toHaveBeenCalled();
  });

  it("un import solo de CSV no pregunta por la potencia (aunque la tabla no exista)", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("trainingpeaks_mmp");
    const r = await leerCruce(bd.cliente(), COACH, ["a1"], "2026-03-01", "2026-04-30");
    expect(r.ok).toBe(true);
    expect(bd.hechas("select", "trainingpeaks_mmp")).toHaveLength(0);
  });
});
