import { beforeEach, describe, expect, it, vi } from "vitest";

import { codificarPolilinea } from "@/lib/actividades/traza";
import { filaDeLaTraza, trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { baseDePrueba, type BaseDePrueba } from "./base-de-prueba";
import { aGrados, camino, curva, salidaPor } from "./salida-inventada";

let base: BaseDePrueba;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => base.cliente }));

import { buscarEnHistorico, PRESUPUESTO_MS, TRAZAS_POR_TANDA } from "./historico";

const ATLETA = "00000000-0000-0000-0000-000000000021";
const FIN_X = 300 * 2 * Math.PI;
const CUESTA = curva(0, FIN_X, (x) => 150 * Math.sin(x / 300));
const SALIDA = [...camino([[-1000, -500], [0, 0]]), ...CUESTA, ...camino([[FIN_X, 0], [FIN_X + 800, 400]])];
const PASA = trazaResumidaDeLaSerie(salidaPor(SALIDA))!;
// Envuelve la cuesta (su caja la contiene) pero va por otro sitio.
const NO_PASA = trazaResumidaDeLaSerie(salidaPor(camino([[-1200, -700], [FIN_X + 900, -700], [FIN_X + 900, 600], [-1200, 600]])))!;
// Lejos: su caja no la contiene.
const LEJOS = trazaResumidaDeLaSerie(salidaPor(camino([[30_000, 0], [33_000, 0]])))!;

function segmento() {
  const puntos = CUESTA.filter((_, i) => i % 4 === 0 || i === CUESTA.length - 1).map(aGrados);
  const lats = puntos.map((p) => p[0]);
  const lons = puntos.map((p) => p[1]);
  return {
    id: "seg",
    athlete_id: ATLETA,
    nombre: "Cuesta",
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
  };
}

const actividad = (id: string, type = "Ride") => ({ id, type, trainer: false, start_date: "2026-10-12T08:00:00Z", start_date_local: "2026-10-12T10:00:00" });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("buscarEnHistorico", () => {
  it("mira las salidas cuya caja contiene el segmento, guarda sus pasos y marca la búsqueda como hecha", async () => {
    base = baseDePrueba({
      segmentos: [segmento()],
      actividad_trazas: [filaDeLaTraza(PASA, "i100", ATLETA), filaDeLaTraza(NO_PASA, "i101", ATLETA), filaDeLaTraza(LEJOS, "i102", ATLETA), filaDeLaTraza(PASA, "i103", ATLETA), filaDeLaTraza(PASA, "i900", "otra")],
      intervals_activities: [actividad("i100"), actividad("i101"), actividad("i102"), actividad("i103", "Run")],
    } as never);
    const r = await buscarEnHistorico({ athleteId: ATLETA }, "seg", null);
    expect(r).toEqual({ ok: true, tanda: { miradas: 2, encontrados: 1, siguiente: null } });
    // i100 pasa (1 paso); i101 es de su zona y no pasa (se guarda «ninguno»); i102 no sale de la base; i103 es corriendo; i900 es de otra.
    expect(base.rpcs.map((x) => [x.args.p_actividad_id, (x.args.p_pasos as unknown[]).length])).toEqual([
      ["i100", 1],
      ["i101", 0],
    ]);
    expect(base.tablas.segmentos[0].buscado_at).toEqual(expect.any(String));
  });

  it("va por tandas: con una tanda llena devuelve por dónde seguir y no da la búsqueda por hecha", async () => {
    const muchas = Array.from({ length: TRAZAS_POR_TANDA + 5 }, (_, i) => `i${1000 + i}`);
    base = baseDePrueba({
      segmentos: [segmento()],
      actividad_trazas: muchas.map((id) => filaDeLaTraza(PASA, id, ATLETA)),
      intervals_activities: muchas.map((id) => actividad(id)),
    } as never);
    const primera = await buscarEnHistorico({ athleteId: ATLETA }, "seg", null);
    expect(primera).toEqual({ ok: true, tanda: { miradas: TRAZAS_POR_TANDA, encontrados: TRAZAS_POR_TANDA, siguiente: muchas[TRAZAS_POR_TANDA - 1] } });
    expect(base.tablas.segmentos[0].buscado_at).toBeNull();
    const segunda = await buscarEnHistorico({ athleteId: ATLETA }, "seg", muchas[TRAZAS_POR_TANDA - 1]);
    expect(segunda).toEqual({ ok: true, tanda: { miradas: 5, encontrados: 5, siguiente: null } });
    expect(base.tablas.segmentos[0].buscado_at).toEqual(expect.any(String));
    // Ninguna salida se miró dos veces.
    expect(new Set(base.rpcs.map((x) => x.args.p_actividad_id)).size).toBe(TRAZAS_POR_TANDA + 5);
  });

  it("si se acaba el tiempo, corta y devuelve el cursor de la última mirada", async () => {
    const ids = ["i1", "i2", "i3", "i4"];
    base = baseDePrueba({
      segmentos: [segmento()],
      actividad_trazas: ids.map((id) => filaDeLaTraza(PASA, id, ATLETA)),
      intervals_activities: ids.map((id) => actividad(id)),
    } as never);
    // El reloj salta 3 s cada vez que se le pregunta: da para dos salidas.
    let t = 0;
    const r = await buscarEnHistorico({ athleteId: ATLETA }, "seg", null, () => (t += 3_000));
    expect(PRESUPUESTO_MS).toBe(8_000);
    expect(r).toEqual({ ok: true, tanda: { miradas: 2, encontrados: 2, siguiente: "i2" } });
    expect(base.tablas.segmentos[0].buscado_at).toBeNull();
  });

  it("un segmento que no es suyo o ya no está, y la base sin las tablas", async () => {
    base = baseDePrueba({ segmentos: [segmento()], actividad_trazas: [], intervals_activities: [] } as never);
    expect(await buscarEnHistorico({ athleteId: "otro-atleta" }, "seg", null)).toEqual({ ok: false, motivo: "Ese segmento ya no está." });
    expect(await buscarEnHistorico({ athleteId: ATLETA }, "no-existe", null)).toEqual({ ok: false, motivo: "Ese segmento ya no está." });
    base = baseDePrueba({}, { errores: { segmentos: { code: "PGRST205", message: "no existe" } } });
    expect(await buscarEnHistorico({ athleteId: ATLETA }, "seg", null)).toEqual({ ok: false, motivo: "Aún no se pueden guardar segmentos." });
  });

  it("el de un ENTRENADOR mira las salidas de todos sus atletas (las que le deja ver la RLS) y solo si el segmento es suyo", async () => {
    const delEntrenador = { ...segmento(), athlete_id: null, coach_id: "coach" };
    base = baseDePrueba({
      segmentos: [delEntrenador],
      actividad_trazas: [filaDeLaTraza(PASA, "i100", ATLETA), filaDeLaTraza(PASA, "i900", "otra"), filaDeLaTraza(LEJOS, "i901", "otra")],
      intervals_activities: [actividad("i100"), actividad("i900"), actividad("i901")],
    } as never);
    expect(await buscarEnHistorico({ coachId: "otro-coach" }, "seg", null)).toEqual({ ok: false, motivo: "Ese segmento ya no está." });
    // Con su sesión de atleta no se busca en el segmento de su entrenador.
    expect(await buscarEnHistorico({ athleteId: ATLETA }, "seg", null)).toEqual({ ok: false, motivo: "Ese segmento ya no está." });
    expect(base.rpcs).toEqual([]);
    const r = await buscarEnHistorico({ coachId: "coach" }, "seg", null);
    expect(r).toEqual({ ok: true, tanda: { miradas: 2, encontrados: 2, siguiente: null } });
    expect(base.rpcs.map((x) => x.args.p_actividad_id)).toEqual(["i100", "i900"]);
    expect(base.tablas.segmentos[0].buscado_at).toEqual(expect.any(String));
  });

  it("sin salidas en su zona acaba a la primera", async () => {
    base = baseDePrueba({ segmentos: [segmento()], actividad_trazas: [filaDeLaTraza(LEJOS, "i102", ATLETA)], intervals_activities: [actividad("i102")] } as never);
    expect(await buscarEnHistorico({ athleteId: ATLETA }, "seg", null)).toEqual({ ok: true, tanda: { miradas: 0, encontrados: 0, siguiente: null } });
    expect(base.rpcs).toEqual([]);
    expect(base.tablas.segmentos[0].buscado_at).toEqual(expect.any(String));
  });
});

describe("buscarEnHistorico — también las salidas reimportadas de TrainingPeaks (`tp-…`)", () => {
  const TP_SOLA = "tp-30000000-0000-4000-8000-000000000001";
  const TP_GEMELA = "tp-30000000-0000-4000-8000-000000000002";

  it("«Buscar otra vez» encuentra el paso de una salida de 2025 que solo está en TrainingPeaks, con su fecha y hora reales; la que también está en icu da UN paso", async () => {
    base = baseDePrueba({
      segmentos: [segmento()],
      actividad_trazas: [filaDeLaTraza(PASA, "i100", ATLETA), filaDeLaTraza(PASA, TP_SOLA, ATLETA), filaDeLaTraza(PASA, TP_GEMELA, ATLETA)],
      intervals_activities: [{ ...actividad("i100"), athlete_id: ATLETA, moving_time_s: 3600 }],
      trainingpeaks_activities: [
        { id: TP_SOLA, athlete_id: ATLETA, workout_day: "2025-03-01", sport_type: "Ride", moving_time_s: 3000 },
        // La misma salida que i100: mismo día, misma familia, 30 s de diferencia.
        { id: TP_GEMELA, athlete_id: ATLETA, workout_day: "2026-10-12", sport_type: "Ride", moving_time_s: 3630 },
      ],
      // `instante` suelto: la base de mentira no entiende `detalle->salida->>instante`.
      trainingpeaks_detalle: [
        { actividad_id: TP_SOLA, instante: "2025-03-01T07:15:00.000Z" },
        { actividad_id: TP_GEMELA, instante: "2026-10-12T08:00:02.000Z" },
      ],
    } as never);
    const r = await buscarEnHistorico({ athleteId: ATLETA }, "seg", null);
    expect(r).toMatchObject({ ok: true, tanda: { encontrados: 2, siguiente: null } });
    const pasosDe = new Map(base.rpcs.map((x) => [x.args.p_actividad_id as string, x.args.p_pasos as Array<{ inicio_at: string; t_inicio_s: number }>]));
    expect(pasosDe.get("i100")).toHaveLength(1);
    expect(pasosDe.get(TP_GEMELA)).toEqual([]);
    const [deTp] = pasosDe.get(TP_SOLA)!;
    expect(Date.parse(deTp.inicio_at)).toBe(Date.parse("2025-03-01T07:15:00.000Z") + deTp.t_inicio_s * 1000);
  });
});
