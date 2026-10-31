/**
 * Tests de template-actions.ts — plantillas de periodización (L1).
 *
 * Estrategia calcada de los tests hermanos (duplicate-week-actions.test.ts):
 * mock de requireUser + cliente Supabase
 * falso inyectado por @/lib/supabase/server que registra las operaciones, y
 * aserciones sobre lo leído/escrito. `createPeriodization` (camino A),
 * `seedPlanVolumeCore` y `reseedPlanZoneTargets` se mockean: aquí se prueba la
 * ORQUESTACIÓN de la action, no sus motores (que tienen sus propios tests).
 * Las conversiones puras (planToTemplate/templateToPlanDraft) van SIN mock —
 * son el contrato real.
 *
 * Camino crítico DEPLOY-GATED: este código llega a producción ANTES de aplicar
 * supabase/migrations/20260803161058_plan_templates.sql, así que:
 *  - listMyPlanTemplates / planTemplatesFeatureAvailable con la tabla ausente
 *    (42P01/PGRST205) → null/false (la UI oculta la feature), sin lanzar;
 *  - las mutaciones con la tabla ausente → {ok:false} con mensaje amigable,
 *    nunca un 500.
 *
 * Fechas verificadas contra el calendario real: 2026-09-07 y 2026-09-21 son
 * lunes; 2026-09-27 es domingo.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const PLAN_ID = "44444444-4444-4444-8444-444444444444";
const ATHLETE_ID = "22222222-2222-4222-8222-222222222222";
const TEMPLATE_ID = "55555555-5555-4555-8555-555555555555";
const NEW_PLAN_ID = "66666666-6666-4666-8666-666666666666";
const METHODOLOGY_ID = "77777777-7777-4777-8777-777777777777";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireUser: vi.fn(async () => ({ id: "coach-123" })),
}));

const { createPeriodizationMock } = vi.hoisted(() => ({ createPeriodizationMock: vi.fn() }));
vi.mock("./actions", () => ({
  createPeriodization: (...args: unknown[]) => createPeriodizationMock(...args),
}));

const { seedVolumeMock } = vi.hoisted(() => ({ seedVolumeMock: vi.fn() }));
vi.mock("@/lib/periodization/seed-plan-volume-core", () => ({
  seedPlanVolumeCore: (...args: unknown[]) => seedVolumeMock(...args),
}));

const { reseedZonesMock } = vi.hoisted(() => ({ reseedZonesMock: vi.fn() }));
vi.mock("@/lib/periodization/reseed-zone-targets", () => ({
  reseedPlanZoneTargets: (...args: unknown[]) => reseedZonesMock(...args),
}));

/* -------------------------------------------------------------------------- */
/* Supabase falso — genérico por tabla, con registro de operaciones            */
/* -------------------------------------------------------------------------- */

interface PgErr {
  code?: string;
  message: string;
}

interface OpLog {
  table: string;
  kind: "select" | "insert" | "update" | "delete" | "upsert";
  values?: unknown;
  filters: Array<{ col: string; op: "eq" | "in"; val: unknown }>;
}

interface Fx {
  /** Filas por tabla que sirven los SELECT (tras aplicar filtros eq/in). */
  tables: Record<string, Array<Record<string, unknown>>>;
  selectErrors: Record<string, PgErr | null>;
  insertErrors: Record<string, PgErr | null>;
  /** `plan_warnings` entra por `upsert` (appendPlanWarning), no por insert. */
  upsertErrors: Record<string, PgErr | null>;
  updateErrors: Record<string, PgErr | null>;
  deleteErrors: Record<string, PgErr | null>;
  /** id devuelto por `.insert().select("id").single()` por tabla. */
  insertedIdByTable: Record<string, string>;
  /** Filas "borradas" que devuelve `.delete()...select()` por tabla. */
  deletedRows: Record<string, Array<Record<string, unknown>>>;
  ops: OpLog[];
}

const PHASE_CATALOG = [
  { id: 1, code: "base" },
  { id: 2, code: "especifico" },
  { id: 3, code: "pico" },
  { id: 4, code: "descarga" },
  { id: 5, code: "transicion" },
  { id: 6, code: "mantenimiento" },
];

function makeFixture(over: Partial<Fx> = {}): Fx {
  return {
    tables: { training_phases: PHASE_CATALOG.map((p) => ({ ...p })) },
    selectErrors: {},
    insertErrors: {},
    upsertErrors: {},
    updateErrors: {},
    deleteErrors: {},
    insertedIdByTable: { plan_templates: TEMPLATE_ID },
    deletedRows: {},
    ops: [],
    ...over,
  };
}

let fx: Fx = makeFixture();

const MISSING_TABLE_ERROR: PgErr = {
  code: "42P01",
  message: 'relation "public.plan_templates" does not exist',
};
const MISSING_TABLE_MSG =
  "Las plantillas de plan estarán disponibles tras la próxima actualización.";

function makeSupabase(fixture: Fx) {
  return {
    from(table: string) {
      const op: OpLog = { table, kind: "select", filters: [] };
      let wantSingle: "single" | "maybe" | null = null;
      let selectAfterWrite = false;

      function applyFilters(rows: Array<Record<string, unknown>>) {
        let out = rows;
        for (const f of op.filters) {
          out =
            f.op === "in"
              ? out.filter((r) => (f.val as unknown[]).includes(r[f.col]))
              : out.filter((r) => r[f.col] === f.val);
        }
        return out;
      }

      function exec(): { data: unknown; error: unknown } {
        if (op.kind === "insert") {
          const err = fixture.insertErrors[table] ?? null;
          if (err) return { data: null, error: err };
          if (wantSingle === "single") {
            return { data: { id: fixture.insertedIdByTable[table] ?? "generated-id" }, error: null };
          }
          return { data: null, error: null };
        }
        if (op.kind === "upsert") {
          return { data: null, error: fixture.upsertErrors[table] ?? null };
        }
        if (op.kind === "update") {
          return { data: null, error: fixture.updateErrors[table] ?? null };
        }
        if (op.kind === "delete") {
          const err = fixture.deleteErrors[table] ?? null;
          if (err) return { data: null, error: err };
          return { data: selectAfterWrite ? (fixture.deletedRows[table] ?? []) : null, error: null };
        }
        // select
        const err = fixture.selectErrors[table] ?? null;
        if (err) return { data: null, error: err };
        const rows = applyFilters(fixture.tables[table] ?? []);
        if (wantSingle) return { data: rows[0] ?? null, error: null };
        return { data: rows, error: null };
      }

      const api = {
        select(_cols?: string) {
          void _cols;
          if (op.kind !== "select") selectAfterWrite = true;
          return api;
        },
        insert(values: unknown) {
          op.kind = "insert";
          op.values = values;
          return api;
        },
        update(values: unknown) {
          op.kind = "update";
          op.values = values;
          return api;
        },
        upsert(values: unknown, _opts?: unknown) {
          void _opts;
          op.kind = "upsert";
          op.values = values;
          return api;
        },
        delete() {
          op.kind = "delete";
          return api;
        },
        eq(col: string, val: unknown) {
          op.filters.push({ col, op: "eq", val });
          return api;
        },
        in(col: string, val: unknown[]) {
          op.filters.push({ col, op: "in", val });
          return api;
        },
        order() {
          return api;
        },
        limit() {
          return api;
        },
        async single() {
          wantSingle = "single";
          fixture.ops.push(op);
          return exec();
        },
        async maybeSingle() {
          wantSingle = "maybe";
          fixture.ops.push(op);
          return exec();
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          fixture.ops.push(op);
          return Promise.resolve(exec()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (después de los mocks)                                   */
/* -------------------------------------------------------------------------- */

import {
  applyTemplateToAthlete,
  deleteTemplate,
  listMyPlanTemplates,
  planTemplatesFeatureAvailable,
  savePlanAsTemplate,
} from "./template-actions";

/* -------------------------------------------------------------------------- */
/* Fixtures de dominio                                                        */
/* -------------------------------------------------------------------------- */

/** Plan real de 2 mesos: base 16 semanas + pico 4 (fechas de calendario real). */
function seedSourcePlan(fixture: Fx): void {
  fixture.tables.periodizations = [
    {
      id: PLAN_ID,
      athlete_id: ATHLETE_ID,
      name: "Ironman Vitoria 2027",
      start_date: "2026-09-07",
      end_date: "2027-01-24",
      methodology_id: METHODOLOGY_ID,
    },
  ];
  fixture.tables.mesocycles = [
    {
      phase_id: 1,
      start_date: "2026-09-07",
      end_date: "2026-12-27",
      order_index: 0,
      loading_pattern: "4+1",
      coach_block_mode: "base",
      coach_block_objective: null,
      coach_limiter_discipline: null,
      periodization_id: PLAN_ID,
    },
    {
      phase_id: 3,
      start_date: "2026-12-28",
      end_date: "2027-01-24",
      order_index: 1,
      loading_pattern: "3+1",
      coach_block_mode: "afinamiento",
      coach_block_objective: "Puesta a punto",
      coach_limiter_discipline: "carrera",
      periodization_id: PLAN_ID,
    },
  ];
  fixture.tables.periodization_day_preferences = [
    { discipline_id: 2, slot_kind: "larga", day_of_week: 6, periodization_id: PLAN_ID },
  ];
  fixture.tables.athlete_goal_events = [
    {
      distance: "ironman",
      periodization_id: PLAN_ID,
      sport: "triathlon",
      event_date: "2027-01-24",
      athlete_id: ATHLETE_ID,
    },
  ];
}

/** Plantilla persistida de 2 bloques (base 2 sem + pico 1 sem) con semana tipo. */
function seedTemplate(fixture: Fx): void {
  fixture.tables.plan_templates = [
    {
      id: TEMPLATE_ID,
      name: "IM base",
      notes: null,
      methodology_id: METHODOLOGY_ID,
      target_event_type: "ironman",
      created_at: "2026-08-01T00:00:00Z",
    },
  ];
  fixture.tables.template_blocks = [
    // Desordenados a propósito: el orden canónico es (position, id).
    {
      id: "b2",
      template_id: TEMPLATE_ID,
      position: 1,
      phase_id: 3,
      weeks: 1,
      loading_pattern: "2+1",
      coach_block_mode: "afinamiento",
      coach_block_objective: "A punto",
      coach_limiter_discipline: "carrera",
    },
    {
      id: "b1",
      template_id: TEMPLATE_ID,
      position: 0,
      phase_id: 1,
      weeks: 2,
      loading_pattern: null,
      coach_block_mode: null,
      coach_block_objective: null,
      coach_limiter_discipline: null,
    },
  ];
  fixture.tables.template_week_pattern = [
    { template_id: TEMPLATE_ID, discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
    { template_id: TEMPLATE_ID, discipline_id: 2, slot_kind: "larga", day_of_week: 6 },
  ];
  fixture.tables.athletes = [{ id: ATHLETE_ID, coach_id: "coach-123" }];
}

beforeEach(() => {
  fx = makeFixture();
  vi.clearAllMocks();
  createPeriodizationMock.mockResolvedValue({ ok: true, data: { id: NEW_PLAN_ID } });
  seedVolumeMock.mockResolvedValue({ ok: true });
  reseedZonesMock.mockResolvedValue({ ok: true, reseeded: 3, band: "long" });
});

/* -------------------------------------------------------------------------- */
/* listMyPlanTemplates                                                        */
/* -------------------------------------------------------------------------- */

describe("listMyPlanTemplates", () => {
  it("devuelve las plantillas con bloques en orden (position, id) y la semana tipo como LISTA", async () => {
    seedTemplate(fx);
    const res = await listMyPlanTemplates();
    expect(res).not.toBeNull();
    expect(res).toHaveLength(1);
    const tpl = res![0]!;
    expect(tpl.id).toBe(TEMPLATE_ID);
    // Bloques re-ordenados por position aunque la BD los sirva desordenados.
    expect(tpl.blocks.map((b) => b.phase_code)).toEqual(["base", "pico"]);
    expect(tpl.blocks.map((b) => b.weeks)).toEqual([2, 1]);
    expect(tpl.total_weeks).toBe(3);
    // El patrón se entrega TAL CUAL como lista de filas (sin colapsar por
    // slot): el delta multi-calidad podrá emitir varias filas por disciplina.
    expect(tpl.week_pattern).toHaveLength(2);
  });

  it("tabla desplegada pero sin plantillas → [] (vacío elegante)", async () => {
    fx.tables.plan_templates = [];
    expect(await listMyPlanTemplates()).toEqual([]);
  });

  it("DEPLOY-GATED: tabla ausente (42P01) → null, sin lanzar (la sección se oculta)", async () => {
    fx.selectErrors.plan_templates = MISSING_TABLE_ERROR;
    expect(await listMyPlanTemplates()).toBeNull();
  });

  it("DEPLOY-GATED: también con PGRST205 (schema cache sin recargar)", async () => {
    fx.selectErrors.plan_templates = {
      code: "PGRST205",
      message: "Could not find the table 'public.plan_templates' in the schema cache",
    };
    expect(await listMyPlanTemplates()).toBeNull();
  });
});

describe("planTemplatesFeatureAvailable", () => {
  it("true con la tabla desplegada (aunque esté vacía)", async () => {
    fx.tables.plan_templates = [];
    expect(await planTemplatesFeatureAvailable()).toBe(true);
  });

  it("DEPLOY-GATED: false con la tabla ausente (el botón de la cabecera no se pinta)", async () => {
    fx.selectErrors.plan_templates = MISSING_TABLE_ERROR;
    expect(await planTemplatesFeatureAvailable()).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* savePlanAsTemplate                                                         */
/* -------------------------------------------------------------------------- */

describe("savePlanAsTemplate", () => {
  it("si la semana tipo del plan no se puede LEER, la plantilla se guarda pero lo dice (antes: idéntico a 'el plan no tenía patrón')", async () => {
    seedSourcePlan(fx);
    fx.selectErrors.periodization_day_preferences = {
      code: "42501",
      message: "permission denied for table periodization_day_preferences",
    };

    const res = await savePlanAsTemplate(PLAN_ID, { name: "IM 20 semanas" });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.partesNoCopiadas.some((p) => p.parte.includes("semana tipo"))).toBe(true);
    expect(res.data.partesNoCopiadas[0]!.motivo).not.toContain("permission denied");
  });

  it("convierte el plan a relativo y persiste los TRES inserts (cabecera, bloques, semana tipo)", async () => {
    seedSourcePlan(fx);
    const res = await savePlanAsTemplate(PLAN_ID, {
      name: "IM 20 semanas",
      notes: "Para atletas con base sólida",
    });
    // `partesNoCopiadas: []` no es decoración: el campo viaja SIEMPRE para que
    // el diálogo no pueda pintar verde sin mirarlo, y el camino feliz tiene que
    // demostrar que en él está vacío.
    expect(res).toEqual({ ok: true, data: { id: TEMPLATE_ID, partesNoCopiadas: [] } });

    const tplInsert = fx.ops.find((o) => o.kind === "insert" && o.table === "plan_templates");
    expect(tplInsert?.values).toEqual({
      owner_user_id: "coach-123",
      name: "IM 20 semanas",
      notes: "Para atletas con base sólida",
      methodology_id: METHODOLOGY_ID,
      // La distancia sale del evento A enlazado al plan (selectPlanTargetEvent).
      target_event_type: "ironman",
    });

    const blocksInsert = fx.ops.find((o) => o.kind === "insert" && o.table === "template_blocks");
    expect(blocksInsert?.values).toEqual([
      {
        template_id: TEMPLATE_ID,
        position: 0,
        phase_id: 1,
        weeks: 16,
        loading_pattern: "4+1",
        coach_block_mode: "base",
        coach_block_objective: null,
        coach_limiter_discipline: null,
      },
      {
        template_id: TEMPLATE_ID,
        position: 1,
        phase_id: 3,
        weeks: 4,
        loading_pattern: "3+1",
        coach_block_mode: "afinamiento",
        coach_block_objective: "Puesta a punto",
        coach_limiter_discipline: "carrera",
      },
    ]);

    const patternInsert = fx.ops.find(
      (o) => o.kind === "insert" && o.table === "template_week_pattern",
    );
    expect(patternInsert?.values).toEqual([
      { template_id: TEMPLATE_ID, discipline_id: 2, slot_kind: "larga", day_of_week: 6 },
    ]);

    expect(revalidatePathMock).toHaveBeenCalledWith("/periodization", "page");
  });

  it("plan sin mesociclos → error honesto del dominio, SIN tocar las tablas de plantillas", async () => {
    seedSourcePlan(fx);
    fx.tables.mesocycles = [];
    const res = await savePlanAsTemplate(PLAN_ID, { name: "Vacía" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/no tiene mesociclos/i);
    expect(fx.ops.filter((o) => o.table === "plan_templates")).toEqual([]);
  });

  it("nombre vacío → error de validación del zod, sin insertar", async () => {
    seedSourcePlan(fx);
    const res = await savePlanAsTemplate(PLAN_ID, { name: "   " });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/nombre es obligatorio/i);
    expect(fx.ops.filter((o) => o.kind === "insert")).toEqual([]);
  });

  it("DEPLOY-GATED: tabla ausente en el INSERT → {ok:false} con mensaje amigable, sin 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seedSourcePlan(fx);
    fx.insertErrors.plan_templates = MISSING_TABLE_ERROR;
    const res = await savePlanAsTemplate(PLAN_ID, { name: "IM 20 semanas" });
    expect(res).toEqual({ ok: false, error: MISSING_TABLE_MSG });
  });

  it("fallo al insertar bloques → rollback (borra la cabecera recién creada)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seedSourcePlan(fx);
    fx.insertErrors.template_blocks = { message: "boom" };
    const res = await savePlanAsTemplate(PLAN_ID, { name: "IM 20 semanas" });
    expect(res.ok).toBe(false);

    const rollback = fx.ops.find((o) => o.kind === "delete" && o.table === "plan_templates");
    expect(rollback).toBeDefined();
    expect(rollback?.filters).toEqual([{ col: "id", op: "eq", val: TEMPLATE_ID }]);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* applyTemplateToAthlete                                                     */
/* -------------------------------------------------------------------------- */

describe("applyTemplateToAthlete", () => {
  it("CAMINO A: instancia anclada al evento (event_end), aplica extras por order_index, re-siembra zonas, copia la semana tipo y siembra horas", async () => {
    seedTemplate(fx);
    // 3 semanas en total → 21 días; anclado a que el ÚLTIMO día sea 2026-09-27
    // (domingo), el plan arranca el 2026-09-07 (lunes).
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "event_end", date: "2026-09-27" },
    });
    expect(res).toEqual({ ok: true, data: { id: NEW_PLAN_ID, partesNoCopiadas: [] } });

    // 1. createPeriodization recibe el núcleo del borrador (el zod de creación
    // descarta las claves extra de DraftMesocycle).
    expect(createPeriodizationMock).toHaveBeenCalledTimes(1);
    const payload = createPeriodizationMock.mock.calls[0]![0] as {
      athlete_id: string;
      name: string;
      start_date: string;
      end_date: string;
      methodology_id: string | null;
      event_distance: string | null;
      event_sport: string | null;
      mesocycles: Array<{ phase_code: string; start_date: string; end_date: string }>;
    };
    expect(payload.athlete_id).toBe(ATHLETE_ID);
    expect(payload.name).toBe("IM base");
    expect(payload.start_date).toBe("2026-09-07");
    expect(payload.end_date).toBe("2026-09-27");
    expect(payload.methodology_id).toBe(METHODOLOGY_ID);
    expect(payload.event_distance).toBe("ironman");
    expect(payload.event_sport).toBeNull();
    expect(
      payload.mesocycles.map((m) => [m.phase_code, m.start_date, m.end_date]),
    ).toEqual([
      ["base", "2026-09-07", "2026-09-20"],
      ["pico", "2026-09-21", "2026-09-27"],
    ]);

    // 2. UPDATE de extras SOLO para el bloque que los declara (el bloque 0 va
    // todo a null → conserva la propuesta del copiloto, no se pisa con null).
    const updates = fx.ops.filter((o) => o.kind === "update" && o.table === "mesocycles");
    expect(updates).toHaveLength(1);
    expect(updates[0]!.values).toEqual({
      loading_pattern: "2+1",
      coach_block_mode: "afinamiento",
      coach_block_objective: "A punto",
      coach_limiter_discipline: "carrera",
    });
    expect(updates[0]!.filters).toEqual([
      { col: "periodization_id", op: "eq", val: NEW_PLAN_ID },
      { col: "order_index", op: "eq", val: 1 },
    ]);

    // 3. La plantilla impuso un modo → re-siembra de %zona con los modos ya
    // actualizados.
    expect(reseedZonesMock).toHaveBeenCalledTimes(1);
    expect(reseedZonesMock.mock.calls[0]![1]).toBe(NEW_PLAN_ID);

    // 4. Semana tipo: borra-e-inserta la LISTA completa en el plan nuevo (la
    // plantilla manda sobre el default del coach sembrado por
    // createPeriodization; sin clave onConflict — multi-calidad compatible).
    const dpDelete = fx.ops.find(
      (o) => o.kind === "delete" && o.table === "periodization_day_preferences",
    );
    expect(dpDelete?.filters).toEqual([
      { col: "periodization_id", op: "eq", val: NEW_PLAN_ID },
    ]);
    const dpInsert = fx.ops.find(
      (o) => o.kind === "insert" && o.table === "periodization_day_preferences",
    );
    expect(dpInsert?.values).toEqual([
      { periodization_id: NEW_PLAN_ID, discipline_id: 2, slot_kind: "larga", day_of_week: 6 },
      { periodization_id: NEW_PLAN_ID, discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
    ]);

    // 5. Horas por disciplina para el atleta DESTINO (fill-empty, como el clon).
    expect(seedVolumeMock).toHaveBeenCalledTimes(1);
    expect(seedVolumeMock.mock.calls[0]!.slice(1)).toEqual([
      NEW_PLAN_ID,
      "coach-123",
      "fill-empty",
    ]);

    expect(revalidatePathMock).toHaveBeenCalledWith("/periodization", "page");
    expect(revalidatePathMock).toHaveBeenCalledWith(`/athletes/${ATHLETE_ID}`, "page");
  });

  it("anclaje por INICIO: el primer bloque arranca en la fecha dada", async () => {
    seedTemplate(fx);
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });
    expect(res.ok).toBe(true);
    const payload = createPeriodizationMock.mock.calls[0]![0] as {
      start_date: string;
      end_date: string;
    };
    expect(payload.start_date).toBe("2026-09-07");
    expect(payload.end_date).toBe("2026-09-27");
  });

  it("atleta de OTRO coach → error claro, sin crear nada", async () => {
    seedTemplate(fx);
    fx.tables.athletes = [{ id: ATHLETE_ID, coach_id: "otro-coach" }];
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });
    expect(res).toEqual({ ok: false, error: "No tienes permiso sobre el atleta destino." });
    expect(createPeriodizationMock).not.toHaveBeenCalled();
  });

  // REGRESIÓN (limitación levantada): este test ANTES exigía un error honesto
  // — el `phaseCode` de lib/schemas.ts no admitía `mantenimiento`, así que el
  // camino A rechazaba la plantilla ANTES de tocar la BD. La fase existía en
  // BD desde 20260617155322; sólo faltaba en el enum. Ampliado el enum, la
  // plantilla de offseason se instancia como cualquier otra.
  it("plantilla con bloque de MANTENIMIENTO: se instancia por el camino A, sin rechazo previo", async () => {
    seedTemplate(fx);
    fx.tables.template_blocks!.push({
      id: "b3",
      template_id: TEMPLATE_ID,
      position: 2,
      phase_id: 6, // mantenimiento
      weeks: 2,
      loading_pattern: null,
      coach_block_mode: null,
      coach_block_objective: null,
      coach_limiter_discipline: null,
    });
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });
    expect(res.ok).toBe(true);

    // El bloque de mantenimiento VIAJA hasta createPeriodization con su código
    // real (no se degrada a "base" ni se descarta por el camino).
    expect(createPeriodizationMock).toHaveBeenCalledTimes(1);
    const payload = createPeriodizationMock.mock.calls[0]![0] as {
      mesocycles: Array<{ phase_code: string }>;
    };
    expect(payload.mesocycles.map((m) => m.phase_code)).toEqual([
      "base",
      "pico",
      "mantenimiento",
    ]);
  });

  it("si createPeriodization falla, propaga su error y no sigue (ni extras ni siembras)", async () => {
    seedTemplate(fx);
    createPeriodizationMock.mockResolvedValue({ ok: false, error: "No hemos podido crear la periodización." });
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });
    expect(res).toEqual({ ok: false, error: "No hemos podido crear la periodización." });
    expect(fx.ops.filter((o) => o.kind === "update")).toEqual([]);
    expect(seedVolumeMock).not.toHaveBeenCalled();
  });

  it("DEPLOY-GATED: tabla ausente al leer la plantilla → mensaje amigable, sin 500", async () => {
    fx.selectErrors.plan_templates = MISSING_TABLE_ERROR;
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });
    expect(res).toEqual({ ok: false, error: MISSING_TABLE_MSG });
  });

  it("plantilla inexistente (o de otro coach vía RLS) → no encontrada", async () => {
    fx.tables.plan_templates = [];
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });
    expect(res).toEqual({ ok: false, error: "No se encontró la plantilla." });
  });

  /* ------------------------------------------------------------------ */
  /* LO QUE NO LLEGÓ SE DICE (antes: `console.error` + toast verde)      */
  /* ------------------------------------------------------------------ */

  it("si los extras del bloque no se pueden escribir, el plan se crea PERO el resultado lo dice y queda avisado en el plan", async () => {
    seedTemplate(fx);
    fx.updateErrors.mesocycles = { code: "42501", message: "permission denied for table mesocycles" };

    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });

    // El plan SÍ nace — deshacerlo sería peor — pero `ok: true` ya no puede ir solo.
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.id).toBe(NEW_PLAN_ID);
    expect(res.data.partesNoCopiadas.length).toBeGreaterThan(0);
    expect(res.data.partesNoCopiadas[0]!.parte).toContain("bloque");
    // Y el motivo está TRADUCIDO: nada de SQLSTATE ni inglés en su cara.
    expect(res.data.partesNoCopiadas[0]!.motivo).not.toContain("permission denied");

    // Además queda PERSISTIDO en el plan: el toast se va, el aviso no.
    const aviso = fx.ops.find((o) => o.kind === "upsert" && o.table === "plan_warnings");
    expect(aviso).toBeDefined();
    expect((aviso!.values as { code: string }).code).toBe("copia_incompleta");
    expect((aviso!.values as { periodization_id: string }).periodization_id).toBe(NEW_PLAN_ID);
  });

  it("si el BORRADO de la semana tipo falla, NO se inserta encima (evita la unión de dos patrones) y se avisa", async () => {
    seedTemplate(fx);
    fx.deleteErrors.periodization_day_preferences = {
      code: "42501",
      message: "permission denied",
    };

    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const inserts = fx.ops.filter(
      (o) => o.kind === "insert" && o.table === "periodization_day_preferences",
    );
    expect(inserts).toHaveLength(0);
    expect(
      res.data.partesNoCopiadas.some((p) => p.parte.includes("conserva la semana tipo por defecto")),
    ).toBe(true);
  });

  it("borrado OK + inserción KO deja el plan SIN semana tipo: el aviso lo dice con esas palabras", async () => {
    seedTemplate(fx);
    fx.insertErrors.periodization_day_preferences = {
      code: "23503",
      message: "insert or update violates foreign key constraint",
    };

    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Es el ÚNICO caso en que el intento deja el plan PEOR que si no se hubiera
    // hecho (el borrado ya se llevó el patrón sembrado por defecto).
    expect(res.data.partesNoCopiadas.some((p) => p.parte.includes("SIN semana tipo"))).toBe(true);
  });

  it("el camino feliz NO escribe aviso ni ensucia el toast", async () => {
    seedTemplate(fx);
    const res = await applyTemplateToAthlete(TEMPLATE_ID, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-09-07" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.partesNoCopiadas).toEqual([]);
    expect(fx.ops.some((o) => o.kind === "upsert" && o.table === "plan_warnings")).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* deleteTemplate                                                             */
/* -------------------------------------------------------------------------- */

describe("deleteTemplate", () => {
  it("borra por id (CASCADE se lleva bloques y semana tipo) y revalida el listado", async () => {
    fx.deletedRows.plan_templates = [{ id: TEMPLATE_ID }];
    const res = await deleteTemplate(TEMPLATE_ID);
    expect(res).toEqual({ ok: true, data: { id: TEMPLATE_ID } });

    const del = fx.ops.find((o) => o.kind === "delete" && o.table === "plan_templates");
    expect(del?.filters).toEqual([{ col: "id", op: "eq", val: TEMPLATE_ID }]);
    expect(revalidatePathMock).toHaveBeenCalledWith("/periodization", "page");
  });

  it("0 filas borradas (no existe / no es tuya) → error claro", async () => {
    fx.deletedRows.plan_templates = [];
    const res = await deleteTemplate(TEMPLATE_ID);
    expect(res).toEqual({ ok: false, error: "No se encontró la plantilla." });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("DEPLOY-GATED: tabla ausente → mensaje amigable, sin 500", async () => {
    fx.deleteErrors.plan_templates = MISSING_TABLE_ERROR;
    const res = await deleteTemplate(TEMPLATE_ID);
    expect(res).toEqual({ ok: false, error: MISSING_TABLE_MSG });
  });

  it("id no-uuid → error de validación sin tocar la BD", async () => {
    const res = await deleteTemplate("not-a-uuid");
    expect(res.ok).toBe(false);
    expect(fx.ops).toEqual([]);
  });
});
