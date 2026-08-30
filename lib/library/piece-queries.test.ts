/**
 * Lectura de la ficha de una pieza.
 *
 * Lo que se fija aquí es lo que la pantalla NO puede corregir si sale mal:
 *  · Las series llegan ORDENADAS por `position`. La ficha las pinta en el orden
 *    en que vienen; si el orden se pierde, el entrenador ve su calentamiento
 *    desordenado y no tiene forma de saberlo.
 *  · `isEditable` sale de la PROPIEDAD, no del tipo de pieza. Es lo que decide
 *    si se pinta un editor o una lista con "Duplicar" — y la política de BD
 *    (`fn_session_owned_by_user`) es la que manda.
 *  · Los totales SUMAN las series. Una pieza de 4 series enseñaba antes el
 *    volumen de UNA.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

let fx: Fixture;

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

import { fetchPieceDetail, asPieceKind, asSegmentKind } from "./piece-queries";

type Row = Record<string, unknown>;
interface Fixture {
  session: Row | null;
  segments: Row[];
  warmupBlocks: Row[];
  cooldownBlocks: Row[];
}

const SESSION_ID = "dace5969-f900-4f2d-8d57-d2bbec9de048";

function baseFixture(over: Partial<Fixture> = {}): Fixture {
  return {
    session: {
      id: SESSION_ID,
      name: "Calentamiento natacion · 2000 m en 4 series · 1000 VR",
      kind: "template",
      piece_kind: "warmup",
      notes:
        "[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 4 series, 2000 m, la última de activación.",
      owner_user_id: null,
      total_duration_estimate_s: null,
      historical_uses: 2,
      size_band: null,
      level_min: null,
      level_max: null,
      disciplines: { code: "natacion", name: "Natación" },
    },
    // A PROPÓSITO desordenadas: PostgREST podría devolverlas en cualquier
    // orden si el `.order()` se cayera del select.
    segments: [
      seg(4, "8x50 /1 50tec - 50 Prog", 400, "preset"),
      seg(1, "1000 VR", 1000, "warmup"),
      seg(3, "3x100 pull", 300, "warmup"),
      seg(2, "3x100 ps 1000 (200N-300Est)", 300, "warmup"),
    ],
    warmupBlocks: [{ id: 260 }, { id: 261 }],
    cooldownBlocks: [],
    ...over,
  };
}

function seg(
  position: number,
  text: string,
  meters: number,
  role: string | null,
  workout: Row | null = null,
): Row {
  return {
    id: `seg-${position}`,
    position,
    segment_kind: "warmup",
    custom_description: text,
    duration_seconds: null,
    volume_meters: meters,
    notes: null,
    swim_role: role,
    workout_id: workout ? 42 : null,
    workouts: workout,
  };
}

function makeSupabase(f: Fixture) {
  function builder(table: string) {
    const filters: Row = {};
    const api = {
      select: () => api,
      eq(col: string, val: unknown) {
        filters[col] = val;
        return api;
      },
      order: () => api,
      // `.range()` es lo que usa la lectura real para acotar los chips de
      // bloque; el `count` exacto viaja aparte (ver `piece-queries.ts`), así que
      // el doble tiene que devolver los dos.
      range: () => api,
      async maybeSingle() {
        if (table === "workout_sessions") {
          return { data: f.session, error: null };
        }
        return { data: null, error: null };
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        let data: unknown = [];
        if (table === "session_segments") data = f.segments;
        let count: number | null = null;
        if (table === "workout_blocks") {
          data =
            "default_warmup_session_id" in filters
              ? f.warmupBlocks
              : f.cooldownBlocks;
          count = (data as Row[]).length;
        }
        return Promise.resolve({ data, error: null, count }).then(
          onFulfilled,
          onRejected,
        );
      },
    };
    return api;
  }
  return { from: (t: string) => builder(t) };
}

beforeEach(() => {
  fx = baseFixture();
});

describe("fetchPieceDetail", () => {
  it("devuelve las 4 series ORDENADAS por position, vengan como vengan", async () => {
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p).not.toBeNull();
    expect(p!.series.map((s) => s.position)).toEqual([1, 2, 3, 4]);
    expect(p!.series.map((s) => s.text)).toEqual([
      "1000 VR",
      "3x100 ps 1000 (200N-300Est)",
      "3x100 pull",
      "8x50 /1 50tec - 50 Prog",
    ]);
  });

  it("SUMA los metros de las series (2.000 m), no se queda con una", async () => {
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.totalVolumeMeters).toBe(2000);
    // Ninguna serie declara duración: no se inventa un 0.
    expect(p!.totalDurationSeconds).toBe(null);
  });

  // Hasta el 2026-08-30 esta prueba afirmaba lo contrario («es de solo lectura,
  // aunque el que mira sea el coach») y era verdad: RLS no dejaba escribir una
  // pieza sin dueño. La decisión suya de ese día abrió la puerta
  // `guardar_series_de_pieza_compartida`, así que lo que hay que comprobar es
  // que la ficha ofrece el formulario EXACTAMENTE donde esa puerta va a abrir.
  it("una pieza compartida SÍ la edita el entrenador (por la puerta, no por RLS)", async () => {
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.isCanonical).toBe(true);
    expect(p!.isOwn).toBe(false);
    expect(p!.isEditable).toBe(true);
  });

  it("la misma pieza compartida NO la edita quien no es entrenador", async () => {
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", false);
    expect(p!.isCanonical).toBe(true);
    expect(p!.isEditable).toBe(false);
  });

  // La puerta solo acepta cuatro `piece_kind`. Si la pantalla ofreciera el
  // formulario para los otros tres, la función devolvería NULL y el coach vería
  // un error donde debería haber visto «esta no se edita desde aquí».
  it.each(["main_block", "transition", "full_session"])(
    "una pieza compartida de tipo %s sigue siendo de solo lectura",
    async (kind) => {
      fx.session!.piece_kind = kind;
      const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
      expect(p!.isCanonical).toBe(true);
      expect(p!.isEditable).toBe(false);
    },
  );

  it("una pieza SUYA sí es editable", async () => {
    fx.session!.owner_user_id = "coach-1";
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.isCanonical).toBe(false);
    expect(p!.isEditable).toBe(true);
  });

  it("la pieza de OTRO coach no es editable ni canónica", async () => {
    fx.session!.owner_user_id = "otro-coach";
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.isCanonical).toBe(false);
    expect(p!.isEditable).toBe(false);
  });

  it("lee la procedencia de la nota (no hay columna que leer)", async () => {
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.provenance.kind).toBe("historico");
    expect(p!.provenance.synthesized).toBe(false);
  });

  it("conserva el rol por serie: la activación es la última", async () => {
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.series.map((s) => s.swimRole)).toEqual([
      "warmup",
      "warmup",
      "warmup",
      "preset",
    ]);
  });

  it("un swim_role fuera del vocabulario se descarta en vez de colarse", async () => {
    fx.segments = [seg(1, "300 Z1", 300, "activacion")];
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.series[0]!.swimRole).toBe(null);
  });

  it("marca las series que apuntan a un entreno del catálogo", async () => {
    fx.segments = [
      seg(1, null as unknown as string, 0, "warmup"),
      seg(2, "texto libre", 300, "main", {
        id: 42,
        description: "4x400 Z4",
      }),
    ];
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.series[1]!.workout).toEqual({ id: 42, description: "4x400 Z4" });
    expect(p!.series[0]!.workout).toBe(null);
  });

  it("dice qué bloques la usan — reordenar o quitar series les afecta", async () => {
    fx.cooldownBlocks = [{ id: 999 }];
    const p = await fetchPieceDetail(SESSION_ID, "coach-1", true);
    expect(p!.usedByBlocks).toEqual([
      { id: 260, role: "warmup" },
      { id: 261, role: "warmup" },
      { id: 999, role: "cooldown" },
    ]);
  });

  it("null cuando la pieza no existe o RLS no la deja ver", async () => {
    fx.session = null;
    expect(await fetchPieceDetail(SESSION_ID, "coach-1", true)).toBeNull();
  });
});

describe("vocabulario de piece_kind / segment_kind", () => {
  it("acepta los 7 valores del CHECK de piece_kind y rechaza el resto", () => {
    for (const k of [
      "warmup",
      "preparation",
      "activation",
      "main_block",
      "cooldown",
      "transition",
      "full_session",
    ]) {
      expect(asPieceKind(k), k).toBe(k);
    }
    expect(asPieceKind("calentamiento")).toBe(null);
    expect(asPieceKind(null)).toBe(null);
  });

  it("acepta los 5 valores del CHECK de segment_kind", () => {
    for (const k of ["warmup", "main", "cooldown", "transition", "free"]) {
      expect(asSegmentKind(k), k).toBe(k);
    }
    expect(asSegmentKind("preparation")).toBe(null);
  });
});
