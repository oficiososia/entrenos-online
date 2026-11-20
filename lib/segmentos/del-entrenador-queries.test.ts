import { beforeEach, describe, expect, it, vi } from "vitest";

import { filaDeLaTraza, trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { baseDePrueba, type BaseDePrueba } from "./base-de-prueba";
import { instanteALaDistancia } from "./medidas";
import { camino, salidaPor } from "./salida-inventada";

let base: BaseDePrueba;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => base.cliente }));

import {
  leerOrigenParaCrear,
  leerSalidasParaCrear,
  leerSegmentoConSusAtletas,
  leerSegmentosDeLaActividad,
  leerSegmentosDeLaSesion,
  leerSegmentosDelAtleta,
  leerSegmentosDelEntrenador,
} from "./del-entrenador-queries";

const COACH = "00000000-0000-0000-0000-000000000001";
const ANA = "00000000-0000-0000-0000-000000000021";
const BEA = "00000000-0000-0000-0000-000000000022";

// Una salida de 6 km: 2 km llanos, una cuesta de 1,8 km al 6,5 % y llano.
const TRAZA = trazaResumidaDeLaSerie(
  salidaPor(camino([[0, 0], [6000, 0]]), { velocidad: () => 5, altitud: (m) => 900 + Math.max(0, Math.min(1800, m - 2000)) * 0.065 }),
)!;
const T0 = instanteALaDistancia(TRAZA, 2000, "sale").t_s;
const T1 = instanteALaDistancia(TRAZA, 3800, "llega").t_s;

const segmento = (id: string, dueno: Record<string, unknown>, nombre: string, extra: Record<string, unknown> = {}) => ({
  id,
  athlete_id: null,
  coach_id: null,
  ...dueno,
  nombre,
  deporte: "bici",
  tipo: "subida",
  largo_m: 1800,
  subida_m: 117,
  pendiente_pct: 6.5,
  tolerancia_m: 25,
  min_lat: 40,
  min_lon: -4,
  max_lat: 40.1,
  max_lon: -3.9,
  version: 1,
  buscado_at: "2026-10-12T09:00:00Z",
  archivado_at: null,
  created_at: "2026-10-01T00:00:00Z",
  puntos: "_p~iF~ps|U_ulLnnqC",
  alturas: null,
  ...extra,
});

const paso = (id: string, segmentoId: string, athleteId: string, actividadId: string, dia: string, duracion: number, extra: Record<string, unknown> = {}) => ({
  id,
  segmento_id: segmentoId,
  athlete_id: athleteId,
  actividad_id: actividadId,
  indice: 1,
  inicio_at: `${dia}T08:10:00Z`,
  t_inicio_s: T0,
  duracion_s: duracion,
  pausa_s: 0,
  distancia_m: 1800,
  potencia_w: 250,
  np_w: null,
  fc_media: 150,
  cadencia: 85,
  velocidad_ms: 5,
  vam_mh: 1200,
  calidad: "ok",
  ...extra,
});

const ATLETAS = [
  { id: ANA, first_name: "Ana", last_name: "Ruiz" },
  { id: BEA, first_name: "Bea", last_name: "Gil" },
];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("leerSegmentosDelEntrenador", () => {
  it("SUS segmentos con cuántos atletas, cuántas veces y el último paso; los archivados, al final; los de un atleta no salen", async () => {
    base = baseDePrueba({
      segmentos: [
        segmento("c1", { coach_id: COACH }, "Puerto"),
        segmento("c2", { coach_id: COACH }, "Sin pasos"),
        segmento("c3", { coach_id: COACH }, "Viejo", { archivado_at: "2026-11-01T00:00:00Z" }),
        segmento("a1", { athlete_id: ANA }, "El de Ana"),
        segmento("x1", { coach_id: "otro" }, "De otro entrenador"),
      ],
      segmento_pasos: [
        paso("p1", "c1", ANA, "i100", "2026-10-12", 600),
        paso("p2", "c1", ANA, "i101", "2026-10-20", 590),
        paso("p3", "c1", BEA, "i200", "2026-10-15", 640),
        paso("p4", "c3", BEA, "i201", "2026-11-05", 300),
        paso("p5", "a1", ANA, "i100", "2026-10-12", 100),
      ],
    });
    const r = await leerSegmentosDelEntrenador(COACH);
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.datos.map((s) => [s.nombre, s.resumen.atletas, s.resumen.veces, s.resumen.ultimoAt?.slice(0, 10) ?? null])).toEqual([
      ["Puerto", 2, 3, "2026-10-20"],
      ["Sin pasos", 0, 0, null],
      ["Viejo", 1, 1, "2026-11-05"],
    ]);
    expect(r.datos.every((s) => s.delEntrenador)).toBe(true);
    expect(base.escrituras).toEqual([]);
    expect(base.rpcs).toEqual([]);
  });

  it("sin las tablas se dice; otro fallo no es una lista vacía", async () => {
    base = baseDePrueba({}, { errores: { segmentos: { code: "PGRST205", message: "no existe" } } });
    expect(await leerSegmentosDelEntrenador(COACH)).toEqual({ estado: "sin-tabla" });
    base = baseDePrueba({}, { errores: { segmentos: { code: "57014", message: "timeout" } } });
    expect(await leerSegmentosDelEntrenador(COACH)).toEqual({ estado: "error" });
  });
});

describe("leerSegmentoConSusAtletas", () => {
  const tablas = () => ({
    segmentos: [segmento("c1", { coach_id: COACH }, "Puerto"), segmento("a1", { athlete_id: ANA }, "El de Ana")],
    segmento_pasos: [
      paso("p1", "c1", ANA, "i100", "2026-10-12", 600, { potencia_w: 260 }),
      paso("p2", "c1", ANA, "i101", "2026-10-20", 590, { potencia_w: null }),
      paso("p3", "c1", BEA, "i200", "2026-10-15", 640, { potencia_w: 210 }),
      paso("p5", "a1", ANA, "i100", "2026-10-12", 100),
    ],
    athletes: ATLETAS,
    // `peso` es el alias de `datos->icu_weight` (la base de mentira no lo resuelve).
    intervals_activities: [
      { id: "i100", peso: 65 },
      { id: "i200", peso: "no es un número" },
    ],
  });

  it("uno suyo: los pasos de TODOS sus atletas, cada uno contra su propio mejor, con los W/kg del peso de ese día", async () => {
    base = baseDePrueba(tablas());
    const r = await leerSegmentoConSusAtletas(COACH, "c1");
    if (r.estado !== "ok" || !r.datos) throw new Error("no se leyó");
    expect(r.datos.esMio).toBe(true);
    expect(r.datos.deAtleta).toBeNull();
    expect(r.datos.filas.map((f) => [f.paso.id, f.atleta, f.esSuMejor, f.deltaS])).toEqual([
      ["p2", "Ana Ruiz", true, 0],
      ["p3", "Bea Gil", true, 0],
      ["p1", "Ana Ruiz", false, 10],
    ]);
    const de = (id: string) => r.datos!.filas.find((f) => f.paso.id === id)!;
    expect(de("p1").wKg).toBe(4);
    // Sin potencia no se pide su peso; con un peso que no es un número, sin W/kg.
    expect(de("p2").wKg).toBeNull();
    expect(de("p3").wKg).toBeNull();
    expect(base.escrituras).toEqual([]);
    expect(base.rpcs).toEqual([]);
  });

  it("el de uno de sus atletas: se ve, no es suyo, y dice de quién es", async () => {
    base = baseDePrueba(tablas());
    const r = await leerSegmentoConSusAtletas(COACH, "a1");
    if (r.estado !== "ok" || !r.datos) throw new Error("no se leyó");
    expect(r.datos).toMatchObject({ esMio: false, deAtleta: "Ana Ruiz" });
    expect(r.datos.filas.map((f) => f.paso.id)).toEqual(["p5"]);
  });

  it("uno que no existe (o que la base no le deja ver) no es un error", async () => {
    base = baseDePrueba(tablas());
    expect(await leerSegmentoConSusAtletas(COACH, "nada")).toEqual({ estado: "ok", datos: null });
  });

  it("si los pesos no se pueden leer, la ficha sale igual, sin W/kg", async () => {
    base = baseDePrueba(tablas(), { errores: { intervals_activities: { code: "57014", message: "timeout" } } });
    const r = await leerSegmentoConSusAtletas(COACH, "c1");
    if (r.estado !== "ok" || !r.datos) throw new Error("no se leyó");
    expect(r.datos.filas).toHaveLength(3);
    expect(r.datos.filas.every((f) => f.wKg === null)).toBe(true);
  });
});

describe("crear: las salidas y el origen", () => {
  const actividad = (id: string, athleteId: string, type: string, dia: string, extra: Record<string, unknown> = {}) => ({
    id,
    athlete_id: athleteId,
    name: `Salida ${id}`,
    type,
    trainer: false,
    start_date_local: `${dia}T09:00:00`,
    distance_m: 6000,
    ...extra,
  });
  const tablas = () => ({
    intervals_activities: [
      actividad("i100", ANA, "Ride", "2026-10-12"),
      actividad("i101", ANA, "Swim", "2026-10-13"),
      actividad("i102", ANA, "Ride", "2026-10-14", { trainer: true }),
      actividad("i103", ANA, "Run", "2026-10-15"),
      actividad("i200", BEA, "Ride", "2026-10-16"),
    ],
    // i103 no tiene traza guardada.
    actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }, { ...filaDeLaTraza(TRAZA, "i200", BEA) }],
    athletes: ATLETAS,
  });

  it("las salidas de bici y carrera al aire libre CON recorrido guardado, la más reciente primero, con su atleta", async () => {
    base = baseDePrueba(tablas());
    const r = await leerSalidasParaCrear();
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.datos.map((s) => [s.id, s.atleta, s.deporte, s.dia])).toEqual([
      ["i200", "Bea Gil", "bici", "2026-10-16"],
      ["i100", "Ana Ruiz", "bici", "2026-10-12"],
    ]);
    const deAna = await leerSalidasParaCrear(ANA);
    if (deAna.estado !== "ok") throw new Error(deAna.estado);
    expect(deAna.datos.map((s) => s.id)).toEqual(["i100"]);
  });

  it("también las de los ficheros de TrainingPeaks (`tp-…`), y la que está por las dos fuentes sale UNA vez, con la de icu", async () => {
    const TP_GEMELA = "tp-30000000-0000-4000-8000-000000000001";
    const TP_SOLA = "tp-30000000-0000-4000-8000-000000000002";
    base = baseDePrueba({
      ...tablas(),
      intervals_activities: [actividad("i100", ANA, "Ride", "2026-10-12", { moving_time_s: 3600 })],
      trainingpeaks_activities: [
        // La del 12-oct es la misma salida que i100 (mismo día, familia y duración); la de 2025 solo está en TrainingPeaks.
        { id: TP_GEMELA, athlete_id: ANA, workout_day: "2026-10-12", sport_type: "Ride", moving_time_s: 3620, name: "Puerto (TP)", distance_m: 6000 },
        { id: TP_SOLA, athlete_id: BEA, workout_day: "2025-03-01", sport_type: "Run", moving_time_s: 2700, name: "Rodaje largo", distance_m: "21097.50" },
      ],
      // `instante` suelto: la base de mentira no entiende `detalle->salida->>instante`.
      trainingpeaks_detalle: [
        { actividad_id: TP_GEMELA, instante: "2026-10-12T07:00:01.000Z" },
        { actividad_id: TP_SOLA, instante: "2025-03-01T07:15:00.000Z" },
      ],
      actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }, { ...filaDeLaTraza(TRAZA, TP_GEMELA, ANA) }, { ...filaDeLaTraza(TRAZA, TP_SOLA, BEA) }],
    });
    const r = await leerSalidasParaCrear();
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.datos.map((s) => [s.id, s.atleta, s.deporte, s.dia, s.distanciaM])).toEqual([
      ["i100", "Ana Ruiz", "bici", "2026-10-12", 6000],
      [TP_SOLA, "Bea Gil", "carrera", "2025-03-01", 21097.5],
    ]);
    expect(base.escrituras).toEqual([]);
    expect(base.rpcs).toEqual([]);
  });

  it("si las salidas no se pueden leer, se dice (`error`), no una lista vacía", async () => {
    base = baseDePrueba(tablas(), { errores: { trainingpeaks_activities: { code: "57014", message: "timeout" } } });
    expect(await leerSalidasParaCrear()).toEqual({ estado: "error" });
  });

  it("el origen: la traza solo con lo que la pantalla enseña (sin potencia ni pulso) y las subidas de la salida", async () => {
    base = baseDePrueba(tablas());
    const r = await leerOrigenParaCrear(ANA, "i100");
    if (r.estado !== "ok" || !r.datos) throw new Error("no se leyó");
    expect(r.datos).toMatchObject({ actividadId: "i100", athleteId: ANA, atleta: "Ana Ruiz", deporte: "bici", dia: "2026-10-12" });
    expect(Object.keys(r.datos.traza.canales as Record<string, string>).sort()).toEqual(["alt_m", "d_m", "mov_s", "t_s"]);
    expect(r.datos.subidas).toHaveLength(1);
    expect(Math.abs(r.datos.subidas[0].desdeM - 2000)).toBeLessThan(150);
  });

  it("una actividad de otro atleta, sin traza o que no es de bici ni carrera no sirve", async () => {
    base = baseDePrueba(tablas());
    expect(await leerOrigenParaCrear(BEA, "i100")).toEqual({ estado: "ok", datos: null });
    expect(await leerOrigenParaCrear(ANA, "i103")).toEqual({ estado: "ok", datos: null });
    expect(await leerOrigenParaCrear(ANA, "i101")).toEqual({ estado: "ok", datos: null });
  });
});

describe("leerSegmentosDeLaActividad", () => {
  const SEGMENTOS = [
    { id: "a1", athlete_id: ANA, coach_id: null, nombre: "El de Ana", deporte: "bici", tipo: "subida" },
    { id: "c1", athlete_id: null, coach_id: COACH, nombre: "Puerto", deporte: "bici", tipo: "subida" },
  ];

  it("de una actividad de la que no se cortan segmentos no hay nada, y ni se mira la base", async () => {
    base = baseDePrueba({ actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }], segmento_pasos: [], segmentos: [] });
    expect(await leerSegmentosDeLaActividad(ANA, "i100", "VirtualRide", null)).toBeNull();
    expect(await leerSegmentosDeLaActividad(ANA, "i100", "Swim", null)).toBeNull();
    expect(base.lecturas).toEqual([]);
    expect(await leerSegmentosDeLaActividad(ANA, "i999", "Ride", null)).toBeNull();
  });

  it("sin pasos: la cuesta de la salida, propuesta, con su n.º entre todas", async () => {
    base = baseDePrueba({ actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }], segmento_pasos: [], segmentos: SEGMENTOS });
    const r = (await leerSegmentosDeLaActividad(ANA, "i100", "Ride", null))!;
    expect(r.pasos).toEqual([]);
    expect(r.subidas.map((s) => s.numero)).toEqual([1]);
  });

  it("los pasos por los del atleta y por los del entrenador, marcados, con el puesto entre los de ESE atleta; la subida ya guardada no se propone", async () => {
    base = baseDePrueba({
      actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }],
      segmentos: SEGMENTOS,
      segmento_pasos: [
        paso("p1", "c1", ANA, "i100", "2026-10-12", T1 - T0),
        paso("p0", "c1", ANA, "i050", "2026-06-03", T1 - T0 + 30),
        // Bea es más rápida: no cuenta para el puesto de Ana.
        paso("p9", "c1", BEA, "i200", "2026-10-15", 1),
      ],
    });
    const r = (await leerSegmentosDeLaActividad(ANA, "i100", "Ride", null))!;
    expect(r.pasos).toHaveLength(1);
    expect(r.pasos![0]).toMatchObject({ segmento: { id: "c1", delEntrenador: true }, puesto: 1, de: 2, esElMejor: true });
    expect(r.subidas).toEqual([]);
    expect(base.escrituras).toEqual([]);
    expect(base.rpcs).toEqual([]);
  });

  it("sin las tablas no hay pasos ni propuestas; otro fallo se dice (`pasos: null`)", async () => {
    base = baseDePrueba({ actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }] }, { errores: { segmento_pasos: { code: "PGRST205", message: "no existe" } } });
    expect(await leerSegmentosDeLaActividad(ANA, "i100", "Ride", null)).toEqual({ actividadId: "i100", deporte: "bici", pasos: [], subidas: [] });
    base = baseDePrueba({ actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }] }, { errores: { segmento_pasos: { code: "57014", message: "timeout" } } });
    expect(await leerSegmentosDeLaActividad(ANA, "i100", "Ride", null)).toEqual({ actividadId: "i100", deporte: "bici", pasos: null, subidas: [] });
  });
});

describe("leerSegmentosDelAtleta", () => {
  it("los SUYOS (también sin tiempos) y los del entrenador en los que tiene alguno; el resumen es solo de SUS pasos", async () => {
    base = baseDePrueba({
      segmentos: [
        segmento("a1", { athlete_id: ANA }, "El de Ana"),
        segmento("a2", { athlete_id: ANA }, "Otro de Ana, sin tiempos"),
        segmento("c1", { coach_id: COACH }, "Puerto"),
        segmento("c2", { coach_id: COACH }, "Por el que Ana no ha pasado"),
        segmento("b1", { athlete_id: BEA }, "El de Bea"),
      ],
      segmento_pasos: [
        paso("p1", "c1", ANA, "i100", "2026-10-20", 600),
        paso("p2", "c1", BEA, "i200", "2026-10-25", 500),
        paso("p3", "a1", ANA, "i100", "2026-10-12", 100),
        paso("p4", "c2", BEA, "i200", "2026-10-25", 500),
      ],
    });
    const r = await leerSegmentosDelAtleta(ANA);
    if (r.estado !== "ok") throw new Error(r.estado);
    expect(r.datos.map((s) => [s.nombre, s.delEntrenador, s.resumen.veces, s.resumen.mejor?.duracionS ?? null])).toEqual([
      ["Puerto", true, 1, 600],
      ["El de Ana", false, 1, 100],
      ["Otro de Ana, sin tiempos", false, 0, null],
    ]);
    expect(base.escrituras).toEqual([]);
    expect(base.rpcs).toEqual([]);
  });
});

describe("las salidas de TrainingPeaks con su recorrido reimportado (`tp-…`)", () => {
  const TP = "tp-30000000-0000-4000-8000-000000000001";
  const tablas = () => ({
    actividad_trazas: [{ ...filaDeLaTraza(TRAZA, "i100", ANA) }, { ...filaDeLaTraza(TRAZA, TP, ANA) }],
    intervals_activities: [],
    trainingpeaks_activities: [{ id: TP, athlete_id: ANA, workout_day: "2025-03-01", sport_type: "Ride", moving_time_s: 1200, name: "Rodaje por la sierra" }],
    // `instante` suelto: la base de mentira no entiende `detalle->salida->>instante`.
    trainingpeaks_detalle: [{ actividad_id: TP, instante: "2025-03-01T08:00:00.000Z" }],
    athletes: ATLETAS,
    segmentos: [segmento("c1", { coach_id: COACH }, "Cuesta del entrenador")],
    segmento_pasos: [paso("p1", "c1", ANA, TP, "2025-03-01", T1 - T0)],
  });

  it("el detalle de una sesión que solo está en TrainingPeaks enseña sus pasos, medidos sobre SU traza", async () => {
    base = baseDePrueba(tablas());
    const r = (await leerSegmentosDeLaSesion(ANA, { intervals_id: null, trainingpeaks_id: TP, sport_type: "Ride", trainer: null }))!;
    expect(r.actividadId).toBe(TP);
    expect(r.pasos).toHaveLength(1);
    expect(base.escrituras).toEqual([]);
    expect(base.rpcs).toEqual([]);
  });

  it("si la sesión está por las dos fuentes y la de icu tiene traza, manda la de icu; si no la tiene, la de TrainingPeaks", async () => {
    base = baseDePrueba(tablas());
    const dos = { intervals_id: "i100", trainingpeaks_id: TP, sport_type: "Ride", trainer: false };
    expect((await leerSegmentosDeLaSesion(ANA, dos))!.actividadId).toBe("i100");
    base = baseDePrueba({ ...tablas(), actividad_trazas: [{ ...filaDeLaTraza(TRAZA, TP, ANA) }] });
    expect((await leerSegmentosDeLaSesion(ANA, dos))!.actividadId).toBe(TP);
    // Sin ninguna traza (un rodillo, una sesión sin fichero) no hay nada que enseñar.
    base = baseDePrueba({ ...tablas(), actividad_trazas: [] });
    expect(await leerSegmentosDeLaSesion(ANA, dos)).toBeNull();
  });

  it("se puede cortar un segmento de ella: el origen dice su nombre y su día", async () => {
    base = baseDePrueba(tablas());
    const r = await leerOrigenParaCrear(ANA, TP);
    expect(r.estado).toBe("ok");
    expect(r.estado === "ok" && r.datos).toMatchObject({ actividadId: TP, nombre: "Rodaje por la sierra", dia: "2025-03-01", deporte: "bici" });
  });
});
