/**
 * Las server actions FINAS de la importación de TrainingPeaks: lo que se prueba
 * aquí es el BORDE (qué admite zod, quién es el usuario, qué revalida) y que
 * delegan en el núcleo; la lógica está probada contra la base falsa en
 * `lib/importacion-tp/*.test.ts`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CONSENTIMIENTO_VERSION } from "@/lib/importacion-tp/consentimiento";
import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { COLUMNAS_TP } from "@/lib/importacion-tp/filas";

const COACH = "coach-1";
const ATLETA = "11111111-1111-4111-8111-111111111111";
const IMP = "22222222-2222-4222-8222-222222222222";

const { revalidatePathMock, calcularUmbralesMock, estado } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
  calcularUmbralesMock: vi.fn(),
  estado: { bd: null as unknown as { cliente: () => unknown } },
}));

vi.mock("@/lib/athletes/umbrales-por-temporada-queries", () => ({ calcularUmbralesPorTemporada: calcularUmbralesMock }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => estado.bd.cliente()) }));

const { aplicarImportacionAction, calcularUmbralesDelImportadoAction, cruceAction, guardarCompeticionesAction, guardarEntrenosAction, guardarSesionesAction } = await import(
  "./importar-actions"
);

const vacia = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;
const sesion = (dia: string, extra: Record<string, string> = {}) => ({
  orden: 1,
  crudo: { ...vacia, WorkoutDay: dia, WorkoutType: "Run", Title: "Rodaje", TimeTotalInHours: "1", HeartRateAverage: "150", ...extra },
});

function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    athletes: [{ id: ATLETA, coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: null }],
    tp_importaciones: [{ id: IMP, coach_id: COACH, deshecha_at: null }],
    athlete_physiology: [{ athlete_id: ATLETA, threshold_hr: 170 }],
    trainingpeaks_activities: [],
  });
}

beforeEach(() => {
  revalidatePathMock.mockReset();
  estado.bd = baseDeDatos();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("guardarSesionesAction", () => {
  it("lo planificado del trozo va al corpus en la misma llamada (las 6 columnas, con la huella del seudónimo)", async () => {
    const r = await guardarSesionesAction(IMP, ATLETA, [sesion("2026-03-01", { WorkoutDescription: "4x8' Z3", PlannedDuration: "1" })], false);
    expect(r).toMatchObject({ ok: true, guardadas: 1, planificadas: 1, temporadas: ["2025-11-01"] });
    const bd = estado.bd as BdFalsa;
    expect(bd.filas("corpus_sesiones")).toEqual([expect.objectContaining({ importacion_id: IMP, descripcion: "4x8' Z3", duracion_planificada_h: 1 })]);
    expect(String(bd.filas("corpus_sesiones")[0].huella)).not.toContain(ATLETA);
  });

  it("guarda el trozo; sin `ultimo` NO calcula la carga y NO revalida (cada trozo no refresca la pantalla)", async () => {
    const r = await guardarSesionesAction(IMP, ATLETA, [sesion("2026-03-01")], false);
    expect(r).toEqual({
      ok: true,
      guardadas: 1,
      yaEstaban: 0,
      descartadas: 0,
      planificadas: 0,
      planificadasYaEstaban: 0,
      temporadas: [],
      carga: null,
      errorDeCarga: null,
    });
    expect(revalidatePathMock).not.toHaveBeenCalled();
    expect((estado.bd as BdFalsa).hechas("update", "trainingpeaks_activities")).toHaveLength(0);
  });

  it("con `ultimo` calcula NUESTRO TSS de las que van solas y devuelve la cuenta", async () => {
    const r = await guardarSesionesAction(IMP, ATLETA, [sesion("2026-03-01"), sesion("2026-03-02")], true);
    expect(r).toMatchObject({ ok: true, guardadas: 2, errorDeCarga: null });
    if (r.ok) expect(r.carga).toEqual({ guardadas: 2, fundidas: 0, solas: 2, conTss: 2, sinTss: [], bloqueadas: 0 });
  });

  it("si las sesiones se guardan pero la carga no se puede calcular, lo dice sin perder lo guardado", async () => {
    (estado.bd as BdFalsa).fallar("intervals_activities", "select", { code: "57014", message: "statement timeout" });
    const r = await guardarSesionesAction(IMP, ATLETA, [sesion("2026-03-01")], true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.carga).toBeNull();
    expect(r.errorDeCarga).toMatch(/Recalcular TSS/);
    expect((estado.bd as BdFalsa).filas("trainingpeaks_activities")).toHaveLength(1);
  });

  it("un fallo del núcleo se devuelve tal cual, con lo que llegó a guardar", async () => {
    (estado.bd as BdFalsa).ausentes.add("trainingpeaks_activities");
    const r = await guardarSesionesAction(IMP, ATLETA, [sesion("2026-03-01")], true);
    expect(r).toMatchObject({ ok: false, guardadas: 0 });
    if (!r.ok) expect(r.error).not.toMatch(/migraci/i);
  });

  it("el borde: ids que no son uuid, trozos vacíos o de más de 500, orden inválido — no llegan a la base", async () => {
    const malas = [
      guardarSesionesAction("no-uuid", ATLETA, [sesion("2026-03-01")], false),
      guardarSesionesAction(IMP, "no-uuid", [sesion("2026-03-01")], false),
      guardarSesionesAction(IMP, ATLETA, [], false),
      guardarSesionesAction(IMP, ATLETA, Array.from({ length: 501 }, () => sesion("2026-03-01")), false),
      guardarSesionesAction(IMP, ATLETA, [{ orden: 0, crudo: {} }], false),
      guardarSesionesAction(IMP, ATLETA, [{ orden: 1, crudo: { Title: "x".repeat(30_001) } }], false),
    ];
    for (const r of await Promise.all(malas)) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/forma esperada/);
    }
    expect((estado.bd as BdFalsa).consultas).toEqual([]);
  });
});

describe("cruceAction", () => {
  it("lee lo que el atleta ya tiene y no escribe nada", async () => {
    const r = await cruceAction([ATLETA], "2026-03-01", "2026-04-30");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.atletas[0]).toMatchObject({ atletaId: ATLETA, vivas: [], huellas: [], umbrales: { thresholdHr: 170 } });
    expect((estado.bd as BdFalsa).consultas.filter((c) => c.op !== "select")).toEqual([]);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("el borde: sin atletas, más de 50, ids sin forma, fechas mal o al revés", async () => {
    for (const r of [
      await cruceAction([], "2026-03-01", "2026-04-30"),
      await cruceAction(Array.from({ length: 51 }, () => ATLETA), "2026-03-01", "2026-04-30"),
      await cruceAction(["x"], "2026-03-01", "2026-04-30"),
      await cruceAction([ATLETA], "01/03/2026", "2026-04-30"),
      await cruceAction([ATLETA], "2026-05-01", "2026-04-30"),
    ]) {
      expect(r.ok).toBe(false);
    }
    expect((estado.bd as BdFalsa).consultas).toEqual([]);
  });
});

describe("aplicarImportacionAction", () => {
  const consentimiento = { declarado: true, version: CONSENTIMIENTO_VERSION };

  it("`conFicheros` deja apuntar una importación sin atletas nuevos y revalida", async () => {
    const r = await aplicarImportacionAction({
      texto: "Ana;Muestra",
      grupoPorDefecto: null,
      gruposQueNoSeCrean: [],
      consentimiento,
      conFicheros: true,
      resumen: { hechas: 3 },
    });
    expect(r.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalled();
    expect((estado.bd as BdFalsa).filas("tp_importaciones")).toHaveLength(2);
  });

  it("sin `conFicheros`, la misma lista no tiene nada que crear", async () => {
    const r = await aplicarImportacionAction({ texto: "Ana;Muestra", grupoPorDefecto: null, gruposQueNoSeCrean: [], consentimiento });
    expect(r.ok).toBe(false);
  });
});

describe("guardarEntrenosAction", () => {
  const MMP = { "5": 400, "60": 320 };
  const entreno = (dia: string, mmp: Record<string, number> | null = MMP) => ({ dia, deporte: "Run", duracionS: 3600, mmp });

  it("casa en el servidor con las sesiones YA guardadas y guarda la potencia con el sello de la importación", async () => {
    await guardarSesionesAction(IMP, ATLETA, [sesion("2026-03-01")], false);
    const r = await guardarEntrenosAction(IMP, ATLETA, [entreno("2026-03-01"), entreno("2026-03-09")]);
    expect(r).toEqual({ ok: true, casan: 1, guardadas: 1, yaEstaban: 0, completadas: 0, sinPotencia: 0, sinCasar: 1 });
    const bd = estado.bd as BdFalsa;
    expect(bd.filas("trainingpeaks_mmp")).toEqual([expect.objectContaining({ importacion_id: IMP, mmp: MMP })]);
  });

  it("una carrera sin potencia viaja con su ritmo y se guarda con él", async () => {
    await guardarSesionesAction(IMP, ATLETA, [sesion("2026-03-01")], false);
    const ritmo = { "400": 82, "1000": 221 };
    const r = await guardarEntrenosAction(IMP, ATLETA, [{ ...entreno("2026-03-01", null), ritmo }]);
    expect(r).toMatchObject({ ok: true, casan: 1, guardadas: 1, sinPotencia: 0 });
    expect((estado.bd as BdFalsa).filas("trainingpeaks_mmp")).toEqual([expect.objectContaining({ importacion_id: IMP, mmp: null, ritmo })]);
  });

  it("un ritmo sin forma (metros → segundos enteros) no entra", async () => {
    for (const ritmo of [{ "400": 82.5 }, { cuatrocientos: 82 }, { "400": -1 }] as Array<Record<string, number>>) {
      expect(await guardarEntrenosAction(IMP, ATLETA, [{ ...entreno("2026-03-01", null), ritmo }])).toMatchObject({ ok: false, guardadas: 0 });
    }
    expect((estado.bd as BdFalsa).consultas).toEqual([]);
  });

  it("el borde: ids sin forma, una MMP que no es segundos → vatios enteros, demasiados ficheros", async () => {
    for (const r of [
      await guardarEntrenosAction("x", ATLETA, [entreno("2026-03-01")]),
      await guardarEntrenosAction(IMP, ATLETA, []),
      await guardarEntrenosAction(IMP, ATLETA, [entreno("2026-03-01", { cinco: 400 })]),
      await guardarEntrenosAction(IMP, ATLETA, [entreno("2026-03-01", { "5": 400.5 })]),
      await guardarEntrenosAction(IMP, ATLETA, [{ ...entreno("2026-03-01"), dia: "1/3/2026" }]),
      await guardarEntrenosAction(IMP, ATLETA, Array.from({ length: 2001 }, () => entreno("2026-03-01"))),
    ]) {
      expect(r).toMatchObject({ ok: false, guardadas: 0 });
    }
    expect((estado.bd as BdFalsa).consultas).toEqual([]);
  });
});

describe("guardarCompeticionesAction", () => {
  const diezK = { dia: "2026-06-07", tipo: "carrera_a_pie" as const, duracionMin: 32, tramos: "C", confianza: "alta" as const };

  it("guarda como carrera del atleta (prioridad C) y revalida el calendario y su ficha", async () => {
    const r = await guardarCompeticionesAction(IMP, ATLETA, [diezK]);
    expect(r).toEqual({ ok: true, guardadas: 1, yaEstaban: 0 });
    const bd = estado.bd as BdFalsa;
    expect(bd.filas("carreras")).toEqual([expect.objectContaining({ fecha: "2026-06-07", alta: "importacion", coach_id: COACH })]);
    expect(bd.filas("athlete_goal_events")).toEqual([expect.objectContaining({ athlete_id: ATLETA, priority: "C" })]);
    expect(revalidatePathMock).toHaveBeenCalledWith("/competiciones/carreras", "page");
  });

  it("el borde: un tipo, unos tramos o una fecha que no son, nada", async () => {
    for (const mala of [
      { ...diezK, tipo: "maraton" },
      { ...diezK, tramos: "C; drop table" },
      { ...diezK, dia: "7-6-2026" },
    ]) {
      const r = await guardarCompeticionesAction(IMP, ATLETA, [mala as never]);
      expect(r.ok).toBe(false);
    }
    expect((await guardarCompeticionesAction(IMP, ATLETA, [])).ok).toBe(false);
    expect((estado.bd as BdFalsa).filas("carreras")).toEqual([]);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("calcularUmbralesDelImportadoAction", () => {
  beforeEach(() => calcularUmbralesMock.mockReset());

  it("delega en la función del botón de la ficha y revalida la ficha entera del atleta (todas sus pestañas)", async () => {
    const tss = { estado: "recalculado", actualizadas: 3, sinBase: 0, bloqueadas: 0 };
    calcularUmbralesMock.mockResolvedValue({ ok: true, temporadas: 1, tss });
    const r = await calcularUmbralesDelImportadoAction(IMP, ATLETA);
    expect(r).toEqual({ ok: true, temporadas: 1, tss });
    expect(calcularUmbralesMock).toHaveBeenCalledTimes(1);
    expect(calcularUmbralesMock.mock.calls[0][1]).toBe(ATLETA);
    expect(revalidatePathMock).toHaveBeenCalledWith(`/athletes/${ATLETA}`, "layout");
  });

  it("fail-soft: si el cálculo falla devuelve el error y no revalida", async () => {
    calcularUmbralesMock.mockResolvedValue({ ok: false, error: "No hay actividades de las que sacar umbrales." });
    const r = await calcularUmbralesDelImportadoAction(IMP, ATLETA);
    expect(r).toEqual({ ok: false, error: "No hay actividades de las que sacar umbrales." });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("el borde: ids sin forma no llegan al cálculo", async () => {
    expect((await calcularUmbralesDelImportadoAction("no-es-uuid", ATLETA)).ok).toBe(false);
    expect((await calcularUmbralesDelImportadoAction(IMP, "tampoco")).ok).toBe(false);
    expect(calcularUmbralesMock).not.toHaveBeenCalled();
  });

  it("una importación que no es de este entrenador: nada se calcula", async () => {
    estado.bd = new BdFalsa({
      athletes: [{ id: ATLETA, coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: null }],
      tp_importaciones: [{ id: IMP, coach_id: "otro", deshecha_at: null }],
    });
    const r = await calcularUmbralesDelImportadoAction(IMP, ATLETA);
    expect(r.ok).toBe(false);
    expect(calcularUmbralesMock).not.toHaveBeenCalled();
  });
});
