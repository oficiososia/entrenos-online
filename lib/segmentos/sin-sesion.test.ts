// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { codificarPolilinea } from "@/lib/actividades/traza";
import { filaDeLaTraza, trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { aGrados, camino, curva, salidaPor, type Metro } from "./salida-inventada";
import { HORAS_DE_LA_RED, segmentosSinSesion, TRAZAS_POR_PASADA } from "./sin-sesion";

const ATLETA = "00000000-0000-0000-0000-000000000021";
const SECRETO = "s3creto";
const HOY = new Date("2026-11-18T05:00:00Z");

const FIN_X = 300 * 2 * Math.PI;
const CUESTA = curva(0, FIN_X, (x) => 150 * Math.sin(x / 300));
const SALIDA = [...camino([[-1000, -500], [0, 0]]), ...CUESTA, ...camino([[FIN_X, 0], [FIN_X + 800, 400]])];
const TRAZA = trazaResumidaDeLaSerie(salidaPor(SALIDA))!;

function segmento(id: string, c: readonly Metro[], extra: Record<string, unknown> = {}) {
  const puntos = c.filter((_, i) => i % 4 === 0 || i === c.length - 1).map(aGrados);
  const lats = puntos.map((p) => p[0]);
  const lons = puntos.map((p) => p[1]);
  return {
    id,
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
    ...extra,
  };
}

/** La traza como la devuelve `icu_traida_trazas_recientes`. */
function reciente(id: string, tipo = "Ride", rodillo = false) {
  const { actividad_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon } = filaDeLaTraza(TRAZA, id, ATLETA);
  return { actividad_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon, tipo, rodillo, inicio: "2026-11-17T08:00:00Z" };
}

type Rpc = (nombre: string, args: Record<string, unknown>) => { data: unknown; error: { code?: string; message: string } | null };

function cliente(rpc: Rpc) {
  const llamadas: Array<{ nombre: string; args: Record<string, unknown> }> = [];
  return {
    llamadas,
    supabase: {
      rpc: async (nombre: string, args: Record<string, unknown>) => {
        llamadas.push({ nombre, args });
        return rpc(nombre, args);
      },
    },
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("segmentosSinSesion", () => {
  it("un atleta sin segmentos cuesta UNA llamada", async () => {
    const c = cliente(() => ({ data: [], error: null }));
    expect(await segmentosSinSesion({ supabase: c.supabase, secreto: SECRETO, athleteId: ATLETA, hoy: HOY })).toEqual({ segmentos: 0, trazas: 0, pasos: 0 });
    expect(c.llamadas.map((l) => l.nombre)).toEqual(["icu_traida_segmentos"]);
    expect(c.llamadas[0].args).toEqual({ p_secret: SECRETO, p_athlete_id: ATLETA });
  });

  it("mide las trazas de las últimas 48 h contra sus segmentos y guarda por la RPC con secreto", async () => {
    const c = cliente((nombre, args) => {
      if (nombre === "icu_traida_segmentos") {
        return { data: [segmento("cuesta", CUESTA), segmento("lejos", CUESTA.map(([x, y]) => [x + 20_000, y] as const)), segmento("de-carrera", CUESTA, { deporte: "carrera" })], error: null };
      }
      if (nombre === "icu_traida_trazas_recientes") return { data: [reciente("i100"), reciente("i101", "Ride", true), reciente("i102", "Run")], error: null };
      return { data: (args.p_pasos as unknown[]).length, error: null };
    });
    const r = await segmentosSinSesion({ supabase: c.supabase, secreto: SECRETO, athleteId: ATLETA, hoy: HOY });
    // i100 sube la cuesta en bici; i101 es rodillo (no se mide); i102 la sube corriendo (el segmento de carrera).
    expect(r).toEqual({ segmentos: 3, trazas: 3, pasos: 2 });
    const trazas = c.llamadas.find((l) => l.nombre === "icu_traida_trazas_recientes")!;
    expect(trazas.args).toEqual({
      p_secret: SECRETO,
      p_athlete_id: ATLETA,
      p_desde: new Date(HOY.getTime() - HORAS_DE_LA_RED * 3_600_000).toISOString(),
      p_limite: TRAZAS_POR_PASADA,
    });
    const guardadas = c.llamadas.filter((l) => l.nombre === "icu_traida_pasos");
    expect(guardadas.map((l) => [l.args.p_segmento_id, l.args.p_actividad_id, (l.args.p_pasos as unknown[]).length])).toEqual([
      ["cuesta", "i100", 1],
      ["de-carrera", "i102", 1],
    ]);
    expect(guardadas[0].args).toMatchObject({ p_secret: SECRETO, p_athlete_id: ATLETA });
    const [paso] = guardadas[0].args.p_pasos as Array<{ inicio_at: string; duracion_s: number; calidad: string }>;
    expect(paso.calidad).toBe("ok");
    expect(Date.parse(paso.inicio_at)).toBeGreaterThan(Date.parse("2026-11-17T08:02:00Z"));
  });

  it("sin la migración (la función no existe) calla; con otro fallo lo registra; nunca lanza", async () => {
    const sin = cliente(() => ({ data: null, error: { code: "PGRST202", message: "no existe" } }));
    expect(await segmentosSinSesion({ supabase: sin.supabase, secreto: SECRETO, athleteId: ATLETA })).toEqual({ segmentos: 0, trazas: 0, pasos: 0 });
    expect(console.error).not.toHaveBeenCalled();

    const rota = cliente((nombre) => (nombre === "icu_traida_segmentos" ? { data: [segmento("cuesta", CUESTA)], error: null } : { data: null, error: { message: "timeout" } }));
    expect(await segmentosSinSesion({ supabase: rota.supabase, secreto: SECRETO, athleteId: ATLETA })).toEqual({ segmentos: 1, trazas: 0, pasos: 0 });
    expect(console.error).toHaveBeenCalled();

    const explota = { rpc: async () => { throw new Error("sin red"); } };
    expect(await segmentosSinSesion({ supabase: explota, secreto: SECRETO, athleteId: ATLETA })).toEqual({ segmentos: 0, trazas: 0, pasos: 0 });
  });

  it("si la escritura dice que no es suyo (-1), no cuenta", async () => {
    const c = cliente((nombre) => {
      if (nombre === "icu_traida_segmentos") return { data: [segmento("cuesta", CUESTA)], error: null };
      if (nombre === "icu_traida_trazas_recientes") return { data: [reciente("i100")], error: null };
      return { data: -1, error: null };
    });
    expect(await segmentosSinSesion({ supabase: c.supabase, secreto: SECRETO, athleteId: ATLETA, hoy: HOY })).toEqual({ segmentos: 1, trazas: 1, pasos: 0 });
  });
});
