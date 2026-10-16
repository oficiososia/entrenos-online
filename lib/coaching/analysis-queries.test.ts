import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `getMicrocycleSuggestions` llama a `fetchPeriodizationById` — mockeada aquí
 * (patrón de `lib/export/zwo-export.test.ts`) para el bloque de regresión de
 * más abajo ("degradación ante fallo de fetchPeriodizationById"). El resto de
 * este fichero prueba funciones PURAS (`zoneDurationsOf`/etc.) y no
 * la toca.
 */
const fetchPeriodizationById = vi.fn();

vi.mock("@/lib/periodization/queries", () => ({
  fetchPeriodizationById: (id: string) => fetchPeriodizationById(id),
}));

import { getMicrocycleSuggestions, zoneDurationsOf } from "./analysis-queries";
import { totalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import type {
  AssignmentRow,
  SessionSegmentSummary,
  SessionSummary,
  WorkoutSummary,
} from "@/lib/periodization/queries";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/**
 * Regresión: el panel de avisos del coach (`getMicrocycleSuggestions`, visible
 * en /periodization/[id]) debe leer los segmentos EFECTIVOS de la asignación,
 * es decir con el override de calentamiento / vuelta a la calma del coach ya
 * aplicado (`lib/workouts/effective-segments.ts`).
 *
 * El override SUSTITUYE, no añade: si el coach cambia un calentamiento de 20'
 * en Z1 por otro de 10' en Z2, el reparto por banda de zona y la carga semanal
 * tienen que reflejar el nuevo (10' en "low" viniendo de Z2, no 20' de Z1) y
 * el viejo debe desaparecer del todo. Antes de este fix `zoneDurationsOf` y
 * la carga semanal leían `a.session.segments` en crudo, así que el coach veía un
 * análisis que no correspondía a lo que el atleta iba a hacer.
 */

/* -------------------------------------------------------------------------- */
/* Factories mínimas                                                          */
/* -------------------------------------------------------------------------- */

let nextBlockId = 1;

/** Workout de catálogo con la zona/duración/volumen que interesan al análisis. */
function workout(opts: {
  zoneCode: string | null;
  durationSeconds?: number | null;
  volumeMeters?: number | null;
  structure?: WorkoutStructure | null;
}): WorkoutSummary {
  const id = nextBlockId++;
  return {
    id,
    description: `bloque ${id}`,
    structure: opts.structure ?? null,
    block: {
      id,
      zone_code: opts.zoneCode,
      disc_code: "natacion",
      obj_name: null,
      target_duration_seconds: opts.durationSeconds ?? null,
      target_volume_meters: opts.volumeMeters ?? null,
    },
  } as unknown as WorkoutSummary;
}

function segment(opts: {
  id: string;
  kind: SessionSegmentSummary["segment_kind"];
  position: number;
  zoneCode: string | null;
  durationSeconds?: number | null;
  volumeMeters?: number | null;
}): SessionSegmentSummary {
  return {
    id: opts.id,
    position: opts.position,
    segment_kind: opts.kind,
    workout: workout({ zoneCode: opts.zoneCode }),
    custom_description: null,
    duration_seconds: opts.durationSeconds ?? null,
    volume_meters: opts.volumeMeters ?? null,
    notes: null,
  };
}

function session(segments: SessionSegmentSummary[]): SessionSummary {
  return {
    id: `sess-${segments.map((s) => s.id).join("-")}`,
    name: "Sesión",
    notes: null,
    total_duration_estimate_s: null,
    discipline: { id: 1, code: "natacion", name: "Natación" },
    segments,
  };
}

/**
 * Sesión base del caso del enunciado: calentamiento 20' en Z1 (banda "low"),
 * principal 30' en Z4 (banda "high"), vuelta a la calma 10' en Z1.
 */
function baseSession(): SessionSummary {
  return session([
    {
      ...segment({
        id: "wu",
        kind: "warmup",
        position: 0,
        zoneCode: "Z1",
        durationSeconds: 20 * 60,
        volumeMeters: 800,
      }),
    },
    segment({
      id: "main",
      kind: "main",
      position: 1,
      zoneCode: "Z4",
      durationSeconds: 30 * 60,
      volumeMeters: 1500,
    }),
    segment({
      id: "cd",
      kind: "cooldown",
      position: 2,
      zoneCode: "Z1",
      durationSeconds: 10 * 60,
      volumeMeters: 400,
    }),
  ]);
}

function assignment(over: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    id: "a1",
    microcycle_id: "mc1",
    scheduled_date: "2026-01-05",
    scheduled_time: null,
    workout_id: null,
    session_id: "sess-1",
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    override_warmup_session: null,
    override_cooldown_session: null,
    planned_tss: null,
    generated_status: null,
    workout: null,
    session: baseSession(),
    ...over,
  } as AssignmentRow;
}

/** Suma de segundos atribuidos a una zona concreta por `zoneDurationsOf`. */
function secondsInZone(a: AssignmentRow, zoneCode: string): number {
  return zoneDurationsOf(a)
    .filter((z) => z.zoneCode === zoneCode)
    .reduce((acc, z) => acc + z.durationSeconds, 0);
}

/* -------------------------------------------------------------------------- */

describe("zoneDurationsOf — override de calentamiento / vuelta a la calma", () => {
  it("sin override: reparto por zona de la sesión tal cual (regresión)", () => {
    const a = assignment();
    expect(secondsInZone(a, "Z1")).toBe(30 * 60); // 20' warmup + 10' cooldown
    expect(secondsInZone(a, "Z4")).toBe(30 * 60);
  });

  it("con override de calentamiento (Z1 20' → Z2 10'): el reparto lo refleja", () => {
    const a = assignment({
      override_warmup_session_id: "wu-override",
      override_warmup_session: session([
        segment({
          id: "wu-ov",
          kind: "warmup",
          position: 0,
          zoneCode: "Z2",
          durationSeconds: 10 * 60,
          volumeMeters: 400,
        }),
      ]),
    });

    const zones = zoneDurationsOf(a);

    // El calentamiento nuevo aparece con SU zona y SU duración.
    expect(secondsInZone(a, "Z2")).toBe(10 * 60);
    // El viejo (Z1, 20') desaparece: en Z1 solo queda la vuelta a la calma.
    expect(secondsInZone(a, "Z1")).toBe(10 * 60);
    // El principal no se toca.
    expect(secondsInZone(a, "Z4")).toBe(30 * 60);
    // Un calentamiento real (SUSTITUYE, no añade) + 1 tramo auto-ramp: el
    // puente Z3→Z4 que la rampa inserta porque el main es Z4 y ni el
    // calentamiento del override (Z2) ni ninguno tocan Z3+. Los tramos
    // sintéticos van en metros → 0 s cada uno, por eso `secondsInZone` no cambia.
    expect(zones).toHaveLength(4);
  });

  it("con override de vuelta a la calma: sustituye solo la vuelta a la calma", () => {
    const a = assignment({
      override_cooldown_session_id: "cd-override",
      override_cooldown_session: session([
        segment({
          id: "cd-ov",
          kind: "cooldown",
          position: 0,
          zoneCode: "Z2",
          durationSeconds: 5 * 60,
          volumeMeters: 200,
        }),
      ]),
    });

    expect(secondsInZone(a, "Z2")).toBe(5 * 60);
    expect(secondsInZone(a, "Z1")).toBe(20 * 60); // solo el calentamiento base
    expect(secondsInZone(a, "Z4")).toBe(30 * 60);
    // 3 segmentos reales + 1 tramo auto-ramp: el puente Z3→Z4 que la rampa
    // inserta (main Z4, ningún calentamiento toca Z3+).
    expect(zoneDurationsOf(a)).toHaveLength(4);
  });

  it("override vaciado (array vacío) elimina el calentamiento del reparto", () => {
    const a = assignment({
      override_warmup_session_id: "wu-vacio",
      override_warmup_session: session([]),
    });

    expect(secondsInZone(a, "Z1")).toBe(10 * 60); // solo la vuelta a la calma
    // Vaciar el calentamiento deja el main Z4 sin nada suave delante: la rampa
    // añade 2 tramos auto-ramp (piso Z1 + puente Z3→Z4). Quedan main + cooldown
    // reales (2) + esos 2 sintéticos = 4. En metros → 0 s (Z1 sigue en 10').
    expect(zoneDurationsOf(a)).toHaveLength(4);
  });
});

/** La carga semanal de una asignación: la de la cuenta única (el total de la semana). */
function cargaSemanal(a: AssignmentRow) {
  const t = totalesDeAsignaciones([a]);
  return { volume_m: t.natacion.volume + t.ciclismo.volume + t.carrera.volume, duration_s: t.duracionTotal };
}

describe("carga semanal — override de calentamiento / vuelta a la calma", () => {
  it("sin override: suma los segmentos de la sesión (regresión)", () => {
    // + puente auto-ramp Z3→Z4 (main Z4, warmup Z1 no toca Z3+): en natación
    // son 200 m (100 Z3 + 100 Z4), duración null → el volumen sube 200, el
    // tiempo no cambia.
    expect(cargaSemanal(assignment())).toEqual({
      volume_m: 800 + 1500 + 400 + 200,
      duration_s: (20 + 30 + 10) * 60,
    });
  });

  it("con override de calentamiento: la carga usa la pieza sustituta", () => {
    const a = assignment({
      override_warmup_session_id: "wu-override",
      override_warmup_session: session([
        segment({
          id: "wu-ov",
          kind: "warmup",
          position: 0,
          zoneCode: "Z2",
          durationSeconds: 10 * 60,
          volumeMeters: 400,
        }),
      ]),
    });

    // 20'/800 m del calentamiento base salen; entran 10'/400 m del override.
    // + puente auto-ramp Z3→Z4 (main Z4, el nuevo warmup Z2 no toca Z3+): 200 m
    // de natación, sin duración.
    expect(cargaSemanal(a)).toEqual({
      volume_m: 400 + 1500 + 400 + 200,
      duration_s: (10 + 30 + 10) * 60,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* zoneDurationsOf — reparto por STRUCTURE multi-zona                          */
/* -------------------------------------------------------------------------- */

/**
 * El TID por zona ya no aplana a `block.zone_code`: cuando el workout de un
 * segmento trae una `structure` multi-zona (un main `Z3-Z5`, una rampa
 * `Z2-Z4`), la duración real del bloque se reparte por zona según la structure.
 * Un workout mono-zona (o sin structure) da idéntico que antes (no regresión).
 */
describe("zoneDurationsOf — reparto por structure multi-zona", () => {
  /** Sesión de un solo segmento main con la structure y duración dadas. */
  function mainSession(opts: {
    zoneCode: string | null;
    durationSeconds: number;
    structure?: WorkoutStructure | null;
  }): SessionSummary {
    return {
      id: "sess-main",
      name: "Sesión",
      notes: null,
      total_duration_estimate_s: null,
      discipline: { id: 1, code: "natacion", name: "Natación" },
      segments: [
        {
          id: "main",
          position: 0,
          segment_kind: "main",
          workout: workout({
            zoneCode: opts.zoneCode,
            durationSeconds: opts.durationSeconds,
            structure: opts.structure ?? null,
          }),
          custom_description: null,
          duration_seconds: opts.durationSeconds,
          volume_meters: null,
          notes: null,
        },
      ],
    };
  }

  it("main roto Z3-Z5 (600s Z3 + 400s Z5): reparte la duración del bloque", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 600, target: { zone: "Z3" } },
        { type: "interval", duration_s: 400, target: { zone: "Z5" } },
      ],
    };
    // El bloque dice 20' (1200s) en su zona titular Z5 — el escalar mentía.
    const a = assignment({
      session: mainSession({
        zoneCode: "Z5",
        durationSeconds: 1200,
        structure,
      }),
    });

    // 1200s repartidos 60/40 según la structure (600:400).
    expect(secondsInZone(a, "Z3")).toBe(720); // 1200 * 600/1000
    expect(secondsInZone(a, "Z5")).toBe(480); // 1200 * 400/1000
    // Suma conservada: nada se pierde ni se inventa.
    const total = zoneDurationsOf(a).reduce(
      (acc, z) => acc + z.durationSeconds,
      0,
    );
    expect(total).toBe(1200);
  });

  it("rampa Z2-Z4 (antes 0): aporta dosis a las dos bandas", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          duration_s: 600,
          ramp_from: { zone: "Z2" },
          ramp_to: { zone: "Z4" },
        },
      ],
    };
    const a = assignment({
      session: mainSession({
        zoneCode: "Z4",
        durationSeconds: 600,
        structure,
      }),
    });

    // Mitad a Z2, mitad a Z4 — el escalar habría puesto los 600 en Z4.
    expect(secondsInZone(a, "Z2")).toBe(300);
    expect(secondsInZone(a, "Z4")).toBe(300);
  });

  it("main mono-zona: idéntico que antes (no regresión, un único par)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", distance_m: 1000, target: { zone: "Z4" } },
            { type: "rest", duration_s: 60 },
          ],
        },
      ],
    };
    const a = assignment({
      session: mainSession({
        zoneCode: "Z4",
        durationSeconds: 1800,
        structure,
      }),
    });

    // La rampa añade 2 tramos auto-ramp (piso Z1 + puente Z3→Z4) porque el main
    // es Z4 y la sesión no trae calentamiento. Van en metros → 0 s, así que
    // aportan pares { zoneCode: null, durationSeconds: 0 }; el ÚNICO par con
    // tiempo sigue siendo el del main mono-zona (idéntico que antes).
    const zones = zoneDurationsOf(a);
    const withTime = zones.filter((z) => z.durationSeconds > 0);
    expect(withTime).toHaveLength(1);
    expect(withTime[0]).toEqual({ zoneCode: "Z4", durationSeconds: 1800 });
  });

  it("sin structure: comportamiento escalar previo (no regresión)", () => {
    const a = assignment({
      session: mainSession({
        zoneCode: "Z4",
        durationSeconds: 1800,
        structure: null,
      }),
    });
    // Igual que arriba: los 2 tramos auto-ramp (piso + puente, main Z4 sin
    // calentamiento) van en metros → 0 s; el único par con tiempo es el escalar
    // previo del main.
    const zones = zoneDurationsOf(a);
    const withTime = zones.filter((z) => z.durationSeconds > 0);
    expect(withTime).toHaveLength(1);
    expect(withTime[0]).toEqual({ zoneCode: "Z4", durationSeconds: 1800 });
  });
});

/* -------------------------------------------------------------------------- */
/* disciplineLoadsOf — reparto de carga por disciplina en un BRICK             */
/* -------------------------------------------------------------------------- */

import { disciplineLoadsOf } from "./analysis-queries";

/**
 * Un brick (bici→carrera) reparte su carga y sus horas ENTRE las dos
 * disciplinas de sus segmentos (docs/specs/entrenos-complejos/transiciones-bricks.md
 * §3.2). Antes contaba entero como la disciplina de la sesión (ciclismo) y la
 * carrera era invisible. Una sesión mono-disciplina sigue dando UNA entrada
 * idéntica a antes (sin regresión).
 */
describe("disciplineLoadsOf — brick reparte carga/horas por disciplina", () => {
  /** Segmento main duración-based con disciplina propia (Z2 → sin ramp sintética). */
  function mainSeg(opts: {
    id: string;
    position: number;
    disciplineCode: string | null;
    durationSeconds: number;
  }): SessionSegmentSummary {
    return {
      id: opts.id,
      position: opts.position,
      segment_kind: "main",
      // Workout Z2 con structure mono-zona duración-based: la rampa no añade
      // tramos (main Z2), y el bloque aporta duración de fallback.
      workout: {
        id: nextBlockIdFor(opts.id),
        description: `main ${opts.id}`,
        structure: {
          version: 1,
          steps: [
            { type: "interval", duration_s: opts.durationSeconds, target: { zone: "Z2" } },
          ],
        },
        block: {
          id: nextBlockIdFor(opts.id),
          zone_code: "Z2",
          disc_code: opts.disciplineCode ?? "ciclismo",
          obj_name: null,
          target_duration_seconds: opts.durationSeconds,
          target_volume_meters: null,
        },
      } as unknown as WorkoutSummary,
      custom_description: null,
      duration_seconds: opts.durationSeconds,
      volume_meters: null,
      notes: null,
      discipline_code: opts.disciplineCode,
    };
  }

  // Ids de bloque estables por segmento (no importan al reparto por disciplina).
  let blockCounter = 1000;
  function nextBlockIdFor(_id: string): number {
    return blockCounter++;
  }

  /** Sesión brick bici→carrera: main bici 60' + transición (hereda) + main carrera 15'. */
  function brickSession(): SessionSummary {
    return {
      id: "sess-brick",
      name: "Brick bici→carrera",
      notes: null,
      total_duration_estimate_s: null,
      discipline: { id: 3, code: "ciclismo", name: "Ciclismo" },
      segments: [
        // Calentamiento Z1 suave: suprime el piso auto-ramp (deja el reparto
        // limpio y determinista). Hereda ciclismo (no declara disciplina).
        {
          id: "wu",
          position: 0,
          segment_kind: "warmup",
          workout: {
            id: nextBlockIdFor("wu"),
            description: "calentamiento",
            structure: {
              version: 1,
              steps: [{ type: "interval", duration_s: 600, target: { zone: "Z1" } }],
            },
            block: {
              id: nextBlockIdFor("wu"),
              zone_code: "Z1",
              disc_code: "ciclismo",
              obj_name: null,
              target_duration_seconds: 600,
              target_volume_meters: null,
            },
          } as unknown as WorkoutSummary,
          custom_description: null,
          duration_seconds: 600,
          volume_meters: null,
          notes: null,
          discipline_code: null,
        },
        mainSeg({ id: "bike", position: 1, disciplineCode: "ciclismo", durationSeconds: 3600 }),
        // Transición: no declara disciplina → hereda ciclismo (la líder).
        {
          id: "t2",
          position: 2,
          segment_kind: "transition",
          workout: null,
          custom_description: "Transición bici→carrera",
          duration_seconds: 120,
          volume_meters: null,
          notes: null,
          discipline_code: null,
        },
        mainSeg({ id: "run", position: 3, disciplineCode: "carrera", durationSeconds: 900 }),
      ],
    };
  }

  it("bici→carrera: la carga cae en AMBAS disciplinas (no todo a bici)", () => {
    const a = assignment({ session: brickSession() });
    const loads = disciplineLoadsOf(a);
    const byCode = Object.fromEntries(loads.map((d) => [d.disciplineCode, d]));

    expect(Object.keys(byCode).sort()).toEqual(["carrera", "ciclismo"]);
    // Ciclismo = warmup heredado (600) + main bici (3600) + transición
    // heredada (120) = 4320 s.
    expect(byCode["ciclismo"].duration_s).toBe(4320);
    // Carrera VISIBLE = 900 s (antes TODO se contaba como ciclismo).
    expect(byCode["carrera"].duration_s).toBe(900);
  });

  it("mono-disciplina: UNA entrada con la disciplina de la sesión (no regresión)", () => {
    // baseSession() es natación pura (todos los segmentos heredan natacion).
    const a = assignment();
    const loads = disciplineLoadsOf(a);
    expect(loads).toHaveLength(1);
    expect(loads[0].disciplineCode).toBe("natacion");
    // La misma carga que la cuenta única (segmentos efectivos), aquí atribuida a natación.
    const l = cargaSemanal(a);
    expect(loads[0].volume_m).toBe(l.volume_m);
    expect(loads[0].duration_s).toBe(l.duration_s);
  });

  it("workout simple (sin sesión): la disciplina del bloque, una entrada", () => {
    const a = assignment({
      session: null,
      session_id: null,
      workout_id: 1,
      workout: {
        id: 1,
        description: "rodaje",
        structure: null,
        block: {
          id: 1,
          zone_code: "Z2",
          disc_code: "ciclismo",
          obj_name: null,
          target_duration_seconds: 5400,
          target_volume_meters: null,
        },
      } as unknown as WorkoutSummary,
    });
    const loads = disciplineLoadsOf(a);
    expect(loads).toHaveLength(1);
    expect(loads[0].disciplineCode).toBe("ciclismo");
    expect(loads[0].duration_s).toBe(5400);
  });
});

/* -------------------------------------------------------------------------- */
/* getMicrocycleSuggestions — degradación ante fallo de fetchPeriodizationById */
/* -------------------------------------------------------------------------- */

describe("getMicrocycleSuggestions — degradación ante fallo de fetchPeriodizationById", () => {
  beforeEach(() => {
    fetchPeriodizationById.mockReset();
  });

  /**
   * Regresión directa de bugfix/periodizacion-404-fetchperiodizationbyid-q1:
   * `fetchPeriodizationById` ahora LANZA ante un error real de Postgres (antes
   * devolvía `null`). Esta llamada vive dentro del `Promise.all` de
   * `app/(app)/periodization/[id]/page.tsx`, JUNTO a otras ~16 promesas — la
   * page YA resolvió y validó la periodización por su cuenta antes de ese
   * Promise.all, así que un fallo aquí (segunda lectura, redundante, solo
   * para sugerencias) NO debe tirar la página entera a error.tsx.
   */
  it("no lanza y devuelve [] si fetchPeriodizationById lanza (Postgres 57014 u otro)", async () => {
    fetchPeriodizationById.mockRejectedValue(
      new Error("[fetchPeriodizationById] query1a (periodización + atleta): timeout"),
    );
    await expect(getMicrocycleSuggestions("per-1")).resolves.toEqual([]);
  });

  it("devuelve [] si fetchPeriodizationById resuelve null (el plan no existe)", async () => {
    fetchPeriodizationById.mockResolvedValue(null);
    await expect(getMicrocycleSuggestions("per-1")).resolves.toEqual([]);
  });
});
