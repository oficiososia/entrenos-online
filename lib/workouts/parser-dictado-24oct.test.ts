/**
 * Las respuestas del entrenador del 24-oct-2026 a las dudas de lectura que
 * quedaron el 22-oct, con SUS literales (sesiones de natación de sep-oct de su
 * TrainingPeaks). Cada bloque cita la respuesta; el porqué está en el código
 * que cita (`parser.ts`, `vocabulario-natacion.ts`, `sesion-sin-texto.ts`).
 */
import { describe, expect, it } from "vitest";

import { libreDeSesionPlanificada } from "@/lib/importacion-tp/planificadas-al-calendario";
import { parseTrainingPeaksPaste } from "@/lib/workouts/import-trainingpeaks";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { NOTA_NADO_LIBRE, nadoLibreDeSuDuracion, sesionPorSuDuracion } from "@/lib/workouts/sesion-sin-texto";
import type { Step } from "@/lib/workouts/structure";
import { traduceSigla } from "@/lib/workouts/vocabulario-natacion";

const nado = (t: string) => parseWorkoutDescription(t, "natacion");
const metros = (t: string) => summarizeWorkload(nado(t).structure!).total_distance_m;

function hojas(steps: readonly Step[]): Step[] {
  return steps.flatMap((s) => (s.children ? hojas(s.children) : [s]));
}

describe("1 · `2x ` sin línea de guiones: el `100Z1` del final TAMBIÉN entra en la repetición", () => {
  it("`2x 4x50/15\" Z6 500 Z4 100Z1` = 2 × (4x50 + 500 + 100)", () => {
    const r = nado('2x 4x50/15" Z6 500 Z4 100Z1');
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps).toHaveLength(1);
    expect(r.structure!.steps[0]).toMatchObject({ type: "repeat", reps: 2 });
    expect(r.structure!.steps[0]!.children!.at(-1)).toEqual({ type: "interval", distance_m: 100, target: { zone: "Z1" } });
    expect(metros('2x 4x50/15" Z6 500 Z4 100Z1')).toBe(2 * (200 + 500 + 100));
  });
  it("`4x 2x50/30\" Z6 200Z5/40\" 50/10\" Z1`: el 50 Z1 es de cada vuelta", () => {
    const r = nado('4x 2x50/30" Z6 200Z5/40" 50/10" Z1');
    expect(r.structure!.steps).toHaveLength(1);
    expect(metros('4x 2x50/30" Z6 200Z5/40" 50/10" Z1')).toBe(4 * (100 + 200 + 50));
  });
});

describe("2 · `1-M/BZ/ESP` en un 75 = 25 de cada estilo, en la misma repetición", () => {
  it("`2X 8x75/15\" 1-Z1 1-M/BZ/ESP 8x25/10\" 1-PN OND 1-PN PROG 200/20\" TUBO pa` se lee entero", () => {
    const t = '2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    const serie75 = r.structure!.steps[0]!.children![0]!;
    expect(serie75.children!.filter((s) => s.type === "interval")).toEqual([
      { type: "interval", distance_m: 75, target: { zone: "Z1" } },
      { type: "interval", distance_m: 25, stroke: "mariposa" },
      { type: "interval", distance_m: 25, stroke: "braza" },
      { type: "interval", distance_m: 25, stroke: "espalda" },
    ]);
    expect(metros(t)).toBe(2 * (600 + 200 + 200));
  });
  it("`6x100/10\" AL pa 1- M/ESP/BZ/CR …`: cuatro estilos en un 100 = 4 × 25, con su material", () => {
    const r = nado('6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1');
    expect(r.status).toBe("parsed");
    const estilos = hojas(r.structure!.steps).filter((s) => s.stroke);
    expect(estilos.map((s) => [s.distance_m, s.stroke])).toEqual([
      [25, "mariposa"],
      [25, "espalda"],
      [25, "braza"],
      [25, "crol"],
    ]);
    for (const s of estilos) expect(s.equipment).toEqual(["aletas", "palas"]);
  });
  it("la cadena con GUION (`M-ESP-BZ-CR`) no está dictada: sigue en la nota", () => {
    const r = nado('8x100/10" 1/ M-ESP-BZ-CR 1/ Z1');
    expect(hojas(r.structure!.steps).find((s) => s.note === "M-ESP-BZ-CR")).toMatchObject({ distance_m: 100 });
  });
  it("si la distancia no se reparte exacta entre los estilos, no se adivina", () => {
    const r = nado('8x100/10" 1- M/ESP/BZ 1- Z1');
    expect(hojas(r.structure!.steps).some((s) => s.stroke === "mariposa")).toBe(false);
  });
});

describe("3 · el desglose que suma la MITAD se repite hasta completar la repetición", () => {
  it("`8x100/10\" br pa tubo (25 REM-25Z1)` = 8 × ((25 REM + 25 Z1) ×2)", () => {
    const r = nado('8x100/10" br pa tubo (25 REM-25Z1)');
    expect(r.status).toBe("parsed");
    const piezas = hojas(r.structure!.steps).filter((s) => s.type === "interval");
    expect(piezas.map((s) => [s.distance_m, s.note ?? s.target?.zone])).toEqual([
      [25, "REM"],
      [25, "Z1"],
      [25, "REM"],
      [25, "Z1"],
    ]);
    for (const p of piezas) expect(p).toMatchObject({ mode: "brazada", equipment: ["palas", "snorkel"] });
    expect(metros('8x100/10" br pa tubo (25 REM-25Z1)')).toBe(800);
  });
  it("la sesión entera de sep-oct sale `parsed` y mide lo que escribe", () => {
    const t =
      '3x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)';
    expect(nado(t).status).toBe("parsed");
    expect(metros(t)).toBe(300 + 800 + 400 + 800 + 400);
  });
  it("`12x150/15\" 3/50Z1-25ESP 3/25N1BZO-50Z1`: 75 en un 150, también", () => {
    const r = nado('12x150/15" 3/50Z1-25ESP 3/25N1BZO-50Z1');
    expect(r.status).toBe("parsed");
    expect(metros('12x150/15" 3/50Z1-25ESP 3/25N1BZO-50Z1')).toBe(1800);
  });
});

describe("4 · `/10` sin comillas tras una distancia = 10 segundos", () => {
  it("`2x200/10 MAT CRUZ` = 2 × (200 + 10\")", () => {
    const r = nado("2x200/10 MAT CRUZ");
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps)).toEqual([
      { type: "interval", distance_m: 200, equipment: ["palas", "aletas"], note: "MAT CRUZ" },
      { type: "rest", duration_s: 10 },
    ]);
    expect(metros("2x200/10 MAT CRUZ")).toBe(400);
  });
  it("también en la cabecera de una alternancia: `8x50/10 1/PROG Z3 1/Z1`", () => {
    const r = nado("8x50/10 1/PROG Z3 1/Z1");
    expect(hojas(r.structure!.steps).filter((s) => s.type === "rest")).toEqual([
      { type: "rest", duration_s: 10 },
      { type: "rest", duration_s: 10 },
    ]);
  });
  it("fuera del agua el número desnudo sigue siendo lo de siempre (`4x400/200` en carrera = 200 m)", () => {
    const r = parseWorkoutDescription("4x400/200", "carrera");
    expect(hojas(r.structure!.steps)[1]).toEqual({ type: "rest", distance_m: 200 });
  });
  it("lo no dictado no cambia: `8x25/102` (tres cifras) no son segundos", () => {
    const r = nado("8x25/102 PN tabla variando pos.");
    expect(hojas(r.structure!.steps).find((s) => s.type === "rest")?.duration_s).toBeUndefined();
  });
});

describe("5 · `0W`, `open water` y `variiaados` sin más texto = nado libre de su duración", () => {
  it("`0W` y `open water` → aguas abiertas en Z1 de la duración planificada", () => {
    for (const t of ["0W", "open water"]) {
      const r = nadoLibreDeSuDuracion({ discipline: "natacion", descripcion: t, duracionPlanificadaH: 0.75 })!;
      expect(r.structure.steps).toEqual([{ type: "interval", duration_s: 2700, target: { zone: "Z1" }, note: "aguas abiertas" }]);
      expect(r.notacion).toBe("45'Z1 OW");
      expect(r.nota).toBe(NOTA_NADO_LIBRE);
    }
  });
  it("`variiaados` → contenido libre de su duración, sin zona (como cualquier `variado`)", () => {
    const r = nadoLibreDeSuDuracion({ discipline: "natacion", descripcion: "variiaados", duracionPlanificadaH: 1 })!;
    expect(r.structure.steps).toEqual([{ type: "interval", duration_s: 3600, note: "variado" }]);
    expect(r.notacion).toBe("60' variado");
  });
  it("su notación se lee igual que la estructura", () => {
    for (const t of ["0W", "variiaados"]) {
      const r = nadoLibreDeSuDuracion({ discipline: "natacion", descripcion: t, duracionPlanificadaH: 0.5 })!;
      expect(nado(r.notacion).structure).toEqual(r.structure);
    }
  });
  it("con más texto, fuera del agua o sin duración: no aplica; y el lector solo no inventa dosis", () => {
    expect(nadoLibreDeSuDuracion({ discipline: "natacion", descripcion: "0W 2x", duracionPlanificadaH: 1 })).toBeNull();
    expect(nadoLibreDeSuDuracion({ discipline: "carrera", descripcion: "open water", duracionPlanificadaH: 1 })).toBeNull();
    expect(nadoLibreDeSuDuracion({ discipline: "natacion", descripcion: "0W", duracionPlanificadaH: null })).toBeNull();
    expect(nado("0W").status).toBe("unparsed");
  });
  it("`sesionPorSuDuracion` = rodaje sin texto o nado libre, la primera que aplique", () => {
    expect(sesionPorSuDuracion({ discipline: "ciclismo", descripcion: "", duracionPlanificadaH: 2 })!.notacion).toBe("120'Z1");
    expect(sesionPorSuDuracion({ discipline: "natacion", descripcion: "open water", duracionPlanificadaH: 1 })!.notacion).toBe("60'Z1 OW");
  });
  it("`variiaados` dentro de una serie es el `variado` de siempre", () => {
    expect(hojas(nado("9x300 variiaados").structure!.steps)).toEqual([{ type: "interval", distance_m: 300, note: "variado" }]);
  });
  it("en el glosario, como CONTENIDO", () => {
    for (const s of ["0W", "OW", "OPEN WATER"]) expect(traduceSigla(s)).toEqual({ sigla: s, etiqueta: "aguas abiertas", clase: "contenido" });
  });
  it("el pegado de TP y lo planificado al calendario lo convierten por su duración", () => {
    const csv = [`"Title","WorkoutType","WorkoutDescription","PlannedDuration","WorkoutDay"`, `"Swim","Swim","0W","0.75","2026-10-11"`].join("\n");
    const w = parseTrainingPeaksPaste(csv).workouts;
    expect(w).toHaveLength(1);
    expect(w[0]!.warnings).toContain(NOTA_NADO_LIBRE);
    const l = libreDeSesionPlanificada({ workout_day: "2026-10-11", tipo: "Swim", titulo: "Swim", descripcion: "open water", duracion_planificada_h: 0.75 });
    expect(l).toEqual({ ok: true, libre: { fecha: "2026-10-11", texto: "Natación\n45'Z1 OW", duracionS: 2700, distanciaM: null, clase: "natacion", rodaje: false } });
  });
});

describe("6 · `4M-4ESP-4BZ` tras `12,5 X-37,5 Z1` = reparto de las 12 repeticiones por estilo", () => {
  it("`12x50/10\" 12,5 X- 37,5 Z1 4M-4ESP-4BZ` = 4 a mariposa, 4 a espalda, 4 a braza en el tramo de estilos", () => {
    const t = '12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps.map((s) => [s.reps, s.children![0]!.stroke])).toEqual([
      [4, "mariposa"],
      [4, "espalda"],
      [4, "braza"],
    ]);
    for (const g of r.structure!.steps) expect(g.children![1]).toEqual({ type: "interval", distance_m: 37.5, target: { zone: "Z1" } });
    expect(metros(t)).toBe(600);
  });
  it("si las cuentas no suman las repeticiones, no se adivina", () => {
    expect(nado('12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-2BZ').status).not.toBe("parsed");
  });
});

describe("7 · desglose que no completa y no es la mitad: el RESTO en Z1", () => {
  it("`1- 25 SUB/50Z1` en un 100 = 25 SUB + 50 Z1 + 25 Z1", () => {
    const r = nado('6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1');
    const grupo = r.structure!.steps[0]!.children!;
    expect(grupo.slice(5, 8)).toEqual([
      { type: "interval", distance_m: 25, note: "SUB", equipment: ["aletas", "palas"] },
      { type: "interval", distance_m: 50, target: { zone: "Z1" }, equipment: ["aletas", "palas"] },
      { type: "interval", distance_m: 25, target: { zone: "Z1" }, equipment: ["aletas", "palas"] },
    ]);
    expect(metros('6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1')).toBe(600);
  });
  it("con un trozo SIN número detrás (`… - 25 máximo empuje - PROG`) no hay resto: no se completa", () => {
    const r = nado('8x100/10" AL 1/ 25Z1 - 25 PN 1/ 25 recobro brazos estirados - 25 recobro tocando agua - 25 máximo empuje - PROG');
    expect(r.status).toBe("partial");
    expect(hojas(r.structure!.steps).some((s) => s.distance_m === 25 && s.target?.zone === "Z1" && !s.mode && !s.equipment?.length)).toBe(false);
  });
  it("un tercio o un cuarto (`25 rem - 25 prog` en un 200) no está dictado: queda como estaba", () => {
    expect(nado('4x200/15" br tubo pa (25 rem - 25 prog)').status).toBe("unparsed");
  });
});
