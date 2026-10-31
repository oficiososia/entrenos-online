/**
 * Tests de `savePieceSeries` / `duplicatePiece`.
 *
 * Lo que se protege aquí es lo que la interfaz NO puede enseñar por sí sola:
 *  · Que una pieza del CATÁLOGO COMPARTIDO (owner NULL) se guarda por la puerta
 *    `guardar_series_de_pieza_compartida` y **no escribiendo a mano**: si esta
 *    capa hiciera el DELETE/INSERT por su cuenta, RLS devolvería 0 filas sin
 *    error y parecería un guardado. Y que la cuenta de bloques que vio la
 *    pantalla viaja hasta la función, que es lo que impide cambiar 310 bloques
 *    creyendo que son 3.
 *  · Que el guardado reescribe el conjunto ENTERO con posiciones 1..N (es
 *    borrar-y-reinsertar, obligado por `UNIQUE (session_id, position)`).
 *  · Que si el INSERT falla, las series de antes VUELVEN. Esto es lo caro de
 *    equivocarse: sin la restauración, un fallo a media escritura deja la pieza
 *    del entrenador vacía.
 *  · Que la copia NO se hace pasar por el original (marcador de copia,
 *    `historical_uses` a NULL) y que sale a nombre del coach.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

/**
 * Declarados ANTES del fixture: `let fx = emptyFixture()` se evalúa al cargar
 * el módulo y `emptyFixture` los lee (las `const` no se elevan inicializadas).
 */
const PIEZA_CANONICA = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const PIEZA_SUYA = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";

let fx: Fixture = emptyFixture();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

import { savePieceSeries, duplicatePiece } from "./piece-actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

type Row = Record<string, unknown>;

interface Fixture {
  workout_sessions: Row[];
  session_segments: Row[];
  inserts: Array<{ table: string; values: Row[] }>;
  updates: Array<{ table: string; values: Row }>;
  deletes: Array<{ table: string; filters: Row }>;
  /** Llamadas a la puerta de las piezas compartidas. */
  rpcs: Array<{ fn: string; args: Row }>;
  /** Si está puesto, la puerta responde con este error. */
  rpcError: string | null;
  /** La puerta devuelve NULL: la fila no es una pieza compartida de las suyas. */
  rpcReturnsNull: boolean;
  /**
   * Cuántos INSERT seguidos deben fallar por tabla. Se decrementa en cada
   * intento: así se puede hacer fallar SOLO el primero y comprobar que la
   * restauración (el segundo insert) sí llega a escribirse.
   */
  failNextInserts: Record<string, number>;
  nextSessionId: string;
}

function emptyFixture(): Fixture {
  return {
    workout_sessions: [
      {
        id: PIEZA_CANONICA,
        name: 'Calentamiento natacion · 2000 m en 4 series · 1000 VR',
        kind: "template",
        piece_kind: "warmup",
        owner_user_id: null,
        discipline_id: 1,
        level_id: null,
        total_duration_estimate_s: null,
        size_band: null,
        level_min: null,
        level_max: null,
        historical_uses: 2,
        notes:
          "[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 4 series, 2000 m, la última de activación. Literal suyo, sin normalizar.",
      },
      {
        id: PIEZA_SUYA,
        name: "Mi calentamiento",
        kind: "template",
        piece_kind: "warmup",
        owner_user_id: "coach-1",
        discipline_id: 1,
        level_id: null,
        total_duration_estimate_s: 900,
        size_band: null,
        level_min: null,
        level_max: null,
        historical_uses: null,
        notes: null,
      },
    ],
    session_segments: [
      seg(PIEZA_CANONICA, 1, "1000 VR", 1000, "warmup"),
      seg(PIEZA_CANONICA, 2, '8x50/10" 1 Z1 - 1 25M25Z1', 400, "warmup"),
      seg(PIEZA_CANONICA, 3, "2x 200 AL.", 400, "warmup"),
      seg(PIEZA_CANONICA, 4, "4x50 PROG 1-4", 200, "preset"),
      seg(PIEZA_SUYA, 1, "300 Z1", 300, "warmup"),
      seg(PIEZA_SUYA, 2, '6x25/5" prog 1-3', 150, "preset"),
    ],
    inserts: [],
    updates: [],
    deletes: [],
    rpcs: [],
    rpcError: null,
    rpcReturnsNull: false,
    failNextInserts: {},
    nextSessionId: "cccccccc-cccc-4ccc-cccc-cccccccccccc",
  };
}

function seg(
  sessionId: string,
  position: number,
  text: string,
  meters: number,
  role: string,
): Row {
  return {
    id: `${sessionId}-${position}`,
    session_id: sessionId,
    position,
    segment_kind: "warmup",
    workout_id: null,
    custom_description: text,
    duration_seconds: null,
    volume_meters: meters,
    notes: null,
    swim_role: role,
    discipline_id: null,
  };
}

function makeSupabase(f: Fixture) {
  function builder(table: string) {
    const filters: Row = {};
    let pendingInsert: Row[] | null = null;
    let pendingUpdate: Row | null = null;
    let isDelete = false;
    let wantsSelectAfterInsert = false;

    function rows(): Row[] {
      const all = (f[table as "workout_sessions" | "session_segments"] ??
        []) as Row[];
      return all.filter((r) =>
        Object.entries(filters).every(([k, v]) => r[k] === v),
      );
    }

    async function exec(): Promise<{ data: unknown; error: unknown }> {
      if (pendingInsert !== null) {
        if ((f.failNextInserts[table] ?? 0) > 0) {
          f.failNextInserts[table] -= 1;
          return { data: null, error: { message: "insert boom" } };
        }
        f.inserts.push({ table, values: pendingInsert });
        const withIds = pendingInsert.map((r, i) => ({
          id: table === "workout_sessions" ? f.nextSessionId : `new-${i}`,
          ...r,
        }));
        (f[table as "workout_sessions" | "session_segments"] as Row[]).push(
          ...withIds,
        );
        return {
          data: wantsSelectAfterInsert ? withIds : null,
          error: null,
        };
      }
      if (pendingUpdate !== null) {
        f.updates.push({ table, values: pendingUpdate });
        for (const r of rows()) Object.assign(r, pendingUpdate);
        return { data: null, error: null };
      }
      if (isDelete) {
        f.deletes.push({ table, filters: { ...filters } });
        const keep = (
          f[table as "workout_sessions" | "session_segments"] as Row[]
        ).filter(
          (r) => !Object.entries(filters).every(([k, v]) => r[k] === v),
        );
        f[table as "workout_sessions" | "session_segments"] = keep;
        return { data: null, error: null };
      }
      return { data: rows(), error: null };
    }

    const api = {
      select(_cols?: string) {
        void _cols;
        if (pendingInsert !== null) wantsSelectAfterInsert = true;
        return api;
      },
      eq(col: string, val: unknown) {
        filters[col] = val;
        return api;
      },
      order(_col: string, _opts?: unknown) {
        void _col;
        void _opts;
        return api;
      },
      insert(values: Row | Row[]) {
        pendingInsert = Array.isArray(values) ? values : [values];
        return api;
      },
      update(values: Row) {
        pendingUpdate = values;
        return api;
      },
      delete() {
        isDelete = true;
        return api;
      },
      async single() {
        const r = await exec();
        const d = Array.isArray(r.data) ? (r.data[0] ?? null) : r.data;
        return { data: d, error: r.error ?? (d ? null : { message: "no rows" }) };
      },
      async maybeSingle() {
        const r = await exec();
        return {
          data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
          error: r.error,
        };
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return Promise.resolve(exec()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return {
    from: (t: string) => builder(t),
    /**
     * LA PUERTA `guardar_series_de_pieza_compartida`, doblada. No reimplementa
     * la función —eso lo comprueba la propia base de datos—: registra la llamada
     * para poder afirmar QUÉ se le manda, sobre todo `p_bloques_esperados`, que
     * es la cerradura que impide cambiar 310 bloques creyendo que son 3.
     */
    async rpc(fn: string, args: Row) {
      f.rpcs.push({ fn, args });
      if (f.rpcError) return { data: null, error: { message: f.rpcError } };
      if (f.rpcReturnsNull) return { data: null, error: null };
      const series = (args.p_series as Row[]) ?? [];
      return { data: series.length, error: null };
    },
  };
}

/** Series realmente insertadas en `session_segments`, aplanadas. */
function insertedSegments(): Row[] {
  return fx.inserts
    .filter((i) => i.table === "session_segments")
    .flatMap((i) => i.values);
}

beforeEach(() => {
  fx = emptyFixture();
});

/* -------------------------------------------------------------------------- */
/* savePieceSeries                                                             */
/* -------------------------------------------------------------------------- */

describe("savePieceSeries", () => {
  const tresSeries = [
    { text: "300 Z1", segment_kind: "warmup" as const, volume_meters: 300 },
    { text: "4x100 Z2", segment_kind: "warmup" as const, volume_meters: 400 },
    {
      text: '6x25/5" prog 1-3',
      segment_kind: "warmup" as const,
      volume_meters: 150,
      swim_role: "preset" as const,
    },
  ];

  it("reescribe el conjunto entero con posiciones 1..N", async () => {
    const r = await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_SUYA,
      name: "Mi calentamiento",
      series: tresSeries,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.series_count).toBe(3);

    const inserted = insertedSegments();
    expect(inserted.map((s) => s.position)).toEqual([1, 2, 3]);
    expect(inserted.map((s) => s.custom_description)).toEqual([
      "300 Z1",
      "4x100 Z2",
      '6x25/5" prog 1-3',
    ]);
    expect(inserted.map((s) => s.swim_role)).toEqual([null, null, "preset"]);
    // Y las de antes se han retirado ANTES de escribir (obligado por el
    // UNIQUE (session_id, position)).
    expect(
      fx.deletes.some(
        (d) =>
          d.table === "session_segments" && d.filters.session_id === PIEZA_SUYA,
      ),
    ).toBe(true);
  });

  /* ── La pieza del catálogo COMPARTIDO: por la puerta, no por RLS ────────
   * Hasta el 2026-08-30 esto se rechazaba aquí mismo («duplícala»). Ya no: se
   * delega en `guardar_series_de_pieza_compartida`. Lo que hay que proteger
   * cambia — que la acción NO escriba por su cuenta (ni un DELETE, ni un
   * INSERT, ni un UPDATE fuera de la función) y que le pase la cuenta de
   * bloques, que es la cerradura. */
  it("una pieza compartida se guarda por la puerta, no escribiendo a mano", async () => {
    const r = await savePieceSeries({
      used_by_count: 6,
      session_id: PIEZA_CANONICA,
      name: "Calentamiento retocado",
      notes: "[recompuesto-historico-20260812] suyo",
      series: tresSeries,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.series_count).toBe(3);

    expect(fx.rpcs).toHaveLength(1);
    expect(fx.rpcs[0]!.fn).toBe("guardar_series_de_pieza_compartida");
    expect(fx.rpcs[0]!.args.p_session_id).toBe(PIEZA_CANONICA);
    // LA CERRADURA: el número que vio la pantalla viaja hasta la función.
    expect(fx.rpcs[0]!.args.p_bloques_esperados).toBe(6);
    // La notación se manda BYTE A BYTE, sin normalizar.
    expect((fx.rpcs[0]!.args.p_series as Row[]).map((x) => x.texto)).toEqual([
      "300 Z1",
      "4x100 Z2",
      '6x25/5" prog 1-3',
    ]);

    // Y la acción no ha escrito NADA por su cuenta: todo pasa por la puerta.
    expect(fx.deletes).toHaveLength(0);
    expect(insertedSegments()).toHaveLength(0);
    expect(fx.updates).toHaveLength(0);
    expect(fx.session_segments.filter((s) => s.session_id === PIEZA_CANONICA))
      .toHaveLength(4);
  });

  it("si la puerta se niega, su mensaje llega ENTERO (lleva el dato que él necesita)", async () => {
    fx.rpcError =
      "Esta pieza la usan ahora 310 bloques (la pantalla decía 3): vuelve a abrirla antes de guardar";
    const r = await savePieceSeries({
      used_by_count: 3,
      session_id: PIEZA_CANONICA,
      name: "Calentamiento retocado",
      series: tresSeries,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("310 bloques");
    expect(fx.deletes).toHaveLength(0);
    expect(insertedSegments()).toHaveLength(0);
  });

  it("si la puerta devuelve NULL (no es una pieza de las suyas), se dice y se ofrece duplicar", async () => {
    fx.rpcReturnsNull = true;
    const r = await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_CANONICA,
      name: "Calentamiento retocado",
      series: tresSeries,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/duplíc/i);
    expect(fx.deletes).toHaveLength(0);
    expect(insertedSegments()).toHaveLength(0);
  });

  it("si el INSERT falla, DEVUELVE las series de antes (no deja la pieza vacía)", async () => {
    // Solo falla el PRIMER insert: el segundo (la restauración) sí escribe.
    fx.failNextInserts.session_segments = 1;

    const r = await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_SUYA,
      name: "Mi calentamiento",
      series: tresSeries,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/se han dejado como estaban/i);

    // Lo que importa: la pieza vuelve a tener sus 2 series originales, no 0.
    const despues = fx.session_segments.filter(
      (s) => s.session_id === PIEZA_SUYA,
    );
    expect(despues).toHaveLength(2);
    expect(despues.map((s) => s.custom_description).sort()).toEqual(
      ["300 Z1", '6x25/5" prog 1-3'].sort(),
    );
  });

  it("si además falla la restauración, lo dice como error GRAVE (no como un fallo normal)", async () => {
    fx.failNextInserts.session_segments = 2;
    const r = await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_SUYA,
      name: "Mi calentamiento",
      series: tresSeries,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/error grave/i);
  });

  it("recalcula la duración de la cabecera solo si alguna serie la declara", async () => {
    await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_SUYA,
      name: "Mi calentamiento",
      series: tresSeries, // solo metros, ninguna duración
    });
    const upd = fx.updates.find((u) => u.table === "workout_sessions");
    // Se conserva el estimado previo (900) en vez de machacarlo con 0/null:
    // en natación el volumen va en metros y la duración es NULL.
    expect(upd?.values.total_duration_estimate_s).toBe(900);

    fx = emptyFixture();
    await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_SUYA,
      name: "Mi calentamiento",
      series: [
        { text: "10' suave", segment_kind: "cooldown", duration_seconds: 600 },
        { text: "5' estiramientos", segment_kind: "cooldown", duration_seconds: 300 },
      ],
    });
    expect(
      fx.updates.find((u) => u.table === "workout_sessions")?.values
        .total_duration_estimate_s,
    ).toBe(900);
  });

  it("devuelve el aviso de doctrina sin bloquear el guardado", async () => {
    const r = await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_SUYA,
      name: "Mi calentamiento",
      series: [
        {
          text: "4x50 PROG",
          segment_kind: "warmup",
          swim_role: "preset",
        },
        { text: "300 Z1", segment_kind: "warmup" },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/activación va la última/i);
    // GUARDADO IGUALMENTE: es su decisión.
    expect(insertedSegments()).toHaveLength(2);
  });

  it("rechaza una pieza sin ninguna serie", async () => {
    const r = await savePieceSeries({
      used_by_count: 0,
      session_id: PIEZA_SUYA,
      name: "Mi calentamiento",
      series: [],
    });
    expect(r.ok).toBe(false);
    expect(fx.deletes).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* duplicatePiece                                                              */
/* -------------------------------------------------------------------------- */

describe("duplicatePiece", () => {
  it("copia las 4 series de un calentamiento suyo, en orden, a nombre del coach", async () => {
    const r = await duplicatePiece({ session_id: PIEZA_CANONICA });
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const cabecera = fx.inserts.find((i) => i.table === "workout_sessions")!
      .values[0]!;
    expect(cabecera.owner_user_id).toBe("coach-1");
    expect(cabecera.piece_kind).toBe("warmup");
    expect(String(cabecera.name)).toMatch(/\(copia\)$/);

    const copiadas = insertedSegments();
    expect(copiadas).toHaveLength(4);
    expect(copiadas.map((s) => s.position)).toEqual([1, 2, 3, 4]);
    expect(copiadas.map((s) => s.custom_description)).toEqual([
      "1000 VR",
      '8x50/10" 1 Z1 - 1 25M25Z1',
      "2x 200 AL.",
      "4x50 PROG 1-4",
    ]);
    expect(copiadas.map((s) => s.swim_role)).toEqual([
      "warmup",
      "warmup",
      "warmup",
      "preset",
    ]);
  });

  it("la copia NO se hace pasar por el original", async () => {
    await duplicatePiece({ session_id: PIEZA_CANONICA });
    const cabecera = fx.inserts.find((i) => i.table === "workout_sessions")!
      .values[0]!;
    const notes = String(cabecera.notes);

    // Marcador propio de copia…
    expect(notes).toMatch(/^\[copia-de-aaaaaaaa-\d{8}\]/);
    // …y el marcador del ORIGINAL desaparece: si viajara, la copia se
    // presentaría como el calentamiento original del entrenador.
    expect(notes).not.toContain("[recompuesto-historico");
    // La procedencia del original se cita, no se borra.
    expect(notes).toContain("Procedencia del original:");
    // Él no escribió la copia N veces.
    expect(cabecera.historical_uses).toBe(null);
  });

  it("EL ORIGINAL NO SE TOCA", async () => {
    await duplicatePiece({ session_id: PIEZA_CANONICA });
    expect(fx.deletes).toHaveLength(0);
    expect(
      fx.updates.filter((u) => u.table === "workout_sessions"),
    ).toHaveLength(0);
    expect(
      fx.session_segments.filter((s) => s.session_id === PIEZA_CANONICA),
    ).toHaveLength(4);
  });

  it("si las series no se pueden copiar, retira la cáscara en vez de dejar una pieza vacía", async () => {
    fx.failNextInserts.session_segments = 1;
    const r = await duplicatePiece({ session_id: PIEZA_CANONICA });
    expect(r.ok).toBe(false);
    expect(
      fx.deletes.some((d) => d.table === "workout_sessions"),
    ).toBe(true);
  });
});
