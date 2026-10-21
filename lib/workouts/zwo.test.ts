/**
 * Tests del generador `.zwo` (lib/workouts/zwo.ts).
 *
 * Cubre lo que pide el encargo:
 *  - un `.zwo` de referencia comparado CARÁCTER A CARÁCTER para una sesión con
 *    repeticiones ANIDADAS (IntervalsT canónico + repeat expandido + rampas
 *    Warmup/Cooldown),
 *  - los casos de DEGRADACIÓN: sin estructura, natación, y paso sin equivalente
 *    (intervalo por distancia).
 */

import { describe, it, expect } from "vitest";

import { buildZwo, workoutStructureToZwo, zwoFilename } from "@/lib/workouts/zwo";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* 1. Referencia char-a-char: sesión de bici con repeticiones anidadas        */
/* -------------------------------------------------------------------------- */

describe("buildZwo — referencia char-a-char (repeticiones anidadas)", () => {
  it("emite el XML exacto para warmup-ramp + IntervalsT + repeat expandido + cooldown-ramp", () => {
    const steps: Step[] = [
      // Primer paso, rampa ascendente Z1→Z3 → <Warmup>.
      { type: "ramp", duration_s: 600, ramp_from: { zone: "Z1" }, ramp_to: { zone: "Z3" } },
      // [interval, rest] por tiempo → <IntervalsT> canónico.
      {
        type: "repeat",
        reps: 4,
        children: [
          { type: "interval", duration_s: 60, target: { zone: "Z5" } },
          { type: "rest", duration_s: 60, target: { zone: "Z1" } },
        ],
      },
      // 3 hijos → no canónico → se EXPANDE (2 vueltas en secuencia).
      {
        type: "repeat",
        reps: 2,
        children: [
          { type: "interval", duration_s: 30, target: { zone: "Z6" } },
          { type: "rest", duration_s: 15, target: { zone: "Z1" } },
          { type: "interval", duration_s: 30, target: { zone: "Z6" } },
        ],
      },
      // Último paso, rampa descendente Z2→Z1 → <Cooldown>.
      { type: "ramp", duration_s: 300, ramp_from: { zone: "Z2" }, ramp_to: { zone: "Z1" } },
    ];

    const result = buildZwo({
      name: "Test Bike",
      description: "Sesión dura.",
      discipline: "ciclismo",
      steps,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Centro de la banda de cada zona de BICI (ZONAS_POR_DEPORTE desde el
    // 21-oct-2026): Z1 0,665 · Z2 0,755 · Z3 0,88 · Z5 1,125 · Z6 1,26.
    const expected =
      `<workout_file>\n` +
      `    <author>Entrenos Online</author>\n` +
      `    <name>Test Bike</name>\n` +
      `    <description>Sesión dura.</description>\n` +
      `    <sportType>bike</sportType>\n` +
      `    <tags/>\n` +
      `    <workout>\n` +
      `        <Warmup Duration="600" PowerLow="0.665" PowerHigh="0.88"/>\n` +
      `        <IntervalsT Repeat="4" OnDuration="60" OffDuration="60" OnPower="1.125" OffPower="0.665"/>\n` +
      `        <SteadyState Duration="30" Power="1.26"/>\n` +
      `        <SteadyState Duration="15" Power="0.665"/>\n` +
      `        <SteadyState Duration="30" Power="1.26"/>\n` +
      `        <SteadyState Duration="30" Power="1.26"/>\n` +
      `        <SteadyState Duration="15" Power="0.665"/>\n` +
      `        <SteadyState Duration="30" Power="1.26"/>\n` +
      `        <Cooldown Duration="300" PowerLow="0.755" PowerHigh="0.665"/>\n` +
      `    </workout>\n` +
      `</workout_file>\n`;

    expect(result.xml).toBe(expected);
    expect(result.structuredSteps).toBe(4);
    expect(result.degradedSteps).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Degradación: paso sin equivalente limpio (intervalo por distancia)      */
/* -------------------------------------------------------------------------- */

describe("buildZwo — degradación de pasos sin equivalente `.zwo`", () => {
  it("estructura lo que puede y manda los pasos por DISTANCIA a la descripción como texto", () => {
    const steps: Step[] = [
      { type: "interval", duration_s: 900, target: { zone: "Z2" } }, // estructurable
      {
        type: "repeat",
        reps: 6,
        children: [
          { type: "interval", distance_m: 400, target: { zone: "Z4" } }, // por distancia
          { type: "rest", duration_s: 60, target: { zone: "Z1" } },
        ],
      },
      { type: "interval", duration_s: 600, target: { zone: "Z1" } }, // estructurable
    ];

    const result = buildZwo({
      name: "Series 400",
      description: "Fondo con cambios.",
      discipline: "carrera",
      steps,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Lo estructurable va en <workout>.
    expect(result.structuredSteps).toBe(2);
    expect(result.degradedSteps).toBe(1);
    expect(result.xml).toContain(`<SteadyState Duration="900" Power="0.88"/>`);
    expect(result.xml).toContain(`<SteadyState Duration="600" Power="0.73"/>`);
    // El repeat por distancia NO se estructura (no hay OnDuration inventado).
    expect(result.xml).not.toContain("IntervalsT");
    // …y la <description> es SU TEXTO Y NADA MÁS (§5, encargo del 2026-08-28:
    // «la notación tal cual»). Antes se le apilaba debajo un bloque generado
    // con esos pasos re-escritos («— Pasos sin estructura… —» + `6x 400m @ Z4`);
    // se quitó porque su notación ya los lleva escritos con SUS palabras, y
    // decirlo dos veces —la segunda con las nuestras— no es informar.
    expect(result.xml).toContain("<description>Fondo con cambios.</description>");
    expect(result.xml).not.toContain("Pasos sin estructura");
    expect(result.xml).not.toContain("6x 400m @ Z4");
    // sportType de carrera.
    expect(result.xml).toContain("<sportType>run</sportType>");
  });

  it("cuando NINGÚN paso es estructurable (todo por distancia) NO emite `.zwo`", () => {
    const steps: Step[] = [
      {
        type: "repeat",
        reps: 6,
        children: [
          { type: "interval", distance_m: 400, target: { zone: "Z4" } },
          { type: "rest", duration_s: 60, target: { zone: "Z1" } },
        ],
      },
    ];
    const result = buildZwo({ name: "Todo distancia", discipline: "carrera", steps });
    expect(result).toEqual({ ok: false, reason: "no-structurable-steps" });
  });

  it("un interval de trabajo SIN zona resoluble se degrada (no inventa intensidad)", () => {
    const steps: Step[] = [
      { type: "interval", duration_s: 300, target: { zone: "ZX" } }, // zona inexistente
      { type: "interval", duration_s: 300, target: { zone: "Z3" } }, // válida
    ];
    const result = buildZwo({ name: "x", discipline: "ciclismo", steps });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.structuredSteps).toBe(1);
    expect(result.degradedSteps).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Natación: nunca `.zwo`                                                   */
/* -------------------------------------------------------------------------- */

describe("buildZwo — natación va como texto, nunca `.zwo`", () => {
  it("devuelve reason 'swim' aunque los pasos sean por tiempo", () => {
    const steps: Step[] = [
      { type: "interval", duration_s: 300, target: { zone: "Z3" }, stroke: "crol" },
    ];
    const result = buildZwo({ name: "Nado", discipline: "natacion", steps });
    expect(result).toEqual({ ok: false, reason: "swim" });
  });

  it("workoutStructureToZwo prioriza 'swim' incluso con estructura válida", () => {
    const structure: WorkoutStructure = {
      version: 1,
      pool_length_m: 25,
      steps: [{ type: "interval", distance_m: 100, target: { zone: "Z3" }, stroke: "crol" }],
    };
    const result = workoutStructureToZwo(structure, {
      name: "Nado",
      description: "Técnica",
      discipline: "natacion",
    });
    expect(result).toEqual({ ok: false, reason: "swim" });
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Sin estructura / inválida                                               */
/* -------------------------------------------------------------------------- */

describe("buildZwo / workoutStructureToZwo — sin estructura", () => {
  it("steps vacío → reason 'empty'", () => {
    expect(buildZwo({ name: "x", discipline: "ciclismo", steps: [] })).toEqual({
      ok: false,
      reason: "empty",
    });
  });

  it("structure null → reason 'empty'", () => {
    expect(
      workoutStructureToZwo(null, { name: "x", discipline: "ciclismo" }),
    ).toEqual({ ok: false, reason: "empty" });
  });

  it("structure inválida → reason 'empty'", () => {
    expect(
      workoutStructureToZwo({ foo: "bar" }, { name: "x", discipline: "carrera" }),
    ).toEqual({ ok: false, reason: "empty" });
  });

  it("structure válida con 0 pasos → reason 'empty'", () => {
    const structure: WorkoutStructure = { version: 1, steps: [] };
    expect(
      workoutStructureToZwo(structure, { name: "x", discipline: "ciclismo" }),
    ).toEqual({ ok: false, reason: "empty" });
  });
});

/* -------------------------------------------------------------------------- */
/* 5. workoutStructureToZwo — camino feliz + XML escaping + filename          */
/* -------------------------------------------------------------------------- */

describe("workoutStructureToZwo — integración desde structure cruda", () => {
  it("genera `.zwo` desde una structure válida de bici", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 1200, target: { zone: "Z3" } },
      ],
    };
    const result = workoutStructureToZwo(structure, {
      name: "Rodaje",
      description: "Z3 sostenido",
      discipline: "ciclismo",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.xml).toContain(`<SteadyState Duration="1200" Power="0.88"/>`);
  });
});

describe("escapeXml + zwoFilename", () => {
  it("escapa caracteres XML en name y description", () => {
    const result = buildZwo({
      name: "A & B <x>",
      description: 'Con "comillas" y <tags>',
      discipline: "ciclismo",
      steps: [{ type: "interval", duration_s: 300, target: { zone: "Z2" } }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.xml).toContain("<name>A &amp; B &lt;x&gt;</name>");
    expect(result.xml).toContain(
      "<description>Con &quot;comillas&quot; y &lt;tags&gt;</description>",
    );
  });

  it("zwoFilename produce un slug seguro", () => {
    expect(zwoFilename('Series 4x30" Z5')).toBe("series-4x30-z5.zwo");
    expect(zwoFilename("Natación técnica")).toBe("natacion-tecnica.zwo");
    expect(zwoFilename("")).toBe("entreno.zwo");
  });
});
