/**
 * materializacion-automatica.test.ts — que la semana entrante se materialice
 * SOLA, y solo ella.
 *
 * Lo que se fija aquí, en este orden:
 *   1. APAGADO ⇒ NO HACE NADA. Y "nada" se mide de verdad: ni una consulta.
 *   2. ENCENDIDO ⇒ solo las semanas DENTRO del horizonte y SIN sello.
 *   3. NO TOCA lo vivido, ni la semana en curso que ya tiene entrenos.
 *   4. IDEMPOTENTE: dos ejecuciones seguidas no duplican nada.
 *   5. CONCURRENCIA: dos pestañas no pueden materializar la misma semana — el
 *      testigo es el sello (`UPDATE … WHERE materialized_at IS NULL`).
 *   6. UN FALLO NO TUMBA NADA, y además SUELTA el testigo (una semana sellada y
 *      vacía sería `hueco_en_curso` para siempre).
 *   7. DEJA RASTRO: `plan_warnings` con las FECHAS.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  decidirSemanasAMaterializar,
  detectarSemanasDelHorizonte,
  materializarSemanasDelHorizonte,
  type SemanaMaterializable,
} from "./materializacion-automatica";
import { HORIZONTE_ENV_FLAG, resolverHorizonte } from "./doctrina-horizonte";
import { semanasMaterializadasWarning } from "./plan-warnings";
import { derivarCalendarioDeSemanas } from "./calendar-drift";
import { makeFakeSupabase as makeFakeSupabaseCompartido } from "./test-helpers/fake-supabase";

/**
 * El MOTOR se mockea: lo que se prueba aquí es QUÉ semanas se le mandan y bajo
 * qué condiciones, no que sepa escribir un calendario (eso lo fijan
 * `assign-catalog-workouts.test.ts` y `calendar-drift-ficha.test.ts`).
 */
vi.mock("./calendar-drift", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./calendar-drift")>();
  return { ...actual, derivarCalendarioDeSemanas: vi.fn() };
});

const derivarMock = vi.mocked(derivarCalendarioDeSemanas);

const OK_MOTOR = {
  ok: true as const,
  weeks: 1,
  created: 7,
  generated: 0,
  preserved: 0,
  strengthCreated: 0,
  // GUARDA DEL PASADO (J8): el horizonte solo materializa semanas en curso o
  // futuras, así que en este camino la guarda nunca excluye nada.
  semanasVividasExcluidas: 0,
  diasVividosExcluidos: 0,
};

/* -------------------------------------------------------------------------- */
/* Fixture: 6 semanas. HOY = miércoles 2026-01-07; la semana en curso empieza  */
/* el lunes 2026-01-05. Horizonte de doctrina = 2 ⇒ mc2 y mc3 están dentro.    */
/* -------------------------------------------------------------------------- */

const HOY = "2026-01-07";
/** mc1 = vivida (−1), mc2 = en curso (0), mc3 = +1, mc4..mc6 = +2..+4. */
const SEMANAS = [
  { id: "mc1", week_start: "2025-12-29" },
  { id: "mc2", week_start: "2026-01-05" },
  { id: "mc3", week_start: "2026-01-12" },
  { id: "mc4", week_start: "2026-01-19" },
  { id: "mc5", week_start: "2026-01-26" },
  { id: "mc6", week_start: "2026-02-02" },
];

const PLAN = "P1";
const COACH = "coach-1";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

interface FakeOpts {
  /** Tablas cuyo SELECT devuelve error, para probar los caminos degradados. */
  selectFalla?: ReadonlySet<string>;
  /** Se ejecuta justo ANTES de aplicar un UPDATE. Sirve para simular que otra
   *  pestaña ganó la carrera entre la lectura y el reclamo. */
  antesDeUpdate?: (table: string) => void;
}

/**
 * Fake fluente respaldado por tablas en memoria — desde la cirugía de
 * duplicación 2026-08-21, adaptador del builder COMPARTIDO
 * (test-helpers/fake-supabase.ts) con los matices EXACTOS de la copia que
 * vivía aquí:
 *  · UPDATE con semántica `UPDATE … WHERE … RETURNING` (updateReturning):
 *    evalúa filtros ANTES de aplicar el patch y devuelve las filas afectadas —
 *    justo de lo que depende el testigo (y `beforeUpdate` re-lee la tabla
 *    después del gancho, para que `antesDeUpdate` pueda simular la carrera).
 *  · upsert honrando el unique (periodization_id, code) de plan_warnings.
 *  · superficie mínima: solo select/eq/in/is/update/insert/upsert/
 *    maybeSingle/then, como la copia original (ver § "la trampa" en el helper).
 */
function makeFakeSupabase(tables: Tables, opts: FakeOpts = {}) {
  const { client, calls } = makeFakeSupabaseCompartido(tables, {
    updateReturning: true,
    beforeUpdate: opts.antesDeUpdate,
    errorFor: ({ table, action }) =>
      action === "select" && opts.selectFalla?.has(table)
        ? { message: `fallo simulado en ${table}` }
        : null,
    upsertKeys: { plan_warnings: ["periodization_id", "code"] },
    withoutMethods: ["order", "limit", "range", "gte", "neq", "not", "delete", "single"],
  });
  return { client, llamadas: calls };
}

function makeTables(over?: {
  /** Semanas con entrenos ya escritos. */
  conEntrenos?: readonly string[];
  /** Semanas con el sello ya puesto. */
  selladas?: readonly string[];
}): Tables {
  const selladas = new Set(over?.selladas ?? []);
  return {
    mesocycles: [{ id: "M1", periodization_id: PLAN }],
    microcycles: SEMANAS.map((s) => ({
      id: s.id,
      mesocycle_id: "M1",
      week_start: s.week_start,
      materialized_at: selladas.has(s.id) ? "2026-01-01T00:00:00.000Z" : null,
    })),
    workout_assignments: (over?.conEntrenos ?? []).flatMap((id) => [
      { microcycle_id: id },
      { microcycle_id: id },
    ]),
    plan_warnings: [],
  };
}

const enciende = () => {
  process.env[HORIZONTE_ENV_FLAG] = "1";
};

beforeEach(() => {
  derivarMock.mockReset();
  derivarMock.mockResolvedValue(OK_MOTOR);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  delete process.env[HORIZONTE_ENV_FLAG];
  vi.restoreAllMocks();
});

/* -------------------------------------------------------------------------- */
/* 1. LA DECISIÓN (pura)                                                       */
/* -------------------------------------------------------------------------- */

describe("decidirSemanasAMaterializar — la regla, sin BD", () => {
  const horizonte = resolverHorizonte();
  const base = (over: Partial<SemanaMaterializable> & { id: string; week_start: string }) => ({
    materialized_at: null,
    entrenos: 0,
    ...over,
  });

  it("elige SOLO las semanas dentro del horizonte, vacías y sin sello", () => {
    const d = decidirSemanasAMaterializar(
      SEMANAS.map((s) => base(s)),
      { horizonte, today: HOY },
    );
    expect(d.aMaterializar).toEqual(["mc2", "mc3"]);
    expect(d.weekStarts).toEqual(["2026-01-05", "2026-01-12"]);
    expect(d.fueraDelHorizonte).toEqual(["mc1", "mc4", "mc5", "mc6"]);
  });

  it("NUNCA toca una semana VIVIDA, aunque esté vacía y sin sello", () => {
    const d = decidirSemanasAMaterializar([base(SEMANAS[0]!)], { horizonte, today: HOY });
    expect(d.aMaterializar).toEqual([]);
    expect(d.fueraDelHorizonte).toEqual(["mc1"]);
  });

  it("NUNCA toca la semana EN CURSO que ya tiene entrenos", () => {
    const d = decidirSemanasAMaterializar(
      [base({ ...SEMANAS[1]!, entrenos: 5 }), base(SEMANAS[2]!)],
      { horizonte, today: HOY },
    );
    expect(d.aMaterializar).toEqual(["mc3"]);
    expect(d.yaConEntrenos).toEqual(["mc2"]);
  });

  it("no reintenta una semana YA SELLADA que salió vacía — no hay bucle por apertura", () => {
    const d = decidirSemanasAMaterializar(
      [base({ ...SEMANAS[1]!, materialized_at: "2026-01-05T08:00:00Z" })],
      { horizonte, today: HOY },
    );
    expect(d.aMaterializar).toEqual([]);
    expect(d.selladasSinEntrenos).toEqual(["mc2"]);
  });

  it("un recuento imposible (NaN, negativo) NO cuenta como 'ya tiene entrenos'", () => {
    const d = decidirSemanasAMaterializar(
      [base({ ...SEMANAS[1]!, entrenos: Number.NaN }), base({ ...SEMANAS[2]!, entrenos: -3 })],
      { horizonte, today: HOY },
    );
    expect(d.aMaterializar).toEqual(["mc2", "mc3"]);
  });

  it("un horizonte de 1 solo alcanza la semana en curso", () => {
    const d = decidirSemanasAMaterializar(
      SEMANAS.map((s) => base(s)),
      { horizonte: { semanas: 1, origen: "plan" }, today: HOY },
    );
    expect(d.aMaterializar).toEqual(["mc2"]);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. EL INTERRUPTOR                                                           */
/* -------------------------------------------------------------------------- */

describe("materializarSemanasDelHorizonte — apagado", () => {
  it("APAGADO no hace NADA: solo mira la marca del plan — ni una consulta más, ni una llamada al motor", async () => {
    const tables = makeTables();
    const { client, llamadas } = makeFakeSupabase(tables);

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, {
      today: HOY,
      env: {},
    });

    expect(r).toEqual({ materializadas: [], weekStarts: [], created: 0, motivo: "apagado" });
    // La única lectura: `periodizations.horizonte_activo` (horizonte-del-plan.ts).
    expect(llamadas).toEqual(["periodizations"]);
    expect(derivarMock).not.toHaveBeenCalled();
    // Y el plan queda exactamente como estaba: ni un sello, ni un aviso.
    expect(tables.microcycles!.every((m) => m.materialized_at == null)).toBe(true);
    expect(tables.plan_warnings).toEqual([]);
  });

  it("variable APAGADA pero el PLAN marcado (`horizonte_activo`) → materializa ESE plan", async () => {
    const tables = makeTables();
    tables.periodizations = [{ id: PLAN, horizonte_activo: true }];
    const { client } = makeFakeSupabase(tables);
    derivarMock.mockResolvedValueOnce(OK_MOTOR);

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY, env: {} });

    expect(r.motivo).toBeNull();
    expect(r.materializadas.sort()).toEqual(["mc2", "mc3"]);
  });

  it("…y OTRO plan sin la marca sigue apagado", async () => {
    const tables = makeTables();
    tables.periodizations = [{ id: "OTRO", horizonte_activo: true }, { id: PLAN, horizonte_activo: false }];
    const { client } = makeFakeSupabase(tables);

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY, env: {} });
    expect(r.motivo).toBe("apagado");
    expect(derivarMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* 3. ENCENDIDO: el camino feliz, el rastro y la idempotencia                  */
/* -------------------------------------------------------------------------- */

describe("materializarSemanasDelHorizonte — encendido", () => {
  it("materializa SOLO las semanas del horizonte sin sello, y las sella", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });

    expect(r.motivo).toBeNull();
    expect(r.materializadas.sort()).toEqual(["mc2", "mc3"]);
    expect(r.weekStarts).toEqual(["2026-01-05", "2026-01-12"]);

    // El motor recibe EXACTAMENTE ese alcance, ni una semana más.
    expect(derivarMock).toHaveBeenCalledTimes(1);
    const [, planId, coachId, ids] = derivarMock.mock.calls[0]!;
    expect(planId).toBe(PLAN);
    expect(coachId).toBe(COACH);
    expect([...(ids as readonly string[])].sort()).toEqual(["mc2", "mc3"]);

    // El sello queda puesto solo en esas dos.
    const sello = Object.fromEntries(
      tables.microcycles!.map((m) => [m.id, m.materialized_at != null]),
    );
    expect(sello).toEqual({
      mc1: false,
      mc2: true,
      mc3: true,
      mc4: false,
      mc5: false,
      mc6: false,
    });
  });

  it("DEJA RASTRO en plan_warnings, con las FECHAS", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);

    await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });

    expect(tables.plan_warnings).toHaveLength(1);
    const aviso = tables.plan_warnings![0]!;
    expect(aviso.code).toBe("semanas_materializadas");
    expect(aviso.periodization_id).toBe(PLAN);
    // Las fechas, no un recuento anónimo: es lo que hace que no sorprenda.
    expect(aviso.message).toContain("5 ene");
    expect(aviso.message).toContain("12 ene");
  });

  it("NO toca la semana en curso que ya tiene entrenos ni la vivida vacía", async () => {
    enciende();
    const tables = makeTables({ conEntrenos: ["mc2"] });
    const { client } = makeFakeSupabase(tables);

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });

    expect(r.materializadas).toEqual(["mc3"]);
    expect(derivarMock.mock.calls[0]![3]).toEqual(["mc3"]);
    // mc2 conserva sus dos entrenos y NO recibe sello; mc1 (vivida) intacta.
    expect(tables.workout_assignments!.filter((a) => a.microcycle_id === "mc2")).toHaveLength(2);
    const mc2 = tables.microcycles!.find((m) => m.id === "mc2")!;
    const mc1 = tables.microcycles!.find((m) => m.id === "mc1")!;
    expect(mc2.materialized_at).toBeNull();
    expect(mc1.materialized_at).toBeNull();
  });

  it("IDEMPOTENTE: la segunda ejecución no vuelve a llamar al motor", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);

    // La primera pasada materializa; el motor (mockeado) deja los entrenos.
    derivarMock.mockImplementation(async (_s, _p, _c, ids) => {
      for (const id of ids) tables.workout_assignments!.push({ microcycle_id: id });
      return OK_MOTOR;
    });

    const r1 = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });
    const r2 = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });

    expect(r1.materializadas.sort()).toEqual(["mc2", "mc3"]);
    expect(r2.materializadas).toEqual([]);
    expect(r2.motivo).toBe("sin_candidatas");
    expect(derivarMock).toHaveBeenCalledTimes(1);
    // Ni un entreno duplicado: dos semanas × una fila del motor.
    expect(tables.workout_assignments).toHaveLength(2);
    // Y un solo aviso (upsert por (plan, code)), no dos.
    expect(tables.plan_warnings).toHaveLength(1);
  });

  it("no materializa nada cuando el plan no tiene mesociclos", async () => {
    enciende();
    const tables = makeTables();
    tables.mesocycles = [];
    const { client } = makeFakeSupabase(tables);

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });
    expect(r.motivo).toBe("sin_candidatas");
    expect(derivarMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* 4. DOS PESTAÑAS                                                             */
/* -------------------------------------------------------------------------- */

describe("materializarSemanasDelHorizonte — concurrencia", () => {
  it("si otra pestaña se lleva el testigo entre la lectura y el reclamo, NO materializa", async () => {
    enciende();
    const tables = makeTables();
    // La otra pestaña commitea justo antes de nuestro UPDATE: el `IS NULL` ya
    // no se cumple para ninguna fila y el reclamo vuelve vacío.
    const { client } = makeFakeSupabase(tables, {
      antesDeUpdate: (table) => {
        if (table !== "microcycles") return;
        for (const m of tables.microcycles!) {
          if (m.materialized_at == null) m.materialized_at = "2026-01-07T09:00:00.000Z";
        }
      },
    });

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });

    expect(r.motivo).toBe("otra_ejecucion");
    expect(r.materializadas).toEqual([]);
    expect(derivarMock).not.toHaveBeenCalled();
    // Nadie pone un aviso duplicado: lo pone quien de verdad materializó.
    expect(tables.plan_warnings).toEqual([]);
  });

  it("el reclamo entrega cada semana UNA sola vez: la segunda pestaña se queda a cero", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);

    // Las dos pestañas leen el MISMO estado (nada sellado) antes de reclamar.
    // Se emula ejecutando las dos contra las mismas tablas: el `WHERE
    // materialized_at IS NULL` del reclamo es lo único que las separa.
    derivarMock.mockResolvedValue(OK_MOTOR);
    const [a, b] = await Promise.all([
      materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY }),
      materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY }),
    ]);

    const total = [...a.materializadas, ...b.materializadas];
    expect(total.sort()).toEqual(["mc2", "mc3"]);
    // Ninguna semana sale dos veces.
    expect(new Set(total).size).toBe(total.length);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. FALLOS: el plan se sigue viendo                                          */
/* -------------------------------------------------------------------------- */

describe("materializarSemanasDelHorizonte — un fallo nunca tumba la página", () => {
  it("si el motor devuelve ok:false, SUELTA el testigo y no deja aviso", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);
    derivarMock.mockResolvedValue({ ok: false, error: "catálogo vacío" });

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });

    expect(r.motivo).toBe("error");
    expect(r.materializadas).toEqual([]);
    // El sello vuelve a NULL: si se quedara puesto, esa semana sería
    // `hueco_en_curso` para siempre (sellada y sin un solo entreno).
    expect(tables.microcycles!.every((m) => m.materialized_at == null)).toBe(true);
    expect(tables.plan_warnings).toEqual([]);
  });

  it("si el motor LANZA, la función no propaga la excepción", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);
    derivarMock.mockRejectedValue(new Error("boom"));

    await expect(
      materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY }),
    ).resolves.toMatchObject({ motivo: "error", materializadas: [] });
  });

  it("si no se puede saber qué semanas tienen entrenos, NO escribe nada", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables, {
      selectFalla: new Set(["workout_assignments"]),
    });

    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY });

    // Asumir "vacío" sería sembrar encima del trabajo del coach.
    expect(r.motivo).toBe("error");
    expect(derivarMock).not.toHaveBeenCalled();
    expect(tables.microcycles!.every((m) => m.materialized_at == null)).toBe(true);
  });

  it("un cliente roto (from lanza) tampoco propaga", async () => {
    enciende();
    const roto = {
      from: () => {
        throw new Error("cliente roto");
      },
      rpc: async () => ({ data: null, error: null }),
    };
    await expect(
      materializarSemanasDelHorizonte(roto, PLAN, COACH, { today: HOY }),
    ).resolves.toMatchObject({ motivo: "error" });
  });
});

/* -------------------------------------------------------------------------- */
/* 6. EL AVISO (puro)                                                          */
/* -------------------------------------------------------------------------- */

describe("semanasMaterializadasWarning", () => {
  it("null sin semanas — no se avisa de lo que no pasó", () => {
    expect(semanasMaterializadasWarning([])).toBeNull();
  });

  it("nombra las fechas y promete que no se ha pisado nada", () => {
    const w = semanasMaterializadasWarning(["2026-01-12", "2026-01-05"])!;
    expect(w.code).toBe("semanas_materializadas");
    // Ordenadas, aunque lleguen desordenadas.
    expect(w.message).toMatch(/5 ene, 12 ene/);
    expect(w.message).toContain("donde no había nada");
  });

  it("singular con una sola semana", () => {
    const w = semanasMaterializadasWarning(["2026-01-05"])!;
    expect(w.message).toContain("la semana del 5 ene");
  });
});

/* -------------------------------------------------------------------------- */
/* Funciona-3 — AVISA al abrir; solo escribe a petición                        */
/* -------------------------------------------------------------------------- */

describe("detectarSemanasDelHorizonte — al abrir solo se AVISA", () => {
  it("dice qué semanas están vacías y NO escribe nada: ni sello, ni motor, ni aviso", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);

    const r = await detectarSemanasDelHorizonte(client, PLAN, { today: HOY });

    expect(r.motivo).toBeNull();
    expect([...r.ids].sort()).toEqual(["mc2", "mc3"]);
    expect(derivarMock).not.toHaveBeenCalled();
    expect(tables.microcycles!.every((m) => m.materialized_at == null)).toBe(true);
    expect(tables.plan_warnings).toHaveLength(0);
  });

  it("apagado, nada que avisar", async () => {
    const { client } = makeFakeSupabase(makeTables());
    const r = await detectarSemanasDelHorizonte(client, PLAN, { today: HOY });
    expect(r).toEqual({ ids: [], weekStarts: [], motivo: "apagado" });
  });
});

describe("materializarSemanasDelHorizonte — `soloEstas`: lo que él vio en el aviso", () => {
  it("rellena SOLO las semanas pedidas que sigan siendo candidatas", async () => {
    enciende();
    const tables = makeTables();
    const { client } = makeFakeSupabase(tables);

    // Pide mc3 y una que no es candidata (mc5, fuera del horizonte).
    const r = await materializarSemanasDelHorizonte(client, PLAN, COACH, { today: HOY, soloEstas: ["mc3", "mc5"] });

    expect(r.materializadas).toEqual(["mc3"]);
    const [, , , ids] = derivarMock.mock.calls[0]!;
    expect([...(ids as readonly string[])]).toEqual(["mc3"]);
  });
});
