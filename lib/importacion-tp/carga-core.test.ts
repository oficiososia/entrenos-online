import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "./bd-falsa";
import { calcularCarga } from "./carga-core";
import { COLUMNAS_TP } from "./filas";
import { guardarSesiones, type SesionAGuardar } from "./sesiones-core";

// Ids y nombres INVENTADOS.
const COACH = "coach-1";
const ATLETA = "atleta-1";
const IMP = "imp-1";

const vacia = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;
const carrera = (dia: string, extra: Record<string, string> = {}): SesionAGuardar => ({
  orden: 1,
  crudo: { ...vacia, WorkoutDay: dia, WorkoutType: "Run", Title: `Rodaje ${dia}`, TimeTotalInHours: "1", HeartRateAverage: "150", DistanceInMeters: "10000", ...extra },
});

/** Una sesión viva (intervals.icu). */
const viva = (id: number, dia: string, over: Record<string, unknown> = {}) => ({
  id: `i${id}`,
  source: "GARMIN_CONNECT",
  athlete_id: ATLETA,
  start_date_local: `${dia}T07:00:00+00:00`,
  type: "Run",
  moving_time_s: 3600,
  distance_m: 10000,
  average_heartrate: 150,
  tss: null,
  matched_assignment_id: null,
  manual_pair: false,
  ...over,
});

function baseDeDatos(umbrales: Record<string, unknown> | null = { threshold_hr: 170 }): BdFalsa {
  return new BdFalsa({
    athletes: [{ id: ATLETA, coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: null }],
    tp_importaciones: [
      { id: IMP, coach_id: COACH, deshecha_at: null },
      { id: "imp-2", coach_id: COACH, deshecha_at: null },
    ],
    athlete_physiology: umbrales ? [{ athlete_id: ATLETA, ...umbrales }] : [],
    intervals_activities: [],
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

describe("calcularCarga — el TSS de las que van solas", () => {
  it("con FC umbral y pulso: NUESTRO TSS se guarda en la fila de TrainingPeaks, y la cuenta lo dice", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [carrera("2026-03-01"), carrera("2026-03-02")]);
    const r = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(r).toEqual({ ok: true, guardadas: 2, fundidas: 0, solas: 2, conTss: 2, sinTss: [], bloqueadas: 0 });
    for (const f of bd.filas("trainingpeaks_activities")) {
      // hrTSS: 1 h a 150 de 170 → IF 0,882 → TSS 77,9.
      expect(Number(f.tss)).toBeCloseTo(77.9, 1);
      expect(Number(f.if_factor)).toBeCloseTo(0.882, 3);
      // El TSS de TrainingPeaks (referencia) no se ha movido.
      expect(f.tss_tp).toBeNull();
    }
  });

  it("sin umbrales: ninguna tiene TSS, y dice cuál falta (no un CTL de cero a secas)", async () => {
    const bd = baseDeDatos(null);
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [carrera("2026-03-01"), carrera("2026-03-02"), carrera("2026-03-03", { WorkoutType: "Strength", HeartRateAverage: "" })]);
    const r = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(r).toMatchObject({ ok: true, guardadas: 3, solas: 3, conTss: 0, bloqueadas: 0 });
    if (!r.ok) return;
    expect(r.sinTss).toEqual([
      { motivo: "falta ritmo umbral o FC umbral", n: 2 },
      { motivo: "la fuerza no suma TSS", n: 1 },
    ]);
    // Se guarda el vacío con su porqué (28-oct-2026), nunca un TSS.
    expect(bd.hechas("update", "trainingpeaks_activities")).toHaveLength(3);
    for (const f of bd.filas("trainingpeaks_activities")) expect(f.tss ?? null).toBeNull();
    expect(bd.filas("trainingpeaks_activities").map((f) => f.carga_motivo).sort()).toEqual([
      "falta ritmo umbral o FC umbral",
      "falta ritmo umbral o FC umbral",
      "la fuerza no suma TSS",
    ]);
  });

  it("una fundida con la viva NO se escribe: su fila viva queda exactamente como estaba (aunque no tenga TSS)", async () => {
    const bd = baseDeDatos();
    bd.tablas.intervals_activities.push(viva(77, "2026-03-01"));
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [carrera("2026-03-01"), carrera("2026-03-02")]);
    const r = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(r).toMatchObject({ ok: true, guardadas: 2, fundidas: 1, solas: 1, conTss: 1 });
    // Ninguna escritura fuera de la tabla de TrainingPeaks.
    const fuera = bd.consultas.filter((c) => c.op !== "select" && c.tabla !== "trainingpeaks_activities");
    expect(fuera.filter((c) => c.tabla === "intervals_activities")).toEqual([]);
    expect(bd.filas("intervals_activities")[0].tss).toBeNull();
  });

  it("solo cuenta las de ESTA importación: las de otra del mismo atleta no se mezclan", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, "imp-2", ATLETA, [carrera("2026-02-01")]);
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [carrera("2026-03-01")]);
    const r = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(r).toMatchObject({ ok: true, guardadas: 1, solas: 1, conTss: 1 });
  });

  it("es idempotente: una segunda llamada no vuelve a escribir lo que ya tiene TSS", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [carrera("2026-03-01")]);
    await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    const escrituras = bd.hechas("update", "trainingpeaks_activities").length;
    const otra = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(otra).toMatchObject({ ok: true, conTss: 1 });
    expect(bd.hechas("update", "trainingpeaks_activities")).toHaveLength(escrituras);
  });

  it("un UPDATE que la RLS deja en cero filas se cuenta como bloqueado y se dice como motivo aparte", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [carrera("2026-03-01")]);
    const real = bd.cliente();
    // El UPDATE «funciona» pero no toca nada (PostgREST responde 204 con cero filas).
    const cliente = {
      from: (t: string) => {
        const q = real.from(t as never) as unknown as Record<string, (...a: unknown[]) => unknown>;
        if (t !== "trainingpeaks_activities") return q;
        return new Proxy(q, {
          get: (obj, prop) =>
            prop === "update" ? () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }) : obj[prop as string],
        });
      },
    } as unknown as ReturnType<BdFalsa["cliente"]>;
    const r = await calcularCarga(cliente, COACH, IMP, ATLETA);
    expect(r).toMatchObject({ ok: true, solas: 1, conTss: 0, bloqueadas: 1 });
    if (r.ok) expect(r.sinTss).toEqual([{ motivo: "no se ha podido guardar el TSS (permisos)", n: 1 }]);
  });

  it("sin sesiones de esta importación: ceros, sin tocar nada", async () => {
    const bd = baseDeDatos();
    const r = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(r).toEqual({ ok: true, guardadas: 0, fundidas: 0, solas: 0, conTss: 0, sinTss: [], bloqueadas: 0 });
    expect(bd.consultas.filter((c) => c.op !== "select")).toEqual([]);
  });
});

describe("calcularCarga — lo que la para", () => {
  it("una importación ajena o un atleta ajeno", async () => {
    const bd = baseDeDatos();
    bd.tablas.tp_importaciones.push({ id: "imp-x", coach_id: "otro", deshecha_at: null });
    bd.tablas.athletes.push({ id: "ajeno", coach_id: "otro", first_name: "B", last_name: "S", email: null });
    expect((await calcularCarga(bd.cliente(), COACH, "imp-x", ATLETA)).ok).toBe(false);
    expect((await calcularCarga(bd.cliente(), COACH, IMP, "ajeno")).ok).toBe(false);
  });

  it("si la tabla de sesiones no se puede leer (aunque haya desaparecido): error normal y anotado, no «0 sesiones»", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("trainingpeaks_activities");
    const r = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toMatch(/migraci/i);
    expect(console.error).toHaveBeenCalled();
  });

  it("un fallo al leer las actividades se dice (no «0 con TSS»)", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [carrera("2026-03-01")]);
    bd.fallar("intervals_activities", "select", { code: "57014", message: "statement timeout" });
    const r = await calcularCarga(bd.cliente(), COACH, IMP, ATLETA);
    expect(r.ok).toBe(false);
  });
});
