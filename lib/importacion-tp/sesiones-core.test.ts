import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { BdFalsa } from "./bd-falsa";
import { COLUMNAS_TP } from "./filas";
import {
  estadoDeLaTablaDeSesiones,
  guardarSesiones,
  leerHuellas,
  type SesionAGuardar,
} from "./sesiones-core";
import { CUENTA_VACIA } from "./sesiones";

// Ids y nombres INVENTADOS.
const COACH = "coach-1";
const ATLETA = "atleta-1";
const IMP = "imp-1";

const vacia = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;

/** Una sesión hecha de bici (o lo que se pida). */
const sesion = (orden: number, extra: Record<string, string> = {}): SesionAGuardar => ({
  orden,
  crudo: {
    ...vacia,
    WorkoutDay: "2025-09-14",
    WorkoutType: "Bike",
    Title: "Larga",
    TimeTotalInHours: "2",
    DistanceInMeters: "60000",
    HeartRateAverage: "140",
    PowerAverage: "190",
    Rpe: "6",
    AthleteComments: "Buenas piernas",
    TSS: "120",
    IF: "0.8",
    ...extra,
  },
});

function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    athletes: [
      { id: ATLETA, coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: null },
      { id: "ajeno", coach_id: "otro-coach", first_name: "Bea", last_name: "Soto", email: null },
    ],
    tp_importaciones: [
      { id: IMP, coach_id: COACH, deshecha_at: null },
      { id: "imp-ajena", coach_id: "otro-coach", deshecha_at: null },
      { id: "imp-deshecha", coach_id: COACH, deshecha_at: "2026-10-01T00:00:00Z" },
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

describe("guardarSesiones — escribe lo hecho en la tercera fuente", () => {
  it("inserta cada sesión con su columna de cada cosa, el sello de la importación y la huella con el id REAL del atleta", async () => {
    const bd = baseDeDatos();
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [
      sesion(1),
      sesion(1, { WorkoutDay: "2025-09-15", WorkoutType: "Run", Title: "Rodaje", DistanceInMeters: "10000", TimeTotalInHours: "1", VelocityAverage: "2.78" }),
    ]);
    expect(r).toEqual({ ok: true, ...CUENTA_VACIA, guardadas: 2 });

    const filas = bd.filas("trainingpeaks_activities");
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({
      athlete_id: ATLETA,
      importacion_id: IMP,
      workout_day: "2025-09-14",
      sport_type: "Ride",
      name: "Larga",
      moving_time_s: 7200,
      distance_m: 60000,
      average_heartrate: 140,
      average_watts: 190,
      rpe: 6,
      comentario_atleta: "Buenas piernas",
      tss_tp: 120,
      if_tp: 0.8,
    });
    // Nuestro TSS todavía no existe: lo calcula carga-core.
    expect(filas[0].tss).toBeNull();
    expect(filas[1]).toMatchObject({ sport_type: "Run", average_speed_ms: 2.78 });
    // La huella lleva el id real del atleta, nunca `linea:N`.
    expect(String(filas[0].huella).startsWith(`${ATLETA}|2025-09-14|bike|larga|`)).toBe(true);
    expect(String(filas[0].huella)).not.toContain("linea:");
    // `datos`: la fila entera, solo columnas de la lista firmada.
    expect(Object.keys(filas[0].datos as object)).toHaveLength(45);
  });

  it("solo viajan {orden, crudo}: un Day Off, una fecha ilegible o una fila sin nada hecho ni planificado se descartan, y se cuentan", async () => {
    const bd = baseDeDatos();
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [
      sesion(1),
      sesion(1, { WorkoutDay: "2025-09-16", TimeTotalInHours: "", AthleteComments: "no pude" }), // ni hecha ni planificada
      sesion(1, { WorkoutDay: "2025-09-17", WorkoutType: "Day Off" }),
      sesion(1, { WorkoutDay: "17/09/2025" }), // fecha ilegible
      { orden: 0, crudo: sesion(1).crudo }, // orden inválido
    ]);
    expect(r).toEqual({ ok: true, ...CUENTA_VACIA, guardadas: 1, descartadas: 4 });
    // Sin nada planificado no se toca el corpus (ni se crea el seudónimo).
    expect(bd.consultas.some((c) => c.tabla.startsWith("corpus_"))).toBe(false);
  });

  it("una columna que TP añada mañana NO se guarda", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1, { WeightKg: "70", SleepHours: "7" })]);
    const datos = bd.filas("trainingpeaks_activities")[0].datos as Record<string, string>;
    expect(datos).not.toHaveProperty("WeightKg");
    expect(JSON.stringify(datos)).not.toContain("SleepHours");
  });

  it("un 0 en una medida es «no midió»: se guarda NULL (el 0 queda en `datos`)", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [
      sesion(1, { WorkoutType: "Strength", DistanceInMeters: "0", PowerAverage: "0", HeartRateAverage: "" }),
    ]);
    const fila = bd.filas("trainingpeaks_activities")[0];
    expect(fila).toMatchObject({ sport_type: "WeightTraining", distance_m: null, average_watts: null, average_heartrate: null });
  });
});

describe("guardarSesiones — lo ya importado NUNCA se pisa", () => {
  it("repetir la misma llamada no duplica: todo «ya estaba»", async () => {
    const bd = baseDeDatos();
    const filas = [sesion(1), sesion(1, { WorkoutDay: "2025-09-15" })];
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, filas);
    const segunda = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, filas);
    expect(segunda).toEqual({ ok: true, ...CUENTA_VACIA, yaEstaban: 2 });
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(2);
    expect(bd.hechas("insert", "trainingpeaks_activities")).toHaveLength(1);
  });

  it("si el título/valores cambian pero la huella es la misma, la fila guardada NO se toca", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1, { HeartRateAverage: "140" })]);
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1, { HeartRateAverage: "199", Rpe: "9" })]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 1 });
    expect(bd.filas("trainingpeaks_activities")[0]).toMatchObject({ average_heartrate: 140, rpe: 6 });
    expect(bd.consultas.some((c) => c.tabla === "trainingpeaks_activities" && (c.op === "update" || c.op === "upsert"))).toBe(false);
  });

  it("lo que otra importación ya guardó también cuenta como «ya estaba» y conserva su sello", async () => {
    const bd = baseDeDatos();
    // Se guardó bajo una importación en pie anterior…
    bd.tablas.tp_importaciones.push({ id: "imp-0", coach_id: COACH, deshecha_at: null });
    await guardarSesiones(bd.cliente(), COACH, "imp-0", ATLETA, [sesion(1)]);
    // …y una segunda importación con la misma sesión y otra nueva.
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1), sesion(1, { WorkoutDay: "2025-09-20" })]);
    expect(r).toMatchObject({ ok: true, guardadas: 1, yaEstaban: 1 });
    const sellos = bd.filas("trainingpeaks_activities").map((f) => f.importacion_id);
    expect(sellos.sort()).toEqual(["imp-0", IMP].sort());
  });

  it("dos sesiones del mismo día y título van en trozos distintos y NO chocan (el orden viaja con la fila)", async () => {
    const bd = baseDeDatos();
    // Primera llamada: la sesión 1. Segunda llamada: SOLA la sesión 2 (si el servidor la renumerase, sería «1»).
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1)]);
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(2)]);
    expect(r).toMatchObject({ ok: true, guardadas: 1, yaEstaban: 0 });
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(2);
  });

  it("dos filas con la misma huella en la misma llamada son una", async () => {
    const bd = baseDeDatos();
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1), sesion(1)]);
    expect(r).toMatchObject({ ok: true, guardadas: 1, yaEstaban: 1 });
  });

  it("no lee las huellas de OTRO atleta: la misma sesión de otro atleta es otra sesión", async () => {
    const bd = baseDeDatos();
    bd.tablas.athletes.push({ id: "atleta-2", coach_id: COACH, first_name: "Cleo", last_name: "Vidal", email: null });
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1)]);
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, "atleta-2", [sesion(1)]);
    expect(r).toMatchObject({ ok: true, guardadas: 1, yaEstaban: 0 });
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(2);
  });

  it("PAGINA las huellas que ya hay: con más de 1.000 guardadas ninguna se vuelve a insertar", async () => {
    const bd = baseDeDatos();
    // 1.200 sesiones de días distintos ya guardadas (más de lo que PostgREST devuelve de golpe).
    const ya: SesionAGuardar[] = Array.from({ length: 1200 }, (_, i) =>
      sesion(1, { WorkoutDay: new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), Title: `S${i}` }),
    );
    for (let i = 0; i < ya.length; i += 500) await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, ya.slice(i, i + 500));
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(1200);
    const huellas = await leerHuellas(bd.cliente(), ATLETA);
    expect(huellas.ok && huellas.huellas.size).toBe(1200);
    const otra = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, ya.slice(1100, 1200));
    expect(otra).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 100 });
  });
});

describe("guardarSesiones — el UNIQUE por carrera no es un error", () => {
  it("si otra llamada guarda una sesión entre la lectura y el insert (23505), relee y sigue con las que faltan", async () => {
    const bd = baseDeDatos();
    const real = bd.cliente();
    let llamadasATp = 0;
    // La 1.ª llamada a la tabla es la lectura de huellas; justo antes de la 2.ª (el INSERT)
    // «otra pestaña» guarda la sesión del 14.
    const cliente = {
      from: (tabla: string) => {
        if (tabla === "trainingpeaks_activities" && ++llamadasATp === 2) {
          bd.tablas.trainingpeaks_activities.push({
            id: "tp-otra",
            athlete_id: ATLETA,
            importacion_id: "imp-ajena",
            huella: `${ATLETA}|2025-09-14|bike|larga|1`,
            workout_day: "2025-09-14",
          });
        }
        return real.from(tabla as never);
      },
    } as unknown as SupabaseClient<Database>;

    const r = await guardarSesiones(cliente, COACH, IMP, ATLETA, [sesion(1), sesion(1, { WorkoutDay: "2025-09-15" })]);
    expect(r).toEqual({ ok: true, ...CUENTA_VACIA, guardadas: 1, yaEstaban: 1 });
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(2);
    // La que ya estaba conserva su sello: no se ha pisado.
    expect(bd.filas("trainingpeaks_activities").find((f) => f.id === "tp-otra")?.importacion_id).toBe("imp-ajena");
  });

  it("un 23505 que no se resuelve no hace un bucle: para con el error", async () => {
    const bd = baseDeDatos();
    bd.fallar("trainingpeaks_activities", "insert", { code: "23505", message: "duplicate key" });
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1)]);
    expect(r.ok).toBe(false);
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(0);
  });
});

describe("guardarSesiones — lo que la para antes de escribir nada", () => {
  const sinEscribir = (bd: BdFalsa) => expect(bd.consultas.filter((c) => c.op !== "select")).toEqual([]);

  it("una importación ajena, deshecha o inexistente", async () => {
    for (const [id, texto] of [
      ["imp-ajena", "No encuentro esa importación"],
      ["no-existe", "No encuentro esa importación"],
      ["imp-deshecha", "ya está deshecha"],
    ] as const) {
      const bd = baseDeDatos();
      const r = await guardarSesiones(bd.cliente(), COACH, id, ATLETA, [sesion(1)]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain(texto);
      sinEscribir(bd);
    }
  });

  it("un atleta que no es suyo", async () => {
    const bd = baseDeDatos();
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, "ajeno", [sesion(1)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("No encuentro a ese atleta");
    sinEscribir(bd);
  });

  it("si trainingpeaks_activities no se puede leer (aunque la tabla haya desaparecido): error normal y anotado, sin escribir", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("trainingpeaks_activities");
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1)]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toMatch(/migraci/i);
    expect(console.error).toHaveBeenCalled();
    sinEscribir(bd);
  });

  it("si tp_importaciones no se puede leer (aunque la tabla haya desaparecido): error normal y anotado, sin escribir", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("tp_importaciones");
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1)]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toMatch(/migraci|no encuentro esa importación/i);
    expect(console.error).toHaveBeenCalled();
    sinEscribir(bd);
  });
});

describe("guardarSesiones — cuando algo falla a medias", () => {
  it("el INSERT por trozos de 500: si falla el 2.º, dice cuántas llegó a guardar y que se puede deshacer", async () => {
    const bd = baseDeDatos();
    bd.fallar("trainingpeaks_activities", "insert", { code: "XX000", message: "boom" }, { despues: 1, veces: 1 });
    const muchas = Array.from({ length: 600 }, (_, i) =>
      sesion(1, { WorkoutDay: new Date(Date.UTC(2021, 0, 1 + i)).toISOString().slice(0, 10), Title: `S${i}` }),
    );
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, muchas);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.guardadas).toBe(500);
    expect(r.error).toMatch(/Ya se habían guardado 500.*deshacerla/);
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(500);

    // Reintentar NO duplica: las 500 ya estaban y entran las 100 que faltaban.
    const otra = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, muchas);
    expect(otra).toMatchObject({ ok: true, guardadas: 100, yaEstaban: 500 });
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(600);
  });

  it("un fallo al leer las huellas se dice (no se supone que no hay nada)", async () => {
    const bd = baseDeDatos();
    bd.fallar("trainingpeaks_activities", "select", { code: "XX000", message: "boom" });
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1)]);
    expect(r.ok).toBe(false);
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(0);
  });
});

describe("estadoDeLaTablaDeSesiones", () => {
  it("ok, o un error (también si la tabla desapareciera: se dice, no se apaga en silencio)", async () => {
    const bd = baseDeDatos();
    expect(await estadoDeLaTablaDeSesiones(bd.cliente(), COACH)).toEqual({ estado: "ok" });

    const otra = baseDeDatos();
    otra.fallar("trainingpeaks_activities", "select", { code: "XX000", message: "boom" });
    expect((await estadoDeLaTablaDeSesiones(otra.cliente(), COACH)).estado).toBe("error");

    const ausente = baseDeDatos();
    ausente.ausentes.add("trainingpeaks_activities");
    expect((await estadoDeLaTablaDeSesiones(ausente.cliente(), COACH)).estado).toBe("error");
  });
});

describe("la cascada de la tabla", () => {
  it("borrar la importación o el atleta se lleva sus sesiones", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [sesion(1)]);
    await bd.cliente().from("tp_importaciones").delete().eq("id", IMP);
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(0);
  });
});
