import { beforeEach, describe, expect, it, vi } from "vitest";

import { codificarPolilinea } from "@/lib/actividades/traza";
import { filaDeLaTraza, trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { detectarAlLlegar, medirYGuardar, pasosDeLaActividad, pasosParaGuardar, type ActividadParaMedir } from "./al-llegar";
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
    // El lejano no pasa el prefiltro de la caja; el archivado, el de otro deporte y el de otra atleta, ni se leen.
    expect(base.rpcs.map((r) => r.args.p_segmento_id)).toEqual(["cuesta", "del-entrenador"]);
    expect(base.rpcs.every((r) => r.nombre === "segmento_pasos_reemplazar")).toBe(true);
  });

  it("sin traza, sin actividad o si no es una salida de bici o carrera, no hace nada", async () => {
    const sinTraza = baseDePrueba({ ...tablas(), actividad_trazas: [] });
    expect(await detectarAlLlegar(sinTraza.cliente, "i100")).toBe(0);
    const virtual = baseDePrueba({ ...tablas(), intervals_activities: [{ id: "i100", type: "VirtualRide", trainer: false, start_date: "2026-10-12T08:00:00Z" }] });
    expect(await detectarAlLlegar(virtual.cliente, "i100")).toBe(0);
    expect(virtual.lecturas).not.toContain("segmentos");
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
