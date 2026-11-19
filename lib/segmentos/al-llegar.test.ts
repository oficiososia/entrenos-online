import { beforeEach, describe, expect, it, vi } from "vitest";

import { codificarPolilinea } from "@/lib/actividades/traza";
import { filaDeLaTraza, trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { detectarAlLlegar, leerActividadesParaMedir, medirTrazasRecienGuardadas, medirYGuardar, pasosDeLaActividad, pasosParaGuardar, type ActividadParaMedir } from "./al-llegar";
import { baseDePrueba } from "./base-de-prueba";
import type { PasoDetectado } from "./detectar";
import { aGrados, camino, curva, salidaPor, type Metro } from "./salida-inventada";
import { segmentoConFormaDeFila, type FilaDeSegmento } from "./segmento";

const ATLETA = "00000000-0000-0000-0000-000000000021";
const COACH = "00000000-0000-0000-0000-000000000001";

// Una salida que llega, sube una cuesta revirada de ~2 km y sigue.
const FIN_X = 300 * 2 * Math.PI;
const CUESTA = curva(0, FIN_X, (x) => 150 * Math.sin(x / 300));
const SALIDA = [...camino([[-1000, -500], [0, 0]]), ...CUESTA, ...camino([[FIN_X, 0], [FIN_X + 800, 400]])];
const TRAZA = trazaResumidaDeLaSerie(salidaPor(SALIDA))!;
const FILA_DE_TRAZA = filaDeLaTraza(TRAZA, "i100", ATLETA);

/** La fila de un segmento por un camino del plano. */
function filaDeSegmento(id: string, c: readonly Metro[], extra: Partial<FilaDeSegmento> & { athlete_id?: string | null; coach_id?: string | null } = {}): FilaDeSegmento {
  const puntos = c.filter((_, i) => i % 4 === 0 || i === c.length - 1).map(aGrados);
  const lats = puntos.map((p) => p[0]);
  const lons = puntos.map((p) => p[1]);
  return {
    id,
    athlete_id: ATLETA,
    coach_id: null,
    nombre: id,
    deporte: "bici",
    tipo: "subida",
    largo_m: 2000,
    subida_m: 120,
    pendiente_pct: 6,
    tolerancia_m: 25,
    min_lat: Math.min(...lats),
    min_lon: Math.min(...lons),
    max_lat: Math.max(...lats),
    max_lon: Math.max(...lons),
    version: 1,
    buscado_at: null,
    archivado_at: null,
    puntos: codificarPolilinea(puntos),
    alturas: null,
    ...extra,
  } as FilaDeSegmento;
}

const ACTIVIDAD: ActividadParaMedir = { id: "i100", tipo: "Ride", rodillo: false, inicio: "2026-10-12T08:00:00Z" };
const CUESTA_DE_ANA = segmentoConFormaDeFila(filaDeSegmento("cuesta", CUESTA))!;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("pasosParaGuardar", () => {
  const paso = { indice: 1, t_inicio_s: 140.5, duracion_s: 250 } as PasoDetectado;
  it("cada paso lleva el instante en que empezó", () => {
    expect(pasosParaGuardar([paso], "2026-10-12T08:00:00Z")).toEqual([{ ...paso, inicio_at: "2026-10-12T08:02:20.500Z" }]);
  });
  it("sin el comienzo de la actividad no se puede fechar: ninguno", () => {
    expect(pasosParaGuardar([paso], null)).toEqual([]);
    expect(pasosParaGuardar([paso], "ayer")).toEqual([]);
  });
});

describe("pasosDeLaActividad", () => {
  it("la salida que sube la cuesta da su paso", () => {
    const pasos = pasosDeLaActividad(CUESTA_DE_ANA, ACTIVIDAD, TRAZA)!;
    expect(pasos).toHaveLength(1);
    expect(pasos[0].calidad).toBe("ok");
    expect(Date.parse(pasos[0].inicio_at)).toBeGreaterThan(Date.parse("2026-10-12T08:02:00Z"));
  });
  it("otro deporte, el rodillo o una caja que no lo contiene: no le toca", () => {
    expect(pasosDeLaActividad(CUESTA_DE_ANA, { ...ACTIVIDAD, tipo: "Run" }, TRAZA)).toBeNull();
    expect(pasosDeLaActividad(CUESTA_DE_ANA, { ...ACTIVIDAD, rodillo: true }, TRAZA)).toBeNull();
    const lejos = segmentoConFormaDeFila(filaDeSegmento("lejos", CUESTA.map(([x, y]) => [x + 20_000, y] as const)))!;
    expect(pasosDeLaActividad(lejos, ACTIVIDAD, TRAZA)).toBeNull();
  });
  it("le toca pero no pasa: lista vacía (lo que hubiera guardado se borra)", () => {
    // Dentro de su caja, pero por otro sitio.
    const otra = segmentoConFormaDeFila(filaDeSegmento("otra", camino([[200, -300], [1200, -300]])))!;
    expect(pasosDeLaActividad(otra, ACTIVIDAD, TRAZA)).toEqual([]);
  });
});

describe("medirYGuardar", () => {
  it("guarda por la función de la base y devuelve cuántos quedan", async () => {
    const base = baseDePrueba({});
    expect(await medirYGuardar(base.cliente, CUESTA_DE_ANA, ACTIVIDAD, TRAZA)).toBe(1);
    expect(base.rpcs).toHaveLength(1);
    expect(base.rpcs[0].nombre).toBe("segmento_pasos_reemplazar");
    expect(base.rpcs[0].args).toMatchObject({ p_segmento_id: "cuesta", p_actividad_id: "i100" });
    const [paso] = base.rpcs[0].args.p_pasos as Array<Record<string, unknown>>;
    expect(Object.keys(paso).sort()).toEqual(
      ["cadencia", "calidad", "distancia_m", "duracion_s", "fc_media", "indice", "inicio_at", "np_w", "pausa_s", "potencia_w", "t_inicio_s", "vam_mh", "velocidad_ms"].sort(),
    );
  });
  it("si no le toca no llama a la base; si la base falla o no lo ve, `null`", async () => {
    const base = baseDePrueba({});
    expect(await medirYGuardar(base.cliente, CUESTA_DE_ANA, { ...ACTIVIDAD, tipo: "Run" }, TRAZA)).toBeNull();
    expect(base.rpcs).toHaveLength(0);
    const rota = baseDePrueba({}, { rpc: () => ({ data: null, error: { message: "no" } }) });
    expect(await medirYGuardar(rota.cliente, CUESTA_DE_ANA, ACTIVIDAD, TRAZA)).toBeNull();
    const ajena = baseDePrueba({}, { rpc: () => ({ data: -1, error: null }) });
    expect(await medirYGuardar(ajena.cliente, CUESTA_DE_ANA, ACTIVIDAD, TRAZA)).toBeNull();
  });
});

describe("detectarAlLlegar", () => {
  const tablas = () => ({
    actividad_trazas: [{ ...FILA_DE_TRAZA }],
    intervals_activities: [{ id: "i100", type: "Ride", trainer: false, start_date: "2026-10-12T08:00:00Z", start_date_local: "2026-10-12T10:00:00" }],
    segmentos: [
      filaDeSegmento("cuesta", CUESTA),
      filaDeSegmento("del-entrenador", CUESTA.slice(0, 200), { athlete_id: null, coach_id: COACH }),
      filaDeSegmento("lejos", CUESTA.map(([x, y]) => [x + 20_000, y] as const)),
      filaDeSegmento("archivado", CUESTA, { archivado_at: "2026-11-01T00:00:00Z" }),
      filaDeSegmento("de-carrera", CUESTA, { deporte: "carrera" }),
      filaDeSegmento("de-otra", CUESTA, { athlete_id: "00000000-0000-0000-0000-000000000022" }),
    ] as unknown as Array<Record<string, unknown>>,
  });

  it("mide la actividad contra los segmentos que le tocan: los suyos y los de su entrenador", async () => {
    const base = baseDePrueba(tablas());
    expect(await detectarAlLlegar(base.cliente, "i100")).toBe(2);
    // El lejano no pasa el prefiltro de la caja; el de otro deporte no le toca; el archivado y el de otra atleta, ni se leen.
    expect(base.rpcs.map((r) => r.args.p_segmento_id)).toEqual(["cuesta", "del-entrenador"]);
    expect(base.rpcs.every((r) => r.nombre === "segmento_pasos_reemplazar")).toBe(true);
  });

  it("sin traza, sin actividad o si no es una salida de bici o carrera, no hace nada", async () => {
    const sinTraza = baseDePrueba({ ...tablas(), actividad_trazas: [] });
    expect(await detectarAlLlegar(sinTraza.cliente, "i100")).toBe(0);
    const virtual = baseDePrueba({ ...tablas(), intervals_activities: [{ id: "i100", type: "VirtualRide", trainer: false, start_date: "2026-10-12T08:00:00Z" }] });
    expect(await detectarAlLlegar(virtual.cliente, "i100")).toBe(0);
    expect(sinTraza.rpcs).toEqual([]);
    expect(virtual.rpcs).toEqual([]);
  });

  it("sin las tablas (migración sin aplicar) calla; con otro fallo lo registra; nunca lanza", async () => {
    const sinTabla = baseDePrueba(tablas(), { errores: { segmentos: { code: "PGRST205", message: "no existe" } } });
    expect(await detectarAlLlegar(sinTabla.cliente, "i100")).toBe(0);
    expect(console.error).not.toHaveBeenCalled();
    const rota = baseDePrueba(tablas(), { errores: { segmentos: { code: "57014", message: "timeout" } } });
    expect(await detectarAlLlegar(rota.cliente, "i100")).toBe(0);
    expect(console.error).toHaveBeenCalled();
    const explota = { from: () => { throw new Error("sin red"); } };
    expect(await detectarAlLlegar(explota as never, "i100")).toBe(0);
  });
});

describe("las dos fuentes: intervals.icu (`i…`) y TrainingPeaks (`tp-…`)", () => {
  const TP_GEMELA = "tp-30000000-0000-4000-8000-000000000001";
  const TP_SOLA = "tp-30000000-0000-4000-8000-000000000002";
  const SIN_DETALLE = "tp-30000000-0000-4000-8000-000000000003";
  /**
   * La salida del 12-oct está por las dos fuentes (misma familia, 20 s de
   * diferencia); la de marzo de 2025, solo en TrainingPeaks. `instante` va
   * suelto en la fila del detalle: la base de mentira no entiende
   * `detalle->salida->>instante` y devuelve la fila entera.
   */
  const tablas = (extra: Record<string, Array<Record<string, unknown>>> = {}) => ({
    intervals_activities: [
      { id: "i100", athlete_id: ATLETA, type: "Ride", trainer: false, start_date: "2026-10-12T08:00:00Z", start_date_local: "2026-10-12T10:00:00", moving_time_s: 3600 },
    ],
    trainingpeaks_activities: [
      { id: TP_GEMELA, athlete_id: ATLETA, workout_day: "2026-10-12", sport_type: "Ride", moving_time_s: 3620 },
      { id: TP_SOLA, athlete_id: ATLETA, workout_day: "2025-03-01", sport_type: "Ride", moving_time_s: 2700 },
      { id: SIN_DETALLE, athlete_id: ATLETA, workout_day: "2025-03-02", sport_type: "Run", moving_time_s: 1800 },
    ],
    trainingpeaks_detalle: [
      { actividad_id: TP_GEMELA, instante: "2026-10-12T08:00:01.000Z" },
      { actividad_id: TP_SOLA, instante: "2025-03-01T07:15:00.000Z" },
    ],
    actividad_trazas: [{ ...FILA_DE_TRAZA }, { ...FILA_DE_TRAZA, actividad_id: TP_GEMELA }, { ...FILA_DE_TRAZA, actividad_id: TP_SOLA }],
    segmentos: [filaDeSegmento("cuesta", CUESTA)] as unknown as Array<Record<string, unknown>>,
    ...extra,
  });

  it("el deporte y el comienzo de cada una salen de su sitio: UNA lectura para las dos", async () => {
    const base = baseDePrueba(tablas());
    const m = (await leerActividadesParaMedir(base.cliente, ["i100", TP_SOLA, SIN_DETALLE]))!;
    expect(m.get("i100")).toEqual({ id: "i100", tipo: "Ride", rodillo: false, inicio: "2026-10-12T08:00:00Z", nombre: null, dia: "2026-10-12" });
    // La sesión de TrainingPeaks no tiene hora: la pone el detalle de su fichero. Nunca es rodillo (solo se guarda al aire libre).
    expect(m.get(TP_SOLA)).toEqual({ id: TP_SOLA, tipo: "Ride", rodillo: false, inicio: "2025-03-01T07:15:00.000Z", nombre: null, dia: "2025-03-01", eclipsadaPor: null });
    // Sin detalle guardado no hay comienzo: sus pasos no se pueden fechar.
    expect(m.get(SIN_DETALLE)).toMatchObject({ tipo: "Run", inicio: null });
    expect(pasosParaGuardar([{ indice: 1, t_inicio_s: 10, duracion_s: 20 } as PasoDetectado], m.get(SIN_DETALLE)!.inicio)).toEqual([]);
  });

  it("la misma salida por las dos fuentes: la de TrainingPeaks va eclipsada si la de icu tiene traza; si no la tiene, no", async () => {
    const conTraza = baseDePrueba(tablas());
    expect((await leerActividadesParaMedir(conTraza.cliente, [TP_GEMELA]))!.get(TP_GEMELA)).toMatchObject({ eclipsadaPor: "i100", inicio: "2026-10-12T08:00:01.000Z" });
    const sinLaDeIcu = baseDePrueba(tablas({ actividad_trazas: [{ ...FILA_DE_TRAZA, actividad_id: TP_GEMELA }] }));
    expect((await leerActividadesParaMedir(sinLaDeIcu.cliente, [TP_GEMELA]))!.get(TP_GEMELA)).toMatchObject({ eclipsadaPor: null });
    // Otra duración (más del 10 % y de 3 min): no es la misma sesión.
    const otraSesion = baseDePrueba(tablas({ intervals_activities: [{ id: "i100", athlete_id: ATLETA, type: "Ride", trainer: false, start_date: "2026-10-12T08:00:00Z", start_date_local: "2026-10-12T10:00:00", moving_time_s: 7200 }] }));
    expect((await leerActividadesParaMedir(otraSesion.cliente, [TP_GEMELA]))!.get(TP_GEMELA)).toMatchObject({ eclipsadaPor: null });
  });

  it("si no se puede leer una de las tablas, `null` (no se mide a ciegas)", async () => {
    const rota = baseDePrueba(tablas(), { errores: { trainingpeaks_detalle: { code: "57014", message: "timeout" } } });
    expect(await leerActividadesParaMedir(rota.cliente, [TP_SOLA])).toBeNull();
  });

  it("una sesión eclipsada no deja pasos: lista vacía, para que los que tuviera se quiten", () => {
    expect(pasosDeLaActividad(CUESTA_DE_ANA, { ...ACTIVIDAD, id: TP_GEMELA, eclipsadaPor: "i100" }, TRAZA)).toEqual([]);
  });

  describe("una sesión con dos fuentes da UN paso", () => {
    const pasosDe = (base: ReturnType<typeof baseDePrueba>, actividad: string) =>
      base.rpcs.filter((r) => r.args.p_actividad_id === actividad).map((r) => (r.args.p_pasos as unknown[]).length);

    it("la de TrainingPeaks llega cuando la de icu ya tiene traza: no deja ninguno", async () => {
      const base = baseDePrueba(tablas());
      expect(await medirTrazasRecienGuardadas(base.cliente, ATLETA, [{ ...FILA_DE_TRAZA, actividad_id: TP_GEMELA }])).toBe(0);
      expect(pasosDe(base, TP_GEMELA)).toEqual([0]);
      expect(pasosDe(base, "i100")).toEqual([]);
    });

    it("la de icu llega después: deja el suyo y quita los de su gemela de TrainingPeaks", async () => {
      const base = baseDePrueba(tablas());
      expect(await medirTrazasRecienGuardadas(base.cliente, ATLETA, [{ ...FILA_DE_TRAZA }])).toBe(1);
      expect(pasosDe(base, "i100")).toEqual([1]);
      expect(pasosDe(base, TP_GEMELA)).toEqual([0]);
      // La que va sola no se toca.
      expect(pasosDe(base, TP_SOLA)).toEqual([]);
    });

    it("la que solo está en TrainingPeaks se mide, con la hora de su fichero", async () => {
      const base = baseDePrueba(tablas());
      expect(await medirTrazasRecienGuardadas(base.cliente, ATLETA, [{ ...FILA_DE_TRAZA, actividad_id: TP_SOLA }])).toBe(1);
      const [paso] = base.rpcs[0].args.p_pasos as Array<{ inicio_at: string; t_inicio_s: number }>;
      expect(Date.parse(paso.inicio_at)).toBe(Date.parse("2025-03-01T07:15:00.000Z") + paso.t_inicio_s * 1000);
    });

    it("varias trazas de una vez (la importación): los segmentos se leen UNA vez; sin segmentos no se lee nada más", async () => {
      const base = baseDePrueba(tablas());
      const filas = [TP_SOLA, TP_GEMELA].map((id) => ({ ...FILA_DE_TRAZA, actividad_id: id }));
      expect(await medirTrazasRecienGuardadas(base.cliente, ATLETA, filas)).toBe(1);
      expect(base.lecturas.filter((t) => t === "segmentos")).toHaveLength(1);
      const sinSegmentos = baseDePrueba(tablas({ segmentos: [] }));
      expect(await medirTrazasRecienGuardadas(sinSegmentos.cliente, ATLETA, filas)).toBe(0);
      expect(sinSegmentos.lecturas).toEqual(["segmentos"]);
    });
  });
});
