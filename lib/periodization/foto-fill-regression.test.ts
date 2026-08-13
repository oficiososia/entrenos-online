/**
 * foto-fill-regression.test.ts — CONTRATO CONGELADO del reparto de la foto.
 *
 * POR QUÉ EXISTE (docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md
 * §6, Fase 2c): antes de que la intención por disciplina
 * (`mesocycle_discipline_intent`) pudiera mover el reparto, hacía falta demostrar
 * que un plan **SIN intención declarada** produce EXACTAMENTE las mismas celdas
 * que producía el motor antes del cableado. La spec lo exige literalmente:
 * "Test de regresión OBLIGATORIO antes de tocar nada … Sin ese test verde, esto
 * no entra."
 *
 * CÓMO SE USA: los valores de `GOLDEN` se generaron ejecutando este mismo fichero
 * contra el motor ANTERIOR al cableado (commit base 89d71bf). Son literales, no
 * derivados: si el motor cambia el reparto de un plan sin intención, este test
 * falla. **No los regeneres para "arreglar" un fallo** — un fallo aquí significa
 * que algo movió el reparto de planes que no pidieron nada, que es justo lo que
 * P1 (zona fija), P6 (descanso), P8 (la descarga conserva calidad) y P13
 * (aeróbico por coordenada) prohíben.
 *
 * DOS NIVELES, porque el cableado toca dos sitios:
 *   1. `computeZoneDistribution` (motor puro, foto-fill.ts) — matriz de
 *      escenarios: 4 fases, 5 tipos de semana (CARGA/IMPACTO/REC/AJUSTE/RECU),
 *      1 y 3 disciplinas, corta y larga, agenda holgada y apretada (esta última
 *      activa la ROTACIÓN determinista del suelo protegido por `weekIndex`
 *      GLOBAL, que es lo que la spec §2.2 protege al descartar trocear las
 *      semanas por mesociclo).
 *   2. `fillFotoGridCore` (foto-fill-core.ts, paso 5b) — el ÚNICO sitio del repo
 *      que no pasaba los hooks. Con la tabla de intención vacía, y con la tabla
 *      AUSENTE (42P01, migración sin aplicar), las filas escritas en
 *      `microcycle_zone_distribution` deben ser las mismas.
 */

import { describe, it, expect } from "vitest";

import {
  computeZoneDistribution,
  type FotoFillCell,
  type FotoFillOptions,
  type FotoFillWeekInput,
} from "./foto-fill";
import { fillFotoGridCore, type SupabaseLike } from "./foto-fill-core";
import { isEngineSeededAssignment } from "./assign-catalog-workouts";

// ---------------------------------------------------------------------------
// Matriz de escenarios (sin intención declarada: NADIE pasa los hooks)
// ---------------------------------------------------------------------------

/** Reparto típico de larga distancia (IM/70.3): la calidad vive en Z3-Z4. */
const LONG_TARGETS = [
  { zone_code: "Z1", target_pct: 20 },
  { zone_code: "Z2", target_pct: 55 },
  { zone_code: "Z3", target_pct: 12 },
  { zone_code: "Z4", target_pct: 10 },
  { zone_code: "Z5", target_pct: 3 },
];

/** Reparto típico de corta (sprint/olímpico): abre Z5/Z6 (suelo de VO2). */
const SHORT_TARGETS = [
  { zone_code: "Z1", target_pct: 15 },
  { zone_code: "Z2", target_pct: 50 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 15 },
  { zone_code: "Z5", target_pct: 7 },
  { zone_code: "Z6", target_pct: 3 },
];

const TRI = ["natacion", "ciclismo", "carrera"] as const;

interface RegressionScenario {
  name: string;
  weeks: FotoFillWeekInput[];
  options: FotoFillOptions;
}

/**
 * Los escenarios cubren, entre todos: fases base/build/peak/taper/transition +
 * ninguna; tipos CARGA/IMPACTO/REC/AJUSTE/RECU + null; 3 disciplinas y 1;
 * distancia corta y larga; sesiones del coach (`planned_sessions_by_discipline`)
 * y baseline; limitador declarado y sin declarar; agenda de 4, 5, 6 y 7 días.
 */
const SCENARIOS: RegressionScenario[] = [
  {
    // Larga distancia, agenda holgada: el cap de duras NO muerde y todas las
    // disciplinas conservan su suelo → camino "capacidad holgada" de floorProtected.
    name: "IM larga · 3 disciplinas · base+build · 6 días",
    weeks: [
      { microcycle_id: "A1", microcycle_type: "CARGA", phase: "base", zone_targets: LONG_TARGETS },
      { microcycle_id: "A2", microcycle_type: "CARGA", phase: "base", zone_targets: LONG_TARGETS },
      { microcycle_id: "A3", microcycle_type: "IMPACTO", phase: "base", zone_targets: LONG_TARGETS },
      { microcycle_id: "A4", microcycle_type: "REC", phase: "base", zone_targets: LONG_TARGETS },
      {
        microcycle_id: "A5",
        microcycle_type: "CARGA",
        phase: "build",
        zone_targets: LONG_TARGETS,
        planned_sessions_by_discipline: { natacion: 3, ciclismo: 4, carrera: 4 },
      },
      {
        microcycle_id: "A6",
        microcycle_type: "IMPACTO",
        phase: "build",
        zone_targets: LONG_TARGETS,
        planned_sessions_by_discipline: { natacion: 3, ciclismo: 5, carrera: 4 },
      },
      { microcycle_id: "A7", microcycle_type: "REC", phase: "build", zone_targets: LONG_TARGETS },
    ],
    options: {
      disciplines: [...TRI],
      availableDaysCount: 6,
      longDayReservations: 2,
      distanceBand: "long",
    },
  },
  {
    // Corta + agenda APRETADA (4 días → hardCap 2 < 3 disciplinas): activa la
    // priorización del suelo y su ROTACIÓN por weekIndex GLOBAL. Es el escenario
    // que rompería si alguien trocease las semanas por mesociclo (spec §2.2).
    name: "Sprint corta · 3 disciplinas · build+peak · 4 días (rotación del suelo)",
    weeks: [
      { microcycle_id: "B1", microcycle_type: "CARGA", phase: "build", zone_targets: SHORT_TARGETS },
      { microcycle_id: "B2", microcycle_type: "CARGA", phase: "build", zone_targets: SHORT_TARGETS },
      { microcycle_id: "B3", microcycle_type: "REC", phase: "build", zone_targets: SHORT_TARGETS },
      { microcycle_id: "B4", microcycle_type: "IMPACTO", phase: "peak", zone_targets: SHORT_TARGETS },
      { microcycle_id: "B5", microcycle_type: "CARGA", phase: "peak", zone_targets: SHORT_TARGETS },
      { microcycle_id: "B6", microcycle_type: "REC", phase: "peak", zone_targets: SHORT_TARGETS },
    ],
    options: {
      disciplines: [...TRI],
      availableDaysCount: 4,
      longDayReservations: 2,
      distanceBand: "short",
    },
  },
  {
    // Afinamiento + descarga TOTAL + transición, con limitador declarado.
    name: "Taper · AJUSTE+RECU+transición · limitador carrera · 5 días",
    weeks: [
      { microcycle_id: "C1", microcycle_type: "AJUSTE", phase: "taper", zone_targets: SHORT_TARGETS },
      { microcycle_id: "C2", microcycle_type: "AJUSTE", phase: "taper", zone_targets: SHORT_TARGETS },
      { microcycle_id: "C3", microcycle_type: "RECU", phase: "taper", zone_targets: SHORT_TARGETS },
      { microcycle_id: "C4", microcycle_type: "CARGA", phase: "transition", zone_targets: SHORT_TARGETS },
    ],
    options: {
      disciplines: [...TRI],
      availableDaysCount: 5,
      longDayReservations: 2,
      distanceBand: "short",
      limiterDiscipline: "carrera",
    },
  },
  {
    // Una sola disciplina (sport = bike): longDayReservations 1, sin cruce.
    name: "Solo ciclismo · base→taper · larga",
    weeks: [
      { microcycle_id: "D1", microcycle_type: "CARGA", phase: "base", zone_targets: LONG_TARGETS },
      { microcycle_id: "D2", microcycle_type: "IMPACTO", phase: "build", zone_targets: LONG_TARGETS },
      { microcycle_id: "D3", microcycle_type: "CARGA", phase: "peak", zone_targets: LONG_TARGETS },
      { microcycle_id: "D4", microcycle_type: "AJUSTE", phase: "taper", zone_targets: LONG_TARGETS },
    ],
    options: {
      disciplines: ["ciclismo"],
      availableDaysCount: 5,
      longDayReservations: 1,
      distanceBand: "long",
    },
  },
  {
    // Defaults puros: sin fase, sin tipo, sin banda de distancia, 7 días.
    name: "Sin fase ni tipo ni banda · 3 disciplinas · 7 días",
    weeks: [
      { microcycle_id: "E1", microcycle_type: null, zone_targets: LONG_TARGETS },
      {
        microcycle_id: "E2",
        microcycle_type: null,
        zone_targets: SHORT_TARGETS,
        planned_sessions_by_discipline: { natacion: 6, ciclismo: 6, carrera: 6 },
      },
    ],
    options: { disciplines: [...TRI] },
  },
];

/** Celda → literal comparable y legible en el diff. */
function serialize(cells: FotoFillCell[]): string[] {
  return cells.map(
    (c) => `${c.microcycle_id}|${c.discipline_code}|${c.zone_code}=${c.sessions}`,
  );
}

/**
 * Salida CONGELADA del motor sin intención declarada (generada contra 89d71bf).
 * El orden también es contrato: es determinista (semana → disciplina → zona).
 *
 * ACTUALIZADO (bugfix/taper-sin-intensidad, 2026-08-10): `allocateSessionsByZone`
 * repartía la(s) plaza(s) de sesión escasa(s) por PESO PURO — fuera de
 * `HARD_FLOOR_PHASES` (base/taper) en calidad, y siempre en el eje aeróbico
 * Z1↔Z2 — así que la MISMA zona ganaba TODAS las semanas de un bloque y las
 * demás se quedaban a cero de forma permanente (no por doctrina: por orden de
 * lista). Confirmado con datos reales de dos planes del coach (auditoría
 * plan-olimpico-revision): taper olímpico con Z1 (21,3% objetivo, el mayor
 * entre las que se quedaban a cero) siempre a 0; taper Ironman con Z4 (19,4%)
 * siempre a 0. `rotateScarceBand` (foto-fill.ts) hace que, entre las zonas que
 * de verdad compiten (peso ≥ mitad de la líder), la plaza escasa ROTE por
 * semana en vez de ir siempre a la misma — ver su docstring para el porqué y
 * los 3 casos reales reproducidos en foto-fill.test.ts. Los cambios de abajo
 * son TODOS de este tipo: una zona que antes quedaba en 0 en semanas 2ª/4ª/…
 * de un bloque de ≥2 semanas ahora se turna la plaza con la que antes se lo
 * llevaba todo. Ninguna celda de build/peak (fuera del eje Z1↔Z2) se movió.
 */
/**
 * ── RE-BASE DELIBERADO, Fase 3 (2026-08-13) ────────────────────────────────
 * docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md, paso 1 y 2.
 *
 * Esta bateria se puso en rojo A PROPOSITO, y ese era el objetivo declarado:
 * congelaba un comportamiento que la spec demuestra INCORRECTO. El reparto de
 * zona que declara la metodologia (o el entrenador para un bloque) no llegaba a
 * las sesiones: entraba a la bolsa de calidad como un BOOLEANO y a la bolsa
 * aerobica no entraba en absoluto (la sustituia una constante). Medido sobre las
 * 9 metodologias sembradas: las 9 daban Z1=35 y Z2=44 sesiones identicas, y 5 de
 * las 9 producian el plan entero byte-identico.
 *
 * Lo que este fichero sigue protegiendo NO cambia: que un plan SIN intencion
 * declarada produzca un reparto DETERMINISTA y estable, y que la rotacion del
 * suelo protegido dependa del `weekIndex` GLOBAL (spec Fase 2c §2.2). Lo que
 * cambia es la linea base contra la que se compara, porque el motor de debajo ya
 * no ignora el % declarado.
 *
 * REGLA QUE SIGUE EN PIE: no regeneres estos valores para "arreglar" un fallo.
 * Un fallo aqui sigue significando que algo movio el reparto de planes que no
 * pidieron nada. Regenerarlos solo es legitimo con un cambio de motor descrito y
 * aprobado, como este.
 */
const GOLDEN: Record<string, string[]> = {
  "IM larga · 3 disciplinas · base+build · 6 días": [
    "A1|natacion|Z1=1", "A1|natacion|Z3=1", "A1|natacion|Z4=1",
    "A1|ciclismo|Z1=1", "A1|ciclismo|Z2=1", "A1|ciclismo|Z3=1",
    "A1|carrera|Z1=1", "A1|carrera|Z2=2", "A1|carrera|Z3=1",
    "A2|natacion|Z2=1", "A2|natacion|Z3=1", "A2|natacion|Z4=1",
    "A2|ciclismo|Z1=1", "A2|ciclismo|Z2=1", "A2|ciclismo|Z4=1",
    "A2|carrera|Z1=1", "A2|carrera|Z2=2", "A2|carrera|Z4=1",
    "A3|natacion|Z1=1", "A3|natacion|Z3=1", "A3|natacion|Z4=1",
    "A3|ciclismo|Z1=1", "A3|ciclismo|Z3=1", "A3|ciclismo|Z4=1",
    "A3|carrera|Z1=1", "A3|carrera|Z2=1", "A3|carrera|Z3=1", "A3|carrera|Z4=1",
    "A4|natacion|Z2=1", "A4|natacion|Z4=1",
    "A4|ciclismo|Z2=1", "A4|ciclismo|Z4=1",
    "A4|carrera|Z2=1", "A4|carrera|Z3=1", "A4|carrera|Z4=1",
    "A5|natacion|Z1=1", "A5|natacion|Z2=1", "A5|natacion|Z4=1",
    "A5|ciclismo|Z1=1", "A5|ciclismo|Z2=1", "A5|ciclismo|Z3=1", "A5|ciclismo|Z4=1",
    "A5|carrera|Z1=1", "A5|carrera|Z2=2", "A5|carrera|Z4=1",
    "A6|natacion|Z2=1", "A6|natacion|Z3=1", "A6|natacion|Z4=1",
    "A6|ciclismo|Z1=1", "A6|ciclismo|Z2=1", "A6|ciclismo|Z3=1", "A6|ciclismo|Z4=2",
    "A6|carrera|Z1=1", "A6|carrera|Z2=1", "A6|carrera|Z3=1", "A6|carrera|Z4=1",
    "A7|natacion|Z1=1", "A7|natacion|Z4=1",
    "A7|ciclismo|Z1=1", "A7|ciclismo|Z4=1",
    "A7|carrera|Z1=1", "A7|carrera|Z2=1", "A7|carrera|Z4=1",
  ],
  "Sprint corta · 3 disciplinas · build+peak · 4 días (rotación del suelo)": [
    "B1|natacion|Z1=1", "B1|natacion|Z5=1", "B1|natacion|Z3=1",
    "B1|ciclismo|Z1=1", "B1|ciclismo|Z3=2",
    "B1|carrera|Z1=1", "B1|carrera|Z2=1", "B1|carrera|Z4=1", "B1|carrera|Z3=1",
    "B2|natacion|Z2=1", "B2|natacion|Z5=1", "B2|natacion|Z3=1",
    "B2|ciclismo|Z2=1", "B2|ciclismo|Z3=2",
    "B2|carrera|Z1=1", "B2|carrera|Z2=1", "B2|carrera|Z4=1", "B2|carrera|Z3=1",
    "B3|natacion|Z1=1", "B3|natacion|Z3=1",
    "B3|ciclismo|Z1=1", "B3|ciclismo|Z4=1",
    "B3|carrera|Z1=1", "B3|carrera|Z4=1", "B3|carrera|Z3=1",
    "B4|natacion|Z2=1", "B4|natacion|Z5=1", "B4|natacion|Z3=1",
    "B4|ciclismo|Z2=1", "B4|ciclismo|Z3=2",
    "B4|carrera|Z1=1", "B4|carrera|Z2=1", "B4|carrera|Z4=1", "B4|carrera|Z3=1",
    "B5|natacion|Z1=1", "B5|natacion|Z5=1", "B5|natacion|Z3=1",
    "B5|ciclismo|Z1=1", "B5|ciclismo|Z3=2",
    "B5|carrera|Z1=1", "B5|carrera|Z2=1", "B5|carrera|Z4=1", "B5|carrera|Z3=1",
    "B6|natacion|Z2=1", "B6|natacion|Z3=1",
    "B6|ciclismo|Z2=1", "B6|ciclismo|Z4=1",
    "B6|carrera|Z2=1", "B6|carrera|Z4=1", "B6|carrera|Z3=1",
  ],
  "Taper · AJUSTE+RECU+transición · limitador carrera · 5 días": [
    "C1|natacion|Z1=1", "C1|natacion|Z4=1",
    "C1|ciclismo|Z1=1", "C1|ciclismo|Z4=1",
    "C1|carrera|Z1=1", "C1|carrera|Z2=1", "C1|carrera|Z4=1",
    "C2|natacion|Z2=1", "C2|natacion|Z3=1",
    "C2|ciclismo|Z2=1", "C2|ciclismo|Z3=1",
    "C2|carrera|Z1=1", "C2|carrera|Z2=1", "C2|carrera|Z3=1",
    "C3|natacion|Z1=1",
    "C3|ciclismo|Z1=1",
    "C3|carrera|Z1=1", "C3|carrera|Z2=1",
    "C4|natacion|Z1=1", "C4|natacion|Z2=1", "C4|natacion|Z3=1",
    "C4|ciclismo|Z1=1", "C4|ciclismo|Z2=1", "C4|ciclismo|Z3=1",
    "C4|carrera|Z1=1", "C4|carrera|Z2=2", "C4|carrera|Z3=1",
  ],
  "Solo ciclismo · base→taper · larga": [
    "D1|ciclismo|Z1=1", "D1|ciclismo|Z2=1", "D1|ciclismo|Z3=1",
    "D2|ciclismo|Z2=1", "D2|ciclismo|Z3=1", "D2|ciclismo|Z4=1",
    "D3|ciclismo|Z1=1", "D3|ciclismo|Z2=1", "D3|ciclismo|Z4=1",
    "D4|ciclismo|Z2=1", "D4|ciclismo|Z4=1",
  ],
  "Sin fase ni tipo ni banda · 3 disciplinas · 7 días": [
    "E1|natacion|Z1=1", "E1|natacion|Z2=1", "E1|natacion|Z3=1",
    "E1|ciclismo|Z1=1", "E1|ciclismo|Z2=1", "E1|ciclismo|Z3=1",
    "E1|carrera|Z1=1", "E1|carrera|Z2=2", "E1|carrera|Z3=1",
    "E2|natacion|Z1=1", "E2|natacion|Z2=2", "E2|natacion|Z3=1", "E2|natacion|Z4=1", "E2|natacion|Z5=1",
    "E2|ciclismo|Z1=2", "E2|ciclismo|Z2=2", "E2|ciclismo|Z3=1", "E2|ciclismo|Z4=1",
    "E2|carrera|Z1=2", "E2|carrera|Z2=2", "E2|carrera|Z3=1", "E2|carrera|Z4=1",
  ],
};

describe("REGRESIÓN Fase 2c — sin intención declarada, celdas idénticas", () => {
  for (const scenario of SCENARIOS) {
    it(`${scenario.name} → celda a celda igual que antes del cableado`, () => {
      const cells = computeZoneDistribution(scenario.weeks, scenario.options);
      expect(serialize(cells)).toEqual(GOLDEN[scenario.name]);
    });
  }

  it("la matriz cubre fases, tipos de semana, disciplinas y bandas (no se puede vaciar sin que salte)", () => {
    const phases = new Set(SCENARIOS.flatMap((s) => s.weeks.map((w) => w.phase ?? "—")));
    const types = new Set(SCENARIOS.flatMap((s) => s.weeks.map((w) => w.microcycle_type ?? "—")));
    expect([...phases].sort()).toEqual(["base", "build", "peak", "taper", "transition", "—"]);
    expect([...types].sort()).toEqual(["AJUSTE", "CARGA", "IMPACTO", "REC", "RECU", "—"]);
    expect(new Set(SCENARIOS.map((s) => s.options.distanceBand ?? "—"))).toEqual(
      new Set(["long", "short", "—"]),
    );
    // Ningún escenario puede quedarse sin celdas por un error de fixture.
    for (const s of SCENARIOS) expect(GOLDEN[s.name]!.length).toBeGreaterThan(8);
  });
});

// ---------------------------------------------------------------------------
// NIVEL 2 — fillFotoGridCore (paso 5b): el sitio exacto del cableado
// ---------------------------------------------------------------------------
//
// Fake Supabase genérico respaldado por tablas en memoria. Cubre solo lo que
// `fillFotoGridCore` necesita para llegar a escribir
// `microcycle_zone_distribution`; los pasos opcionales (seed de horas —no se
// pasa coachId—, TSS, avisos, catálogo, fuerza) están envueltos en try/catch en
// el propio motor, así que degradan solos sin ensuciar la aserción.

type FakeRow = Record<string, unknown>;
type FakeTables = Record<string, FakeRow[]>;
type FakeError = { code: string; message: string };

function makeFakeSupabase(tables: FakeTables, errors: Record<string, FakeError> = {}) {
  const upserted: FakeRow[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const filters: Array<(r: FakeRow) => boolean> = [];
    let action: "select" | "update" | "delete" | "write" = "select";
    let patch: FakeRow = {};
    let payload: FakeRow[] = [];

    const run = (): { data: FakeRow[] | null; error: FakeError | null } => {
      const err = errors[table];
      if (err) return { data: null, error: err };
      const src = tables[table] ?? (tables[table] = []);
      const matched = src.filter((r) => filters.every((f) => f(r)));
      if (action === "update") {
        for (const r of matched) Object.assign(r, patch);
        return { data: null, error: null };
      }
      if (action === "delete") {
        tables[table] = src.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (action === "write") {
        if (table === "microcycle_zone_distribution") upserted.push(...payload);
        tables[table] = [...src, ...payload];
        return { data: null, error: null };
      }
      return { data: matched, error: null };
    };

    const asRows = (p: unknown): FakeRow[] => (Array.isArray(p) ? (p as FakeRow[]) : [p as FakeRow]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      // Paginación del catálogo (loadCatalogIndex). Pass-through: el fake
      // sirve todas las filas de golpe y el motor corta al ver < 1000.
      range: () => chain,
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
      neq: (col: string, val: unknown) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      // Solo el caso que usa el motor: `.not(col, "is", null)` → col NO nula.
      not: (col: string, op: string, val: unknown) => {
        if (op === "is" && val === null) filters.push((r) => (r[col] ?? null) !== null);
        return chain;
      },
      update: (p: FakeRow) => {
        action = "update";
        patch = p;
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      upsert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      insert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      single: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(onOk, onErr),
    };
    return chain;
  };

  const supabase = { from, rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseLike;
  return { supabase, upserted };
}

const CORE_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"] as const;
const CORE_DISCIPLINES = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
  { id: 4, code: "gimnasio" },
];

/** Estado de la tabla de intención en el fixture (los 3 casos "sin intención"). */
type IntentTableState = "sin-filas" | "tabla-vacia" | "tabla-ausente-42P01";

/** Plan olímpico de 7 semanas (base x4 + específico x3), 3 disciplinas, 6 días. */
function makeCoreFixture(intent: IntentTableState): {
  tables: FakeTables;
  errors: Record<string, FakeError>;
} {
  const microIds = ["mc1", "mc2", "mc3", "mc4", "mc5", "mc6", "mc7"];
  const tables: FakeTables = {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [{ id: "AT1", weekly_hours_target: 10, available_days: [1, 2, 3, 4, 5, 6] }],
    athlete_goal_events: [{ sport: "triathlon", distance: "olympic", periodization_id: "P1" }],
    athlete_discipline_levels: [{ discipline_id: 1 }, { discipline_id: 2 }, { discipline_id: 3 }],
    coach_dial_overrides: [],
    training_phases: [
      { id: 1, code: "base" },
      { id: 2, code: "especifico" },
      { id: 3, code: "pico" },
    ],
    mesocycles: [
      { id: "M1", periodization_id: "P1", loading_pattern: null, phase_id: 1 },
      { id: "M2", periodization_id: "P1", loading_pattern: null, phase_id: 2 },
    ],
    microcycles: microIds.map((id, i) => ({
      id,
      microcycle_type: null,
      mesocycle_id: i < 4 ? "M1" : "M2",
      week_start: `2026-01-${String(5 + i * 7).padStart(2, "0")}`,
    })),
    microcycle_zone_targets: microIds.flatMap((id) =>
      SHORT_TARGETS.map((z) => ({ microcycle_id: id, ...z })),
    ),
    disciplines: CORE_DISCIPLINES,
    zones: CORE_DISCIPLINES.filter((d) => d.code !== "gimnasio").flatMap((d) =>
      CORE_ZONES.map((code, zi) => ({ id: d.id * 100 + zi + 1, code, discipline_id: d.id })),
    ),
    microcycle_plan_volume: [],
    microcycle_zone_distribution: [],
    plan_warnings: [],
  };
  if (intent === "tabla-vacia") tables.mesocycle_discipline_intent = [];
  const errors: Record<string, FakeError> = {};
  if (intent === "tabla-ausente-42P01") {
    errors.mesocycle_discipline_intent = {
      code: "42P01",
      message: "relation public.mesocycle_discipline_intent does not exist",
    };
  }
  return { tables, errors };
}

function serializeRows(rows: FakeRow[]): string[] {
  return rows.map(
    (r) => `${r.microcycle_id}|${r.discipline_id}|${r.zone_id}=${r.planned_sessions_count}`,
  );
}

/**
 * Filas CONGELADAS que el motor escribía en `microcycle_zone_distribution`
 * antes del cableado, para este plan sin intención declarada.
 *
 * ACTUALIZADO (bugfix/taper-sin-intensidad, 2026-08-10): mismo fix que en
 * GOLDEN de arriba (`rotateScarceBand`, foto-fill.ts) — mc2..mc4 (base, un
 * mesociclo de carga con tipos CARGA/IMPACTO/REC reales resueltos por
 * `resolveWeekPlansByMicrocycle` antes de repartir zonas, no el `null` del
 * fixture) rotan la plaza de calidad escasa entre Z3(103)/Z4(104)/Z5(105) en
 * vez de dársela siempre a la misma; mc7 (específico) rota la plaza aeróbica
 * única de natación/ciclismo entre Z1(101)/Z2(102). mc1/mc5/mc6 (offset par
 * en su ronda) y toda la carrera quedan exactamente igual.
 */
const GOLDEN_CORE_ROWS: string[] = [
  // zone_id = discipline_id*100 + indice de CORE_ZONES (...01=Z1 ... ...06=Z6).
  "mc1|1|101=1", "mc1|1|103=1", "mc1|1|104=1",
  "mc1|2|201=1", "mc1|2|203=1", "mc1|2|204=1",
  "mc1|3|301=1", "mc1|3|302=1", "mc1|3|303=1", "mc1|3|304=1",
  "mc2|1|102=1", "mc2|1|103=1", "mc2|1|104=1",
  "mc2|2|202=1", "mc2|2|203=1", "mc2|2|204=1",
  "mc2|3|301=1", "mc2|3|302=1", "mc2|3|303=1", "mc2|3|304=1",
  "mc3|1|101=1", "mc3|1|104=1", "mc3|1|105=1",
  "mc3|2|201=1", "mc3|2|204=1", "mc3|2|203=1",
  "mc3|3|301=1", "mc3|3|302=1", "mc3|3|303=1", "mc3|3|304=1",
  "mc4|1|102=1", "mc4|1|103=1",
  "mc4|2|202=1", "mc4|2|203=1",
  "mc4|3|302=1", "mc4|3|303=1", "mc4|3|304=1",
  "mc5|1|101=1", "mc5|1|104=2",
  "mc5|2|201=1", "mc5|2|204=1", "mc5|2|203=1",
  "mc5|3|301=1", "mc5|3|302=1", "mc5|3|304=1", "mc5|3|303=1",
  "mc6|1|102=1", "mc6|1|104=1", "mc6|1|105=1",
  "mc6|2|202=1", "mc6|2|204=1", "mc6|2|203=1",
  "mc6|3|301=1", "mc6|3|302=1", "mc6|3|304=1", "mc6|3|303=1",
  "mc7|1|101=1", "mc7|1|104=1",
  "mc7|2|201=1", "mc7|2|204=1",
  "mc7|3|301=1", "mc7|3|304=2",
];

describe("REGRESIÓN Fase 2c — fillFotoGridCore sin intención escribe la MISMA rejilla", () => {
  const variants: IntentTableState[] = ["sin-filas", "tabla-vacia", "tabla-ausente-42P01"];

  it.each(variants)("intención %s → filas idénticas al contrato congelado", async (variant) => {
    const { tables, errors } = makeCoreFixture(variant);
    const { supabase, upserted } = makeFakeSupabase(tables, errors);
    const result = await fillFotoGridCore(supabase, "P1", "overwrite");
    expect(result.ok).toBe(true);
    expect(serializeRows(upserted)).toEqual(GOLDEN_CORE_ROWS);
  });
});

// ---------------------------------------------------------------------------
// La otra mitad del contrato: CON intención declarada, sí se mueve
// ---------------------------------------------------------------------------

/** Duras (Z4+) de una disciplina en un microciclo, leídas de las filas escritas. */

/**
 * Sesiones de CALIDAD (Z3+) de una disciplina en un microciclo.
 *
 * Es la medida correcta para el lever `quality_emphasis`, que gobierna
 * `nQuality` — la BOLSA de calidad—, no la zona concreta en la que aterriza cada
 * sesión (eso lo decide el % declarado). Contar solo Z4+ mezclaba dos efectos:
 * desde Fase 3 la sesión que el lever añade puede caer en tempo, y ademas el cap
 * de duras por agenda es un recurso COMPARTIDO entre disciplinas, así que bajarle
 * las duras a una le libera sitio a otra — ruido para lo que aquí se mide.
 */
function qualityRowsFor(rows: FakeRow[], microcycleId: string, disciplineId: number): number {
  const qualityZoneIds = new Set([3, 4, 5, 6].map((zi) => disciplineId * 100 + zi));
  return rows
    .filter(
      (r) =>
        r.microcycle_id === microcycleId &&
        r.discipline_id === disciplineId &&
        qualityZoneIds.has(r.zone_id as number),
    )
    .reduce((a, r) => a + (r.planned_sessions_count as number), 0);
}

describe("Fase 2c — CON intención declarada, fillFotoGridCore SÍ mueve el reparto", () => {
  it("+2 en carrera SOLO en el bloque específico: ese bloque sube duras, el de base no se toca", async () => {
    const { tables } = makeCoreFixture("tabla-vacia");
    // M2 = mesociclo específico (mc5, mc6, mc7). M1 (base) se queda sin declarar.
    tables.mesocycle_discipline_intent = [
      {
        mesocycle_id: "M2",
        discipline_code: "carrera",
        intent_text: "Subir el umbral sin subir el kilometraje.",
        quality_emphasis: 2,
        quality_band: null,
      },
    ];
    const { supabase, upserted } = makeFakeSupabase(tables);
    const result = await fillFotoGridCore(supabase, "P1", "overwrite");
    expect(result.ok).toBe(true);

    const rows = serializeRows(upserted);
    expect(rows).not.toEqual(GOLDEN_CORE_ROWS);

    // El bloque SIN intención (M1 → mc1..mc4) queda EXACTAMENTE igual.
    const untouched = (list: string[]) => list.filter((r) => !r.startsWith("mc5") && !r.startsWith("mc6") && !r.startsWith("mc7"));
    expect(untouched(rows)).toEqual(untouched(GOLDEN_CORE_ROWS));

    // Y en el bloque declarado, la carrera (discipline_id 3) hace MÁS duras.
    // Se compara CONTRA LA MISMA REJILLA SIN INTENCIÓN, no contra un entero
    // literal: lo que este test garantiza es el EFECTO del lever (sube, y solo
    // donde se declaró), no el valor absoluto — que depende del reparto de zona
    // del fixture y se mueve legítimamente cuando el motor deja de ignorarlo.
    const { supabase: plainSb, upserted: plain } = makeFakeSupabase(
      makeCoreFixture("tabla-vacia").tables,
    );
    expect((await fillFotoGridCore(plainSb, "P1", "overwrite")).ok).toBe(true);
    expect(qualityRowsFor(upserted, "mc5", 3)).toBeGreaterThan(qualityRowsFor(plain, "mc5", 3));
    expect(qualityRowsFor(upserted, "mc6", 3)).toBeGreaterThan(qualityRowsFor(plain, "mc6", 3));
    // Las otras disciplinas del MISMO bloque no se mueven.
    expect(qualityRowsFor(upserted, "mc5", 1)).toBe(qualityRowsFor(plain, "mc5", 1));
    expect(qualityRowsFor(upserted, "mc5", 2)).toBe(qualityRowsFor(plain, "mc5", 2));
  });

  it("−2 en natación baja sus duras del bloque sin tocar a nadie más", async () => {
    const { tables } = makeCoreFixture("tabla-vacia");
    tables.mesocycle_discipline_intent = [
      {
        mesocycle_id: "M2",
        discipline_code: "natacion",
        intent_text: null,
        quality_emphasis: -2,
        quality_band: null,
      },
    ];
    const { supabase, upserted } = makeFakeSupabase(tables);
    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    // Mismo criterio que el test de arriba: el contrato es el EFECTO (la
    // natación baja, y nadie más se mueve), medido contra la rejilla sin
    // intención del mismo fixture.
    const { supabase: plainSb, upserted: plain } = makeFakeSupabase(
      makeCoreFixture("tabla-vacia").tables,
    );
    expect((await fillFotoGridCore(plainSb, "P1", "overwrite")).ok).toBe(true);
    expect(qualityRowsFor(upserted, "mc5", 1)).toBeLessThan(qualityRowsFor(plain, "mc5", 1));
    expect(qualityRowsFor(upserted, "mc5", 2)).toBe(qualityRowsFor(plain, "mc5", 2));
    expect(qualityRowsFor(upserted, "mc5", 3)).toBe(qualityRowsFor(plain, "mc5", 3));
  });

  it("una intención de gimnasio no altera la rejilla de zonas (la fuerza no vive aquí)", async () => {
    const { tables } = makeCoreFixture("tabla-vacia");
    tables.mesocycle_discipline_intent = [
      {
        mesocycle_id: "M2",
        discipline_code: "gimnasio",
        intent_text: "Fuerza máxima, lejos de los días duros.",
        quality_emphasis: 2,
        quality_band: null,
      },
    ];
    const { supabase, upserted } = makeFakeSupabase(tables);
    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    expect(serializeRows(upserted)).toEqual(GOLDEN_CORE_ROWS);
  });

  it("énfasis 0 (disciplina declarada sin mover el dial) deja la doctrina intacta", async () => {
    const { tables } = makeCoreFixture("tabla-vacia");
    tables.mesocycle_discipline_intent = [
      { mesocycle_id: "M1", discipline_code: "carrera", intent_text: "Volumen cómodo.", quality_emphasis: 0, quality_band: null },
      { mesocycle_id: "M2", discipline_code: "ciclismo", intent_text: null, quality_emphasis: 0, quality_band: null },
    ];
    const { supabase, upserted } = makeFakeSupabase(tables);
    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    expect(serializeRows(upserted)).toEqual(GOLDEN_CORE_ROWS);
  });
});

// ---------------------------------------------------------------------------
// NIVEL 3 — P0: rellenar la foto NO puede borrar el calendario del coach
// ---------------------------------------------------------------------------
//
// El otro contrato congelado de este motor, y el que se rompió de verdad:
// `fillFotoGridCore` llama a `assignCatalogWorkouts`, que hasta este fix hacía
// `DELETE … WHERE microcycle_id IN (TODOS los del plan) AND status='planned'`.
// Como TODO lo planificado nace 'planned', cada rellenado —y también cada
// guardado de dial, modo o objetivo, que llaman aquí— se llevaba por delante
// las propuestas de IA aceptadas, los entrenos asignados a mano y las sesiones
// de biblioteca. Aquí se prueba de punta a punta, sobre la BD en memoria: no
// el predicado, sino el efecto REAL sobre la tabla.

/** El fixture base + lo que `assignCatalogWorkouts` necesita para llegar a correr. */
function makeCalendarFixture(): FakeTables {
  const { tables } = makeCoreFixture("tabla-vacia");
  tables.athlete_levels = [{ id: 6, n: 6 }];
  tables.objectives = [];
  // Un workout por (disciplina, zona) de la rejilla — así resolveOrGenerate
  // resuelve siempre y ninguna fila sale marcada como GENERADA.
  tables.workouts = CORE_DISCIPLINES.filter((d) => d.code !== "gimnasio").flatMap((d) =>
    CORE_ZONES.map((_code, zi) => ({
      id: d.id * 1000 + zi + 1,
      // La ESPINA del catálogo: el motor filtra variation_index IS NOT NULL
      // (las alternativas colgadas, índice NULL, no entran en el plan).
      variation_index: 1,
      workout_blocks: {
        discipline_id: d.id,
        zone_id: d.id * 100 + zi + 1,
        objective_id: null,
        level_id: 6,
        estimated_tss: 40,
      },
    })),
  );
  tables.workout_assignments = [];
  return tables;
}

/** Asignación ya existente en la tabla, con todo a null salvo lo indicado. */
function seededAssignment(row: Partial<FakeRow> & { id: string; microcycle_id: string }): FakeRow {
  return {
    scheduled_date: "2026-01-07",
    scheduled_time: null,
    workout_id: null,
    session_id: null,
    custom_description: null,
    planned_tss: null,
    planned_duration_s: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    generated_status: null,
    status: "planned",
    ...row,
  };
}

/**
 * IDs de las asignaciones PREEXISTENTES que siguen en la tabla. Las que crea el
 * motor en la pasada no tienen `id` (lo pone la BD), así que quedan fuera: aquí
 * solo interesa quién SOBREVIVIÓ.
 */
const survivorIds = (tables: FakeTables): string[] =>
  (tables.workout_assignments ?? []).filter((r) => typeof r.id === "string").map((r) => String(r.id));

describe("P0 — fillFotoGridCore ya no borra el trabajo del coach ni el de la IA", () => {
  it("regenerar la foto entera conserva la propuesta de IA, el entreno a mano y la sesión de biblioteca", async () => {
    const tables = makeCalendarFixture();
    tables.workout_assignments = [
      // Propuesta de IA aceptada (chat/proposals-actions.ts · acceptAsCustom).
      seededAssignment({ id: "ia", microcycle_id: "mc1", custom_description: "4x8' a umbral, 2' rec" }),
      // Entreno del catálogo asignado a mano (assignWorkout desde el calendario).
      seededAssignment({ id: "mano", microcycle_id: "mc2", workout_id: 3002 }),
      // Sesión de biblioteca (assignSession).
      seededAssignment({ id: "biblioteca", microcycle_id: "mc3", session_id: "S1" }),
      // Lo que el motor sí sembró: esto SÍ debe regenerarse.
      seededAssignment({ id: "motor", microcycle_id: "mc4", workout_id: 3002, planned_tss: 40 }),
    ];
    const { supabase } = makeFakeSupabase(tables);

    const result = await fillFotoGridCore(supabase, "P1", "overwrite");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(survivorIds(tables).sort()).toEqual(["biblioteca", "ia", "mano"]);
    expect(result.assignmentsPreserved).toBe(3);
    // Y sí ha hecho su trabajo: el calendario se ha vuelto a sembrar.
    expect(result.assignmentsCreated).toBeGreaterThan(0);
  });

  it("SABOTAJE — sin el criterio de propiedad las cuatro filas serían del motor y desaparecerían", () => {
    // Fija la expectativa al revés: si alguien relajara el predicado hasta
    // "todo lo planificado es mío", el test de arriba dejaría 0 supervivientes.
    // Aquí solo se comprueba que las tres filas protegidas NO comparten shape
    // con la del motor, que es lo único que las salva.
    expect(isEngineSeededAssignment({ workout_id: null, custom_description: "4x8' a umbral, 2' rec" })).toBe(false);
    expect(isEngineSeededAssignment({ workout_id: 3002, custom_description: null, planned_tss: null })).toBe(false);
    expect(isEngineSeededAssignment({ workout_id: null, session_id: "S1", custom_description: null })).toBe(false);
    expect(isEngineSeededAssignment({ workout_id: 3002, custom_description: null, planned_tss: 40 })).toBe(true);
  });

  it("'Rellenar' (fill-empty) no toca el calendario de una semana cuya rejilla ni mira", async () => {
    const tables = makeCalendarFixture();
    // mc1 ya tiene rejilla → fill-empty la salta entera.
    tables.microcycle_zone_distribution = [
      { microcycle_id: "mc1", zone_id: 302, discipline_id: 3, planned_sessions_count: 2 },
    ];
    tables.workout_assignments = [
      // Fila con el shape EXACTO del motor: solo la salva estar fuera del alcance.
      seededAssignment({ id: "motor-mc1", microcycle_id: "mc1", workout_id: 3002, planned_tss: 40 }),
    ];
    const { supabase } = makeFakeSupabase(tables);

    const result = await fillFotoGridCore(supabase, "P1", "fill-empty");

    expect(result.ok).toBe(true);
    expect(survivorIds(tables)).toEqual(["motor-mc1"]);
  });

  it("el alcance del caller (una sola semana) no puede tocar el calendario de las demás", async () => {
    const tables = makeCalendarFixture();
    tables.workout_assignments = [
      seededAssignment({ id: "motor-mc1", microcycle_id: "mc1", workout_id: 3002, planned_tss: 40 }),
      seededAssignment({ id: "motor-mc5", microcycle_id: "mc5", workout_id: 3002, planned_tss: 40 }),
    ];
    const { supabase } = makeFakeSupabase(tables);

    // Lo que hace upsertMicrocycleZoneTargets al cambiar los % de UNA semana.
    const result = await fillFotoGridCore(supabase, "P1", "overwrite", undefined, {
      calendarMicrocycleIds: ["mc5"],
    });

    expect(result.ok).toBe(true);
    expect(survivorIds(tables)).toEqual(["motor-mc1"]); // mc5 sí se regeneró
  });

  it("EL BUG REAL (00d6cfc5) — alcance acotado + semanas SIN calendario previo → capa3_fallida avisa del hueco", async () => {
    // Mismo escenario que el test anterior ("el alcance del caller no puede
    // tocar el calendario de las demás"), pero SIN ninguna asignación
    // preexistente en mc1..mc4/mc6/mc7 (el caso real: un plan recién creado
    // donde esas semanas JAMÁS tuvieron calendario). "overwrite" reescribe la
    // rejilla del PLAN ENTERO (foto-fill-core.ts, microIdsToFill sin filtrar
    // en modo overwrite) mientras el calendario se queda acotado a mc5 — así
    // que mc1..mc4/mc6/mc7 salen de esta pasada con rejilla nueva (8
    // sesiones/semana, ver GOLDEN_CORE_ROWS) y CERO asignaciones. Antes de
    // este fix, ni `ok:false` ni `unresolved` se enteraban: el resultado
    // seguía siendo `ok:true` sin ningún rastro en plan_warnings.
    const tables = makeCalendarFixture();
    tables.workout_assignments = [];
    const { supabase } = makeFakeSupabase(tables);

    const result = await fillFotoGridCore(supabase, "P1", "overwrite", undefined, {
      calendarMicrocycleIds: ["mc5"],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // mc5 (en alcance) sí se rellenó de verdad.
    expect(result.assignmentsCreated).toBeGreaterThan(0);

    const warnings = (tables.plan_warnings ?? []) as Array<{ code: string; message: string }>;
    const capa3 = warnings.find((w) => w.code === "capa3_fallida");
    expect(capa3).toBeDefined();
    expect(capa3?.message).toMatch(/semanas? tiene/);
    // Las 6 semanas fuera de alcance (mc1-4, mc6-7) quedaron con rejilla y sin calendario.
    expect(capa3?.message).toContain("6 semanas");
  });

  it("idempotencia: dos rellenados seguidos dejan el MISMO calendario, sin duplicar", async () => {
    const tables = makeCalendarFixture();
    const { supabase } = makeFakeSupabase(tables);

    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    const afterFirst = (tables.workout_assignments ?? []).map(
      (r) => `${r.microcycle_id}|${r.scheduled_date}|${r.workout_id}`,
    );
    expect(afterFirst.length).toBeGreaterThan(0);

    expect((await fillFotoGridCore(supabase, "P1", "overwrite")).ok).toBe(true);
    const afterSecond = (tables.workout_assignments ?? []).map(
      (r) => `${r.microcycle_id}|${r.scheduled_date}|${r.workout_id}`,
    );

    expect(afterSecond.sort()).toEqual(afterFirst.sort());
  });
});

// ---------------------------------------------------------------------------
// NIVEL 4 — Capa 3 FALLIDA: el éxito de la rejilla no puede callar que el
// calendario de sesiones no se generó (audit/errores-tragados-como-vacio)
// ---------------------------------------------------------------------------
//
// Antes, un `ok: false` de `assignCatalogWorkouts` (o `assignStrengthSessions`,
// o una excepción cualquiera) vivía dentro de un try/catch NO-FATAL que no
// dejaba NINGÚN rastro visible, mientras `fillFotoGridCore` seguía
// devolviendo `ok: true` — el toast de "Rellenar foto" anunciaba éxito
// ("N semanas · M celdas") aunque el calendario se hubiera quedado
// exactamente como estaba. Ver también catalogAssignmentFailedWarning en
// plan-warnings.test.ts (la función pura que compone el mensaje).

describe("Capa 3 fallida — el éxito de Capas 1-2 no puede callar que el calendario no se generó", () => {
  it("catálogo vacío → assignCatalogWorkouts falla, pero fillFotoGridCore lo avisa en vez de callarlo", async () => {
    // makeCoreFixture NO siembra `workouts`: el catálogo está vacío a
    // propósito, así que assignCatalogWorkouts debe devolver
    // `{ ok: false, error: "Catálogo vacío (sin workouts)." }`.
    const { tables } = makeCoreFixture("tabla-vacia");
    const { supabase } = makeFakeSupabase(tables);

    const result = await fillFotoGridCore(supabase, "P1", "overwrite");

    // Capas 1-2 (rejilla + horas) siguen siendo un producto válido por sí
    // solas — esto NO se convierte en un fallo total del rellenado.
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cells).toBeGreaterThan(0);
    // Pero Capa 3 (calendario) sí falló — el resultado lo refleja: sin
    // assignmentsCreated (nunca se llegó a asignar nada).
    expect(result.assignmentsCreated).toBeUndefined();

    // Y, sobre todo: el fallo NO desapareció. Antes de este fix, esta
    // aserción fallaba — `plan_warnings` no tenía NADA sobre Capa 3.
    const warnings = (tables.plan_warnings ?? []) as Array<{ code: string; message: string }>;
    const capa3 = warnings.find((w) => w.code === "capa3_fallida");
    expect(capa3).toBeDefined();
    expect(capa3!.message).toContain("Catálogo vacío");
    expect(capa3!.message).toMatch(/rejilla.*horas.*SÍ se guardaron/i);
  });

  it("catálogo con contenido → SIN aviso capa3_fallida (no genera ruido cuando todo fue bien)", async () => {
    const tables = makeCalendarFixture();
    const { supabase } = makeFakeSupabase(tables);

    const result = await fillFotoGridCore(supabase, "P1", "overwrite");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignmentsCreated).toBeGreaterThan(0);
    const warnings = (tables.plan_warnings ?? []) as Array<{ code: string; message: string }>;
    expect(warnings.find((w) => w.code === "capa3_fallida")).toBeUndefined();
  });
});
