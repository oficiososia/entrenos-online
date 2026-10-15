import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa, type Fila } from "@/lib/importacion-tp/bd-falsa";
import { leerFcDelHistorico } from "./fc-del-historico-queries";
import { proponerFc } from "./fc-del-historico";

// Ids INVENTADOS.
const ATLETA = "atleta-1";

const tp = (n: number, dia: string, maxHr: number | null, sport = "Run"): Fila => ({
  id: `tp-${n}`,
  athlete_id: ATLETA,
  importacion_id: "imp-1",
  workout_day: dia,
  start_date_local: `${dia}T00:00:00+00:00`,
  sport_type: sport,
  moving_time_s: 3600,
  max_heartrate: maxHr,
});

const strava = (id: number, dia: string, maxHr: number | null): Fila => ({
  id,
  athlete_id: ATLETA,
  start_date_local: `${dia}T07:00:00+00:00`,
  sport_type: "Ride",
  moving_time_s: 3600,
  max_heartrate: maxHr,
  matched_assignment_id: null,
  manual_pair: false,
});

/** Un histórico de TrainingPeaks que acaba el 30-jun-2026 (hoy es octubre). */
function historicoImportado(): Fila[] {
  const filas: Fila[] = [];
  const fin = Date.parse("2026-06-30T00:00:00Z");
  for (let i = 0; i < 10; i++) {
    const dia = new Date(fin - i * 20 * 86_400_000).toISOString().slice(0, 10);
    filas.push(tp(i, dia, 190 - i));
  }
  filas.push(tp(50, "2024-01-10", 210)); // 2,5 años antes: fuera de la ventana
  filas.push(tp(51, "2026-06-01", 205, "Swim")); // nado: fuera por el sensor
  filas.push(tp(52, "2026-06-02", null, "WeightTraining")); // sin pulso: no se lee
  return filas;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("leerFcDelHistorico", () => {
  it("lee TrainingPeaks importado: la ventana acaba en su última sesión y la propuesta sale", async () => {
    const bd = new BdFalsa({
      strava_activities: [],
      intervals_activities: [],
      trainingpeaks_activities: historicoImportado(),
    });
    const r = await leerFcDelHistorico(bd.cliente(), ATLETA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ultimaActividad).toBe("2026-06-30T00:00:00+00:00");
    // Las 10 carreras + el nado (con pulso); ni la vieja ni la de fuerza sin pulso.
    expect(r.actividades).toHaveLength(11);
    expect(r.actividades.every((a) => a.maxHeartrate != null)).toBe(true);

    const p = proponerFc({ ...r, ahora: new Date("2026-10-15T10:00:00Z"), sexo: null, actual: { maxHr: null, thresholdHr: null } });
    expect(p).toMatchObject({ disciplina: "carrera", sesiones: 10, maxHr: { estado: "proponer", lpm: 188 }, hasta: "2026-06-30" });
  });

  it("las tres fuentes: lo último puede ser de Strava, y su pulso cuenta", async () => {
    const bd = new BdFalsa({
      strava_activities: [strava(1, "2026-10-10", 170)],
      intervals_activities: [],
      trainingpeaks_activities: historicoImportado(),
    });
    const r = await leerFcDelHistorico(bd.cliente(), ATLETA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ultimaActividad).toBe("2026-10-10T07:00:00+00:00");
    expect(r.actividades.some((a) => a.sportType === "Ride" && a.maxHeartrate === 170)).toBe(true);
  });

  it("sin actividades: ni ventana ni lectura de más", async () => {
    const bd = new BdFalsa({ strava_activities: [], intervals_activities: [], trainingpeaks_activities: [] });
    const r = await leerFcDelHistorico(bd.cliente(), ATLETA);
    expect(r).toEqual({ ok: true, ultimaActividad: null, actividades: [] });
  });

  it("un fallo de lectura se devuelve: no es «no hay histórico»", async () => {
    const bd = new BdFalsa({ strava_activities: [], intervals_activities: [], trainingpeaks_activities: historicoImportado() });
    bd.fallar("trainingpeaks_activities", "select", { message: "boom" });
    const r = await leerFcDelHistorico(bd.cliente(), ATLETA);
    expect(r.ok).toBe(false);
  });
});
