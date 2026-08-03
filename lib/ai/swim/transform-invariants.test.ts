/**
 * Tests de los INVARIANTES de la transformación
 * (`lib/ai/swim/transform-invariants.ts`).
 *
 * Este fichero es el candado del contrato que el coach pidió con sus palabras:
 * "me vas a cambiar este entreno … MANTENIENDO EL OBJETIVO". Cubre los cuatro
 * invariantes (volumen, zona objetivo, arquitectura de sets, material por
 * segmento), cuándo se relajan porque el coach lo pidió, y la lectura de esa
 * intención desde el texto libre.
 *
 * Todo PURO: sin LLM, sin red, sin BD.
 */

import { describe, it, expect } from "vitest";

import {
  architectureSignature,
  checkTransformInvariants,
  equipmentUsed,
  parseTransformIntent,
  volumeToleranceM,
  zoneVolumeM,
} from "@/lib/ai/swim/transform-invariants";
import type { SwimEquipment, WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/** 400Z1 + 8x100Z4 (r=20") + 200Z1 = 1400 m, 800 m en Z4. */
function baseWorkout(equipment?: SwimEquipment[]): WorkoutStructure {
  return {
    version: 1,
    pool_length_m: 25,
    steps: [
      { type: "interval", distance_m: 400, target: { zone: "Z1" }, stroke: "crol" },
      {
        type: "repeat",
        reps: 8,
        children: [
          {
            type: "interval",
            distance_m: 100,
            target: { zone: "Z4" },
            stroke: "crol",
            ...(equipment ? { equipment } : {}),
          },
          { type: "rest", duration_s: 20 },
        ],
      },
      { type: "interval", distance_m: 200, target: { zone: "Z1" }, stroke: "crol" },
    ],
  };
}

const NEUTRAL_INTENT = parseTransformIntent("hazlo con pull y palas manteniendo el objetivo");

/* -------------------------------------------------------------------------- */
/* Firma de arquitectura                                                       */
/* -------------------------------------------------------------------------- */

describe("architectureSignature", () => {
  it("captura repeticiones, distancias y zonas", () => {
    expect(architectureSignature(baseWorkout())).toBe(
      "400m@Z1+8x(100m@Z4+r)+200m@Z1",
    );
  });

  it("IGNORA material, estilo, modo y send-off (lo que la transformación cambia)", () => {
    const withGear = baseWorkout(["pull_buoy", "palas"]);
    // mismo esqueleto, distinto material y send-off
    const repeat = withGear.steps[1] as unknown as {
      children: Array<Record<string, unknown>>;
    };
    repeat.children[0].send_off_s = 95;
    repeat.children[0].mode = "brazada";
    expect(architectureSignature(withGear)).toBe(architectureSignature(baseWorkout()));
  });

  it("SÍ cambia si cambian las repeticiones o las distancias", () => {
    const other: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", distance_m: 200, target: { zone: "Z4" } },
            { type: "rest", duration_s: 20 },
          ],
        },
      ],
    };
    expect(architectureSignature(other)).not.toBe(architectureSignature(baseWorkout()));
  });
});

describe("equipmentUsed / zoneVolumeM", () => {
  it("recoge el material de las hojas anidadas", () => {
    expect([...equipmentUsed(baseWorkout(["palas"]))]).toEqual(["palas"]);
    expect(equipmentUsed(baseWorkout()).size).toBe(0);
  });

  it("multiplica el volumen por las repeticiones", () => {
    expect(zoneVolumeM(baseWorkout(), "Z4")).toBe(800);
    expect(zoneVolumeM(baseWorkout(), "Z1")).toBe(600);
  });
});

describe("volumeToleranceM", () => {
  it("suelo de una piscina, y 2% en entrenos largos", () => {
    expect(volumeToleranceM(1000, 25)).toBe(25);
    expect(volumeToleranceM(3000, 25)).toBe(60);
    expect(volumeToleranceM(1000, 50)).toBe(50);
  });
});

/* -------------------------------------------------------------------------- */
/* Intención                                                                   */
/* -------------------------------------------------------------------------- */

describe("parseTransformIntent — qué pidió realmente el coach", () => {
  it("lee el material pedido", () => {
    const i = parseTransformIntent("hazlo con pull-buoy y palas manteniendo el objetivo");
    expect(i.addsEquipment).toEqual(expect.arrayContaining(["pull_buoy", "palas"]));
    expect(i.removesEquipment).toBe(false);
    // Y NO relaja ningún invariante: "manteniendo el objetivo" es literal.
    expect(i.changesVolume).toBe(false);
    expect(i.changesZone).toBe(false);
    expect(i.changesArchitecture).toBe(false);
  });

  it("'sin material' quita, no añade", () => {
    const i = parseTransformIntent("pásalo a sin material");
    expect(i.removesEquipment).toBe(true);
    expect(i.addsEquipment).toEqual([]);
  });

  it("lee el estilo pedido", () => {
    expect(parseTransformIntent("pásalo a espalda los 200").changesStroke).toBe("espalda");
    expect(parseTransformIntent("todo en braza").changesStroke).toBe("braza");
  });

  it("relaja el volumen solo si lo pide", () => {
    expect(parseTransformIntent("hazlo más corto").changesVolume).toBe(true);
    expect(parseTransformIntent("con palas").changesVolume).toBe(false);
  });

  it("relaja la arquitectura solo si lo pide", () => {
    expect(parseTransformIntent("pásalo a 4x200").changesArchitecture).toBe(true);
    expect(parseTransformIntent("hazlo continuo").changesArchitecture).toBe(true);
    expect(parseTransformIntent("con aletas").changesArchitecture).toBe(false);
  });

  it("relaja la zona solo si lo pide", () => {
    expect(parseTransformIntent("hazlo más suave").changesZone).toBe(true);
    expect(parseTransformIntent("con snorkel").changesZone).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Verificación de invariantes                                                 */
/* -------------------------------------------------------------------------- */

describe("checkTransformInvariants", () => {
  const common = {
    baseStructure: baseWorkout(),
    baseMainZone: "Z4",
    poolLengthM: 25,
  };

  it("mismo entreno con material aplicado por segmento → todo OK", () => {
    const report = checkTransformInvariants({
      ...common,
      nextStructure: baseWorkout(["pull_buoy", "palas"]),
      intent: NEUTRAL_INTENT,
      nextSegmentTexts: ["400Z1", '8x100Z4 r=20"', "200Z1"],
    });
    expect(report.ok).toBe(true);
    expect(report.violations).toEqual([]);
  });

  it("VOLUMEN: recortar por su cuenta es una violación", () => {
    const shorter = baseWorkout(["palas"]);
    shorter.steps[0] = { type: "interval", distance_m: 100, target: { zone: "Z1" } };
    const report = checkTransformInvariants({
      ...common,
      nextStructure: shorter,
      intent: NEUTRAL_INTENT,
    });
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toMatch(/volumen total cambió/i);
    // El mensaje lleva el número al que hay que volver: es el feedback del reintento.
    expect(report.violations.join(" ")).toContain("1400");
  });

  it("VOLUMEN: dentro de la tolerancia de redondeo a piscina, pasa", () => {
    const rounded = baseWorkout(["palas"]);
    rounded.steps[2] = { type: "interval", distance_m: 225, target: { zone: "Z1" } };
    const report = checkTransformInvariants({
      ...common,
      nextStructure: rounded,
      intent: NEUTRAL_INTENT,
    });
    expect(report.checks.find((c) => c.id === "volumen")?.ok).toBe(true);
  });

  it("VOLUMEN: si el coach pidió cambiarlo, el invariante queda relajado", () => {
    const shorter = baseWorkout();
    shorter.steps[0] = { type: "interval", distance_m: 100, target: { zone: "Z1" } };
    const report = checkTransformInvariants({
      ...common,
      nextStructure: shorter,
      intent: parseTransformIntent("hazlo más corto, con palas"),
    });
    const check = report.checks.find((c) => c.id === "volumen")!;
    expect(check.ok).toBe(true);
    expect(check.relaxed).toBe(true);
  });

  it("ZONA: quedarse sin volumen en la zona objetivo es una violación", () => {
    const wrongZone: WorkoutStructure = JSON.parse(JSON.stringify(baseWorkout()));
    const rep = wrongZone.steps[1] as { children: Array<{ target?: { zone: string } }> };
    rep.children[0].target = { zone: "Z3" };
    const report = checkTransformInvariants({
      ...common,
      nextStructure: wrongZone,
      intent: NEUTRAL_INTENT,
    });
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toMatch(/sin volumen en la zona objetivo Z4/i);
  });

  it("ARQUITECTURA: reagrupar 8x100 en 4x200 sin pedirlo es una violación", () => {
    const regrouped: WorkoutStructure = {
      version: 1,
      pool_length_m: 25,
      steps: [
        { type: "interval", distance_m: 400, target: { zone: "Z1" } },
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", distance_m: 200, target: { zone: "Z4" } },
            { type: "rest", duration_s: 20 },
          ],
        },
        { type: "interval", distance_m: 200, target: { zone: "Z1" } },
      ],
    };
    const report = checkTransformInvariants({
      ...common,
      nextStructure: regrouped,
      intent: NEUTRAL_INTENT,
    });
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toMatch(/arquitectura de sets cambió/i);
  });

  it("ARQUITECTURA: si el coach pidió otra estructura, se relaja", () => {
    const regrouped: WorkoutStructure = {
      version: 1,
      pool_length_m: 25,
      steps: [
        { type: "interval", distance_m: 400, target: { zone: "Z1" } },
        {
          type: "repeat",
          reps: 4,
          children: [
            {
              type: "interval",
              distance_m: 200,
              target: { zone: "Z4" },
              equipment: ["palas"],
              mode: "brazada",
            },
            { type: "rest", duration_s: 20 },
          ],
        },
        { type: "interval", distance_m: 200, target: { zone: "Z1" } },
      ],
    };
    const report = checkTransformInvariants({
      ...common,
      nextStructure: regrouped,
      intent: parseTransformIntent("pásalo a 4x200 con palas"),
    });
    expect(report.checks.find((c) => c.id === "arquitectura")?.relaxed).toBe(true);
    // Volumen, zona y material siguen exigiéndose: solo se relajó la forma.
    expect(report.ok).toBe(true);
  });

  it("MATERIAL: pedirlo y no ponerlo en equipment[] es una violación", () => {
    const report = checkTransformInvariants({
      ...common,
      nextStructure: baseWorkout(), // sin material
      intent: NEUTRAL_INTENT,
    });
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toMatch(/pull_buoy.*no aparece|palas.*no aparece/i);
  });

  it("MATERIAL: escribirlo como PALABRA en la notación es una violación", () => {
    const report = checkTransformInvariants({
      ...common,
      nextStructure: baseWorkout(["pull_buoy", "palas"]),
      intent: NEUTRAL_INTENT,
      nextSegmentTexts: ["400Z1", '8x100Z4 con palas r=20"'],
    });
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toMatch(/como palabra dentro de la notación/i);
  });

  it("MATERIAL: 'sin material' y sigue habiendo → violación", () => {
    const report = checkTransformInvariants({
      ...common,
      nextStructure: baseWorkout(["palas"]),
      intent: parseTransformIntent("hazlo sin material"),
    });
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toMatch(/SIN material/i);
  });

  it("informa de TODAS las violaciones a la vez (el reintento las necesita juntas)", () => {
    const broken: WorkoutStructure = {
      version: 1,
      pool_length_m: 25,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [{ type: "interval", distance_m: 200, target: { zone: "Z3" } }],
        },
      ],
    };
    const report = checkTransformInvariants({
      ...common,
      nextStructure: broken,
      intent: NEUTRAL_INTENT,
    });
    // volumen + zona + arquitectura + material
    expect(report.violations.length).toBe(4);
  });
});
