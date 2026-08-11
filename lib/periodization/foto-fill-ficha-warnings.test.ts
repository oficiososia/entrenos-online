/**
 * foto-fill-ficha-warnings.test.ts — CABLEADO de los avisos de la FICHA
 * DEPORTIVA (lesiones + material) al canal `plan_warnings`.
 *
 * POR QUÉ EXISTE, igual que su hermano `foto-fill-warnings.test.ts`: que
 * `computeRestrictionWarnings` esté perfecto (injuries.test.ts) no demuestra
 * NADA sobre si el motor la llama. Aquí se ejercita el camino completo —
 * `athlete_injuries` + `athletes.equipment_profile` → `fillFotoGridCore` →
 * fila persistida en `plan_warnings`.
 *
 * Lo que este test FIJA (F1 PARCIAL — ver ENGINE_ENFORCED_RESTRICTION_KINDS
 * en injuries.ts):
 *   1. Una lesión con `tope_zona` (un kind YA enchufado: assignCatalogWorkouts
 *      recorta la elección de contenido) produce `restriccion_lesion`, NO
 *      `restriccion_solo_aviso` — el motor SÍ la impone y decir lo contrario
 *      sería mentir.
 *   1b. Una lesión con `tope_bloque` (un kind TODAVÍA no enchufado) sigue
 *      produciendo `restriccion_solo_aviso` aunque `enforced=true` viaje
 *      globalmente — la honestidad es POR KIND, no solo por plan.
 *   2. Los conflictos de ficha (pool_days ∩ available_days = ∅) SÍ salen ya:
 *      no dependen de que el motor imponga nada.
 *   3. Sin lesiones ni material, la ficha no añade ruido.
 *   4. Si la tabla no está desplegada, la generación sigue como siempre.
 *   5. Si la LECTURA de la ficha FALLA de verdad (57014, no "no desplegada"),
 *      el motor lo dice explícitamente (`restriccion_ficha_no_disponible`) en
 *      vez de tragárselo como "sin restricciones" — audit/errores-tragados-
 *      como-vacio (engram, proyecto entrenos-online): loadEngineConstraints
 *      (lib/athletes/injuries-queries.ts) devuelve `status: 'unknown'` para
 *      este caso, nunca `'ok'` con datos vacíos.
 *
 * Solo interesa el paso 1c (avisos): el fixture no trae objetivos de zona a
 * propósito, así que `fillFotoGridCore` devuelve `ok:false` DESPUÉS de haber
 * escrito los avisos. Se asierta sobre las filas persistidas. La APLICACIÓN
 * real de sin_disciplina/tope_zona al calendario (Capa 3) se fija en
 * `assign-catalog-workouts.test.ts`, no aquí — este fichero solo fija el
 * CABLEADO de los avisos.
 */

import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { RESTRICTION_WARNING_CODES } from "@/lib/athletes/injuries";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

/** Tablas que deben responder como "todavía no existe" (pre-deploy). */
type MissingTables = ReadonlySet<string>;

/** Tablas que deben responder con un error ARBITRARIO (no 42P01) — modela un
 * fallo REAL de lectura (57014, conexión…) distinto de "no desplegada". */
type CustomErrors = Readonly<Record<string, { code: string; message: string }>>;

function makeFakeSupabase(
  tables: Tables,
  missing: MissingTables = new Set(),
  customErrors: CustomErrors = {},
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const filters: Array<(r: Row) => boolean> = [];
    let action: "select" | "delete" | "write" = "select";
    let payload: Row[] = [];

    const run = (): { data: Row[] | null; error: unknown } => {
      if (missing.has(table)) {
        return {
          data: null,
          error: { code: "42P01", message: `relation "${table}" does not exist` },
        };
      }
      if (customErrors[table]) {
        return { data: null, error: customErrors[table] };
      }
      const src = tables[table] ?? (tables[table] = []);
      const matched = src.filter((r) => filters.every((f) => f(r)));
      if (action === "delete") {
        tables[table] = src.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (action === "write") {
        tables[table] = [...src, ...payload];
        return { data: null, error: null };
      }
      return { data: matched, error: null };
    };

    const asRows = (p: unknown): Row[] => (Array.isArray(p) ? (p as Row[]) : [p as Row]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      is: (col: string, val: unknown) => {
        filters.push((r) => (r[col] ?? null) === val);
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      insert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      upsert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(onOk, onErr),
    };
    return chain;
  };
  return { from, rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseLike;
}

const DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];

interface FixtureOpts {
  injuries?: Row[];
  equipment?: unknown;
  availableDays?: number[];
}

function makeTables(opts: FixtureOpts): Tables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [
      {
        id: "AT1",
        weekly_hours_target: 12,
        available_days: opts.availableDays ?? [1, 2, 3, 4, 5, 6],
        current_ctl: 55,
        performance_limiter_swim: null,
        performance_limiter_bike: null,
        performance_limiter_run: null,
        equipment_profile: opts.equipment ?? null,
      },
    ],
    athlete_goal_events: [{ sport: "triathlon", distance: "70.3", periodization_id: "P1" }],
    athlete_discipline_levels: [
      { athlete_id: "AT1", discipline_id: 1, level_id: 5 },
      { athlete_id: "AT1", discipline_id: 2, level_id: 5 },
      { athlete_id: "AT1", discipline_id: 3, level_id: 5 },
    ],
    athlete_levels: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, n: i + 1 })),
    athlete_injuries: opts.injuries ?? [],
    disciplines: DISCIPLINES,
    coach_dial_overrides: [],
    training_phases: [{ id: 1, code: "base" }],
    mesocycles: [
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1, coach_limiter_discipline: null },
    ],
    microcycles: [
      { id: "mc1", microcycle_type: null, mesocycle_id: "M1", week_start: "2026-01-05" },
      { id: "mc2", microcycle_type: null, mesocycle_id: "M1", week_start: "2026-01-12" },
    ],
    microcycle_zone_targets: [],
    plan_warnings: [],
  };
}

function injuryRow(over: Row = {}): Row {
  return {
    id: "inj-1",
    athlete_id: "AT1",
    body_zone: "rodilla",
    side: null,
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    restrictions: [],
    started_on: "2026-01-01",
    resolved_on: null,
    source: "coach",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

async function persistedWarnings(
  opts: FixtureOpts,
  missing?: MissingTables,
  customErrors?: CustomErrors,
): Promise<Array<{ code: string; message: string }>> {
  const tables = makeTables(opts);
  await fillFotoGridCore(makeFakeSupabase(tables, missing, customErrors), "P1", "overwrite");
  return (tables.plan_warnings ?? []).map((w) => ({
    code: String(w.code),
    message: String(w.message),
  }));
}

describe("fillFotoGridCore → avisos de la ficha deportiva (F1 parcial)", () => {
  it("sin lesiones ni material, la ficha NO añade ruido", async () => {
    const codes = (await persistedWarnings({})).map((w) => w.code);
    expect(codes.filter((c) => c.startsWith("restriccion_"))).toEqual([]);
  });

  it("lesión activa con tope_zona (F1 YA lo impone) → restriccion_lesion, NUNCA solo_aviso", async () => {
    const warnings = await persistedWarnings({
      injuries: [
        injuryRow({
          title: "Tendinopatía rotuliana",
          restrictions: ["tope_zona:carrera:Z2"],
        }),
      ],
    });
    const codes = warnings.map((w) => w.code);
    expect(codes).toContain(RESTRICTION_WARNING_CODES.lesion);
    expect(codes).not.toContain(RESTRICTION_WARNING_CODES.soloAviso);

    const aviso = warnings.find((w) => w.code === RESTRICTION_WARNING_CODES.lesion)!;
    expect(aviso.message).toContain("Carrera: nada por encima de Z2");
    expect(aviso.message).toContain("Tendinopatía rotuliana");
  });

  it("lesión activa con tope_bloque (F1 todavía NO lo impone) → sigue en solo_aviso aunque enforced=true", async () => {
    const warnings = await persistedWarnings({
      injuries: [
        injuryRow({
          title: "Fascitis plantar",
          restrictions: ["tope_bloque:carrera:8"],
        }),
      ],
    });
    const codes = warnings.map((w) => w.code);
    // La honestidad es POR KIND, no solo por plan: tope_bloque no está en
    // ENGINE_ENFORCED_RESTRICTION_KINDS todavía (ningún código filtra
    // candidatos por workouts.longest_bout), así que sigue siendo aviso.
    expect(codes).toContain(RESTRICTION_WARNING_CODES.soloAviso);
    expect(codes).not.toContain(RESTRICTION_WARNING_CODES.lesion);

    const aviso = warnings.find((w) => w.code === RESTRICTION_WARNING_CODES.soloAviso)!;
    expect(aviso.message).toContain("Fascitis plantar");
  });

  it("lesión HISTÓRICA no genera ningún aviso (no afecta al plan)", async () => {
    const codes = (
      await persistedWarnings({
        injuries: [
          injuryRow({
            status: "historica",
            resolved_on: "2026-02-01",
            restrictions: ["sin:carrera"],
          }),
        ],
      })
    ).map((w) => w.code);
    expect(codes.filter((c) => c.startsWith("restriccion_"))).toEqual([]);
  });

  it("CONFLICTO de ficha (piscina fuera de los días entrenables) sí se avisa ya en F0", async () => {
    const warnings = await persistedWarnings({
      equipment: { pool_days: [7] },
      availableDays: [1, 2, 3, 4, 5],
    });
    const conflicto = warnings.find((w) => w.code === RESTRICTION_WARNING_CODES.conflicto);
    expect(conflicto).toBeDefined();
    expect(conflicto!.message).toContain("domingo");
  });

  it("los avisos de la ficha conviven con los del motor sin pisarlos", async () => {
    const codes = (
      await persistedWarnings({ injuries: [injuryRow({ restrictions: ["sin_cuestas"] })] })
    ).map((w) => w.code);
    // Un aviso clásico del motor sigue saliendo…
    expect(codes).toContain("sin_evento");
    // …y el de la ficha se añade.
    expect(codes).toContain(RESTRICTION_WARNING_CODES.soloAviso);
    // Sin duplicar códigos (plan_warnings tiene UNIQUE por (plan, code)).
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("FAIL-SOFT: si athlete_injuries no está desplegada, la generación sigue igual", async () => {
    const codes = (await persistedWarnings({}, new Set(["athlete_injuries"]))).map(
      (w) => w.code,
    );
    expect(codes).toContain("sin_evento");
    expect(codes.filter((c) => c.startsWith("restriccion_"))).toEqual([]);
  });

  it("FALLO REAL (57014, no 'no desplegada') leyendo lesiones → aviso EXPLÍCITO, nunca silencio ni 'sin restricciones'", async () => {
    const warnings = await persistedWarnings({}, undefined, {
      athlete_injuries: { code: "57014", message: "canceling statement due to statement timeout" },
    });
    const codes = warnings.map((w) => w.code);
    // El resto de avisos del motor (no relacionados con la ficha) sigue saliendo.
    expect(codes).toContain("sin_evento");
    // Y la ficha, en vez de callarse, avisa que NO pudo leerse.
    expect(codes).toContain("restriccion_ficha_no_disponible");
    const aviso = warnings.find((w) => w.code === "restriccion_ficha_no_disponible")!;
    expect(aviso.message).not.toMatch(/sin restricciones|no tiene lesiones/i);
    // NUNCA sale disfrazado de "solo aviso normal" (que sí sale cuando la
    // lectura fue correcta pero el motor F0 no impone) ni de un conflicto —
    // son canales distintos con causas distintas.
    expect(codes).not.toContain("restriccion_conflicto");
  });
});
