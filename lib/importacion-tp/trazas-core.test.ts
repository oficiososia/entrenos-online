import { beforeEach, describe, expect, it, vi } from "vitest";

import { filaDeLaTraza, trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";
import { salidaPor, camino } from "@/lib/segmentos/salida-inventada";

import { BdFalsa } from "./bd-falsa";
import { conTrazaGuardada } from "./entrenos-core";
import type { EntrenoConTraza } from "./entrenos";
import type { TrazaDelFichero } from "./fichero-de-entreno";
import { borrarTrazas, contarTrazas, guardarTrazas } from "./trazas-core";

const medir = vi.hoisted(() => vi.fn(async () => 0));
vi.mock("@/lib/segmentos/al-llegar", () => ({ medirTrazasRecienGuardadas: medir }));

const COACH = "coach-1";
const ANA = "atleta-ana";
const IMPORTACION = "imp-1";
const TP = (n: number) => `tp-00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** La traza de una salida inventada, como la manda el navegador (sin ids). */
function traza(): TrazaDelFichero {
  const { actividad_id: _a, athlete_id: _b, ...fila } = filaDeLaTraza(trazaResumidaDeLaSerie(salidaPor(camino([[0, 0], [3000, 400]])))!, "", "");
  void _a;
  void _b;
  return fila;
}

const INSTANTE = "2026-03-01T08:30:00.000Z";
const fichero = (extra: Partial<EntrenoConTraza> = {}): EntrenoConTraza => ({
  dia: "2026-03-01",
  deporte: "Ride",
  duracionS: 3600,
  inicioMs: Date.parse(INSTANTE),
  traza: traza(),
  ...extra,
});

/**
 * Una importación en pie, una atleta suya y su salida de bici del 1-mar con el
 * detalle guardado. `instante` va suelto en la fila del detalle porque la base
 * de mentira no entiende `detalle->salida->>instante` (devuelve la fila entera).
 */
function base(extra: Record<string, Array<Record<string, unknown>>> = {}) {
  return new BdFalsa({
    tp_importaciones: [{ id: IMPORTACION, coach_id: COACH, deshecha_at: null }],
    athletes: [{ id: ANA, coach_id: COACH }],
    trainingpeaks_activities: [
      { id: TP(1), huella: "h1", athlete_id: ANA, importacion_id: "imp-0", workout_day: "2026-03-01", sport_type: "Ride", moving_time_s: 3600 },
    ],
    trainingpeaks_detalle: [{ actividad_id: TP(1), importacion_id: "imp-0", detalle: { v: 1, salida: { instante: INSTANTE } }, instante: INSTANTE }],
    actividad_trazas: [],
    ...extra,
  });
}

beforeEach(() => {
  medir.mockReset();
  medir.mockResolvedValue(0);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("guardarTrazas", () => {
  it("guarda la traza del fichero en SU sesión (`tp-…`), con el sello de la importación, y la mide", async () => {
    const bd = base();
    medir.mockResolvedValue(3);
    const r = await guardarTrazas(bd.cliente(), COACH, IMPORTACION, ANA, [fichero()]);
    expect(r).toEqual({ ok: true, sinColumna: false, guardadas: 1, yaEstaban: 0, sinSuHora: 0, pasos: 3 });
    const [fila] = bd.filas("actividad_trazas");
    expect(fila).toMatchObject({ actividad_id: TP(1), athlete_id: ANA, importacion_id: IMPORTACION, version: 1 });
    expect(Object.keys(fila.canales as object)).toEqual(expect.arrayContaining(["t_s", "d_m", "mov_s"]));
    // Se mide lo recién guardado, y solo eso.
    expect(medir).toHaveBeenCalledTimes(1);
    expect((medir.mock.calls[0] as unknown[])[1]).toBe(ANA);
    expect(((medir.mock.calls[0] as unknown[])[2] as Array<{ actividad_id: string }>).map((f) => f.actividad_id)).toEqual([TP(1)]);
  });

  it("soltar el mismo ZIP dos veces: la segunda, 0 nuevas", async () => {
    const bd = base();
    await guardarTrazas(bd.cliente(), COACH, IMPORTACION, ANA, [fichero()]);
    const r = await guardarTrazas(bd.cliente(), COACH, IMPORTACION, ANA, [fichero()]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 1, pasos: 0 });
    expect(bd.filas("actividad_trazas")).toHaveLength(1);
    expect(medir).toHaveBeenCalledTimes(1);
  });

  it("un instante que no es el del detalle guardado no escribe; tampoco una sesión sin detalle", async () => {
    const otroFichero = base();
    const r1 = await guardarTrazas(otroFichero.cliente(), COACH, IMPORTACION, ANA, [fichero({ inicioMs: Date.parse(INSTANTE) + 3_000 })]);
    expect(r1).toMatchObject({ ok: true, guardadas: 0, sinSuHora: 1 });
    expect(otroFichero.filas("actividad_trazas")).toEqual([]);
    // A 2 s sigue siendo el mismo fichero.
    const justo = base();
    expect(await guardarTrazas(justo.cliente(), COACH, IMPORTACION, ANA, [fichero({ inicioMs: Date.parse(INSTANTE) + 2_000 })])).toMatchObject({ guardadas: 1 });

    const sinDetalle = base({ trainingpeaks_detalle: [] });
    const r2 = await guardarTrazas(sinDetalle.cliente(), COACH, IMPORTACION, ANA, [fichero()]);
    expect(r2).toMatchObject({ ok: true, guardadas: 0, sinSuHora: 1 });
    expect(sinDetalle.filas("actividad_trazas")).toEqual([]);
  });

  it("solo bici y carrera (R4): una traza que casa con una sesión de otro deporte no se guarda", async () => {
    const bd = base({
      trainingpeaks_activities: [{ id: TP(1), huella: "h1", athlete_id: ANA, importacion_id: "imp-0", workout_day: "2026-03-01", sport_type: "Hike", moving_time_s: 3600 }],
    });
    const r = await guardarTrazas(bd.cliente(), COACH, IMPORTACION, ANA, [fichero({ deporte: null })]);
    expect(r).toMatchObject({ ok: true, guardadas: 0, yaEstaban: 0, sinSuHora: 0 });
    expect(bd.filas("actividad_trazas")).toEqual([]);
  });

  it("un fichero sin traza ocupa su sesión al casar: la traza del otro no acaba en ella", async () => {
    const bd = base({
      trainingpeaks_activities: [
        { id: TP(1), huella: "h1", athlete_id: ANA, importacion_id: "imp-0", workout_day: "2026-03-01", sport_type: "Ride", moving_time_s: 3600 },
        { id: TP(2), huella: "h2", athlete_id: ANA, importacion_id: "imp-0", workout_day: "2026-03-01", sport_type: "Ride", moving_time_s: 5400 },
      ],
      trainingpeaks_detalle: [
        { actividad_id: TP(1), importacion_id: "imp-0", detalle: {}, instante: INSTANTE },
        { actividad_id: TP(2), importacion_id: "imp-0", detalle: {}, instante: "2026-03-01T17:00:00.000Z" },
      ],
    });
    // El rodillo de la mañana (sin traza) casa con la sesión de 1 h; la salida de la tarde, con la de 1 h 30.
    const r = await guardarTrazas(bd.cliente(), COACH, IMPORTACION, ANA, [
      fichero({ traza: null }),
      fichero({ duracionS: 5400, inicioMs: Date.parse("2026-03-01T17:00:00.000Z") }),
    ]);
    expect(r).toMatchObject({ ok: true, guardadas: 1 });
    expect(bd.filas("actividad_trazas").map((f) => f.actividad_id)).toEqual([TP(2)]);
  });

  it("con la migración del sello sin aplicar no escribe ninguna y lo dice", async () => {
    const bd = base();
    bd.fallar("actividad_trazas", "select", { code: "42703", message: "column actividad_trazas.importacion_id does not exist" }, { veces: 1 });
    const r = await guardarTrazas(bd.cliente(), COACH, IMPORTACION, ANA, [fichero()]);
    expect(r).toEqual({ ok: true, sinColumna: true, guardadas: 0, yaEstaban: 0, sinSuHora: 0, pasos: 0 });
    expect(bd.filas("actividad_trazas")).toEqual([]);
    expect(medir).not.toHaveBeenCalled();
  });

  it("una importación deshecha o de otro entrenador, o un atleta ajeno: para sin escribir", async () => {
    const deshecha = base({ tp_importaciones: [{ id: IMPORTACION, coach_id: COACH, deshecha_at: "2026-11-01T00:00:00Z" }] });
    expect((await guardarTrazas(deshecha.cliente(), COACH, IMPORTACION, ANA, [fichero()])).ok).toBe(false);
    const ajena = base();
    expect((await guardarTrazas(ajena.cliente(), "otro-coach", IMPORTACION, ANA, [fichero()])).ok).toBe(false);
    expect(ajena.filas("actividad_trazas")).toEqual([]);
  });

  it("sin ninguna traza en la llamada no pregunta nada", async () => {
    const bd = base();
    expect(await guardarTrazas(bd.cliente(), COACH, IMPORTACION, ANA, [fichero({ traza: null })])).toMatchObject({ ok: true, guardadas: 0 });
    expect(bd.consultas).toEqual([]);
  });
});

describe("conTrazaGuardada", () => {
  it("dice qué sesiones tienen ya su traza y si la base puede llevar el sello", async () => {
    const bd = base({ actividad_trazas: [{ actividad_id: TP(1), athlete_id: ANA, importacion_id: IMPORTACION }] });
    const r = await conTrazaGuardada(bd.cliente(), [TP(1), TP(2)]);
    expect(r).toMatchObject({ ok: true, sinColumna: false });
    expect(r.ok && [...r.con]).toEqual([TP(1)]);

    const sinColumna = base();
    sinColumna.fallar("actividad_trazas", "select", { code: "42703", message: "no existe la columna" }, { veces: 1 });
    expect(await conTrazaGuardada(sinColumna.cliente(), [TP(1)])).toMatchObject({ ok: true, sinColumna: true });

    const rota = base();
    rota.fallar("actividad_trazas", "select", { code: "57014", message: "timeout" });
    expect((await conTrazaGuardada(rota.cliente(), [TP(1)])).ok).toBe(false);
  });
});

describe("borrarTrazas — deshacer", () => {
  const conTrazas = () =>
    base({
      actividad_trazas: [
        { actividad_id: TP(1), athlete_id: ANA, importacion_id: IMPORTACION },
        { actividad_id: TP(2), athlete_id: ANA, importacion_id: "imp-otra" },
        { actividad_id: TP(3), athlete_id: ANA, importacion_id: "imp-otra" },
        { actividad_id: "i100", athlete_id: ANA, importacion_id: null },
      ],
    });

  it("borra las de SU sello y ni una de intervals.icu ni de otra importación", async () => {
    const bd = conTrazas();
    expect(await contarTrazas(bd.cliente(), IMPORTACION)).toEqual({ ok: true, n: 1 });
    expect(await borrarTrazas(bd.cliente(), COACH, IMPORTACION)).toEqual({ ok: true, borradas: 1 });
    expect(bd.filas("actividad_trazas").map((f) => f.actividad_id)).toEqual([TP(2), TP(3), "i100"]);
  });

  it("y las de las sesiones que la importación va a borrar, aunque las guardara otra (no cuelgan de la sesión)", async () => {
    const bd = conTrazas();
    // Un id que no es de TrainingPeaks no se toca aunque llegue en la lista.
    expect(await borrarTrazas(bd.cliente(), COACH, IMPORTACION, [TP(2), "i100"])).toEqual({ ok: true, borradas: 1 });
    expect(bd.filas("actividad_trazas").map((f) => f.actividad_id)).toEqual([TP(3), "i100"]);
  });

  it("sin la columna del sello (migración sin aplicar) no guardó ninguna: 0, sin error", async () => {
    const bd = conTrazas();
    bd.fallar("actividad_trazas", "select", { code: "42703", message: "no existe la columna" });
    expect(await borrarTrazas(bd.cliente(), COACH, IMPORTACION)).toEqual({ ok: true, borradas: 0 });
    expect(bd.filas("actividad_trazas")).toHaveLength(4);
  });
});
