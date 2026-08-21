/**
 * foto-fill-idempotencia.test.ts — H4 del diff de baterías
 * (docs/specs/nucleo-rediseno/diff-baterias.md): «Regenerar» TIENE que dar
 * exactamente la misma rejilla, pase lo que pase con el orden FÍSICO en que la
 * base de datos devuelva los microciclos.
 *
 * EL BUG QUE ESTE FICHERO PINNEA (reproducido desde cero por la batería v2,
 * escenario im-ancla): `fillFotoGridCore` leía `microcycles` SIN ORDER BY y
 * pasaba ese orden crudo a `computeZoneDistribution`, que usa la POSICIÓN de la
 * semana en el array (`weekIndex`) como semilla de sus rotaciones deterministas
 * — entre ellas la del duelo Z1↔Z2 por la plaza aeróbica única
 * (foto-fill.ts, `aLeft === 1` + `rotateScarceBand`): la PARIDAD del índice
 * decide la ganadora. Postgres no garantiza el orden de un scan, y los UPDATE
 * que la propia pasada hace sobre `microcycles` (tipado del paso 3a,
 * `target_tss` del 3c) RECOLOCAN tuplas: verificado en vivo sobre el plan
 * im-ancla de la batería v2 (c51954c8), el SELECT devolvía 6 filas recolocadas
 * AL FRENTE y el resto en orden de inserción. Dos semanas que cambian de
 * paridad entre pasadas intercambian una sesión por disciplina entre Z1 y Z2 —
 * la firma exacta de H4 (una IMPACTO y la REC siguiente, en la frontera del
 * bloque específico).
 *
 * EL ARREGLO: `fillFotoGridCore` ordena `microRows` por `week_start` (desempate
 * `id`) nada más leerlos — `weekIndex` pasa a ser el índice CRONOLÓGICO global,
 * que es lo que la rotación siempre quiso decir («el mismo índice GLOBAL de
 * semana», foto-fill.ts) y lo que `assignCatalogWorkouts` ya hacía por su lado
 * (`weekIndexByMicro`, ordenado por week_start). Para un plan recién creado
 * (inserción cronológica, el caso que hoy va bien) el sort es un no-op: la
 * PRIMERA pasada no cambia — lo vigila el contrato congelado de
 * foto-fill-regression.test.ts (GOLDEN_CORE_ROWS, fixture cronológico).
 *
 * El fixture persiste intención por disciplina y modo de bloque COMO LO HACE EL
 * CAMINO REAL (saveBlockIntents / modos propuestos del paso /objetivos): H4
 * solo aparecía por ese camino, así que los hooks de intención tienen que estar
 * ACTIVOS mientras se verifica la idempotencia.
 */

import { describe, it, expect } from "vitest";

import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import {
  makeFakeSupabase as makeFakeSupabaseCompartido,
  type FakeRow,
  type FakeTables,
} from "./test-helpers/fake-supabase";

/** Reparto de corta (mismo del contrato congelado): abre Z5/Z6. */
const SHORT_TARGETS = [
  { zone_code: "Z1", target_pct: 15 },
  { zone_code: "Z2", target_pct: 50 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 15 },
  { zone_code: "Z5", target_pct: 7 },
  { zone_code: "Z6", target_pct: 3 },
];

const CORE_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"] as const;
const CORE_DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];

/** Orden CRONOLÓGICO de los 7 microciclos (M1 base ×4 + M2 específico ×3). */
const MICRO_IDS = ["mc1", "mc2", "mc3", "mc4", "mc5", "mc6", "mc7"];

/**
 * Plan olímpico de 7 semanas por el CAMINO REAL: modos de bloque persistidos en
 * `mesocycles.coach_block_mode` y la intención por disciplina en
 * `mesocycle_discipline_intent` (lo que la batería v2 deja escrito antes de
 * «Rellenar foto» y la vieja dejaba a cero).
 */
function makeRealPathFixture(): FakeTables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [{ id: "AT1", weekly_hours_target: 10, available_days: [1, 2, 3, 4, 5, 6] }],
    athlete_goal_events: [{ sport: "triathlon", distance: "olympic", periodization_id: "P1" }],
    athlete_discipline_levels: [{ discipline_id: 1 }, { discipline_id: 2 }, { discipline_id: 3 }],
    coach_dial_overrides: [],
    training_phases: [
      { id: 1, code: "base" },
      { id: 2, code: "especifico" },
    ],
    mesocycles: [
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1, coach_block_mode: "base" },
      { id: "M2", periodization_id: "P1", loading_pattern: null, phase_id: 2, coach_block_mode: "calidad" },
    ],
    microcycles: MICRO_IDS.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: i < 4 ? "M1" : "M2",
      week_start: `2026-01-${String(5 + i * 7).padStart(2, "0")}`,
    })),
    microcycle_zone_targets: MICRO_IDS.flatMap((id) =>
      SHORT_TARGETS.map((z) => ({ microcycle_id: id, ...z })),
    ),
    // Intención por disciplina TAL CUAL la persiste saveBlockIntents (una fila
    // por bloque × disciplina; el énfasis mueve la bolsa de calidad).
    mesocycle_discipline_intent: [
      { mesocycle_id: "M1", discipline_code: "natacion", intent_text: "Técnica y frecuencia.", quality_emphasis: 0, quality_band: null },
      { mesocycle_id: "M1", discipline_code: "ciclismo", intent_text: null, quality_emphasis: 0, quality_band: "mid" },
      { mesocycle_id: "M1", discipline_code: "carrera", intent_text: "Volumen cómodo.", quality_emphasis: 0, quality_band: null },
      { mesocycle_id: "M2", discipline_code: "natacion", intent_text: null, quality_emphasis: 0, quality_band: null },
      { mesocycle_id: "M2", discipline_code: "ciclismo", intent_text: null, quality_emphasis: 0, quality_band: "mid" },
      { mesocycle_id: "M2", discipline_code: "carrera", intent_text: "Subir el umbral.", quality_emphasis: 1, quality_band: "high" },
    ],
    disciplines: CORE_DISCIPLINES,
    zones: CORE_DISCIPLINES.filter((d) => d.code !== "gimnasio").flatMap((d) =>
      CORE_ZONES.map((code, zi) => ({ id: d.id * 100 + zi + 1, code, discipline_id: d.id })),
    ),
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    plan_warnings: [],
  };
}

/** Misma superficie que el adaptador del test de regresión (todo menos `gte`). */
function makeFake(tables: FakeTables) {
  const { client, writes } = makeFakeSupabaseCompartido(tables, { withoutMethods: ["gte"] });
  return {
    supabase: client as unknown as SupabaseLike,
    gridWrites: (writes["microcycle_zone_distribution"] ??= []),
  };
}

/** Mismo formato que el canario de determinismo de las baterías, ordenado. */
function snapshot(rows: readonly FakeRow[]): string[] {
  return rows
    .map((r) => `${r.microcycle_id}|${r.zone_id}|${r.discipline_id}|${r.planned_sessions_count}`)
    .sort();
}

/**
 * Emula la RECOLOCACIÓN de tuplas observada en vivo: las filas actualizadas que
 * no cupieron en su página aparecen en OTRA posición del scan siguiente. Aquí,
 * la IMPACTO y la REC de la frontera del bloque específico (mc6, mc7) pasan al
 * frente — el patrón exacto del plan im-ancla real (filas recolocadas primero,
 * el resto en orden de inserción).
 */
function relocateBoundaryRows(tables: FakeTables): void {
  const rows = tables.microcycles ?? [];
  const moved = rows.filter((r) => r.id === "mc6" || r.id === "mc7");
  const rest = rows.filter((r) => r.id !== "mc6" && r.id !== "mc7");
  tables.microcycles = [...moved, ...rest];
}

describe("H4 — «Regenerar» es idempotente aunque la BD recoloque tuplas", () => {
  it("dos pasadas con el orden físico cambiado entre ellas → rejilla IDÉNTICA (sin intercambio Z1↔Z2)", async () => {
    const tables = makeRealPathFixture();
    const { supabase, gridWrites } = makeFake(tables);

    // Pasada 1: orden de inserción (cronológico), como un plan recién creado.
    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    const primera = snapshot(gridWrites);
    expect(primera.length).toBeGreaterThan(0);

    // Entre pasadas: los UPDATE de la pasada 1 recolocaron tuplas (verificado
    // en vivo sobre im-ancla). El siguiente SELECT ya no devuelve orden cronológico.
    relocateBoundaryRows(tables);

    // Pasada 2: mismo plan, mismo estado lógico, otro orden físico.
    const antes = gridWrites.length;
    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    const segunda = snapshot(gridWrites.slice(antes));

    // Invariante D4: regenerar da EXACTAMENTE lo mismo. Antes del arreglo,
    // este diff mostraba a mc6 (IMPACTO) y mc7 (REC) intercambiando una sesión
    // por disciplina entre Z1 y Z2 — la firma de H4.
    expect(segunda).toEqual(primera);
  });

  it("la rejilla es función del PLAN, no del orden del scan: orden revuelto desde el inicio → misma rejilla que el cronológico", async () => {
    const cronologico = makeFake(makeRealPathFixture());
    expect((await fillFotoGridCore(cronologico.supabase, "P1", "overwrite")).ok).toBe(true);

    const tablasRevueltas = makeRealPathFixture();
    relocateBoundaryRows(tablasRevueltas);
    const revuelto = makeFake(tablasRevueltas);
    expect((await fillFotoGridCore(revuelto.supabase, "P1", "overwrite")).ok).toBe(true);

    // Además de idempotencia entre pasadas, esto pinnea que la PRIMERA pasada
    // de un plan cuyo heap ya está revuelto produce la rejilla CANÓNICA (la del
    // orden cronológico) — la que ese mismo plan produjo en su primer rellenado.
    expect(snapshot(revuelto.gridWrites)).toEqual(snapshot(cronologico.gridWrites));
  });
});
