import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SesionTipo } from "./mini-semana";
import type { CatalogBlockRow } from "./resolve-catalog-workout";

/**
 * «Poner la semana», lo que lee y escribe. Las lecturas pesadas (estructura del
 * plan, catálogo, ficha, carreras, huecos) se sustituyen por valores fijos: aquí
 * se prueba el CABLEADO — a quién escribe y cómo (asignaciones del atleta,
 * huecos del grupo), que la huella impide escribir otra cosa de lo enseñado, que
 * un fallo a medias del grupo deja la semana como estaba y que «Deshacer»
 * devuelve lo puesto. La lógica (guardas, peldaño) tiene su test en
 * poner-la-semana.test.ts.
 */

const ponerHueco = vi.fn();
const quitarHueco = vi.fn();
let sesionesDeLaMiniSemana: SesionTipo[] = [];
/** Lo que resuelve el reparto de las horas (`null` = no se pudo: fail-soft). */
let horasFalsas: { duracionPorSesion: Map<string, number>; excesoS: number; holguraS: number } | null = null;
let yaHayEnElAtleta: Array<{ scheduled_date: string; workout_id: number | null }> = [];

const INDEX: CatalogBlockRow[] = [1, 2, 3].map((i) => ({
  workoutId: 3100 + i,
  disciplineId: 2,
  zoneId: 24,
  zoneCode: "Z4",
  objectiveId: 1,
  levelId: 7,
  estimatedTss: 50,
  variationIndex: i,
  familyId: "c4",
  blockId: 31,
  source: "coach_authored",
}));

vi.mock("./duplicar-semanas", () => ({
  cargarEstructuraDelPlan: async () => ({
    semanas: [{ id: "mc1", week_start: "2026-11-02", mesocycle_id: "m1", deload: false, entrada: false }],
    destino: () => ({ deload: false, phase: "base", loadWeeksInBlock: 3, weekInBlock: 2, pasosDesdeLaBase: 0, bloqueId: "m1" }),
  }),
  cargarIndiceDelCatalogo: async () => INDEX,
}));
vi.mock("./mapa-temporada/estructura-guardada-queries", () => ({
  leerEstructuraGuardada: async () => ({ ok: true, data: { guardado: { inicio: "2026-11-02", fin: "2026-11-08", bloques: [], semanas: [] } } }),
}));
const horasDeLaSemana = vi.fn((_e: { carreras?: ReadonlyArray<{ nombre: string; distancia?: string | null }> }) => horasFalsas);
vi.mock("./horas-de-poner-la-semana", () => ({ horasDeLaSemana: (e: Parameters<typeof horasDeLaSemana>[0]) => horasDeLaSemana(e) }));
/** Lo que leen las carreras del dueño (`null` = la lectura falla: fail-soft). */
let carrerasDelAtleta: Array<Record<string, unknown>> | null = [];
let carrerasDelGrupo: Array<Record<string, unknown>> | null = [];
vi.mock("@/lib/carreras/leer-carreras", () => ({
  leerObjetivosEfectivos: async () => (carrerasDelAtleta ? { data: carrerasDelAtleta.map((c) => ({ ...c, ventana: { afinamiento: { origen: "prioridad", dias: 7 }, transicion: { origen: "prioridad", dias: 3 } } })), error: null } : { data: null, error: { message: "boom" } }),
  leerParticipaciones: async () => (carrerasDelGrupo ? { data: carrerasDelGrupo, error: null } : { data: null, error: { message: "boom" } }),
}));
vi.mock("./mini-semana-queries", () => ({
  leerMiniSemanaDelMesociclo: async () => ({ ok: true, miniSemana: sesionesDeLaMiniSemana.length ? { sesiones: sesionesDeLaMiniSemana } : null }),
}));
vi.mock("./escaleras-para-elegir", () => ({
  cargarEscalerasParaElegir: async () => ({ ok: true, data: { escaleras: {}, textos: new Map() } }),
}));
vi.mock("./reserva-dia-de-carrera", () => ({ cargarReservasDeCarrera: async () => new Map() }));
vi.mock("@/lib/athletes/injuries-queries", () => ({
  loadEngineConstraints: async () => ({ status: "ok", constraints: { poolDays: null } }),
  // Sin lesiones: «Poner la semana» como siempre (lo de la lesión se prueba en poner-la-semana.test.ts).
  leerLesionesConEtapas: async () => ({ rows: [], error: null, noDesplegada: false }),
  isMissingRelationError: () => false,
}));
vi.mock("@/lib/grupos/pertenencia", () => ({ fetchPertenencia: async () => null }));
vi.mock("@/lib/grupos/sugeridor-del-grupo", () => ({ nivelDeReferencia: () => 6 }));
vi.mock("@/lib/grupos/plan-del-grupo-escritura", () => ({
  ponerHueco: (...a: unknown[]) => ponerHueco(...a),
  quitarHueco: (...a: unknown[]) => quitarHueco(...a),
}));
vi.mock("@/lib/grupos/plan-del-grupo-queries", () => ({
  cargarTraducciones: async () => ({
    discCodigoPorId: new Map([[2, "ciclismo"]]),
    discIdPorCodigo: new Map([["ciclismo", 2]]),
    levelIdByN: new Map([[6, 7]]),
    nByLevelId: new Map([[7, 6]]),
  }),
  nivelesDeAtletas: async (_s: unknown, ids: string[]) => new Map(ids.map((id) => [id, { ciclismo: 6 }])),
  situarFila: () => ({ disciplina: "ciclismo", zona: "Z4" }),
  leerHuecosDelGrupo: async () => ({ data: [], error: null }),
  aHueco: () => null,
}));

const { MSG_HA_CAMBIADO, MSG_SIN_MINI_SEMANA, deshacerPonerLaSemana, ponerLaSemana, previsualizarPonerLaSemana } = await import("./poner-la-semana-queries");

const sesion = (over: Partial<SesionTipo> = {}): SesionTipo => ({
  id: "11111111-1111-4111-8111-111111111111",
  dia: 2,
  orden: 0,
  disciplina: "ciclismo",
  tipo: "series",
  zonas: ["Z4"],
  caracter: null,
  duracionS: 5400,
  nota: null,
  ...over,
});

interface Insertado {
  tabla: string;
  filas: unknown;
}
let insertados: Insertado[] = [];
let borrados: Array<{ ids: unknown; status: unknown }> = [];

/** Un cliente de mentira con lo justo de PostgREST que usa el módulo. */
function fake(grupo: boolean) {
  const lectura = (data: unknown) => {
    const q: Record<string, unknown> = {};
    const f = () => q;
    for (const m of ["select", "eq", "in", "is", "order"]) q[m] = f;
    q.maybeSingle = async () => ({ data, error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
    return q;
  };
  return {
    from(tabla: string) {
      if (tabla === "microcycles") {
        return lectura({
          id: "mc1",
          week_start: "2026-11-02",
          mesocycle_id: "m1",
          mesocycles: { periodization_id: "plan", periodizations: grupo ? { athlete_id: null, group_id: "g1" } : { athlete_id: "a1", group_id: null } },
        });
      }
      if (tabla === "athletes") return lectura({ available_days: null });
      if (tabla === "athlete_groups") return lectura({ available_days: null });
      if (tabla === "athlete_group_members") return lectura([{ athlete_id: "a1" }]);
      if (tabla === "workout_assignments") {
        const q = lectura(yaHayEnElAtleta) as Record<string, unknown>;
        q.insert = (filas: unknown) => {
          insertados.push({ tabla, filas });
          return { select: async () => ({ data: (filas as unknown[]).map((_, i) => ({ id: `nuevo-${i}` })), error: null }) };
        };
        q.delete = () => {
          const d = { ids: null as unknown, status: null as unknown };
          const c = {
            in: (_c: string, ids: unknown) => ((d.ids = ids), c),
            eq: (_c: string, st: unknown) => ((d.status = st), c),
            select: async () => (borrados.push(d), { data: (d.ids as string[]).map((id) => ({ id })), error: null }),
          };
          return c;
        };
        return q;
      }
      return lectura([]);
    },
  };
}

const PETICION = { planId: "plan", mesocicloId: "m1", microcycleId: "mc1", hoy: "2026-11-01" };

beforeEach(() => {
  ponerHueco.mockReset();
  quitarHueco.mockReset();
  insertados = [];
  borrados = [];
  yaHayEnElAtleta = [];
  horasFalsas = null;
  horasDeLaSemana.mockClear();
  carrerasDelAtleta = [];
  carrerasDelGrupo = [];
  sesionesDeLaMiniSemana = [sesion()];
});

describe("el resumen no escribe", () => {
  it("devuelve las líneas, la tabla de peldaños y la huella, sin insertar nada", async () => {
    const r = await previsualizarPonerLaSemana(fake(false), PETICION);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.destino).toBe("atleta");
    expect(r.data.semanaDelBloque).toBe(2);
    expect(r.data.lineas[0]).toMatchObject({ estado: "poner", workoutId: 3102, peldano: 2 });
    expect(r.data.proyeccion).toHaveLength(1);
    expect(r.data.resumen).toMatchObject({ poner: 1, intencion: 0, omitidas: 0 });
    expect(r.data.firma).toContain("3102");
    expect(insertados).toEqual([]);
  });

  it("sin mini semana propia en el bloque, lo dice y no calcula", async () => {
    sesionesDeLaMiniSemana = [];
    const r = await previsualizarPonerLaSemana(fake(false), PETICION);
    expect(r).toEqual({ ok: false, error: MSG_SIN_MINI_SEMANA });
  });

  it("una semana de otro bloque no vale", async () => {
    const r = await previsualizarPonerLaSemana(fake(false), { ...PETICION, mesocicloId: "otro" });
    expect(r.ok).toBe(false);
  });
});

describe("la carrera objetivo del reparto de horas", () => {
  const media = { name: "70.3 Vitoria", event_date: "2026-12-10", priority: "A", distance: "70.3", sport: "triathlon" };
  const carreraPasada = () => horasDeLaSemana.mock.calls[0]![0].carreras;

  it("atleta: lee sus carreras y se las pasa al reparto con su distancia", async () => {
    carrerasDelAtleta = [media];
    const r = await previsualizarPonerLaSemana(fake(false), PETICION);
    expect(r.ok).toBe(true);
    expect(carreraPasada()).toMatchObject([{ nombre: "70.3 Vitoria", distancia: "70.3", prioridad: "A" }]);
  });

  it("grupo: usa las carreras del grupo", async () => {
    carrerasDelGrupo = [media];
    const r = await previsualizarPonerLaSemana(fake(true), PETICION);
    expect(r.ok).toBe(true);
    expect(carreraPasada()).toMatchObject([{ distancia: "70.3" }]);
  });

  it("fail-soft: si no se pueden leer, el reparto sigue sin carreras (olímpica) y la vista previa no se rompe", async () => {
    carrerasDelAtleta = null;
    carrerasDelGrupo = null;
    for (const grupo of [false, true]) {
      horasDeLaSemana.mockClear();
      const r = await previsualizarPonerLaSemana(fake(grupo), PETICION);
      expect(r.ok).toBe(true);
      expect(carreraPasada()).toEqual([]);
    }
  });
});

describe("las horas del reparto", () => {
  it("las sesiones sin duración toman la que reparte la semana; las suyas mandan; el resumen lleva el exceso", async () => {
    sesionesDeLaMiniSemana = [sesion({ duracionS: null }), sesion({ id: "22222222-2222-4222-8222-222222222222", dia: 4, duracionS: 3600 })];
    horasFalsas = {
      duracionPorSesion: new Map([
        ["11111111-1111-4111-8111-111111111111", 4200],
        ["22222222-2222-4222-8222-222222222222", 3600],
      ]),
      excesoS: 600,
      holguraS: 0,
    };
    const prev = await previsualizarPonerLaSemana(fake(false), PETICION);
    if (!prev.ok) throw new Error("preview");
    expect(prev.data.horas).toEqual({ excesoS: 600, holguraS: 0 });
    expect(prev.data.lineas.map((l) => l.duracionS)).toEqual([4200, 3600]);
    const r = await ponerLaSemana(fake(false), { ...PETICION, firma: prev.data.firma });
    expect(r.ok).toBe(true);
    expect((insertados[0]!.filas as Array<{ planned_duration_s: number }>).map((x) => x.planned_duration_s)).toEqual([4200, 3600]);
  });

  it("si no se pueden resolver las horas, como antes: la suya o la del entreno (null), y sin cifra en el resumen", async () => {
    sesionesDeLaMiniSemana = [sesion({ duracionS: null })];
    horasFalsas = null;
    const prev = await previsualizarPonerLaSemana(fake(false), PETICION);
    if (!prev.ok) throw new Error("preview");
    expect(prev.data.horas).toBeNull();
    expect(prev.data.lineas[0]!.duracionS).toBeNull();
  });
});

describe("el atleta: asignaciones, de una vez y como suyas", () => {
  it("inserta una asignación por sesión con su duración y is_manual_override", async () => {
    const prev = await previsualizarPonerLaSemana(fake(false), PETICION);
    if (!prev.ok) throw new Error("preview");
    const r = await ponerLaSemana(fake(false), { ...PETICION, firma: prev.data.firma });
    expect(r.ok).toBe(true);
    expect(insertados).toHaveLength(1);
    expect(insertados[0]!.filas).toEqual([
      { microcycle_id: "mc1", scheduled_date: "2026-11-03", workout_id: 3102, planned_duration_s: 5400, is_manual_override: true },
    ]);
    if (r.ok) expect(r.data).toMatchObject({ puestas: 1, ids: ["nuevo-0"], destino: "atleta" });
  });

  it("si la semana cambió desde el resumen (huella distinta), no escribe", async () => {
    const prev = await previsualizarPonerLaSemana(fake(false), PETICION);
    if (!prev.ok) throw new Error("preview");
    const r = await ponerLaSemana(fake(false), { ...PETICION, firma: `${prev.data.firma}x` });
    expect(r).toEqual({ ok: false, error: MSG_HA_CAMBIADO });
    expect(insertados).toEqual([]);
  });

  it("lo que ya hay de esa disciplina ese día no se pisa: no inserta nada", async () => {
    yaHayEnElAtleta = [{ scheduled_date: "2026-11-03", workout_id: 3101 }];
    const prev = await previsualizarPonerLaSemana(fake(false), PETICION);
    if (!prev.ok) throw new Error("preview");
    expect(prev.data.lineas[0]).toMatchObject({ estado: "omitida", motivo: "ya_hay" });
    const r = await ponerLaSemana(fake(false), { ...PETICION, firma: prev.data.firma });
    expect(r.ok && r.data.puestas).toBe(0);
    expect(insertados).toEqual([]);
  });

  it("la intención del atleta no se escribe (no hay dónde): queda en el resumen", async () => {
    sesionesDeLaMiniSemana = [sesion({ tipo: "suave", zonas: ["Z2"], duracionS: null })]; // sin Z2 en el catálogo de prueba
    const prev = await previsualizarPonerLaSemana(fake(false), PETICION);
    if (!prev.ok) throw new Error("preview");
    expect(prev.data.lineas[0]).toMatchObject({ estado: "intencion", motivo: "sin_entreno" });
    const r = await ponerLaSemana(fake(false), { ...PETICION, firma: prev.data.firma });
    expect(r.ok && r.data).toMatchObject({ puestas: 0, intencionesSinEscribir: 1 });
    expect(insertados).toEqual([]);
  });
});

describe("el grupo: huecos", () => {
  it("pone el entreno como hueco con su duración y la intención como hueco con título", async () => {
    sesionesDeLaMiniSemana = [sesion(), sesion({ id: "22222222-2222-4222-8222-222222222222", dia: 4, tipo: "suave", zonas: ["Z2"], duracionS: null })];
    ponerHueco.mockResolvedValueOnce({ ok: true, data: { id: "h1", aviso: null } }).mockResolvedValueOnce({ ok: true, data: { id: "h2", aviso: null } });
    const prev = await previsualizarPonerLaSemana(fake(true), PETICION);
    if (!prev.ok) throw new Error("preview");
    expect(prev.data.destino).toBe("grupo");
    const r = await ponerLaSemana(fake(true), { ...PETICION, firma: prev.data.firma });
    expect(r.ok && r.data).toMatchObject({ puestas: 1, intenciones: 1, ids: ["h1", "h2"], destino: "grupo" });
    expect(ponerHueco).toHaveBeenNthCalledWith(1, expect.anything(), { planId: "plan", microcycleId: "mc1", dia: 2, workoutId: 3102, duracionPedidaS: 5400, tipoSesion: "series", catalogo: { index: expect.any(Array), traducciones: expect.anything() } });
    expect(ponerHueco).toHaveBeenNthCalledWith(2, expect.anything(), { planId: "plan", microcycleId: "mc1", dia: 4, titulo: "Bici · suave · Z2", disciplina: "ciclismo", tipoSesion: "suave" });
  });

  it("si un hueco falla, quita los que ya había puesto y no deja media semana", async () => {
    sesionesDeLaMiniSemana = [sesion(), sesion({ id: "22222222-2222-4222-8222-222222222222", dia: 5 })];
    ponerHueco.mockResolvedValueOnce({ ok: true, data: { id: "h1", aviso: null } }).mockResolvedValueOnce({ ok: false, error: "No he podido poner el hueco." });
    quitarHueco.mockResolvedValue({ ok: true, data: null });
    const prev = await previsualizarPonerLaSemana(fake(true), PETICION);
    if (!prev.ok) throw new Error("preview");
    const r = await ponerLaSemana(fake(true), { ...PETICION, firma: prev.data.firma });
    expect(r).toEqual({ ok: false, error: "No he podido poner el hueco." });
    expect(quitarHueco).toHaveBeenCalledTimes(1);
    expect(quitarHueco).toHaveBeenCalledWith(expect.anything(), "h1");
  });
});

describe("deshacer", () => {
  it("el atleta: borra las asignaciones, solo si siguen planificadas", async () => {
    const r = await deshacerPonerLaSemana(fake(false), { destino: "atleta", ids: ["a", "b"] });
    expect(r).toEqual({ ok: true, data: { quitadas: 2 } });
    expect(borrados).toEqual([{ ids: ["a", "b"], status: "planned" }]);
  });

  it("el grupo: quita cada hueco (borrado en blando)", async () => {
    quitarHueco.mockResolvedValue({ ok: true, data: null });
    const r = await deshacerPonerLaSemana(fake(true), { destino: "grupo", ids: ["h1", "h2"] });
    expect(r).toEqual({ ok: true, data: { quitadas: 2 } });
    expect(quitarHueco).toHaveBeenCalledTimes(2);
  });
});
