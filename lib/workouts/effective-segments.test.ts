import { describe, expect, it } from "vitest";

import { effectiveSegments } from "./effective-segments";
import { AUTO_RAMP_SOURCE } from "./warmup-ramp";
import type { WorkoutStructure } from "./structure";

/** Segmento de prueba: lo mínimo (segment_kind + position) más un `id` marcador. */
interface Seg {
  id: string;
  segment_kind: string;
  position: number;
}

/** Segmento rampeable: además de lo mínimo, lleva estructura y origen. */
interface RampSeg extends Seg {
  structure?: WorkoutStructure | null;
  source?: string | null;
}

/** Estructura de un solo tramo en la zona dada (metros). */
function zoneStruct(zone: string, distance_m = 100): WorkoutStructure {
  return { version: 1, steps: [{ type: "interval", distance_m, target: { zone } }] };
}

/** Sesión base típica: calentamiento → principal → vuelta a la calma. */
function baseSegments(): Seg[] {
  return [
    { id: "wu", segment_kind: "warmup", position: 0 },
    { id: "main", segment_kind: "main", position: 1 },
    { id: "cd", segment_kind: "cooldown", position: 2 },
  ];
}

const kinds = (segs: readonly Seg[]) => segs.map((s) => s.segment_kind);
const ids = (segs: readonly Seg[]) => segs.map((s) => s.id);
const countKind = (segs: readonly Seg[], kind: string) =>
  segs.filter((s) => s.segment_kind === kind).length;

describe("effectiveSegments — (a) sin override: regresión", () => {
  it("devuelve los mismos segmentos, ordenados por position", () => {
    const base = baseSegments();
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
    });
    expect(ids(eff)).toEqual(["wu", "main", "cd"]);
    expect(kinds(eff)).toEqual(["warmup", "main", "cooldown"]);
    // Objetos intactos (camino rápido): mismas referencias, sin renumerar.
    expect(eff).toEqual(base);
  });

  it("ordena por position aunque el base venga desordenado", () => {
    const base: Seg[] = [
      { id: "cd", segment_kind: "cooldown", position: 2 },
      { id: "wu", segment_kind: "warmup", position: 0 },
      { id: "main", segment_kind: "main", position: 1 },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
    });
    expect(ids(eff)).toEqual(["wu", "main", "cd"]);
  });

  it("no muta el array de entrada", () => {
    const base = baseSegments();
    const snapshot = JSON.parse(JSON.stringify(base));
    effectiveSegments({
      base,
      overrideWarmup: [{ id: "ow", segment_kind: "warmup", position: 9 }],
      overrideCooldown: null,
    });
    expect(base).toEqual(snapshot);
  });
});

describe("effectiveSegments — (b) override de calentamiento", () => {
  it("sustituye el warmup por el del override y deja EXACTAMENTE uno", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [{ id: "ow", segment_kind: "warmup", position: 7 }],
      overrideCooldown: null,
    });
    // Un único calentamiento — el del override, NO el del base ("wu").
    expect(countKind(eff, "warmup")).toBe(1);
    const warmups = eff.filter((s) => s.segment_kind === "warmup");
    expect(warmups[0].id).toBe("ow");
    expect(ids(eff)).not.toContain("wu");
    // Principal y vuelta a la calma intactos, en orden global correcto.
    expect(ids(eff)).toEqual(["ow", "main", "cd"]);
  });

  it("re-etiqueta a 'warmup' aunque el segmento del override tenga otro kind", () => {
    // Robustez: da igual cómo esté guardado el segmento interno de la pieza.
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [{ id: "ow", segment_kind: "main", position: 0 }],
      overrideCooldown: null,
    });
    const warmups = eff.filter((s) => s.segment_kind === "warmup");
    expect(warmups.map((s) => s.id)).toEqual(["ow"]);
    expect(countKind(eff, "warmup")).toBe(1);
  });

  it("un override con varios segmentos los coloca todos como calentamiento, primero", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [
        { id: "ow1", segment_kind: "warmup", position: 0 },
        { id: "ow2", segment_kind: "warmup", position: 1 },
      ],
      overrideCooldown: null,
    });
    expect(ids(eff)).toEqual(["ow1", "ow2", "main", "cd"]);
    expect(countKind(eff, "warmup")).toBe(2);
  });

  it("override de calentamiento vacío (array []) elimina el calentamiento", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [],
      overrideCooldown: null,
    });
    expect(countKind(eff, "warmup")).toBe(0);
    expect(ids(eff)).toEqual(["main", "cd"]);
  });
});

describe("effectiveSegments — (c) override de vuelta a la calma", () => {
  it("sustituye el cooldown por el del override y deja EXACTAMENTE uno", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: null,
      overrideCooldown: [{ id: "oc", segment_kind: "cooldown", position: 3 }],
    });
    expect(countKind(eff, "cooldown")).toBe(1);
    const cds = eff.filter((s) => s.segment_kind === "cooldown");
    expect(cds[0].id).toBe("oc");
    expect(ids(eff)).not.toContain("cd");
    // El cooldown efectivo va SIEMPRE al final.
    expect(ids(eff)).toEqual(["wu", "main", "oc"]);
  });

  it("aplica ambos overrides a la vez, warmup primero y cooldown al final", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [{ id: "ow", segment_kind: "warmup", position: 5 }],
      overrideCooldown: [{ id: "oc", segment_kind: "cooldown", position: 9 }],
    });
    expect(ids(eff)).toEqual(["ow", "main", "oc"]);
    expect(countKind(eff, "warmup")).toBe(1);
    expect(countKind(eff, "cooldown")).toBe(1);
  });
});

describe("effectiveSegments — natación: nunca dos calentamientos", () => {
  it("el generador mete su warmup como segmento interno; el override lo sustituye", () => {
    // Sesión de natación con calentamiento interno (kind warmup) + principal.
    const swim: Seg[] = [
      { id: "swim-wu", segment_kind: "warmup", position: 0 },
      { id: "swim-main", segment_kind: "main", position: 1 },
    ];
    const eff = effectiveSegments({
      base: swim,
      overrideWarmup: [{ id: "coach-wu", segment_kind: "warmup", position: 0 }],
      overrideCooldown: null,
    });
    // Exactamente UN calentamiento y es el del coach, no el del generador.
    expect(countKind(eff, "warmup")).toBe(1);
    expect(eff.filter((s) => s.segment_kind === "warmup")[0].id).toBe("coach-wu");
    expect(ids(eff)).toEqual(["coach-wu", "swim-main"]);
  });
});

/* ========================================================================== */
/* (d) Rampa garantizada (fase 0 del arco de calentamientos)                   */
/* ========================================================================== */

const rampKinds = (segs: readonly RampSeg[]) => segs.map((s) => s.segment_kind);
const autoCount = (segs: readonly RampSeg[]) =>
  segs.filter((s) => s.source === AUTO_RAMP_SOURCE).length;
const autoOfKind = (segs: readonly RampSeg[], kind: string) =>
  segs.filter((s) => s.source === AUTO_RAMP_SOURCE && s.segment_kind === kind);

describe("effectiveSegments — rampa: es OPT-IN (no rompe a los llamantes de hoy)", () => {
  it("sin `ramp`, un main Z5 sin puente NO se toca (regresión)", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z5") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z1") },
    ];
    const eff = effectiveSegments({ base, overrideWarmup: null, overrideCooldown: null });
    expect(ids(eff)).toEqual(["wu", "main", "cd"]);
    expect(autoCount(eff)).toBe(0);
  });
});

describe("effectiveSegments — rampa: puente a la zona del main Z4+", () => {
  it("main Z5 con warmup que solo toca Z1 → inserta un puente WARMUP auto ANTES del main", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z5") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z1") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];

    // Hay un warmup sintético (puente) y va justo antes del main.
    const bridges = autoOfKind(eff, "warmup");
    expect(bridges.length).toBe(1);
    const bridgeIdx = eff.findIndex((s) => s.source === AUTO_RAMP_SOURCE);
    const mainIdx = eff.findIndex((s) => s.id === "main");
    expect(bridgeIdx).toBeLessThan(mainIdx);
    // El puente termina tocando la zona del main (Z5) y pasa por Z3.
    const zones = bridges[0].structure!.steps.map((st) => st.target?.zone);
    expect(zones).toContain("Z3");
    expect(zones).toContain("Z5");
    // El warmup real del coach sigue ahí (aditivo, no lo borra).
    expect(ids(eff)).toContain("wu");
  });

  it("main Z2 fácil → no inserta puente (no es alta intensidad)", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z2") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z1") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    expect(autoCount(eff)).toBe(0);
    expect(ids(eff)).toEqual(["wu", "main", "cd"]);
  });

  it("main Z4 pero el warmup YA toca Z3 → no duplica el puente", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: {
        version: 1,
        steps: [
          { type: "interval", distance_m: 200, target: { zone: "Z1" } },
          { type: "interval", distance_m: 100, target: { zone: "Z3" } },
        ],
      } },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z4") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z1") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    expect(autoOfKind(eff, "warmup").length).toBe(0);
  });

  it("usa la zona DECLARADA (block.zone_code) aunque la estructura del main no la lleve", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: null },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { mainZone: "Z6", discipline: "natacion" },
    }) as RampSeg[];
    expect(autoOfKind(eff, "warmup").length).toBe(1);
    const zones = autoOfKind(eff, "warmup")[0].structure!.steps.map((st) => st.target?.zone);
    expect(zones).toContain("Z6");
  });
});

describe("effectiveSegments — rampa: piso de calentamiento", () => {
  it("main Z5 SIN nada suave delante → inserta un piso Z1 al principio", () => {
    const base: RampSeg[] = [
      // El "warmup" no tiene tramo suave (arranca ya en Z3): falta piso.
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z3") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z5") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z1") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    // El PRIMER segmento es un warmup auto con Z1.
    expect(eff[0].source).toBe(AUTO_RAMP_SOURCE);
    expect(eff[0].segment_kind).toBe("warmup");
    expect(eff[0].structure!.steps[0].target?.zone).toBe("Z1");
  });

  it("main sin NINGÚN warmup → inserta piso Z1 antes del main", () => {
    const base: RampSeg[] = [
      { id: "main", segment_kind: "main", position: 0, structure: zoneStruct("Z2") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    expect(eff[0].source).toBe(AUTO_RAMP_SOURCE);
    expect(eff[0].segment_kind).toBe("warmup");
    expect(eff.find((s) => s.id === "main")).toBeDefined();
    // Z2 no es alta intensidad → piso sí, puente no.
    expect(autoOfKind(eff, "warmup").length).toBe(1);
  });
});

describe("effectiveSegments — rampa: cooldown progresivo", () => {
  it("main Z6 con cooldown que corta en seco (no baja) → añade bajada Z2→Z1 al final", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z6") },
      // Cooldown "en seco": solo un tramo Z4, no baja a suave.
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z4") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    const autoCd = autoOfKind(eff, "cooldown");
    expect(autoCd.length).toBe(1);
    // Va al FINAL de todo.
    expect(eff[eff.length - 1].source).toBe(AUTO_RAMP_SOURCE);
    expect(eff[eff.length - 1].segment_kind).toBe("cooldown");
    const zones = autoCd[0].structure!.steps.map((st) => st.target?.zone);
    expect(zones).toContain("Z1");
    expect(zones).toContain("Z2"); // pico Z6 ⇒ baja escalonada
  });

  it("main Z6 con cooldown que YA baja a Z1 → no añade bajada", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z6") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z1") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    expect(autoOfKind(eff, "cooldown").length).toBe(0);
  });

  it("main Z4 (alta pero <Z5) → NO añade bajada de cooldown (solo Z5+)", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z4") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z4") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    expect(autoOfKind(eff, "cooldown").length).toBe(0);
  });
});

describe("effectiveSegments — rampa: idempotencia y renumeración", () => {
  it("aplicar la rampa dos veces no duplica los segmentos sintéticos", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z3") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z6") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z4") },
    ];
    const once = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    const twice = effectiveSegments({
      base: once,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    // Mismo conteo de sintéticos: piso (Z1) + puente (Z3→Z6) + bajada cooldown.
    expect(autoCount(twice)).toBe(autoCount(once));
    expect(rampKinds(twice)).toEqual(rampKinds(once));
  });

  it("renumera `position` de forma monótona 0..n-1 tras insertar", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: zoneStruct("Z1") },
      { id: "main", segment_kind: "main", position: 1, structure: zoneStruct("Z5") },
      { id: "cd", segment_kind: "cooldown", position: 2, structure: zoneStruct("Z1") },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "natacion" },
    }) as RampSeg[];
    expect(eff.map((s) => s.position)).toEqual(eff.map((_, i) => i));
  });

  it("bici/carrera: el puente sale en SEGUNDOS, no en metros", () => {
    const base: RampSeg[] = [
      { id: "wu", segment_kind: "warmup", position: 0, structure: {
        version: 1,
        steps: [{ type: "interval", duration_s: 600, target: { zone: "Z1" } }],
      } },
      { id: "main", segment_kind: "main", position: 1, structure: {
        version: 1,
        steps: [{ type: "interval", duration_s: 1200, target: { zone: "Z5" } }],
      } },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
      ramp: { discipline: "ciclismo" },
    }) as RampSeg[];
    const bridge = autoOfKind(eff, "warmup")[0];
    expect(bridge.structure!.steps.every((st) => st.duration_s != null)).toBe(true);
    expect(bridge.structure!.steps.every((st) => st.distance_m == null)).toBe(true);
  });
});
