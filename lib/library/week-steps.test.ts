import { describe, it, expect } from "vitest";
import {
  buildPeldanoWeekRows,
  buildLadderSavePayload,
  nextPeldanoNumber,
  blankPeldanoWeekRow,
  type RawPeldano,
  type PeldanoWeekRow,
} from "./week-steps";

/** Azúcar: peldaño crudo (rejilla) sin rampa semanal. */
function peldano(id: number, idx: number, text: string, weekSteps: RawPeldano["week_steps"] = []): RawPeldano {
  return { id, idx, text, peldano_locked: false, week_steps: weekSteps };
}

describe("buildPeldanoWeekRows", () => {
  it("mapea un peldaño sin rampa a semanas vacías (caso normal: la mayoría no tienen rampa)", () => {
    const rows = buildPeldanoWeekRows([peldano(101, 1, "8x200Z4 r=30\"")]);
    expect(rows).toEqual([
      { workoutId: 101, peldano: 1, peldano_locked: false, final: "8x200Z4 r=30\"", week1: "", week2: "", week3: "" },
    ]);
  });

  it("coloca cada week_step en su columna por week_in_meso, sin importar el orden de llegada", () => {
    const rows = buildPeldanoWeekRows([
      peldano(101, 1, "8x200Z4 r=30\"", [
        { id: 1, week_in_meso: 3, description: "7x200Z4 r=30\"" },
        { id: 2, week_in_meso: 1, description: "5x200Z4 r=45\"" },
      ]),
    ]);
    expect(rows[0]).toEqual({
      workoutId: 101,
      peldano: 1,
      peldano_locked: false,
      final: "8x200Z4 r=30\"",
      week1: "5x200Z4 r=45\"",
      week2: "", // sin fila en workout_week_steps -> vacío, no error
      week3: "7x200Z4 r=30\"",
    });
  });

  it("una rampa parcial (solo semana 2, p.ej.) deja las otras dos vacías", () => {
    const rows = buildPeldanoWeekRows([
      peldano(101, 1, "1600Z4", [{ id: 5, week_in_meso: 2, description: "1200Z4" }]),
    ]);
    expect(rows[0]!.week1).toBe("");
    expect(rows[0]!.week2).toBe("1200Z4");
    expect(rows[0]!.week3).toBe("");
  });

  it("preserva peldano_locked y el orden de entrada (ya viene ordenado por variation_index)", () => {
    const raw: RawPeldano[] = [
      { id: 1, idx: 1, text: "a", peldano_locked: true, week_steps: [] },
      { id: 2, idx: 2, text: "b", peldano_locked: false, week_steps: [] },
    ];
    const rows = buildPeldanoWeekRows(raw);
    expect(rows.map((r) => r.peldano)).toEqual([1, 2]);
    expect(rows[0]!.peldano_locked).toBe(true);
    expect(rows[1]!.peldano_locked).toBe(false);
  });

  it("celda sin peldaños -> tabla vacía", () => {
    expect(buildPeldanoWeekRows([])).toEqual([]);
  });
});

describe("buildLadderSavePayload", () => {
  const row = (over: Partial<PeldanoWeekRow>): PeldanoWeekRow => ({
    workoutId: 1,
    peldano: 1,
    peldano_locked: false,
    final: "8x200Z4 r=30\"",
    week1: "",
    week2: "",
    week3: "",
    ...over,
  });

  it("un peldaño sin rampa envía las 3 semanas vacías (el servidor las ignora, no borra nada nuevo)", () => {
    const payload = buildLadderSavePayload([row({})]);
    expect(payload).toEqual([
      {
        peldano: 1,
        text: "8x200Z4 r=30\"",
        weeks: [
          { week_in_meso: 1, text: "" },
          { week_in_meso: 2, text: "" },
          { week_in_meso: 3, text: "" },
        ],
      },
    ]);
  });

  it("incluye las 3 semanas SIEMPRE (vacías o no) para que el servidor pueda reconciliar borrados", () => {
    const payload = buildLadderSavePayload([
      row({ week1: "5x200Z4 r=45\"", week2: "", week3: "7x200Z4 r=30\"" }),
    ]);
    expect(payload[0]!.weeks).toEqual([
      { week_in_meso: 1, text: "5x200Z4 r=45\"" },
      { week_in_meso: 2, text: "" },
      { week_in_meso: 3, text: "7x200Z4 r=30\"" },
    ]);
  });

  it("recorta espacios en FINAL y en cada semana", () => {
    const payload = buildLadderSavePayload([row({ final: "  1600Z4  ", week1: "  1200Z4  " })]);
    expect(payload[0]!.text).toBe("1600Z4");
    expect(payload[0]!.weeks[0]!.text).toBe("1200Z4");
  });

  it("un peldaño con FINAL vacío se descarta ENTERO — igual que hoy, sin rampa asociada", () => {
    const payload = buildLadderSavePayload([
      row({ peldano: 1, final: "" , week1: "esto no debería enviarse" }),
      row({ peldano: 2, final: "1600Z4" }),
    ]);
    expect(payload).toHaveLength(1);
    expect(payload[0]!.peldano).toBe(2);
  });

  it("FINAL en blanco (solo espacios) también se descarta", () => {
    expect(buildLadderSavePayload([row({ final: "   " })])).toEqual([]);
  });

  it("celda sin filas -> payload vacío", () => {
    expect(buildLadderSavePayload([])).toEqual([]);
  });
});

describe("nextPeldanoNumber", () => {
  it("1 sobre una tabla vacía", () => {
    expect(nextPeldanoNumber([])).toBe(1);
  });

  it("max+1 aunque los peldaños no estén en orden", () => {
    const rows = buildPeldanoWeekRows([peldano(1, 3, "a"), peldano(2, 1, "b"), peldano(3, 7, "c")]);
    expect(nextPeldanoNumber(rows)).toBe(8);
  });
});

describe("blankPeldanoWeekRow", () => {
  it("crea una fila nueva sin guardar (workoutId=0) con las 4 columnas vacías", () => {
    expect(blankPeldanoWeekRow(5)).toEqual({
      workoutId: 0,
      peldano: 5,
      peldano_locked: false,
      final: "",
      week1: "",
      week2: "",
      week3: "",
    });
  });
});
