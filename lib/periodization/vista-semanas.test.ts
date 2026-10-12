import { describe, expect, it } from "vitest";

import {
  ordenarSesionesDelDia,
  resumenDeLoHecho,
  semanaActivaPorDefecto,
  semanasVaciasPorDelante,
} from "./vista-semanas";

describe("ordenarSesionesDelDia", () => {
  it("ordena por hora y deja al final las que no la tienen, estables", () => {
    const dia = [
      { id: "nat", scheduled_time: "19:30:00" },
      { id: "sin1", scheduled_time: null },
      { id: "car", scheduled_time: "07:30:00" },
      { id: "fue", scheduled_time: "14:00:00" },
      { id: "sin2", scheduled_time: null },
    ];
    expect(ordenarSesionesDelDia(dia).map((s) => s.id)).toEqual(["car", "fue", "nat", "sin1", "sin2"]);
    // No muta la entrada.
    expect(dia[0]!.id).toBe("nat");
  });
});

describe("resumenDeLoHecho", () => {
  it("con actividad emparejada: duración, distancia y TSS de la actividad", () => {
    const r = resumenDeLoHecho(
      { status: "completed", actual_tss: 20 },
      { moving_time_s: 1859, distance_m: 6330, tss: 26 },
    );
    expect(r).toEqual({ tipo: "hecho", texto: "30'59\" · 6,3 km · 26 TSS" });
  });

  it("la actividad sin TSS usa el TSS apuntado por el entrenador, y sin nada no inventa", () => {
    expect(resumenDeLoHecho({ status: "completed", actual_tss: 22 }, { moving_time_s: 2178, distance_m: null, tss: null })?.texto).toBe(
      "36'18\" · 22 TSS",
    );
    expect(resumenDeLoHecho({ status: "planned" }, { moving_time_s: null, distance_m: null, tss: null })?.texto).toBe("Hecho");
  });

  it("sin actividad: el estado manda", () => {
    expect(resumenDeLoHecho({ status: "completed", actual_tss: 49.6 })).toEqual({ tipo: "hecho", texto: "Hecho · 50 TSS" });
    expect(resumenDeLoHecho({ status: "completed", actual_tss: null })).toEqual({ tipo: "hecho", texto: "Hecho" });
    expect(resumenDeLoHecho({ status: "skipped" })).toEqual({ tipo: "saltado", texto: "Saltado" });
    expect(resumenDeLoHecho({ status: "planned" })).toBeNull();
  });
});

describe("semanasVaciasPorDelante", () => {
  const semanas = [
    { id: "s1", week_start: "2026-09-28", entrenos: 9 },
    { id: "s2", week_start: "2026-10-05", entrenos: 12 },
    { id: "s3", week_start: "2026-10-12", entrenos: 0 },
    { id: "s4", week_start: "2026-10-19", entrenos: 0 },
    { id: "s5", week_start: "2026-10-26", entrenos: 0 },
  ];

  it("las vacías dentro de las próximas N semanas y la última con entrenos antes de ellas", () => {
    const r = semanasVaciasPorDelante(semanas, 2, "2026-10-12");
    expect(r.vacias.map((s) => s.id)).toEqual(["s3", "s4"]);
    expect(r.base).toEqual({ id: "s2", week_start: "2026-10-05", entrenos: 12 });
  });

  it("las vividas no cuentan, aunque estén vacías", () => {
    const r = semanasVaciasPorDelante(
      [
        { id: "v", week_start: "2026-10-05", entrenos: 0 },
        { id: "c", week_start: "2026-10-12", entrenos: 3 },
      ],
      2,
      "2026-10-14",
    );
    expect(r.vacias).toEqual([]);
    expect(r.base).toBeNull();
  });

  it("sin semana con entrenos antes, no hay base que duplicar", () => {
    const r = semanasVaciasPorDelante([{ id: "a", week_start: "2026-10-12", entrenos: 0 }], 2, "2026-10-12");
    expect(r.vacias.map((s) => s.id)).toEqual(["a"]);
    expect(r.base).toBeNull();
  });
});

describe("semanaActivaPorDefecto", () => {
  const semanas = [
    { id: "a", week_start: "2026-10-05" },
    { id: "b", week_start: "2026-10-12" },
    { id: "c", week_start: "2026-10-19" },
  ];
  it("la en curso; si no, la primera futura; si todo pasó, la última", () => {
    expect(semanaActivaPorDefecto(semanas, "2026-10-14")).toBe("b");
    expect(semanaActivaPorDefecto(semanas, "2026-09-01")).toBe("a");
    expect(semanaActivaPorDefecto(semanas, "2027-01-01")).toBe("c");
    expect(semanaActivaPorDefecto([], "2026-10-14")).toBeNull();
  });
});
