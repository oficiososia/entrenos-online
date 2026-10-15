import { describe, expect, it } from "vitest";

import { buscarAsignacion, indiceDeSemanas, type BloqueDeSemanas } from "./indice-de-semanas";
import type { AssignmentRow, MicrocycleRow } from "./queries";

function asignacion(id: string, microcycle_id: string): AssignmentRow {
  return { id, microcycle_id, scheduled_date: "2026-10-26" } as AssignmentRow;
}

function semana(id: string, week_start: string, assignments: AssignmentRow[] = []): MicrocycleRow {
  return { id, week_start, notes: null, target_tss: null, microcycle_type: null, assignments };
}

const BLOQUES: BloqueDeSemanas[] = [
  {
    id: "b2",
    start_date: "2026-11-09",
    end_date: "2026-11-29",
    microcycles: [semana("s3", "2026-11-09"), semana("s4", "2026-11-16")],
  },
  {
    id: "b1",
    start_date: "2026-10-19",
    end_date: "2026-11-08",
    microcycles: [semana("s1", "2026-10-19"), semana("s2", "2026-10-26", [asignacion("a1", "s2")])],
  },
];

describe("indiceDeSemanas", () => {
  it("ordena las semanas por fecha a través de los bloques, aunque lleguen desordenados", () => {
    expect(indiceDeSemanas(BLOQUES).semanas.map((s) => s.id)).toEqual(["s1", "s2", "s3", "s4"]);
  });

  it("numera las semanas del plan desde 1 en ese orden", () => {
    const { numeroEnElPlan } = indiceDeSemanas(BLOQUES);
    expect([...numeroEnElPlan.entries()]).toEqual([
      ["s1", 1],
      ["s2", 2],
      ["s3", 3],
      ["s4", 4],
    ]);
  });

  it("da la semana dentro de su bloque, contando desde el inicio del bloque", () => {
    const { semanaEnElBloque } = indiceDeSemanas(BLOQUES);
    expect(semanaEnElBloque.get("s1")).toBe(1);
    expect(semanaEnElBloque.get("s2")).toBe(2);
    expect(semanaEnElBloque.get("s3")).toBe(1);
    expect(semanaEnElBloque.get("s4")).toBe(2);
  });

  it("una semana que empieza antes que su bloque cuenta como la 1ª, nunca 0 ni negativa", () => {
    const { semanaEnElBloque } = indiceDeSemanas([
      { id: "b", start_date: "2026-10-21", end_date: "2026-11-01", microcycles: [semana("s", "2026-10-19")] },
    ]);
    expect(semanaEnElBloque.get("s")).toBe(1);
  });

  it("sin bloques no hay semanas", () => {
    const i = indiceDeSemanas([]);
    expect(i.semanas).toEqual([]);
    expect(i.numeroEnElPlan.size).toBe(0);
  });
});

describe("buscarAsignacion", () => {
  it("encuentra la asignación en la semana que la tenga", () => {
    expect(buscarAsignacion(BLOQUES, "a1")?.id).toBe("a1");
  });

  it("null si ya no está (borrada en otro sitio)", () => {
    expect(buscarAsignacion(BLOQUES, "no-existe")).toBeNull();
  });
});
