/**
 * Las respuestas del entrenador del 22-oct-2026 a las dudas de lectura de su
 * TrainingPeaks de sep-oct, con SUS literales. Cada bloque cita la respuesta;
 * el porqué está en el código que cita (`parser.ts`, `vocabulario-natacion.ts`,
 * `structure.ts`, `sesion-sin-texto.ts`).
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { rodajeDeSesionSinTexto } from "@/lib/workouts/sesion-sin-texto";
import { stringifyStructure } from "@/lib/workouts/stringify";
import type { Step } from "@/lib/workouts/structure";
import { GLOSARIO, traduceSigla } from "@/lib/workouts/vocabulario-natacion";
import { matchDrillsInText } from "@/lib/ai/swim/technique-drills";

const nado = (t: string) => parseWorkoutDescription(t, "natacion");
const metros = (t: string, d: "natacion" | "carrera" | "ciclismo" = "natacion") =>
  summarizeWorkload(parseWorkoutDescription(t, d).structure!);

function hojas(steps: readonly Step[]): Step[] {
  return steps.flatMap((s) => (s.children ? hojas(s.children) : [s]));
}

describe("1 · «variado(s)» = contenido libre: cuenta la zona y la distancia", () => {
  it("`10x300 variados en Z1` = 10×300 en Z1 con la nota «variado»", () => {
    const r = nado("10x300 variados en Z1");
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps).toEqual([
      { type: "repeat", reps: 10, children: [{ type: "interval", distance_m: 300, target: { zone: "Z1" }, note: "variado" }] },
    ]);
  });
  it("`9x300 variado` sin zona escrita: la pieza va muda (hereda la de la celda)", () => {
    const r = nado("9x300 variado");
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps)).toEqual([{ type: "interval", distance_m: 300, note: "variado" }]);
  });
  it("`6x200/20\"Z1 variado` dentro de una sesión", () => {
    const r = nado('6x200/20"Z1 variado 200Z1');
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps)[0]).toMatchObject({ distance_m: 200, target: { zone: "Z1" }, note: "variado" });
  });
  it("está en el glosario como CONTENIDO, no como ejercicio de técnica", () => {
    expect(traduceSigla("VARIADO")).toEqual({ sigla: "VARIADO", etiqueta: "variado", clase: "contenido" });
    expect(matchDrillsInText("6x200 variado")).toEqual([]);
  });
});

describe("2 y 4 · SUB, OND, SUB OND, REM, N1BZO: siglas suyas, en el glosario y en el repertorio", () => {
  it("`2x 4x25/30\" SUB OND` se lee entero, con la marca en la nota", () => {
    const r = nado('2x 4x25/30" SUB OND 200z1 respc3/c5');
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps)[0]).toMatchObject({ distance_m: 25, note: "SUB OND" });
  });
  it("`8x100/10\" AL N1BZO` — N1BZO no es N1BZ", () => {
    const r = nado('8x100/10" AL N1BZO');
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps)[0]).toMatchObject({ distance_m: 100, equipment: ["aletas"], note: "N1BZO" });
    expect(matchDrillsInText("8x100 N1BZO").map((d) => d.id)).toEqual(["un_brazo_el_otro"]);
    expect(matchDrillsInText("8x100 N1BZ").map((d) => d.id)).toEqual(["un_brazo"]);
  });
  it("`25 REM - 75 Z1` dentro de un 100: remada + Z1", () => {
    const r = nado('8x100/10" TUBO pa 25 REM - 75 Z1');
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps).slice(0, 2)).toEqual([
      { type: "interval", distance_m: 25, equipment: ["snorkel", "palas"], note: "REM" },
      { type: "interval", distance_m: 75, equipment: ["snorkel", "palas"], target: { zone: "Z1" } },
    ]);
  });
  it("las siglas traducidas", () => {
    expect(traduceSigla("SUB")?.etiqueta).toBe("subacuático");
    expect(traduceSigla("OND")?.etiqueta).toBe("ondulación");
    expect(traduceSigla("SUB OND")?.etiqueta).toBe("ondulación subacuática");
    expect(traduceSigla("REM")?.etiqueta).toBe("remada");
    expect(traduceSigla("N1BZO")?.etiqueta).toBe("nado a un brazo, el otro");
    for (const s of ["SUB", "OND", "SUB OND", "REM", "N1BZO"]) expect(traduceSigla(s)?.clase, s).toBe("ejercicio");
  });
});

describe("3 · `2X `/`3x ` con espacio repite TODO el bloque", () => {
  it("`2X 8x75 … 8x25 … 200/20\" TUBO pa` = 2 × (8x75 + 8x25 + 200)", () => {
    const r = nado('2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa');
    expect(r.structure!.steps).toHaveLength(1);
    expect(r.structure!.steps[0]).toMatchObject({ type: "repeat", reps: 2 });
    expect(metros('2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa').total_distance_m).toBe(2 * (600 + 200 + 200));
  });
  it("la escalera de carrera `3x 1'30Z6/1'30 1'15 Z6/1'15 1' Z6/1' 45\"Z6/45\"` se repite entera", () => {
    const t = `20'Z1 6x30" PROG /1'30" ---- 3x 1'30Z6/1'30 1'15 Z6/1'15 1' Z6/1' 45"Z6/45" ---- 10'Z1`;
    const r = parseWorkoutDescription(t, "carrera");
    expect(r.status).toBe("parsed");
    const esc = r.structure!.steps[2]!;
    expect(esc).toMatchObject({ type: "repeat", reps: 3 });
    expect(esc.children!.filter((s) => s.type === "interval").map((s) => s.duration_s)).toEqual([90, 75, 60, 45]);
  });
  it("el alcance acaba en `------`: `2x 4x100/15\"Z4 4x50/30\"Z6 100 Z1 ------ 200Z1`", () => {
    const r = nado('2x 4x100/15"Z4 4x50/30"Z6 100 Z1 ------ 200Z1');
    expect(r.structure!.steps).toHaveLength(2);
    expect(r.structure!.steps[0]).toMatchObject({ type: "repeat", reps: 2 });
    expect(r.structure!.steps[1]).toEqual({ type: "interval", distance_m: 200, target: { zone: "Z1" } });
  });
  it("con UNA sola serie detrás, nada cambia: `3x 10x100` = `3x10x100`", () => {
    expect(nado("3x 10x100 Z1").structure).toEqual(nado("3x10x100 Z1").structure);
  });
  it("con `+` él ya escribió cómo se encadena: `2x 1000 + 2x500 Z1` sigue igual", () => {
    expect(metros("2x 1000 + 2x500 Z1").total_distance_m).toBe(3000);
  });
});

describe("5 · `PROG 1-3 (Z1-Z2)` = progresión en grupos de tres, de Z1 a Z2", () => {
  it("va al repeat como `entre_zonas` y la pieza no se aplana a una zona", () => {
    const r = nado('8x50/10" PROG 1-3 (Z1-Z2)');
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps).toEqual([
      {
        type: "repeat",
        reps: 8,
        children: [{ type: "interval", distance_m: 50 }, { type: "rest", duration_s: 10 }],
        progression: { kind: "entre_zonas", over_reps: 3, from_zone: "Z1", to_zone: "Z2" },
      },
    ]);
  });
  it("se escribe y se vuelve a leer igual", () => {
    const s = nado('8x50/10" PROG 1-3 (Z1-Z2)').structure!;
    const texto = stringifyStructure(s, "natacion");
    expect(texto).toContain("PROG 1-3 (Z1-Z2)");
    expect(nado(texto).structure).toEqual(s);
  });
  it("`prog 1-4` sin zonas sigue siendo autorregulada", () => {
    expect(nado('8x50/10" prog 1-4').structure!.steps[0]!.progression).toEqual({ kind: "autorregulada", over_reps: 4 });
  });
});

describe("6 · alternancias en bucle", () => {
  it("`6x100/10\" 3Z1-1EST` = Z1 Z1 Z1 EST Z1 Z1 (lo que no completa el patrón, sigue el bucle)", () => {
    const r = nado('6x100/10" 3Z1-1EST');
    expect(r.status).toBe("parsed");
    const piezas = hojas(r.structure!.steps).filter((s) => s.type === "interval");
    // 3 repeticiones Z1 (una pieza en un repeat de 3), EST, y 2 Z1 (un repeat de 2)
    expect(r.structure!.steps.map((s) => (s.type === "repeat" ? `${s.reps}x` : s.stroke ?? s.type))).toEqual([
      "3x",
      "estilos",
      "rest",
      "2x",
    ]);
    expect(piezas.map((p) => p.target?.zone ?? p.stroke)).toEqual(["Z1", "estilos", "Z1"]);
    expect(metros('6x100/10" 3Z1-1EST').total_distance_m).toBe(600);
  });
  it("`10x100/20\" 2-Z1 2-AL 50 ESP/50Z1 … 2-5CL PROG/5CLZ1` = cinco grupos de dos", () => {
    const t = '10x100/20" 2-Z1 2-AL 50 ESP/50Z1 2-AL 50 PN LAT/50 PROG 2-RESP C3-C5 2-5CL PROG/5CLZ1';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps.map((s) => s.reps)).toEqual([2, 2, 2, 2, 2]);
    expect(metros(t).total_distance_m).toBe(1000);
  });
  it("`12x50 12,5 X- 37,5 Z1` = dentro de cada 50, 12,5 m a estilos y 37,5 en Z1", () => {
    const r = nado('12x50/10" 12,5 X- 37,5 Z1');
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps).slice(0, 2)).toEqual([
      { type: "interval", distance_m: 12.5, stroke: "estilos" },
      { type: "interval", distance_m: 37.5, target: { zone: "Z1" } },
    ]);
  });
  it("`4M-4ESP-4BZ` detrás NO está dictado: no pone mariposa en la pieza de Z1, queda a medias y literal", () => {
    const r = nado('12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ');
    expect(r.status).toBe("partial");
    const z1 = hojas(r.structure!.steps).find((s) => s.target?.zone === "Z1")!;
    expect(z1.stroke).toBeUndefined();
    expect(z1.note).toBe("4M-4ESP-4BZ");
  });
});

describe("7 · los tres recobros: tres ejercicios, «4 recobro …» = 4 de cada", () => {
  it("`12x50/10\" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado`", () => {
    const t = '12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps.map((s) => s.reps)).toEqual([4, 4, 4]);
    expect(r.structure!.steps.map((s) => s.children![0]!.note)).toEqual([
      "recobro tocando cabeza",
      "recobro tocando agua",
      "recobro brazo estirado",
    ]);
    for (const s of r.structure!.steps) expect(s.children![0]).toMatchObject({ distance_m: 25, mode: "tecnica" });
    expect(metros(t).total_distance_m).toBe(600);
  });
  it("si las cuentas no suman las repeticiones, no se adivina", () => {
    expect(nado('12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua').status).not.toBe("parsed");
  });
  it("están en el repertorio del escritor y en el glosario", () => {
    expect(matchDrillsInText("4x50 recobro tocando cabeza, recobro tocando agua y recobro brazo estirado").map((d) => d.id)).toEqual([
      "recobro_tocando_cabeza",
      "recobro_tocando_agua",
      "recobro_brazo_estirado",
    ]);
    expect(GLOSARIO.filter((g) => g.sigla.startsWith("RECOBRO")).map((g) => g.clase)).toEqual(["ejercicio", "ejercicio", "ejercicio"]);
  });
});

describe("b · «en circuito» es el lugar: solo nota", () => {
  it("`3x5' en progresion en circuito` (bici) se lee entero", () => {
    const r = parseWorkoutDescription("3x5' en progresion en circuito", "ciclismo");
    expect(r.status).toBe("parsed");
    expect(hojas(r.structure!.steps)[0]!.target?.modifier).toContain("en circuito");
    expect(hojas(r.structure!.steps)[0]!.target?.zone).toBeUndefined();
  });
});

describe("8 · sesión de TrainingPeaks sin texto = rodaje en Z1 por su duración", () => {
  it("`Road Cycling` 2 h sin descripción → 120' Z1, sin distancia", () => {
    const r = rodajeDeSesionSinTexto({ discipline: "ciclismo", descripcion: "", duracionPlanificadaH: 2 });
    expect(r!.structure.steps).toEqual([{ type: "interval", duration_s: 7200, target: { zone: "Z1" } }]);
    expect(r!.notacion).toBe("120'Z1");
  });
  it("`Running` 0,7167 h (43') → 43' Z1; la distancia que TP rellena no se usa", () => {
    const r = rodajeDeSesionSinTexto({ discipline: "carrera", descripcion: "  ", duracionPlanificadaH: 0.716666666666667 });
    expect(r!.duracionS).toBe(2580);
    expect(r!.structure.steps[0]!.distance_m).toBeUndefined();
  });
  it("su notación se lee igual que la estructura", () => {
    const r = rodajeDeSesionSinTexto({ discipline: "carrera", descripcion: "", duracionPlanificadaH: 1.3025 })!;
    expect(parseWorkoutDescription(r.notacion, "carrera").structure).toEqual(r.structure);
  });
  it("con texto, en nado o sin duración: no aplica", () => {
    expect(rodajeDeSesionSinTexto({ discipline: "carrera", descripcion: "45'Z1", duracionPlanificadaH: 0.75 })).toBeNull();
    expect(rodajeDeSesionSinTexto({ discipline: "natacion", descripcion: "", duracionPlanificadaH: 1 })).toBeNull();
    expect(rodajeDeSesionSinTexto({ discipline: "ciclismo", descripcion: "", duracionPlanificadaH: null })).toBeNull();
  });
});
