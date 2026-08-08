import { describe, expect, it } from "vitest";

import { loadOf, zoneDurationsOf } from "./analysis-queries";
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
 * el viejo debe desaparecer del todo. Antes de este fix `zoneDurationsOf` /
 * `loadOf` leían `a.session.segments` en crudo, así que el coach veía un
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
    // Exactamente un calentamiento: 3 segmentos, no 4 (SUSTITUYE, no añade).
    expect(zones).toHaveLength(3);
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
    expect(zoneDurationsOf(a)).toHaveLength(3);
  });

  it("override vaciado (array vacío) elimina el calentamiento del reparto", () => {
    const a = assignment({
      override_warmup_session_id: "wu-vacio",
      override_warmup_session: session([]),
    });

    expect(secondsInZone(a, "Z1")).toBe(10 * 60); // solo la vuelta a la calma
    expect(zoneDurationsOf(a)).toHaveLength(2);
  });
});

describe("loadOf — override de calentamiento / vuelta a la calma", () => {
  it("sin override: suma los segmentos de la sesión (regresión)", () => {
    expect(loadOf(assignment())).toEqual({
      volume_m: 800 + 1500 + 400,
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
    expect(loadOf(a)).toEqual({
      volume_m: 400 + 1500 + 400,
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

    const zones = zoneDurationsOf(a);
    expect(zones).toHaveLength(1);
    expect(zones[0]).toEqual({ zoneCode: "Z4", durationSeconds: 1800 });
  });

  it("sin structure: comportamiento escalar previo (no regresión)", () => {
    const a = assignment({
      session: mainSession({
        zoneCode: "Z4",
        durationSeconds: 1800,
        structure: null,
      }),
    });
    const zones = zoneDurationsOf(a);
    expect(zones).toHaveLength(1);
    expect(zones[0]).toEqual({ zoneCode: "Z4", durationSeconds: 1800 });
  });
});
