/**
 * LO PLANIFICADO → CORPUS, en la MISMA pasada que lo hecho (`guardarSesiones`),
 * contra la base falsa (que respeta las CHECK y los permisos de la migración
 * 20261015090000). La RLS del corpus la prueba `lib/corpus/migracion-corpus.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { BdFalsa } from "./bd-falsa";
import { COLUMNAS_TP } from "./filas";
import { huellasPlanificadasDelAtleta } from "./planificadas-core";
import { guardarSesiones, type SesionAGuardar } from "./sesiones-core";

// Ids, nombres y emails INVENTADOS.
const COACH = "coach-1";
const ATLETA = "atleta-1";
const IMP = "imp-1";

const vacia = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;

/** Una fila planificada Y hecha, con todo lo ejecutado que NUNCA debe llegar al corpus. */
const fila = (dia: string, extra: Record<string, string> = {}, orden = 1): SesionAGuardar => ({
  orden,
  crudo: {
    ...vacia,
    WorkoutDay: dia,
    WorkoutType: "Bike",
    Title: "Larga",
    WorkoutDescription: "3x(10' Z3 r=5')\nvuelta suave",
    PlannedDuration: "2",
    PlannedDistanceInMeters: "60000",
    TimeTotalInHours: "2.1",
    DistanceInMeters: "61000",
    HeartRateAverage: "141",
    AthleteComments: "Piernas duras",
    CoachComments: "Bien llevado",
    Rpe: "7",
    Feeling: "3",
    ...extra,
  },
});
/** Solo planificada (sin nada hecho). */
const soloPlan = (dia: string, extra: Record<string, string> = {}, orden = 1) =>
  fila(dia, { TimeTotalInHours: "", DistanceInMeters: "", HeartRateAverage: "", AthleteComments: "", Rpe: "", Feeling: "", ...extra }, orden);

function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    athletes: [
      {
        id: ATLETA,
        coach_id: COACH,
        first_name: "Ana",
        last_name: "Muestra",
        email: "ana@ejemplo.test",
        weekly_hours_target: 8,
        min_weekly_hours: 6,
        max_weekly_hours: 10,
        available_days: [1, 2, 4, 6],
        performance_limiter_swim: null,
        performance_limiter_bike: "strength",
        performance_limiter_run: "none",
        // Lo que devuelve el embed de niveles de PostgREST.
        athlete_discipline_levels: [
          { disciplines: { code: "natacion" }, athlete_levels: { n: 6 } },
          { disciplines: { code: "ciclismo" }, athlete_levels: { n: 4 } },
        ],
      },
    ],
    tp_importaciones: [
      { id: IMP, coach_id: COACH, deshecha_at: null },
      { id: "imp-2", coach_id: COACH, deshecha_at: null },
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

describe("guardarSesiones — lo planificado va al corpus en la MISMA pasada", () => {
  it("lo hecho a trainingpeaks_activities y lo planificado a corpus_sesiones: las 6 columnas, el sello y la huella del SEUDÓNIMO", async () => {
    const bd = baseDeDatos();
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [fila("2025-09-14")]);
    expect(r).toMatchObject({ ok: true, guardadas: 1, yaEstaban: 0, planificadas: 1, planificadasYaEstaban: 0, temporadas: ["2025-07-01"] });
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(1);

    // El seudónimo: un perfil del entrenador y su identidad, la ÚNICA unión con el atleta.
    const [perfil] = bd.filas("corpus_perfiles");
    expect(perfil).toMatchObject({ coach_id: COACH });
    expect(bd.filas("corpus_identidad")).toEqual([expect.objectContaining({ perfil_id: perfil.id, athlete_id: ATLETA })]);

    const [s] = bd.filas("corpus_sesiones");
    expect(Object.keys(s).sort()).toEqual(
      [
        "created_at",
        "descripcion",
        "distancia_planificada_m",
        "duracion_planificada_h",
        "huella",
        "id",
        "importacion_id",
        "perfil_id",
        "tipo",
        "titulo",
        "workout_day",
      ].sort(),
    );
    expect(s).toMatchObject({
      perfil_id: perfil.id,
      importacion_id: IMP,
      workout_day: "2025-09-14",
      tipo: "Bike",
      titulo: "Larga",
      descripcion: "3x(10' Z3 r=5')\nvuelta suave",
      duracion_planificada_h: 2,
      distancia_planificada_m: 60000,
    });
    // La huella lleva el seudónimo (como exige la CHECK), nunca el id del atleta.
    expect(String(s.huella)).toBe(`${perfil.id}|2025-09-14|bike|larga|1`);
    expect(JSON.stringify(bd.filas("corpus_sesiones"))).not.toContain(ATLETA);
    // Nada ejecutado en el corpus.
    const corpus = JSON.stringify([bd.filas("corpus_sesiones"), bd.filas("corpus_temporadas")]);
    for (const ejecutado of ["Piernas duras", "Bien llevado", "141", "61000", "2.1"]) expect(corpus).not.toContain(ejecutado);
  });

  it("la temporada (corte 1-jul) entra pendiente, con la foto ANÓNIMA de hoy: niveles, horas, días y limitador; sin nombre ni email", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [fila("2025-09-14")]);
    const [t] = bd.filas("corpus_temporadas");
    expect(t).toMatchObject({
      desde: "2025-07-01",
      hasta: "2026-06-30",
      estado: "pendiente",
      resumen: null,
      veredicto: "pendiente",
      veredicto_at: null,
    });
    expect(t.perfil_entonces).toEqual({
      niveles: { natacion: 6, ciclismo: 4 },
      horas_semana: 8,
      horas_semana_min: 6,
      horas_semana_max: 10,
      dias_semana: 4,
      limitador: { ciclismo: "strength" },
    });
    expect(JSON.stringify(t)).not.toMatch(/Ana|Muestra|ejemplo\.test/);
    // Se crea sin pisar: `on conflict do nothing` (un upsert que actualizase pediría UPDATE de perfil_id).
    expect(bd.hechas("upsert", "corpus_temporadas")).toHaveLength(1);
  });

  it("una fila solo planificada va solo al corpus; una solo hecha, solo a actividades; ninguna se descarta", async () => {
    const bd = baseDeDatos();
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [
      soloPlan("2025-09-15", { Title: "Plan" }),
      fila("2025-09-16", { Title: "Hecha", PlannedDuration: "", PlannedDistanceInMeters: "", WorkoutDescription: "" }),
    ]);
    expect(r).toMatchObject({ ok: true, guardadas: 1, planificadas: 1, descartadas: 0 });
    expect(bd.filas("corpus_sesiones").map((s) => s.titulo)).toEqual(["Plan"]);
    expect(bd.filas("trainingpeaks_activities").map((s) => s.name)).toEqual(["Hecha"]);
  });

  it("de una fila que llega con SOLO sus 6 columnas planificadas sale el día planificado y nada hecho", async () => {
    const bd = baseDeDatos();
    const c = fila("2025-09-14").crudo;
    const seis = { Title: c.Title, WorkoutType: c.WorkoutType, WorkoutDescription: c.WorkoutDescription, WorkoutDay: c.WorkoutDay, PlannedDuration: c.PlannedDuration, PlannedDistanceInMeters: c.PlannedDistanceInMeters };
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [{ orden: 1, crudo: seis }]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 0, planificadas: 1, descartadas: 0 });
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(0);
  });

  it("dos temporadas: el 30-jun cierra la 24/25 y el 1-jul abre la 25/26", async () => {
    const bd = baseDeDatos();
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-06-30"), soloPlan("2025-07-01")]);
    expect(r).toMatchObject({ ok: true, planificadas: 2, temporadas: ["2024-07-01", "2025-07-01"] });
    expect(bd.filas("corpus_temporadas").map((t) => [t.desde, t.hasta]).sort()).toEqual([
      ["2024-07-01", "2025-06-30"],
      ["2025-07-01", "2026-06-30"],
    ]);
  });
});

describe("guardarSesiones — el corpus NUNCA se pisa", () => {
  it("el seudónimo se reutiliza y lo ya guardado cuenta como «ya estaba»; la temporada no se duplica", async () => {
    const bd = baseDeDatos();
    const filas = [fila("2025-09-14"), soloPlan("2025-09-15")];
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, filas);
    const otra = await guardarSesiones(bd.cliente(), COACH, "imp-2", ATLETA, filas);
    expect(otra).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 1, planificadas: 0, planificadasYaEstaban: 2, temporadas: [] });
    expect(bd.filas("corpus_perfiles")).toHaveLength(1);
    expect(bd.filas("corpus_identidad")).toHaveLength(1);
    expect(bd.filas("corpus_sesiones")).toHaveLength(2);
    expect(bd.filas("corpus_temporadas")).toHaveLength(1);
    // Conservan su sello: no se han pisado.
    expect(bd.filas("corpus_sesiones").map((s) => s.importacion_id)).toEqual([IMP, IMP]);
    expect(bd.consultas.some((c) => c.tabla === "corpus_sesiones" && (c.op === "update" || c.op === "upsert"))).toBe(false);
  });

  it("dos sesiones planificadas el mismo día con el mismo título en trozos distintos son dos (el orden viaja con la fila)", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-14", {}, 1)]);
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-14", {}, 2)]);
    expect(r).toMatchObject({ ok: true, planificadas: 1, planificadasYaEstaban: 0 });
    expect(bd.filas("corpus_sesiones").map((s) => String(s.huella).split("|").pop())).toEqual(["1", "2"]);
  });

  it("PAGINA las huellas del corpus: con más de 1.000 ya guardadas, ninguna se vuelve a insertar", async () => {
    const bd = baseDeDatos();
    const dias = Array.from({ length: 1200 }, (_, i) => soloPlan(new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), { Title: `S${i}` }));
    for (let i = 0; i < dias.length; i += 500) await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, dias.slice(i, i + 500));
    expect(bd.filas("corpus_sesiones")).toHaveLength(1200);
    const otra = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, dias.slice(1100));
    expect(otra).toMatchObject({ ok: true, planificadas: 0, planificadasYaEstaban: 100 });
  });

  it("un 23505 por carrera (otra pestaña guarda el mismo día) no es un error: relee y sigue", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-01")]); // crea el seudónimo
    const perfilId = String(bd.filas("corpus_perfiles")[0].id);
    const real = bd.cliente();
    let inserts = 0;
    const cliente = {
      from: (tabla: string) => {
        const q = real.from(tabla as never) as unknown as Record<string, (...a: unknown[]) => unknown>;
        if (tabla !== "corpus_sesiones") return q;
        return new Proxy(q, {
          get: (obj, prop) =>
            prop === "insert"
              ? (v: unknown) => {
                  if (++inserts === 1) {
                    bd.tablas.corpus_sesiones.push({
                      id: "cs-otra",
                      perfil_id: perfilId,
                      importacion_id: "imp-2",
                      huella: `${perfilId}|2025-09-14|bike|larga|1`,
                      workout_day: "2025-09-14",
                      tipo: "Bike",
                      titulo: "Larga",
                      descripcion: "x",
                    });
                  }
                  return (obj.insert as (v: unknown) => unknown)(v);
                }
              : obj[prop as string],
        });
      },
    } as unknown as SupabaseClient<Database>;
    const r = await guardarSesiones(cliente, COACH, IMP, ATLETA, [soloPlan("2025-09-14"), soloPlan("2025-09-15")]);
    expect(r).toMatchObject({ ok: true, planificadas: 1, planificadasYaEstaban: 1 });
    expect(bd.filas("corpus_sesiones").find((s) => s.id === "cs-otra")?.importacion_id).toBe("imp-2");
  });
});

describe("guardarSesiones — el resumen viejo de una temporada no se queda como bueno", () => {
  function generada(bd: BdFalsa, generadoAt: string) {
    Object.assign(bd.filas("corpus_temporadas")[0], {
      estado: "generado",
      resumen: { idea: "Base larga y afinamiento" },
      modelo: "gpt-5",
      generado_at: generadoAt,
      veredicto: "confirmado",
      veredicto_texto: "Sí, esto es lo que hice",
      veredicto_at: generadoAt,
    });
  }

  it("si recibe días NUEVOS después de su resumen vuelve a pendiente (resumen y veredicto fuera, respetando las CHECK)", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-14")]);
    generada(bd, "2026-10-14T11:00:00.000Z");
    bd.ahora = "2026-10-15T09:00:00.000Z";
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-11-02")]);
    expect(r).toMatchObject({ ok: true, planificadas: 1, temporadas: ["2025-07-01"] });
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({
      estado: "pendiente",
      resumen: null,
      veredicto: "pendiente",
      veredicto_texto: null,
      veredicto_at: null,
    });
  });

  it("si no recibe nada nuevo (todo «ya estaba»), su resumen y su veredicto se quedan", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-14")]);
    generada(bd, "2026-10-14T11:00:00.000Z");
    bd.ahora = "2026-10-15T09:00:00.000Z";
    const r = await guardarSesiones(bd.cliente(), COACH, "imp-2", ATLETA, [soloPlan("2025-09-14")]);
    expect(r).toMatchObject({ ok: true, planificadas: 0, planificadasYaEstaban: 1 });
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({ estado: "generado", veredicto: "confirmado" });
  });

  it("un reintento tras un fallo a medias (los días entraron, la temporada no se tocó) lo arregla: se mira el DATO, no la llamada", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-14")]);
    generada(bd, "2026-10-14T11:00:00.000Z");
    bd.ahora = "2026-10-15T09:00:00.000Z";
    // Falla el UPDATE que la devolvería a pendiente…
    bd.fallar("corpus_temporadas", "update", { code: "XX000", message: "boom" }, { veces: 1 });
    const primera = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-11-02")]);
    expect(primera.ok).toBe(false);
    expect(bd.filas("corpus_temporadas")[0].estado).toBe("generado");
    // …y al reintentar, aunque el día ya «estaba», la temporada vuelve a pendiente.
    const otra = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-11-02")]);
    expect(otra).toMatchObject({ ok: true, planificadas: 0, planificadasYaEstaban: 1 });
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({ estado: "pendiente", veredicto: "pendiente", veredicto_at: null });
  });
});

describe("guardarSesiones — cuando el corpus falla", () => {
  it("sin el corpus (migración sin aplicar): error normal y anotado, nunca «0 días»; lo hecho del trozo SÍ quedó y reintentar no lo duplica", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("corpus_identidad");
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [fila("2025-09-14")]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toMatch(/migraci|no hay corpus/i);
    expect(r.error).toMatch(/La sesión hecha de este trozo sí se guardó/);
    expect(r.guardadas).toBe(1);
    expect(console.error).toHaveBeenCalled();
    expect(bd.filas("corpus_perfiles")).toHaveLength(0);

    bd.ausentes.delete("corpus_identidad");
    const otra = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [fila("2025-09-14")]);
    expect(otra).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 1, planificadas: 1 });
  });

  it("si el INSERT del corpus falla en el 2.º trozo, dice cuántos días llegaron y que se puede deshacer", async () => {
    const bd = baseDeDatos();
    bd.fallar("corpus_sesiones", "insert", { code: "XX000", message: "boom" }, { despues: 1, veces: 1 });
    const muchos = Array.from({ length: 600 }, (_, i) => soloPlan(new Date(Date.UTC(2021, 0, 1 + i)).toISOString().slice(0, 10), { Title: `S${i}` }));
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, muchos);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.planificadas).toBe(500);
    expect(r.error).toMatch(/Ya se habían guardado 500 días planificados.*deshacerla/);
    const otra = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, muchos);
    expect(otra).toMatchObject({ ok: true, planificadas: 100, planificadasYaEstaban: 500 });
  });

  it("si no se puede leer la ficha para la foto, para (y no deja una temporada con la foto inventada)", async () => {
    const bd = baseDeDatos();
    bd.fallar("athletes", "select", { code: "XX000", message: "boom" }, { despues: 1 });
    const r = await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-14")]);
    expect(r.ok).toBe(false);
    expect(bd.filas("corpus_temporadas")).toHaveLength(0);
  });
});

describe("huellasPlanificadasDelAtleta — para la pasada en seco", () => {
  it("con el id del atleta delante (como las calcula la pantalla), nunca el seudónimo", async () => {
    const bd = baseDeDatos();
    await guardarSesiones(bd.cliente(), COACH, IMP, ATLETA, [soloPlan("2025-09-14")]);
    const r = await huellasPlanificadasDelAtleta(bd.cliente(), ATLETA);
    expect(r.ok && [...r.huellas]).toEqual([`${ATLETA}|2025-09-14|bike|larga|1`]);
  });

  it("sin seudónimo: ninguna; y si el corpus no se puede leer, error (no «ninguna»)", async () => {
    const bd = baseDeDatos();
    const r = await huellasPlanificadasDelAtleta(bd.cliente(), ATLETA);
    expect(r.ok && r.huellas.size).toBe(0);
    bd.ausentes.add("corpus_identidad");
    expect((await huellasPlanificadasDelAtleta(bd.cliente(), ATLETA)).ok).toBe(false);
  });
});
