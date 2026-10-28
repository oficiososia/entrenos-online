import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  getAthletePMC,
  getAthletePmcCompleto,
  getAthletePmcForecast,
  getCtlDeHoy,
  getUmbralesPorFecha,
  leerFotosDeUmbrales,
  leerUmbralesDeTemporadas,
  conLaTemporada,
  type UmbralesDeUnaTemporada,
  umbralesVigentes,
  type FotoDeUmbrales,
} from "@/lib/actividades/metrics-sql";
import { formaPrevista, PMC_ARRANQUE_DIAS } from "@/lib/actividades/metrics";

/**
 * EL CTL DE HOY ES UNO (2026-10-11). Este fichero y `metrics-sql.ts` son el
 * MISMO en las dos apps (entrenos-online y entrenos-atleta, ESPEJO idéntico):
 * lo que se fija aquí es lo que ven el motor del entrenador, su ficha y la app
 * del atleta.
 *
 *   · La EWMA arranca SIEMPRE `PMC_ARRANQUE_DIAS` antes de hoy, pida quien
 *     pida: el CTL de hoy no depende de cuántos días se pinten.
 *   · La carga suma las actividades Y las correcciones a mano del entrenador (antes la
 *     app del atleta solo veía sus actividades, y el CTL del entrenador era otro).
 *
 * Con una carga constante de 30 TSS/día durante 270 días, el CTL de
 * equilibrio es 30: es la cifra contra la que se mide.
 */

const ATLETA = "11111111-2222-3333-4444-555555555555";
const HOY = "2026-06-09";
const TSS_DIARIO = 30;

function isoBack(days: number): string {
  const d = new Date(`${HOY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Una actividad diaria de bici de 30 TSS durante 270 días hasta hoy (por intervals.icu). */
const ACTIVIDADES = Array.from({ length: 270 }, (_, i) => ({
  id: `i${i + 1}` as string,
  athlete_id: ATLETA,
  source: "GARMIN_CONNECT",
  start_date_local: `${isoBack(269 - i)}T08:00:00Z`,
  type: "Ride",
  moving_time_s: 3600 as number | null,
  tss: TSS_DIARIO as number | null,
  matched_assignment_id: null as string | null,
}));

interface Llamada {
  tabla: string;
  eqs: Array<[string, unknown]>;
  gte: string | null;
}

/**
 * Cliente falso. `intervals_activities` RESPETA el `.gte()` (sin eso el test no
 * vería el arranque). `workout_assignments` distingue las dos lecturas: la de
 * correcciones (filtra `actual_tss_source = 'coach'`) y la del forecast.
 */
function clienteFalso(opts: {
  /** Filas de `intervals_activities` (la fuente viva). */
  actividades?: Array<Record<string, unknown>>;
  /** Más filas de `intervals_activities`. */
  intervals?: Array<Record<string, unknown>>;
  /** Filas de `trainingpeaks_activities` (la tercera fuente). */
  tp?: Array<Record<string, unknown>>;
  correcciones?: unknown[];
  futuras?: unknown[];
  /** Filas de las sesiones marcadas hechas (`leerSesionesMarcadas`: `status = 'completed'`). */
  marcadas?: unknown[];
  falla?: string;
} = {}) {
  const llamadas: Llamada[] = [];
  function from(tabla: string) {
    const ll: Llamada = { tabla, eqs: [], gte: null };
    llamadas.push(ll);
    const api = {
      select: () => api,
      in: () => api,
      not: () => api,
      lte: () => api,
      order: () => api,
      range: () => api,
      eq(col: string, val: unknown) {
        ll.eqs.push([col, val]);
        return api;
      },
      gte(col: string, val: string) {
        if (col === "start_date_local" || col === "scheduled_date") ll.gte = val;
        return api;
      },
      maybeSingle: async () => ({ data: null, error: null }),
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        if (opts.falla === tabla) {
          return Promise.resolve({ data: null, error: { message: "timeout" } }).then(
            onFulfilled,
            onRejected,
          );
        }
        const esCorreccion = ll.eqs.some(([c]) => c === "actual_tss_source");
        const esMarcada = ll.eqs.some(([c, v]) => c === "status" && v === "completed");
        const data =
          tabla === "intervals_activities"
              ? [...(opts.actividades ?? ACTIVIDADES), ...(opts.intervals ?? [])].filter(
                  (a) => ll.gte === null || String(a.start_date_local) >= ll.gte,
                )
              : tabla === "trainingpeaks_activities"
              ? (opts.tp ?? []).filter(
                  (a) => ll.gte === null || String(a.start_date_local) >= ll.gte,
                )
              : tabla === "workout_assignments"
              ? esCorreccion
                ? (opts.correcciones ?? [])
                : esMarcada
                  ? (opts.marcadas ?? [])
                  : (opts.futuras ?? [])
              : [];
        return Promise.resolve({ data, error: null }).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return {
    supabase: { from } as unknown as SupabaseClient<Database>,
    llamadas,
  };
}

/** Una corrección a mano del entrenador, con el embebido que da PostgREST. */
function correccion(id: string, fecha: string, disciplina: number, tss: number) {
  return {
    id,
    scheduled_date: fecha,
    actual_tss: tss,
    workouts: { workout_blocks: { discipline_id: disciplina } },
    microcycles: { mesocycles: { periodizations: { athlete_id: ATLETA } } },
  };
}

beforeEach(() => {
  // Solo `Date`: falsear los temporizadores dejaría colgadas las promesas.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${HOY}T12:00:00Z`));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getAthletePMC — el arranque es UNO, se pinte lo que se pinte", () => {
  it("pinta 28 días pero lee desde el arranque único", async () => {
    const { supabase, llamadas } = clienteFalso();
    const puntos = await getAthletePMC(supabase, ATLETA, 28);

    expect(puntos).toHaveLength(28);
    expect(puntos.at(-1)!.date).toBe(HOY);
    const viva = llamadas.find((l) => l.tabla === "intervals_activities")!;
    expect(viva.gte!.slice(0, 10)).toBe(isoBack(PMC_ARRANQUE_DIAS));
  });

  it("el CTL de hoy es el MISMO pidiendo 28, 90 o 365 días (antes dependía de la ventana)", async () => {
    const ctlCon = async (dias: number) =>
      (await getAthletePMC(clienteFalso().supabase, ATLETA, dias)).at(-1)!.ctl;
    const [a, b, c] = await Promise.all([ctlCon(28), ctlCon(90), ctlCon(365)]);
    expect(a).toBe(b);
    expect(b).toBe(c);
    // Y converge: 270 días de 30 TSS → por encima de 29.
    expect(a).toBeGreaterThan(29);
    expect(a).toBeLessThanOrEqual(TSS_DIARIO);
  });

  it("sin ninguna carga devuelve [] (no una serie de ceros que parezca descanso)", async () => {
    const puntos = await getAthletePMC(clienteFalso({ actividades: [] }).supabase, ATLETA, 28);
    expect(puntos).toEqual([]);
  });
});

describe("la carga suma las correcciones del entrenador", () => {
  it("una corrección a mano cuenta en su día y MANDA sobre la actividad emparejada", async () => {
    const ayer = isoBack(1);
    const actividades = [
      { ...ACTIVIDADES[0], id: "i1", start_date_local: `${ayer}T08:00:00Z`, tss: 100, matched_assignment_id: "as-1" },
      { ...ACTIVIDADES[0], id: "i2", start_date_local: `${ayer}T18:00:00Z`, type: "Run", tss: 40 },
    ];
    const pmc = await getAthletePmcCompleto(
      clienteFalso({ actividades, correcciones: [correccion("as-1", ayer, 2, 130)] }).supabase,
      ATLETA,
    );
    const dia = (serie: { date: string; tss: number }[]) => serie.find((p) => p.date === ayer)!.tss;
    // Bici: 130 (la corrección), no 230. Carrera: 40. Global: 170.
    expect(dia(pmc!.porDisciplina[2])).toBe(130);
    expect(dia(pmc!.porDisciplina[3])).toBe(40);
    expect(dia(pmc!.global)).toBe(170);
  });

  it("la lectura de correcciones pide SOLO las del entrenador (no la copia del emparejado)", async () => {
    const { supabase, llamadas } = clienteFalso();
    await getAthletePmcCompleto(supabase, ATLETA);
    const cor = llamadas.find(
      (l) => l.tabla === "workout_assignments" && l.eqs.some(([c]) => c === "actual_tss_source"),
    )!;
    expect(cor.eqs).toContainEqual(["actual_tss_source", "coach"]);
  });
});

describe("la carga cuenta lo MARCADO sin datos con su TSS planificado (hecho-del-dia.ts, caso (b))", () => {
  const marcada = (id: string, fecha: string, tss: number, code: string) => ({
    id,
    scheduled_date: fecha,
    status: "completed",
    planned_duration_s: 3600,
    planned_distance_m: null,
    planned_tss: tss,
    custom_description: null,
    workouts: { workout_blocks: { target_duration_seconds: null, target_volume_meters: null, disciplines: { code } } },
    workout_sessions: null,
    strength_session_items: [],
    microcycles: { mesocycles: { periodizations: { athlete_id: ATLETA } } },
  });
  it("sin actividad ese día y deporte, cuenta lo planificado; con ella, manda la real", async () => {
    const ayer = isoBack(1);
    const anteayer = isoBack(2);
    const actividades = [{ ...ACTIVIDADES[0], id: "i9", start_date_local: `${anteayer}T08:00:00Z`, type: "Ride", tss: 70 }];
    const pmc = await getAthletePmcCompleto(
      clienteFalso({ actividades, marcadas: [marcada("nado", ayer, 40, "natacion"), marcada("bici", anteayer, 90, "ciclismo")] }).supabase,
      ATLETA,
    );
    const dia = (serie: { date: string; tss: number }[], d: string) => serie.find((p) => p.date === d)?.tss ?? 0;
    expect(dia(pmc!.porDisciplina[1], ayer)).toBe(40);
    expect(dia(pmc!.porDisciplina[2], anteayer)).toBe(70);
  });
});

describe("la carga lee la ACTIVIDAD de intervals.icu", () => {
  const ayer = isoBack(1);
  const icu = (over: Record<string, unknown>) => ({
    id: "i1",
    athlete_id: ATLETA,
    source: "GARMIN_CONNECT",
    start_date_local: `${ayer}T08:02:00`,
    type: "Ride",
    moving_time_s: 3600,
    training_load: 70,
    matched_assignment_id: null,
    ...over,
  });

  it("con TSS nuestro manda el nuestro sobre la carga de intervals.icu", async () => {
    const pmc = await getAthletePmcCompleto(
      clienteFalso({ actividades: [], intervals: [icu({ tss: 100 })] }).supabase,
      ATLETA,
    );
    expect(pmc!.global.find((p) => p.date === ayer)!.tss).toBe(100);
  });

  it("una actividad que SOLO llega por intervals.icu cuenta con su TSS NUESTRO; sin él, su carga NO cuenta", async () => {
    const con = await getAthletePmcCompleto(
      clienteFalso({ actividades: [], intervals: [icu({ tss: 55, training_load: 70 })] }).supabase,
      ATLETA,
    );
    expect(con!.porDisciplina[2].find((p) => p.date === ayer)!.tss).toBe(55);
    const sin = await getAthletePmcCompleto(
      clienteFalso({ actividades: [], intervals: [icu({ training_load: 55 })] }).supabase,
      ATLETA,
    );
    expect(sin!.porDisciplina[2].find((p) => p.date === ayer)?.tss ?? 0).toBe(0);
  });

  it("si falla la lectura de intervals.icu, null: media carga sería un CTL falso", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await getCtlDeHoy(clienteFalso({ falla: "intervals_activities" }).supabase, ATLETA)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("la carga lee la ACTIVIDAD también de TrainingPeaks (histórico importado)", () => {
  const ayer = isoBack(1);
  const tp = (over: Record<string, unknown>) => ({
    id: "tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427",
    athlete_id: ATLETA,
    workout_day: ayer,
    start_date_local: `${ayer}T00:00:00+00:00`,
    sport_type: "Ride",
    moving_time_s: 3600,
    tss: 45,
    ...over,
  });

  it("una sesión solo de TrainingPeaks con TSS suma en SU día (la medianoche del día)", async () => {
    const pmc = await getAthletePmcCompleto(
      clienteFalso({ actividades: [], tp: [tp({})] }).supabase,
      ATLETA,
    );
    expect(pmc!.porDisciplina[2].find((p) => p.date === ayer)!.tss).toBe(45);
  });

  it("la misma sesión por intervals.icu y por TrainingPeaks cuenta UNA vez, con el TSS de la fila viva", async () => {
    const actividades = [{ ...ACTIVIDADES[0], id: "i1", start_date_local: `${ayer}T08:00:00Z`, tss: 100 }];
    const pmc = await getAthletePmcCompleto(clienteFalso({ actividades, tp: [tp({ tss: 45 })] }).supabase, ATLETA);
    expect(pmc!.global.find((p) => p.date === ayer)!.tss).toBe(100);
  });

  it("sin el TSS nuestro, el de TrainingPeaks NO entra en la carga", async () => {
    const pmc = await getAthletePmcCompleto(
      clienteFalso({ actividades: [], tp: [tp({ tss: null, tss_tp: 300 })] }).supabase,
      ATLETA,
    );
    // Ni un punto de carga: la sesión existe, pero su TSS (el de TrainingPeaks) no es carga.
    expect((pmc?.global ?? []).every((p) => p.tss === 0)).toBe(true);
    expect(pmc?.global.find((p) => p.date === ayer)?.tss ?? 0).toBe(0);
  });

  it("DESHACER devuelve el CTL al decimal: con y sin las filas de TrainingPeaks fundidas con la viva, el CTL es el mismo", async () => {
    // 270 días de intervals.icu + una fila de TrainingPeaks por cada día (la misma sesión).
    const filasTp = ACTIVIDADES.map((a, i) =>
      tp({ id: `tp-00000000-0000-0000-0000-${String(i).padStart(12, "0")}`, workout_day: a.start_date_local.slice(0, 10), start_date_local: `${a.start_date_local.slice(0, 10)}T00:00:00+00:00`, moving_time_s: 3600, tss: null, rpe: 6 }),
    );
    // Con duración, para que la regla por día las funda.
    const actividades = ACTIVIDADES.map((a) => ({ ...a, moving_time_s: 3600 }));
    const con = await getCtlDeHoy(clienteFalso({ actividades, tp: filasTp }).supabase, ATLETA);
    const sin = await getCtlDeHoy(clienteFalso({ actividades }).supabase, ATLETA);
    expect(con).toEqual(sin);
    expect(con!.diasConCarga).toBe(270);
  });
});

describe("getCtlDeHoy — el que leen el motor y la IA", () => {
  it("es el último punto de la serie global, con sus días de carga", async () => {
    const { supabase } = clienteFalso();
    const hoy = await getCtlDeHoy(supabase, ATLETA);
    const serie = await getAthletePMC(supabase, ATLETA, 1);
    expect(hoy).toEqual({ ctl: serie[0].ctl, atl: serie[0].atl, diasConCarga: 270, fecha: HOY });
  });

  it("si la lectura falla devuelve null — «no lo sé», no un CTL de cero", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await getCtlDeHoy(clienteFalso({ falla: "intervals_activities" }).supabase, ATLETA)).toBeNull();
      expect(await getCtlDeHoy(clienteFalso({ falla: "workout_assignments" }).supabase, ATLETA)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("getAthletePmcForecast — la PMC de la analítica (90 días + 60 de proyección)", () => {
  it("el histórico son 90 días visibles, calentados, y el CTL converge", async () => {
    const { supabase } = clienteFalso();
    const { historical } = await getAthletePmcForecast(supabase, ATLETA, 90, 60);

    expect(historical).toHaveLength(90);
    expect(historical.at(-1)!.ctl).toBeGreaterThan(29);
  });
});

describe("getAthletePmcForecast — la estructura que vive solo en el bloque", () => {
  // Con las familias de bloques del entrenador, `workouts.structure` puede
  // venir vacía y la estructura estar en `workout_blocks.structure`.
  const MANANA = (() => {
    const d = new Date(`${HOY}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  })();
  const fila = (estructuraWorkout: unknown, estructuraBloque: unknown) => ({
    id: "a1",
    scheduled_date: MANANA,
    workouts: {
      structure: estructuraWorkout,
      workout_blocks: { structure: estructuraBloque, disciplines: { code: "ciclismo" } },
    },
    workout_sessions: null,
  });
  const hora = { version: 1, steps: [{ type: "interval", duration_s: 3600, target: { zone: "Z4" } }] };
  const media = { version: 1, steps: [{ type: "interval", duration_s: 1800, target: { zone: "Z4" } }] };
  const tssDeManana = (r: { forecast: { date: string; tss: number }[] }) =>
    r.forecast.find((p) => p.date === MANANA)?.tss ?? 0;

  it("si la del entreno no vale, usa la del bloque", async () => {
    const r = await getAthletePmcForecast(
      clienteFalso({ futuras: [fila(null, hora)] }).supabase,
      ATLETA,
      90,
      60,
    );
    expect(tssDeManana(r)).toBeGreaterThan(0);
  });

  it("si la del entreno vale, manda ella (el bloque no se suma encima)", async () => {
    const soloEntreno = await getAthletePmcForecast(
      clienteFalso({ futuras: [fila(media, null)] }).supabase,
      ATLETA,
      90,
      60,
    );
    const conBloque = await getAthletePmcForecast(
      clienteFalso({ futuras: [fila(media, hora)] }).supabase,
      ATLETA,
      90,
      60,
    );
    expect(tssDeManana(soloEntreno)).toBeGreaterThan(0);
    expect(tssDeManana(conBloque)).toBe(tssDeManana(soloEntreno));
  });

  it("con la carga del plan (`cargaPorDia`, la del mapa) proyecta con ESA y no con lo puesto", async () => {
    const r = await getAthletePmcForecast(
      clienteFalso({ futuras: [fila(null, hora)] }).supabase,
      ATLETA,
      90,
      60,
      { cargaPorDia: new Map([[MANANA, 200]]) },
    );
    expect(tssDeManana(r)).toBe(200);
    // La previsión es `formaPrevista` desde el último punto real (su CTL y su ATL).
    const ultimo = r.historical.at(-1)!;
    const [p] = formaPrevista({ fecha: ultimo.date, ctl: ultimo.ctl, atl: ultimo.atl }, new Map([[MANANA, 200]]), MANANA, MANANA);
    expect(r.forecast[0]).toEqual({
      date: MANANA,
      tss: 200,
      ctl: Math.round(p!.ctl * 10) / 10,
      atl: Math.round(p!.atl * 10) / 10,
      tsb: Math.round(p!.tsb * 10) / 10,
    });
  });
});

describe("getAthletePmcForecast — sin carga leída no hay previsión, y nunca desde un CTL 0", () => {
  it("si la carga real no se pudo leer: `error`, sin histórico ni previsión (antes: previsión desde CTL 0)", async () => {
    const r = await getAthletePmcForecast(clienteFalso({ falla: "intervals_activities" }).supabase, ATLETA, 90, 60);
    expect(r.estado).toBe("error");
    expect(r.historical).toEqual([]);
    expect(r.forecast).toEqual([]);
  });

  it("sin ninguna carga real: `sin_ancla` (no se proyecta desde 0)", async () => {
    const r = await getAthletePmcForecast(clienteFalso({ actividades: [] }).supabase, ATLETA, 90, 60);
    expect(r.estado).toBe("sin_ancla");
    expect(r.forecast).toEqual([]);
  });

  it("el ancla del llamante manda: `null` (su compuerta dijo que no) = sin previsión", async () => {
    const r = await getAthletePmcForecast(clienteFalso().supabase, ATLETA, 90, 60, { ancla: null, cargaPorDia: new Map() });
    expect(r.estado).toBe("sin_ancla");
    expect(r.historical.length).toBe(90);
  });

  it("con el PMC traído no vuelve a leer la carga; un PMC traído `null` es error", async () => {
    const { supabase, llamadas } = clienteFalso();
    const pmc = await getAthletePmcCompleto(supabase, ATLETA);
    const antes = llamadas.length;
    const r = await getAthletePmcForecast(supabase, ATLETA, 90, 60, { pmc, cargaPorDia: new Map() });
    expect(r.estado).toBe("ok");
    expect(llamadas.length).toBe(antes);
    expect((await getAthletePmcForecast(supabase, ATLETA, 90, 60, { pmc: null, cargaPorDia: new Map() })).estado).toBe("error");
  });

  it("si lo puesto no se pudo leer: `error`, no una previsión de descanso", async () => {
    const r = await getAthletePmcForecast(clienteFalso({ falla: "workout_assignments" }).supabase, ATLETA, 90, 60);
    expect(r.estado).toBe("error");
    expect(r.forecast).toEqual([]);
  });
});

/* ------------------------------------------------ Los umbrales con fecha --- */

describe("los umbrales de cada día (athlete_physiology_history)", () => {
  const HOY_UMBRALES = { ftpWatts: 260, thresholdHr: 170, maxHr: 190, thresholdPaceSPerKm: 215, cssSwimSPer100m: 88 };
  const foto = (validFrom: string, ritmo: number): FotoDeUmbrales => ({ ...HOY_UMBRALES, validFrom, thresholdPaceSPerKm: ritmo });
  const FOTOS = [foto("1900-01-01", 220), foto("2026-10-13", 215)];

  it("la foto vigente es la de mayor fecha que no pasa del día", () => {
    expect(umbralesVigentes(FOTOS, "2026-10-12", HOY_UMBRALES).thresholdPaceSPerKm).toBe(220);
    expect(umbralesVigentes(FOTOS, "2026-10-13", HOY_UMBRALES).thresholdPaceSPerKm).toBe(215);
    expect(umbralesVigentes(FOTOS, "2026-12-01", HOY_UMBRALES).thresholdPaceSPerKm).toBe(215);
  });

  it("antes de la primera foto, la primera; sin fotos, los de hoy", () => {
    expect(umbralesVigentes([foto("2026-10-01", 220)], "2026-01-01", HOY_UMBRALES).thresholdPaceSPerKm).toBe(220);
    expect(umbralesVigentes([], "2026-01-01", HOY_UMBRALES)).toEqual(HOY_UMBRALES);
  });

  /** Cliente mínimo: la fila de hoy y la lectura del historial. */
  function cliente(
    historial: { data: unknown[] | null; error: { code: string; message: string } | null },
    temporadas: { data: unknown[] | null; error: { code: string; message: string } | null } = { data: [], error: null },
  ) {
    function from(tabla: string) {
      const api = {
        select: () => api,
        eq: () => api,
        order: () => Promise.resolve(tabla === "athlete_physiology_temporadas" ? temporadas : historial),
        maybeSingle: () =>
          Promise.resolve({
            data:
              tabla === "athlete_physiology"
                ? { ftp_watts: 260, threshold_hr: 170, max_hr: 190, threshold_pace_s_per_km: 215, css_swim_s_per_100m: 88 }
                : null,
            error: null,
          }),
      };
      return api;
    }
    return { from } as unknown as SupabaseClient<Database>;
  }

  it("sin la tabla (migración sin aplicar) no es un fallo: ninguna foto, y los de hoy para todo", async () => {
    const sb = cliente({ data: null, error: { code: "PGRST205", message: "Could not find the table" } });
    expect(await leerFotosDeUmbrales(sb, ATLETA)).toEqual({ ok: true, fotos: [] });
    const delDia = await getUmbralesPorFecha(sb, ATLETA);
    expect(delDia?.("2020-01-01")).toEqual(HOY_UMBRALES);
  });

  it("lee las fotos ordenadas y elige por día", async () => {
    const sb = cliente({
      data: [
        { valid_from: "2026-10-13", ftp_watts: 260, threshold_hr: 170, max_hr: 190, threshold_pace_s_per_km: 215, css_swim_s_per_100m: 88 },
        { valid_from: "1900-01-01", ftp_watts: 250, threshold_hr: 165, max_hr: 190, threshold_pace_s_per_km: 220, css_swim_s_per_100m: 90 },
      ],
      error: null,
    });
    const delDia = await getUmbralesPorFecha(sb, ATLETA);
    expect(delDia?.("2026-10-06")).toMatchObject({ thresholdPaceSPerKm: 220, ftpWatts: 250, thresholdHr: 165 });
    expect(delDia?.("2026-10-15")).toMatchObject({ thresholdPaceSPerKm: 215, ftpWatts: 260, thresholdHr: 170 });
  });

  it("un fallo de verdad es `null`: sin historial no se recalcula", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const sb = cliente({ data: null, error: { code: "57014", message: "timeout" } });
    expect(await getUmbralesPorFecha(sb, ATLETA)).toBeNull();
    error.mockRestore();
  });

  /* ------------------------------- Los umbrales de cada temporada --- */

  const T2425: UmbralesDeUnaTemporada = {
    desde: "2024-11-01",
    hasta: "2025-10-31",
    ftpWatts: 290,
    thresholdHr: null,
    maxHr: null,
    thresholdPaceSPerKm: 200,
    cssSwimSPer100m: 92,
  };

  it("en la ventana de una temporada mandan sus valores; los que no tiene caen a las fotos", () => {
    const u = conLaTemporada(HOY_UMBRALES, [T2425], "2025-03-10");
    expect(u).toEqual({ ftpWatts: 290, thresholdHr: 170, maxHr: 190, thresholdPaceSPerKm: 200, cssSwimSPer100m: 92 });
  });

  it("fuera de la ventana, los de las fotos tal cual (los de hoy no se tocan)", () => {
    expect(conLaTemporada(HOY_UMBRALES, [T2425], "2025-11-01")).toEqual(HOY_UMBRALES);
    expect(conLaTemporada(HOY_UMBRALES, [T2425], "2024-10-31")).toEqual(HOY_UMBRALES);
  });

  it("getUmbralesPorFecha pone la temporada encima de las fotos", async () => {
    const sb = cliente(
      { data: [], error: null },
      { data: [{ desde: "2024-11-01", hasta: "2025-10-31", ftp_watts: 290, threshold_hr: null, max_hr: null, threshold_pace_s_per_km: 200, css_swim_s_per_100m: 92 }], error: null },
    );
    const delDia = await getUmbralesPorFecha(sb, ATLETA);
    expect(delDia?.("2025-03-10")).toMatchObject({ ftpWatts: 290, thresholdPaceSPerKm: 200, thresholdHr: 170 });
    expect(delDia?.("2026-03-10")).toEqual(HOY_UMBRALES);
  });

  it("sin la tabla de temporadas no es un fallo; un fallo de verdad es `null`", async () => {
    const sinTabla = cliente({ data: [], error: null }, { data: null, error: { code: "42P01", message: "relation does not exist" } });
    expect(await leerUmbralesDeTemporadas(sinTabla, ATLETA)).toEqual({ ok: true, temporadas: [] });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const roto = cliente({ data: [], error: null }, { data: null, error: { code: "57014", message: "timeout" } });
    expect(await getUmbralesPorFecha(roto, ATLETA)).toBeNull();
    error.mockRestore();
  });
});
