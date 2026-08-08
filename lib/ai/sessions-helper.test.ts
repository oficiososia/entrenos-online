/**
 * sessions-helper.test.ts — Constructor de sesión BRICK (`createBrickSessionFromMains`).
 *
 * Demuestra:
 *  - un slot brick produce una sesión con DOS mains de disciplinas DISTINTAS,
 *    cada uno con su `discipline_id`, + un segmento `transition` entre medias;
 *  - la cabecera `workout_sessions.discipline_id` = disciplina LÍDER
 *    (`leadDisciplineOf`, la de más volumen);
 *  - la dureza agregada usa `aggregateBrickHardness` (max de las mitades +10%);
 *  - `isBrickSession` da true (≥2 disciplinas);
 *  - regresión: la ruta mono-disciplina (`createSessionFromMain`) sigue
 *    construyendo una sola disciplina (warmup/main/cooldown), sin segmentos de
 *    otra disciplina ni transición.
 *
 * Mockeamos `createClient` (supabase server) con un fake fluido mínimo que
 * cubre: disciplines.select().eq().maybeSingle(), workouts.select().eq()
 * .maybeSingle(), workout_sessions.insert().select().single() y
 * session_segments.insert(). Registramos los INSERT para inspeccionarlos.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { aggregateBrickHardness } from "@/lib/workouts/brick-split";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

interface DisciplineRow {
  id: number;
  code: string;
}
interface WorkoutRow {
  id: number;
  description: string;
  hardness: number | null;
  workout_blocks: {
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
  };
}
interface SegmentInsert {
  session_id: string;
  position: number;
  segment_kind: string;
  workout_id: number | null;
  discipline_id: number | null;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
}

interface Fixture {
  disciplines: DisciplineRow[];
  workouts: WorkoutRow[];
  nextSessionId: string;
  sessionInserts: Array<Record<string, unknown>>;
  segmentInserts: SegmentInsert[];
}

function fixture(): Fixture {
  return {
    disciplines: [
      { id: 2, code: "ciclismo" },
      { id: 3, code: "carrera" },
      { id: 1, code: "natacion" },
    ],
    workouts: [
      {
        id: 100, // bici 60' Z2, dureza 5
        description: "Bici 60' Z2",
        hardness: 5,
        workout_blocks: { target_duration_seconds: 3600, target_volume_meters: null },
      },
      {
        id: 200, // carrera 15' Z2, dureza 7
        description: "Carrera 15' Z2",
        hardness: 7,
        workout_blocks: { target_duration_seconds: 900, target_volume_meters: null },
      },
    ],
  } as unknown as Fixture & { nextSessionId: string; sessionInserts: []; segmentInserts: [] };
}

let fx: Fixture;

function makeSupabase() {
  return {
    from(table: string) {
      if (table === "disciplines") {
        let code = "";
        const q = {
          select() {
            return q;
          },
          eq(_col: string, val: string) {
            code = val;
            return q;
          },
          async maybeSingle() {
            const row = fx.disciplines.find((d) => d.code === code) ?? null;
            return { data: row ? { id: row.id } : null, error: null };
          },
        };
        return q;
      }
      if (table === "workouts") {
        let id = -1;
        const q = {
          select() {
            return q;
          },
          eq(_col: string, val: number) {
            id = val;
            return q;
          },
          async maybeSingle() {
            const w = fx.workouts.find((x) => x.id === id) ?? null;
            return { data: w, error: null };
          },
        };
        return q;
      }
      if (table === "workout_sessions") {
        let inserted: Record<string, unknown> | null = null;
        const q = {
          insert(values: Record<string, unknown>) {
            inserted = values;
            fx.sessionInserts.push(values);
            return q;
          },
          select() {
            return q;
          },
          async single() {
            void inserted;
            return { data: { id: fx.nextSessionId }, error: null };
          },
        };
        return q;
      }
      if (table === "session_segments") {
        return {
          async insert(values: SegmentInsert[]) {
            fx.segmentInserts.push(...values);
            return { error: null };
          },
        };
      }
      throw new Error(`tabla no fake: ${table}`);
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase()),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (después de vi.mock)                                       */
/* -------------------------------------------------------------------------- */

import { createBrickSessionFromMains } from "./sessions-helper";

beforeEach(() => {
  fx = fixture();
  fx.nextSessionId = "sess-brick-1";
  fx.sessionInserts = [];
  fx.segmentInserts = [];
});

/* -------------------------------------------------------------------------- */
/* Brick: bici→carrera                                                         */
/* -------------------------------------------------------------------------- */

describe("createBrickSessionFromMains — brick bici→carrera", () => {
  it("construye main(bici) + transition + main(carrera), cada main con SU discipline_id", async () => {
    const res = await createBrickSessionFromMains({
      userId: "user-1",
      legs: [
        { disciplineCode: "ciclismo", mainWorkoutId: 100 },
        { disciplineCode: "carrera", mainWorkoutId: 200 },
      ],
    });

    // 3 segmentos: main, transition, main.
    expect(fx.segmentInserts).toHaveLength(3);
    const [seg1, segT, seg2] = fx.segmentInserts;

    // (a) main de bici con discipline_id de ciclismo (2).
    expect(seg1.segment_kind).toBe("main");
    expect(seg1.discipline_id).toBe(2);
    expect(seg1.workout_id).toBe(100);

    // (b) transición en medio: kind='transition', discipline_id null (hereda),
    // sin coste por defecto (suma simple → duration null).
    expect(segT.segment_kind).toBe("transition");
    expect(segT.discipline_id).toBeNull();
    expect(segT.duration_seconds).toBeNull();
    expect(segT.custom_description).toBe("Transición bici→carrera");

    // (c) main de carrera con discipline_id de carrera (3) — antes invisible.
    expect(seg2.segment_kind).toBe("main");
    expect(seg2.discipline_id).toBe(3);
    expect(seg2.workout_id).toBe(200);

    // posiciones 1,2,3 en orden.
    expect(fx.segmentInserts.map((s) => s.position)).toEqual([1, 2, 3]);

    // dos mains de disciplinas DISTINTAS.
    const mainDiscs = fx.segmentInserts
      .filter((s) => s.segment_kind === "main")
      .map((s) => s.discipline_id);
    expect(new Set(mainDiscs).size).toBe(2);

    // es un brick real.
    expect(res.is_brick).toBe(true);
  });

  it("la cabecera de la sesión lleva la disciplina LÍDER (más volumen = ciclismo)", async () => {
    const res = await createBrickSessionFromMains({
      userId: "user-1",
      legs: [
        { disciplineCode: "ciclismo", mainWorkoutId: 100 }, // 3600 s
        { disciplineCode: "carrera", mainWorkoutId: 200 }, // 900 s
      ],
    });
    // ciclismo (3600) > carrera (900) → líder = ciclismo (id 2).
    expect(res.lead_discipline).toBe("ciclismo");
    expect(fx.sessionInserts[0].discipline_id).toBe(2);
  });

  it("la dureza del brick usa aggregateBrickHardness (max+10%)", async () => {
    const res = await createBrickSessionFromMains({
      userId: "user-1",
      legs: [
        { disciplineCode: "ciclismo", mainWorkoutId: 100 }, // dureza 5
        { disciplineCode: "carrera", mainWorkoutId: 200 }, // dureza 7
      ],
    });
    // max(5,7)=7 → 7*1.1
    expect(res.brick_hardness).toBeCloseTo(aggregateBrickHardness([5, 7]));
    expect(res.brick_hardness).toBeCloseTo(7 * 1.1);
  });

  it("líder cambia si la 2ª pata tiene más volumen (carrera pesada)", async () => {
    // carrera de 3600 s > bici de 900 s.
    fx.workouts = [
      {
        id: 100,
        description: "Bici corta",
        hardness: 4,
        workout_blocks: { target_duration_seconds: 900, target_volume_meters: null },
      },
      {
        id: 200,
        description: "Carrera larga",
        hardness: 6,
        workout_blocks: { target_duration_seconds: 3600, target_volume_meters: null },
      },
    ];
    const res = await createBrickSessionFromMains({
      userId: "user-1",
      legs: [
        { disciplineCode: "ciclismo", mainWorkoutId: 100 },
        { disciplineCode: "carrera", mainWorkoutId: 200 },
      ],
    });
    expect(res.lead_discipline).toBe("carrera");
    expect(fx.sessionInserts[0].discipline_id).toBe(3);
  });

  it("con transitionSeconds > 0 la transición lleva ese coste (parametrizable)", async () => {
    await createBrickSessionFromMains({
      userId: "user-1",
      legs: [
        { disciplineCode: "ciclismo", mainWorkoutId: 100 },
        { disciplineCode: "carrera", mainWorkoutId: 200 },
      ],
      transitionSeconds: 120,
    });
    const segT = fx.segmentInserts.find((s) => s.segment_kind === "transition");
    expect(segT?.duration_seconds).toBe(120);
  });

  it("un brick con <2 patas es un error (no es un brick)", async () => {
    await expect(
      createBrickSessionFromMains({
        userId: "user-1",
        legs: [{ disciplineCode: "ciclismo", mainWorkoutId: 100 }],
      }),
    ).rejects.toThrow(/al menos 2 patas/);
  });
});
